//! Brings in games from Chess.com and Lichess through their public APIs.
use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::Duration;

const USER_AGENT: &str = concat!("SessaChess/", env!("CARGO_PKG_VERSION"), " (desktop chess app)");
const BATCH: usize = 50;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Source {
    ChessCom,
    Lichess,
    Pgn,
    Bot,
}

impl Source {
    pub fn name(self) -> &'static str {
        match self {
            Source::ChessCom => "chesscom",
            Source::Lichess => "lichess",
            Source::Pgn => "pgn",
            Source::Bot => "bot",
        }
    }

    pub fn from_name(name: &str) -> Self {
        [Source::ChessCom, Source::Lichess, Source::Bot].into_iter().find(|s| s.name() == name).unwrap_or(Source::Pgn)
    }
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportedGame {
    pub source: Source,
    /// The game's id at its source, used to avoid importing it twice.
    pub external_id: String,
    pub url: Option<String>,
    pub pgn: String,
    pub white: String,
    pub black: String,
    pub white_rating: Option<u32>,
    pub black_rating: Option<u32>,
    pub result: String,
    /// How it ended: checkmate, resign, timeout, and so on.
    pub ending: String,
    pub speed: String,
    pub time_control: String,
    pub rated: bool,
    /// Unix time in seconds.
    pub played_at: i64,
}

fn text(v: &Value) -> String {
    v.as_str().unwrap_or_default().to_string()
}

fn rating(v: &Value) -> Option<u32> {
    v.as_u64().and_then(|r| u32::try_from(r).ok())
}

/// Both sites allow only letters, digits, hyphens and underscores.
pub fn valid_username(name: &str) -> bool {
    (1..=30).contains(&name.len()) && name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
}

pub fn parse_chesscom_month(json: &str) -> Result<Vec<ImportedGame>, String> {
    let month: Value = serde_json::from_str(json).map_err(|e| format!("Chess.com sent an unreadable answer: {e}"))?;
    let games = month["games"].as_array().ok_or("Chess.com sent an unexpected answer.")?;
    Ok(games.iter().filter_map(chesscom_game).collect())
}

fn chesscom_game(g: &Value) -> Option<ImportedGame> {
    if !matches!(g["rules"].as_str()?, "chess" | "chess960") {
        return None;
    }
    let (white, black) = (g["white"]["result"].as_str()?, g["black"]["result"].as_str()?);
    let result = match (white, black) {
        ("win", _) => "1-0",
        (_, "win") => "0-1",
        _ => "1/2-1/2",
    };
    // The loser's result says how the game ended; for draws both sides agree.
    let ending = match if white == "win" { black } else { white } {
        "checkmated" => "checkmate",
        "resigned" => "resign",
        "timevsinsufficient" => "insufficient",
        "50move" => "fiftyMoves",
        other => other,
    };
    let url = g["url"].as_str()?;
    Some(ImportedGame {
        source: Source::ChessCom,
        external_id: g["uuid"].as_str().unwrap_or(url).to_string(),
        url: Some(url.to_string()),
        pgn: g["pgn"].as_str()?.to_string(),
        white: text(&g["white"]["username"]),
        black: text(&g["black"]["username"]),
        white_rating: rating(&g["white"]["rating"]),
        black_rating: rating(&g["black"]["rating"]),
        result: result.into(),
        ending: ending.into(),
        speed: text(&g["time_class"]),
        time_control: text(&g["time_control"]),
        rated: g["rated"].as_bool().unwrap_or(false),
        played_at: g["end_time"].as_i64().unwrap_or(0),
    })
}

/// Reads one line of a Lichess export. Blank keep-alive lines and unsupported variants give `None`.
pub fn parse_lichess_line(json: &str) -> Result<Option<ImportedGame>, String> {
    if json.trim().is_empty() {
        return Ok(None);
    }
    let g: Value = serde_json::from_str(json).map_err(|e| format!("Lichess sent an unreadable answer: {e}"))?;
    let supported = matches!(g["variant"].as_str(), Some("standard" | "chess960" | "fromPosition"));
    let (Some(id), Some(pgn), true) = (g["id"].as_str(), g["pgn"].as_str(), supported) else { return Ok(None) };
    let player = |side: &str| {
        let p = &g["players"][side];
        match (p["user"]["name"].as_str(), p["aiLevel"].as_u64()) {
            (Some(name), _) => name.to_string(),
            (None, Some(level)) => format!("Stockfish level {level}"),
            _ => "Anonymous".to_string(),
        }
    };
    let result = match (g["winner"].as_str(), g["status"].as_str()) {
        (Some("white"), _) => "1-0",
        (Some("black"), _) => "0-1",
        (_, Some("started" | "created" | "aborted" | "noStart")) => return Ok(None),
        _ => "1/2-1/2",
    };
    let ending = match g["status"].as_str().unwrap_or_default() {
        "mate" => "checkmate",
        "outoftime" => "timeout",
        other => other,
    };
    let clock = &g["clock"];
    Ok(Some(ImportedGame {
        source: Source::Lichess,
        external_id: id.into(),
        url: Some(format!("https://lichess.org/{id}")),
        pgn: pgn.into(),
        white: player("white"),
        black: player("black"),
        white_rating: rating(&g["players"]["white"]["rating"]),
        black_rating: rating(&g["players"]["black"]["rating"]),
        result: result.into(),
        ending: ending.into(),
        speed: text(&g["speed"]),
        time_control: clock["initial"].as_u64().map_or_else(|| "-".into(), |s| format!("{s}+{}", clock["increment"].as_u64().unwrap_or(0))),
        rated: g["rated"].as_bool().unwrap_or(false),
        played_at: g["createdAt"].as_i64().unwrap_or(0) / 1000,
    }))
}

