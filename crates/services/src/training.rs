//! Practice: puzzles, spaced repetition of the player's own mistakes and openings, and what it all adds up to.
use crate::library::{Library, fail};
use chess_core::Position;
use chess_core::pgn::parse_game;
use chess_core::rating::Rating;
use chess_core::review::{MoveClass, Review};
use chess_core::schedule::Card as Schedule;
use rusqlite::{Connection, OpenFlags, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, HashMap};
use std::path::Path;

/// Puzzle ratings are well settled, so each result says a good deal about the player.
const PUZZLE_DEVIATION: f64 = 80.0;
const RATING_KEY: &str = "puzzle.rating";

/// The puzzle tags that name something to get better at. Others describe length or origin.
pub const SKILLS: [&str; 53] = [
    "mateIn1", "mateIn2", "mateIn3", "backRankMate", "smotheredMate", "fork", "pin", "skewer", "discoveredAttack", "doubleCheck",
    "hangingPiece", "trappedPiece", "deflection", "attraction", "capturingDefender", "interference", "clearance", "intermezzo",
    "xRayAttack", "sacrifice", "exposedKing", "kingsideAttack", "queensideAttack", "attackingF2F7", "advancedPawn", "promotion",
    "underPromotion", "defensiveMove", "quietMove", "zugzwang", "pawnEndgame", "rookEndgame", "bishopEndgame", "knightEndgame",
    "queenEndgame", "queenRookEndgame",
    // Named mating patterns.
    "operaMate", "pillsburysMate", "anastasiaMate", "arabianMate", "bodenMate", "doubleBishopMate", "morphysMate", "epauletteMate",
    "swallowstailMate", "dovetailMate", "cornerMate", "hookMate", "killBoxMate", "triangleMate", "vukovicMate", "blindSwineMate",
    "balestraMate",
];

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Puzzle {
    pub code: String,
    /// The position before the opponent's move that sets the puzzle up.
    pub fen: String,
    /// That move first, then the solution with the replies.
    pub moves: Vec<String>,
    pub rating: u32,
    pub themes: Vec<String>,
}

pub struct Puzzles {
    db: Connection,
}

impl From<Connection> for Puzzles {
    fn from(db: Connection) -> Self {
        Self { db }
    }
}

fn read_puzzle(r: &Row) -> rusqlite::Result<Puzzle> {
    let words = |i| r.get::<_, String>(i).map(|s| s.split(' ').map(String::from).collect());
    Ok(Puzzle { code: r.get(0)?, fen: r.get(1)?, moves: words(2)?, rating: r.get(3)?, themes: words(4)? })
}

fn unreadable(e: rusqlite::Error) -> String {
    format!("The puzzles could not be read: {e}")
}

impl Puzzles {
    pub fn open(path: &Path) -> Result<Self, String> {
        Connection::open_with_flags(path, OpenFlags::SQLITE_OPEN_READ_ONLY).map(Self::from).map_err(unreadable)
    }

    /// A random puzzle near a rating, looking further away only when nothing close is left.
    pub fn next(&self, rating: u32, theme: Option<&str>, seen: &[String]) -> Result<Option<Puzzle>, String> {
        for reach in [60, 120, 300, 800, 4000] {
            let (low, high) = (rating.saturating_sub(reach), rating + reach);
            let sql = match theme {
                None => "SELECT code, fen, moves, rating, themes FROM puzzles WHERE rating BETWEEN ?1 AND ?2 AND ?3 IS NULL ORDER BY random() LIMIT 60",
                Some(_) => "SELECT p.code, p.fen, p.moves, p.rating, p.themes FROM tags t JOIN puzzles p ON p.id = t.puzzle
                    WHERE t.theme = ?3 AND t.rating BETWEEN ?1 AND ?2 ORDER BY random() LIMIT 60",
            };
            let mut query = self.db.prepare_cached(sql).map_err(unreadable)?;
            let found: Vec<Puzzle> = query
                .query_map(params![low, high, theme], read_puzzle)
                .and_then(Iterator::collect)
                .map_err(unreadable)?;
            let fresh = found.into_iter().filter(|p| !seen.contains(&p.code));
            if let Some(p) = fresh.min_by_key(|p| if reach > 300 { p.rating.abs_diff(rating) } else { 0 }) {
                return Ok(Some(p));
            }
        }
        Ok(None)
    }

