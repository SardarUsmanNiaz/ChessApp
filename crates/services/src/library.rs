//! The player's games, reviews and settings, in one SQLite file.
use crate::sync::{ImportedGame, Source};
use crate::training::position_key;
use chess_core::pgn::{parse_game, split_games};
use chess_core::{Position, openings};
use rusqlite::{Connection, OptionalExtension, Row, params};
use serde::{Deserialize, Serialize};
use std::path::Path;

/// Each entry upgrades the file by one version. Never edit one that has shipped.
const MIGRATIONS: [&str; 2] = ["
    CREATE TABLE games (
        id INTEGER PRIMARY KEY,
        source TEXT NOT NULL,
        external_id TEXT NOT NULL,
        url TEXT,
        pgn TEXT NOT NULL,
        white TEXT NOT NULL,
        black TEXT NOT NULL,
        white_rating INTEGER,
        black_rating INTEGER,
        result TEXT NOT NULL,
        ending TEXT NOT NULL,
        speed TEXT NOT NULL,
        time_control TEXT NOT NULL,
        rated INTEGER NOT NULL,
        played_at INTEGER NOT NULL,
        user_color TEXT,
        eco TEXT,
        opening TEXT,
        plies INTEGER NOT NULL,
        UNIQUE (source, external_id)
    );
    CREATE INDEX games_by_date ON games (played_at DESC, id DESC);
    CREATE TABLE reviews (
        game_id INTEGER PRIMARY KEY REFERENCES games (id) ON DELETE CASCADE,
        data TEXT NOT NULL,
        white_accuracy REAL,
        black_accuracy REAL
    );
    CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    -- Every opening move of every game, by position, for the opening tree.
    CREATE TABLE moves_played (
        position INTEGER NOT NULL,
        uci TEXT NOT NULL,
        game_id INTEGER NOT NULL REFERENCES games (id) ON DELETE CASCADE,
        PRIMARY KEY (position, uci, game_id)
    ) WITHOUT ROWID;
    CREATE INDEX moves_by_game ON moves_played (game_id);
    CREATE TABLE attempts (
        id INTEGER PRIMARY KEY,
        code TEXT NOT NULL,
        rating INTEGER NOT NULL,
        themes TEXT NOT NULL,
        solved INTEGER NOT NULL,
        rating_after REAL NOT NULL,
        at INTEGER NOT NULL
    );
    CREATE TABLE cards (
        id INTEGER PRIMARY KEY,
        kind TEXT NOT NULL,
        side TEXT NOT NULL,
        position INTEGER NOT NULL,
        fen TEXT NOT NULL,
        chess960 INTEGER NOT NULL,
        line TEXT NOT NULL,
        answer_uci TEXT NOT NULL,
        answer_san TEXT NOT NULL,
        played_san TEXT,
        win_before REAL,
        note TEXT NOT NULL,
        idea TEXT NOT NULL DEFAULT '',
        game_id INTEGER REFERENCES games (id) ON DELETE CASCADE,
        level INTEGER NOT NULL DEFAULT 0,
        lapses INTEGER NOT NULL DEFAULT 0,
        due_day INTEGER NOT NULL,
        UNIQUE (kind, side, position)
    );
    CREATE INDEX cards_by_game ON cards (game_id);
", "
    -- 'rated' puzzles move the rating; others, such as a rush, only count as practice.
    ALTER TABLE attempts ADD COLUMN mode TEXT NOT NULL DEFAULT 'rated';
    CREATE INDEX attempts_by_code ON attempts (code);
    -- Everything else that was practised, with a score to beat.
    CREATE TABLE runs (
        id INTEGER PRIMARY KEY,
        mode TEXT NOT NULL,
        score INTEGER NOT NULL,
        at INTEGER NOT NULL
    );
    CREATE INDEX runs_by_mode ON runs (mode);
    -- A game with the player's own notes and side lines. The game itself stays as it was played.
    CREATE TABLE studies (
        game_id INTEGER PRIMARY KEY REFERENCES games (id) ON DELETE CASCADE,
        pgn TEXT NOT NULL
    );
"];

/// How deep the opening tree goes.
const TREE_PLIES: usize = 30;

const COLUMNS: &str = "g.id, g.source, g.external_id, g.url, g.pgn, g.white, g.black, g.white_rating, g.black_rating,
    g.result, g.ending, g.speed, g.time_control, g.rated, g.played_at, g.user_color, g.eco, g.opening, g.plies,
    r.game_id IS NOT NULL, r.white_accuracy, r.black_accuracy";

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GameRow {
    pub id: i64,
    pub game: ImportedGame,
    pub user_color: Option<String>,
    pub eco: Option<String>,
    pub opening: Option<String>,
    pub plies: u32,
    /// Present once reviewed; either side may still have too few moves for a number.
    pub accuracy: Option<(Option<f64>, Option<f64>)>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Filter {
    /// Matches players and openings.
    pub text: String,
    pub source: Option<String>,
    pub speed: Option<String>,
    /// "win", "loss" or "draw", from the user's side.
    pub outcome: Option<String>,
    pub reviewed: Option<bool>,
    pub limit: u32,
    pub offset: u32,
}

/// How one game against a bot went.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BotGame {
    pub id: i64,
    pub bot: String,
    /// The strength it played at.
    pub level: Option<u32>,
    /// 1, 0.5 or 0, for the player.
    pub score: f64,
    /// Whether the player used hints, took moves back or heeded a warning.
    pub helped: bool,
    pub played_at: i64,
}

pub struct Library {
    pub(crate) db: Connection,
}

pub(crate) fn fail(e: rusqlite::Error) -> String {
    format!("The library could not be read or saved: {e}")
}

impl Library {
    pub fn open(path: &Path) -> Result<Self, String> {
        Self::prepare(Connection::open(path).map_err(fail)?)
    }

    /// Opens a library, first bringing over the one from before the app had its present name.
    /// The old one is only read, never changed, and only while there is no new one yet.
    pub fn open_or_move_in(path: &Path, old: &Path) -> Result<Self, String> {
        if !path.exists() && old.exists() {
            let failed = |e: rusqlite::Error| format!("Your games could not be brought over: {e}\n\nThey are still in {}. Move that file somewhere else to start with an empty library.", old.display());
            let half = path.with_extension("moving");
            let _ = std::fs::remove_file(&half);
            let source = Connection::open_with_flags(old, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(failed)?;
            source.query_row("SELECT COUNT(*) FROM games, settings", [], |_| Ok(())).map_err(failed)?;
            source.backup("main", &half, None::<fn(rusqlite::backup::Progress)>).map_err(failed)?;
            std::fs::rename(&half, path).map_err(|e| e.to_string())?;
        }
        Self::open(path)
    }

    pub fn in_memory() -> Result<Self, String> {
        Self::prepare(Connection::open_in_memory().map_err(fail)?)
    }

    fn prepare(mut db: Connection) -> Result<Self, String> {
        db.pragma_update(None, "journal_mode", "WAL").map_err(fail)?;
        db.pragma_update(None, "foreign_keys", true).map_err(fail)?;
        let version: i64 = db.pragma_query_value(None, "user_version", |r| r.get(0)).map_err(fail)?;
        let version = usize::try_from(version).unwrap_or(0);
        if version > MIGRATIONS.len() {
            return Err("This library was made by a newer version of the app.".into());
        }
        for (i, step) in MIGRATIONS.iter().enumerate().skip(version) {
            let change = db.transaction().map_err(fail)?;
            change.execute_batch(step).map_err(fail)?;
            change.pragma_update(None, "user_version", i as i64 + 1).map_err(fail)?;
            change.commit().map_err(fail)?;
        }
        Ok(Self { db })
    }

    /// Writes a complete copy of the library to a file.
    pub fn back_up(&self, path: &Path) -> Result<(), String> {
        self.db.backup("main", path, None::<fn(rusqlite::backup::Progress)>).map_err(fail)
    }

    /// Replaces everything with a backup, after checking that it really is one.
    pub fn restore(&mut self, path: &Path) -> Result<(), String> {
        let not_a_library = |_| "That file is not a backup of this app's library.".to_string();
        let source = Connection::open_with_flags(path, rusqlite::OpenFlags::SQLITE_OPEN_READ_ONLY).map_err(not_a_library)?;
        source.query_row("SELECT COUNT(*) FROM games, settings", [], |_| Ok(())).map_err(not_a_library)?;
        let version: i64 = source.pragma_query_value(None, "user_version", |r| r.get(0)).map_err(not_a_library)?;
        if usize::try_from(version).is_ok_and(|v| v > MIGRATIONS.len()) {
            return Err("That backup was made by a newer version of the app.".into());
        }
        drop(source);
        self.db.restore("main", path, None::<fn(rusqlite::backup::Progress)>).map_err(fail)?;
        let db = std::mem::replace(&mut self.db, Connection::open_in_memory().map_err(fail)?);
        *self = Self::prepare(db)?;
        Ok(())
    }

    /// Adds games that are not in the library yet and returns how many were new.
    pub fn add(&mut self, games: &[ImportedGame], user: Option<&str>) -> Result<usize, String> {
        let change = self.db.transaction().map_err(fail)?;
        let mut added = 0;
        {
            let mut insert = change
                .prepare(
                    "INSERT OR IGNORE INTO games (source, external_id, url, pgn, white, black, white_rating, black_rating,
                     result, ending, speed, time_control, rated, played_at, user_color, eco, opening, plies)
                     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18)",
                )
                .map_err(fail)?;
            let mut insert_move = change.prepare("INSERT OR IGNORE INTO moves_played (position, uci, game_id) VALUES (?1, ?2, ?3)").map_err(fail)?;
            for g in games {
                let is_user = |name: &str| user.is_some_and(|u| u.eq_ignore_ascii_case(name));
                let color = if is_user(&g.white) { Some("white") } else { is_user(&g.black).then_some("black") };
                let (plies, opening, moves) = describe(&g.pgn);
                let new = insert
                    .execute(params![
                        g.source.name(), g.external_id, g.url, g.pgn, g.white, g.black, g.white_rating, g.black_rating,
                        g.result, g.ending, g.speed, g.time_control, g.rated, g.played_at, color,
                        opening.map(|o| o.eco), opening.map(|o| o.name), plies
                    ])
                    .map_err(fail)?;
                if new == 0 {
                    continue;
                }
                added += new;
                let id = change.last_insert_rowid();
                for (position, uci) in moves {
                    insert_move.execute(params![position, uci, id]).map_err(fail)?;
                }
            }
        }
        change.commit().map_err(fail)?;
        Ok(added)
    }

    /// A page of games, newest first, with the total number that match.
    pub fn list(&self, filter: &Filter) -> Result<(Vec<GameRow>, u32), String> {
        let escaped = filter.text.trim().replace('\\', "\\\\").replace('%', "\\%").replace('_', "\\_");
        let conditions = "(?1 = '%%' OR g.white LIKE ?1 ESCAPE '\\' OR g.black LIKE ?1 ESCAPE '\\' OR g.opening LIKE ?1 ESCAPE '\\')
            AND (?2 IS NULL OR g.source = ?2)
            AND (?3 IS NULL OR g.speed = ?3)
            AND (?4 IS NULL OR ?4 = CASE
                WHEN g.user_color IS NULL THEN ''
                WHEN g.result = '1/2-1/2' THEN 'draw'
                WHEN (g.result = '1-0') = (g.user_color = 'white') THEN 'win'
                ELSE 'loss' END)
            AND (?5 IS NULL OR (r.game_id IS NOT NULL) = ?5)";
        let from = format!("FROM games g LEFT JOIN reviews r ON r.game_id = g.id WHERE {conditions}");
        let pattern = format!("%{escaped}%");
        let total = self
            .db
            .query_row(
                &format!("SELECT COUNT(*) {from}"),
                params![pattern, filter.source, filter.speed, filter.outcome, filter.reviewed],
                |r| r.get(0),
            )
            .map_err(fail)?;
        let mut query = self
            .db
            .prepare(&format!("SELECT {COLUMNS} {from} ORDER BY g.played_at DESC, g.id DESC LIMIT ?6 OFFSET ?7"))
            .map_err(fail)?;
        let rows = query
            .query_map(
                params![pattern, filter.source, filter.speed, filter.outcome, filter.reviewed, filter.limit, filter.offset],
                read_row,
            )
            .map_err(fail)?
            .collect::<Result<Vec<_>, _>>()
            .map_err(fail)?;
        Ok((rows, total))
    }

    pub fn get(&self, id: i64) -> Result<Option<GameRow>, String> {
        let sql = format!("SELECT {COLUMNS} FROM games g LEFT JOIN reviews r ON r.game_id = g.id WHERE g.id = ?1");
        self.db.query_row(&sql, [id], read_row).optional().map_err(fail)
    }

    /// Every finished game against a bot, oldest first. Games from a position the player set up are left out,
    /// and so is opening practice, which is often over once the opening is.
    pub fn bot_games(&self) -> Result<Vec<BotGame>, String> {
        let sql = "SELECT id, iif(user_color = 'white', black, white), iif(user_color = 'white', black_rating, white_rating),
                CASE result WHEN '1/2-1/2' THEN 0.5 WHEN iif(user_color = 'white', '1-0', '0-1') THEN 1.0 ELSE 0.0 END,
                instr(pgn, '[Help \"') > 0, played_at
            FROM games
            WHERE source = 'bot' AND user_color IS NOT NULL AND result <> '*'
                AND (instr(pgn, '[FEN \"') = 0 OR instr(pgn, '[Variant \"Chess960') > 0)
                AND instr(pgn, '[Event \"Opening practice\"') = 0
            ORDER BY played_at, id";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        let games = query.query_map([], |r| {
            Ok(BotGame { id: r.get(0)?, bot: r.get(1)?, level: r.get(2)?, score: r.get(3)?, helped: r.get(4)?, played_at: r.get(5)? })
        });
        games.map_err(fail)?.collect::<Result<_, _>>().map_err(fail)
    }

    pub fn id_of(&self, source: Source, external_id: &str) -> Result<Option<i64>, String> {
        let sql = "SELECT id FROM games WHERE source = ?1 AND external_id = ?2";
        self.db.query_row(sql, params![source.name(), external_id], |r| r.get(0)).optional().map_err(fail)
    }

    /// A Chess.com game by the number at the end of its address.
    pub fn by_number(&self, number: &str) -> Result<Option<i64>, String> {
        let sql = "SELECT id FROM games WHERE source = 'chesscom' AND url LIKE '%/' || ?1";
        self.db.query_row(sql, [number], |r| r.get(0)).optional().map_err(fail)
    }

    pub fn save_review(&self, id: i64, review: &str, white: Option<f64>, black: Option<f64>) -> Result<(), String> {
        let sql = "INSERT OR REPLACE INTO reviews (game_id, data, white_accuracy, black_accuracy) VALUES (?1, ?2, ?3, ?4)";
        self.db.execute(sql, params![id, review, white, black]).map(drop).map_err(fail)
    }

    pub fn review(&self, id: i64) -> Result<Option<String>, String> {
        self.db.query_row("SELECT data FROM reviews WHERE game_id = ?1", [id], |r| r.get(0)).optional().map_err(fail)
    }

    /// Keeps the player's notes and side lines on a game.
    pub fn save_study(&self, id: i64, pgn: &str) -> Result<(), String> {
        self.db.execute("INSERT OR REPLACE INTO studies (game_id, pgn) VALUES (?1, ?2)", params![id, pgn]).map(drop).map_err(fail)
    }

    pub fn study(&self, id: i64) -> Result<Option<String>, String> {
        self.db.query_row("SELECT pgn FROM studies WHERE game_id = ?1", [id], |r| r.get(0)).optional().map_err(fail)
    }

    pub fn delete(&self, id: i64) -> Result<(), String> {
        self.db.execute("DELETE FROM games WHERE id = ?1", [id]).map(drop).map_err(fail)
    }

    pub fn setting(&self, key: &str) -> Result<Option<String>, String> {
        self.db.query_row("SELECT value FROM settings WHERE key = ?1", [key], |r| r.get(0)).optional().map_err(fail)
    }

    pub fn set_setting(&self, key: &str, value: &str) -> Result<(), String> {
        let sql = "INSERT OR REPLACE INTO settings (key, value) VALUES (?1, ?2)";
        self.db.execute(sql, params![key, value]).map(drop).map_err(fail)
    }
}

