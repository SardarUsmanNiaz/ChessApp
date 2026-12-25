//! Getting to know a real opponent from their public games: how they open, where they struggle,
//! and how they lose. Every rival has a small library of their own, so that their games never
//! mix with the player's.
use crate::coach::Habit;
use crate::library::{Library, fail};
use crate::sync::{ImportedGame, Source, valid_username};
use crate::training::Tally;
use chess_core::{Position, openings};
use rusqlite::{OptionalExtension, params};
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::path::PathBuf;

/// How far into a game a weak spot is looked for, in half-moves.
const DEPTH: usize = 16;
/// Fewer games than this say nothing.
const LEAST: usize = 5;
/// How unlikely a result must be by chance alone, in standard deviations.
const SURPRISE: f64 = 1.3;
/// And how much it must differ from what the ratings promise, in points a game.
const MATTERS: f64 = 0.08;
const SPOTS: usize = 4;
/// A game lost by this half-move was a short one.
const SHORT: u32 = 50;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Dossier {
    /// As the site writes it.
    pub name: String,
    pub games: u32,
    /// When the first and the last of these games were played.
    pub since: i64,
    pub until: i64,
    /// Every speed they play, the most common first.
    pub speeds: Vec<Speed>,
    pub white: Tally,
    pub black: Tally,
    /// Lines where they score worse, and better, than the ratings promise.
    pub weak: Vec<Spot>,
    pub strong: Vec<Spot>,
    pub losses: Losses,
    /// What a closer look with the engine has found so far.
    pub studied: Studied,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Speed {
    pub speed: String,
    pub games: u32,
    /// After the latest game at this speed.
    pub rating: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Spot {
    /// The side the rival has.
    pub side: String,
    pub line: Vec<String>,
    pub name: Option<String>,
    pub games: u32,
    pub points: f64,
    /// What the ratings promised from these games.
    pub expected: f64,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Losses {
    pub games: u32,
    pub on_time: u32,
    pub resigned: u32,
    pub mated: u32,
    /// Lost within 25 moves.
    pub short: u32,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Studied {
    pub games: u32,
    pub accuracy: Option<f64>,
    pub phases: [Option<f64>; 3],
    pub habits: Vec<Habit>,
}

/// Someone who was looked up before.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Rival {
    pub site: Source,
    pub name: String,
    pub games: u32,
    pub rating: Option<u32>,
    /// When their games were last fetched.
    pub seen: i64,
}

/// Someone the player has met on a site.
#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Met {
    pub site: Source,
    pub name: String,
    pub games: u32,
    /// The player's own points against them.
    pub points: f64,
    pub rating: Option<u32>,
}

/// One of the rival's games, as far as results go.
struct Played {
    points: f64,
    expected: f64,
}

/// A position they reached often enough, with the games that went through it.
struct Node {
    side: &'static str,
    line: Vec<String>,
    games: HashSet<i64>,
    points: f64,
    expected: f64,
}

impl Node {
    fn margin(&self) -> f64 {
        (self.points - self.expected) / self.games.len() as f64
    }

    /// In standard deviations of a game without draws, which is the most careful guess.
    fn surprise(&self) -> f64 {
        self.margin() * 2.0 * (self.games.len() as f64).sqrt()
    }

    fn overlaps(&self, other: &Node) -> bool {
        self.side == other.side && self.games.intersection(&other.games).count() * 2 > self.games.len().min(other.games.len())
    }
}

/// The score the ratings promise, by Elo's formula.
fn promised(own: Option<u32>, other: Option<u32>) -> f64 {
    own.zip(other).map_or(0.5, |(own, other)| 1.0 / (1.0 + 10_f64.powf((f64::from(other) - f64::from(own)) / 400.0)))
}

impl Library {
    /// Everything the games say about the player this library belongs to, at one speed or at all.
    pub fn dossier(&self, speed: Option<&str>) -> Result<Dossier, String> {
        let sql = "SELECT id, user_color, result, ending, plies, played_at, white, black, white_rating, black_rating FROM games
            WHERE user_color IS NOT NULL AND result <> '*' AND (?1 IS NULL OR speed = ?1) ORDER BY played_at, id";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        let mut rows = query.query([speed]).map_err(fail)?;
        let mut all = Dossier { speeds: self.speeds()?, ..Default::default() };
        let mut played = HashMap::new();
        while let Some(r) = rows.next().map_err(fail)? {
            let get = |i: usize| r.get::<_, String>(i).map_err(fail);
            let rating = |i: usize| r.get::<_, Option<u32>>(i).map_err(fail);
            let (white, result, ending) = (get(1)? == "white", get(2)?, get(3)?);
            let at: i64 = r.get(5).map_err(fail)?;
            if all.games == 0 {
                all.since = at;
            }
            (all.until, all.games, all.name) = (at, all.games + 1, get(if white { 6 } else { 7 })?);
            let tally = if white { &mut all.white } else { &mut all.black };
            tally.count(&result, white);
            let points = match (result.as_str(), white) {
                ("1/2-1/2", _) => 0.5,
                ("1-0", true) | ("0-1", false) => 1.0,
                _ => 0.0,
            };
            if points == 0.0 {
                all.losses.games += 1;
                match ending.as_str() {
                    "timeout" | "outoftime" => all.losses.on_time += 1,
                    "resign" => all.losses.resigned += 1,
                    "checkmate" | "mate" => all.losses.mated += 1,
                    _ => {}
                }
                all.losses.short += u32::from(r.get::<_, u32>(4).map_err(fail)? <= SHORT);
            }
            let (own, other) = if white { (rating(8)?, rating(9)?) } else { (rating(9)?, rating(8)?) };
            played.insert(r.get::<_, i64>(0).map_err(fail)?, Played { points, expected: promised(own, other) });
        }
        let mut nodes = self.nodes("white", &played)?;
        nodes.extend(self.nodes("black", &played)?);
        nodes.retain(|n| n.surprise().abs() >= SURPRISE && n.margin().abs() >= MATTERS);
        let (strong, weak): (Vec<_>, Vec<_>) = nodes.into_iter().partition(|n| n.margin() > 0.0);
        (all.weak, all.strong) = (choose(weak)?, choose(strong)?);
        let insights = self.insights()?;
        let accuracies: Vec<f64> = insights.accuracy.iter().map(|a| a.accuracy).collect();
        all.studied = Studied {
            games: insights.reviewed,
            accuracy: crate::training::mean(&accuracies),
            phases: insights.phases,
            habits: self.coach(0)?.habits,
        };
        Ok(all)
    }

    fn speeds(&self) -> Result<Vec<Speed>, String> {
        // SQLite takes the other columns from the row that holds the maximum.
        let sql = "SELECT speed, COUNT(*), iif(user_color = 'white', white_rating, black_rating), MAX(played_at) FROM games
            WHERE user_color IS NOT NULL AND speed <> '' GROUP BY speed ORDER BY 2 DESC, 1";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        let speeds = query.query_map([], |r| Ok(Speed { speed: r.get(0)?, games: r.get(1)?, rating: r.get(2)? }));
        speeds.map_err(fail)?.collect::<Result<_, _>>().map_err(fail)
    }

    /// The opening positions these games went through more than a few times.
    fn nodes(&self, side: &'static str, played: &HashMap<i64, Played>) -> Result<Vec<Node>, String> {
        let sql = "SELECT m.uci, m.game_id FROM moves_played m JOIN games g ON g.id = m.game_id WHERE m.position = ?1 AND g.user_color = ?2";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        let mut nodes = Vec::new();
        let mut open = vec![(Position::startpos(), Vec::<String>::new())];
        while let Some((position, line)) = open.pop() {
            let mut replies: HashMap<String, HashSet<i64>> = HashMap::new();
            let rows = query.query_map(params![crate::training::position_key(&position), side], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?)));
            for row in rows.map_err(fail)? {
                let (uci, game) = row.map_err(fail)?;
                if played.contains_key(&game) {
                    replies.entry(uci).or_default().insert(game);
                }
            }
            for (uci, games) in replies {
                let mut next = position.clone();
                if games.len() < LEAST || next.play_uci(&uci).is_err() {
                    continue;
                }
                let line: Vec<String> = line.iter().cloned().chain([uci]).collect();
                let sum = |of: fn(&Played) -> f64| games.iter().map(|id| of(&played[id])).sum();
                let (points, expected) = (sum(|p| p.points), sum(|p| p.expected));
                if line.len() < DEPTH {
                    open.push((next, line.clone()));
                }
                nodes.push(Node { side, line, games, points, expected });
            }
        }
        Ok(nodes)
    }

    /// The latest games of at least so many half-moves that the engine has not looked at.
    pub fn unstudied(&self, speed: Option<&str>, count: u32, plies: u32) -> Result<Vec<i64>, String> {
        let sql = "SELECT g.id FROM games g LEFT JOIN reviews r ON r.game_id = g.id
            WHERE r.game_id IS NULL AND g.user_color IS NOT NULL AND g.plies >= ?1 AND (?2 IS NULL OR g.speed = ?2)
            ORDER BY g.played_at DESC, g.id DESC LIMIT ?3";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        query.query_map(params![plies, speed, count], |r| r.get(0)).and_then(Iterator::collect).map_err(fail)
    }

    /// The people the player has met online, those met most often first.
    pub fn people_met(&self, count: u32) -> Result<Vec<Met>, String> {
        let sql = "SELECT source, iif(user_color = 'white', black, white) AS name, COUNT(*),
                SUM(CASE result WHEN '1/2-1/2' THEN 0.5 WHEN iif(user_color = 'white', '1-0', '0-1') THEN 1.0 ELSE 0.0 END),
                iif(user_color = 'white', black_rating, white_rating), MAX(played_at)
            FROM games WHERE user_color IS NOT NULL AND source IN ('chesscom', 'lichess') AND result <> '*'
            GROUP BY source, lower(name) ORDER BY 3 DESC, 6 DESC";
        let mut query = self.db.prepare(sql).map_err(fail)?;
        let people = query.query_map([], |r| {
            Ok(Met { site: Source::from_name(&r.get::<_, String>(0)?), name: r.get(1)?, games: r.get(2)?, points: r.get(3)?, rating: r.get(4)? })
        });
        let people: Vec<Met> = people.map_err(fail)?.collect::<Result<_, _>>().map_err(fail)?;
        // Computers and people without an account cannot be looked up.
        Ok(people.into_iter().filter(|m| valid_username(&m.name) && m.name != "Anonymous").take(count as usize).collect())
    }
}

