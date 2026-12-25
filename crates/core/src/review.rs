//! Game Review: turns engine lines into move classes, accuracy, key moments and
//! explanations. Everything stated here is checked against the board or the engine lines.
use crate::accuracy::{Division, Phase, Score, divide, game_accuracy, move_accuracy};
use crate::explain::{Case, Explanation, explain};
use crate::position::{Outcome, Position};
use crate::tactics::{captured, exchange, sacrifice};
use cozy_chess::Color;
use serde::{Deserialize, Serialize};

/// Fewer moves than this per side say nothing useful about accuracy.
const MIN_MOVES_FOR_ACCURACY: usize = 5;
const MIN_MOVES_FOR_PHASE: usize = 3;
const MAX_KEY_MOMENTS: usize = 6;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MoveClass {
    Brilliant,
    Great,
    Best,
    Excellent,
    Good,
    Book,
    Forced,
    Inaccuracy,
    Miss,
    Mistake,
    Blunder,
}

impl MoveClass {
    pub fn is_error(self) -> bool {
        self >= MoveClass::Inaccuracy
    }
}

/// One engine line, scored from White's side, with moves in UCI.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EngineLine {
    pub score: Score,
    pub pv: Vec<String>,
    #[serde(default)]
    pub depth: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ReviewInput {
    pub start_fen: String,
    pub chess960: bool,
    pub moves: Vec<String>,
    /// Engine lines, best first, for the start position and after every move. May be
    /// empty only where the game is over on the board.
    pub lines: Vec<Vec<EngineLine>>,
    /// How many opening moves are known theory.
    pub book_plies: usize,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ReviewedMove {
    pub uci: String,
    pub san: String,
    pub class: MoveClass,
    /// The mover's winning chances, 0 to 100.
    pub win_before: f64,
    pub win_after: f64,
    pub loss: f64,
    pub accuracy: f64,
    pub best_uci: Option<String>,
    pub best_san: Option<String>,
    /// How play goes on after the best move, itself included.
    #[serde(default)]
    pub best_line: Vec<String>,
    pub explanation: Explanation,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SideSummary {
    pub accuracy: Option<f64>,
    /// Opening, middlegame, endgame.
    pub phases: [Option<f64>; 3],
    pub counts: Vec<(MoveClass, u32)>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub moves: Vec<ReviewedMove>,
    pub scores: Vec<Score>,
    pub white: SideSummary,
    pub black: SideSummary,
    pub division: Division,
    /// Move indices worth stopping at, in game order.
    pub key_moments: Vec<usize>,
    /// The move after which the winner stayed ahead for good.
    pub turning_point: Option<usize>,
    pub summary: String,
}

pub fn review(input: &ReviewInput) -> Result<Review, String> {
    if input.lines.len() != input.moves.len() + 1 {
        return Err("The analysis does not cover every move.".into());
    }
    let start = Position::from_fen(&input.start_fen, input.chess960)?;
    let mut positions = vec![start];
    for uci in &input.moves {
        let mut next = positions[positions.len() - 1].clone();
        next.play_uci(uci)?;
        positions.push(next);
    }
    let scores = positions.iter().zip(&input.lines).map(|(p, l)| score_of(p, l)).collect::<Result<Vec<_>, _>>()?;

    let mut moves: Vec<ReviewedMove> = Vec::with_capacity(input.moves.len());
    for i in 0..input.moves.len() {
        let context = Context {
            before: &positions[i],
            after: &positions[i + 1],
            lines: &input.lines[i],
            reply: input.lines[i + 1].first().map_or(&[], |l| &l.pv),
            scores: (scores[i], scores[i + 1]),
            uci: &input.moves[i],
            in_book: i < input.book_plies,
            previous_loss: moves.last().map_or(0.0, |m| m.loss),
            recapture: i > 0 && is_recapture(&positions[i - 1], &input.moves[i - 1], &input.moves[i]),
        };
        moves.push(context.review()?);
    }

    let division = divide(&positions);
    let white_starts = positions[0].turn() == Color::White;
    let turning_point = turning_point(&scores);
    Ok(Review {
        white: side_summary(&moves, &scores, division, white_starts, true),
        black: side_summary(&moves, &scores, division, white_starts, false),
        key_moments: key_moments(&moves),
        summary: summarise(&scores, turning_point, &moves, &positions),
        turning_point,
        division,
        scores,
        moves,
    })
}

fn score_of(p: &Position, lines: &[EngineLine]) -> Result<Score, String> {
    match p.outcome() {
        Some(Outcome::WhiteMates) => Ok(Score::Won(1)),
        Some(Outcome::BlackMates) => Ok(Score::Won(-1)),
        Some(Outcome::Stalemate | Outcome::InsufficientMaterial) => Ok(Score::Cp(0)),
        _ => lines.first().map(|l| l.score).ok_or_else(|| "The analysis is missing a position.".into()),
    }
}

fn is_recapture(p: &Position, previous: &str, uci: &str) -> bool {
    let landed = |u: &str| u.get(2..4).map(str::to_string);
    p.parse_uci(previous).is_ok_and(|m| p.is_capture(m)) && landed(previous) == landed(uci)
}

/// Mate distance if the score is a forced mate for this side.
pub(crate) fn mate_for(score: Score, side: Color) -> Option<i32> {
    let sign = if side == Color::White { 1 } else { -1 };
    match score {
        Score::Mate(n) if n * sign > 0 => Some(n.abs()),
        _ => None,
    }
}

struct Context<'a> {
    before: &'a Position,
    after: &'a Position,
    lines: &'a [EngineLine],
    /// The engine's best continuation after the move.
    reply: &'a [String],
    scores: (Score, Score),
    uci: &'a str,
    in_book: bool,
    previous_loss: f64,
    recapture: bool,
}

impl Context<'_> {
    fn review(&self) -> Result<ReviewedMove, String> {
        let side = self.before.turn();
        let played = self.before.parse_uci(self.uci)?;
        let win_before = self.scores.0.win_chance_for(side);
        let win_after = self.scores.1.win_chance_for(side);
        let best = self.lines.first().and_then(|l| l.pv.first()).and_then(|u| self.before.parse_uci(u).ok());
        let is_best = best == Some(played);
        let loss = if is_best { 0.0 } else { (win_before - win_after).max(0.0) };
        let class = self.classify(is_best, win_before, win_after, loss);
        let shown_best = best.filter(|_| !is_best);
        Ok(ReviewedMove {
            uci: self.before.uci(played),
            san: self.before.san(played),
            class,
            win_before,
            win_after,
            loss,
            accuracy: move_accuracy(win_before, win_before - loss),
            best_uci: shown_best.map(|m| self.before.uci(m)),
            best_san: shown_best.map(|m| self.before.san(m)),
            best_line: self.lines.first().filter(|_| shown_best.is_some()).map(|l| l.pv.iter().take(8).cloned().collect()).unwrap_or_default(),
            explanation: explain(&Case {
                before: self.before,
                after: self.after,
                uci: self.uci,
                lines: self.lines,
                reply: self.reply,
                scores: self.scores,
                win: (win_before, win_after),
                class,
                recapture: self.recapture,
            }),
        })
    }

    fn classify(&self, is_best: bool, win_before: f64, win_after: f64, loss: f64) -> MoveClass {
        let side = self.before.turn();
        let choices = self.before.raw_moves().len();
        if choices == 1 {
            return MoveClass::Forced;
        }
        if self.in_book && loss < 5.0 {
            return MoveClass::Book;
        }
        let runner_up = self.lines.get(1).map(|l| l.score.win_chance_for(side));
        if let Some(second) = runner_up.filter(|_| loss <= 2.0) {
            if win_after >= 55.0 && second < 90.0 && sacrifice(self.before, self.uci).is_some() {
                return MoveClass::Brilliant;
            }
            // A great move is hard to find and decides something: every alternative must
            // fail to keep the win, or the balance.
            let takes = self.before.parse_uci(self.uci).is_ok_and(|mv| captured(self.before, mv).is_some());
            let obvious = self.recapture
                || choices < 4
                || matches!(self.scores.1, Score::Won(_))
                || takes && exchange(self.before, self.uci) >= 0;
            if is_best && win_before - second >= 10.0 && second < 75.0 && win_after >= 45.0 && !obvious {
                return MoveClass::Great;
            }
        }
        if is_best {
            return MoveClass::Best;
        }
        let had_chance = self.previous_loss >= 10.0 || mate_for(self.scores.0, side).is_some();
        if loss >= 10.0 && had_chance && win_before >= 65.0 && win_after >= 40.0 {
            return MoveClass::Miss;
        }
        match loss {
            l if l <= 2.0 => MoveClass::Excellent,
            l if l <= 5.0 => MoveClass::Good,
            l if l <= 10.0 => MoveClass::Inaccuracy,
            l if l <= 20.0 => MoveClass::Mistake,
            _ => MoveClass::Blunder,
        }
    }
}

