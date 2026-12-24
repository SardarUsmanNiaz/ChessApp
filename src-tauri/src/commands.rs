use crate::App;
use chess_core::review::{Review, ReviewInput, review};
use chess_core::{Position, openings};
use chess_services::bots::{Maia, choose};
use chess_services::engine::{Engine, Limit, Setup, Snapshot};
use chess_services::library::{Filter, GameRow, Library, games_from_pgn};
use chess_services::review_job::{Effort, analyse_game};
use chess_services::sync::{Client, ImportedGame};
use serde::{Deserialize, Serialize};
use std::sync::MutexGuard;
use std::time::{Duration, Instant};
use tauri::State;
use tauri::ipc::Channel;
use tokio::sync::watch;

type Answer<T> = Result<T, String>;

const FIRST_SYNC_GAMES: usize = 500;
const UPDATE_EVERY: Duration = Duration::from_millis(80);

fn processors() -> usize {
    std::thread::available_parallelism().map_or(4, |n| n.get())
}

fn library<'a>(app: &'a State<App>) -> MutexGuard<'a, Library> {
    // A panic elsewhere must not lock the player out of their games.
    app.library.lock().unwrap_or_else(|e| e.into_inner())
}

/// Replaces the current stop signal, ending whatever was listening to the old one.
fn fresh_stop(slot: &std::sync::Mutex<watch::Sender<bool>>) -> watch::Receiver<bool> {
    let (sender, receiver) = watch::channel(false);
    let mut current = slot.lock().unwrap_or_else(|e| e.into_inner());
    current.send_replace(true);
    *current = sender;
    receiver
}

/// Analyses a position until stopped or replaced by the next call.
#[tauri::command]
pub async fn analyse(app: State<'_, App>, setup: Setup, limit: Limit, multipv: u32, updates: Channel<Snapshot>) -> Answer<Snapshot> {
    let stop = fresh_stop(&app.stop_analysis);
    let mut slot = app.analysis.lock().await;
    if *stop.borrow() {
        return Ok(Snapshot::default()); // already replaced while waiting
    }
    if slot.is_none() {
        let threads = (processors() / 2).clamp(1, 8) as u32;
        *slot = Some(Engine::start(&app.engine_path, threads, 256).await?);
    }
    let engine = slot.as_mut().ok_or("The chess engine is not running.")?;
    let mut last = None::<Instant>;
    let result = engine
        .analyse(&setup, limit, multipv.clamp(1, 5), stop, |snapshot| {
            if last.is_none_or(|t| t.elapsed() >= UPDATE_EVERY) {
                last = Some(Instant::now());
                let _ = updates.send(snapshot);
            }
        })
        .await;
    if result.is_err() {
        *slot = None; // start afresh next time
    }
    result
}

#[tauri::command]
pub fn stop_analysis(app: State<App>) {
    fresh_stop(&app.stop_analysis);
}

#[derive(Clone, Serialize)]
pub struct Progress {
    done: usize,
    total: usize,
}

/// Reviews a whole game, and stores the result when the game is in the library.
#[tauri::command]
pub async fn review_game(app: State<'_, App>, setup: Setup, nodes: u64, game_id: Option<i64>, progress: Channel<Progress>) -> Answer<Review> {
    fresh_stop(&app.stop_analysis);
    let stop = fresh_stop(&app.stop_review);
    let mut positions = vec![Position::from_fen(&setup.fen, setup.chess960)?];
    for uci in &setup.moves {
        let mut next = positions[positions.len() - 1].clone();
        next.play_uci(uci)?;
        positions.push(next);
    }
    let effort = Effort { nodes: nodes.clamp(10_000, 50_000_000), multipv: 2, workers: (processors() / 2).clamp(1, 8) };
    let lines = analyse_game(&app.engine_path, &setup, effort, stop, |done, total| {
        let _ = progress.send(Progress { done, total });
    })
    .await?;
    let input = ReviewInput {
        start_fen: setup.fen,
        chess960: setup.chess960,
        moves: setup.moves,
        lines,
        book_plies: if setup.chess960 { 0 } else { openings::book_plies(&positions) },
    };
    let result = review(&input)?;
    if let Some(id) = game_id {
        let data = serde_json::to_string(&result).map_err(|e| e.to_string())?;
        library(&app).save_review(id, &data, result.white.accuracy, result.black.accuracy)?;
    }
    Ok(result)
}

