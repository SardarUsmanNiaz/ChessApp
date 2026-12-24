//! Talks to a UCI engine running as a separate process.
use chess_core::Position;
use chess_core::accuracy::Score;
use chess_core::review::EngineLine;
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::process::Stdio;
use std::time::Duration;
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader, Lines};
use tokio::process::{Child, ChildStdin, ChildStdout, Command};
use tokio::sync::watch;
use tokio::time::timeout;

const STARTUP_TIMEOUT: Duration = Duration::from_secs(20);

/// A position to analyse, with the moves that led to it so repetitions are understood.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Setup {
    pub fen: String,
    pub moves: Vec<String>,
    pub chess960: bool,
}

impl Setup {
    pub fn position(&self) -> Result<Position, String> {
        let mut p = Position::from_fen(&self.fen, self.chess960)?;
        for uci in &self.moves {
            p.play_uci(uci)?;
        }
        Ok(p)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "camelCase")]
pub enum Limit {
    Nodes(u64),
    Depth(u32),
    Millis(u64),
    Infinite,
}

/// The engine's current opinion: lines best first, scored from White's side.
#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Snapshot {
    pub depth: u32,
    pub nodes: u64,
    pub nps: u64,
    pub lines: Vec<EngineLine>,
}

#[derive(Clone, Debug, PartialEq)]
pub struct Info {
    pub depth: u32,
    pub multipv: usize,
    pub score: Score,
    pub nodes: u64,
    pub nps: u64,
    pub pv: Vec<String>,
}

/// Reads an `info` line. Bounds and progress reports carry no settled score, so they are skipped.
pub fn parse_info(line: &str, white_to_move: bool) -> Option<Info> {
    let mut words = line.split_whitespace();
    if words.next() != Some("info") {
        return None;
    }
    let mut info = Info { depth: 0, multipv: 1, score: Score::Cp(0), nodes: 0, nps: 0, pv: Vec::new() };
    let mut scored = false;
    while let Some(word) = words.next() {
        match word {
            "string" | "lowerbound" | "upperbound" => return None,
            "depth" => info.depth = words.next()?.parse().ok()?,
            "multipv" => info.multipv = words.next()?.parse().ok()?,
            "nodes" => info.nodes = words.next()?.parse().ok()?,
            "nps" => info.nps = words.next()?.parse().ok()?,
            "score" => {
                let kind = words.next()?;
                let value: i32 = words.next()?.parse().ok()?;
                let value = if white_to_move { value } else { -value };
                info.score = match kind {
                    "cp" => Score::Cp(value),
                    "mate" => Score::Mate(value),
                    _ => return None,
                };
                scored = true;
            }
            "pv" => info.pv = words.by_ref().map(String::from).collect(),
            _ => {}
        }
    }
    (scored && !info.pv.is_empty() && info.multipv > 0).then_some(info)
}

pub struct Engine {
    _process: Child,
    input: ChildStdin,
    output: Lines<BufReader<ChildStdout>>,
    name: String,
    multipv: u32,
    chess960: bool,
    /// A search was started and its `bestmove` has not been read yet.
    searching: bool,
    chosen: Option<String>,
}

