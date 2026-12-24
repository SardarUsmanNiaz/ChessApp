//! Master games and perfect endgames, looked up from Lichess's public services on request.
use chess_core::Position;
use serde::{Deserialize, Serialize};
use std::time::Duration;

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Player {
    pub name: String,
    pub rating: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MasterMove {
    pub uci: String,
    pub san: String,
    pub white: u32,
    pub draws: u32,
    pub black: u32,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct MasterGame {
    pub id: String,
    pub winner: Option<String>,
    pub white: Player,
    pub black: Player,
    pub year: Option<u32>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Masters {
    pub moves: Vec<MasterMove>,
    #[serde(default)]
    pub top_games: Vec<MasterGame>,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct EndgameMove {
    pub uci: String,
    pub san: String,
    /// The result for the side to move afterwards, as Lichess names it.
    pub category: String,
    pub dtm: Option<i32>,
    pub dtz: Option<i32>,
}

/// What perfect play leads to.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Endgame {
    pub category: String,
    pub dtm: Option<i32>,
    pub dtz: Option<i32>,
    pub moves: Vec<EndgameMove>,
}

/// Tablebases cover positions with up to this many pieces, kings and pawns included.
pub const TABLEBASE_PIECES: u32 = 7;

/// Where a link to a single game points.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Link {
    Lichess(String),
    ChessCom(String),
}

pub fn game_link(text: &str) -> Option<Link> {
    let address = text.trim().trim_start_matches("https://").trim_start_matches("http://").trim_start_matches("www.");
    let (site, path) = address.split_once('/')?;
    let mut parts = path.split(['/', '?', '#']);
    match site {
        "lichess.org" => {
            // Game ids have 8 letters and digits; a player's own link carries 4 more.
            let id = parts.next().filter(|id| matches!(id.len(), 8 | 12) && id.bytes().all(|b| b.is_ascii_alphanumeric()))?;
            // Pages such as /training are words, not ids.
            (id != "training" && id != "analysis").then(|| Link::Lichess(id[..8].into()))
        }
        "chess.com" if path.contains("game/") => {
            parts.find(|p| p.len() >= 6 && p.bytes().all(|b| b.is_ascii_digit())).map(|id| Link::ChessCom(id.into()))
        }
        _ => None,
    }
}

pub struct Online {
    http: reqwest::Client,
}

impl Online {
    pub fn new() -> Result<Self, String> {
        let http = reqwest::Client::builder()
            .user_agent("chess-desktop-app/0.1")
            .timeout(Duration::from_secs(12))
            .build()
            .map_err(|e| e.to_string())?;
        Ok(Self { http })
    }

    async fn fetch(&self, url: &str, query: &[(&str, &str)]) -> Result<String, String> {
        let url = reqwest::Url::parse_with_params(url, query).map_err(|e| e.to_string())?;
        let answer = self.http.get(url).send().await.map_err(|_| "Lichess could not be reached. Check your connection.")?;
        match answer.status().as_u16() {
            200 => answer.text().await.map_err(|_| "The answer from Lichess was cut short.".into()),
            429 => Err("Lichess asks for a short break. Try again in a minute.".into()),
            code => Err(format!("Lichess could not answer just now ({code}).")),
        }
    }

    pub async fn masters(&self, position: &Position) -> Result<Masters, String> {
        let query = [("fen", position.fen()), ("moves", "12".into()), ("topGames", "6".into())];
        let query = query.each_ref().map(|(k, v)| (*k, v.as_str()));
        read(&self.fetch("https://explorer.lichess.ovh/masters", &query).await?)
    }

    pub async fn master_game(&self, id: &str) -> Result<String, String> {
        if id.is_empty() || id.len() > 12 || !id.bytes().all(|b| b.is_ascii_alphanumeric()) {
            return Err("That game could not be found.".into());
        }
        self.fetch(&format!("https://explorer.lichess.ovh/masters/pgn/{id}"), &[]).await
    }

    /// A Lichess game as PGN, by the id in its address.
    pub async fn lichess_game(&self, id: &str) -> Result<String, String> {
        let answer = self.fetch(&format!("https://lichess.org/game/export/{id}"), &[("evals", "false"), ("clocks", "true")]).await;
        answer.map_err(|e| if e.contains("(404)") { "Lichess has no game at that link.".into() } else { e })
    }

    /// `None` when the position has too many pieces to be solved, or castling is still possible.
    pub async fn endgame(&self, position: &Position) -> Result<Option<Endgame>, String> {
        let fen = position.fen();
        if position.board().occupied().len() > TABLEBASE_PIECES || fen.split(' ').nth(2) != Some("-") {
            return Ok(None);
        }
        read(&self.fetch("https://tablebase.lichess.ovh/standard", &[("fen", &fen)]).await?).map(Some)
    }
}

fn read<T: serde::de::DeserializeOwned>(json: &str) -> Result<T, String> {
    serde_json::from_str(json).map_err(|_| "Lichess sent an answer this version does not understand.".into())
}
