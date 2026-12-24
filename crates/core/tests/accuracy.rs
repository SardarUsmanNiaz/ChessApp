use chess_core::Position;
use chess_core::accuracy::{Score, divide, game_accuracy, move_accuracy};
use serde_json::Value;

fn games() -> Vec<Value> { serde_json::from_str(include_str!("fixtures/lichess-accuracy.json")).unwrap() }
fn positions(g: &Value) -> Vec<Position> {
    let mut all = vec![Position::startpos()];
    for san in g["moves"].as_str().unwrap().split(' ') {
        let mut p = all.last().unwrap().clone();
        p.play_san(san).unwrap();
        all.push(p);
    }
    all
}

#[test]
fn win_chance_follows_the_published_curve() {
    assert_eq!(Score::Cp(0).win_chance(), 50.0);
    assert!((Score::Cp(100).win_chance() - 59.1).abs() < 0.1);
    assert!((Score::Cp(100).win_chance() + Score::Cp(-100).win_chance() - 100.0).abs() < 1e-9);
    assert_eq!(Score::Cp(5000).win_chance(), Score::Cp(1000).win_chance());
    assert_eq!(Score::Mate(3).win_chance(), Score::Cp(1000).win_chance());
    assert_eq!(Score::Mate(-3).win_chance(), Score::Cp(-1000).win_chance());
    assert_eq!(Score::Won(1).win_chance(), Score::Cp(1000).win_chance());
    assert_eq!(Score::Won(-1).win_chance(), Score::Cp(-1000).win_chance());
}

#[test]
fn move_accuracy_falls_with_win_chance_lost() {
    assert_eq!(move_accuracy(50.0, 50.0), 100.0);
    assert_eq!(move_accuracy(50.0, 60.0), 100.0);
    assert!((move_accuracy(60.0, 50.0) - 64.6).abs() < 0.1);
    assert_eq!(move_accuracy(100.0, 0.0), 0.0);
}

#[test]
fn game_accuracy_matches_lichess_on_real_games() {
    for g in games() {
        let mut scores = vec![Score::Cp(15)]; // Lichess's fixed value for the start position
        let evals = g["evals"].as_array().unwrap();
        for (i, e) in evals.iter().enumerate() {
            let mover = if i % 2 == 0 { 1 } else { -1 };
            scores.push(match (e["cp"].as_i64(), e["mate"].as_i64()) {
                (Some(cp), _) => Score::Cp(cp as i32),
                (_, Some(0)) => Score::Won(mover),
                (_, mate) => Score::Mate(mate.unwrap() as i32),
            });
        }
        let (white, black) = game_accuracy(&scores, true);
        for (side, ours) in [("white", white), ("black", black)] {
            let theirs = g[side]["accuracy"].as_f64().unwrap();
            assert!((ours.unwrap() - theirs).abs() < 1.0, "{} {side}: ours {ours:?}, Lichess {theirs}", g["id"]);
        }
    }
}

#[test]
fn accuracy_needs_moves_from_that_side() {
    assert_eq!(game_accuracy(&[], true), (None, None));
    assert_eq!(game_accuracy(&[Score::Cp(15)], true), (None, None));
    let (white, black) = game_accuracy(&[Score::Cp(15), Score::Cp(20)], true);
    assert!(white.is_some() && black.is_none());
    let (white, black) = game_accuracy(&[Score::Cp(15), Score::Cp(20)], false);
    assert!(white.is_none() && black.is_some());
}

#[test]
fn phases_match_lichess_on_real_games() {
    for g in games() {
        let d = divide(&positions(&g));
        let end = g["division"]["end"].as_u64().map(|v| v as usize);
        assert_eq!(d.middle, g["division"]["middle"].as_u64().map(|v| v as usize), "{} middle", g["id"]);
        assert_eq!(d.end, end, "{} end", g["id"]);
    }
}
