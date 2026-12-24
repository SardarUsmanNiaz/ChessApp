//! Puts a verdict into words. A mistake is explained by playing out two lines from the same
//! position, what happened and what was better, and naming what is true of the first and not
//! of the second. If there is no such thing, only the change in winning chances is given.
use crate::accuracy::Score;
use crate::position::Position;
use crate::review::{EngineLine, MoveClass, mate_for};
use crate::tactics::{
    LineResult, Motif, Target, attacks, captured, exchange, join, line_result, motifs, piece_name, sacrifice, value, winnable,
};
use cozy_chess::{BitBoard, Board, Color, File, Move, Piece, Rank, Square};
use serde::{Deserialize, Serialize};

/// What a mistake is about, for finding patterns over many games.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum About {
    /// Lets the other side force mate.
    Mated,
    /// Had a forced mate.
    MissedMate,
    /// A piece could simply be taken.
    Hanging,
    Fork,
    Pin,
    Skewer,
    Discovery,
    Trap,
    /// Lost material in some other way.
    Material,
    /// Something could simply have been taken.
    MissedCapture,
    /// Could have won material in more than one step.
    MissedWin,
    KingSafety,
    /// A piece was driven off, with gain of time.
    Chased,
    /// Allowed or missed an attack that had to be answered.
    Threat,
    PassedPawn,
    Pawns,
    Trade,
    Development,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Explanation {
    /// What the move did.
    pub text: String,
    /// What was better, when something was.
    pub best_text: Option<String>,
    /// Motifs behind `text`: the move's own, or the refutation's for a bad move.
    pub motifs: Vec<Motif>,
    /// What a mistake is about; none when no reason could be proven.
    pub about: Option<About>,
    /// The moves after this one that show it.
    pub line: Vec<String>,
    /// The squares it is about.
    pub marks: Vec<String>,
}

impl Explanation {
    /// The same for someone who is about to look for the better move, so without naming it.
    pub fn hint(&self, best_san: &str) -> String {
        if !self.text.contains(best_san) {
            return self.text.clone();
        }
        match self.about {
            Some(About::MissedMate) => "There was a forced mate.",
            _ if self.text.contains(&format!("{best_san} wins")) || self.text.contains(" wins ") => "There was a way to win material.",
            _ => "There was something stronger.",
        }
        .into()
    }

    /// What a mistake is about, also for reviews from before that was recorded.
    pub fn theme(&self) -> Option<About> {
        self.about.or_else(|| self.motifs.first().map(about))
    }
}

pub(crate) struct Case<'a> {
    pub before: &'a Position,
    pub after: &'a Position,
    pub uci: &'a str,
    pub lines: &'a [EngineLine],
    /// The engine's best continuation after the move.
    pub reply: &'a [String],
    pub scores: (Score, Score),
    /// The mover's winning chances before and after.
    pub win: (f64, f64),
    pub class: MoveClass,
    pub recapture: bool,
}

pub(crate) fn explain(case: &Case) -> Explanation {
    if case.class.is_error() {
        return Explanation { best_text: case.best_text(), ..case.error() };
    }
    let motifs = motifs(case.before, case.uci);
    let best_text = matches!(case.class, MoveClass::Good).then(|| case.best_text()).flatten();
    Explanation { text: case.strength(&motifs), best_text, motifs, ..Default::default() }
}

/// How much of the engine's line is shown when there is no reason to point at.
const FOLLOW: usize = 6;

/// A reason, with how much it tells.
struct Fact {
    weight: u32,
    about: About,
    text: String,
    /// How many moves of the line are needed to see it, the played move included.
    plies: usize,
    marks: Vec<Square>,
}

