use crate::Position;
use serde::{Deserialize, Serialize};

const LINE_WIDTH: usize = 80;
const MAX_NESTING: usize = 128;
const GLYPHS: [(&str, u8); 6] = [("!!", 3), ("??", 4), ("!?", 5), ("?!", 6), ("!", 1), ("?", 2)];

/// An arrow (`to` is set) or a highlighted square, coloured G, R, Y or B.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shape {
    pub color: char,
    pub from: String,
    pub to: Option<String>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Node {
    pub parent: Option<usize>,
    pub children: Vec<usize>,
    pub ply: u32,
    pub uci: String,
    pub san: String,
    pub fen: String,
    pub comment: String,
    pub comment_before: String,
    pub nags: Vec<u8>,
    pub shapes: Vec<Shape>,
    /// Seconds left on the mover's clock after this move.
    pub clock: Option<f64>,
    /// Evaluation from White's side, as stored in the file.
    pub eval_cp: Option<i32>,
    pub eval_mate: Option<i32>,
}

/// `nodes[0]` is the starting position; a node's first child is its main continuation.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct GameTree {
    pub headers: Vec<(String, String)>,
    pub chess960: bool,
    pub nodes: Vec<Node>,
    pub result: String,
    pub warnings: Vec<String>,
}

impl GameTree {
    pub fn header(&self, name: &str) -> Option<&str> {
        self.headers.iter().find(|(k, _)| k.eq_ignore_ascii_case(name)).map(|(_, v)| v.as_str())
    }

    /// Node indices along the main line, starting with the root.
    pub fn mainline(&self) -> Vec<usize> {
        let first = (!self.nodes.is_empty()).then_some(0);
        std::iter::successors(first, |&i| self.nodes[i].children.first().copied()).collect()
    }

    pub fn to_pgn(&self) -> String {
        let mut out = String::new();
        for (name, value) in &self.headers {
            let value = value.replace('\\', "\\\\").replace('"', "\\\"");
            out.push_str(&format!("[{name} \"{value}\"]\n"));
        }
        if !self.headers.is_empty() {
            out.push('\n');
        }
        let mut words = Vec::new();
        if let Some(root) = self.nodes.first() {
            push_comment(&mut words, &comment_text(root));
            self.write_line(&mut words, 0);
        }
        words.push(if self.result.is_empty() { "*".into() } else { self.result.clone() });
        let mut width = 0;
        for word in words {
            let len = word.chars().count();
            if width > 0 && width + 1 + len > LINE_WIDTH {
                out.push('\n');
                width = 0;
            } else if width > 0 {
                out.push(' ');
                width += 1;
            }
            out.push_str(&word);
            width += len;
        }
        out.push('\n');
        out
    }

    /// Writes everything after node `at`: main continuation first, alternatives in brackets.
    fn write_line(&self, words: &mut Vec<String>, mut at: usize) {
        let mut number_needed = true;
        while let Some((&main, others)) = self.nodes[at].children.split_first() {
            number_needed = self.write_move(words, main, number_needed);
            for &other in others {
                let start = words.len();
                self.write_move(words, other, true);
                self.write_line_after(words, other);
                words[start].insert(0, '(');
                words.last_mut().expect("a variation has a move").push(')');
                number_needed = true;
            }
            at = main;
        }
    }

    fn write_line_after(&self, words: &mut Vec<String>, node: usize) {
        let start = words.len();
        self.write_line(words, node);
        // `write_line` numbers its first move; drop a redundant "1..." straight after White's move.
        let plain = self.nodes[node].ply % 2 == 1 && comment_text(&self.nodes[node]).is_empty();
        if plain && words.get(start).is_some_and(|w| w.ends_with("...")) {
            words.remove(start);
        }
    }

    /// Returns whether the next move must repeat its number.
    fn write_move(&self, words: &mut Vec<String>, index: usize, number_needed: bool) -> bool {
        let node = &self.nodes[index];
        push_comment(words, &clean(&node.comment_before));
        let number = node.ply.div_ceil(2);
        if node.ply % 2 == 1 {
            words.push(format!("{number}."));
        } else if number_needed || !node.comment_before.is_empty() {
            words.push(format!("{number}..."));
        }
        let mut san = node.san.clone();
        let mut nags = node.nags.clone();
        if let Some(i) = nags.iter().position(|n| (1..=6).contains(n)) {
            let nag = nags.remove(i);
            san.push_str(GLYPHS.iter().find(|(_, n)| *n == nag).map_or("", |(g, _)| g));
        }
        words.push(san);
        words.extend(nags.iter().map(|n| format!("${n}")));
        let comment = comment_text(node);
        push_comment(words, &comment);
        !comment.is_empty()
    }
}