fn read_row(r: &Row) -> rusqlite::Result<GameRow> {
    let reviewed: bool = r.get(19)?;
    Ok(GameRow {
        id: r.get(0)?,
        game: ImportedGame {
            source: Source::from_name(&r.get::<_, String>(1)?),
            external_id: r.get(2)?,
            url: r.get(3)?,
            pgn: r.get(4)?,
            white: r.get(5)?,
            black: r.get(6)?,
            white_rating: r.get(7)?,
            black_rating: r.get(8)?,
            result: r.get(9)?,
            ending: r.get(10)?,
            speed: r.get(11)?,
            time_control: r.get(12)?,
            rated: r.get(13)?,
            played_at: r.get(14)?,
        },
        user_color: r.get(15)?,
        eco: r.get(16)?,
        opening: r.get(17)?,
        plies: r.get(18)?,
        accuracy: if reviewed { Some((r.get(20)?, r.get(21)?)) } else { None },
    })
}

/// The number of moves in a game's main line, its opening, and each opening position with the move played there.
fn describe(pgn: &str) -> (u32, Option<openings::Opening>, Vec<(i64, String)>) {
    let Ok(tree) = parse_game(pgn) else { return (0, None, vec![]) };
    let line = tree.mainline();
    let plies = line.len().saturating_sub(1) as u32;
    let Ok(start) = Position::from_fen(&tree.nodes[0].fen, tree.chess960) else { return (plies, None, vec![]) };
    let mut positions = vec![start];
    let mut moves = Vec::new();
    for &i in line.iter().skip(1).take(40) {
        let mut next = positions[positions.len() - 1].clone();
        let key = position_key(&next);
        if next.play_uci(&tree.nodes[i].uci).is_err() {
            break;
        }
        if !tree.chess960 && moves.len() < TREE_PLIES {
            moves.push((key, tree.nodes[i].uci.clone()));
        }
        positions.push(next);
    }
    (plies, openings::name_game(&positions), moves)
}