impl Case<'_> {
    fn best(&self) -> &[String] {
        self.lines.first().map_or(&[], |l| &l.pv)
    }

    /// The played move and how the engine goes on.
    fn played(&self) -> Vec<String> {
        std::iter::once(self.uci.to_string()).chain(self.reply.iter().cloned()).collect()
    }

    fn strength(&self, motifs: &[Motif]) -> String {
        match motifs.first() {
            Some(Motif::BackRankMate) => return "Checkmate, on the back rank.".into(),
            Some(Motif::SmotheredMate) => return "Checkmate: the king is smothered by its own pieces.".into(),
            Some(Motif::Checkmate) => return "Checkmate.".into(),
            _ => {}
        }
        match self.class {
            MoveClass::Forced => return "The only legal move.".into(),
            MoveClass::Book => return "A known opening move.".into(),
            _ => {}
        }
        let mate = mate_for(self.scores.0, self.before.turn());
        let won = line_result(self.before, &self.played()).and_then(|r| r.phrase).filter(|_| !self.recapture);
        if self.class == MoveClass::Brilliant {
            let piece = sacrifice(self.before, self.uci).map_or("piece", piece_name);
            return match (mate, won) {
                (Some(n), _) => format!("Gives up the {piece} to force mate in {n}."),
                (None, Some(won)) => format!("Offers the {piece} and comes out ahead, winning {won}."),
                _ => format!("Offers the {piece}, and winning chances still stand at {:.0}%.", self.win.1),
            };
        }
        if let Some(n) = mate {
            return format!("Keeps a forced mate in {n}.");
        }
        let action = motifs.iter().find_map(|m| describe(m, false));
        let deed = || deed(self.before, self.uci).map(|d| capitalise(&format!("{}.", d.0)));
        match (action, won) {
            (Some(action), Some(won)) => capitalise(&format!("{action} and wins {won}.")),
            (Some(action), None) => capitalise(&format!("{action}.")),
            (None, Some(won)) => format!("Wins {won}."),
            _ if self.class == MoveClass::Great => {
                let second = self.lines.get(1).map_or(0.0, |l| l.score.win_chance_for(self.before.turn()));
                format!("The only move that works. The next best leaves winning chances of {second:.0}%.")
            }
            _ if self.recapture => "Takes back.".into(),
            _ => deed().unwrap_or_else(|| {
                let first = self.class == MoveClass::Best;
                if first { "The engine's first choice." } else { "As good as the engine's first choice, or very close." }.into()
            }),
        }
    }

    fn error(&self) -> Explanation {
        let side = self.before.turn();
        let played = self.played();
        let answer = self.reply.first().and_then(|u| self.after.parse_uci(u).ok());
        let answers = self.reply.first().map_or(Vec::new(), |u| motifs(self.after, u));
        let say = |about, text: String, plies: usize, marks: Vec<Square>| Explanation {
            text,
            about: Some(about),
            line: self.reply.iter().take(plies.saturating_sub(1)).cloned().collect(),
            marks: marks.iter().map(Square::to_string).collect(),
            motifs: answers.clone(),
            ..Default::default()
        };

        let allowed = mate_for(self.scores.1, !side).filter(|_| mate_for(self.scores.0, !side).is_none());
        if let (Some(n), Some(mv)) = (allowed, answer) {
            let king = self.after.board().king(side);
            return say(About::Mated, format!("Allows mate in {n} with {}.", self.after.san(mv)), self.reply.len().min(2 * n as usize) + 1, vec![king]);
        }
        let ours = line_result(self.before, &played);
        let theirs = line_result(self.before, self.best());
        let (cost, chance) = (ours.as_ref().map_or(0, |r| r.gain), theirs.as_ref().map_or(0, |r| r.gain));
        let missed = mate_for(self.scores.0, side).filter(|_| mate_for(self.scores.1, side).is_none());
        if let (Some(n), Some(best)) = (missed.filter(|_| cost > -3), self.best_san()) {
            let text = if n == 1 { format!("Misses checkmate with {best}.") } else { format!("Misses mate in {n} with {best}.") };
            return say(About::MissedMate, text, 0, vec![self.after.board().king(!side)]);
        }
        if let (Some(ours), Some(theirs), true) = (&ours, &theirs, cost < chance) {
            // Both lines were counted from the same position, so the difference is what the move cost.
            let lost = answer.filter(|_| cost < 0).and_then(|mv| self.loss(mv, ours, &answers));
            let gave_more = -cost >= chance;
            if let Some(fact) = lost.filter(|_| gave_more).or_else(|| self.missed_win(ours, theirs)) {
                return say(fact.about, fact.text, fact.plies, fact.marks);
            }
        }
        let (mine, better) = (Play::out(self.before, &played), Play::out(self.before, self.best()));
        let fact = self.differences(&mine, &better, &answers).into_iter().max_by_key(|f| f.weight);
        // Material that was won does not make up for it.
        let won = ours.filter(|r| r.gain > chance).and_then(|r| self.taken(&r));
        match (fact, won) {
            (Some(f), Some(won)) if f.plies == 0 => say(f.about, format!("Wins {won}, but {}", uncapitalise(&f.text)), 0, f.marks),
            (Some(f), Some(won)) => say(f.about, format!("Wins {won}, but there is a price. {}", f.text), f.plies, f.marks),
            (Some(f), None) => say(f.about, f.text, f.plies, f.marks),
            (None, won) => {
                let (before, after) = self.win;
                let fall = format!("inning chances fall from {before:.0}% to {after:.0}%.");
                Explanation {
                    text: won.map_or(format!("W{fall}"), |won| format!("Wins {won}, but w{fall}")),
                    line: self.reply.iter().take(FOLLOW).cloned().collect(),
                    motifs: answers,
                    ..Default::default()
                }
            }
        }
    }

    /// What the played line wins, if the move itself starts winning it.
    fn taken(&self, ours: &LineResult) -> Option<String> {
        let at_once: Vec<String> = self.played().into_iter().take(4).collect();
        let soon = line_result(self.before, &at_once).is_some_and(|r| r.gain > 0);
        ours.phrase.clone().filter(|_| soon && !self.recapture)
    }

    /// How material is lost to the reply.
    fn loss(&self, mv: Move, ours: &LineResult, answers: &[Motif]) -> Option<Fact> {
        let cost = ours.cost.as_deref()?;
        let san = self.after.san(mv);
        let fact = |about, text, marks| Some(Fact { weight: 100, about, text, plies: ours.plies, marks });
        let victim = captured(self.after, mv).filter(|_| self.reply.first().is_some_and(|u| exchange(self.after, u) >= 2));
        if let (Some(piece), true) = (victim, ours.gain <= -2) {
            let name = piece_name(piece);
            let took = self.before.parse_uci(self.uci).ok().and_then(|m| captured(self.before, m));
            return if took.is_some() {
                fact(About::Hanging, format!("Loses {cost} after {san}."), vec![mv.to])
            } else if let Some(from) = self.stopped_guarding(mv.to) {
                fact(About::Hanging, format!("The {from} no longer protects the {name} on {}, and {san} takes it.", mv.to), vec![mv.to])
            } else {
                fact(About::Hanging, format!("Leaves the {name} on {} to be taken by {san}.", mv.to), vec![mv.to])
            };
        }
        if let Some((gone, prize)) = defender_taken(self.after, self.reply) {
            return fact(About::Material, format!("Allows {san}, which removes the {} protecting the {} and wins {cost}.", gone.1, prize.1), vec![gone.0, prize.0]);
        }
        let action = answers.iter().find_map(|m| Some((about(m), describe(m, false)?, squares(m))));
        match action {
            Some((kind, action, marks)) => fact(kind, format!("Allows {san}, which {action} and wins {cost}."), marks),
            None => {
                // A pawn that can simply be taken is loose, like a piece.
                let loose = self.reply.first().is_some_and(|u| exchange(self.after, u) > 0);
                fact(if loose { About::Hanging } else { About::Material }, format!("Allows {san}, winning {cost}."), vec![mv.to])
            }
        }
    }

    /// The moved piece, if it was all that kept the piece on `square` safe.
    fn stopped_guarding(&self, square: Square) -> Option<&'static str> {
        let mv = self.before.parse_uci(self.uci).ok()?;
        let board = self.before.board();
        let piece = board.piece_on(mv.from).filter(|_| mv.to != square)?;
        let guarded = attacks(piece, self.before.turn(), mv.from, board.occupied()).has(square);
        let safe = board.null_move().is_some_and(|b| winnable(&b, square) == 0);
        (guarded && safe).then(|| piece_name(piece))
    }

    fn missed_win(&self, ours: &LineResult, theirs: &LineResult) -> Option<Fact> {
        let (best, uci) = (self.best_san()?, self.best().first()?);
        let prize = theirs.phrase.as_deref()?;
        let found = motifs(self.before, uci);
        let action = found.iter().find_map(|m| describe(m, false));
        let marks = found.first().map(squares).filter(|m| !m.is_empty()).or_else(|| Some(vec![self.before.parse_uci(uci).ok()?.to]))?;
        let text = match (self.taken(ours), action) {
            _ if self.recapture => format!("Takes back, but {best} wins {prize}."),
            (Some(got), _) => format!("Wins {got}, but {best} wins {prize}."),
            (None, Some(action)) => format!("Misses {best}, which {action} and wins {prize}."),
            (None, None) => format!("Misses {best}, which wins {prize}."),
        };
        // A missed fork is about forks. A plain attack on something says less.
        let kind = found.iter().map(about).find(|a| matches!(a, About::Fork | About::Pin | About::Skewer | About::Discovery | About::Trap));
        let plain = if exchange(self.before, uci) > 0 { About::MissedCapture } else { About::MissedWin };
        Some(Fact { weight: 100, about: kind.unwrap_or(plain), text, plies: 0, marks })
    }

    /// Everything that is true after the played line and not after the better one.
    fn differences(&self, mine: &Play, better: &Play, answers: &[Motif]) -> Vec<Fact> {
        let mut facts: Vec<Fact> = Vec::new();
        facts.extend(self.castling(mine, better));
        facts.extend(self.king_cover(mine, better));
        facts.extend(self.chased(mine, better));
        facts.extend(self.passed_pawn(mine, better));
        facts.extend(self.queens_off(mine, better));
        facts.extend(self.rook_in(mine, better));
        facts.extend(self.doubled(mine, better));
        facts.extend(self.behind(mine, better));
        let answer = mine.steps.get(1).filter(|s| better.steps.get(1).is_none_or(|b| b.uci != s.uci));
        if let (Some(step), Some((motif, action))) = (answer, answers.iter().filter(|m| mine.heeds(1, m)).find_map(|m| Some((m, describe(m, false)?)))) {
            let weight = if matches!(motif, Motif::Attack { .. } | Motif::Pin { .. }) { 50 } else { 80 };
            facts.push(Fact { weight, about: about(motif), text: format!("Allows {}, which {action}.", step.san), plies: 2, marks: squares(motif) });
        }
        if let Some(step) = better.steps.first() {
            let found = motifs(self.before, &step.uci);
            if let Some((motif, action)) = found.iter().filter(|m| better.heeds(0, m)).find_map(|m| Some((m, describe(m, false)?))) {
                let weight = if matches!(motif, Motif::Attack { .. } | Motif::Pin { .. }) { 45 } else { 65 };
                facts.push(Fact { weight, about: about(motif), text: format!("Misses {}, which {action}.", step.san), plies: 0, marks: squares(motif) });
            }
        }
        facts
    }

    fn castling(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let side = self.before.turn();
        let may = |p: &Position| {
            let rights = p.board().castle_rights(side);
            rights.short.is_some() || rights.long.is_some()
        };
        let keeps = |play: &Play| play.steps.iter().any(|s| s.side == side && s.castles) || may(play.last());
        let queen = !mine.end().colored_pieces(!side, Piece::Queen).is_empty();
        if !may(self.before) || !queen || keeps(mine) || !keeps(better) {
            return None;
        }
        let lost = (0..mine.steps.len()).find(|&i| !may(&mine.positions[i + 1]))?;
        let step = mine.steps.get(lost).filter(|s| s.piece == Piece::King)?;
        let text = match lost {
            0 => "Gives up the right to castle.".into(),
            2 => format!("After {} the king can no longer castle.", mine.steps[1].san),
            _ => return None,
        };
        Some(Fact { weight: 70, about: About::KingSafety, text, plies: lost + 1, marks: vec![step.to] })
    }

    /// A file beside a castled king that has lost its pawn, while the queens are on.
    fn king_cover(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let side = self.before.turn();
        let king = mine.end().king(side);
        let castled = |b: &Board| {
            let king = b.king(side);
            [Rank::First, Rank::Second].iter().any(|r| r.relative_to(side) == king.rank()) && !matches!(king.file(), File::D | File::E)
        };
        let queen = !mine.end().colored_pieces(!side, Piece::Queen).is_empty();
        if !queen || !castled(self.before.board()) || !castled(mine.end()) || !castled(better.end()) {
            return None;
        }
        let covered = |b: &Board, file: File| !(b.colored_pieces(side, Piece::Pawn) & file.bitboard()).is_empty();
        let near = king.file().adjacent() | king.file().bitboard();
        let file = File::ALL.into_iter().find(|&f| {
            !(near & f.bitboard()).is_empty() && covered(self.before.board(), f) && covered(better.end(), f) && !covered(mine.end(), f)
        })?;
        let gone = (0..mine.steps.len().min(5)).find(|&i| !covered(mine.positions[i + 1].board(), file))?;
        let name = file.to_string();
        let text = match gone {
            0 => format!("Leaves the king without a pawn on the {name}-file."),
            _ => {
                let cause = if mine.steps[gone].side == side { gone - 1 } else { gone };
                let san = if cause == 0 { return None } else { &mine.steps[cause].san };
                format!("After {san} the king has no pawn left on the {name}-file.")
            }
        };
        Some(Fact { weight: 75, about: About::KingSafety, text, plies: gone + 1, marks: vec![king] })
    }

    /// A piece attacked by something cheaper, that then has to move.
    fn chased(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let moved_to = mine.steps.first()?.to;
        let (at, prey) = [1, 3].into_iter().find_map(|i| mine.chase(i).map(|s| (i, s)))?;
        let own = prey == moved_to;
        if at == 3 && !own || (1..better.steps.len()).step_by(2).any(|i| better.chase(i).is_some_and(|_| better.steps[i].uci == mine.steps[at].uci)) {
            return None;
        }
        let piece = piece_name(mine.steps[at + 1].piece);
        let san = &mine.steps[at].san;
        let text = if own { format!("The {piece} cannot stay on {prey}: {san} drives it away.") } else { format!("Allows {san}, which drives the {piece} away.") };
        Some(Fact { weight: if own { 58 } else { 55 }, about: About::Chased, text, plies: at + 2, marks: vec![prey] })
    }

    fn passed_pawn(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let side = self.before.turn();
        let count = |b: &Board| passed(b, !side).len();
        if count(mine.end()) <= count(self.before.board()) || count(mine.end()) <= count(better.end()) {
            return None;
        }
        let old = passed(self.before.board(), !side);
        let far = |s: Square| if side == Color::Black { s.rank() as u32 } else { 7 - s.rank() as u32 };
        let pawn = passed(mine.end(), !side).into_iter().filter(|s| (old & s.file().bitboard()).is_empty() && far(*s) >= 3).max_by_key(|&s| far(s))?;
        let first = (1..mine.settled + 1).find(|&i| !(passed(mine.positions[i].board(), !side) & pawn.file().bitboard()).is_empty())?;
        let square = (passed(mine.positions[first].board(), !side) & pawn.file().bitboard()).next_square()?;
        Some(Fact { weight: 60, about: About::PassedPawn, text: format!("Gives {} a passed pawn on {square}.", name(!side)), plies: first, marks: vec![square] })
    }

    fn queens_off(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let queens = |b: &Board| b.pieces(Piece::Queen).len();
        if queens(self.before.board()) != 2 || queens(mine.end()) != 0 || queens(better.end()) != 2 {
            return None;
        }
        let first = mine.steps.iter().position(|s| s.takes == Some(Piece::Queen))?;
        let text = match first {
            0 => "Trades the queens.".into(),
            1 => format!("Allows {}, which trades the queens.", mine.steps[1].san),
            _ => "Lets the queens come off.".into(),
        };
        Some(Fact { weight: 40, about: About::Trade, text, plies: first + 2, marks: vec![mine.steps[first].to] })
    }

    fn rook_in(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let side = self.before.turn();
        let rooks = |b: &Board| b.colored_pieces(!side, Piece::Rook) & Rank::Second.relative_to(side).bitboard();
        if !rooks(self.before.board()).is_empty() || !rooks(better.end()).is_empty() {
            return None;
        }
        let square = rooks(mine.end()).next_square()?;
        let at = mine.steps.iter().position(|s| s.side != side && s.to == square && s.piece == Piece::Rook)?;
        Some(Fact { weight: 48, about: About::Threat, text: format!("Lets {}'s rook in on {square}.", name(!side)), plies: at + 1, marks: vec![square] })
    }

    fn doubled(&self, mine: &Play, better: &Play) -> Option<Fact> {
        let side = self.before.turn();
        let twice = |b: &Board, f: File| (b.colored_pieces(side, Piece::Pawn) & f.bitboard()).len() > 1;
        let file = File::ALL.into_iter().find(|&f| twice(mine.end(), f) && !twice(self.before.board(), f) && !twice(better.end(), f))?;
        let at = (0..mine.settled).find(|&i| twice(mine.positions[i + 1].board(), file))?;
        let marks = (mine.end().colored_pieces(side, Piece::Pawn) & file.bitboard()).into_iter().collect();
        Some(Fact { weight: 35, about: About::Pawns, text: format!("Leaves doubled pawns on the {file}-file."), plies: at + 1, marks })
    }

    /// Fewer knights and bishops out than the other side, early in the game.
    fn behind(&self, mine: &Play, better: &Play) -> Option<Fact> {
        const OPENING: u32 = 24;
        if self.before.ply() > OPENING || self.before.is_chess960() {
            return None;
        }
        let side = self.before.turn();
        let out = |b: &Board, c: Color| {
            let minors = b.colored_pieces(c, Piece::Knight) | b.colored_pieces(c, Piece::Bishop);
            (minors & !Rank::First.relative_to(c).bitboard()).len() as i32
        };
        let (us, them) = (out(mine.end(), side), out(mine.end(), !side));
        let lead = out(better.end(), !side) - out(better.end(), side);
        if them - us < 2 || them - us <= lead {
            return None;
        }
        let count = |n: i32| if n == 0 { "none".to_string() } else { n.to_string() };
        let text = format!("Falls behind in development: soon {} has {them} knights and bishops out, {} {}.", name(!side), name(side), count(us));
        Some(Fact { weight: 30, about: About::Development, text, plies: mine.settled, marks: Vec::new() })
    }

    fn best_san(&self) -> Option<String> {
        let mv = self.before.parse_uci(self.best().first()?).ok()?;
        Some(self.before.san(mv))
    }

    fn best_text(&self) -> Option<String> {
        let line = self.lines.first()?;
        let (uci, san) = (line.pv.first()?, self.best_san()?);
        if let Some(n) = mate_for(line.score, self.before.turn()) {
            return Some(if n == 1 { format!("{san} was checkmate.") } else { format!("{san} forced mate in {n}.") });
        }
        let same_square = uci.get(2..4) == self.uci.get(2..4);
        if self.recapture && same_square {
            return Some(format!("{san} was best, taking back."));
        }
        let result = line_result(self.before, &line.pv);
        let action = motifs(self.before, uci).iter().find_map(|m| describe(m, true));
        let won = result.as_ref().and_then(|r| r.phrase.clone());
        let worse = |least: &LineResult| line_result(self.before, &self.played()).is_some_and(|r| r.gain < least.gain);
        let least = result.filter(worse).and_then(|r| r.cost).filter(|c| !c.contains(" for "));
        Some(match (action, won) {
            (Some(action), Some(won)) => format!("{san} was best, {action} and winning {won}."),
            (Some(action), None) => format!("{san} was best, {action}."),
            (None, Some(won)) => format!("{san} was best, winning {won}."),
            (None, None) => match (deed(self.before, uci), least) {
                (Some((_, doing)), _) => format!("{san} was best, {doing}."),
                (None, Some(cost)) => format!("{san} was best, losing only {cost}."),
                (None, None) => format!("{san} was best."),
            },
        })
    }
}

