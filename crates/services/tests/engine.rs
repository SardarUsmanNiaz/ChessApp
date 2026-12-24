use chess_core::accuracy::Score;
use chess_core::review::{ReviewInput, review};
use chess_core::{Position, openings};
use chess_services::engine::{Engine, Limit, Setup, parse_info};
use chess_services::review_job::{Effort, analyse_game};
use std::path::PathBuf;
use tokio::sync::watch;

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
fn stockfish() -> PathBuf {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../resources/engine/stockfish.exe");
    assert!(path.exists(), "run `node scripts/fetch-assets.mjs` first");
    path
}
fn running() -> watch::Receiver<bool> {
    let (tx, rx) = watch::channel(false);
    std::mem::forget(tx);
    rx
}

#[test]
fn reads_engine_output_from_whites_side() {
    let line = "info depth 20 seldepth 31 multipv 2 score cp 34 nodes 381392 nps 747827 hashfull 122 tbhits 0 time 510 pv e2e4 c7c5";
    let info = parse_info(line, true).unwrap();
    assert_eq!((info.depth, info.multipv, info.score, info.nodes, info.nps), (20, 2, Score::Cp(34), 381392, 747827));
    assert_eq!(info.pv, ["e2e4", "c7c5"]);
    assert_eq!(parse_info(line, false).unwrap().score, Score::Cp(-34));
    assert_eq!(parse_info("info depth 5 score mate -2 nodes 1 nps 1 pv a1a2", false).unwrap().score, Score::Mate(2));
}

#[test]
fn skips_output_that_is_not_a_finished_line() {
    for line in ["info depth 24 multipv 1 score cp 24 upperbound nodes 1 nps 1 pv e2e4", "info string hello", "info depth 3 currmove e2e4 currmovenumber 1", "bestmove e2e4", ""] {
        assert_eq!(parse_info(line, true), None, "{line}");
    }
}

#[tokio::test]
async fn finds_mate_and_reports_several_lines() {
    let mut e = Engine::start(&stockfish(), 1, 16).await.unwrap();
    assert!(e.name().starts_with("Stockfish"));
    let setup = Setup { fen: "6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1".into(), ..Default::default() };
    let mut updates = 0;
    let s = e.analyse(&setup, Limit::Depth(10), 3, running(), |_| updates += 1).await.unwrap();
    assert_eq!((s.lines.len(), s.lines[0].score, s.lines[0].pv[0].as_str()), (3, Score::Mate(1), "a1a8"));
    assert!(updates > 0);
}

#[tokio::test]
async fn endless_analysis_stops_promptly_and_the_engine_stays_usable() {
    let mut e = Engine::start(&stockfish(), 1, 16).await.unwrap();
    let (tx, rx) = watch::channel(false);
    tokio::spawn(async move {
        tokio::time::sleep(std::time::Duration::from_millis(300)).await;
        tx.send(true).unwrap();
        tokio::time::sleep(std::time::Duration::from_secs(5)).await;
    });
    let setup = Setup { fen: START.into(), ..Default::default() };
    let began = std::time::Instant::now();
    let s = e.analyse(&setup, Limit::Infinite, 1, rx, |_| {}).await.unwrap();
    assert!(began.elapsed().as_millis() < 1500 && s.depth > 5, "{:?}", began.elapsed());
    let again = e.analyse(&setup, Limit::Depth(6), 1, running(), |_| {}).await.unwrap();
    assert_eq!(again.depth, 6);
}

#[tokio::test]
async fn a_weakened_engine_still_answers_with_a_legal_move() {
    let mut e = Engine::start(&stockfish(), 1, 16).await.unwrap();
    e.set_option("UCI_LimitStrength", "true").await.unwrap();
    e.set_option("UCI_Elo", "1400").await.unwrap();
    let setup = Setup { fen: START.into(), moves: vec!["e2e4".into()], chess960: false };
    let uci = e.best_move(&setup, Limit::Millis(100), running()).await.unwrap();
    assert!(setup.position().unwrap().legal_moves().iter().any(|m| m.uci == uci), "{uci}");
    let mated = Setup { fen: "R5k1/5ppp/8/8/8/8/8/4K3 b - - 0 1".into(), ..Default::default() };
    assert!(e.best_move(&mated, Limit::Millis(100), running()).await.is_err());
}

#[tokio::test]
async fn a_missing_or_wrong_program_is_a_clear_error() {
    assert!(Engine::start(&PathBuf::from("no-such-engine.exe"), 1, 16).await.is_err());
}

#[tokio::test(flavor = "multi_thread")]
async fn a_real_game_review_agrees_with_lichess() {
    let games: Vec<serde_json::Value> = serde_json::from_str(include_str!("../../core/tests/fixtures/lichess-accuracy.json")).unwrap();
    let game = games.iter().find(|g| g["id"] == "iVshKPMF").unwrap();
    let mut positions = vec![Position::startpos()];
    let mut moves = vec![];
    for san in game["moves"].as_str().unwrap().split(' ') {
        let mut p = positions.last().unwrap().clone();
        moves.push(p.play_san(san).unwrap().uci);
        positions.push(p);
    }
    let setup = Setup { fen: START.into(), moves: moves.clone(), chess960: false };
    let mut seen = vec![];
    let effort = || Effort { nodes: 250_000, multipv: 2, workers: 4 };
    let lines = analyse_game(&stockfish(), &setup, effort(), running(), |done, total| seen.push((done, total))).await.unwrap();
    assert_eq!(seen.last(), Some(&(moves.len() + 1, moves.len() + 1)));
    let input = ReviewInput { start_fen: START.into(), moves, lines: lines.clone(), book_plies: openings::book_plies(&positions), chess960: false };
    let r = review(&input).unwrap();
    for (side, ours) in [("white", r.white.accuracy), ("black", r.black.accuracy)] {
        let theirs = game[side]["accuracy"].as_f64().unwrap();
        assert!((ours.unwrap() - theirs).abs() <= 6.0, "{side}: ours {ours:?}, Lichess {theirs}");
    }
    // The same game must always get the same review.
    let again = analyse_game(&stockfish(), &setup, effort(), running(), |_, _| {}).await.unwrap();
    assert_eq!(lines, again);
}

#[tokio::test(flavor = "multi_thread")]
async fn a_review_can_be_cancelled() {
    let (tx, rx) = watch::channel(false);
    let setup = Setup { fen: START.into(), moves: ["e2e4", "e7e5"].map(String::from).to_vec(), chess960: false };
    let job = tokio::spawn(async move { analyse_game(&stockfish(), &setup, Effort { nodes: 500_000_000, multipv: 1, workers: 2 }, rx, |_, _| {}).await });
    tokio::time::sleep(std::time::Duration::from_millis(400)).await;
    tx.send(true).unwrap();
    assert!(job.await.unwrap().is_err());
}