fn side_summary(moves: &[ReviewedMove], scores: &[Score], division: Division, white_starts: bool, white: bool) -> SideSummary {
    let is_ours = |i: usize| i.is_multiple_of(2) == (white == white_starts);
    let ours = |range: std::ops::Range<usize>| range.filter(|&i| is_ours(i)).count();
    let accuracy = |from: usize, to: usize, minimum: usize| {
        if from >= to || ours(from..to) < minimum {
            return None;
        }
        let starts = white_starts == from.is_multiple_of(2);
        let (w, b) = game_accuracy(&scores[from..=to], starts);
        if white { w } else { b }
    };
    let total = moves.len();
    let end = division.end.unwrap_or(total).min(total);
    let middle = division.middle.unwrap_or(end).min(end);
    let mut counts: Vec<(MoveClass, u32)> = Vec::new();
    for (_, m) in moves.iter().enumerate().filter(|(i, _)| is_ours(*i)) {
        match counts.iter_mut().find(|(c, _)| *c == m.class) {
            Some((_, n)) => *n += 1,
            None => counts.push((m.class, 1)),
        }
    }
    counts.sort();
    let phase = |p: Phase| match p {
        Phase::Opening => accuracy(0, middle, MIN_MOVES_FOR_PHASE),
        Phase::Middlegame => accuracy(middle, end, MIN_MOVES_FOR_PHASE),
        Phase::Endgame => accuracy(end, total, MIN_MOVES_FOR_PHASE),
    };
    SideSummary {
        accuracy: accuracy(0, total, MIN_MOVES_FOR_ACCURACY),
        phases: [phase(Phase::Opening), phase(Phase::Middlegame), phase(Phase::Endgame)],
        counts,
    }
}

