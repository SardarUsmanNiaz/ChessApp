use chess_core::accuracy::Score::{self, Cp, Mate, Won};
use chess_core::Position;
use chess_core::review::{EngineLine, MoveClass, Review, ReviewInput, review};

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

fn l(score: Score, pv: &str) -> EngineLine {
    EngineLine { score, pv: pv.split_whitespace().map(String::from).collect(), depth: 18 }
}
fn run(fen: &str, moves: &str, lines: Vec<Vec<EngineLine>>) -> Review {
    review(&ReviewInput { start_fen: fen.into(), moves: moves.split_whitespace().map(String::from).collect(), lines, ..Default::default() }).unwrap()
}
/// Reviews a single move given the lines before it and the evaluation after it.
fn one(fen: &str, uci: &str, before: Vec<EngineLine>, after: EngineLine) -> chess_core::review::ReviewedMove {
    run(fen, uci, vec![before, vec![after]]).moves[0].clone()
}

#[test]
fn classes_follow_win_chance_lost() {
    let class = |after| one(START, "a2a3", vec![l(Cp(0), "e2e4"), l(Cp(0), "d2d4")], l(Cp(after), "e7e5")).class;
    assert_eq!(class(-10), MoveClass::Excellent); // 0.9 points
    assert_eq!(class(-40), MoveClass::Good); // 3.7
    assert_eq!(class(-80), MoveClass::Inaccuracy); // 7.3
    assert_eq!(class(-150), MoveClass::Mistake); // 13.5
    assert_eq!(class(-400), MoveClass::Blunder); // 31.3
}

#[test]
fn the_engines_first_choice_is_best_even_if_the_next_search_disagrees() {
    let m = one(START, "e2e4", vec![l(Cp(30), "e2e4"), l(Cp(28), "d2d4")], l(Cp(-60), "e7e5"));
    assert_eq!((m.class, m.loss), (MoveClass::Best, 0.0));
}

#[test]
fn black_moves_are_judged_from_blacks_side() {
    let fen = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1";
    let m = one(fen, "f7f6", vec![l(Cp(30), "e7e5"), l(Cp(32), "c7c5")], l(Cp(180), "d2d4"));
    assert_eq!(m.class, MoveClass::Mistake);
    assert!(m.win_before > m.win_after && m.win_before < 50.0);
}

#[test]
fn a_move_without_alternatives_is_forced() {
    let m = one("k7/8/1K6/8/8/8/8/7R b - - 0 1", "a8b8", vec![l(Mate(1), "a8b8 h1h8")], l(Mate(1), "h1h8"));
    assert_eq!(m.class, MoveClass::Forced);
}

#[test]
fn opening_moves_are_book_unless_they_lose_ground() {
    let mut input = ReviewInput {
        start_fen: START.into(), moves: vec!["e2e4".into(), "g7g5".into()], book_plies: 2,
        lines: vec![vec![l(Cp(20), "d2d4"), l(Cp(20), "e2e4")], vec![l(Cp(25), "e7e5"), l(Cp(30), "c7c5")], vec![l(Cp(190), "d2d4")]],
        ..Default::default()
    };
    let r = review(&input).unwrap();
    assert_eq!((r.moves[0].class, r.moves[1].class), (MoveClass::Book, MoveClass::Mistake));
    input.book_plies = 0;
    assert_eq!(review(&input).unwrap().moves[0].class, MoveClass::Excellent);
}

const PHILIDOR: &str = "r6k/6pp/7N/8/8/1Q6/8/6K1 w - - 0 1";

#[test]
fn a_sound_sacrifice_is_brilliant_and_says_why() {
    let m = one(PHILIDOR, "b3g8", vec![l(Mate(2), "b3g8 a8g8 h6f7"), l(Cp(150), "h6f7 h8g8")], l(Mate(1), "a8g8 h6f7"));
    assert_eq!(m.class, MoveClass::Brilliant);
    assert_eq!(m.explanation.text, "Gives up the queen to force mate in 2.");
}

#[test]
fn a_sacrifice_in_a_won_position_is_not_brilliant() {
    let m = one(PHILIDOR, "b3g8", vec![l(Mate(2), "b3g8 a8g8 h6f7"), l(Cp(900), "h6f7 h8g8")], l(Mate(1), "a8g8 h6f7"));
    assert_eq!(m.class, MoveClass::Best);
}

#[test]
fn the_only_good_move_is_great_unless_it_is_an_obvious_capture() {
    let quiet = one(START, "e2e4", vec![l(Cp(20), "e2e4 e7e5"), l(Cp(-250), "d2d4")], l(Cp(20), "e7e5"));
    assert_eq!(quiet.class, MoveClass::Great);
    let fen = "4k3/8/8/4n3/3P4/8/8/4K3 w - - 0 1";
    let capture = one(fen, "d4e5", vec![l(Cp(300), "d4e5 e8e7"), l(Cp(-250), "d4d5")], l(Cp(300), "e8e7"));
    assert_eq!(capture.class, MoveClass::Best);
}