    /// A run of puzzles that starts easy and climbs by `step` rating points each time.
    pub fn run(&self, from: u32, step: u32, count: u32, seen: &[String]) -> Result<Vec<Puzzle>, String> {
        let mut used = seen.to_vec();
        let mut run = Vec::new();
        for i in 0..count {
            let Some(puzzle) = self.next(from + i * step, None, &used)? else { break };
            used.push(puzzle.code.clone());
            run.push(puzzle);
        }
        Ok(run)
    }

    /// The puzzles with these codes, in the order asked for.
    pub fn by_code(&self, codes: &[String]) -> Result<Vec<Puzzle>, String> {
        let wanted = serde_json::to_string(codes).map_err(|e| e.to_string())?;
        let sql = "SELECT code, fen, moves, rating, themes FROM puzzles WHERE code IN (SELECT value FROM json_each(?1))";
        let mut query = self.db.prepare_cached(sql).map_err(unreadable)?;
        let mut found: Vec<Puzzle> = query.query_map([wanted], read_puzzle).and_then(Iterator::collect).map_err(unreadable)?;
        found.sort_by_key(|p| codes.iter().position(|c| *c == p.code));
        Ok(found)
    }

    /// Every theme with the number of puzzles it has.
    pub fn themes(&self) -> Result<Vec<(String, u32)>, String> {
        let mut query = self.db.prepare("SELECT theme, COUNT(*) FROM tags GROUP BY theme").map_err(unreadable)?;
        query.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).and_then(Iterator::collect).map_err(unreadable)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum CardKind {
    Mistake,
    Opening,
}

impl CardKind {
    fn name(self) -> &'static str {
        match self {
            CardKind::Mistake => "mistake",
            CardKind::Opening => "opening",
        }
    }
}

/// A position to answer from memory or by thinking, again and again until it sticks.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    pub id: i64,
    pub side: String,
    pub fen: String,
    pub chess960: bool,
    /// The moves that led here, so the last one can be shown.
    pub line: Vec<String>,
    pub answer_uci: String,
    pub answer_san: String,
    pub played_san: Option<String>,
    /// Winning chances before the mistake, so equally good answers can be accepted.
    pub win_before: Option<f64>,
    pub note: String,
    /// Why the answer is right, where that is known.
    pub idea: String,
    pub game_id: Option<i64>,
    pub schedule: Schedule,
    /// Recalled often enough to count as known by heart.
    pub learned: bool,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct CardCounts {
    pub due: u32,
    pub total: u32,
    pub learned: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Progress {
    pub rating: Rating,
    pub solved: u32,
    pub attempted: u32,
    /// Days in a row with practice, up to today or yesterday.
    pub streak: u32,
    pub today: u32,
    /// Theme, solved, attempted.
    pub themes: Vec<(String, u32, u32)>,
    /// How many puzzles of each theme were tried today.
    pub themes_today: Vec<(String, u32)>,
    /// The rating at the end of each day of practice.
    pub history: Vec<(i64, f64)>,
    /// How much of anything was practised, by day.
    pub activity: Vec<(i64, u32)>,
    /// Puzzles missed and not solved since.
    pub waiting: u32,
}

/// How one kind of practice has gone, such as a rush or a lesson.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Best {
    pub mode: String,
    pub best: i64,
    pub times: u32,
    pub today: u32,
}

/// A reply the player has met in their games and has no answer prepared for.
#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Gap {
    /// The moves up to and including the reply.
    pub line: Vec<String>,
    pub san: String,
    pub games: u32,
    /// The prepared line it leaves.
    pub name: String,
}

/// A move from a position, and how the games that chose it ended.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Explored {
    pub uci: String,
    pub san: String,
    pub white: u32,
    pub draws: u32,
    pub black: u32,
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Tally {
    pub wins: u32,
    pub draws: u32,
    pub losses: u32,
}

