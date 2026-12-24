use chess_core::Position;
use chess_core::accuracy::Score;
use chess_core::review::EngineLine;
use chess_services::bots::{Maia, Style, careful, choose};
use cozy_chess::Color;
use std::path::PathBuf;

fn maia() -> Maia {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../resources/models/maia2-rapid.onnx");
    assert!(path.exists(), "run scripts/export-maia.py first");
    Maia::load(&path).unwrap()
}

#[test]
fn predictions_match_the_original_network() {
    let fixture: serde_json::Value = serde_json::from_str(include_str!("fixtures/maia2.json")).unwrap();
    let mut maia = maia();
    for case in fixture["cases"].as_array().unwrap() {
        let p = Position::from_fen(case["fen"].as_str().unwrap(), false).unwrap();
        let got = maia.predict(&p, case["rating"].as_u64().unwrap() as u32, case["opponent"].as_u64().unwrap() as u32).unwrap();
        for (uci, want) in case["top"].as_object().unwrap() {
            let ours = got.moves.iter().find(|(m, _)| m == uci).unwrap_or_else(|| panic!("{uci} missing")).1;
            assert!((f64::from(ours) - want.as_f64().unwrap()).abs() < 0.002, "{} {uci}: ours {ours}, want {want}", case["fen"]);
        }
        let white = if case["fen"].as_str().unwrap().contains(" w ") { got.win_chance } else { 1.0 - got.win_chance };
        assert!((f64::from(white) - case["whiteScore"].as_f64().unwrap()).abs() < 0.002);
        assert!((got.moves.iter().map(|(_, p)| p).sum::<f32>() - 1.0).abs() < 1e-3);
    }
}

#[test]
fn castling_works_in_chess960() {
    let p = Position::from_fen("4k3/8/8/8/8/8/8/1R3KR1 w GB - 0 1", true).unwrap();
    let got = maia().predict(&p, 1500, 1500).unwrap();
    assert!(got.moves.iter().any(|(m, _)| m == "f1g1"));
}

#[test]
fn temperature_controls_how_adventurous_a_bot_is() {
    let moves: Vec<(String, f32)> = [("a", 0.7), ("b", 0.2), ("c", 0.1)].map(|(m, p)| (m.to_string(), p)).to_vec();
    assert_eq!(choose(&moves, 1.0, 0.5).as_deref(), Some("a"));
    assert_eq!(choose(&moves, 1.0, 0.75).as_deref(), Some("b"));
    assert_eq!(choose(&moves, 1.0, 0.999).as_deref(), Some("c"));
    assert_eq!(choose(&moves, 0.0, 0.999).as_deref(), Some("a"));
    assert_eq!(choose(&moves, 0.3, 0.95).as_deref(), Some("a"));
    assert_eq!(choose(&moves, 2.0, 0.55).as_deref(), Some("b"));
    assert_eq!(choose(&[], 1.0, 0.5), None);
}

#[test]
fn character_bends_a_bot_towards_the_moves_it_likes() {
    // White can check on e8, take on d5 or push a pawn.
    let p = Position::from_fen("7k/8/8/3p4/8/8/P7/3QR1K1 w - - 0 1", false).unwrap();
    let moves: Vec<(String, f32)> = [("e1e8", 0.2), ("d1d5", 0.3), ("a2a3", 0.5)].map(|(m, p)| (m.to_string(), p)).to_vec();
    let top = |style: Style| {
        let bent = style.apply(&p, &moves);
        assert!((bent.iter().map(|(_, p)| p).sum::<f32>() - 1.0).abs() < 1e-4);
        bent.into_iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap().0
    };
    assert_eq!(top(Style::default()), "a2a3");
    assert_eq!(top(Style { checks: 4.0, ..Style::default() }), "e1e8");
    assert_eq!(top(Style { captures: 3.0, ..Style::default() }), "d1d5");
}

#[test]
fn character_changes_care_by_phase() {
    let style = Style { opening: 0.5, endgame: 2.0, ..Style::default() };
    let start = Position::startpos();
    let middle = Position::from_fen("r2q1rk1/pp2bppp/2n1bn2/3p4/3N4/2N1B3/PPP1BPPP/R2Q1RK1 w - - 0 12", false).unwrap();
    let end = Position::from_fen("8/5pk1/6p1/8/3R4/6P1/r4PK1/8 w - - 0 40", false).unwrap();
    assert_eq!([&start, &middle, &end].map(|p| style.temperature(p, 1.0)), [0.5, 1.0, 2.0]);
}

#[test]
fn a_careful_bot_sees_what_a_move_gives_away() {
    let line = |uci: &str, cp| EngineLine { score: Score::Cp(cp), pv: vec![uci.into()], depth: 10 };
    let moves: Vec<(String, f32)> = [("d1d7", 0.6), ("a2a3", 0.3), ("h2h4", 0.1)].map(|(m, p)| (m.to_string(), p)).to_vec();
    // The likeliest human move loses the queen; the other two are fine.
    let lines = [line("a2a3", 40), line("h2h4", 30), line("d1d7", -700)];
    let top = |care| careful(&moves, &lines, Color::White, care).into_iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap().0;
    assert_eq!(top(0.0), "d1d7");
    assert_eq!(top(0.1), "a2a3");
    // From Black's side the same scores mean the opposite.
    let black = careful(&moves, &lines, Color::Black, 0.1);
    assert!(black[0].1 > 0.9);
    // A move the engine did not list is taken to be worse than all it did.
    let unlisted = careful(&moves, &lines[..1], Color::White, 0.1);
    assert!(unlisted[1].1 > unlisted[0].1);
}