fn clean(text: &str) -> String {
    text.replace('}', ")").split_whitespace().collect::<Vec<_>>().join(" ")
}

fn push_comment(words: &mut Vec<String>, text: &str) {
    if !text.is_empty() {
        words.extend(format!("{{{text}}}").split(' ').map(String::from));
    }
}

fn comment_text(node: &Node) -> String {
    let mut parts = Vec::new();
    if let Some(m) = node.eval_mate {
        parts.push(format!("[%eval #{m}]"));
    } else if let Some(cp) = node.eval_cp {
        parts.push(format!("[%eval {:.2}]", f64::from(cp) / 100.0));
    }
    if let Some(c) = node.clock {
        let tenths = (c * 10.0).round() as u64;
        let (s, t) = (tenths / 10, tenths % 10);
        let fraction = if t > 0 { format!(".{t}") } else { String::new() };
        parts.push(format!("[%clk {}:{:02}:{:02}{fraction}]", s / 3600, s / 60 % 60, s % 60));
    }
    for (tag, arrows) in [("csl", false), ("cal", true)] {
        let list: Vec<String> = node
            .shapes
            .iter()
            .filter(|s| s.to.is_some() == arrows)
            .map(|s| format!("{}{}{}", s.color, s.from, s.to.as_deref().unwrap_or("")))
            .collect();
        if !list.is_empty() {
            parts.push(format!("[%{tag} {}]", list.join(",")));
        }
    }
    let text = clean(&node.comment);
    if !text.is_empty() {
        parts.push(text);
    }
    parts.join(" ")
}

/// Splits a PGN file into single games without parsing the moves.
pub fn split_games(text: &str) -> Vec<&str> {
    let mut games = Vec::new();
    let (mut start, mut offset) = (0, 0);
    let (mut in_comment, mut seen_moves) = (false, false);
    for line in text.split_inclusive('\n') {
        let body = line.trim_start_matches('\u{feff}').trim_start();
        // An unclosed comment must not swallow the rest of the file.
        let header = body.starts_with('[') && (!in_comment || body.starts_with("[Event \""));
        if header {
            if seen_moves {
                games.push(&text[start..offset]);
                start = offset;
            }
            (in_comment, seen_moves) = (false, false);
        } else if !body.is_empty() && !(body.starts_with('%') && !in_comment) {
            seen_moves = true;
            for c in body.chars() {
                match c {
                    '}' => in_comment = false,
                    '{' => in_comment = true,
                    ';' if !in_comment => break,
                    _ => {}
                }
            }
        }
        offset += line.len();
    }
    games.push(&text[start..]);
    games.retain(|g| !g.trim_matches(|c: char| c.is_whitespace() || c == '\u{feff}').is_empty());
    games
}

/// Reads one game. Illegal moves end their own line with a warning; the rest is kept.
pub fn parse_game(text: &str) -> Result<GameTree, String> {
    let mut rest = text.trim_start_matches('\u{feff}').trim_start();
    let mut headers = Vec::new();
    while rest.starts_with('[') || rest.starts_with('%') {
        let (header, after) = if rest.starts_with('[') { read_header(rest) } else { (None, skip_line(rest)) };
        headers.extend(header);
        rest = after.trim_start();
    }
    let mut game = GameTree { headers, result: "*".into(), ..Default::default() };
    let variant = game.header("Variant").unwrap_or("").to_lowercase().replace([' ', '-'], "");
    game.chess960 = variant.contains("960") || variant.contains("fischer");
    if !game.chess960 && !matches!(variant.as_str(), "" | "standard" | "chess" | "fromposition") {
        return Err(format!("{} games are not supported.", game.header("Variant").unwrap_or("These")));
    }
    let start = match game.header("FEN") {
        Some(fen) => Position::from_fen(fen, game.chess960)?,
        None => Position::startpos(),
    };
    if let Some(result) = game.header("Result").filter(|r| is_result(r)) {
        game.result = result.replace('½', "1/2");
    }
    game.nodes.push(Node { ply: start.ply(), fen: start.fen(), ..Default::default() });
    Reader { game, positions: vec![start], at: 0, broken: false, stack: Vec::new(), pending: String::new() }.read(rest)
}

