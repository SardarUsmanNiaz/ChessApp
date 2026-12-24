//! Shows how well mistakes are explained, on games the app has never seen.
//! The engine's work is kept in a file, so the wording can be tried again at once.
//! Usage: cargo run --release -p chess-services --example explanations -- analyse <games.pgn> <lines.jsonl>
//!        cargo run --release -p chess-services --example explanations -- report <lines.jsonl>
use chess_core::pgn::{parse_game, split_games};
use chess_core::review::{ReviewInput, review};
use chess_core::{Position, openings};
use chess_services::engine::Setup;
use chess_services::review_job::{Effort, analyse_game};
use std::collections::BTreeMap;
use std::io::Write;
use std::path::PathBuf;
use tokio::sync::watch;

const NODES: u64 = 200_000;
const WORKERS: usize = 6;

/// As many moves as the app counts material over.
const SHOWN: usize = 12;

/// The text of an error that no reason was found for.
const NO_REASON: &str = "Winning chances fall";

async fn analyse(games: &str, out: &str) {
    let engine = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../resources/engine/stockfish.exe");
    let text = std::fs::read_to_string(games).expect("the games");
    let mut file = std::fs::File::create(out).expect("a file to write");
    for game in split_games(&text) {
        let Ok(tree) = parse_game(game) else { continue };
        let moves: Vec<String> = tree.mainline().iter().skip(1).map(|&i| tree.nodes[i].uci.clone()).collect();
        let setup = Setup { fen: tree.nodes[0].fen.clone(), moves, chess960: false };
        let mut positions = vec![Position::from_fen(&setup.fen, false).expect("a start position")];
        for uci in &setup.moves {
            let mut next = positions[positions.len() - 1].clone();
            next.play_uci(uci).expect("a legal move");
            positions.push(next);
        }
        let effort = Effort { nodes: NODES, multipv: 2, workers: WORKERS };
        let lines = analyse_game(&engine, &setup, effort, watch::channel(false).1, |_, _| {}).await.expect("an analysis");
        let input = ReviewInput { start_fen: setup.fen, chess960: false, moves: setup.moves, lines, book_plies: openings::book_plies(&positions) };
        writeln!(file, "{}", serde_json::to_string(&input).expect("json")).expect("a line written");
    }
}

fn sans(from: &Position, line: &[String]) -> String {
    let mut p = from.clone();
    line.iter().take(SHOWN).map_while(|u| p.play_uci(u).ok().map(|m| m.san)).collect::<Vec<_>>().join(" ")
}

fn report(lines: &str) {
    let text = std::fs::read_to_string(lines).expect("the analysis");
    let mut counts: BTreeMap<String, (u32, u32)> = BTreeMap::new();
    for (g, line) in text.lines().enumerate() {
        let input: ReviewInput = serde_json::from_str(line).expect("json");
        let result = review(&input).expect("a review");
        let mut p = Position::from_fen(&input.start_fen, false).expect("a position");
        for (i, m) in result.moves.iter().enumerate() {
            let before = p.clone();
            p.play_uci(&m.uci).expect("a legal move");
            if !m.class.is_error() {
                continue;
            }
            let explained = !m.explanation.text.starts_with(NO_REASON);
            let count = counts.entry(format!("{:?}", m.class)).or_default();
            count.0 += u32::from(explained);
            count.1 += 1;
            let reply = input.lines[i + 1].first().map_or(String::new(), |l| sans(&p, &l.pv));
            let best = input.lines[i].first().map_or(String::new(), |l| sans(&before, &l.pv));
            println!("{}\t{g}\t{}\t{:?}\t{}\t{:.0}>{:.0}\t{}\t{}\treply {reply}\tbest {best}", if explained { "yes" } else { "NO" }, before.fen(), m.class, m.san, m.win_before, m.win_after, m.explanation.text, m.explanation.best_text.as_deref().unwrap_or("-"));
        }
    }
    for (class, (explained, all)) in counts {
        eprintln!("{class}: {explained} of {all} explained, {:.0}%", f64::from(explained) / f64::from(all) * 100.0);
    }
}

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.iter().map(String::as_str).collect::<Vec<_>>()[..] {
        ["analyse", games, out] => analyse(games, out).await,
        ["report", lines] => report(lines),
        _ => eprintln!("analyse <games.pgn> <lines.jsonl>, or report <lines.jsonl>"),
    }
}
