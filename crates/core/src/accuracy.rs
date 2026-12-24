//! Win chances, accuracy and game phases, following the definitions Lichess publishes.
use crate::Position;
use cozy_chess::{BitBoard, Board, Color, Piece, Rank};
use serde::{Deserialize, Serialize};

const CP_CEILING: i32 = 1000;

/// An evaluation from White's point of view.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum Score {
    Cp(i32),
    /// Forced mate in this many moves; positive when White mates.
    Mate(i32),
    /// Checkmate is on the board: 1 if White won, -1 if Black won.
    Won(i32),
}

impl Score {
    /// White's chance of winning, 0 to 100.
    pub fn win_chance(self) -> f64 {
        let cp = match self {
            Score::Cp(cp) => cp.clamp(-CP_CEILING, CP_CEILING),
            Score::Mate(n) | Score::Won(n) => CP_CEILING * n.signum(),
        };
        50.0 + 50.0 * (2.0 / (1.0 + (-0.00368208 * f64::from(cp)).exp()) - 1.0)
    }

    /// The chance of winning for the given side, 0 to 100.
    pub fn win_chance_for(self, side: Color) -> f64 {
        match side {
            Color::White => self.win_chance(),
            Color::Black => 100.0 - self.win_chance(),
        }
    }
}

/// Accuracy of one move, 0 to 100, from the mover's win chance before and after it.
pub fn move_accuracy(before: f64, after: f64) -> f64 {
    if after >= before {
        return 100.0;
    }
    // The extra point allows for the engine itself being slightly off.
    let raw = 103.1668100711649 * (-0.04354415386753951 * (before - after)).exp() - 3.166924740191411;
    (raw + 1.0).clamp(0.0, 100.0)
}

/// Accuracy for (White, Black). `scores` holds the start position and then every move.
///
/// Averages a mean weighted by how volatile the game was around each move with a
/// harmonic mean, which punishes single bad moves.
pub fn game_accuracy(scores: &[Score], white_starts: bool) -> (Option<f64>, Option<f64>) {
    if scores.len() < 2 {
        return (None, None);
    }
    let chances: Vec<f64> = scores.iter().map(|s| s.win_chance()).collect();
    let window = ((chances.len() - 1) / 10).clamp(2, 8).min(chances.len());
    let weight = |move_index: usize| {
        let start = (move_index + 2).saturating_sub(window);
        deviation(&chances[start..start + window]).clamp(0.5, 12.0)
    };
    let side = |white: bool| {
        let moves: Vec<(f64, f64)> = (0..chances.len() - 1)
            .filter(|i| (i % 2 == 0) == (white == white_starts))
            .map(|i| {
                let (before, after) = (chances[i], chances[i + 1]);
                let accuracy = if white { move_accuracy(before, after) } else { move_accuracy(after, before) };
                (accuracy, weight(i))
            })
            .collect();
        if moves.is_empty() {
            return None;
        }
        let total: f64 = moves.iter().map(|(_, w)| w).sum();
        let weighted = moves.iter().map(|(a, w)| a * w).sum::<f64>() / total;
        let harmonic = moves.len() as f64 / moves.iter().map(|(a, _)| 1.0 / a.max(1.0)).sum::<f64>();
        Some((weighted + harmonic) / 2.0)
    };
    (side(true), side(false))
}

fn deviation(values: &[f64]) -> f64 {
    let mean = values.iter().sum::<f64>() / values.len() as f64;
    (values.iter().map(|v| (v - mean).powi(2)).sum::<f64>() / values.len() as f64).sqrt()
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Phase {
    Opening,
    Middlegame,
    Endgame,
}

/// The first positions (0 is the start) that belong to the middlegame and the endgame.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Division {
    pub middle: Option<usize>,
    pub end: Option<usize>,
}

impl Division {
    pub fn phase(&self, position: usize) -> Phase {
        if self.end.is_some_and(|e| position >= e) {
            Phase::Endgame
        } else if self.middle.is_some_and(|m| position >= m) {
            Phase::Middlegame
        } else {
            Phase::Opening
        }
    }
}

/// Finds where the opening and middlegame end, from piece counts, development and how
/// closely the two armies are entangled.
pub fn divide(positions: &[Position]) -> Division {
    let boards = || positions.iter().map(Position::board);
    let middle = boards().position(|b| pieces(b) <= 10 || back_rank_sparse(b) || mixedness(b) > 150);
    let end = middle.and_then(|_| boards().position(|b| pieces(b) <= 6));
    Division { middle: middle.filter(|&m| end.is_none_or(|e| m < e)), end }
}

fn pieces(b: &Board) -> usize {
    (b.occupied() & !(b.pieces(Piece::King) | b.pieces(Piece::Pawn))).len() as usize
}

fn back_rank_sparse(b: &Board) -> bool {
    let home = |c: Color| (b.colors(c) & Rank::First.relative_to(c).bitboard()).len();
    home(Color::White) < 4 || home(Color::Black) < 4
}

fn mixedness(b: &Board) -> i32 {
    let (white, black) = (b.colors(Color::White), b.colors(Color::Black));
    (0..49)
        .map(|i| {
            let (x, y) = (i % 7, i / 7);
            let region = BitBoard(0x0303 << (x + 8 * y));
            region_score(y + 1, (white & region).len(), (black & region).len())
        })
        .sum()
}

/// How contested a 2x2 region is; `y` runs from 1 at White's side to 7 at Black's.
fn region_score(y: i32, white: u32, black: u32) -> i32 {
    match (white, black) {
        (0, 1) => 1 + y,
        (0, 2) if y < 6 => 8 - y,
        (0, 3 | 4) if y < 7 => 10 - y,
        (1, 0) => 9 - y,
        (1, 1) => 5 + (4 - y).abs(),
        (1, 2) => 11 - y,
        (1, 3) => 12 - y,
        (2, 0) if y > 2 => y,
        (2, 1) => 3 + y,
        (2, 2) => 7,
        (3 | 4, 0) if y > 1 => 2 + y,
        (3, 1) => 4 + y,
        _ => 0,
    }
}
