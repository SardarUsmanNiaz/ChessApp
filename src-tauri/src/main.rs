#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! The desktop shell: connects the interface to the engine, bots, sync and library.
mod commands;

use chess_services::bots::Maia;
use chess_services::engine::Engine;
use chess_services::library::Library;
use chess_services::online::Online;
use chess_services::training::Puzzles;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::Manager;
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
    online: Online,
    engine_path: PathBuf,
    maia_path: PathBuf,
}

fn main() {
    let result = tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _, _| {
            if let Some(window) = app.get_webview_window("main") {
                let _ = window.unminimize();
                let _ = window.set_focus();
            }
        }))
        .plugin(tauri_plugin_window_state::Builder::default().build())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            // Set to keep the library somewhere else: on a USB stick, or apart from it when testing.
            let data = match std::env::var_os("TABIYA_DATA") {
                Some(folder) => PathBuf::from(folder),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&data)?;
            let resources = app.path().resource_dir()?;
            app.manage(App {
                library: Mutex::new(Library::open(&data.join("library.db"))?),
                analysis: tokio::sync::Mutex::new(None),
                stop_analysis: Mutex::new(watch::channel(false).0),
                opponent: tokio::sync::Mutex::new(None),
                maia: Arc::new(Mutex::new(None)),
                stop_review: Mutex::new(watch::channel(false).0),
                puzzles: Mutex::new(Puzzles::open(&resources.join("data").join("puzzles.db"))?),
                online: Online::new()?,
                engine_path: resources.join("engine").join("stockfish.exe"),
                maia_path: resources.join("models").join("maia2-rapid.onnx"),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::analyse,
            commands::stop_analysis,
            commands::review_game,
            commands::cancel_review,
            commands::bot_move,
            commands::openings_along,
            commands::list_games,
            commands::get_game,
            commands::get_review,
            commands::delete_game,
            commands::save_game,
            commands::import_pgn,
            commands::read_text_file,
            commands::write_text_file,
            commands::sync_games,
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
            commands::insights,
            commands::back_up,
            commands::restore,
        ])
        .run(tauri::generate_context!());
    if let Err(e) = result {
        eprintln!("Tabiya could not start: {e}");
        std::process::exit(1);
    }
}