#[test]
fn a_move_is_not_great_when_the_runner_up_also_wins() {
    let m = one(START, "e2e4", vec![l(Cp(900), "e2e4 e7e5"), l(Cp(400), "d2d4")], l(Cp(900), "e7e5"));
    assert_eq!(m.class, MoveClass::Best);
}

#[test]
fn failing_to_punish_a_mistake_is_a_miss() {
    // Black blunders a knight, White does not take it.
    let fen = "4k3/8/8/8/3P2n1/8/5PPP/4K3 b - - 0 1";
    let r = run(fen, "g4e5 g2g3", vec![
        vec![l(Cp(-150), "g4f6"), l(Cp(-140), "g4h6")],
        vec![l(Cp(450), "d4e5 e8e7"), l(Cp(-50), "g2g3")],
        vec![l(Cp(-50), "e5f3"), l(Cp(-40), "e5g4")],
    ]);
    assert_eq!((r.moves[0].class, r.moves[1].class), (MoveClass::Blunder, MoveClass::Miss));
    assert_eq!(r.moves[1].explanation.best_text.as_deref(), Some("dxe5 was best, winning a knight."));
}

#[test]
fn explains_a_blunder_by_its_proven_refutation() {
    let fen = "4k3/8/8/8/3P2n1/8/5PPP/4K3 b - - 0 1";
    let m = one(fen, "g4e5", vec![l(Cp(-150), "g4f6"), l(Cp(-140), "g4h6")], l(Cp(450), "d4e5 e8e7"));
    assert_eq!(m.explanation.text, "Leaves the knight on e5 to be taken by dxe5.");
    let m = one("r3k3/p6p/8/3N4/8/8/8/4K3 b q - 0 1", "h7h6", vec![l(Cp(0), "e8d7"), l(Cp(10), "e8d8")], l(Cp(500), "d5c7 e8d7 c7a8"));
    assert_eq!(m.explanation.text, "Allows Nc7+, which forks the king and rook and wins a rook.");
}

#[test]
fn explains_allowed_and_missed_mates() {
    let fen = "rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w KQkq - 0 2";
    let m = one(fen, "g2g4", vec![l(Cp(-50), "e2e4"), l(Cp(-60), "d2d4")], l(Mate(-1), "d8h4"));
    assert_eq!(m.explanation.text, "Allows mate in 1 with Qh4#.");
    let m = one("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", "a1a7", vec![l(Mate(1), "a1a8"), l(Cp(400), "a1a7")], l(Cp(400), "g7g6"));
    assert_eq!(m.explanation.best_text.as_deref(), Some("Ra8# was checkmate."));
}

#[test]
fn makes_no_claim_it_cannot_prove() {
    let m = one(START, "a2a3", vec![l(Cp(0), "e2e4 e7e5"), l(Cp(0), "d2d4")], l(Cp(-150), "e7e5 d2d3"));
    assert_eq!(m.explanation.text, "Winning chances fall from 50% to 37%.");
    assert_eq!(m.explanation.best_text.as_deref(), Some("e4 was best."));
}

#[test]
fn short_games_get_no_accuracy() {
    let r = run(START, "e2e4 e7e5", vec![vec![l(Cp(20), "e2e4")], vec![l(Cp(20), "e7e5")], vec![l(Cp(20), "g1f3")]]);
    assert_eq!((r.white.accuracy, r.black.accuracy), (None, None));
}

#[test]
fn finds_the_turning_point_and_key_moments() {
    // Level until Black's third move, then White is winning for good.
    let evals = [20, 20, 20, 20, 20, 20, 500, 520, 510, 500, 520, 530, 540];
    let moves = "a2a3 a7a6 b2b3 b7b6 c2c3 c7c6 d2d3 d7d6 e2e3 e7e6 f2f3 f7f6";
    let lines = evals.iter().map(|&e| vec![l(Cp(e), "h2h3")]).collect();
    let r = run(START, moves, lines);
    assert_eq!(r.turning_point, Some(5));
    assert_eq!(r.key_moments, [5]);
    assert_eq!(r.summary, "The game was level until 3... c6. White took over there and never let go.");
    assert_eq!(r.white.counts.iter().map(|(_, n)| n).sum::<u32>(), 6);
}

