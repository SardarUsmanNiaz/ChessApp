//! What the review says about mistakes, on positions from real club games.
use chess_core::Position;
use chess_core::accuracy::Score::Cp;
use chess_core::explain::{About, Explanation};
use chess_core::review::{EngineLine, ReviewInput, review};
use chess_core::tactics::{Motif, motifs};

/// Turns a line of ordinary notation into engine moves.
fn line(from: &Position, sans: &str) -> Vec<String> {
    let mut p = from.clone();
    sans.split_whitespace().map(|s| p.play_san(s).unwrap_or_else(|e| panic!("{s}: {e}")).uci).collect()
}

/// Explains a mistake: the move, how the engine answers it, and what it would have played.
fn mistake(fen: &str, played: &str, reply: &str, best: &str) -> Explanation {
    let before = Position::from_fen(fen, false).unwrap();
    let uci = line(&before, played).remove(0);
    let mut after = before.clone();
    after.play_uci(&uci).unwrap();
    let sign = if fen.contains(" w ") { 1 } else { -1 };
    let score = |cp: i32, pv| vec![EngineLine { score: Cp(sign * cp), pv, depth: 18 }];
    let lines = vec![score(0, line(&before, best)), score(-200, line(&after, reply))];
    let r = review(&ReviewInput { start_fen: fen.into(), moves: vec![uci], lines, ..Default::default() }).unwrap();
    assert!(r.moves[0].class.is_error());
    r.moves[0].explanation.clone()
}

#[test]
fn an_even_trade_is_never_called_a_lost_piece() {
    let rooks = mistake("3r2k1/1p3pp1/p1b1p3/4P2p/5P2/6P1/PP2K2P/3R4 b - - 3 26", "Rxd1", "Kxd1 Kf8 Kc1 Ke7 a3 Kd8", "Bf3+ Kxf3 Rxd1 Ke3 Rb1 b3");
    assert_eq!(rooks.text, "Misses Bf3+, which wins the exchange.");
    assert_eq!(rooks.about, Some(About::MissedWin));
    let queens = mistake(
        "rn2kb1r/pp1qppp1/6bp/1Q1p2P1/4n2P/2N2N2/PPPP1P2/R1B1KB1R w KQkq - 2 11",
        "Qxd7+", "Nxd7 Nxd5 Rc8 gxh6 Nd6 d3 Bh5 hxg7", "Ne5 Nxc3 dxc3 Qxb5 Bxb5+ Kd8 Nxg6 fxg6",
    );
    assert!(!queens.text.contains("to be taken"), "{}", queens.text);
}

#[test]
fn what_a_capture_won_counts_against_what_it_costs() {
    let e = mistake("4k3/pp3ppp/2n5/3p4/8/4P3/PP2BPPP/2R3K1 w - - 0 1", "Rxc6", "bxc6 Bd3 Ke7", "Bb5 Kd7 Bxc6+ bxc6");
    assert_eq!(e.text, "Loses the exchange after bxc6.");
    assert_eq!(e.about, Some(About::Hanging));
}

#[test]
fn a_better_chance_is_named_with_what_it_wins() {
    let e = mistake("rnb2rk1/pp4p1/2p1p2p/8/6n1/BP1P1Nb1/P1P1Q3/R3RK2 b - - 1 22", "Rf7", "Kg1 Bf2+ Kh1 Bxe1 Rxe1 Nd7", "Rxf3+ Kg2 Rf2+ Kxg3 Rxe2 Rxe2 Nf6 Bb2");
    assert_eq!(e.about, Some(About::MissedWin));
    assert_eq!(e.text, "Misses Rxf3+, which wins a queen for a rook.");
}

#[test]
fn a_king_that_can_no_longer_castle_is_mentioned() {
    let e = mistake("r4rk1/p1pnqppp/2p1p3/3p1b2/3P4/P1N4P/1PP1PPP1/R2QKB1R w KQ - 0 11", "f3", "Qh4+ Kd2 e5 e3 Rab8", "e3 c5 Bd3 Bxd3 Qxd3 c4");
    assert_eq!(e.text, "After Qh4+ the king can no longer castle.");
    assert_eq!(e.about, Some(About::KingSafety));
    let own = mistake("r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2N2N2/PPPP1PPP/R1BQK2R w KQkq - 6 5", "Ke2", "O-O d3 d6 h3 h6", "O-O O-O d3 d6 h3 h6");
    assert_eq!(own.text, "Gives up the right to castle.");
}

#[test]
fn a_piece_that_is_driven_off_is_mentioned() {
    let e = mistake("rnb1kb1r/ppppqppp/5n2/4P3/3p4/5N2/PPP2PPP/RNBQKB1R w KQkq - 1 5", "Qxd4", "Nc6 Qf4 d6 Bb5 dxe5 Nxe5 Bd7", "Be2 Ng4 O-O Nxe5 Nxd4 Qd8 Nc3 Bc5");
    assert_eq!(e.text, "Wins a pawn, but there is a price. The queen cannot stay on d4: Nc6 drives it away.");
    assert_eq!(e.about, Some(About::Chased));
}