#[tauri::command]
pub fn cancel_review(app: State<App>) {
    fresh_stop(&app.stop_review);
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Mind {
    /// Plays like a person of this rating.
    Human { rating: u32, temperature: f32 },
    /// Stockfish held to a rating, or at full strength.
    Engine { rating: Option<u32> },
}

#[tauri::command]
pub async fn bot_move(app: State<'_, App>, setup: Setup, mind: Mind, opponent: u32) -> Answer<String> {
    let position = setup.position()?;
    match mind {
        Mind::Human { rating, temperature } => {
            let (maia, path) = (app.maia.clone(), app.maia_path.clone());
            let think = move || {
                let mut slot = maia.lock().unwrap_or_else(|e| e.into_inner());
                if slot.is_none() {
                    *slot = Some(Maia::load(&path)?);
                }
                let maia = slot.as_mut().ok_or("The bot model is not loaded.")?;
                let prediction = maia.predict(&position, rating, opponent)?;
                choose(&prediction.moves, temperature, rand::random()).ok_or("The bot has no legal move.".to_string())
            };
            tauri::async_runtime::spawn_blocking(think).await.map_err(|e| e.to_string())?
        }
        Mind::Engine { rating } => {
            let mut slot = app.opponent.lock().await;
            if slot.is_none() {
                *slot = Some(Engine::start(&app.engine_path, 1, 64).await?);
            }
            let engine = slot.as_mut().ok_or("The chess engine is not running.")?;
            engine.set_option("UCI_LimitStrength", if rating.is_some() { "true" } else { "false" }).await?;
            if let Some(rating) = rating {
                engine.set_option("UCI_Elo", &rating.clamp(1320, 3190).to_string()).await?;
            }
            let never = watch::channel(false).1;
            let found = engine.best_move(&setup, Limit::Millis(700), never).await;
            if found.is_err() {
                *slot = None;
            }
            found
        }
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Theory {
    /// The opening's name after each move, where the position has one.
    names: Vec<Option<openings::Opening>>,
    book_plies: usize,
}

#[tauri::command]
pub fn openings_along(setup: Setup) -> Answer<Theory> {
    let mut positions = vec![Position::from_fen(&setup.fen, setup.chess960)?];
    for uci in setup.moves.iter().take(60) {
        let mut next = positions[positions.len() - 1].clone();
        next.play_uci(uci)?;
        positions.push(next);
    }
    Ok(Theory { names: positions.iter().map(openings::find).collect(), book_plies: openings::book_plies(&positions) })
}

#[derive(Serialize)]
pub struct Page {
    games: Vec<GameRow>,
    total: u32,
}

#[tauri::command]
pub fn list_games(app: State<App>, filter: Filter) -> Answer<Page> {
    let (games, total) = library(&app).list(&filter)?;
    Ok(Page { games, total })
}

#[tauri::command]
pub fn get_game(app: State<App>, id: i64) -> Answer<Option<GameRow>> {
    library(&app).get(id)
}

#[tauri::command]
pub fn get_review(app: State<App>, id: i64) -> Answer<Option<Review>> {
    let saved = library(&app).review(id)?;
    // A review saved by an older version may no longer fit; reviewing again replaces it.
    Ok(saved.and_then(|data| serde_json::from_str(&data).ok()))
}

#[tauri::command]
pub fn delete_game(app: State<App>, id: i64) -> Answer<()> {
    library(&app).delete(id)
}

/// Stores a game and returns its id.
#[tauri::command]
pub fn save_game(app: State<App>, game: ImportedGame, user: Option<String>) -> Answer<i64> {
    let mut library = library(&app);
    library.add(std::slice::from_ref(&game), user.as_deref())?;
    library.id_of(game.source, &game.external_id)?.ok_or("The game could not be saved.".into())
}

#[derive(Serialize)]
pub struct Imported {
    added: usize,
    found: usize,
    problems: Vec<String>,
}

#[tauri::command]
pub async fn import_pgn(app: State<'_, App>, text: String, user: Option<String>) -> Answer<Imported> {
    let (games, problems) = tauri::async_runtime::spawn_blocking(move || games_from_pgn(&text)).await.map_err(|e| e.to_string())?;
    let added = library(&app).add(&games, user.as_deref())?;
    Ok(Imported { added, found: games.len(), problems })
}

fn is_pgn(path: &str) -> bool {
    std::path::Path::new(path).extension().is_some_and(|e| e.eq_ignore_ascii_case("pgn") || e.eq_ignore_ascii_case("txt"))
}

/// Reads a PGN file the player chose. Older files are often not UTF-8, so odd bytes are tolerated.
#[tauri::command]
pub fn read_text_file(path: String) -> Answer<String> {
    if !is_pgn(&path) {
        return Err("Choose a .pgn or .txt file.".into());
    }
    let bytes = std::fs::read(&path).map_err(|e| format!("The file could not be opened: {e}"))?;
    Ok(String::from_utf8(bytes).unwrap_or_else(|e| e.into_bytes().iter().map(|&b| b as char).collect()))
}

#[tauri::command]
pub fn write_text_file(path: String, text: String) -> Answer<()> {
    if !is_pgn(&path) {
        return Err("Save the file as .pgn.".into());
    }
    std::fs::write(&path, text).map_err(|e| format!("The file could not be saved: {e}"))
}

/// Brings in new games from "chesscom" or "lichess", reporting the running total.
#[tauri::command]
pub async fn sync_games(app: State<'_, App>, site: String, username: String, progress: Channel<usize>) -> Answer<usize> {
    let username = username.trim().to_string();
    let marker = format!("sync.{site}.{}", username.to_lowercase());
    let last: Option<i64> = library(&app).setting(&marker)?.and_then(|v| v.parse().ok());
    // Look back a day, since a long game can finish after a shorter, later one.
    let since = last.map_or(0, |t| t - 86_400);
    let most = if last.is_some() { usize::MAX / 2 } else { FIRST_SYNC_GAMES };
    let (mut added, mut newest, mut problem) = (0, last.unwrap_or(0), None);
    let store = |games: Vec<ImportedGame>| {
        newest = games.iter().map(|g| g.played_at).max().unwrap_or(0).max(newest);
        match library(&app).add(&games, Some(&username)) {
            Ok(n) => added += n,
            Err(e) => problem = Some(e),
        }
        let _ = progress.send(added);
    };
    let client = Client::new()?;
    match site.as_str() {
        "chesscom" => client.chesscom(&username, since, most, store).await?,
        "lichess" => client.lichess(&username, since, most.min(100_000), store).await?,
        _ => return Err("That site is not supported.".into()),
    };
    if let Some(e) = problem {
        return Err(e);
    }
    library(&app).set_setting(&marker, &newest.to_string())?;
    Ok(added)
}

#[tauri::command]
pub fn get_setting(app: State<App>, key: String) -> Answer<Option<String>> {
    library(&app).setting(&key)
}

#[tauri::command]
pub fn set_setting(app: State<App>, key: String, value: String) -> Answer<()> {
    library(&app).set_setting(&key, &value)
}
