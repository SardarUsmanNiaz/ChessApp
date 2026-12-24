use chess_core::accuracy::Score::{self, Cp, Mate, Won};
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
