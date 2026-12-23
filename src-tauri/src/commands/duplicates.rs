//! Finds potential duplicate movies by comparing what their thumbnails look like.
//!
//! Two encodes of the same movie (different resolution, codec or container) share no bytes, but
//! their thumbnails look alike, so a perceptual hash of the thumbnail is a cheap stand-in for
//! comparing the movies themselves.
//!
//! Each thumbnail gets two 64-bit hashes:
//!   * dHash (gradient-based, robust to resizing / recompression / small colour shifts)
//!   * aHash (average-based, adds a little extra discrimination)
//!
//! Two films are "near duplicates" if the Hamming distance of BOTH hashes is within the threshold.
//! Matches are grouped with union-find.

use std::{
    cmp::Reverse,
    collections::HashMap,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    time::SystemTime,
};

use image::imageops::FilterType;
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use tauri::Manager;

use super::exists::ExistsCache;
use crate::{blocking, AppError};

/// Thumbnails whose 8x8 grayscale has a standard deviation (on a 0-255 scale) below this are
/// treated as blank frames. Every black (or white) frame hashes identically, so without this
/// all the unrelated movies whose thumbnail landed on a fade-in would be reported as duplicates.
const MIN_STD_DEV: f64 = 6.0;

/// Hamming distances only go up to 64 bits.
const MAX_THRESHOLD: u32 = 64;

/// What the thumbnail of one film looks like.
#[derive(Clone, Copy, Debug)]
struct ThumbHash {
    dhash: u64,
    ahash: u64,
    /// A flat frame with no picture to compare.
    blank: bool,
}

fn hash_image(path: &Path) -> Option<ThumbHash> {
    let img = image::open(path).ok()?;

    // dHash: 9x8 grayscale, compare horizontally adjacent pixels.
    let g = img.resize_exact(9, 8, FilterType::Triangle).to_luma8();
    let mut dhash = 0u64;
    for y in 0..8 {
        for x in 0..8 {
            dhash <<= 1;
            if g.get_pixel(x, y).0[0] > g.get_pixel(x + 1, y).0[0] {
                dhash |= 1;
            }
        }
    }

    // aHash: 8x8 grayscale, compare each pixel to the mean.
    let g = img.resize_exact(8, 8, FilterType::Triangle).to_luma8();
    let mean = g.pixels().map(|p| p.0[0] as u32).sum::<u32>() / 64;
    let mut ahash = 0u64;
    for p in g.pixels() {
        ahash <<= 1;
        if p.0[0] as u32 > mean {
            ahash |= 1;
        }
    }

    let mean = g.pixels().map(|p| p.0[0] as f64).sum::<f64>() / 64.0;
    let variance = g
        .pixels()
        .map(|p| (p.0[0] as f64 - mean).powi(2))
        .sum::<f64>()
        / 64.0;

    Some(ThumbHash {
        dhash,
        ahash,
        blank: variance.sqrt() < MIN_STD_DEV,
    })
}

/// What a thumbnail file looked like when it was hashed. If it changes (the thumbnail was
/// regenerated), the cached hash is stale.
#[derive(Clone, Copy, PartialEq, Eq)]
struct Stamp {
    len: u64,
    modified: Option<SystemTime>,
}

impl Stamp {
    /// `None` when there is no usable thumbnail: no file, or an empty one.
    /// (The same test `generate_thumbnails` uses to decide a thumbnail is missing.)
    fn of(path: &Path) -> Option<Stamp> {
        let meta = std::fs::metadata(path).ok()?;
        (meta.is_file() && meta.len() > 0).then(|| Stamp {
            len: meta.len(),
            modified: meta.modified().ok(),
        })
    }
}

struct Cached {
    stamp: Stamp,
    /// `None`: the thumbnail could not be decoded. Remembered, so a corrupt file is not
    /// decoded again on every scan.
    hash: Option<ThumbHash>,
}