#[test]
fn a_new_passed_pawn_is_mentioned() {
    let e = mistake("2kr1b2/1pp2n2/4p2p/p3p1p1/3pP2P/N1Pn1P2/PP1B1P2/1K3R1R w - - 0 21", "cxd4", "Bxa3 bxa3 exd4 hxg5 hxg5 Kc2 Nde5 Rh7", "Nc4 gxh4 Rxh4 Be7 Rhh1 a4 Kc2 Nc5");
    assert_eq!(e.text, "Gives Black a passed pawn on d4.");
    assert_eq!(e.about, Some(About::PassedPawn));
}

#[test]
fn a_gap_in_front_of_the_king_is_mentioned() {
    let e = mistake("r1bq1rk1/ppp1nppp/3p1n2/3Np1B1/2B1P3/3P1N2/PPP2PPP/R2QK2R b KQ - 5 8", "h6", "Nxf6+ gxf6 Bh4 Kg7 Nd2 c6", "Nexd5 exd5 h6 Bh4 Bg4 h3 Bxf3");
    assert_eq!(e.text, "After Nxf6+ the king has no pawn left on the g-file.");
    assert_eq!(e.about, Some(About::KingSafety));
}

#[test]
fn nothing_is_said_that_the_better_line_has_as_well() {
    // The knight is driven off in both lines, so that cannot be what is wrong with the move.
    let e = mistake("rnbqkbnr/pppp1ppp/8/4p3/8/2N5/PPPPPPPP/R1BQKBNR w KQkq - 0 2", "a3", "d5 e3 d4 Ne4 f5", "e3 d5 a3 d4 Ne4 f5");
    assert!(e.text.starts_with("Winning chances fall"), "{}", e.text);
    assert_eq!(e.about, None);
}

#[test]
fn a_reason_comes_with_the_moves_that_show_it() {
    let e = mistake("r4rk1/p1pnqppp/2p1p3/3p1b2/3P4/P1N4P/1PP1PPP1/R2QKB1R w KQ - 0 11", "f3", "Qh4+ Kd2 e5 e3 Rab8", "e3 c5 Bd3 Bxd3 Qxd3 c4");
    assert_eq!(e.line, ["e7h4", "e1d2"]);
    assert_eq!(e.marks, ["d2"]);
}

#[test]
fn only_a_move_that_wins_something_is_said_to() {
    // Black wins a rook at the very end of this line, which the quiet move has nothing to do with.
    let e = mistake("5rk1/p1q1pp1p/1p2b1p1/2r5/8/5B1P/PQPR1PP1/3R2K1 b - - 9 24", "f6", "Bg4 f5 Be2 Ra5 Qb4 Rxa2 Rd7 Bxd7", "h5 Be4 Rc8 Bb7 Re8 Ba6 Qe5 Qb4");
    assert!(!e.text.contains("Wins"), "{}", e.text);
    let e = mistake("rn2kb1r/pp1qppp1/6bp/1Q1p2P1/4n2P/2N2N2/PPPP1P2/R1B1KB1R w KQkq - 2 11", "Qxd7+", "Nxd7 Nxd5 Rc8 gxh6 Nd6 d3 Bh5 hxg7", "Ne5 Nxc3 dxc3 Qxb5 Bxb5+ Kd8 Nxg6 fxg6");
    assert_eq!(e.text, "Wins two pawns, but misses Ne5, which attacks the queen.");
}

#[test]
fn an_attack_is_a_reason_only_if_it_has_to_be_answered() {
    // The bishop stays where it is after Nc6.
    let e = mistake("rn3knr/pqp4p/3b1p2/7Q/3B4/8/PPP2PP1/RN2R1K1 b - - 1 17", "Nd7", "Nc3 Qc6 Ne4 h6 Qf3 Rd8 Rad1 h5", "Nc6 Qf3 Nd8 Qh5 Nf7 Nc3 Qc6 Rad1");
    assert!(!e.text.contains("attacks the bishop"), "{}", e.text);
}

#[test]
fn a_practice_hint_does_not_name_the_answer() {
    let missed = mistake("3r2k1/1p3pp1/p1b1p3/4P2p/5P2/6P1/PP2K2P/3R4 b - - 3 26", "Rxd1", "Kxd1 Kf8 Kc1 Ke7 a3 Kd8", "Bf3+ Kxf3 Rxd1 Ke3 Rb1 b3");
    assert_eq!(missed.hint("Bf3+"), "There was a way to win material.");
    let hung = mistake("4k3/pp3ppp/2n5/3p4/8/4P3/PP2BPPP/2R3K1 w - - 0 1", "Rxc6", "bxc6 Bd3 Ke7", "Bb5 Kd7 Bxc6+ bxc6");
    assert_eq!(hung.hint("Bb5"), hung.text);
}