/// The most telling positions, leaving out those that are mostly the same games again.
fn choose(mut nodes: Vec<Node>) -> Result<Vec<Spot>, String> {
    // Of positions reached in the same games the last one says the most.
    nodes.sort_by(|a, b| b.surprise().abs().total_cmp(&a.surprise().abs()).then(b.line.len().cmp(&a.line.len())).then_with(|| a.line.cmp(&b.line)));
    let mut chosen: Vec<Node> = Vec::new();
    for node in nodes {
        if chosen.len() < SPOTS && !chosen.iter().any(|c| c.overlaps(&node)) {
            chosen.push(node);
        }
    }
    chosen
        .into_iter()
        .map(|Node { side, line, games, points, expected }| {
            let mut positions = vec![Position::startpos()];
            for uci in &line {
                let mut next = positions[positions.len() - 1].clone();
                next.play_uci(uci)?;
                positions.push(next);
            }
            let name = openings::name_game(&positions).map(|o| o.name.to_string());
            Ok(Spot { side: side.into(), line, name, games: games.len() as u32, points, expected })
        })
        .collect()
}

/// The folder with a file for everyone who was looked up.
pub struct Rivals {
    folder: PathBuf,
}

impl Rivals {
    pub fn new(folder: PathBuf) -> Self {
        Self { folder }
    }

