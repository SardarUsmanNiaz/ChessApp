use cozy_chess::{BitBoard, Board, Color, File, GameStatus, Move, Piece, Rank, Square, util};
use serde::{Deserialize, Serialize};

const START_FEN: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/// A legal chess position, standard or Chess960.
#[derive(Clone, Debug)]
pub struct Position {
    board: Board,
    chess960: bool,
}

/// A legal move, with everything the interface needs to draw and play it.
///
/// `to` is where the piece visibly lands (the king's square when castling). `uci` is
/// what engines expect, which in Chess960 castling names the rook's square instead.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct MoveInfo {
    pub uci: String,
    pub san: String,
    pub from: String,
    pub to: String,
    pub promotion: Option<char>,
    pub capture: bool,
    pub check: bool,
    pub castle: bool,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Outcome {
    WhiteMates,
    BlackMates,
    Stalemate,
    InsufficientMaterial,
    FiftyMoves,
    Repetition,
}

impl Position {
    pub fn startpos() -> Self {
        Self { board: Board::startpos(), chess960: false }
    }

    /// Start position by Scharnagl number (0 to 959; 518 is the normal setup).
    pub fn chess960(number: u32) -> Self {
        Self { board: Board::chess960_startpos(number % 960), chess960: true }
    }

    /// Reads a FEN, tolerating the small defects common in real files: missing
    /// counters, castling rights the pieces contradict, unusable en passant squares.
    pub fn from_fen(fen: &str, chess960: bool) -> Result<Self, String> {
        let mut fields: Vec<&str> = fen.split_whitespace().collect();
        if fields.len() < 2 {
            return Err("This FEN is incomplete.".into());
        }
        fields.truncate(6);
        for default in &["", "", "-", "-", "0", "1"][fields.len()..] {
            fields.push(default);
        }
        let castling = castling_field(fields[0], fields[2], chess960);
        let build = |ep: &str| {
            let text = [fields[0], fields[1], &castling, ep, fields[4], fields[5]].join(" ");
            Board::from_fen(&text, chess960)
        };
        let board = build(fields[3]).or_else(|_| build("-")).map_err(|e| format!("This position is not valid: {e}"))?;
        Ok(Self { board, chess960 })
    }

    pub fn fen(&self) -> String {
        let text = if self.chess960 { format!("{:#}", self.board) } else { self.board.to_string() };
        if self.board.en_passant().is_none() || self.en_passant_is_capturable() {
            return text;
        }
        let mut fields: Vec<&str> = text.split(' ').collect();
        fields[3] = "-";
        fields.join(" ")
    }

    pub fn board(&self) -> &Board {
        &self.board
    }

    pub fn is_chess960(&self) -> bool {
        self.chess960
    }

    pub fn turn(&self) -> Color {
        self.board.side_to_move()
    }

    pub fn in_check(&self) -> bool {
        !self.board.checkers().is_empty()
    }

    /// Half-moves since the start of a normal game: 0 with White to play move 1.
    pub fn ply(&self) -> u32 {
        let full = u32::from(self.board.fullmove_number()).max(1);
        (full - 1) * 2 + u32::from(self.turn() == Color::Black)
    }

    pub(crate) fn raw_moves(&self) -> Vec<Move> {
        self.moves_from(BitBoard::FULL)
    }

    fn moves_from(&self, mask: BitBoard) -> Vec<Move> {
        let mut out = Vec::with_capacity(48);
        self.board.generate_moves_for(mask, |set| {
            out.extend(set);
            false
        });
        out
    }

    pub fn legal_moves(&self) -> Vec<MoveInfo> {
        self.raw_moves().into_iter().map(|m| self.describe(m)).collect()
    }

    pub fn parse_uci(&self, uci: &str) -> Result<Move, String> {
        let illegal = || format!("{uci} is not a legal move here.");
        let exact: Move = uci.parse().map_err(|_| illegal())?;
        let converted = util::parse_uci_move(&self.board, uci).map_err(|_| illegal())?;
        // In Chess960 a king step can look like castling, so an exact match wins there.
        let order = if self.chess960 { [exact, converted] } else { [converted, exact] };
        let ours = self.board.colors(self.turn());
        order
            .into_iter()
            .find(|m| self.board.is_legal(*m) && (self.chess960 || *m == converted || !ours.has(m.to)))
            .ok_or_else(illegal)
    }

    pub fn play_uci(&mut self, uci: &str) -> Result<MoveInfo, String> {
        let mv = self.parse_uci(uci)?;
        Ok(self.play(mv))
    }

    pub fn play_san(&mut self, san: &str) -> Result<MoveInfo, String> {
        let mv = self.parse_san(san)?;
        Ok(self.play(mv))
    }

    fn play(&mut self, mv: Move) -> MoveInfo {
        let info = self.describe(mv);
        self.board.play_unchecked(mv);
        info
    }