#[test]
fn a_game_without_a_winner_is_told_as_it_was() {
    let story = |second: i32, third: i32| {
        let scores = [20, 20, second, third, 20];
        run(START, "e2e4 e7e5 g1f3 b8c6", scores.map(|v| vec![l(Cp(v), "")]).to_vec()).summary
    };
    assert_eq!(story(20, 20), "A balanced game from start to finish.");
    // A mistake here, though not one that decides anything.
    assert_eq!(story(155, 20), "Neither side got far ahead, though there were chances.");
    assert_eq!(story(400, 20), "White was ahead for a while, but did not keep it.");
    assert_eq!(story(-400, 20), "Black was ahead for a while, but did not keep it.");
    assert_eq!(story(400, -400), "Both sides had chances, and neither kept a lasting advantage.");
}

#[test]
fn checkmate_is_a_perfect_final_move() {
    let r = run("6k1/5ppp/8/8/8/8/5PPP/R5K1 w - - 0 1", "a1a8", vec![vec![l(Mate(1), "a1a8"), l(Cp(400), "a1a7")], vec![]]);
    assert_eq!(r.scores[1], Won(1));
    assert_eq!((r.moves[0].class, r.moves[0].explanation.text.as_str()), (MoveClass::Best, "Checkmate, on the back rank."));
}

#[test]
fn incomplete_analysis_is_an_error_not_a_guess() {
    let input = ReviewInput { start_fen: START.into(), moves: vec!["e2e4".into()], lines: vec![vec![l(Cp(0), "e2e4")]], ..Default::default() };
    assert!(review(&input).is_err());
    let input = ReviewInput { moves: vec!["e2e5".into()], lines: vec![vec![l(Cp(0), "e2e4")], vec![l(Cp(0), "e7e5")]], ..input };
    assert!(review(&input).is_err());
}

/// Real positions from club games, each with the verdict a strong player would give.
#[test]
fn praise_is_kept_for_moves_that_earn_it() {
    use MoveClass::*;
    for (fen, uci, before, second, after, want, why) in [
        ("2kr3r/pb4pp/1p1bpq2/2np4/3N1B2/2PP1BP1/P6P/R2QR1K1 w - - 4 20", "d4e6", 90, 20, 90, Brilliant, "a knight for a pawn, and Bg4 will pin the queen"),
        ("4r3/pb1B3p/1pk5/3p4/3P2Q1/2q3P1/P6P/R5K1 b - - 1 31", "c6c7", 180, -300, 180, Best, "the rook was already lost to the fork"),
        ("1r6/p5kp/b2p1r2/5n2/2p3R1/2P5/P5BP/3N1RK1 b - - 1 27", "f6g6", 60, -200, 60, Great, "the knight was already attacked, so it is no offer, but nothing else holds"),
        ("4k2b/p2B4/6p1/P1p1n1P1/2P1R2r/2K5/8/8 b - - 3 44", "e8d7", 190, -200, 60, Best, "a king taking back is no offer"),
        ("8/8/2P5/1K6/5b2/5k2/R5p1/8 w - - 0 63", "a2g2", 0, -300, 0, Great, "a swap into a draw is no offer, but nothing else stops the pawn"),
        ("2kq3r/pb4pp/1p1rR3/3p4/6B1/2PP2P1/P3Q2P/R5K1 b - - 3 24", "d6e6", 0, -500, 0, Best, "simply taking a rook"),
        ("r4rk1/ppp3b1/2np1ppP/4p3/6P1/2PP2q1/PP1KB3/R1BQ3R b - - 0 19", "g7h8", -130, -310, -130, Best, "it does not solve anything"),
        ("6k1/3b2p1/1p1p1b1p/p1pP1p1q/P1P2P2/1P3KPP/2B2B2/4Q3 w - - 5 32", "f3g2", 10, -150, -10, Best, "one of three ways out of check"),
        ("8/p4b2/6p1/4k3/2p5/3p4/P4KBP/2N5 w - - 0 43", "f2e3", 270, -230, 270, Great, "the only move that keeps the win"),
    ] {
        let sign = if fen.contains(" w ") { 1 } else { -1 };
        let other = Position::from_fen(fen, false).unwrap().legal_moves().into_iter().find(|m| m.uci != uci).unwrap().uci;
        let m = one(fen, uci, vec![l(Score::Cp(sign * before), uci), l(Score::Cp(sign * second), &other)], l(Score::Cp(sign * after), ""));
        assert_eq!(m.class, want, "{}: {why}. {}", m.san, m.explanation.text);
    }
}

#[test]
fn a_better_move_comes_with_the_line_behind_it() {
    let m = one(START, "f2f3", vec![l(Cp(30), "e2e4 e7e5 g1f3"), l(Cp(25), "d2d4")], l(Cp(-90), "e7e5"));
    assert_eq!((m.best_san.as_deref(), m.best_line.join(" ").as_str()), (Some("e4"), "e2e4 e7e5 g1f3"));
    let best = one(START, "e2e4", vec![l(Cp(30), "e2e4 e7e5 g1f3"), l(Cp(25), "d2d4")], l(Cp(30), "e7e5"));
    assert!(best.best_line.is_empty());
}