fn is_result(token: &str) -> bool {
    matches!(token, "1-0" | "0-1" | "1/2-1/2" | "½-½" | "*")
}

fn skip_line(text: &str) -> &str {
    text.find('\n').map_or("", |i| &text[i + 1..])
}

fn read_header(text: &str) -> (Option<(String, String)>, &str) {
    let line_end = text.find('\n').unwrap_or(text.len());
    let line = &text[..line_end];
    let after = &text[line_end..];
    let Some((name, value)) = line[1..].split_once('"') else { return (None, after) };
    let mut out = String::new();
    let mut chars = value.char_indices();
    while let Some((i, c)) = chars.next() {
        match c {
            '\\' => out.extend(chars.next().map(|(_, c)| c)),
            '"' => {
                // Some exporters put several headers on one line.
                let tail = &value[i + 1..];
                let used = line.len() - tail.len() + tail.find(']').map_or(tail.len(), |j| j + 1);
                return (Some((name.trim().into(), out)), &text[used..]);
            }
            c => out.push(c),
        }
    }
    (Some((name.trim().into(), out.trim_end_matches([']', '\r']).into())), after)
}

struct Reader {
    game: GameTree,
    /// The position after each node, parallel to `game.nodes`.
    positions: Vec<Position>,
    at: usize,
    /// Set after an illegal move: the rest of this line is skipped.
    broken: bool,
    stack: Vec<(usize, bool)>,
    /// A comment waiting for the first move of a variation.
    pending: String,
}

impl Reader {
    fn read(mut self, mut rest: &str) -> Result<GameTree, String> {
        let mut variation_start = false;
        loop {
            rest = rest.trim_start();
            let Some(c) = rest.chars().next() else { break };
            match c {
                '{' => {
                    let end = rest.find('}').unwrap_or(rest.len());
                    self.comment(&rest[1..end], variation_start);
                    rest = rest.get(end + 1..).unwrap_or("");
                }
                ';' => {
                    let end = rest.find('\n').unwrap_or(rest.len());
                    self.comment(&rest[1..end], variation_start);
                    rest = &rest[end..];
                }
                '(' => {
                    self.stack.push((self.at, self.broken));
                    match self.game.nodes[self.at].parent {
                        Some(parent) if self.stack.len() <= MAX_NESTING => self.at = parent,
                        _ => self.broken = true,
                    }
                    variation_start = true;
                    rest = &rest[1..];
                }
                ')' => {
                    if let Some((at, broken)) = self.stack.pop() {
                        (self.at, self.broken) = (at, broken);
                    }
                    variation_start = false;
                    self.pending.clear();
                    rest = &rest[1..];
                }
                '$' => {
                    let digits = rest[1..].find(|c: char| !c.is_ascii_digit()).map_or(rest.len(), |i| i + 1);
                    if let Ok(nag) = rest[1..digits].parse() {
                        self.nag(nag);
                    }
                    rest = &rest[digits..];
                }
                '}' | '[' | ']' => rest = &rest[1..],
                _ => {
                    let end = rest.find(|c: char| c.is_whitespace() || "(){};$[]".contains(c)).unwrap_or(rest.len());
                    if self.token(&rest[..end]) {
                        variation_start = false;
                    }
                    rest = &rest[end..];
                }
            }
        }
        Ok(self.game)
    }

    /// Handles a word of movetext and returns whether it was a move.
    fn token(&mut self, token: &str) -> bool {
        if is_result(token) {
            if self.stack.is_empty() {
                self.game.result = token.replace('½', "1/2");
            }
            return false;
        }
        let after_digits = token.trim_start_matches(|c: char| c.is_ascii_digit());
        let word = if after_digits.is_empty() || after_digits.starts_with(['.', '…']) {
            after_digits.trim_start_matches(['.', '…'])
        } else {
            token
        };
        if let Some((_, nag)) = GLYPHS.iter().find(|(g, _)| *g == word) {
            self.nag(*nag);
            return false;
        }
        let castles_with_zeros = word.starts_with("0-0");
        if !word.chars().any(char::is_alphabetic) && !castles_with_zeros {
            return false;
        }
        self.play(word);
        true
    }

