//! Facts about moves that can be proven on the board: exchanges, tactical motifs, and
//! what a line of play actually wins. Explanations are built only from these.
use crate::position::{Outcome, Position};
use cozy_chess::{BitBoard, Board, Color, Move, Piece, Rank, Square};
use cozy_chess::{get_bishop_moves, get_king_moves, get_knight_moves, get_pawn_attacks, get_rook_moves};
use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Motif {
    Fork { targets: Vec<Target> },
    Pin { pinned: Target, behind: Target },
    Skewer { front: Target, behind: Target },
    DiscoveredAttack { target: Target },
    DoubleCheck,
    BackRankMate,
    SmotheredMate,
    Checkmate,
    Promotion,
    /// A piece is attacked and every answer loses it.
    Trap { target: Target },
    /// Mate comes next, on this square, unless it is stopped.
    MateThreat { square: String },
    /// One piece is newly attacked and has to be looked after.
    Attack { target: Target },
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Target {
    pub square: String,
    pub piece: char,
}

/// What the side to move gains by the last settled point of a line.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct LineResult {
    pub gain: i32,
    /// "a knight", "the exchange and a pawn", "a queen for a rook"; none without a gain.
    pub phrase: Option<String>,
    /// The same from the other side: what the line costs; none without a loss.
    pub cost: Option<String>,
    pub mate: bool,
    pub plies: usize,
}

pub fn value(piece: Piece) -> i32 {
    match piece {
        Piece::Pawn => 1,
        Piece::Knight | Piece::Bishop => 3,
        Piece::Rook => 5,
        Piece::Queen => 9,
        Piece::King => 100,
    }
}

pub fn piece_name(piece: Piece) -> &'static str {
    match piece {
        Piece::Pawn => "pawn",
        Piece::Knight => "knight",
        Piece::Bishop => "bishop",
        Piece::Rook => "rook",
        Piece::Queen => "queen",
        Piece::King => "king",
    }
}

pub(crate) fn captured(p: &Position, mv: Move) -> Option<Piece> {
    if p.is_en_passant(mv) {
        return Some(Piece::Pawn);
    }
    p.is_capture(mv).then(|| p.board().piece_on(mv.to)).flatten()
}

fn after(board: &Board, mv: Move) -> Board {
    let mut next = board.clone();
    next.play_unchecked(mv);
    next
}

/// The most the side to move can win by capturing on `square`, using legal moves only.
pub(crate) fn winnable(board: &Board, square: Square) -> i32 {
    let us = board.side_to_move();
    let Some(victim) = board.piece_on(square).filter(|_| board.color_on(square) == Some(!us)) else { return 0 };
    let mut cheapest: Option<(i32, Move)> = None;
    board.generate_moves(|mut set| {
        set.to &= square.bitboard();
        for mv in set {
            if mv.promotion.is_none_or(|p| p == Piece::Queen) && cheapest.is_none_or(|(v, _)| value(set.piece) < v) {
                cheapest = Some((value(set.piece), mv));
            }
        }
        false
    });
    let Some((_, mv)) = cheapest else { return 0 };
    let promotion = mv.promotion.map_or(0, |p| value(p) - 1);
    (value(victim) + promotion - winnable(&after(board, mv), square)).max(0)
}

pub(crate) fn exchange_move(p: &Position, mv: Move) -> i32 {
    if p.is_castle(mv) {
        return 0;
    }
    let gain = captured(p, mv).map_or(0, value) + mv.promotion.map_or(0, |q| value(q) - 1);
    gain - winnable(&after(p.board(), mv), mv.to)
}

/// Net material, in pawns, from playing a move and then trading on its square.
pub fn exchange(p: &Position, uci: &str) -> i32 {
    p.parse_uci(uci).map_or(0, |mv| exchange_move(p, mv))
}