    /// Reads SAN as people really write it: `0-0`, `e8Q`, `Ng1f3`, `exd6 e.p.`, `Nf3!?`.
    pub fn parse_san(&self, san: &str) -> Result<Move, String> {
        let illegal = || format!("{san} is not a legal move here.");
        let text = san.trim().trim_end_matches("e.p.").trim_end_matches(['+', '#', '!', '?', ' ']);
        if !text.is_ascii() {
            return Err(illegal());
        }
        let king = self.board.king(self.turn());
        let rights = self.board.castle_rights(self.turn());
        let castle = match text {
            "O-O" | "0-0" | "o-o" => Some(rights.short),
            "O-O-O" | "0-0-0" | "o-o-o" => Some(rights.long),
            _ => None,
        };
        if let Some(rook) = castle {
            let to = Square::new(rook.ok_or_else(illegal)?, king.rank());
            let mv = Move { from: king, to, promotion: None };
            return self.board.is_legal(mv).then_some(mv).ok_or_else(illegal);
        }

        let mut chars: Vec<char> = text.chars().filter(|c| !matches!(c, 'x' | '-' | '=' | ':')).collect();
        let piece = match chars.first().copied() {
            Some(c @ ('K' | 'Q' | 'R' | 'B' | 'N' | 'P')) => {
                chars.remove(0);
                Piece::try_from(c.to_ascii_lowercase()).map_err(|_| illegal())?
            }
            _ => Piece::Pawn,
        };
        let promotion = match chars.last().copied() {
            Some(c) if piece == Piece::Pawn && chars.len() > 2 && !c.is_ascii_digit() => {
                chars.pop();
                Some(Piece::try_from(c.to_ascii_lowercase()).map_err(|_| illegal())?)
            }
            _ => None,
        };
        let rank = chars.pop().and_then(|c| Rank::try_from(c).ok()).ok_or_else(illegal)?;
        let file = chars.pop().and_then(|c| File::try_from(c).ok()).ok_or_else(illegal)?;
        let to = Square::new(file, rank);
        let mut mask = self.board.colored_pieces(self.turn(), piece);
        for c in chars {
            mask &= if let Ok(f) = File::try_from(c) {
                f.bitboard()
            } else {
                Rank::try_from(c).map_err(|_| illegal())?.bitboard()
            };
        }
        let found: Vec<Move> = self
            .moves_from(mask)
            .into_iter()
            .filter(|m| m.to == to && m.promotion == promotion && !self.is_castle(*m))
            .collect();
        match found[..] {
            [mv] => Ok(mv),
            [] => Err(illegal()),
            _ => Err(format!("{san} could mean more than one move here.")),
        }
    }

    pub(crate) fn is_castle(&self, mv: Move) -> bool {
        self.board.colors(self.turn()).has(mv.to)
    }

    pub(crate) fn is_capture(&self, mv: Move) -> bool {
        self.board.colors(!self.turn()).has(mv.to) || self.is_en_passant(mv)
    }

    pub(crate) fn is_en_passant(&self, mv: Move) -> bool {
        self.board.piece_on(mv.from) == Some(Piece::Pawn)
            && mv.from.file() != mv.to.file()
            && self.board.piece_on(mv.to).is_none()
    }

    fn en_passant_is_capturable(&self) -> bool {
        let pawns = self.board.colored_pieces(self.turn(), Piece::Pawn);
        self.moves_from(pawns).into_iter().any(|m| self.is_en_passant(m))
    }

    /// Where the moving piece visibly ends up.
    pub(crate) fn landing(&self, mv: Move) -> Square {
        if !self.is_castle(mv) {
            return mv.to;
        }
        let file = if mv.to.file() > mv.from.file() { File::G } else { File::C };
        Square::new(file, mv.from.rank())
    }

    pub fn uci(&self, mv: Move) -> String {
        if self.chess960 || !self.is_castle(mv) {
            return mv.to_string();
        }
        format!("{}{}", mv.from, self.landing(mv))
    }

    fn describe(&self, mv: Move) -> MoveInfo {
        let mut next = self.board.clone();
        next.play_unchecked(mv);
        let check = !next.checkers().is_empty();
        let mut san = self.san_body(mv);
        if check {
            san.push(if next.status() == GameStatus::Won { '#' } else { '+' });
        }
        MoveInfo {
            uci: self.uci(mv),
            san,
            from: mv.from.to_string(),
            to: self.landing(mv).to_string(),
            promotion: mv.promotion.map(char::from),
            capture: self.is_capture(mv),
            check,
            castle: self.is_castle(mv),
        }
    }

    /// SAN for a legal move.
    pub fn san(&self, mv: Move) -> String {
        self.describe(mv).san
    }