/// Hashes of the thumbnails looked at so far, by film id.
///
/// Decoding thousands of 1280px thumbnails takes a while, but comparing their hashes does not. With
/// this, changing the threshold, or scanning again after the library changed, only has to decode the
/// thumbnails that are new or were regenerated. It lives as long as the app does.
#[derive(Default)]
pub struct ThumbHashCache(Mutex<HashMap<u32, Cached>>);

impl ThumbHashCache {
    fn lock(&self) -> MutexGuard<'_, HashMap<u32, Cached>> {
        // the data is only ever replaced entry by entry, so it is fine after a panic elsewhere
        self.0.lock().unwrap_or_else(|e| e.into_inner())
    }
}

#[derive(Deserialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateCandidate {
    film_id: u32,
    path: String,
}

#[derive(Serialize, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateMember {
    film_id: u32,
    /// Size of the movie file; `None` if it can't be reached (deleted, drive unplugged).
    #[specta(type = Option<specta_typescript::Number>)]
    file_bytes: Option<u64>,
}

#[derive(Serialize, Default, specta::Type)]
#[serde(rename_all = "camelCase")]
pub struct DuplicateScan {
    /// Sets of films whose thumbnails look alike, biggest set first.
    groups: Vec<Vec<DuplicateMember>>,
    /// How many thumbnails were compared with each other.
    #[specta(type = specta_typescript::Number)]
    compared: usize,
    /// Films with no thumbnail yet. They can't be compared until one is generated.
    missing: Vec<u32>,
    /// Films whose thumbnail file exists but could not be decoded.
    #[specta(type = specta_typescript::Number)]
    unreadable: usize,
    /// Films whose thumbnail is a flat frame, so it says nothing about the movie.
    #[specta(type = specta_typescript::Number)]
    blank: usize,
}

/// Compares the thumbnails of `films` and returns the sets that look alike.
/// `threshold` is the largest Hamming distance (0-64) that still counts as a match:
/// 0 is near-identical, around 10 is loose and brings false positives.
// async + blocking: decoding the thumbnails of a big library must not freeze the UI
#[tauri::command]
pub async fn find_duplicate_movies(
    app_handle: tauri::AppHandle,
    films: Vec<DuplicateCandidate>,
    threshold: u32,
) -> Result<DuplicateScan, AppError> {
    let thumbs_dir = app_handle
        .path()
        .app_data_dir()
        .map_err(|e| AppError::new(e.to_string()))?
        .join("images")
        .join("thumbs");

    blocking(move || {
        let cache = app_handle.state::<ThumbHashCache>();
        scan(&thumbs_dir, &cache, films, threshold)
    })
    .await
}