/// Reads the games in a PGN file, with a message for each one that could not be used.
pub fn games_from_pgn(text: &str) -> (Vec<ImportedGame>, Vec<String>) {
    let (mut games, mut problems) = (Vec::new(), Vec::new());
    for (i, source) in split_games(text).into_iter().enumerate() {
        let tree = match parse_game(source) {
            Ok(tree) => tree,
            Err(e) => {
                problems.push(format!("Game {}: {e}", i + 1));
                continue;
            }
        };
        let header = |name: &str| tree.header(name).map(str::trim).filter(|v| !v.is_empty() && !v.starts_with('?') && *v != "-");
        let rating = |name: &str| header(name).and_then(|v| v.parse().ok());
        let name = |side: &str| header(side).unwrap_or("Unknown").to_string();
        games.push(ImportedGame {
            source: Source::Pgn,
            external_id: fingerprint(source),
            url: header("Link").or(header("Site")).filter(|v| v.starts_with("https://")).map(String::from),
            pgn: source.trim().to_string(),
            white: name("White"),
            black: name("Black"),
            white_rating: rating("WhiteElo"),
            black_rating: rating("BlackElo"),
            result: tree.result.clone(),
            ending: String::new(),
            speed: String::new(),
            time_control: header("TimeControl").unwrap_or("-").to_string(),
            rated: false,
            played_at: header("UTCDate").or(header("Date")).and_then(unix_day).unwrap_or(0) * 86_400,
        });
    }
    (games, problems)
}

