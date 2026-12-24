//! Measures bots against Stockfish held to a known rating, with the same code the app plays with.
//! Usage: cargo run --release --example calibrate -- <games> <bot@elo> ...
//! where a bot is rating:temperature[:care:checks:captures:opening:endgame].
use chess_core::Position;
use chess_services::bots::{Human, LOOK, LOOK_LINES, Maia, Style};
use chess_services::engine::{Engine, Limit, Setup};
use std::path::PathBuf;
use tokio::sync::watch;

/// Games of one pairing played side by side.
const TABLES: u32 = 3;

fn parse(text: &str) -> (Human, u32) {
    let (bot, elo) = text.split_once('@').expect("bot@elo");
    let mut parts = bot.split(':').map(|v| v.parse::<f32>().expect("numbers separated by colons"));
    let mut next = |usual| parts.next().unwrap_or(usual);
    let (rating, temperature, care) = (next(1500.0) as u32, next(1.0), next(0.0));
    let style = Style { checks: next(1.0), captures: next(1.0), opening: next(1.0), endgame: next(1.0) };
    (Human { rating, temperature, style, care }, elo.parse().expect("a rating"))
}

/// A small, seeded generator, so a run can be repeated.
fn roll(state: &mut u64) -> f32 {
    *state ^= *state << 13;
    *state ^= *state >> 7;
    *state ^= *state << 17;
    (*state >> 40) as f32 / (1u64 << 24) as f32
}

/// The bot's score: 1, 0.5 or 0.
async fn play(maia: &mut Maia, bot: Human, elo: u32, engine: &mut Engine, bot_is_white: bool, seed: &mut u64) -> f32 {
    let never = || watch::channel(false).1;
    let mut history = vec![Position::startpos()];
    let mut setup = Setup { fen: history[0].fen(), moves: vec![], chess960: false };
    for ply in 0..240 {
        let p = history[history.len() - 1].clone();
        if let Some(end) = p.outcome_with_history(&history[..history.len() - 1]) {
            let white = match format!("{end:?}").as_str() {
                "WhiteMates" => 1.0,
                "BlackMates" => 0.0,
                _ => 0.5,
            };
            return if bot_is_white { white } else { 1.0 - white };
        }
        let bots_turn = (ply % 2 == 0) == bot_is_white;
        let uci = if bots_turn {
            engine.set_option("UCI_LimitStrength", "false").await.unwrap();
            let lines = if bot.care > 0.0 { engine.analyse(&setup, LOOK, LOOK_LINES, never(), |_| {}).await.unwrap().lines } else { vec![] };
            bot.pick(&p, &maia.predict(&p, bot.rating, elo).unwrap().moves, &lines, roll(seed)).expect("a move")
        } else {
            engine.set_option("UCI_LimitStrength", "true").await.unwrap();
            engine.set_option("UCI_Elo", &elo.to_string()).await.unwrap();
            engine.best_move(&setup, Limit::Millis(25), never()).await.unwrap()
        };
        let mut next = p;
        next.play_uci(&uci).expect("a legal move");
        setup.moves.push(uci);
        history.push(next);
    }
    0.5
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let games: u32 = args[0].parse().expect("the number of games");
    let resources = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../resources");
    std::thread::scope(|s| {
        for (i, text) in args[1..].iter().enumerate() {
            let resources = &resources;
            s.spawn(move || {
                let (bot, elo) = parse(text);
                let table = |t: u32| {
                    let runtime = tokio::runtime::Builder::new_current_thread().enable_all().build().unwrap();
                    runtime.block_on(async {
                        let mut maia = Maia::load(&resources.join("models/maia2-rapid.onnx")).expect("the model");
                        let mut engine = Engine::start(&resources.join("engine/stockfish.exe"), 1, 16).await.expect("the engine");
                        let mut seed = 0x9e37_79b9_7f4a_7c15 ^ (i as u64 * 97 + u64::from(t) + 1) << 32;
                        let mut score = 0.0;
                        for g in 0..games / TABLES {
                            score += play(&mut maia, bot, elo, &mut engine, g % 2 == 0, &mut seed).await;
                        }
                        score
                    })
                };
                let table = &table;
                let score: f32 = std::thread::scope(|s| {
                    let tables: Vec<_> = (0..TABLES).map(|t| s.spawn(move || table(t))).collect();
                    tables.into_iter().map(|t| t.join().expect("finished games")).sum()
                });
                let played = (games / TABLES * TABLES) as f32;
                let share = (score / played).clamp(0.02, 0.98);
                let error = 1.96 * 400.0 / 10f32.ln() / (played * share * (1.0 - share)).sqrt();
                println!("{text}: {:.0}%, so about {:.0}, give or take {error:.0}", share * 100.0, elo as f32 + 400.0 * (share / (1.0 - share)).log10());
            });
        }
    });
}