/// A line played out on the board, as far as it can be trusted for more than material.
struct Play {
    steps: Vec<Step>,
    /// The start and the position after every step.
    positions: Vec<Position>,
    /// The last position in which nothing is left hanging.
    settled: usize,
}

struct Step {
    side: Color,
    uci: String,
    san: String,
    piece: Piece,
    from: Square,
    to: Square,
    takes: Option<Piece>,
    castles: bool,
}

impl Play {
    const LIMIT: usize = 8;

    fn out(start: &Position, line: &[String]) -> Self {
        let mut play = Play { steps: Vec::new(), positions: vec![start.clone()], settled: 0 };
        for uci in line.iter().take(Self::LIMIT) {
            let at = play.last().clone();
            let Ok(mv) = at.parse_uci(uci) else { break };
            let Some(piece) = at.board().piece_on(mv.from) else { break };
            let mut next = at.clone();
            if next.play_uci(uci).is_err() {
                break;
            }
            play.steps.push(Step {
                side: at.turn(),
                uci: uci.clone(),
                san: at.san(mv),
                piece,
                from: mv.from,
                to: at.landing(mv),
                takes: captured(&at, mv),
                castles: at.is_castle(mv),
            });
            let board = next.board();
            let loose = board.colors(!board.side_to_move()) & !board.pieces(Piece::King);
            let settled = loose.into_iter().all(|s| winnable(board, s) == 0);
            play.positions.push(next);
            if settled {
                play.settled = play.steps.len();
            }
        }
        play
    }

