//! Human-like opponents: Maia-2 predicts what a player of a given rating would play.
use chess_core::Position;
use cozy_chess::{Color, Piece, Square};
use ort::environment::Environment;
use ort::session::{Session, builder::GraphOptimizationLevel};
use ort::value::Tensor;
use std::collections::HashMap;
use std::path::Path;
use std::sync::LazyLock;

const PLANES: usize = 18;
const SQUARES: usize = 64;
const PIECES: [Piece; 6] = [Piece::Pawn, Piece::Knight, Piece::Bishop, Piece::Rook, Piece::Queen, Piece::King];

/// The network's output order.
static MOVE_INDEX: LazyLock<HashMap<&'static str, usize>> =
    LazyLock::new(|| include_str!("../data/maia2-moves.txt").lines().enumerate().map(|(i, m)| (m, i)).collect());

pub struct Maia {
    session: Session,
    /// Must outlive the session, so it is declared after it.
    _environment: Environment,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Prediction {
    /// Every legal move with the chance a player of this strength picks it, likeliest first.
    pub moves: Vec<(String, f32)>,
    /// Expected score for the side to move, 0 to 1.
    pub win_chance: f32,
}

impl Maia {
    pub fn load(path: &Path) -> Result<Self, String> {
        let fail = |e: String| format!("The bot model could not be loaded: {e}");
        let environment = ort::init().with_telemetry(false).build().map_err(|e| fail(e.to_string()))?;
        let session = Session::builder(&environment)
            .map_err(|e| fail(e.to_string()))?
            .with_optimization_level(GraphOptimizationLevel::Level3)
            .map_err(|e| fail(e.to_string()))?
            .with_intra_threads(2)
            .map_err(|e| fail(e.to_string()))?
            .commit_from_file(path)
            .map_err(|e| fail(e.to_string()))?;
        Ok(Self { session, _environment: environment })
    }

    pub fn predict(&mut self, p: &Position, rating: u32, opponent: u32) -> Result<Prediction, String> {
        let fail = |e: ort::Error| format!("The bot could not think: {e}");
        let legal = p.legal_moves();
        if legal.is_empty() {
            return Err("There are no legal moves here.".into());
        }
        let board = Tensor::from_array(([1, PLANES, 8, 8], encode(p))).map_err(fail)?;
        let own = Tensor::from_array(([1], vec![rating_band(rating)])).map_err(fail)?;
        let other = Tensor::from_array(([1], vec![rating_band(opponent)])).map_err(fail)?;
        let output = self
            .session
            .run(ort::inputs!["board" => board, "rating" => own, "opponent" => other])
            .map_err(fail)?;
        let (_, policy) = output["policy"].try_extract_tensor::<f32>().map_err(fail)?;
        let (_, value) = output["value"].try_extract_tensor::<f32>().map_err(fail)?;

        let black = p.turn() == Color::Black;
        let logits: Vec<f32> = legal
            .iter()
            .map(|m| {
                // The network names castling by the king's standard squares, in any variant.
                let name = match (m.castle, m.to.starts_with('g')) {
                    (true, true) => "e1g1".to_string(),
                    (true, false) => "e1c1".to_string(),
                    _ if black => mirror(&m.uci),
                    _ => m.uci.clone(),
                };
                MOVE_INDEX.get(name.as_str()).map_or(f32::NEG_INFINITY, |&i| policy[i])
            })
            .collect();
        let top = logits.iter().copied().fold(f32::NEG_INFINITY, f32::max);
        let total: f32 = logits.iter().map(|l| (l - top).exp()).sum();
        let mut moves: Vec<(String, f32)> =
            legal.into_iter().zip(&logits).map(|(m, l)| (m.uci, (l - top).exp() / total)).collect();
        moves.sort_by(|a, b| b.1.total_cmp(&a.1));
        Ok(Prediction { moves, win_chance: value[0] })
    }
}

/// Bands of 100 points from below 1100 to 2000 and above.
fn rating_band(rating: u32) -> i64 {
    match rating {
        0..1100 => 0,
        1100..2000 => i64::from((rating - 1100) / 100 + 1),
        _ => 10,
    }
}

/// Flips a UCI move to the other side of the board.
fn mirror(uci: &str) -> String {
    uci.chars().map(|c| c.to_digit(10).map_or(c, |d| char::from_digit(9 - d, 10).unwrap_or(c))).collect()
}

/// The board as the network sees it, always from the side to move playing up the board.
fn encode(p: &Position) -> Vec<f32> {
    let board = p.board();
    let us = p.turn();
    let seen = |s: Square| if us == Color::White { s as usize } else { s as usize ^ 56 };
    let mut planes = vec![0.0; PLANES * SQUARES];
    for (i, piece) in PIECES.into_iter().enumerate() {
        for (offset, side) in [(0, us), (6, !us)] {
            for square in board.colored_pieces(side, piece) {
                planes[(i + offset) * SQUARES + seen(square)] = 1.0;
            }
        }
    }
    planes[12 * SQUARES..13 * SQUARES].fill(1.0);
    let (ours, theirs) = (board.castle_rights(us), board.castle_rights(!us));
    let rights = [ours.short, ours.long, theirs.short, theirs.long];
    for (i, _) in rights.iter().enumerate().filter(|(_, r)| r.is_some()) {
        planes[(13 + i) * SQUARES..(14 + i) * SQUARES].fill(1.0);
    }
    // The FEN names the en passant square only when the capture is legal, as in training.
    if let Some(square) = p.fen().split(' ').nth(3).and_then(|s| s.parse::<Square>().ok()) {
        planes[17 * SQUARES + seen(square)] = 1.0;
    }
    planes
}

/// Picks a move. Low temperatures favour the likeliest move, high ones add variety.
/// `roll` is a random number from 0 to 1.
pub fn choose(moves: &[(String, f32)], temperature: f32, roll: f32) -> Option<String> {
    let likeliest = moves.iter().max_by(|a, b| a.1.total_cmp(&b.1))?;
    if temperature <= 0.01 {
        return Some(likeliest.0.clone());
    }
    let weights: Vec<f32> = moves.iter().map(|(_, p)| (p / likeliest.1).powf(1.0 / temperature)).collect();
    let mut left = roll.clamp(0.0, 1.0) * weights.iter().sum::<f32>();
    for ((uci, _), weight) in moves.iter().zip(&weights) {
        left -= weight;
        if left < 0.0 {
            return Some(uci.clone());
        }
    }
    Some(likeliest.0.clone())
}