impl Tally {
    pub(crate) fn count(&mut self, result: &str, white: bool) {
        match result {
            "1/2-1/2" => self.draws += 1,
            "1-0" | "0-1" if (result == "1-0") == white => self.wins += 1,
            "1-0" | "0-1" => self.losses += 1,
            _ => {}
        }
    }
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct OpeningRecord {
    pub name: String,
    pub side: String,
    pub games: u32,
    pub record: Tally,
    pub accuracy: Option<f64>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct GameAccuracy {
    pub game_id: i64,
    pub played_at: i64,
    pub accuracy: f64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Insights {
    pub games: u32,
    pub reviewed: u32,
    pub white: Tally,
    pub black: Tally,
    pub classes: Vec<(String, u32)>,
    /// Average accuracy in the opening, middlegame and endgame.
    pub phases: [Option<f64>; 3],
    pub accuracy: Vec<GameAccuracy>,
    pub openings: Vec<OpeningRecord>,
}

const CARD_COLUMNS: &str = "id, side, fen, chess960, line, answer_uci, answer_san, played_san, win_before, note, idea, game_id, level, lapses, due_day";

fn read_card(r: &Row) -> rusqlite::Result<Card> {
    let schedule = Schedule { level: r.get(12)?, lapses: r.get(13)?, due_day: r.get(14)? };
    Ok(Card {
        id: r.get(0)?,
        side: r.get(1)?,
        fen: r.get(2)?,
        chess960: r.get(3)?,
        line: r.get::<_, String>(4)?.split_whitespace().map(String::from).collect(),
        answer_uci: r.get(5)?,
        answer_san: r.get(6)?,
        played_san: r.get(7)?,
        win_before: r.get(8)?,
        note: r.get(9)?,
        idea: r.get(10)?,
        game_id: r.get(11)?,
        schedule,
        learned: schedule.is_learned(),
    })
}

/// Identifies a position whatever its move counters say. Stays the same between versions.
pub(crate) fn position_key(p: &Position) -> i64 {
    let fen = p.fen();
    let bytes = fen.split(' ').take(4).flat_map(|w| w.bytes().chain(*b" "));
    bytes.fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3)) as i64
}

/// The name a serialised enum value goes by, such as "blunder" or "fork".
fn tag<T: Serialize>(value: &T) -> String {
    let value = serde_json::to_value(value).unwrap_or_default();
    value.as_str().or(value["kind"].as_str()).unwrap_or_default().to_string()
}

pub(crate) fn mean(values: &[f64]) -> Option<f64> {
    (!values.is_empty()).then(|| values.iter().sum::<f64>() / values.len() as f64)
}

fn most_common(counts: HashMap<String, u32>) -> Vec<(String, u32)> {
    let mut all: Vec<_> = counts.into_iter().collect();
    all.sort_by(|a, b| b.1.cmp(&a.1).then_with(|| a.0.cmp(&b.0)));
    all
}

impl Library {
    pub fn puzzle_rating(&self) -> Result<Rating, String> {
        if let Some(rating) = self.setting(RATING_KEY)?.and_then(|v| serde_json::from_str(&v).ok()) {
            return Ok(rating);
        }
        // A first guess, held loosely enough that a few puzzles can move it a long way.
        let rating = self.player_rating()?.unwrap_or(1200);
        Ok(Rating { rating: f64::from(rating), deviation: 260.0, ..Rating::default() })
    }

    /// The player's rating in their latest rated game.
    pub fn player_rating(&self) -> Result<Option<u32>, String> {
        let sql = "SELECT CASE user_color WHEN 'white' THEN white_rating ELSE black_rating END AS mine FROM games
            WHERE user_color IS NOT NULL AND mine IS NOT NULL AND source != 'bot' ORDER BY played_at DESC, id DESC LIMIT 1";
        self.db.query_row(sql, [], |r| r.get(0)).optional().map_err(fail)
    }