    fn last(&self) -> &Position {
        &self.positions[self.positions.len() - 1]
    }

    fn end(&self) -> &Board {
        self.positions[self.settled].board()
    }

    /// Whether the other side has to answer an attack made by step `i`. Other motifs speak for themselves.
    fn heeds(&self, i: usize, motif: &Motif) -> bool {
        let Motif::Attack { target } = motif else { return true };
        self.steps.iter().skip(i + 1).take(3).any(|s| s.from.to_string() == target.square || s.takes.is_some() && s.to.to_string() == target.square)
    }

    /// The square of the piece that step `i` attacks with something cheaper and that moves off at once.
    fn chase(&self, i: usize) -> Option<Square> {
        let (hunter, away) = (self.steps.get(i)?, self.steps.get(i + 1)?);
        let board = self.positions[i + 1].board();
        let reach = |b: &Board, from: Square| attacks(hunter.piece, hunter.side, from, b.occupied()).has(away.from);
        let fresh = !reach(self.positions[i].board(), hunter.from);
        let real = away.piece != Piece::King && away.takes.is_none() && value(away.piece) > value(hunter.piece);
        (real && fresh && !hunter.castles && reach(board, hunter.to)).then_some(away.from)
    }
}

/// Pawns that no enemy pawn can stop or take on their way.
fn passed(board: &Board, side: Color) -> BitBoard {
    let enemy = board.colored_pieces(!side, Piece::Pawn);
    let ahead = |a: Rank, b: Rank| if side == Color::White { a > b } else { a < b };
    let free = |pawn: &Square| {
        let files = pawn.file().bitboard() | pawn.file().adjacent();
        (enemy & files).into_iter().all(|e| !ahead(e.rank(), pawn.rank()))
    };
    board.colored_pieces(side, Piece::Pawn).into_iter().filter(free).fold(BitBoard::EMPTY, |all, s| all | s.bitboard())
}

