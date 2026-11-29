//! Whether a modded Hades II is running now: Hell2Modding rewrites
//! `ReturnOfModding/LogOutput.log` every few seconds while a modded game runs,
//! and an unmodded launch writes none. A fresh log proves mods are running; no
//! fresh log proves nothing.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, SystemTime};

use crate::bug_report::LOG_OUTPUT_FILE;
use crate::game_target::{discover_profiles, RETURN_OF_MODDING_DIRECTORY};
use crate::run_recording::steam_libraries;

/// A running modded game writes its log about every five seconds.
pub const MOD_LOG_LIVENESS: Duration = Duration::from_secs(30);

const GAME_FOLDER: &str = "steamapps/common/Hades II/Ship";

/// The game folder's `ReturnOfModding` in each Steam library.
pub fn game_folder_mod_folders(steam_roots: &[PathBuf]) -> Vec<PathBuf> {
    steam_libraries(steam_roots)
        .into_iter()
        .map(|library| library.join(GAME_FOLDER).join(RETURN_OF_MODDING_DIRECTORY))
        .collect()
}

/// Every `ReturnOfModding` folder a modded game may log to: each r2modman
/// profile's, the saved game target's and the game folders', without repeats.
pub fn mod_log_folders(
    profiles_root: Option<&Path>,
    target: Option<&Path>,
    game_folders: Vec<PathBuf>,
) -> Vec<PathBuf> {
    let profiles = profiles_root
        .and_then(|root| discover_profiles(root).ok())
        .unwrap_or_default()
        .into_iter()
        .map(|profile| PathBuf::from(profile.path).join(RETURN_OF_MODDING_DIRECTORY));
    let mut folders: Vec<PathBuf> = Vec::new();
    for folder in profiles
        .chain(target.map(Path::to_path_buf))
        .chain(game_folders)
    {
        if !folders.contains(&folder) {
            folders.push(folder);
        }
    }
    folders
}

/// Whether any folder's log was written within the liveness window before `now`.
/// A write stamped after `now` is a write now.
pub fn mods_running(folders: &[PathBuf], now: SystemTime) -> bool {
    folders.iter().any(|folder| {
        fs::metadata(folder.join(LOG_OUTPUT_FILE))
            .and_then(|metadata| metadata.modified())
            .is_ok_and(|written| {
                now.duration_since(written)
                    .map_or(true, |age| age <= MOD_LOG_LIVENESS)
            })
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicU64, Ordering};

    static DIRECTORY_SEQUENCE: AtomicU64 = AtomicU64::new(0);

    struct TestFolder(PathBuf);

    impl TestFolder {
        fn new() -> Self {
            let path = std::env::temp_dir().join(format!(
                "run-planner-mod-activity-{}-{}",
                std::process::id(),
                DIRECTORY_SEQUENCE.fetch_add(1, Ordering::Relaxed)
            ));
            fs::create_dir_all(&path).unwrap();
            Self(path)
        }
    }

    impl Drop for TestFolder {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn written_at(folder: &Path) -> SystemTime {
        fs::metadata(folder.join(LOG_OUTPUT_FILE))
            .unwrap()
            .modified()
            .unwrap()
    }

    #[test]
    fn a_freshly_written_log_means_mods_are_running() {
        let temporary = TestFolder::new();
        let rom = temporary.0.join(RETURN_OF_MODDING_DIRECTORY);
        fs::create_dir_all(&rom).unwrap();
        fs::write(rom.join(LOG_OUTPUT_FILE), "loaded").unwrap();
        let written = written_at(&rom);
        let folders = vec![temporary.0.join("absent"), rom];
        assert!(mods_running(&folders, written + Duration::from_secs(5)));
        assert!(mods_running(&folders, written + MOD_LOG_LIVENESS));
        assert!(mods_running(&folders, written - Duration::from_secs(1)));
    }

    #[test]
    fn a_stale_or_missing_log_is_not_detected() {
        let temporary = TestFolder::new();
        let rom = temporary.0.join(RETURN_OF_MODDING_DIRECTORY);
        fs::create_dir_all(rom.join("backup")).unwrap();
        fs::write(rom.join(LOG_OUTPUT_FILE), "loaded").unwrap();
        let written = written_at(&rom);
        let folders = vec![rom.clone()];
        assert!(!mods_running(
            &folders,
            written + MOD_LOG_LIVENESS + Duration::from_secs(1)
        ));
        // A rotated backup is not the live log.
        fs::remove_file(rom.join(LOG_OUTPUT_FILE)).unwrap();
        fs::write(
            rom.join("backup").join("11-28-2026-10-00-00_LogOutput.log"),
            "old",
        )
        .unwrap();
        assert!(!mods_running(&folders, written));
        assert!(!mods_running(&[], SystemTime::now()));
        assert!(!mods_running(
            &[temporary.0.join("missing")],
            SystemTime::now()
        ));
    }

    #[test]
    fn gathers_profile_target_and_game_folders_once() {
        let temporary = TestFolder::new();
        let profiles = temporary.0.join("profiles");
        for name in ["Default", "Modded"] {
            fs::create_dir_all(profiles.join(name).join(RETURN_OF_MODDING_DIRECTORY)).unwrap();
        }
        // A profile without ReturnOfModding has never run Hell2Modding.
        fs::create_dir_all(profiles.join("Empty")).unwrap();
        let canonical = fs::canonicalize(&profiles).unwrap();
        let modded = canonical.join("Modded").join(RETURN_OF_MODDING_DIRECTORY);
        let game = temporary.0.join("Ship").join(RETURN_OF_MODDING_DIRECTORY);
        assert_eq!(
            mod_log_folders(Some(&profiles), Some(&modded), vec![game.clone()]),
            vec![
                canonical.join("Default").join(RETURN_OF_MODDING_DIRECTORY),
                modded,
                game.clone(),
            ]
        );
        assert_eq!(
            mod_log_folders(Some(&temporary.0.join("none")), None, vec![game.clone()]),
            vec![game]
        );
    }

    #[test]
    fn finds_the_game_folder_in_each_steam_library() {
        let temporary = TestFolder::new();
        let root = temporary.0.join("Steam");
        let other = temporary.0.join("Library");
        fs::create_dir_all(root.join("steamapps")).unwrap();
        fs::write(
            root.join("steamapps/libraryfolders.vdf"),
            format!("\"1\" {{ \"path\" \"{}\" }}\n", other.display()),
        )
        .unwrap();
        assert_eq!(
            game_folder_mod_folders(std::slice::from_ref(&root)),
            vec![
                root.join("steamapps/common/Hades II/Ship/ReturnOfModding"),
                other.join("steamapps/common/Hades II/Ship/ReturnOfModding"),
            ]
        );
    }
}