    /// Records a first attempt at a puzzle and returns the new rating.
    pub fn record_puzzle(&mut self, puzzle: &Puzzle, solved: bool, now: i64) -> Result<Rating, String> {
        let opponent = Rating { rating: f64::from(puzzle.rating), deviation: PUZZLE_DEVIATION, ..Rating::default() };
        let rating = self.puzzle_rating()?.update(&[(opponent, f64::from(u8::from(solved)))]);
        self.set_setting(RATING_KEY, &serde_json::to_string(&rating).map_err(|e| e.to_string())?)?;
        self.log_puzzle(puzzle, solved, "rated", now)?;
        Ok(rating)
    }

    /// Records an attempt without changing the rating, as in a rush or when trying a missed puzzle again.
    pub fn log_puzzle(&self, puzzle: &Puzzle, solved: bool, mode: &str, now: i64) -> Result<(), String> {
        let rating = self.puzzle_rating()?.rating;
        self.db
            .execute(
                "INSERT INTO attempts (code, rating, themes, solved, rating_after, at, mode) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
                params![puzzle.code, puzzle.rating, puzzle.themes.join(" "), solved, rating, now, mode],
            )
            .map(drop)
            .map_err(fail)
    }

    /// Puzzles whose latest attempt failed, the longest wait first.
    pub fn missed_puzzles(&self, count: u32) -> Result<Vec<String>, String> {
        let sql = "SELECT code FROM attempts a WHERE solved = 0 AND NOT EXISTS (SELECT 1 FROM attempts b WHERE b.code = a.code AND b.id > a.id)
            ORDER BY id LIMIT ?1";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        query.query_map([count], |r| r.get(0)).and_then(Iterator::collect).map_err(fail)
    }

    /// Records any other practice, with a score that can be beaten.
    pub fn record_run(&self, mode: &str, score: i64, now: i64) -> Result<(), String> {
        self.db.execute("INSERT INTO runs (mode, score, at) VALUES (?1, ?2, ?3)", params![mode, score, now]).map(drop).map_err(fail)
    }

    pub fn bests(&self, today: i64) -> Result<Vec<Best>, String> {
        let sql = "SELECT mode, MAX(score), COUNT(*), SUM(at / 86400 = ?1) FROM runs GROUP BY mode ORDER BY mode";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        query
            .query_map([today], |r| Ok(Best { mode: r.get(0)?, best: r.get(1)?, times: r.get(2)?, today: r.get(3)? }))
            .and_then(Iterator::collect)
            .map_err(fail)
    }

    /// Replies met in at least `least` of the player's games that lead out of their repertoire.
    pub fn gaps(&self, side: &str, least: u32) -> Result<Vec<Gap>, String> {
        let cards: Vec<Card> = self.cards(CardKind::Opening)?.into_iter().filter(|c| c.side == side).collect();
        let mut prepared = std::collections::HashSet::new();
        // Every position where it is the opponent's turn, with how it was reached.
        let mut waiting = Vec::new();
        if side == "black" && !cards.is_empty() {
            waiting.push((Position::startpos(), Vec::new(), String::new()));
        }
        for card in &cards {
            let mut position = Position::from_fen(&card.fen, false)?;
            prepared.insert(position_key(&position));
            position.play_uci(&card.answer_uci)?;
            let line = card.line.iter().chain([&card.answer_uci]).cloned().collect();
            waiting.push((position, line, card.note.clone()));
        }
        let mut gaps = Vec::new();
        for (position, line, name) in waiting {
            for reply in self.explore(&position.fen(), Some(side))? {
                let games = reply.white + reply.draws + reply.black;
                let mut next = position.clone();
                next.play_uci(&reply.uci)?;
                if games >= least && !prepared.contains(&position_key(&next)) {
                    let line = line.iter().chain([&reply.uci]).cloned().collect();
                    gaps.push(Gap { line, san: reply.san, games, name: name.clone() });
                }
            }
        }
        gaps.sort_by(|a, b| b.games.cmp(&a.games).then_with(|| a.line.len().cmp(&b.line.len())));
        Ok(gaps)
    }

