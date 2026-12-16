use regex::Regex;

use crate::{reader_writer::PlaylistReaderWriter, FileInfo};
use crate::config;
use std::{
    collections::HashSet,
    fs,
};

pub struct PLSReaderWriter;

impl PlaylistReaderWriter for PLSReaderWriter {
    fn read_file(&self, path: &str) -> Result<Vec<FileInfo>, String> {
        let file = crate::read_playlist_text(path)?;
        let re = Regex::new(r#"(?i)^\s*file\d+\s*=\s*(.+?)\s*$"#).unwrap();
        Ok(file
            .lines()
            .filter_map(|line| crate::extract_regex(line, &re))
            .map(|path| FileInfo {
                title: crate::title_from_path(&path),
                path,
            })
            .collect())
    }
    fn process_file(&self, config: &config::Config) -> (Vec<String>, HashSet<String>) {
        let mut set = HashSet::new();
        let file = fs::read_to_string(config.playlist()).expect("Error while reading playlist");
        let mut list = Vec::with_capacity(1000);
        let re = Regex::new(r#"File\d+\s*=\s*(.+)"#).unwrap();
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

    fn write_file(&self, files: &Vec<String>, path: String) -> Result<String, &'static str>  {
        let mut contents = String::from("[playlist]\n");
        for (i, file) in files.iter().enumerate() {
            contents.push_str(&format!("File{}={file}\n", i+1));
        };
        if let Err(_) = fs::write(&path, contents) {
            return Err("Unable to write to file");
        };
        Ok(path)
    }
}