/// Pieces of `side` that the opponent could win right now if it were their move.
pub fn hanging(p: &Position, side: Color) -> Vec<(Square, Piece)> {
    let board = if p.turn() == side { p.board().null_move() } else { Some(p.board().clone()) };
    let Some(board) = board else { return Vec::new() };
    let own = board.colors(side) & !board.pieces(Piece::King);
    own.into_iter()
        .filter(|&s| winnable(&board, s) > 0)
        .filter_map(|s| board.piece_on(s).map(|piece| (s, piece)))
        .collect()
}

pub(crate) fn attacks(piece: Piece, color: Color, from: Square, occupied: BitBoard) -> BitBoard {
    match piece {
        Piece::Pawn => get_pawn_attacks(from, color),
        Piece::Knight => get_knight_moves(from),
        Piece::Bishop => get_bishop_moves(from, occupied),
        Piece::Rook => get_rook_moves(from, occupied),
        Piece::Queen => get_bishop_moves(from, occupied) | get_rook_moves(from, occupied),
        Piece::King => get_king_moves(from),
    }
}

fn is_defended(board: &Board, square: Square) -> bool {
    let Some(side) = board.color_on(square) else { return false };
    let others = board.colors(side) & !square.bitboard();
    others.into_iter().any(|s| board.piece_on(s).is_some_and(|p| attacks(p, side, s, board.occupied()).has(square)))
}

fn target(board: &Board, square: Square) -> Target {
    Target { square: square.to_string(), piece: board.piece_on(square).map_or(' ', char::from) }
}

/// Whether an attack on this piece by an attacker of the given value is a real threat.
fn threatened(board: &Board, square: Square, attacker: i32) -> bool {
    match board.piece_on(square) {
        None | Some(Piece::Pawn) => false,
        Some(Piece::King) => true,
        Some(p) => value(p) > attacker || !is_defended(board, square),
    }
}

/// The first two pieces met on each line from a sliding piece, when both are enemies.
fn lined_up(board: &Board, piece: Piece, side: Color, from: Square) -> Vec<(Square, Square)> {
    if !matches!(piece, Piece::Bishop | Piece::Rook | Piece::Queen) {
        return Vec::new();
    }
    let (enemy, occupied) = (board.colors(!side), board.occupied());
    let seen = attacks(piece, side, from, occupied);
    (seen & enemy)
        .into_iter()
        .filter_map(|front| {
            let revealed = attacks(piece, side, from, occupied & !front.bitboard()) & !seen & enemy;
            revealed.into_iter().next().map(|behind| (front, behind))
        })
        .collect()
}

