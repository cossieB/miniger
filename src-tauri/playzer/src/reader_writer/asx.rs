use regex::Regex;

use crate::{reader_writer::PlaylistReaderWriter, FileInfo};
use crate::config;
use std::{collections::HashSet, fs};

pub struct ASXReaderWriter;

impl PlaylistReaderWriter for ASXReaderWriter {
    fn read_file(&self, path: &str) -> Result<Vec<FileInfo>, String> {
        let file = crate::read_playlist_text(path)?;
        // Scan the whole text rather than line by line (ASX is XML and is often written on one line),
        // ignore attribute case and quote style, and only look at <Ref> elements.
        let re = Regex::new(r#"(?i)<ref\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')"#).unwrap();
        Ok(re
            .captures_iter(&file)
            .filter_map(|caps| caps.get(1).or_else(|| caps.get(2)))
            .map(|m| crate::xml_unescape(m.as_str().trim()))
            .filter(|path| !path.is_empty())
            .map(|path| FileInfo {
                title: crate::title_from_path(&path),
                path,
            })
            .collect())
    }
    fn process_file(&self, config: &config::Config) -> (Vec<String>, HashSet<String>){
        let mut set = HashSet::new();
        let file = fs::read_to_string(config.playlist()).expect("Error while reading playlist");
        let mut list = Vec::with_capacity(1000);
        let re = Regex::new(r#"href\s*=\s*"(.+?)""#).unwrap();
        for line in file.lines() {
            if let Some(path) = crate::extract_regex(line, &re) {
                if config.keep_duplicates() == false && set.contains(&path) {
                    continue;
                }
                self.add_files_to_list(config, &mut set, &path, &mut list);
            }
        }
        (list, set)
    }

    fn write_file(&self, files: &Vec<String>, path: String) -> Result<String, &'static str> {
        let mut contents = String::from("<ASX version = \"3.0\">\n");
        files.iter().for_each(|file| {
            contents.push_str(&format!("<Entry><Ref href = \"{}\"/></Entry>\n", crate::xml_escape(file)));
        });
        contents.push_str("</ASX>");
        if let Err(_) = fs::write(&path, contents) {
            return Err("Unable to write to file");
        };
        Ok(path)
    }
}
