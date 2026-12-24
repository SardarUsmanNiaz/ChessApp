//! The chess rules for the interface. Thin on purpose: all logic lives in `chess-core`.
use chess_core::{GameTree, MoveInfo, Outcome, Position, pgn};
use serde::Serialize;
use wasm_bindgen::prelude::*;

type Result<T> = std::result::Result<T, JsError>;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct View {
    fen: String,
    white_to_move: bool,
    ply: u32,
    check: bool,
    moves: Vec<MoveInfo>,
    outcome: Option<Outcome>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct Played {
    played: MoveInfo,
    view: View,
}

fn error(message: String) -> JsError {
    JsError::new(&message)
}

fn give(value: &impl Serialize) -> Result<JsValue> {
    let serializer = serde_wasm_bindgen::Serializer::json_compatible();
    value.serialize(&serializer).map_err(|e| error(e.to_string()))
}

fn view(p: &Position, earlier: &[Position]) -> View {
    let fen = p.fen();
    View {
        white_to_move: fen.split(' ').nth(1) == Some("w"),
        ply: p.ply(),
        check: p.in_check(),
        moves: p.legal_moves(),
        outcome: p.outcome_with_history(earlier),
        fen,
    }
}

#[wasm_bindgen]
pub fn look(fen: &str, chess960: bool) -> Result<JsValue> {
    give(&view(&Position::from_fen(fen, chess960).map_err(error)?, &[]))
}

/// Plays a move given in UCI or SAN. `history` holds the earlier positions, for repetition.
#[wasm_bindgen]
pub fn play(fen: &str, text: &str, chess960: bool, history: Vec<String>) -> Result<JsValue> {
    let mut p = Position::from_fen(fen, chess960).map_err(error)?;
    let mut earlier: Vec<Position> = history.iter().filter_map(|f| Position::from_fen(f, chess960).ok()).collect();
    earlier.push(p.clone());
    let played = p.play_uci(text).or_else(|_| p.play_san(text)).map_err(error)?;
    give(&Played { played, view: view(&p, &earlier) })
}

/// Names the moves of an engine line, stopping at the first one that does not fit.
#[wasm_bindgen]
pub fn line(fen: &str, moves: Vec<String>, chess960: bool) -> Result<JsValue> {
    let mut p = Position::from_fen(fen, chess960).map_err(error)?;
    let named: Vec<(MoveInfo, String)> =
        moves.iter().map_while(|uci| p.play_uci(uci).ok().map(|m| (m, p.fen()))).collect();
    give(&named)
}

#[wasm_bindgen]
pub fn chess960_start(number: u32) -> String {
    Position::chess960(number).fen()
}

/// Reads every game in a PGN text. Games that cannot be read are returned as messages.
#[wasm_bindgen]
pub fn read_pgn(text: &str) -> Result<JsValue> {
    let games: Vec<std::result::Result<GameTree, String>> = pgn::split_games(text).into_iter().map(pgn::parse_game).collect();
    let errors: Vec<&String> = games.iter().filter_map(|g| g.as_ref().err()).collect();
    let trees: Vec<&GameTree> = games.iter().filter_map(|g| g.as_ref().ok()).collect();
    give(&(trees, errors))
}

#[wasm_bindgen]
pub fn write_pgn(tree: JsValue) -> Result<String> {
    let tree: GameTree = serde_wasm_bindgen::from_value(tree).map_err(|e| error(e.to_string()))?;
    Ok(tree.to_pgn())
}