/// FNV-1a over the words of a game, so spacing and line endings do not matter.
fn fingerprint(text: &str) -> String {
    let bytes = text.split_whitespace().flat_map(|w| w.bytes().chain(*b" "));
    let hash = bytes.fold(0xcbf2_9ce4_8422_2325_u64, |h, b| (h ^ u64::from(b)).wrapping_mul(0x0100_0000_01b3));
    format!("{hash:016x}")
}

/// Days since 1970 for a PGN date such as "2024.02.29"; an unknown month or day counts as the first.
fn unix_day(date: &str) -> Option<i64> {
    let mut parts = date.split(['.', '-', '/']).map(|p| p.parse::<i64>().ok());
    let year = parts.next()??;
    let month = parts.next().flatten().unwrap_or(1).clamp(1, 12);
    let day = parts.next().flatten().unwrap_or(1).clamp(1, 31);
    // Counts from 1 March, so leap days fall at the end of the year.
    let (y, m) = if month > 2 { (year, month - 3) } else { (year - 1, month + 9) };
    let era = y.div_euclid(400);
    let year_of_era = y.rem_euclid(400);
    let day_of_year = (153 * m + 2) / 5 + day - 1;
    Some(era * 146_097 + year_of_era * 365 + year_of_era / 4 - year_of_era / 100 + day_of_year - 719_468)
}
