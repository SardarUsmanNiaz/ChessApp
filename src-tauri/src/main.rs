#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! The desktop shell: connects the interface to the engine, bots, sync and library.
mod commands;
mod rescue;
mod update;

use chess_services::bots::Maia;
use chess_services::engine::Engine;
use chess_services::library::Library;
use chess_services::online::Online;
use chess_services::scout::Rivals;
use chess_services::training::Puzzles;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::{Emitter, Manager};
use tokio::sync::watch;

pub struct App {
    library: Mutex<Library>,
    /// The engine behind the analysis board, started on first use and then kept.
    analysis: tokio::sync::Mutex<Option<Engine>>,
    stop_analysis: Mutex<watch::Sender<bool>>,
    /// A separate engine for opponents, so playing never disturbs analysis.
    opponent: tokio::sync::Mutex<Option<Engine>>,
    maia: Arc<Mutex<Option<Maia>>>,
    stop_review: Mutex<watch::Sender<bool>>,
    puzzles: Mutex<Puzzles>,
    /// Opponents who were looked up, each with a library of their own.
    rivals: Rivals,
    stop_look_up: Mutex<watch::Sender<bool>>,
    /// A newer version of the app, once one has been found.
    update: tokio::sync::Mutex<Option<update::Found>>,
    stop_update: Mutex<watch::Sender<bool>>,
    /// How an update went that the app was closed for, until the interface has asked.
    updated: Mutex<Option<update::Outcome>>,
    online: Online,
    /// The folder with the player's library.
    data: PathBuf,
    /// The folder with what came with the app: the engine, the model, the puzzles.
    resources: PathBuf,
    engine_path: PathBuf,
    maia_path: PathBuf,
    notices_path: PathBuf,
    /// A file the app was started with, until the interface has asked for it.
    opened: Mutex<Option<String>>,
}

/// The PGN file named on the command line, as when one is opened from Windows Explorer.
fn pgn_in(arguments: impl IntoIterator<Item = String>) -> Option<String> {
    arguments.into_iter().skip(1).find(|a| commands::is_pgn(a))
}

fn prepare(app: &tauri::App, elsewhere: Option<PathBuf>) -> Result<App, Box<dyn std::error::Error>> {
    let data = match elsewhere {
        Some(folder) => folder,
        None => app.path().app_data_dir()?,
    };
    std::fs::create_dir_all(&data)?;
    let resources = app.path().resource_dir()?;
    // The app was called Tabiya at first, and kept its library in the folder next to this one.
    let library = Library::open_or_move_in(&data.join("library.db"), &data.with_file_name("app.tabiya.desktop").join("library.db"))?;
    let updated = update::finish(&library, &app.package_info().version.to_string());
    // The installer passes on the file the app had been opened with, which is on its board already.
    let opened = if updated.is_some() { None } else { pgn_in(std::env::args()) };
    Ok(App {
        library: Mutex::new(library),
        analysis: tokio::sync::Mutex::new(None),
        stop_analysis: Mutex::new(watch::channel(false).0),
        opponent: tokio::sync::Mutex::new(None),
        maia: Arc::new(Mutex::new(None)),
        stop_review: Mutex::new(watch::channel(false).0),
        puzzles: Mutex::new(Puzzles::open(&resources.join("data").join("puzzles.db"))?),
        rivals: Rivals::new(data.join("rivals")),
        stop_look_up: Mutex::new(watch::channel(false).0),
        online: Online::new()?,
        engine_path: resources.join("engine").join("stockfish.exe"),
        maia_path: resources.join("models").join("maia2-rapid.onnx"),
        notices_path: resources.join("THIRD-PARTY-NOTICES.txt"),
        opened: Mutex::new(opened),
        update: tokio::sync::Mutex::new(None),
        stop_update: Mutex::new(watch::channel(false).0),
        updated: Mutex::new(updated),
        resources,
        data,
    })
}