fn scan(
    thumbs_dir: &Path,
    cache: &ThumbHashCache,
    films: Vec<DuplicateCandidate>,
    threshold: u32,
) -> DuplicateScan {
    let threshold = threshold.min(MAX_THRESHOLD);
    let mut result = DuplicateScan::default();

    // Index into `films` + hash, for every thumbnail that can be compared.
    let mut hashed: Vec<(usize, ThumbHash)> = Vec::with_capacity(films.len());
    let mut to_hash: Vec<(usize, PathBuf, Stamp)> = Vec::new();

    {
        let cache = cache.lock();
        for (i, film) in films.iter().enumerate() {
            let path = thumbs_dir.join(format!("{}.webp", film.film_id));
            let Some(stamp) = Stamp::of(&path) else {
                result.missing.push(film.film_id);
                continue;
            };
            match cache.get(&film.film_id) {
                Some(c) if c.stamp == stamp => match c.hash {
                    Some(hash) => hashed.push((i, hash)),
                    None => result.unreadable += 1,
                },
                _ => to_hash.push((i, path, stamp)),
            }
        }
    }

    // The slow part, done without holding the lock.
    let fresh: Vec<(usize, Stamp, Option<ThumbHash>)> = to_hash
        .into_par_iter()
        .map(|(i, path, stamp)| (i, stamp, hash_image(&path)))
        .collect();

    {
        let mut cache = cache.lock();
        for (i, stamp, hash) in fresh {
            cache.insert(films[i].film_id, Cached { stamp, hash });
            match hash {
                Some(hash) => hashed.push((i, hash)),
                None => result.unreadable += 1,
            }
        }
    }

    // Cached and fresh hashes arrive in different orders; keep the library's order.
    hashed.sort_unstable_by_key(|(i, _)| *i);
    hashed.retain(|(_, h)| {
        if h.blank {
            result.blank += 1;
        }
        !h.blank
    });

    let n = hashed.len();
    result.compared = n;

    // Parallel pairwise comparison (O(n^2), but each comparison is two XOR+popcnt).
    let pairs: Vec<(usize, usize)> = (0..n)
        .into_par_iter()
        .flat_map_iter(|i| {
            let hashed = &hashed;
            ((i + 1)..n).filter_map(move |j| {
                let d = (hashed[i].1.dhash ^ hashed[j].1.dhash).count_ones();
                let a = (hashed[i].1.ahash ^ hashed[j].1.ahash).count_ones();
                (d <= threshold && a <= threshold + 4).then_some((i, j))
            })
        })
        .collect();

    let mut dsu = Dsu((0..n).collect());
    for (i, j) in pairs {
        dsu.union(i, j);
    }

    let mut sets: HashMap<usize, Vec<usize>> = HashMap::new();
    for i in 0..n {
        sets.entry(dsu.find(i)).or_default().push(i);
    }
    let mut sets: Vec<Vec<usize>> = sets.into_values().filter(|g| g.len() > 1).collect();
    // biggest first; ties in library order, so the result is the same on every scan
    sets.sort_by_key(|g| (Reverse(g.len()), g[0]));

    // Only the films that ended up in a set get their file looked at.
    let mut exists = ExistsCache::default();
    result.groups = sets
        .into_iter()
        .map(|set| {
            set.into_iter()
                .map(|k| {
                    let film = &films[hashed[k].0];
                    DuplicateMember {
                        film_id: film.film_id,
                        file_bytes: exists
                            .exists(&film.path)
                            .then(|| std::fs::metadata(&film.path).ok().map(|m| m.len()))
                            .flatten(),
                    }
                })
                .collect()
        })
        .collect();

    result
}

struct Dsu(Vec<usize>);

impl Dsu {
    fn find(&mut self, x: usize) -> usize {
        let mut r = x;
        while self.0[r] != r {
            r = self.0[r];
        }
        let mut c = x;
        while self.0[c] != r {
            let next = self.0[c];
            self.0[c] = r;
            c = next;
        }
        r
    }

