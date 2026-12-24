use chess_core::Position;
use chess_services::bots::{Maia, choose};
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