    fn play(&mut self, word: &str) {
        if self.broken {
            return;
        }
        let mut position = self.positions[self.at].clone();
        let info = match position.play_san(word) {
            Ok(info) => info,
            Err(_) => {
                let ply = self.game.nodes[self.at].ply + 1;
                let dots = if ply % 2 == 1 { "." } else { "..." };
                self.game.warnings.push(format!(
                    "{}{dots} {word} is not a legal move, so the rest of that line was left out.",
                    ply.div_ceil(2)
                ));
                self.broken = true;
                return;
            }
        };
        let same = self.game.nodes[self.at].children.iter().copied().find(|&c| self.game.nodes[c].uci == info.uci);
        self.at = same.unwrap_or_else(|| {
            let index = self.game.nodes.len();
            self.game.nodes.push(Node {
                parent: Some(self.at),
                ply: self.game.nodes[self.at].ply + 1,
                uci: info.uci,
                san: info.san,
                fen: position.fen(),
                comment_before: std::mem::take(&mut self.pending),
                ..Default::default()
            });
            self.positions.push(position);
            self.game.nodes[self.at].children.push(index);
            index
        });
        let trailing = &word[word.trim_end_matches(['!', '?']).len()..];
        if let Some((_, nag)) = GLYPHS.iter().find(|(g, _)| *g == trailing) {
            self.nag(*nag);
        }
    }

    fn nag(&mut self, nag: u8) {
        let nags = &mut self.game.nodes[self.at].nags;
        if !self.broken && self.at != 0 && nag != 0 && !nags.contains(&nag) {
            nags.push(nag);
        }
    }

    fn comment(&mut self, raw: &str, variation_start: bool) {
        if self.broken {
            return;
        }
        let mut text = String::new();
        let mut rest = raw;
        while let Some(open) = rest.find("[%") {
            text.push_str(&rest[..open]);
            let Some(close) = rest[open..].find(']') else { break };
            let command = &rest[open + 2..open + close];
            if !variation_start {
                self.command(command);
            }
            rest = &rest[open + close + 1..];
        }
        if !rest.starts_with("[%") {
            text.push_str(rest);
        }
        let text = text.split_whitespace().collect::<Vec<_>>().join(" ");
        let target = if variation_start { &mut self.pending } else { &mut self.game.nodes[self.at].comment };
        if !text.is_empty() {
            if !target.is_empty() {
                target.push(' ');
            }
            target.push_str(&text);
        }
    }

    fn command(&mut self, command: &str) {
        let Some((name, value)) = command.split_once(char::is_whitespace) else { return };
        let node = &mut self.game.nodes[self.at];
        match name {
            "clk" => {
                let parts: Option<Vec<f64>> = value.trim().split(':').map(|p| p.parse().ok()).collect();
                node.clock = parts.map(|p| p.iter().fold(0.0, |t, v| t * 60.0 + v)).filter(|t| t.is_finite() && *t >= 0.0);
            }
            "eval" => {
                let value = value.split(',').next().unwrap_or("").trim();
                if let Some(mate) = value.strip_prefix('#') {
                    node.eval_mate = mate.parse().ok();
                } else {
                    node.eval_cp = value.parse::<f64>().ok().map(|pawns| (pawns * 100.0).round() as i32);
                }
            }
            "cal" | "csl" => {
                for item in value.split(',').map(str::trim).filter(|s| s.is_ascii()) {
                    let want = if name == "cal" { 5 } else { 3 };
                    let is_square = |s: &str| s.parse::<cozy_chess::Square>().is_ok();
                    if item.len() != want || !is_square(&item[1..3]) || (want == 5 && !is_square(&item[3..5])) {
                        continue;
                    }
                    node.shapes.push(Shape {
                        color: item.as_bytes()[0] as char,
                        from: item[1..3].into(),
                        to: (want == 5).then(|| item[3..5].into()),
                    });
                }
            }
            _ => {}
        }
    }
}