pub struct Client {
    http: reqwest::Client,
}

impl Client {
    pub fn new() -> Result<Self, String> {
        let http = reqwest::Client::builder()
            .user_agent(USER_AGENT)
            .connect_timeout(Duration::from_secs(15))
            .read_timeout(Duration::from_secs(60))
            .build()
            .map_err(|e| format!("Networking is not available: {e}"))?;
        Ok(Self { http })
    }

    async fn get(&self, site: &str, url: &str, accept: &str) -> Result<reqwest::Response, String> {
        let response = self.http.get(url).header("Accept", accept).send().await;
        let response = response.map_err(|_| format!("{site} could not be reached. Check your connection."))?;
        match response.status().as_u16() {
            200..=299 => Ok(response),
            404 => Err(format!("{site} has no player with that name.")),
            429 => Err(format!("{site} asked us to slow down. Try again in a minute.")),
            code => Err(format!("{site} answered with an error ({code}).")),
        }
    }

    /// Fetches games finished after `since`, newest month first, up to `max` games. Requests
    /// run one at a time, as Chess.com asks.
    pub async fn chesscom(&self, user: &str, since: i64, max: usize, mut on_games: impl FnMut(Vec<ImportedGame>)) -> Result<usize, String> {
        if !valid_username(user) {
            return Err("That does not look like a Chess.com username.".into());
        }
        let user = user.to_lowercase();
        let unreadable = |e: reqwest::Error| format!("Chess.com sent an unreadable answer: {e}");
        let list = self.get("Chess.com", &format!("https://api.chess.com/pub/player/{user}/games/archives"), "application/json").await?;
        let list: Value = list.json().await.map_err(unreadable)?;
        let mut found = 0;
        for month in list["archives"].as_array().into_iter().flatten().rev().filter_map(Value::as_str) {
            if !month.starts_with("https://api.chess.com/") {
                continue;
            }
            let body = self.get("Chess.com", month, "application/json").await?.text().await.map_err(unreadable)?;
            let games = parse_chesscom_month(&body)?;
            let oldest = games.iter().map(|g| g.played_at).min();
            let mut fresh: Vec<ImportedGame> = games.into_iter().filter(|g| g.played_at > since).collect();
            fresh.sort_by_key(|g| std::cmp::Reverse(g.played_at));
            fresh.truncate(max - found);
            found += fresh.len();
            if !fresh.is_empty() {
                on_games(fresh);
            }
            if found >= max || oldest.is_some_and(|t| t <= since) {
                break;
            }
        }
        Ok(found)
    }

    /// Streams games played after `since`, newest first, up to `max` games.
    pub async fn lichess(&self, user: &str, since: i64, max: usize, mut on_games: impl FnMut(Vec<ImportedGame>)) -> Result<usize, String> {
        if !valid_username(user) {
            return Err("That does not look like a Lichess username.".into());
        }
        let url = format!(
            "https://lichess.org/api/games/user/{user}?max={max}&since={}&clocks=true&evals=false&opening=true&pgnInJson=true",
            since.max(0) * 1000 + 1
        );
        let mut stream = self.get("Lichess", &url, "application/x-ndjson").await?.bytes_stream();
        let (mut pending, mut batch, mut found) = (Vec::new(), Vec::new(), 0);
        while let Some(chunk) = stream.next().await {
            pending.extend_from_slice(&chunk.map_err(|_| "The connection to Lichess was lost.")?);
            while let Some(end) = pending.iter().position(|&b| b == b'\n') {
                let line: Vec<u8> = pending.drain(..=end).collect();
                batch.extend(parse_lichess_line(&String::from_utf8_lossy(&line))?);
            }
            if batch.len() >= BATCH {
                found += batch.len();
                on_games(std::mem::take(&mut batch));
            }
        }
        batch.extend(parse_lichess_line(&String::from_utf8_lossy(&pending))?);
        found += batch.len();
        if !batch.is_empty() {
            on_games(batch);
        }
        Ok(found)
    }
}