/// A piece by its square and name.
type Spot = (Square, &'static str);

/// A capture of the only thing that kept a second piece safe, when the line then takes that piece.
fn defender_taken(p: &Position, line: &[String]) -> Option<(Spot, Spot)> {
    let first = p.parse_uci(line.first()?).ok()?;
    let gone = captured(p, first)?;
    let board = p.board();
    let guarded = attacks(gone, !p.turn(), first.to, board.occupied()) & board.colors(!p.turn());
    let mut at = p.clone();
    for (i, uci) in line.iter().take(3).enumerate() {
        let mv = at.parse_uci(uci).ok()?;
        if i == 2 && guarded.has(mv.to) && mv.to != first.to && winnable(board, mv.to) == 0 {
            let prize = captured(&at, mv).filter(|&t| t != Piece::Pawn && board.piece_on(mv.to) == Some(t))?;
            return Some(((first.to, piece_name(gone)), (mv.to, piece_name(prize))));
        }
        at.play_uci(uci).ok()?;
    }
    None
}

/// Something plain a move does by itself: "castles", "castling".
fn deed(p: &Position, uci: &str) -> Option<(String, String)> {
    const OPENING: u32 = 24;
    let both = |plain: &str, ing: &str, rest: &str| Some((format!("{plain}{rest}"), format!("{ing}{rest}")));
    let mv = p.parse_uci(uci).ok()?;
    if p.is_castle(mv) {
        return both("castles", "castling", "");
    }
    let (side, board) = (p.turn(), p.board());
    let piece = board.piece_on(mv.from)?;
    let mut next = board.clone();
    next.play_unchecked(mv);
    if let Some(taken) = captured(p, mv).filter(|_| exchange(p, uci) == 0 && winnable(&next, mv.to) > 0) {
        return if taken == piece {
            both("trades", "trading", &format!(" {}s", piece_name(piece)))
        } else {
            both("trades", "trading", &format!(" a {} for a {}", piece_name(piece), piece_name(taken)))
        };
    }
    if let Some(threats) = board.null_move() {
        let danger = |b: &Board, s: Square| winnable(b, s);
        if piece != Piece::Pawn && piece != Piece::King && danger(&threats, mv.from) > 0 && danger(&next, mv.to) == 0 {
            return both("moves", "moving", &format!(" the {} out of danger", piece_name(piece)));
        }
        let own = board.colors(side) & !mv.from.bitboard() & !board.pieces(Piece::King) & !board.pieces(Piece::Pawn);
        let saved = own.into_iter().find(|&s| danger(&threats, s) >= 2 && danger(&next, s) == 0);
        if let Some(s) = saved.filter(|_| captured(p, mv).is_none()) {
            return both("protects", "protecting", &format!(" the {} on {s}", piece_name(board.piece_on(s)?)));
        }
    }
    if piece == Piece::Pawn && passed(&next, side).has(mv.to) && passed(board, side).len() < passed(&next, side).len() {
        return both("makes", "making", " a passed pawn");
    }
    let home = Rank::First.relative_to(side);
    if matches!(piece, Piece::Knight | Piece::Bishop) && mv.from.rank() == home && mv.to.rank() != home && p.ply() <= OPENING && !p.is_chess960() {
        return both("develops", "developing", &format!(" the {}", piece_name(piece)));
    }
    let pawns = |f: File| !(board.pieces(Piece::Pawn) & f.bitboard()).is_empty();
    if piece == Piece::Rook && pawns(mv.from.file()) && !pawns(mv.to.file()) {
        return both("puts", "putting", &format!(" the rook on the open {}-file", mv.to.file()));
    }
    None
}

fn about(motif: &Motif) -> About {
    match motif {
        Motif::Fork { .. } => About::Fork,
        Motif::Pin { .. } => About::Pin,
        Motif::Skewer { .. } => About::Skewer,
        Motif::DiscoveredAttack { .. } | Motif::DoubleCheck => About::Discovery,
        Motif::Trap { .. } => About::Trap,
        Motif::MateThreat { .. } => About::KingSafety,
        Motif::Attack { .. } => About::Threat,
        Motif::Promotion => About::PassedPawn,
        Motif::BackRankMate | Motif::SmotheredMate | Motif::Checkmate => About::Mated,
    }
}

fn squares(motif: &Motif) -> Vec<Square> {
    let at = |t: &Target| t.square.parse().ok();
    match motif {
        Motif::Fork { targets } => targets.iter().filter_map(at).collect(),
        Motif::Pin { pinned: a, behind: b } | Motif::Skewer { front: a, behind: b } => [a, b].into_iter().filter_map(at).collect(),
        Motif::DiscoveredAttack { target } | Motif::Trap { target } | Motif::Attack { target } => at(target).into_iter().collect(),
        Motif::MateThreat { square } => square.parse().into_iter().collect(),
        _ => Vec::new(),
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
        Motif::Trap { target } => format!("{} the {} on {}", verb("traps", "trapping"), name(target), target.square),
        Motif::MateThreat { square } => format!("{} mate on {square}", verb("threatens", "threatening")),
        Motif::Attack { target } => format!("{} the {}", verb("attacks", "attacking"), name(target)),
        Motif::DoubleCheck => verb("gives double check", "giving double check").into(),
        Motif::Promotion => verb("promotes", "promoting").into(),
        Motif::BackRankMate | Motif::SmotheredMate | Motif::Checkmate => return None,
    })
}

fn name(side: Color) -> &'static str {
    if side == Color::White { "White" } else { "Black" }
}

fn uncapitalise(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map_or(String::new(), |c| c.to_lowercase().chain(chars).collect())
}

fn capitalise(text: &str) -> String {
    let mut chars = text.chars();
    chars.next().map_or(String::new(), |c| c.to_uppercase().chain(chars).collect())
}