/// Tactical motifs created by a move.
pub fn motifs(p: &Position, uci: &str) -> Vec<Motif> {
    let Ok(mv) = p.parse_uci(uci) else { return Vec::new() };
    let side = p.turn();
    let (before, now) = (p.board(), after(p.board(), mv));
    if !now.checkers().is_empty() && !now.generate_moves(|_| true) {
        return vec![mating_pattern(&now)];
    }
    let mut found = Vec::new();
    if mv.promotion.is_some() {
        found.push(Motif::Promotion);
    }
    let double_check = now.checkers().len() > 1;
    if double_check {
        found.push(Motif::DoubleCheck);
    }
    let to = p.landing(mv);
    let piece = now.piece_on(to).expect("the moved piece is on its square");
    if winnable(&now, to) == 0 && !p.is_castle(mv) {
        found.extend(fork(&now, piece, side, to));
        let old = lined_up(before, piece, side, mv.from);
        let lines = lined_up(&now, piece, side, to);
        found.extend(lines.into_iter().filter(|l| !old.contains(l)).filter_map(|(f, b)| pin_or_skewer(&now, piece, f, b)));
        if found.is_empty() {
            let had = if p.board().piece_on(mv.from) == Some(piece) { attacks(piece, side, mv.from, before.occupied()) } else { BitBoard::EMPTY };
            let hit = attacks(piece, side, to, now.occupied()) & !had & now.colors(!side) & !now.pieces(Piece::King);
            let prey = hit.into_iter().filter(|&s| now.piece_on(s) != Some(piece) && threatened(&now, s, value(piece))).max_by_key(|&s| now.piece_on(s).map_or(0, value));
            found.extend(prey.map(|s| Motif::Attack { target: target(&now, s) }));
        }
    }
    let sliders = (now.colors(side) & !to.bitboard())
        .into_iter()
        .filter_map(|s| now.piece_on(s).filter(|p| matches!(p, Piece::Bishop | Piece::Rook | Piece::Queen)).map(|p| (s, p)));
    for (square, slider) in sliders.filter(|_| !p.is_castle(mv)) {
        let fresh = attacks(slider, side, square, now.occupied()) & !attacks(slider, side, square, before.occupied());
        for hit in fresh & now.colors(!side) {
            let is_king = now.piece_on(hit) == Some(Piece::King);
            if threatened(&now, hit, value(slider)) && !(is_king && double_check) {
                found.push(Motif::DiscoveredAttack { target: target(&now, hit) });
            }
        }
    }
    if let Some(next) = now.null_move() {
        let lost = trapped(before, &now, &next);
        found.extend(lost.map(|s| Motif::Trap { target: target(&now, s) }));
        found.extend(mate_in_one(&next).map(|s| Motif::MateThreat { square: s.to_string() }));
    }
    found.sort_by_key(weight);
    found
}

/// The most telling motif comes first.
fn weight(motif: &Motif) -> u8 {
    match motif {
        Motif::BackRankMate | Motif::SmotheredMate | Motif::Checkmate => 0,
        Motif::Promotion => 1,
        Motif::DoubleCheck => 2,
        Motif::Fork { .. } => 3,
        Motif::Trap { .. } => 4,
        Motif::MateThreat { .. } => 5,
        Motif::Skewer { .. } | Motif::DiscoveredAttack { .. } => 6,
        Motif::Pin { .. } => 7,
        Motif::Attack { .. } => 8,
    }
}

/// The square a mate in one is given on, if the side to move has one.
fn mate_in_one(board: &Board) -> Option<Square> {
    let mut found = None;
    board.generate_moves(|set| {
        for mv in set {
            let next = after(board, mv);
            if !next.checkers().is_empty() && !next.generate_moves(|_| true) {
                found = Some(mv.to);
                return true;
            }
        }
        false
    });
    found
}

/// A piece that a move has newly put in danger, and that no reply can save. `next` is the
/// position after the move as if the other side passed.
fn trapped(before: &Board, now: &Board, next: &Board) -> Option<Square> {
    let side = next.side_to_move();
    let prey = now.colors(!side) & !now.pieces(Piece::King) & !now.pieces(Piece::Pawn);
    prey.into_iter().filter(|&s| winnable(next, s) >= 2 && winnable(before, s) == 0).find(|&s| {
        let mut lost = true;
        now.generate_moves(|set| {
            for mv in set {
                let taken = if now.color_on(mv.to) == Some(side) { now.piece_on(mv.to).map_or(0, value) } else { 0 };
                let reply = after(now, mv);
                let stands = if mv.from == s { mv.to } else { s };
                lost &= winnable(&reply, stands).max(winnable(&reply, mv.to)) > taken;
            }
            !lost
        });
        lost
    })
}

fn fork(board: &Board, piece: Piece, side: Color, from: Square) -> Option<Motif> {
    let hit = attacks(piece, side, from, board.occupied()) & board.colors(!side);
    let mut squares: Vec<Square> = hit.into_iter().filter(|&s| threatened(board, s, value(piece))).collect();
    squares.sort_by_key(|&s| std::cmp::Reverse(board.piece_on(s).map_or(0, value)));
    (squares.len() >= 2).then(|| Motif::Fork { targets: squares.iter().map(|&s| target(board, s)).collect() })
}

