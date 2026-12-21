use std::{
    path::Path,
    process::{Command, Stdio},
};

use crate::AppError;

/// The command that opens `playlist` in the player at `player`. The playlist is the player's only
/// argument, which VLC, mpv and most others take.
pub fn player_command(player: &str, playlist: &str) -> Result<Command, AppError> {
    let player_path = Path::new(player);

    // on a Mac a player is an app bundle, which `open` knows how to start
    #[cfg(target_os = "macos")]
    {
        if player_path.is_dir() && player_path.extension().is_some_and(|ext| ext == "app") {
            let mut command = Command::new("open");
            command.arg("-a").arg(player_path).arg(playlist);
            return Ok(command);
        }
    }

    if !player_path.is_file() {
        return Err(AppError::new(format!("The external player was not found: {player}")));
    }
    let mut command = Command::new(player_path);
    command.arg(playlist);
    Ok(command)
}

/// Starts the player and leaves it running on its own.
pub fn start_player(player: &str, playlist: &str) -> Result<(), AppError> {
    let mut command = player_command(player, playlist)?;
    command.stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::null());

    // players such as mpv.exe are console programs; they shouldn't bring a console window with them
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }

    let mut child = command
        .spawn()
        .map_err(|e| AppError::new(format!("Could not start {player}: {e}")))?;
    // collected when it ends, so it doesn't linger as a zombie process
    std::thread::spawn(move || {
        let _ = child.wait();
    });
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(result: Result<Command, AppError>) -> String {
        match result {
            Ok(_) => String::new(),
            Err(e) => e.into(),
        }
    }

    #[test]
    fn a_player_that_is_not_there_is_reported_by_name() {
        let result = player_command("/definitely/not/a/player", "list.m3u");
        assert_eq!(message(result), "The external player was not found: /definitely/not/a/player");
    }

    #[cfg(not(target_os = "macos"))]
    #[test]
    fn a_folder_is_not_a_player() {
        let folder = std::env::temp_dir();
        let result = player_command(&folder.to_string_lossy(), "list.m3u");
        assert!(message(result).starts_with("The external player was not found"));
    }

    #[test]
    fn the_playlist_is_the_only_argument() {
        let player = std::env::current_exe().unwrap();
        let command = player_command(&player.to_string_lossy(), "/tmp/mngr_temp.m3u").ok().expect("a command");
        assert_eq!(command.get_program(), player.as_os_str());
        let args: Vec<_> = command.get_args().collect();
        assert_eq!(args, ["/tmp/mngr_temp.m3u"]);
    }

    #[cfg(unix)]
    #[test]
    fn a_player_that_exists_is_started_and_one_that_cannot_run_is_reported() {
        if Path::new("/bin/true").is_file() {
            assert!(start_player("/bin/true", "list.m3u").is_ok());
        }
        // a file that exists but isn't a program
        let not_a_program = std::env::temp_dir().join(format!("miniger_player_{}.txt", std::process::id()));
        std::fs::write(&not_a_program, "hello").unwrap();
        let result = start_player(&not_a_program.to_string_lossy(), "list.m3u");
        let _ = std::fs::remove_file(&not_a_program);
        let message: String = result.err().expect("it can't be run").into();
        assert!(message.starts_with("Could not start "), "{message}");
    }
}