fn key_moments(moves: &[ReviewedMove]) -> Vec<usize> {
    let weight = |m: &ReviewedMove| match m.class {
        MoveClass::Mistake | MoveClass::Blunder | MoveClass::Miss => m.loss,
        MoveClass::Brilliant => 60.0,
        MoveClass::Great => 15.0,
        _ => 0.0,
    };
    let mut ranked: Vec<usize> = (0..moves.len()).filter(|&i| weight(&moves[i]) > 0.0).collect();
    ranked.sort_by(|&a, &b| weight(&moves[b]).total_cmp(&weight(&moves[a])));
    ranked.truncate(MAX_KEY_MOMENTS);
    ranked.sort_unstable();
    ranked
}

fn winner(scores: &[Score]) -> Option<Color> {
    let last = scores.last()?.win_chance();
    if last >= 75.0 {
        Some(Color::White)
    } else {
        (last <= 25.0).then_some(Color::Black)
    }
}

fn turning_point(scores: &[Score]) -> Option<usize> {
    let side = winner(scores)?;
    scores.iter().rposition(|s| s.win_chance_for(side) < 60.0)
}

fn summarise(scores: &[Score], turning: Option<usize>, moves: &[ReviewedMove], positions: &[Position]) -> String {
    let name = |c: Color| if c == Color::White { "White" } else { "Black" };
    let Some(side) = winner(scores) else {
        let ahead = |side: Color| scores.iter().any(|s| s.win_chance_for(side) >= 65.0);
        return match (ahead(Color::White), ahead(Color::Black)) {
            (true, true) => "Both sides had chances, and neither kept a lasting advantage.".into(),
            (false, false) if moves.iter().any(|m| matches!(m.class, MoveClass::Mistake | MoveClass::Blunder | MoveClass::Miss)) => {
                "Neither side got far ahead, though there were chances.".into()
            }
            (false, false) => "A balanced game from start to finish.".into(),
            (white, _) => format!("{} was ahead for a while, but did not keep it.", name(if white { Color::White } else { Color::Black })),
        };
    };
    let Some(i) = turning else { return format!("{} was ahead throughout.", name(side)) };
    let ply = positions[i].ply() + 1;
    let dots = if ply % 2 == 1 { "." } else { "..." };
    let at = format!("{}{dots} {}", ply.div_ceil(2), moves[i].san);
    let was_losing = scores[i].win_chance_for(side) < 40.0;
    let state = if was_losing { format!("{} was ahead", name(!side)) } else { "The game was level".into() };
    format!("{state} until {at}. {} took over there and never let go.", name(side))
}