fn pin_or_skewer(board: &Board, piece: Piece, front: Square, behind: Square) -> Option<Motif> {
    let attacker = value(piece);
    let (f, b) = (board.piece_on(front)?, board.piece_on(behind)?);
    if f == Piece::Pawn || b == Piece::Pawn {
        return None;
    }
    let (front_target, behind_target) = (target(board, front), target(board, behind));
    if value(b) > value(f) && value(b) > attacker {
        return Some(Motif::Pin { pinned: front_target, behind: behind_target });
    }
    let front_must_move = value(f) > attacker && value(f) > value(b);
    (front_must_move && (value(b) > attacker || !is_defended_without(board, behind, front)))
        .then_some(Motif::Skewer { front: front_target, behind: behind_target })
}

/// Whether `square` stays defended once the piece on `gone` has moved away.
fn is_defended_without(board: &Board, square: Square, gone: Square) -> bool {
    let Some(side) = board.color_on(square) else { return false };
    let occupied = board.occupied() & !gone.bitboard();
    let others = board.colors(side) & !square.bitboard() & !gone.bitboard();
    others.into_iter().any(|s| board.piece_on(s).is_some_and(|p| attacks(p, side, s, occupied).has(square)))
}

fn mating_pattern(board: &Board) -> Motif {
    let loser = board.side_to_move();
    let king = board.king(loser);
    let own = board.colors(loser);
    let ring = get_king_moves(king);
    let checker = board.checkers().next_square();
    let checker_piece = checker.and_then(|s| board.piece_on(s));
    if checker_piece == Some(Piece::Knight) && (ring & !own).is_empty() {
        return Motif::SmotheredMate;
    }
    let in_front = ring & Rank::Second.relative_to(loser).bitboard();
    let along_rank = checker.is_some_and(|s| s.rank() == king.rank());
    let heavy = matches!(checker_piece, Some(Piece::Rook | Piece::Queen));
    if king.rank() == Rank::First.relative_to(loser) && along_rank && heavy && (in_front & !own).is_empty() {
        return Motif::BackRankMate;
    }
    Motif::Checkmate
}

/// The side to move has no capture that wins material, so the count can be trusted.
fn is_settled(board: &Board) -> bool {
    let enemy = board.colors(!board.side_to_move()) & !board.pieces(Piece::King);
    enemy.into_iter().all(|s| winnable(board, s) == 0)
}

/// How far a line is trusted. Its last moves are only guesses.
const LINE_LIMIT: usize = 12;

/// Plays out a line and reports what it wins, up to its last settled position, so a line
/// that stops in the middle of a trade is never counted as a gain.
pub fn line_result(p: &Position, line: &[String]) -> Option<LineResult> {
    let us = p.turn();
    let mut at = p.clone();
    let mut tally = Tally::default();
    let mut result = LineResult { gain: 0, phrase: None, cost: None, mate: false, plies: 0 };
    for (i, uci) in line.iter().take(LINE_LIMIT).enumerate() {
        let mv = at.parse_uci(uci).ok()?;
        tally.record(captured(&at, mv), mv.promotion, at.turn() == us);
        at.play_uci(uci).ok()?;
        let mated = matches!(at.outcome(), Some(Outcome::WhiteMates | Outcome::BlackMates));
        if mated {
            result.mate = at.turn() != us;
        }
        if mated || is_settled(at.board()) {
            result = LineResult { gain: tally.net(), phrase: tally.phrase(), cost: tally.swapped().phrase(), plies: i + 1, ..result };
        }
    }
    Some(result)
}

const COUNTED: [Piece; 5] = [Piece::Queen, Piece::Rook, Piece::Bishop, Piece::Knight, Piece::Pawn];

#[derive(Default)]
struct Tally {
    won: [i32; 5],
    lost: [i32; 5],
    promoted: i32,
}

