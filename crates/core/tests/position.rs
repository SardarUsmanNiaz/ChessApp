use chess_core::{Outcome, Position};

fn pos(fen: &str) -> Position { Position::from_fen(fen, false).unwrap() }
fn perft(p: &Position, depth: u32) -> u64 {
    let moves = p.legal_moves();
    if depth == 1 { return moves.len() as u64; }
    moves.iter().map(|m| { let mut n = p.clone(); n.play_uci(&m.uci).unwrap(); perft(&n, depth - 1) }).sum()
}
fn sans(p: &Position) -> Vec<String> { p.legal_moves().into_iter().map(|m| m.san).collect() }

#[test]
fn perft_matches_known_counts() {
    assert_eq!(perft(&Position::startpos(), 3), 8902);
    assert_eq!(perft(&pos("r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1"), 3), 97862);
    assert_eq!(perft(&pos("8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1"), 4), 43238);
    assert_eq!(perft(&pos("r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1"), 3), 9467);
}

#[test]
fn chess960_perft_matches_known_counts() {
    let p = Position::from_fen("bqnb1rkr/pp3ppp/3ppn2/2p5/5P2/P2P4/NPP1P1PP/BQ1BNRKR w HFhf - 2 9", true).unwrap();
    assert_eq!(perft(&p, 3), 12189);
}

#[test]
fn standard_castling_uses_king_destination_squares() {
    let mut p = pos("r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1");
    let castles: Vec<_> = p.legal_moves().into_iter().filter(|m| m.castle).map(|m| (m.uci, m.san, m.to)).collect();
    assert!(castles.contains(&("e1g1".into(), "O-O".into(), "g1".into())));
    assert!(castles.contains(&("e1c1".into(), "O-O-O".into(), "c1".into())));
    p.play_uci("e1g1").unwrap();
    assert_eq!(p.fen(), "r3k2r/8/8/8/8/8/8/R4RK1 b kq - 1 1");
}

#[test]
fn chess960_castling_uses_king_takes_rook() {
    let mut p = Position::from_fen("4k3/8/8/8/8/8/8/1R3KR1 w GB - 0 1", true).unwrap();
    let m = p.play_san("O-O").unwrap();
    assert_eq!(m.uci, "f1g1");
    assert!(p.fen().starts_with("4k3/8/8/8/8/8/8/1R3RK1 b"));
}

#[test]
fn chess960_start_518_is_the_normal_setup() {
    assert!(Position::chess960(518).fen().starts_with("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w"));
}

#[test]
fn san_disambiguates_only_as_much_as_needed() {
    let s = sans(&pos("4k3/8/8/8/8/8/3K4/R6R w - - 0 1"));
    assert!(s.contains(&"Rae1+".to_string()) && s.contains(&"Rhe1+".to_string()));
    assert!(s.contains(&"Ra5".to_string()));
    let s = sans(&pos("4k3/8/8/R7/8/8/3K4/R7 w - - 0 1"));
    assert!(s.contains(&"R1a3".to_string()) && s.contains(&"R5a3".to_string()));
}

#[test]
fn san_ignores_pinned_pieces_when_disambiguating() {
    // The c3 knight is pinned by the b4 bishop, so only the g1 knight can reach e2.
    let s = sans(&pos("4k3/8/8/8/1b6/2N5/8/4K1N1 w - - 0 1"));
    assert!(s.contains(&"Ne2".to_string()));
}

#[test]
fn san_marks_promotion_check_and_mate() {
    let s = sans(&pos("k7/4P3/1K6/8/8/8/8/8 w - - 0 1"));
    assert!(s.contains(&"e8=Q#".to_string()) && s.contains(&"e8=N".to_string()));
}

#[test]
fn san_input_is_forgiving() {
    let fen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    let play = |fen: &str, san: &str| pos(fen).play_san(san).map(|m| m.uci);
    assert_eq!(play(fen, "0-0").unwrap(), "e1g1");
    assert_eq!(play(fen, "O-O-O!?").unwrap(), "e1c1");
    let promo = "4k3/P7/8/8/8/8/8/4K3 w - - 0 1";
    assert_eq!(play(promo, "a8Q+").unwrap(), "a7a8q");
    assert_eq!(play(promo, "a8=Q+!!").unwrap(), "a7a8q");
    assert_eq!(play("4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 1", "exd6 e.p.").unwrap(), "e5d6");
    assert_eq!(play("4k3/8/8/8/8/8/8/4K1N1 w - - 0 1", "Ng1f3").unwrap(), "g1f3");
}

#[test]
fn illegal_moves_are_rejected_and_leave_the_position_alone() {
    let mut p = Position::startpos();
    let before = p.fen();
    for bad in ["e2e5", "e7e5", "zz", "", "e1g1"] { assert!(p.play_uci(bad).is_err(), "{bad}"); }
    for bad in ["Ke2", "O-O", "Nf6", "", "é4"] { assert!(p.play_san(bad).is_err(), "{bad}"); }
    assert_eq!(p.fen(), before);
}

#[test]
fn en_passant_square_is_written_only_when_capturable() {
    let mut p = Position::startpos();
    p.play_uci("e2e4").unwrap();
    assert_eq!(p.fen(), "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");
    let mut p = pos("4k3/8/8/8/3p4/8/4P3/4K3 w - - 0 1");
    p.play_uci("e2e4").unwrap();
    assert!(p.fen().contains(" b - e3 "));
}

#[test]
fn bad_fens_are_errors() {
    for bad in ["", "hello", "8/8/8/8/8/8/8/8 w - - 0 1", "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR x KQkq - 0 1"] {
        assert!(Position::from_fen(bad, false).is_err(), "{bad}");
    }
}

#[test]
fn short_fens_without_counters_are_accepted() {
    assert_eq!(pos("4k3/8/8/8/8/8/8/4K2R w K -").fen(), "4k3/8/8/8/8/8/8/4K2R w K - 0 1");
}

#[test]
fn detects_game_endings() {
    assert_eq!(pos("rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3").outcome(), Some(Outcome::BlackMates));
    assert_eq!(pos("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1").outcome(), Some(Outcome::Stalemate));
    assert_eq!(pos("4k3/8/8/8/8/8/8/4K1N1 w - - 0 1").outcome(), Some(Outcome::InsufficientMaterial));
    assert_eq!(pos("4k1b1/8/8/8/8/8/8/2B1K3 w - - 0 1").outcome(), None); // opposite-coloured bishops can still mate
    assert_eq!(pos("4kb2/8/8/8/8/8/8/2B1K3 w - - 0 1").outcome(), Some(Outcome::InsufficientMaterial));
    assert_eq!(pos("4k3/8/8/8/8/8/8/4K2R w - - 100 80").outcome(), Some(Outcome::FiftyMoves));
    assert_eq!(Position::startpos().outcome(), None);
}

#[test]
fn checkmate_beats_the_fifty_move_rule() {
    assert_eq!(pos("R5k1/5ppp/8/8/8/8/8/4K3 b - - 100 90").outcome(), Some(Outcome::WhiteMates));
}

#[test]
fn third_repetition_is_a_draw() {
    let mut p = Position::startpos();
    let mut seen = vec![];
    for (i, m) in ["g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"].iter().enumerate() {
        assert_eq!(p.outcome_with_history(&seen), None, "ply {i}");
        seen.push(p.clone());
        p.play_uci(m).unwrap();
    }
    assert_eq!(p.outcome_with_history(&seen), Some(Outcome::Repetition));
}
