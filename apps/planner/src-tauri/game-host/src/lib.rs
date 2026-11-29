//! Tauri-free desktop host capabilities over explicit paths: the embedded game
//! module package, the game target, module install, plan-slot publication and
//! its slot overview, the player's game module options, the community event
//! slot, bug reports, the project library, the window close gate, the
//! macOS/Linux system opener and run recording's save watch, mod activity and
//! recent runs.

pub mod atomic_file;
pub mod bug_report;
pub mod catalog_feed;
pub mod close_gate;
pub mod community_event;
pub mod event_feed;
pub mod external_url;
pub mod game_module_assembly;
pub mod game_module_install;
pub mod game_module_package;
pub mod game_plan_publication;
pub mod game_settings;
pub mod game_target;
pub mod library_session;
pub mod mod_activity;
pub mod plan_slots;
pub mod project_library;
pub mod run_recording;
pub mod signed_feed;
pub mod slot_overview;
pub mod system_opener;
