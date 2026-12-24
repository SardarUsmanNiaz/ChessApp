use chess_core::pgn::{parse_game, split_games};
use chess_core::GameTree;

fn main_sans(g: &GameTree) -> Vec<&str> { g.mainline().iter().skip(1).map(|&i| g.nodes[i].san.as_str()).collect() }

#[test]
fn reads_headers_moves_and_result() {
    let g = parse_game("[Event \"Casual \\\"fun\\\" game\"]\n[White \"Ann\"]\n[Black \"Bob\"]\n[Result \"1-0\"]\n\n1.e4 e5 2. Nf3 Nc6 3.Bb5 a6 1-0\n").unwrap();
    assert_eq!(g.header("Event"), Some("Casual \"fun\" game"));
    assert_eq!(g.header("white"), Some("Ann"));
    assert_eq!(main_sans(&g), ["e4", "e5", "Nf3", "Nc6", "Bb5", "a6"]);
    assert_eq!(g.result, "1-0");
    assert_eq!(g.nodes[1].uci, "e2e4");
    assert_eq!(g.nodes[1].ply, 1);
}

#[test]
fn reads_nested_variations() {
    let g = parse_game("1. e4 e5 (1... c5 2. Nf3 (2. c3 d5) 2... d6) 2. Nf3 *").unwrap();
    assert_eq!(main_sans(&g), ["e4", "e5", "Nf3"]);
    let e4 = &g.nodes[1];
    assert_eq!(e4.children.len(), 2);
    let c5 = &g.nodes[e4.children[1]];
    assert_eq!(c5.san, "c5");
    assert_eq!(c5.children.iter().map(|&i| g.nodes[i].san.as_str()).collect::<Vec<_>>(), ["Nf3", "c3"]);
}

#[test]
fn reads_comments_glyphs_clocks_evals_and_shapes() {
    let g = parse_game("{Intro} 1. e4! {[%eval 0.33] [%clk 0:02:59.5] Best by test [%cal Ge2e4,Rd1h5][%csl Yd5]} e5 $6 {[%eval #-3]} 2. Nf3?? ; a line comment\n Nc6 *").unwrap();
    assert_eq!(g.nodes[0].comment, "Intro");
    let e4 = &g.nodes[1];
    assert_eq!((e4.comment.as_str(), e4.eval_cp, e4.clock), ("Best by test", Some(33), Some(179.5)));
    assert_eq!(e4.nags, [1]);
    assert_eq!(e4.shapes.len(), 3);
    assert_eq!((e4.shapes[1].color, e4.shapes[1].from.as_str(), e4.shapes[1].to.as_deref()), ('R', "d1", Some("h5")));
    assert_eq!(e4.shapes[2].to, None);
    assert_eq!((g.nodes[2].eval_mate, g.nodes[2].nags.clone()), (Some(-3), vec![6]));
    assert_eq!((g.nodes[3].nags.clone(), g.nodes[3].comment.as_str()), (vec![4], "a line comment"));
    assert_eq!(main_sans(&g), ["e4", "e5", "Nf3", "Nc6"]);
}

#[test]
fn starts_from_a_custom_position() {
    let g = parse_game("[SetUp \"1\"]\n[FEN \"4k3/8/8/8/8/8/4P3/4K3 b - - 0 7\"]\n\n7... Kd7 8. e4 *").unwrap();
    assert_eq!(main_sans(&g), ["Kd7", "e4"]);
    assert_eq!(g.nodes[1].ply, 14);
}

#[test]
fn reads_chess960_games() {
    let g = parse_game("[Variant \"Chess960\"]\n[SetUp \"1\"]\n[FEN \"4k3/8/8/8/8/8/8/1R3KR1 w GB - 0 1\"]\n\n1. O-O *").unwrap();
    assert!(g.chess960);
    assert_eq!(g.nodes[1].uci, "f1g1");
}

#[test]
fn an_illegal_move_keeps_everything_before_it() {
    let g = parse_game("1. e4 e5 2. Ke5 Nc6 3. Nf3 1-0").unwrap();
    assert_eq!(main_sans(&g), ["e4", "e5"]);
    assert_eq!(g.warnings.len(), 1);
    assert!(g.warnings[0].contains("Ke5"), "{}", g.warnings[0]);
    assert_eq!(g.result, "1-0");
}

#[test]
fn a_broken_variation_does_not_harm_the_main_line() {
    let g = parse_game("1. e4 (1. Qh5 e5) 1... e5 2. Nf3 *").unwrap();
    assert_eq!(main_sans(&g), ["e4", "e5", "Nf3"]);
    assert_eq!(g.warnings.len(), 1);
}

#[test]
fn malformed_input_never_panics() {
    for t in ["", "(", ")", "1. e4 (", "{", "[", "[Event", "$", "$999", "1. e4 )))", "\u{feff}1. e4 *", "1. é4", "[%clk", "{[%clk 99:99:99:99]}", "{[%cal G]}", "{[%cal Gé2e4]}", "%", ";", "1... e5"] {
        let _ = parse_game(t);
        let _ = split_games(t);
    }
}

#[test]
fn splits_files_even_when_wrapped_comments_look_like_headers() {
    let text = "[Event \"A\"]\n[White \"x\"]\n\n1. e4 {[%clk 0:03:00]\n[%eval 0.1] hi} e5 1-0\n\n\n[Event \"B\"]\r\n\r\n1. d4 d5 0-1\r\n";
    let games = split_games(text);
    assert_eq!(games.len(), 2);
    assert_eq!(main_sans(&parse_game(games[0]).unwrap()), ["e4", "e5"]);
    assert_eq!(parse_game(games[1]).unwrap().header("Event"), Some("B"));
}

#[test]
fn splits_games_that_have_no_headers_in_between_moves() {
    assert_eq!(split_games("[Event \"A\"]\n\n*\n\n[Event \"B\"]\n\n*\n").len(), 2);
}

#[test]
fn writing_then_reading_returns_the_same_tree() {
    let src = "[Event \"T \\\"q\\\"\"]\n[Result \"1/2-1/2\"]\n\n{Start} 1. e4! {[%clk 0:03:00] [%eval 0.33] good [%cal Ge2e4]} e5 (1... c5 2. Nf3 (2. c3) 2... d6 {ok}) (1... e6) 2. Nf3 $14 Nc6 1/2-1/2";
    let a = parse_game(src).unwrap();
    let b = parse_game(&a.to_pgn()).unwrap();
    // Node order may differ, so compare the canonical text and the content that matters.
    assert_eq!(a.to_pgn(), b.to_pgn());
    assert_eq!((a.nodes.len(), &a.headers, &a.result), (b.nodes.len(), &b.headers, &b.result));
    assert_eq!(b.nodes[1].clock, Some(180.0));
    assert_eq!(b.nodes[1].comment, "good");
}

#[test]
fn written_pgn_numbers_moves_like_the_standard_and_wraps_lines() {
    let g = parse_game("1. e4 e5 (1... c5) 2. Nf3 {x} Nc6 *").unwrap();
    let text = g.to_pgn();
    assert!(text.contains("1. e4 e5 (1... c5) 2. Nf3 {x} 2... Nc6 *"), "{text}");
    let long = (0..40).fold(String::new(), |s, i| s + ["Nf3 ", "Nf6 ", "Ng1 ", "Ng8 "][i % 4]);
    assert!(parse_game(&long).unwrap().to_pgn().lines().all(|l| l.len() <= 80));
}