impl Tally {
    fn record(&mut self, taken: Option<Piece>, promotion: Option<Piece>, ours: bool) {
        let side = if ours { &mut self.won } else { &mut self.lost };
        if let Some(i) = taken.and_then(|t| COUNTED.iter().position(|&p| p == t)) {
            side[i] += 1;
        }
        self.promoted += promotion.map_or(0, |p| value(p) - 1) * if ours { 1 } else { -1 };
    }

    fn swapped(&self) -> Self {
        Self { won: self.lost, lost: self.won, promoted: -self.promoted }
    }

    fn net(&self) -> i32 {
        let sum = |counts: &[i32; 5]| counts.iter().zip(COUNTED).map(|(n, p)| n * value(p)).sum::<i32>();
        sum(&self.won) - sum(&self.lost) + self.promoted
    }

    fn phrase(&self) -> Option<String> {
        if self.net() <= 0 {
            return None;
        }
        if self.promoted < 0 {
            return None;
        }
        // Cancel equal trades, counting a bishop and a knight as equal.
        let (mut won, mut lost) = (self.won, self.lost);
        for (a, b) in [(0, 0), (1, 1), (2, 2), (3, 3), (4, 4), (2, 3), (3, 2)] {
            let traded = won[a].min(lost[b]);
            won[a] -= traded;
            lost[b] -= traded;
        }
        let mut parts = Vec::new();
        if self.promoted > 0 {
            let whole = self.promoted == value(Piece::Queen) - value(Piece::Pawn);
            parts.push(if whole { "a new queen" } else { "a new piece" }.to_string());
        }
        if won[1] == 1 && won[0] == 0 && lost[2] + lost[3] == 1 && lost[0] + lost[1] == 0 {
            parts.push("the exchange".to_string());
            (won[1], lost[2], lost[3]) = (0, 0, 0);
        }
        parts.extend(names(&won));
        let gained = join(&parts);
        let given = names(&lost);
        Some(if given.is_empty() { gained } else { format!("{gained} for {}", join(&given)) })
    }
}

fn names(counts: &[i32; 5]) -> Vec<String> {
    let word = |n: i32| ["no", "a", "two", "three", "four", "five", "six", "seven", "eight"][n.clamp(0, 8) as usize];
    counts
        .iter()
        .zip(COUNTED)
        .filter(|(n, _)| **n > 0)
        .map(|(&n, p)| format!("{} {}{}", word(n), piece_name(p), if n > 1 { "s" } else { "" }))
        .collect()
}

/// "a, b and c"
pub(crate) fn join(parts: &[String]) -> String {
    match parts {
        [] => String::new(),
        [one] => one.clone(),
        [rest @ .., last] => format!("{} and {last}", rest.join(", ")),
    }
}

/// The piece a move offers for less than its value, if the offer is a real choice.
pub fn sacrifice(p: &Position, uci: &str) -> Option<Piece> {
    let mv = p.parse_uci(uci).ok()?;
    let side = p.turn();
    let now = after(p.board(), mv);
    let taken = captured(p, mv).map_or(0, value);
    let own = now.colors(side) & !now.pieces(Piece::King) & !now.pieces(Piece::Pawn);
    let (cost, square) = own.into_iter().map(|s| (winnable(&now, s), s)).max_by_key(|(cost, _)| *cost)?;
    if cost - taken < 2 {
        return None;
    }
    // A piece that was already lost is not being sacrificed. In check, the only free choice is
    // the piece that moves: anything else in danger was in danger before.
    let origin = if square == p.landing(mv) { mv.from } else { square };
    let already_attacked = p.board().null_move().map_or(square != p.landing(mv), |b| winnable(&b, origin) > 0);
    let could_escape = p.raw_moves().into_iter().any(|m| m.from == origin && m != mv && exchange_move(p, m) >= 0);
    (!already_attacked || could_escape).then(|| p.board().piece_on(origin)).flatten()
}
