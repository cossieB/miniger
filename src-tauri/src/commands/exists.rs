use std::{collections::HashMap, path::{Path, PathBuf}};

/// `Path::exists` with a memory of which parent folders exist.
///
/// A file can't exist when its folder doesn't, so on an unplugged drive or an offline network share
/// each missing folder is probed once instead of once per file (every probe can take seconds to time out).
#[derive(Default)]
pub struct ExistsCache {
    parents: HashMap<PathBuf, bool>,
}

impl ExistsCache {
    pub fn exists(&mut self, path: &str) -> bool {
        let path = Path::new(path);
        match path.parent() {
            Some(parent) if !parent.as_os_str().is_empty() => {
                let parent_exists = *self
                    .parents
                    .entry(parent.to_path_buf())
                    .or_insert_with(|| parent.exists());
                parent_exists && path.exists()
            }
            _ => path.exists(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn agrees_with_path_exists() {
        let dir = std::env::temp_dir().join(format!("miniger_exists_{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let present = dir.join("a.mp4");
        std::fs::write(&present, b"").unwrap();
        let mut cache = ExistsCache::default();
        assert!(cache.exists(present.to_str().unwrap()));
        assert!(!cache.exists(dir.join("b.mp4").to_str().unwrap()));
        assert!(!cache.exists("/definitely/not/here/c.mp4"));
        assert!(cache.exists(dir.to_str().unwrap()));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn probes_each_missing_folder_once() {
        let mut cache = ExistsCache::default();
        for i in 0..100 {
            assert!(!cache.exists(&format!("/offline/share/movie{i}.mp4")));
        }
        assert_eq!(cache.parents.len(), 1);
    }

    #[test]
    fn relative_names_are_checked_directly() {
        let mut cache = ExistsCache::default();
        assert!(!cache.exists("no-such-file-here.mp4"));
        assert!(cache.parents.is_empty());
    }
}