fn main() {
    // Set to keep the library somewhere else: on a USB stick, or apart from it when testing.
    let elsewhere = std::env::var_os("SESSA_DATA").map(PathBuf::from);
    let mut builder = tauri::Builder::default();
    if elsewhere.is_none() {
        // Opening the app again brings its window forward. Another library may have its own window.
        builder = builder.plugin(tauri_plugin_single_instance::init(|app, arguments, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
            if let Some(path) = pgn_in(arguments) {
                let _ = app.emit("open-file", path);
            }
        }));
    }
    let result = builder
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .setup(move |app| {
            match prepare(app, elsewhere) {
                Ok(state) => app.manage(state),
                Err(problem) => {
                    // There is no window yet to show this in.
                    rfd::MessageDialog::new()
                        .set_level(rfd::MessageLevel::Error)
                        .set_title("Sessa Chess could not start")
                        .set_description(format!("{problem}\n\nInstalling Sessa Chess again keeps your library and usually puts this right."))
                        .show();
                    std::process::exit(1);
                }
            };
            rescue::watch(app.handle());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::analyse,
            commands::log_puzzle,
            commands::puzzle_run,
            commands::missed_puzzles,
            commands::lesson_puzzles,
            commands::record_run,
            commands::bests,
            commands::gaps,
            commands::save_study,
            commands::get_study,
            commands::save_review,
            commands::open_link,
            commands::copied_text,
            commands::colour_frame,
            commands::stop_analysis,
            commands::review_game,
            commands::cancel_review,
            commands::bot_move,
            commands::bot_games,
            commands::openings_along,
            commands::list_games,
            commands::get_game,
            commands::get_review,
            commands::delete_game,
            commands::save_game,
            commands::import_pgn,
            commands::read_text_file,
            commands::write_text_file,
            commands::save_picture,
            commands::sync_games,
            commands::look_up,
            commands::cancel_look_up,
            commands::rivals,
            commands::forget_rival,
            commands::people_met,
            commands::dossier,
            commands::rival_moves,
            commands::study_rival,
            commands::get_setting,
            commands::set_setting,
            commands::next_puzzle,
            commands::answer_puzzle,
            commands::player_rating,
            commands::progress,
            commands::cards,
            commands::card_counts,
            commands::answer_card,
            commands::delete_card,
            commands::add_line,
            commands::explore,
            commands::masters,
            commands::master_game,
            commands::endgame,
            commands::coach,
            commands::insights,
            commands::back_up,
            commands::restore,
            commands::display_failed,
            commands::opened_file,
            commands::show_notices,
            update::check_update,
            update::download_update,
            update::cancel_update,
            update::install_update,
            update::updated,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = result {
        eprintln!("Sessa Chess could not start: {e}");
        std::process::exit(1);
    }
}

#[cfg(test)]
mod tests {
    use super::{commands::save_picture, pgn_in};

    #[test]
    fn only_pictures_are_saved_as_pictures() {
        let path = |name: &str| std::env::temp_dir().join(format!("sessa-{}-{name}", std::process::id())).to_string_lossy().into_owned();
        let png = b"\x89PNG\r\n\x1a\n and more".to_vec();
        save_picture(path("a.png"), png.clone()).unwrap();
        assert_eq!(std::fs::read(path("a.png")).unwrap(), png);
        std::fs::remove_file(path("a.png")).unwrap();
        assert!(save_picture(path("b.exe"), png).is_err());
        assert!(save_picture(path("c.png"), b"MZ something else".to_vec()).is_err());
        assert!(!std::path::Path::new(&path("b.exe")).exists() && !std::path::Path::new(&path("c.png")).exists());
    }

    #[test]
    fn a_game_file_is_found_among_the_arguments() {
        let run = |list: &[&str]| pgn_in(list.iter().map(|a| a.to_string()));
        assert_eq!(run(&["sessa-chess.exe", "C:\\Games\\my games.PGN"]).as_deref(), Some("C:\\Games\\my games.PGN"));
        assert_eq!(run(&["sessa-chess.exe"]), None);
        assert_eq!(run(&["sessa-chess.exe", "--flag", "photo.png"]), None);
        assert_eq!(run(&["renamed.pgn"]), None); // the program itself is not a game
    }
}
