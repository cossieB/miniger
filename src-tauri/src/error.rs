use std::{fmt, io};

use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, specta::Type)]
pub struct AppError {
    message: String,
}
impl AppError {
    pub fn new(message: String) -> Self {
        AppError{message}
    }
}

impl Into<String> for AppError {
    fn into(self) -> String {
        self.message
    }
}

impl From<fmt::Error> for AppError {
    fn from(value: fmt::Error) -> Self {
        AppError {
            message: value.to_string(),
        }
    }
}

impl From<io::Error> for AppError {
    fn from(value: io::Error) -> Self {
        AppError {
            message: value.to_string(),
        }
    }
}

impl From<String> for AppError {
    fn from(value: String) -> Self {
        AppError { message: value }
    }
}