    fn union(&mut self, a: usize, b: usize) {
        let (ra, rb) = (self.find(a), self.find(b));
        if ra != rb {
            self.0[ra] = rb;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::{Rgb, RgbImage};

    /// A made-up picture: a wave plus a blob, the same at any resolution. `noise` stands in for
    /// the damage that recompression does.
    fn scene(w: u32, h: u32, (a, b, phase): (f32, f32, f32), noise: u32) -> RgbImage {
        let mut rng = 12345u32 ^ noise;
        RgbImage::from_fn(w, h, |x, y| {
            let (u, v) = (x as f32 / w as f32, y as f32 / h as f32);
            let wave = ((u * a + v * b) * std::f32::consts::TAU + phase).sin();
            let blob = (-(((u - 0.3).powi(2) + (v - 0.6).powi(2)) * 30.0)).exp();
            let mut l = 128.0 + 70.0 * wave + 50.0 * blob;
            if noise > 0 {
                rng = rng.wrapping_mul(1664525).wrapping_add(1013904223);
                l += ((rng >> 24) as f32 / 255.0 - 0.5) * noise as f32;
            }
            let l = l.clamp(0.0, 255.0) as u8;
            Rgb([l, l.saturating_add(10), l.saturating_sub(10)])
        })
    }

    const MOVIE_A: (f32, f32, f32) = (1.0, 0.5, 0.0);
    const MOVIE_B: (f32, f32, f32) = (-1.5, 2.0, 1.3);

    fn hash_of(img: &RgbImage) -> ThumbHash {
        let dir = std::env::temp_dir().join(format!("miniger_hash_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(format!("{:p}.webp", img));
        img.save(&path).unwrap();
        let hash = hash_image(&path).unwrap();
        let _ = std::fs::remove_file(path);
        hash
    }

    fn distance(a: &ThumbHash, b: &ThumbHash) -> (u32, u32) {
        (
            (a.dhash ^ b.dhash).count_ones(),
            (a.ahash ^ b.ahash).count_ones(),
        )
    }

    #[test]
    fn the_same_picture_at_another_size_and_quality_hashes_alike() {
        let big = hash_of(&scene(1280, 720, MOVIE_A, 0));
        let small = hash_of(&scene(640, 360, MOVIE_A, 24));
        let (d, a) = distance(&big, &small);
        assert!(d <= 6 && a <= 10, "dhash {d}, ahash {a}");
    }

    #[test]
    fn different_pictures_hash_apart() {
        let a = hash_of(&scene(640, 360, MOVIE_A, 0));
        let b = hash_of(&scene(640, 360, MOVIE_B, 0));
        let (d, _) = distance(&a, &b);
        assert!(d > 10, "dhash distance only {d}");
    }

    #[test]
    fn flat_frames_are_blank_and_pictures_are_not() {
        assert!(hash_of(&RgbImage::from_pixel(64, 64, Rgb([0, 0, 0]))).blank);
        assert!(hash_of(&RgbImage::from_pixel(64, 64, Rgb([255, 255, 255]))).blank);
        assert!(!hash_of(&scene(64, 64, MOVIE_A, 0)).blank);
    }

    /// A scratch library: thumbnails in `thumbs`, movie files in `movies`.
    struct Library {
        root: PathBuf,
    }

    impl Library {
        fn new(name: &str) -> Library {
            let root = std::env::temp_dir().join(format!("miniger_dupes_{name}_{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            std::fs::create_dir_all(root.join("thumbs")).unwrap();
            std::fs::create_dir_all(root.join("movies")).unwrap();
            Library { root }
        }

        fn thumbs(&self) -> PathBuf {
            self.root.join("thumbs")
        }

        fn thumb(&self, film_id: u32, img: &RgbImage) {
            img.save(self.thumbs().join(format!("{film_id}.webp"))).unwrap();
        }

        /// A movie "file" of `bytes` bytes.
        fn film(&self, film_id: u32, bytes: usize) -> DuplicateCandidate {
            let path = self.root.join("movies").join(format!("{film_id}.mp4"));
            std::fs::write(&path, vec![0u8; bytes]).unwrap();
            DuplicateCandidate { film_id, path: path.to_string_lossy().into_owned() }
        }
    }

    impl Drop for Library {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn ids(scan: &DuplicateScan) -> Vec<Vec<u32>> {
        scan.groups
            .iter()
            .map(|g| g.iter().map(|m| m.film_id).collect())
            .collect()
    }

    #[test]
    fn groups_duplicates_and_reports_what_it_could_not_compare() {
        let lib = Library::new("scan");
        lib.thumb(1, &scene(1280, 720, MOVIE_A, 0));
        lib.thumb(2, &scene(640, 360, MOVIE_A, 24)); // same movie, smaller encode
        lib.thumb(3, &scene(1280, 720, MOVIE_B, 0)); // another movie
        lib.thumb(4, &RgbImage::from_pixel(64, 64, Rgb([0, 0, 0]))); // faded in from black
        lib.thumb(7, &RgbImage::from_pixel(64, 64, Rgb([0, 0, 0]))); // so did this one
        std::fs::write(lib.thumbs().join("6.webp"), b"not an image").unwrap();
        // 5 has no thumbnail at all, 8 has an empty file (what a failed ffmpeg leaves behind)
        std::fs::write(lib.thumbs().join("8.webp"), b"").unwrap();

        let films = vec![
            lib.film(1, 4000),
            lib.film(2, 1000),
            lib.film(3, 500),
            lib.film(4, 1),
            lib.film(5, 1),
            lib.film(6, 1),
            lib.film(7, 1),
            lib.film(8, 1),
        ];
        let scan = scan(&lib.thumbs(), &ThumbHashCache::default(), films, 6);

        assert_eq!(ids(&scan), [[1, 2]]);
        assert_eq!(scan.groups[0][0].file_bytes, Some(4000));
        assert_eq!(scan.groups[0][1].file_bytes, Some(1000));
        assert_eq!(scan.compared, 3);
        assert_eq!(scan.blank, 2, "two black frames are not duplicates of each other");
        assert_eq!(scan.unreadable, 1);
        assert_eq!(scan.missing, [5, 8]);
    }

    #[test]
    fn a_film_whose_file_is_gone_is_still_listed_without_a_size() {
        let lib = Library::new("gone");
        lib.thumb(1, &scene(320, 180, MOVIE_A, 0));
        lib.thumb(2, &scene(320, 180, MOVIE_A, 0));
        let mut films = vec![lib.film(1, 10), lib.film(2, 10)];
        std::fs::remove_file(&films[1].path).unwrap();
        films[1].path = "/offline/share/2.mp4".into();

        let scan = scan(&lib.thumbs(), &ThumbHashCache::default(), films, 6);
        assert_eq!(ids(&scan), [[1, 2]]);
        assert_eq!(scan.groups[0][0].file_bytes, Some(10));
        assert_eq!(scan.groups[0][1].file_bytes, None);
    }

    #[test]
    fn biggest_group_first() {
        let lib = Library::new("order");
        // library order: a pair, then a trio
        lib.thumb(1, &scene(320, 180, MOVIE_B, 0));
        lib.thumb(2, &scene(320, 180, MOVIE_B, 0));
        for id in 3..=5 {
            lib.thumb(id, &scene(320, 180, MOVIE_A, 0));
        }
        let films = (1..=5).map(|id| lib.film(id, 1)).collect();
        let scan = scan(&lib.thumbs(), &ThumbHashCache::default(), films, 6);
        assert_eq!(ids(&scan), [vec![3, 4, 5], vec![1, 2]]);
    }

    #[test]
    fn a_tighter_threshold_finds_fewer_matches() {
        let lib = Library::new("threshold");
        // a slightly different frame of the same scene: about 4 bits apart
        lib.thumb(1, &scene(1280, 720, MOVIE_A, 0));
        lib.thumb(2, &scene(640, 360, (1.0, 0.5, 0.2), 0));
        let films = || vec![lib.film(1, 1), lib.film(2, 1)];
        let cache = ThumbHashCache::default();

        assert_eq!(ids(&scan(&lib.thumbs(), &cache, films(), 6)), [[1, 2]]);
        let strict = scan(&lib.thumbs(), &cache, films(), 2);
        assert!(strict.groups.is_empty());
        assert_eq!(strict.compared, 2, "still compared, just not a match");
    }

    #[test]
    fn hashes_are_cached_until_the_thumbnail_changes() {
        let lib = Library::new("cache");
        lib.thumb(1, &scene(320, 180, MOVIE_A, 0));
        lib.thumb(2, &scene(320, 180, MOVIE_A, 0));
        let films = || vec![lib.film(1, 1), lib.film(2, 1)];
        let cache = ThumbHashCache::default();

        assert_eq!(ids(&scan(&lib.thumbs(), &cache, films(), 6)), [[1, 2]]);
        assert_eq!(cache.lock().len(), 2);

        // thumbnail 2 is regenerated from a different scene: the stale hash must not be used
        lib.thumb(2, &scene(640, 360, MOVIE_B, 0));
        assert!(scan(&lib.thumbs(), &cache, films(), 6).groups.is_empty());
    }

    #[test]
    fn an_oversized_threshold_is_clamped_instead_of_overflowing() {
        let lib = Library::new("clamp");
        lib.thumb(1, &scene(320, 180, MOVIE_A, 0));
        lib.thumb(2, &scene(320, 180, MOVIE_B, 0));
        let films = vec![lib.film(1, 1), lib.film(2, 1)];
        // u32::MAX + 4 would overflow; at 64 every pair matches
        let scan = scan(&lib.thumbs(), &ThumbHashCache::default(), films, u32::MAX);
        assert_eq!(ids(&scan), [[1, 2]]);
    }
}