    fn file(&self, site: Source, name: &str) -> Result<PathBuf, String> {
        if !valid_username(name) || !matches!(site, Source::ChessCom | Source::Lichess) {
            return Err("That does not look like a username.".into());
        }
        Ok(self.folder.join(format!("{}-{}.db", site.name(), name.to_lowercase())))
    }

    /// The library of a rival who was looked up before.
    pub fn find(&self, site: Source, name: &str) -> Result<Option<Library>, String> {
        let file = self.file(site, name)?;
        if file.exists() { Library::open(&file).map(Some) } else { Ok(None) }
    }

    /// Adds games to a rival's library and returns how many were new.
    pub fn keep(&self, site: Source, name: &str, games: &[ImportedGame], now: i64) -> Result<usize, String> {
        let file = self.file(site, name)?;
        std::fs::create_dir_all(&self.folder).map_err(|e| format!("Their games could not be saved: {e}"))?;
        let mut library = Library::open(&file)?;
        library.set_setting("seen", &now.to_string())?;
        library.add(games, Some(name))
    }

    /// When the latest game that is known of a rival was played.
    pub fn newest(&self, site: Source, name: &str) -> Result<Option<i64>, String> {
        let Some(library) = self.find(site, name)? else { return Ok(None) };
        library.db.query_row("SELECT MAX(played_at) FROM games", [], |r| r.get(0)).optional().map(Option::flatten).map_err(fail)
    }

    /// Everyone looked up so far, the latest first.
    pub fn list(&self) -> Result<Vec<Rival>, String> {
        let Ok(files) = std::fs::read_dir(&self.folder) else { return Ok(vec![]) };
        let mut found = Vec::new();
        for file in files.flatten().map(|f| f.path()) {
            let Some((site, name)) = file.file_name().and_then(|n| n.to_str()).and_then(|n| n.strip_suffix(".db")).and_then(|n| n.split_once('-')) else { continue };
            let site = Source::from_name(site);
            let Ok(Some(library)) = self.find(site, name) else { continue };
            let sql = "SELECT COUNT(*), iif(user_color = 'white', white, black), iif(user_color = 'white', white_rating, black_rating), MAX(played_at) FROM games WHERE user_color IS NOT NULL";
            let row: Result<(u32, Option<String>, Option<u32>), _> = library.db.query_row(sql, [], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)));
            let Ok((games, Some(name), rating)) = row else { continue };
            let seen = library.setting("seen")?.and_then(|s| s.parse().ok()).unwrap_or(0);
            found.push(Rival { site, name, games, rating, seen });
        }
        found.sort_by(|a, b| b.seen.cmp(&a.seen).then_with(|| a.name.cmp(&b.name)));
        Ok(found)
    }

    pub fn forget(&self, site: Source, name: &str) -> Result<(), String> {
        let file = self.file(site, name)?;
        for end in ["db-wal", "db-shm"] {
            let _ = std::fs::remove_file(file.with_extension(end));
        }
        std::fs::remove_file(&file).map_err(|e| format!("Their games could not be removed: {e}"))
    }
}
