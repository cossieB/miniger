use playzer::{format::Format, reader_writer::get_reader_writer};
use std::{fs, path::PathBuf};

fn tmp(name: &str) -> PathBuf {
    let nanos = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    std::env::temp_dir().join(format!("playzer_{}_{nanos}_{name}", std::process::id()))
}

fn read(format: Format, bytes: &[u8], name: &str) -> Result<Vec<(String, String)>, String> {
    let path = tmp(name);
    fs::write(&path, bytes).unwrap();
    let result = get_reader_writer(&format)
        .read_file(path.to_str().unwrap())
        .map(|v| v.iter().map(|f| (f.path().to_string(), f.title().to_string())).collect());
    let _ = fs::remove_file(&path);
    result
}

#[test]
fn asx_round_trips_paths_with_xml_characters() {
    let files = vec![
        r"C:\Movies\Tom & Jerry.mp4".to_string(),
        "C:\\Movies\\<odd> \"name\".mkv".to_string(),
    ];
    let path = tmp("rt.asx");
    let writer = get_reader_writer(&Format::ASX);
    writer.write_file(&files, path.to_str().unwrap().to_string()).unwrap();
    let text = fs::read_to_string(&path).unwrap();
    assert!(text.contains("Tom &amp; Jerry"), "writer must escape &: {text}");
    let back = writer.read_file(path.to_str().unwrap()).unwrap();
    let _ = fs::remove_file(&path);
    assert_eq!(back.iter().map(|f| f.path().to_string()).collect::<Vec<_>>(), files);
    assert_eq!(back[0].title(), "Tom & Jerry.mp4");
}

#[test]
fn asx_reads_every_ref_on_one_line_and_any_attribute_case() {
    let asx = br#"<ASX version="3.0"><Entry><Ref HREF="a.mp4"/></Entry><Entry><Ref href='b.mp4'/></Entry><Entry><MoreInfo href="http://x"/></Entry></ASX>"#;
    let got = read(Format::ASX, asx, "one.asx").unwrap();
    assert_eq!(got.iter().map(|g| g.0.as_str()).collect::<Vec<_>>(), ["a.mp4", "b.mp4"]);
}

#[test]
fn m3u_keeps_first_entry_after_a_bom_and_survives_odd_lines() {
    let mut bytes = vec![0xEF, 0xBB, 0xBF];
    bytes.extend_from_slice(b"C:\\Videos\\first.mp4\r\n..\r\n/\r\n  \r\n# comment\r\nD:/Videos/second.mkv\r\n");
    let got = read(Format::M3U, &bytes, "bom.m3u").unwrap();
    assert_eq!(got[0], (r"C:\Videos\first.mp4".to_string(), "first.mp4".to_string()));
    assert_eq!(got.len(), 4); // first, "..", "/", second (no panics, comments/blank skipped)
    assert_eq!(got.last().unwrap().1, "second.mkv");
}

#[test]
fn non_utf8_playlists_do_not_panic() {
    let got = read(Format::M3U, b"caf\xe9.mp4\n", "latin1.m3u").unwrap();
    assert_eq!(got.len(), 1);
    assert!(got[0].1.ends_with(".mp4"));
}

#[test]
fn missing_file_is_an_error_not_a_panic() {
    for f in [Format::M3U, Format::PLS, Format::ASX, Format::MPCPL] {
        let err = get_reader_writer(&f).read_file("/definitely/not/here.m3u").err().expect("should fail");
        assert!(err.contains("Could not read playlist"));
    }
}

#[test]
fn pls_and_mpcpl_are_case_insensitive() {
    let pls = read(Format::PLS, b"[playlist]\nfile1=a.mp4\nFile2 = b.mp4  \n", "x.pls").unwrap();
    assert_eq!(pls.iter().map(|g| g.0.as_str()).collect::<Vec<_>>(), ["a.mp4", "b.mp4"]);
    let mpc = read(Format::MPCPL, b"MPCPLAYLIST\n1,type,0\n1,filename,C:\\x\\a.mp4\n", "x.mpcpl").unwrap();
    assert_eq!(mpc, vec![(r"C:\x\a.mp4".to_string(), "a.mp4".to_string())]);
}