#[test]
fn offering_a_trade_is_not_an_attack() {
    assert!(found("3qk3/8/8/8/8/8/8/3QK3 w - - 0 1", "Qa4+").iter().all(|m| !matches!(m, Motif::Attack { .. })));
    assert_eq!(found("4k3/8/8/7r/8/8/8/R3K3 w - - 0 1", "Ra5"), []);
}

#[test]
fn a_new_queen_is_not_free_if_a_pawn_went_for_it() {
    let e = mistake("8/8/pK2k3/P3p2p/2P1Pp2/8/7n/8 b - - 1 38", "Nf3", "Kxa6 Nd4 Kb6 f3 a6 f2 a7 f1=Q a8=Q Kf7", "f3 Kxa6 f2 Kb6 f1=Q a6 Qf8 a7 Qa8 Kc7 Ng4");
    assert_eq!(e.text, "Misses f3, which wins a new queen for a pawn.");
}

#[test]
fn a_missed_fork_counts_as_a_fork() {
    let e = mistake("r3k3/p6p/8/3N4/8/8/8/4K3 w q - 0 1", "Kd2", "O-O-O Ke3 Rxd5", "Nc7+ Kd7 Nxa8 Kc6");
    assert_eq!((e.text.as_str(), e.about), ("Misses Nc7+, which forks the king and rook and wins a rook.", Some(About::Fork)));
    assert_eq!(e.hint("Nc7+"), "There was a way to win material.");
}

#[test]
fn leaving_or_missing_something_free_is_its_own_habit() {
    let pawn = mistake("rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2", "b4", "Bxb4 c3 Ba5 Nf3", "Nf3 Nc6 Bb5 a6 Ba4");
    assert_eq!((pawn.text.as_str(), pawn.about), ("Allows Bxb4, winning a pawn.", Some(About::Hanging)));
    let free = mistake("4k3/8/8/4n3/3P4/8/5PPP/4K3 w - - 0 1", "g3", "Nc4 Ke2 Kd7", "dxe5 Kd7 Ke2");
    assert_eq!((free.text.as_str(), free.about), ("Misses dxe5, which wins a knight.", Some(About::MissedCapture)));
    // Bf3+ wins the exchange, but only a move later.
    let tactic = mistake("3r2k1/1p3pp1/p1b1p3/4P2p/5P2/6P1/PP2K2P/3R4 b - - 3 26", "Rxd1", "Kxd1 Kf8 Kc1 Ke7 a3 Kd8", "Bf3+ Kxf3 Rxd1 Ke3 Rb1 b3");
    assert_eq!(tactic.about, Some(About::MissedWin));
}

fn found(fen: &str, san: &str) -> Vec<Motif> {
    let p = Position::from_fen(fen, false).unwrap();
    motifs(&p, &line(&p, san)[0])
}

#[test]
fn sees_a_trapped_piece() {
    let trapped = |list: &[Motif]| list.iter().find_map(|m| if let Motif::Trap { target } = m { Some(target.square.clone()) } else { None });
    // The Noah's Ark trap: the bishop on b3 has nowhere to go.
    let ark = "r1bqkbnr/2p2ppp/p2p4/1p6/3QP3/1B6/PPP2PPP/RNB1K2R b KQkq - 0 8";
    assert_eq!(trapped(&found(ark, "c5")), None); // it only attacks the queen; the bishop is trapped a move later
    assert_eq!(trapped(&found("r1bqkbnr/5ppp/p2p4/1pp5/4P3/1B1Q4/PPP2PPP/RNB1K2R b KQkq - 0 9", "c4")).as_deref(), Some("b3"));
    // With a square to go to it is not trapped.
    assert_eq!(trapped(&found("r1bqkbnr/5ppp/p2p4/1pp5/4P3/1BP5/PP3PPP/RNBQK2R b KQkq - 0 9", "c4")), None);
}

#[test]
fn sees_a_threat_of_mate_and_a_single_attack() {
    let scholar = "rnbqkbnr/pppp1ppp/8/4p3/2B1P3/8/PPPP1PPP/RNBQK1NR w KQkq - 0 3";
    assert!(found(scholar, "Qh5").iter().any(|m| matches!(m, Motif::MateThreat { square } if square == "f7")));
    assert!(!found(scholar, "Nf3").iter().any(|m| matches!(m, Motif::MateThreat { .. })));
    let hit = found("rnb1kbnr/ppp1pppp/8/3q4/8/8/PPPP1PPP/RNBQKBNR w KQkq - 0 3", "Nc3");
    assert!(matches!(&hit[..], [Motif::Attack { target }] if target.square == "d5"), "{hit:?}");
}