    pub fn recent_puzzles(&self, count: u32) -> Result<Vec<String>, String> {
        let mut query = self.db.prepare("SELECT code FROM attempts ORDER BY id DESC LIMIT ?1").map_err(fail)?;
        query.query_map([count], |r| r.get(0)).and_then(Iterator::collect).map_err(fail)
    }

    /// `today` is counted in days since 1970.
    pub fn progress(&self, today: i64) -> Result<Progress, String> {
        let mut query = self.db.prepare("SELECT themes, solved, rating_after, at / 86400 FROM attempts ORDER BY id").map_err(fail)?;
        let rows: Vec<(String, bool, f64, i64)> =
            query.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?))).and_then(Iterator::collect).map_err(fail)?;
        let mut themes: HashMap<&str, (u32, u32)> = HashMap::new();
        let mut history = BTreeMap::new();
        let mut themes_today = HashMap::new();
        for (tags, solved, rating, day) in &rows {
            history.insert(*day, *rating);
            for theme in tags.split(' ').filter(|t| SKILLS.contains(t)) {
                let entry = themes.entry(theme).or_default();
                entry.0 += u32::from(*solved);
                entry.1 += 1;
                if *day == today {
                    *themes_today.entry(theme.to_string()).or_default() += 1;
                }
            }
        }
        let mut query = self
            .db
            .prepare("SELECT day, COUNT(*) FROM (SELECT at / 86400 AS day FROM attempts UNION ALL SELECT at / 86400 FROM runs) GROUP BY day ORDER BY day")
            .map_err(fail)?;
        let activity: BTreeMap<i64, u32> = query.query_map([], |r| Ok((r.get(0)?, r.get(1)?))).and_then(Iterator::collect).map_err(fail)?;
        let latest = if activity.contains_key(&today) { today } else { today - 1 };
        let streak = (0..).take_while(|back| activity.contains_key(&(latest - back))).count() as u32;
        let mut themes: Vec<_> = themes.into_iter().map(|(t, (solved, all))| (t.to_string(), solved, all)).collect();
        themes.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| a.0.cmp(&b.0)));
        Ok(Progress {
            rating: self.puzzle_rating()?,
            solved: rows.iter().filter(|r| r.1).count() as u32,
            attempted: rows.len() as u32,
            streak,
            today: rows.iter().filter(|r| r.3 == today).count() as u32,
            themes,
            themes_today: most_common(themes_today),
            history: history.into_iter().collect(),
            activity: activity.into_iter().collect(),
            waiting: self.missed_puzzles(u32::MAX)?.len() as u32,
        })
    }

    /// Turns the player's own errors in a reviewed game into cards. Returns how many are new.
    pub fn learn_from(&mut self, game_id: i64, review: &Review, today: i64) -> Result<usize, String> {
        let Some(row) = self.get(game_id)? else { return Ok(0) };
        let Some(side) = row.user_color else { return Ok(0) };
        let tree = parse_game(&row.game.pgn)?;
        let mut position = Position::from_fen(&tree.nodes[0].fen, tree.chess960)?;
        let mut line: Vec<&str> = Vec::new();
        let mut added = 0;
        for m in &review.moves {
            let serious = matches!(m.class, MoveClass::Blunder | MoveClass::Mistake | MoveClass::Miss);
            let mine = (position.fen().split(' ').nth(1) == Some("w")) == (side == "white");
            if let (true, true, Some(best_uci), Some(best_san)) = (serious, mine, &m.best_uci, &m.best_san) {
                added += self
                    .db
                    .execute(
                        "INSERT OR IGNORE INTO cards (kind, side, position, fen, chess960, line, answer_uci, answer_san, played_san,
                         win_before, note, idea, game_id, due_day) VALUES ('mistake',?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13)",
                        params![
                            side, position_key(&position), position.fen(), tree.chess960, line.join(" "), best_uci, best_san, m.san,
                            m.win_before, m.explanation.hint(best_san), m.explanation.best_text.clone().unwrap_or_default(), game_id, today
                        ],
                    )
                    .map_err(fail)?;
            }
            position.play_uci(&m.uci)?;
            line.push(&m.uci);
        }
        Ok(added)
    }

    /// Adds the player's moves along a line from the start position to their repertoire.
    /// A new answer replaces the old one, along with everything that followed from it.
    pub fn add_line(&mut self, side: &str, moves: &[String], name: &str, today: i64) -> Result<usize, String> {
        let change = self.db.transaction().map_err(fail)?;
        let mut position = Position::startpos();
        let mut added = 0;
        for (i, uci) in moves.iter().enumerate() {
            let before = position.clone();
            let played = position.play_uci(uci)?;
            if (i % 2 == 0) != (side == "white") {
                continue;
            }
            let key = position_key(&before);
            let old: Option<(String, String)> = change
                .query_row(
                    "SELECT line, answer_uci FROM cards WHERE kind = 'opening' AND side = ?1 AND position = ?2 AND answer_uci != ?3",
                    params![side, key, played.uci],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .optional()
                .map_err(fail)?;
            if let Some((line, answer)) = old {
                let gone = format!("{line} {answer}").trim().to_string();
                change
                    .execute("DELETE FROM cards WHERE kind = 'opening' AND side = ?1 AND line LIKE ?2 || ' %'", params![side, gone])
                    .map_err(fail)?;
            }
            added += change
                .execute(
                    "INSERT INTO cards (kind, side, position, fen, chess960, line, answer_uci, answer_san, note, due_day)
                     VALUES ('opening',?1,?2,?3,0,?4,?5,?6,?7,?8)
                     ON CONFLICT (kind, side, position) DO UPDATE SET
                         line = excluded.line, answer_uci = excluded.answer_uci, answer_san = excluded.answer_san,
                         note = excluded.note, level = 0, due_day = excluded.due_day
                     WHERE answer_uci != excluded.answer_uci",
                    params![side, key, before.fen(), moves[..i].join(" "), played.uci, played.san, name, today],
                )
                .map_err(fail)?;
        }
        change.commit().map_err(fail)?;
        Ok(added)
    }

    pub fn due_cards(&self, kind: CardKind, today: i64, limit: u32) -> Result<Vec<Card>, String> {
        let sql = format!("SELECT {CARD_COLUMNS} FROM cards WHERE kind = ?1 AND due_day <= ?2 ORDER BY due_day, id LIMIT ?3");
        let mut query = self.db.prepare(&sql).map_err(fail)?;
        query.query_map(params![kind.name(), today, limit], read_card).and_then(Iterator::collect).map_err(fail)
    }

    pub fn cards(&self, kind: CardKind) -> Result<Vec<Card>, String> {
        self.due_cards(kind, i64::MAX, u32::MAX)
    }

    /// `today` sets when the card comes back; `now` is when it was answered.
    pub fn answer_card(&self, id: i64, correct: bool, today: i64, now: i64) -> Result<(), String> {
        let sql = "SELECT kind FROM cards WHERE id = ?1";
        if let Some(kind) = self.db.query_row(sql, [id], |r| r.get::<_, String>(0)).optional().map_err(fail)? {
            self.record_run(&kind, i64::from(correct), now)?;
        }
        let sql = format!("SELECT {CARD_COLUMNS} FROM cards WHERE id = ?1");
        let Some(card) = self.db.query_row(&sql, [id], read_card).optional().map_err(fail)? else { return Ok(()) };
        let next = card.schedule.answer(correct, today);
        self.db
            .execute("UPDATE cards SET level = ?2, lapses = ?3, due_day = ?4 WHERE id = ?1", params![id, next.level, next.lapses, next.due_day])
            .map(drop)
            .map_err(fail)
    }

    pub fn delete_card(&self, id: i64) -> Result<(), String> {
        self.db.execute("DELETE FROM cards WHERE id = ?1", [id]).map(drop).map_err(fail)
    }

    pub fn card_counts(&self, kind: CardKind, today: i64) -> Result<CardCounts, String> {
        let cards = self.cards(kind)?;
        Ok(CardCounts {
            due: cards.iter().filter(|c| c.schedule.due_day <= today).count() as u32,
            total: cards.len() as u32,
            learned: cards.iter().filter(|c| c.learned).count() as u32,
        })
    }

    /// What was played from a position in the library, most popular first. With a side, only
    /// the games the player had that colour in.
    pub fn explore(&self, fen: &str, side: Option<&str>) -> Result<Vec<Explored>, String> {
        self.explore_at(fen, side, None)
    }

    /// The same for games of one speed.
    pub fn explore_at(&self, fen: &str, side: Option<&str>, speed: Option<&str>) -> Result<Vec<Explored>, String> {
        let position = Position::from_fen(fen, false)?;
        let sql = "SELECT m.uci, SUM(g.result = '1-0'), SUM(g.result = '1/2-1/2'), SUM(g.result = '0-1')
            FROM moves_played m JOIN games g ON g.id = m.game_id
            WHERE m.position = ?1 AND (?2 IS NULL OR g.user_color = ?2) AND (?3 IS NULL OR g.speed = ?3)
            GROUP BY m.uci ORDER BY COUNT(*) DESC, m.uci";
        let mut query = self.db.prepare_cached(sql).map_err(fail)?;
        let rows: Vec<(String, u32, u32, u32)> = query
            .query_map(params![position_key(&position), side, speed], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
            .and_then(Iterator::collect)
            .map_err(fail)?;
        Ok(rows
            .into_iter()
            .filter_map(|(uci, white, draws, black)| {
                let san = position.san(position.parse_uci(&uci).ok()?);
                Some(Explored { uci, san, white, draws, black })
            })
            .collect())
    }

    /// Adds up the player's games and everything their reviews found.
    pub fn insights(&self) -> Result<Insights, String> {
        let mut query = self
            .db
            .prepare(
                "SELECT g.id, g.played_at, g.user_color, g.result, g.opening, r.data FROM games g
                 LEFT JOIN reviews r ON r.game_id = g.id WHERE g.user_color IS NOT NULL ORDER BY g.played_at, g.id",
            )
            .map_err(fail)?;
        let mut all = Insights::default();
        let mut classes = HashMap::new();
        let mut phases: [Vec<f64>; 3] = Default::default();
        let mut openings: HashMap<(String, String), (Tally, Vec<f64>)> = HashMap::new();
        let mut rows = query.query([]).map_err(fail)?;
        while let Some(r) = rows.next().map_err(fail)? {
            let get = |i: usize| r.get::<_, Option<String>>(i).map(Option::unwrap_or_default).map_err(fail);
            let (side, result, opening, data) = (get(2)?, get(3)?, get(4)?, get(5)?);
            let white = side == "white";
            all.games += 1;
            let family = opening.split(':').next().unwrap_or_default().trim().to_string();
            let entry = openings.entry((family, side)).or_default();
            for tally in [if white { &mut all.white } else { &mut all.black }, &mut entry.0] {
                tally.count(&result, white);
            }
            let Ok(review) = serde_json::from_str::<Review>(&data) else { continue };
            all.reviewed += 1;
            let mine = if white { &review.white } else { &review.black };
            for (class, n) in &mine.counts {
                *classes.entry(tag(class)).or_default() += n;
            }
            for (all, one) in phases.iter_mut().zip(mine.phases) {
                all.extend(one);
            }
            if let Some(accuracy) = mine.accuracy {
                entry.1.push(accuracy);
                all.accuracy.push(GameAccuracy { game_id: r.get(0).map_err(fail)?, played_at: r.get(1).map_err(fail)?, accuracy });
            }
        }
        all.classes = most_common(classes);
        all.phases = phases.map(|p| mean(&p));
        all.openings = openings
            .into_iter()
            .filter(|((name, _), _)| !name.is_empty())
            .map(|((name, side), (record, accuracy))| OpeningRecord {
                name,
                side,
                games: record.wins + record.draws + record.losses,
                record,
                accuracy: mean(&accuracy),
            })
            .filter(|o| o.games > 0)
            .collect();
        all.openings.sort_by(|a, b| b.games.cmp(&a.games).then_with(|| a.name.cmp(&b.name)).then_with(|| a.side.cmp(&b.side)));
        Ok(all)
    }
}
