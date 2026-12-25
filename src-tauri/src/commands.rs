use crate::App;
use chess_core::pgn::parse_game;
use chess_core::rating::Rating;
use chess_core::review::{EngineLine, Review, ReviewInput, review};
use chess_core::{Position, openings};
use chess_services::coach::Coach;
use chess_services::bots::{Human, LOOK, LOOK_LINES, Maia};
use chess_services::engine::{Engine, Limit, Setup, Snapshot};
use chess_services::library::{BotGame, Filter, GameRow, Library, games_from_pgn};
use chess_services::review_job::{Effort, analyse_game};
use chess_services::online::{Endgame, Link, Masters, game_link};
use chess_services::scout::{Dossier, Met, Rival};
use chess_services::sync::{Client, ImportedGame, Source};
use chess_services::training::{Best, Card, CardCounts, CardKind, Explored, Gap, Insights, Progress as Practice, Puzzle};
use serde::{Deserialize, Serialize};
use std::sync::MutexGuard;
use std::time::{Duration, Instant};
use tauri::State;
use tauri::ipc::Channel;
use tokio::sync::watch;

type Answer<T> = Result<T, String>;

const FIRST_SYNC_GAMES: usize = 500;
/// Enough to know someone by, and few enough to fetch while they wait.
const RIVAL_GAMES: usize = 300;
/// A closer look at a rival goes as deep as reviewing many of the player's own games at once does.
const STUDY_NODES: u64 = 250_000;
/// Shorter games have little to look at.
const STUDY_PLIES: u32 = 30;
const UPDATE_EVERY: Duration = Duration::from_millis(80);

fn processors() -> usize {
    std::thread::available_parallelism().map_or(4, |n| n.get())
}

fn library<'a>(app: &'a State<App>) -> MutexGuard<'a, Library> {
    // A panic elsewhere must not lock the player out of their games.
    app.library.lock().unwrap_or_else(|e| e.into_inner())
}

