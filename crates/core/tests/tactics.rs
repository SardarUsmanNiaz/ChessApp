use chess_core::Position;
use chess_core::tactics::{Motif, exchange, hanging, line_result, motifs, sacrifice};
use cozy_chess::{Color, Piece};

fn pos(fen: &str) -> Position { Position::from_fen(fen, false).unwrap() }
fn line(fen: &str, moves: &str) -> chess_core::tactics::LineResult {
    line_result(&pos(fen), &moves.split(' ').map(String::from).collect::<Vec<_>>()).unwrap()
}

#[test]
fn exchange_counts_the_whole_capture_sequence() {
    assert_eq!(exchange(&pos("4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1"), "d4e5"), 3);
    assert_eq!(exchange(&pos("4k3/8/3p4/4p3/3P4/8/8/4K3 w - - 0 1"), "d4e5"), 0);
    assert_eq!(exchange(&pos("4k3/8/3p4/4p3/8/8/4Q3/4K3 w - - 0 1"), "e2e5"), -8);
    // Doubled rooks: the second rook joins in through the first.
    assert_eq!(exchange(&pos("3rk3/8/8/3p4/8/8/3R4/3RK3 w - - 0 1"), "d2d5"), 1);
}

#[test]
fn exchange_knows_a_pinned_defender_cannot_recapture() {
    // The e7 knight guards d5 but is pinned to its king by the e1 rook.
    assert_eq!(exchange(&pos("4k3/4n3/8/3p4/8/8/3R4/4RK2 w - - 0 1"), "d2d5"), 1);
}

#[test]
fn finds_pieces_that_can_be_won() {
    let p = pos("4k3/8/8/3n4/8/2N5/8/3RK3 w - - 0 1");
    let names = |side| hanging(&p, side).iter().map(|(s, p)| (s.to_string(), *p)).collect::<Vec<_>>();
    assert_eq!(names(Color::Black), [("d5".to_string(), Piece::Knight)]);
    assert_eq!(names(Color::White), [("c3".to_string(), Piece::Knight)]);
}

#[test]
fn detects_forks() {
    let m = motifs(&pos("r3k3/8/8/3N4/8/8/8/4K3 w q - 0 1"), "d5c7");
    let Some(Motif::Fork { targets }) = m.iter().find(|m| matches!(m, Motif::Fork { .. })) else { panic!("{m:?}") };
    assert_eq!(targets.iter().map(|t| t.piece).collect::<String>(), "kr");
}

#[test]
fn a_piece_that_can_simply_be_taken_is_not_forking() {
    let m = motifs(&pos("r3k3/3q4/8/3N4/8/8/8/4K3 w q - 0 1"), "d5c7");
    assert!(!m.iter().any(|m| matches!(m, Motif::Fork { .. })), "{m:?}");
}

#[test]
fn detects_pins_and_skewers() {
    let m = motifs(&pos("4k3/8/2n5/8/8/8/4B3/4K3 w - - 0 1"), "e2b5");
    assert!(matches!(&m[..], [Motif::Pin { pinned, behind }] if pinned.square == "c6" && behind.piece == 'k'), "{m:?}");
    let m = motifs(&pos("4q3/8/8/4k3/8/8/6K1/R7 w - - 0 1"), "a1e1");
    assert!(m.iter().any(|m| matches!(m, Motif::Skewer { front, behind } if front.piece == 'k' && behind.piece == 'q')), "{m:?}");
}

#[test]
fn detects_discovered_attacks_and_double_check() {
    let m = motifs(&pos("3qk3/8/8/3N4/8/8/8/3RK3 w - - 0 1"), "d5f4");
    assert!(m.iter().any(|m| matches!(m, Motif::DiscoveredAttack { target } if target.piece == 'q')), "{m:?}");
    let m = motifs(&pos("4k3/8/8/8/4N3/8/8/4RK2 w - - 0 1"), "e4f6");
    assert!(m.contains(&Motif::DoubleCheck), "{m:?}");
}

#[test]
fn names_mating_patterns() {
    assert!(motifs(&pos("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1"), "a1a8").contains(&Motif::BackRankMate));
    assert!(motifs(&pos("6rk/6pp/8/6N1/8/8/8/6K1 w - - 0 1"), "g5f7").contains(&Motif::SmotheredMate));
    let m = motifs(&pos("7k/8/5KQ1/8/8/8/8/8 w - - 0 1"), "g6g7");
    assert_eq!(m, [Motif::Checkmate]);
}

#[test]
fn a_quiet_move_has_no_motif() {
    assert_eq!(motifs(&Position::startpos(), "e2e4"), []);
    assert_eq!(motifs(&Position::startpos(), "g1f3"), []);
}

#[test]
fn describes_what_a_line_wins() {
    let r = line("r3k3/8/8/3N4/8/8/8/4K3 w q - 0 1", "d5c7 e8d7 c7a8");
    assert_eq!((r.gain, r.phrase.as_deref()), (5, Some("a rook")));
    let r = line("4k3/8/3p4/4r3/8/6B1/8/4K3 w - - 0 1", "g3e5 d6e5");
    assert_eq!((r.gain, r.phrase.as_deref()), (2, Some("the exchange")));
    let r = line("3qk3/4p3/8/8/8/8/3R4/3RK3 w - - 0 1", "d2d8");
    assert_eq!((r.gain, r.phrase.as_deref()), (9, Some("a queen")));
}

#[test]
fn an_even_trade_wins_nothing() {
    let r = line("4k3/8/3p4/4b3/8/6B1/8/4K3 w - - 0 1", "g3e5 d6e5");
    assert_eq!((r.gain, r.phrase), (0, None));
}

#[test]
fn a_line_cut_off_mid_trade_is_not_counted_as_a_win() {
    // The recapture is missing from the line, so the queen "win" must not be claimed.
    let r = line("3qk3/8/8/8/8/8/8/3QK3 w - - 0 1", "d1d8");
    assert_eq!((r.gain, r.phrase), (0, None));
}

#[test]
fn reports_mate_and_promotion_gains() {
    assert!(line("6k1/5ppp/8/8/8/8/8/R3K3 w - - 0 1", "a1a8").mate);
    assert_eq!(line("8/P5k1/8/8/8/8/8/4K3 w - - 0 1", "a7a8q").gain, 8);
}

#[test]
fn recognises_real_sacrifices() {
    // Philidor's mate: the queen is given up on g8.
    assert_eq!(sacrifice(&pos("r6k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1"), "b3g8"), Some(Piece::Queen));
    // Moving a knight to a defended square with nothing in return is also an offer.
    assert_eq!(sacrifice(&pos("4k3/3p4/8/8/5N2/8/8/4K3 w - - 0 1"), "f4e6"), Some(Piece::Knight));
    assert_eq!(sacrifice(&Position::startpos(), "e2e4"), None);
    // An equal trade is not a sacrifice.
    assert_eq!(sacrifice(&pos("3qk3/8/8/8/8/8/8/3QK3 w - - 0 1"), "d1d8"), None);
}
