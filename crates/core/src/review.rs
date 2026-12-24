//! Game Review: turns engine lines into move classes, accuracy, key moments and
//! explanations. Everything stated here is checked against the board or the engine lines.
use crate::accuracy::{Division, Phase, Score, divide, game_accuracy, move_accuracy};
use crate::position::{Outcome, Position};
use crate::tactics::{captured, Motif, Target, exchange, join, line_result, motifs, piece_name, sacrifice};
use cozy_chess::{Color, Piece};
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
pub struct Explanation {
    /// What the move did.
    pub text: String,
    /// What was better, when something was.
    pub best_text: Option<String>,
    /// Motifs behind `text`: the move's own, or the refutation's for a bad move.
    pub motifs: Vec<Motif>,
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
fn mate_for(score: Score, side: Color) -> Option<i32> {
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
            explanation: self.explain(class, win_before, win_after),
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

    fn explain(&self, class: MoveClass, win_before: f64, win_after: f64) -> Explanation {
        if class.is_error() {
            let (text, motifs) = self.explain_error(win_before, win_after);
            return Explanation { text, best_text: self.explain_best(), motifs };
        }
        let motifs = motifs(self.before, self.uci);
        let best_text = matches!(class, MoveClass::Good).then(|| self.explain_best()).flatten();
        Explanation { text: self.explain_strength(class, win_after, &motifs), best_text, motifs }
    }

    fn explain_strength(&self, class: MoveClass, win_after: f64, motifs: &[Motif]) -> String {
        match motifs.first() {
            Some(Motif::BackRankMate) => return "Checkmate, on the back rank.".into(),
            Some(Motif::SmotheredMate) => return "Checkmate: the king is smothered by its own pieces.".into(),
            Some(Motif::Checkmate) => return "Checkmate.".into(),
            _ => {}
        }
        match class {
            MoveClass::Forced => return "The only legal move.".into(),
            MoveClass::Book => return "A known opening move.".into(),
            _ => {}
        }
        let mate = mate_for(self.scores.0, self.before.turn());
        let mut line = vec![self.uci.to_string()];
        line.extend(self.reply.iter().cloned());
        let won = line_result(self.before, &line).and_then(|r| r.phrase).filter(|_| !self.recapture);
        if class == MoveClass::Brilliant {
            let piece = sacrifice(self.before, self.uci).map_or("piece", piece_name);
            return match (mate, won) {
                (Some(n), _) => format!("Gives up the {piece} to force mate in {n}."),
                (None, Some(won)) => format!("Offers the {piece} and comes out ahead, winning {won}."),
                _ => format!("Offers the {piece}, and winning chances still stand at {win_after:.0}%."),
            };
        }
        if let Some(n) = mate {
            return format!("Keeps a forced mate in {n}.");
        }
        let action = motifs.iter().find_map(|m| describe(m, false));
        match (action, won) {
            (Some(action), Some(won)) => capitalise(&format!("{action} and wins {won}.")),
            (Some(action), None) => capitalise(&format!("{action}.")),
            (None, Some(won)) => format!("Wins {won}."),
            _ if class == MoveClass::Great => {
                let second = self.lines.get(1).map_or(0.0, |l| l.score.win_chance_for(self.before.turn()));
                format!("The only move that works. The next best leaves winning chances of {second:.0}%.")
            }
            _ if self.recapture => "Takes back.".into(),
            _ if class == MoveClass::Best => "The engine's first choice.".into(),
            _ => "As good as the engine's first choice, or very close.".into(),
        }
    }

    /// Explains an error by the reply that proves it.
    fn explain_error(&self, win_before: f64, win_after: f64) -> (String, Vec<Motif>) {
        let side = self.before.turn();
        let fall = || format!("Winning chances fall from {win_before:.0}% to {win_after:.0}%.");
        let Some((uci, reply)) = self.reply.first().and_then(|u| Some((u, self.after.parse_uci(u).ok()?))) else {
            return (fall(), Vec::new());
        };
        let san = self.after.san(reply);
        let found = motifs(self.after, uci);
        let mate = mate_for(self.scores.1, !side).filter(|_| mate_for(self.scores.0, !side).is_none());
        if let Some(n) = mate {
            return (format!("Allows mate in {n} with {san}."), found);
        }
        if self.after.is_capture(reply) && exchange(self.after, uci) >= 2 {
            let victim = self.after.board().piece_on(reply.to).unwrap_or(Piece::Pawn);
            return (format!("Leaves the {} on {} to be taken by {san}.", piece_name(victim), reply.to), found);
        }
        let won = line_result(self.after, self.reply).and_then(|r| r.phrase);
        let action = found.iter().find_map(|m| describe(m, false));
        let text = match (action, won) {
            (Some(action), Some(won)) => format!("Allows {san}, which {action} and wins {won}."),
            (Some(action), None) => format!("Allows {san}, which {action}."),
            (None, Some(won)) => format!("Allows {san}, winning {won}."),
            (None, None) => fall(),
        };
        (text, found)
    }

    fn explain_best(&self) -> Option<String> {
        let line = self.lines.first()?;
        let uci = line.pv.first()?;
        let mv = self.before.parse_uci(uci).ok()?;
        let san = self.before.san(mv);
        if let Some(n) = mate_for(line.score, self.before.turn()) {
            return Some(if n == 1 { format!("{san} was checkmate.") } else { format!("{san} forced mate in {n}.") });
        }
        if self.recapture_by(uci) {
            return Some(format!("{san} was best, taking back."));
        }
        let action = motifs(self.before, uci).iter().find_map(|m| describe(m, true));
        let won = line_result(self.before, &line.pv).and_then(|r| r.phrase);
        Some(match (action, won) {
            (Some(action), Some(won)) => format!("{san} was best, {action} and winning {won}."),
            (Some(action), None) => format!("{san} was best, {action}."),
            (None, Some(won)) => format!("{san} was best, winning {won}."),
            (None, None) => format!("{san} was best."),
        })
    }

    fn recapture_by(&self, uci: &str) -> bool {
        self.recapture && uci.get(2..4) == self.uci.get(2..4)
    }
}

fn describe(motif: &Motif, gerund: bool) -> Option<String> {
    let name = |t: &Target| Piece::try_from(t.piece).map_or("piece", piece_name);
    let verb = |plain: &'static str, ing: &'static str| if gerund { ing } else { plain };
    Some(match motif {
        Motif::Fork { targets } => {
            let names: Vec<String> = targets.iter().map(|t| name(t).to_string()).collect();
            let two_alike = names.len() == 2 && names[0] == names[1];
            let list = if two_alike { format!("both {}s", names[0]) } else { format!("the {}", join(&names)) };
            format!("{} {list}", verb("forks", "forking"))
        }
        Motif::Pin { pinned, behind } => format!("{} the {} to the {}", verb("pins", "pinning"), name(pinned), name(behind)),
        Motif::Skewer { front, behind } => format!("{} the {} and {}", verb("skewers", "skewering"), name(front), name(behind)),
        Motif::DiscoveredAttack { target } => format!("{} an attack on the {}", verb("uncovers", "uncovering"), name(target)),
        Motif::DoubleCheck => verb("gives double check", "giving double check").into(),
        Motif::Promotion => verb("promotes", "promoting").into(),
        Motif::BackRankMate | Motif::SmotheredMate | Motif::Checkmate => return None,
    })
}

fn capitalise(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map_or(String::new(), |c| c.to_uppercase().chain(chars).collect())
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
        let calm = scores.iter().all(|s| (s.win_chance() - 50.0).abs() < 15.0);
        let text = if calm { "A balanced game from start to finish." } else { "Both sides had chances, and neither kept a lasting advantage." };
        return text.into();
    };
    let Some(i) = turning else { return format!("{} was ahead throughout.", name(side)) };
    let ply = positions[i].ply() + 1;
    let dots = if ply % 2 == 1 { "." } else { "..." };
    let at = format!("{}{dots} {}", ply.div_ceil(2), moves[i].san);
    let was_losing = scores[i].win_chance_for(side) < 40.0;
    let state = if was_losing { format!("{} was ahead", name(!side)) } else { "The game was level".into() };
    format!("{state} until {at}. {} took over there and never let go.", name(side))
}