/// Replaces the current stop signal, ending whatever was listening to the old one.
pub fn fresh_stop(slot: &std::sync::Mutex<watch::Sender<bool>>) -> watch::Receiver<bool> {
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

async fn review_moves(app: &App, setup: Setup, nodes: u64, stop: watch::Receiver<bool>, on_progress: impl FnMut(usize, usize)) -> Answer<Review> {
    let mut positions = vec![Position::from_fen(&setup.fen, setup.chess960)?];
    for uci in &setup.moves {
        let mut next = positions[positions.len() - 1].clone();
        next.play_uci(uci)?;
        positions.push(next);
    }
    let effort = Effort { nodes: nodes.clamp(10_000, 50_000_000), multipv: 2, workers: (processors() / 2).clamp(1, 8) };
    let lines = analyse_game(&app.engine_path, &setup, effort, stop, on_progress).await?;
    let book_plies = if setup.chess960 { 0 } else { openings::book_plies(&positions) };
    review(&ReviewInput { start_fen: setup.fen, chess960: setup.chess960, moves: setup.moves, lines, book_plies })
}

/// Reviews a whole game, and stores the result when the game is in the library.
#[tauri::command]
pub async fn review_game(app: State<'_, App>, setup: Setup, nodes: u64, game_id: Option<i64>, now: i64, progress: Channel<Progress>) -> Answer<Review> {
    fresh_stop(&app.stop_analysis);
    let stop = fresh_stop(&app.stop_review);
    let result = review_moves(&app, setup, nodes, stop, |done, total| {
        let _ = progress.send(Progress { done, total });
    })
    .await?;
    if let Some(id) = game_id {
        let data = serde_json::to_string(&result).map_err(|e| e.to_string())?;
        let mut library = library(&app);
        library.save_review(id, &data, result.white.accuracy, result.black.accuracy)?;
        library.learn_from(id, &result, day(now))?;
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
    /// Plays like a person.
    Human(Human),
    /// Stockfish held to a rating, or at full strength.
    Engine { rating: Option<u32> },
}

/// What the opponents' engine is asked to do.
enum Ask {
    /// The best few moves, at full strength.
    Look,
    Move(Option<u32>),
}

async fn ask_opponent(app: &App, setup: &Setup, ask: Ask) -> Answer<(Vec<EngineLine>, Option<String>)> {
    let mut slot = app.opponent.lock().await;
    if slot.is_none() {
        *slot = Some(Engine::start(&app.engine_path, 1, 64).await?);
    }
    let engine = slot.as_mut().ok_or("The chess engine is not running.")?;
    let never = watch::channel(false).1;
    let work = async {
        let rating = if let Ask::Move(rating) = ask { rating } else { None };
        engine.set_option("UCI_LimitStrength", if rating.is_some() { "true" } else { "false" }).await?;
        if let Some(rating) = rating {
            engine.set_option("UCI_Elo", &rating.clamp(1320, 3190).to_string()).await?;
        }
        match ask {
            Ask::Look => engine.analyse(setup, LOOK, LOOK_LINES, never, |_| {}).await.map(|s| (s.lines, None)),
            Ask::Move(_) => engine.best_move(setup, Limit::Millis(700), never).await.map(|m| (vec![], Some(m))),
        }
    };
    let found = work.await;
    if found.is_err() {
        *slot = None; // start afresh next time
    }
    found
}

#[tauri::command]
pub async fn bot_move(app: State<'_, App>, setup: Setup, mind: Mind, opponent: u32) -> Answer<String> {
    let position = setup.position()?;
    let human = match mind {
        Mind::Engine { rating } => {
            return ask_opponent(&app, &setup, Ask::Move(rating)).await?.1.ok_or("The bot has no legal move.".into());
        }
        Mind::Human(human) => human,
    };
    let lines = if human.care > 0.0 { ask_opponent(&app, &setup, Ask::Look).await?.0 } else { vec![] };
    let (maia, path) = (app.maia.clone(), app.maia_path.clone());
    let think = move || {
        let mut slot = maia.lock().unwrap_or_else(|e| e.into_inner());
        if slot.is_none() {
            *slot = Some(Maia::load(&path)?);
        }
        let maia = slot.as_mut().ok_or("The bot model is not loaded.")?;
        let seen = maia.predict(&position, human.rating, opponent)?;
        human.pick(&position, &seen.moves, &lines, rand::random()).ok_or("The bot has no legal move.".to_string())
    };
    tauri::async_runtime::spawn_blocking(think).await.map_err(|e| e.to_string())?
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
pub fn bot_games(app: State<App>) -> Answer<Vec<BotGame>> {
    library(&app).bot_games()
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

pub fn is_pgn(path: &str) -> bool {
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

/// Saves a picture the interface has drawn, as PNG and nothing else.
#[tauri::command]
pub fn save_picture(path: String, data: Vec<u8>) -> Answer<()> {
    if !std::path::Path::new(&path).extension().is_some_and(|e| e.eq_ignore_ascii_case("png")) {
        return Err("Save the picture as .png.".into());
    }
    if !data.starts_with(b"\x89PNG\r\n\x1a\n") {
        return Err("The picture could not be made.".into());
    }
    std::fs::write(&path, data).map_err(|e| format!("The picture could not be saved: {e}"))
}

#[tauri::command]
pub fn write_text_file(path: String, text: String) -> Answer<()> {
    if !is_pgn(&path) {
        return Err("Save the file as .pgn.".into());
    }
    std::fs::write(&path, text).map_err(|e| format!("The file could not be saved: {e}"))
}

async fn fetch(site: Source, name: &str, since: i64, most: usize, on_games: impl FnMut(Vec<ImportedGame>)) -> Answer<usize> {
    let client = Client::new()?;
    match site {
        Source::ChessCom => client.chesscom(name, since, most, on_games).await,
        Source::Lichess => client.lichess(name, since, most.min(100_000), on_games).await,
        _ => Err("That site is not supported.".into()),
    }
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
    fetch(Source::from_name(&site), &username, since, most, store).await?;
    if let Some(e) = problem {
        return Err(e);
    }
    library(&app).set_setting(&marker, &newest.to_string())?;
    Ok(added)
}

/// Looks someone up: fetches their latest public games into a library of their own. False when it was cancelled.
#[tauri::command]
pub async fn look_up(app: State<'_, App>, site: Source, name: String, now: i64, progress: Channel<usize>) -> Answer<bool> {
    let name = name.trim().to_string();
    let mut stop = fresh_stop(&app.stop_look_up);
    let newest = app.rivals.newest(site, &name)?;
    // Look back a day, since a long game can finish after a shorter, later one.
    let since = newest.map_or(0, |t| t - 86_400);
    let mut found: Vec<ImportedGame> = Vec::new();
    let store = |games: Vec<ImportedGame>| {
        found.extend(games);
        let _ = progress.send(found.len());
    };
    tokio::select! {
        fetched = fetch(site, &name, since, RIVAL_GAMES, store) => fetched?,
        _ = stop.wait_for(|stop| *stop) => return Ok(false),
    };
    if found.is_empty() && newest.is_none() {
        return Err(format!("{name} has not played any games there yet."));
    }
    app.rivals.keep(site, &name, &found, now)?;
    Ok(true)
}

#[tauri::command]
pub fn cancel_look_up(app: State<App>) {
    fresh_stop(&app.stop_look_up);
}

#[tauri::command]
pub fn rivals(app: State<App>) -> Answer<Vec<Rival>> {
    app.rivals.list()
}

#[tauri::command]
pub fn forget_rival(app: State<App>, site: Source, name: String) -> Answer<()> {
    app.rivals.forget(site, &name)
}

#[tauri::command]
pub fn people_met(app: State<App>, count: u32) -> Answer<Vec<Met>> {
    library(&app).people_met(count)
}

/// What a rival's games say about them; none if they have not been looked up.
#[tauri::command]
pub fn dossier(app: State<App>, site: Source, name: String, speed: Option<String>) -> Answer<Option<Dossier>> {
    app.rivals.find(site, &name)?.map(|library| library.dossier(speed.as_deref())).transpose()
}

/// What a rival has played from a position, and how it went.
#[tauri::command]
pub fn rival_moves(app: State<App>, site: Source, name: String, fen: String, side: String, speed: Option<String>) -> Answer<Vec<Explored>> {
    let library = app.rivals.find(site, &name)?;
    library.map_or(Ok(vec![]), |library| library.explore_at(&fen, Some(&side), speed.as_deref()))
}

/// Has the engine look through a rival's latest games, and returns how many it finished.
#[tauri::command]
pub async fn study_rival(app: State<'_, App>, site: Source, name: String, speed: Option<String>, count: u32, progress: Channel<Progress>) -> Answer<u32> {
    fresh_stop(&app.stop_analysis);
    let stop = fresh_stop(&app.stop_review);
    let unknown = || format!("{name} has not been looked up yet.");
    let games = {
        let library = app.rivals.find(site, &name)?.ok_or_else(unknown)?;
        let ids = library.unstudied(speed.as_deref(), count.min(50), STUDY_PLIES)?;
        ids.into_iter().filter_map(|id| Some((id, moves_of(&library.get(id).ok()??.game.pgn)?))).collect::<Vec<_>>()
    };
    let total = games.iter().map(|(_, setup)| setup.moves.len() + 1).sum();
    let (mut before, mut finished) = (0, 0);
    for (id, setup) in games {
        let positions = setup.moves.len() + 1;
        let looked = review_moves(&app, setup, STUDY_NODES, stop.clone(), |done, _| {
            let _ = progress.send(Progress { done: before + done, total });
        });
        let result = match looked.await {
            // What was finished before stays.
            Err(_) if *stop.borrow() => break,
            result => result?,
        };
        before += positions;
        let data = serde_json::to_string(&result).map_err(|e| e.to_string())?;
        app.rivals.find(site, &name)?.ok_or_else(unknown)?.save_review(id, &data, result.white.accuracy, result.black.accuracy)?;
        finished += 1;
    }
    Ok(finished)
}

/// A game's main line, ready for the engine.
fn moves_of(pgn: &str) -> Option<Setup> {
    let tree = parse_game(pgn).ok()?;
    let moves = tree.mainline().into_iter().skip(1).map(|i| tree.nodes[i].uci.clone()).collect();
    Some(Setup { fen: tree.nodes[0].fen.clone(), moves, chess960: tree.chess960 })
}

#[tauri::command]
pub fn get_setting(app: State<App>, key: String) -> Answer<Option<String>> {
    library(&app).setting(&key)
}

#[tauri::command]
pub fn set_setting(app: State<App>, key: String, value: String) -> Answer<()> {
    library(&app).set_setting(&key, &value)
}

/// Times from the interface are seconds on the player's own clock, so days turn over at their midnight.
fn day(now: i64) -> i64 {
    now.div_euclid(86_400)
}

/// A puzzle at the player's level that they have not seen lately.
#[tauri::command]
pub fn next_puzzle(app: State<App>, theme: Option<String>) -> Answer<Option<Puzzle>> {
    let (rating, seen) = {
        let library = library(&app);
        (library.puzzle_rating()?.rating, library.recent_puzzles(3000)?)
    };
    let puzzles = app.puzzles.lock().unwrap_or_else(|e| e.into_inner());
    puzzles.next(rating.clamp(400.0, 3000.0) as u32, theme.as_deref(), &seen)
}

#[tauri::command]
pub fn answer_puzzle(app: State<App>, puzzle: Puzzle, solved: bool, now: i64) -> Answer<Rating> {
    library(&app).record_puzzle(&puzzle, solved, now)
}

/// Records a try that does not change the rating: in a rush, or at a puzzle missed before.
#[tauri::command]
pub fn log_puzzle(app: State<App>, puzzle: Puzzle, solved: bool, mode: String, now: i64) -> Answer<()> {
    library(&app).log_puzzle(&puzzle, solved, &mode, now)
}

/// Puzzles for a rush: easy to begin with, then harder and harder.
#[tauri::command]
pub fn puzzle_run(app: State<App>, count: u32) -> Answer<Vec<Puzzle>> {
    let (rating, seen) = {
        let library = library(&app);
        (library.puzzle_rating()?.rating, library.recent_puzzles(3000)?)
    };
    let from = (rating - 450.0).clamp(500.0, 1500.0) as u32;
    app.puzzles.lock().unwrap_or_else(|e| e.into_inner()).run(from, 28, count.min(80), &seen)
}

#[tauri::command]
pub fn missed_puzzles(app: State<App>, count: u32) -> Answer<Vec<Puzzle>> {
    let codes = library(&app).missed_puzzles(count)?;
    app.puzzles.lock().unwrap_or_else(|e| e.into_inner()).by_code(&codes)
}

/// Puzzles on one theme from easy to hard, for the end of a lesson.
#[tauri::command]
pub fn lesson_puzzles(app: State<App>, theme: String, from: u32, count: u32) -> Answer<Vec<Puzzle>> {
    let puzzles = app.puzzles.lock().unwrap_or_else(|e| e.into_inner());
    let mut found: Vec<Puzzle> = Vec::new();
    for i in 0..count.min(20) {
        let used: Vec<String> = found.iter().map(|p| p.code.clone()).collect();
        found.extend(puzzles.next(from + i * 40, Some(&theme), &used)?);
    }
    Ok(found)
}

#[tauri::command]
pub fn record_run(app: State<App>, mode: String, score: i64, now: i64) -> Answer<()> {
    library(&app).record_run(&mode, score, now)
}

#[tauri::command]
pub fn bests(app: State<App>, now: i64) -> Answer<Vec<Best>> {
    library(&app).bests(day(now))
}

/// Replies the player keeps meeting without a prepared answer.
#[tauri::command]
pub fn gaps(app: State<App>, side: String) -> Answer<Vec<Gap>> {
    library(&app).gaps(&side, 2)
}

/// Keeps a review made before its game was in the library.
#[tauri::command]
pub fn save_review(app: State<App>, id: i64, review: Review, now: i64) -> Answer<()> {
    let data = serde_json::to_string(&review).map_err(|e| e.to_string())?;
    let mut library = library(&app);
    library.save_review(id, &data, review.white.accuracy, review.black.accuracy)?;
    library.learn_from(id, &review, day(now)).map(drop)
}

/// Keeps the player's notes and side lines on a game in the library.
#[tauri::command]
pub fn save_study(app: State<App>, id: i64, pgn: String) -> Answer<()> {
    library(&app).save_study(id, &pgn)
}

#[tauri::command]
pub fn get_study(app: State<App>, id: i64) -> Answer<Option<String>> {
    library(&app).study(id)
}

/// What a link to a game leads to: a game already in the library, or its moves.
#[derive(Serialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum Linked {
    Saved(i64),
    Pgn(String),
}

#[tauri::command]
pub async fn open_link(app: State<'_, App>, link: String) -> Answer<Option<Linked>> {
    match game_link(&link) {
        None => Ok(None),
        Some(Link::Lichess(id)) => {
            let saved = library(&app).id_of(Source::Lichess, &id)?;
            Ok(Some(match saved {
                Some(id) => Linked::Saved(id),
                None => Linked::Pgn(app.online.lichess_game(&id).await?),
            }))
        }
        Some(Link::ChessCom(number)) => match library(&app).by_number(&number)? {
            Some(id) => Ok(Some(Linked::Saved(id))),
            None => Err("Chess.com only shares games through its Share button. Copy the PGN there and paste it here, or sync your account.".into()),
        },
    }
}

/// Text the player has copied, for the Paste button. Read only when they press it.
#[tauri::command]
pub fn copied_text() -> Answer<String> {
    let mut clipboard = arboard::Clipboard::new().map_err(|e| e.to_string())?;
    clipboard.get_text().map_err(|_| "Nothing is copied yet. Copy a game or position first.".into())
}

/// Colours the title bar like the app's frame. Windows 10 keeps its own colours.
#[tauri::command]
pub fn colour_frame(window: tauri::WebviewWindow, frame: u32, ink: u32) -> Answer<()> {
    use windows_sys::Win32::Graphics::Dwm::{DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR, DwmSetWindowAttribute};
    let handle = window.hwnd().map_err(|e| e.to_string())?.0;
    for (attribute, rgb) in [(DWMWA_CAPTION_COLOR, frame), (DWMWA_TEXT_COLOR, ink)] {
        // Windows wants blue first.
        let colour = ((rgb & 0xff) << 16) | (rgb & 0xff00) | ((rgb >> 16) & 0xff);
        // SAFETY: the handle belongs to a live window, and the value is a u32 of the size given.
        unsafe { DwmSetWindowAttribute(handle.cast(), attribute as u32, (&raw const colour).cast(), size_of::<u32>() as u32) };
    }
    Ok(())
}

#[tauri::command]
pub fn player_rating(app: State<App>) -> Answer<Option<u32>> {
    library(&app).player_rating()
}

#[tauri::command]
pub fn progress(app: State<App>, now: i64) -> Answer<Practice> {
    library(&app).progress(day(now))
}

/// Cards of one kind: all of them, or only those due today.
#[tauri::command]
pub fn cards(app: State<App>, kind: CardKind, due_only: bool, now: i64) -> Answer<Vec<Card>> {
    if due_only { library(&app).due_cards(kind, day(now), 40) } else { library(&app).cards(kind) }
}

#[tauri::command]
pub fn card_counts(app: State<App>, kind: CardKind, now: i64) -> Answer<CardCounts> {
    library(&app).card_counts(kind, day(now))
}

#[tauri::command]
pub fn answer_card(app: State<App>, id: i64, correct: bool, now: i64) -> Answer<()> {
    library(&app).answer_card(id, correct, day(now), now)
}

#[tauri::command]
pub fn delete_card(app: State<App>, id: i64) -> Answer<()> {
    library(&app).delete_card(id)
}

/// Adds one side's moves along a line to the repertoire, and returns how many are new.
#[tauri::command]
pub fn add_line(app: State<App>, side: String, moves: Vec<String>, name: String, now: i64) -> Answer<usize> {
    if side != "white" && side != "black" {
        return Err("Choose White or Black.".into());
    }
    library(&app).add_line(&side, &moves, &name, day(now))
}

#[tauri::command]
pub fn explore(app: State<App>, fen: String, side: Option<String>) -> Answer<Vec<Explored>> {
    library(&app).explore(&fen, side.as_deref())
}

#[tauri::command]
pub async fn masters(app: State<'_, App>, fen: String) -> Answer<Masters> {
    app.online.masters(&Position::from_fen(&fen, false)?).await
}

#[tauri::command]
pub async fn master_game(app: State<'_, App>, id: String) -> Answer<String> {
    app.online.master_game(&id).await
}

#[tauri::command]
pub async fn endgame(app: State<'_, App>, fen: String) -> Answer<Option<Endgame>> {
    app.online.endgame(&Position::from_fen(&fen, false)?).await
}

/// What the latest reviewed games say about the player, and how the week went.
#[tauri::command]
pub fn coach(app: State<App>, now: i64) -> Answer<Coach> {
    library(&app).coach(day(now))
}

#[tauri::command]
pub fn insights(app: State<App>) -> Answer<Insights> {
    library(&app).insights()
}

#[tauri::command]
pub fn back_up(app: State<App>, path: std::path::PathBuf) -> Answer<()> {
    library(&app).back_up(&path)
}

#[tauri::command]
pub fn restore(app: State<App>, path: std::path::PathBuf) -> Answer<()> {
    library(&app).restore(&path)
}

/// Whether the app had to start again because Windows stopped showing it.
#[tauri::command]
pub fn display_failed() -> bool {
    crate::rescue::after_failure(std::env::args(), crate::rescue::now())
}

/// The game file the app was opened with, once.
#[tauri::command]
pub fn opened_file(app: State<App>) -> Option<String> {
    app.opened.lock().unwrap_or_else(|e| e.into_inner()).take()
}

#[tauri::command]
pub fn show_notices(app: State<App>) -> Answer<()> {
    tauri_plugin_opener::open_path(&app.notices_path, None::<&str>).map_err(|e| format!("The licences could not be opened: {e}"))
}