    fn san_body(&self, mv: Move) -> String {
        if self.is_castle(mv) {
            return if mv.to.file() > mv.from.file() { "O-O".into() } else { "O-O-O".into() };
        }
        let piece = self.board.piece_on(mv.from).expect("a legal move starts on a piece");
        let capture = self.is_capture(mv);
        let mut san = String::with_capacity(7);
        if piece == Piece::Pawn {
            if capture {
                san.push(mv.from.file().into());
            }
        } else {
            san.push(char::from(piece).to_ascii_uppercase());
            let twins: Vec<Square> = self
                .moves_from(self.board.colored_pieces(self.turn(), piece))
                .into_iter()
                .filter(|m| m.to == mv.to && m.from != mv.from && !self.is_castle(*m))
                .map(|m| m.from)
                .collect();
            let same_file = twins.iter().any(|s| s.file() == mv.from.file());
            let same_rank = twins.iter().any(|s| s.rank() == mv.from.rank());
            if !twins.is_empty() && (!same_file || same_rank) {
                san.push(mv.from.file().into());
            }
            if same_file {
                san.push(mv.from.rank().into());
            }
        }
        if capture {
            san.push('x');
        }
        san.push_str(&mv.to.to_string());
        if let Some(p) = mv.promotion {
            san.push('=');
            san.push(char::from(p).to_ascii_uppercase());
        }
        san
    }

    /// How the game has ended, judging by this position alone.
    pub fn outcome(&self) -> Option<Outcome> {
        let has_moves = self.board.generate_moves(|_| true);
        if !has_moves {
            return Some(match (self.board.checkers().is_empty(), self.turn()) {
                (true, _) => Outcome::Stalemate,
                (false, Color::White) => Outcome::BlackMates,
                (false, Color::Black) => Outcome::WhiteMates,
            });
        }
        if self.insufficient_material() {
            return Some(Outcome::InsufficientMaterial);
        }
        (self.board.halfmove_clock() >= 100).then_some(Outcome::FiftyMoves)
    }

    /// As [`outcome`](Self::outcome), also ending the game on a third repetition.
    pub fn outcome_with_history(&self, earlier: &[Position]) -> Option<Outcome> {
        self.outcome().or_else(|| {
            let repeats = earlier.iter().filter(|p| p.board.same_position(&self.board)).count();
            (repeats >= 2).then_some(Outcome::Repetition)
        })
    }

    fn insufficient_material(&self) -> bool {
        let b = &self.board;
        let heavy = b.pieces(Piece::Pawn) | b.pieces(Piece::Rook) | b.pieces(Piece::Queen);
        if !heavy.is_empty() {
            return false;
        }
        let (knights, bishops) = (b.pieces(Piece::Knight), b.pieces(Piece::Bishop));
        let one_colour = (bishops & BitBoard::DARK_SQUARES).is_empty() || (bishops & BitBoard::LIGHT_SQUARES).is_empty();
        (knights.len() + bishops.len() <= 1) || (knights.is_empty() && one_colour)
    }
}

impl Default for Position {
    fn default() -> Self {
        Self::from_fen(START_FEN, false).expect("the start position is valid")
    }
}

/// Keeps only the castling rights that the king and rooks on the board support, written
/// as rook files for Chess960 (where `K` means the outermost rook on that side).
fn castling_field(placement: &str, field: &str, chess960: bool) -> String {
    let ranks: Vec<Vec<char>> = placement
        .split('/')
        .map(|r| {
            r.chars()
                .flat_map(|c| match c.to_digit(10) {
                    Some(n) => vec![' '; n as usize],
                    None => vec![c],
                })
                .collect()
        })
        .collect();
    let mut out = String::new();
    for flag in field.chars() {
        let white = flag.is_ascii_uppercase();
        let Some(rank) = (if white { ranks.last() } else { ranks.first() }) else { continue };
        let (king, rook) = if white { ('K', 'R') } else { ('k', 'r') };
        let Some(king_file) = rank.iter().position(|&c| c == king) else { continue };
        let file = match flag.to_ascii_lowercase() {
            'k' if chess960 => rank.iter().rposition(|&c| c == rook).filter(|&f| f > king_file),
            'q' if chess960 => rank.iter().position(|&c| c == rook).filter(|&f| f < king_file),
            'k' => (king_file == 4 && rank.get(7) == Some(&rook)).then_some(7),
            'q' => (king_file == 4 && rank.first() == Some(&rook)).then_some(0),
            f @ 'a'..='h' if chess960 => Some(f as usize - 'a' as usize).filter(|&f| rank.get(f) == Some(&rook)),
            _ => None,
        };
        let Some(file) = file else { continue };
        let letter = if chess960 { (b'a' + file as u8) as char } else { flag.to_ascii_lowercase() };
        let letter = if white { letter.to_ascii_uppercase() } else { letter };
        if !out.contains(letter) {
            out.push(letter);
        }
    }
    if out.is_empty() { "-".into() } else { out }
}