impl Engine {
    pub async fn start(path: &Path, threads: u32, hash_mb: u32) -> Result<Self, String> {
        let mut command = Command::new(path);
        command.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null()).kill_on_drop(true);
        #[cfg(windows)]
        {
            const CREATE_NO_WINDOW: u32 = 0x0800_0000;
            const BELOW_NORMAL_PRIORITY: u32 = 0x0000_4000; // the interface always comes first
            command.creation_flags(CREATE_NO_WINDOW | BELOW_NORMAL_PRIORITY);
        }
        let mut process = command.spawn().map_err(|e| format!("The chess engine could not start: {e}"))?;
        let input = process.stdin.take().ok_or("The chess engine has no input.")?;
        let output = process.stdout.take().ok_or("The chess engine has no output.")?;
        let mut engine = Self {
            _process: process,
            input,
            output: BufReader::new(output).lines(),
            name: String::new(),
            multipv: 1,
            chess960: false,
            searching: false,
            chosen: None,
        };
        let greeting = async {
            engine.send("uci").await?;
            loop {
                let line = engine.read().await?;
                if let Some(name) = line.strip_prefix("id name ") {
                    engine.name = name.trim().to_string();
                }
                if line.trim() == "uciok" {
                    return Ok::<(), String>(());
                }
            }
        };
        timeout(STARTUP_TIMEOUT, greeting).await.map_err(|_| "The chess engine did not answer.".to_string())??;
        engine.set_option("Threads", &threads.max(1).to_string()).await?;
        engine.set_option("Hash", &hash_mb.max(1).to_string()).await?;
        engine.ready().await?;
        Ok(engine)
    }

    pub fn name(&self) -> &str {
        &self.name
    }

    async fn send(&mut self, command: &str) -> Result<(), String> {
        let lost = |e: std::io::Error| format!("The chess engine stopped: {e}");
        self.input.write_all(format!("{command}\n").as_bytes()).await.map_err(lost)?;
        self.input.flush().await.map_err(lost)
    }

    async fn read(&mut self) -> Result<String, String> {
        match self.output.next_line().await {
            Ok(Some(line)) if line.contains("CRITICAL ERROR") => Err(format!("The chess engine refused a position: {line}")),
            Ok(Some(line)) => Ok(line),
            Ok(None) => Err("The chess engine stopped unexpectedly.".into()),
            Err(e) => Err(format!("The chess engine stopped: {e}")),
        }
    }

    pub async fn set_option(&mut self, name: &str, value: &str) -> Result<(), String> {
        self.send(&format!("setoption name {name} value {value}")).await
    }

    async fn ready(&mut self) -> Result<(), String> {
        self.send("isready").await?;
        while self.read().await?.trim() != "readyok" {}
        Ok(())
    }

    /// Forgets everything learned so far, so the next result depends only on its position.
    pub async fn clear(&mut self) -> Result<(), String> {
        self.finish_search().await?;
        self.send("ucinewgame").await?;
        self.ready().await
    }

    /// Ends a search whose caller went away, so its output is not mistaken for the next one's.
    async fn finish_search(&mut self) -> Result<(), String> {
        if self.searching {
            self.send("stop").await?;
            while !self.read().await?.starts_with("bestmove") {}
            self.searching = false;
        }
        Ok(())
    }

    /// The move the engine chooses to play. At limited strength this is deliberately not
    /// always its top line, so it is read from `bestmove`.
    pub async fn best_move(&mut self, setup: &Setup, limit: Limit, stop: watch::Receiver<bool>) -> Result<String, String> {
        self.analyse(setup, limit, 1, stop, |_| {}).await?;
        self.chosen.clone().ok_or_else(|| "There are no legal moves here.".into())
    }

    /// Analyses until the limit is reached or `stop` becomes true, reporting as it goes.
    pub async fn analyse(
        &mut self,
        setup: &Setup,
        limit: Limit,
        multipv: u32,
        mut stop: watch::Receiver<bool>,
        mut on_update: impl FnMut(Snapshot),
    ) -> Result<Snapshot, String> {
        let position = setup.position()?;
        let choices = position.legal_moves().len();
        self.chosen = None;
        if choices == 0 {
            return Ok(Snapshot::default());
        }
        self.finish_search().await?;
        if self.multipv != multipv.max(1) {
            self.multipv = multipv.max(1);
            self.set_option("MultiPV", &self.multipv.to_string()).await?;
        }
        if self.chess960 != setup.chess960 {
            self.chess960 = setup.chess960;
            self.set_option("UCI_Chess960", if setup.chess960 { "true" } else { "false" }).await?;
        }
        let start = Position::from_fen(&setup.fen, setup.chess960)?.fen();
        let moves = if setup.moves.is_empty() { String::new() } else { format!(" moves {}", setup.moves.join(" ")) };
        self.send(&format!("position fen {start}{moves}")).await?;
        self.send(&match limit {
            Limit::Nodes(n) => format!("go nodes {n}"),
            Limit::Depth(d) => format!("go depth {d}"),
            Limit::Millis(ms) => format!("go movetime {ms}"),
            Limit::Infinite => "go infinite".into(),
        })
        .await?;
        self.searching = true;

        let white = position.turn() == cozy_chess::Color::White;
        let expected = choices.min(self.multipv as usize);
        let mut current: Vec<EngineLine> = Vec::with_capacity(expected);
        let mut settled = Snapshot::default();
        let mut stop_sent = false;
        let mut can_stop = true;
        loop {
            if *stop.borrow() && !stop_sent {
                stop_sent = true;
                self.send("stop").await?;
            }
            let line = tokio::select! {
                line = self.read() => line?,
                changed = stop.changed(), if can_stop && !stop_sent => {
                    can_stop = changed.is_ok();
                    continue;
                }
            };
            if line.starts_with("bestmove") {
                self.searching = false;
                self.chosen = line.split_whitespace().nth(1).filter(|m| *m != "(none)").map(String::from);
                if settled.lines.is_empty() {
                    settled.lines = current;
                }
                return Ok(settled);
            }
            let Some(info) = parse_info(&line, white) else { continue };
            let (slot, entry) = (info.multipv - 1, EngineLine { score: info.score, pv: info.pv, depth: info.depth });
            if slot < current.len() {
                current[slot] = entry;
            } else if slot == current.len() {
                current.push(entry);
            }
            if info.multipv == expected && current.len() == expected {
                settled = Snapshot { depth: info.depth, nodes: info.nodes, nps: info.nps, lines: current.clone() };
                on_update(settled.clone());
            }
        }
    }
}
