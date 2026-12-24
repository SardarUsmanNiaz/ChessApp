use chess_core::accuracy::Score;
use chess_core::review::{EngineLine, Review, ReviewInput, review};
use chess_services::library::{Filter, Library};
use chess_services::sync::{ImportedGame, Source};
use chess_services::training::{CardKind, Puzzles};
use rusqlite::Connection;

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

fn puzzles() -> Puzzles {
    let db = Connection::open_in_memory().unwrap();
    db.execute_batch(include_str!("../../../scripts/puzzles.sql")).unwrap();
    for rating in (600..2400).step_by(10) {
        let theme = if rating % 20 == 0 { "fork" } else { "pin" };
        db.execute(
            "INSERT INTO puzzles (code, fen, moves, rating, themes) VALUES (?1, ?2, 'e2e4 e7e5', ?3, ?4)",
            (format!("p{rating}"), START, rating, format!("{theme} short")),
        )
        .unwrap();
        db.execute("INSERT INTO tags (theme, rating, puzzle) VALUES (?1, ?2, last_insert_rowid())", (theme, rating)).unwrap();
    }
    Puzzles::from(db)
}

#[test]
fn puzzles_match_the_players_level_and_theme_and_do_not_repeat() {
    let source = puzzles();
    let mut seen = vec![];
    for _ in 0..12 {
        let p = source.next(1500, None, &seen).unwrap().unwrap();
        assert!((1380..=1620).contains(&p.rating), "{}", p.rating);
        assert!(!seen.contains(&p.code));
        seen.push(p.code);
    }
    let fork = source.next(1500, Some("fork"), &[]).unwrap().unwrap();
    assert!(fork.themes.contains(&"fork".to_string()) && fork.moves == ["e2e4", "e7e5"]);
    assert_eq!(source.next(1500, Some("no-such-theme"), &[]).unwrap(), None);
    // Nobody is out of range: the nearest puzzles are used instead.
    assert!(source.next(3000, None, &[]).unwrap().unwrap().rating > 2200);
    assert!(source.themes().unwrap().contains(&("fork".to_string(), 90)));
}

#[test]
fn solving_puzzles_moves_the_rating_and_builds_a_record() {
    let mut lib = Library::in_memory().unwrap();
    let p = puzzles().next(1500, Some("fork"), &[]).unwrap().unwrap();
    let start = lib.puzzle_rating().unwrap();
    let up = lib.record_puzzle(&p, true, 1_000_000).unwrap();
    let down = lib.record_puzzle(&p, false, 1_000_100).unwrap();
    assert!(up.rating > start.rating && down.rating < up.rating && down.deviation < start.deviation);
    assert_eq!(lib.puzzle_rating().unwrap(), down);
    assert_eq!(lib.recent_puzzles(10).unwrap(), vec![p.code.clone(), p.code.clone()]);
    let progress = lib.progress(1_000_200 / 86_400).unwrap();
    assert_eq!((progress.solved, progress.attempted, progress.streak), (1, 2, 1));
    assert_eq!(progress.themes, vec![("fork".to_string(), 1, 2)], "length tags such as 'short' are not skills");
    assert_eq!(progress.themes_today, vec![("fork".to_string(), 2)]);
    assert!(lib.progress(12).unwrap().themes_today.is_empty());
}

#[test]
fn a_streak_counts_days_in_a_row_and_survives_until_the_day_is_over() {
    let mut lib = Library::in_memory().unwrap();
    let p = puzzles().next(1500, None, &[]).unwrap().unwrap();
    for day in [10, 12, 13, 14] {
        lib.record_puzzle(&p, true, day * 86_400 + 5).unwrap();
    }
    assert_eq!([14, 15, 16].map(|today| lib.progress(today).unwrap().streak), [3, 3, 0]);
}

fn game(id: &str, white: &str, black: &str, result: &str, moves: &str) -> ImportedGame {
    ImportedGame {
        source: Source::Lichess, external_id: id.into(), url: None, pgn: format!("[White \"{white}\"]\n[Black \"{black}\"]\n[Result \"{result}\"]\n\n{moves} {result}"),
        white: white.into(), black: black.into(), white_rating: None, black_rating: None, result: result.into(),
        ending: String::new(), speed: "blitz".into(), time_control: "300".into(), rated: true, played_at: 86_400,
    }
}

/// 1. f3 e5 2. g4 Qh4#, where White's second move throws the game away.
fn fools_mate() -> Review {
    let line = |score, uci: &str| vec![EngineLine { score, pv: vec![uci.into()], depth: 20 }];
    review(&ReviewInput {
        start_fen: START.into(),
        moves: ["f2f3", "e7e5", "g2g4", "d8h4"].map(String::from).to_vec(),
        lines: vec![line(Score::Cp(30), "e2e4"), line(Score::Cp(-60), "e7e5"), line(Score::Cp(-70), "e2e4"), line(Score::Mate(-1), "d8h4"), vec![]],
        ..Default::default()
    })
    .unwrap()
}

#[test]
fn your_own_mistakes_become_cards_that_come_back_until_learned() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&[game("a", "Me", "Rival", "0-1", "1. f3 e5 2. g4 Qh4#")], Some("me")).unwrap();
    let id = lib.list(&Filter { limit: 1, ..Default::default() }).unwrap().0[0].id;
    let result = fools_mate();
    assert_eq!(lib.learn_from(id, &result, 100).unwrap(), 1, "only the player's own errors count");
    assert_eq!(lib.learn_from(id, &result, 100).unwrap(), 0, "reviewing again adds nothing");

    let card = &lib.due_cards(CardKind::Mistake, 100, 10).unwrap()[0];
    assert_eq!((card.answer_uci.as_str(), card.played_san.as_deref(), card.side.as_str()), ("e2e4", Some("g4"), "white"));
    assert!(card.fen.starts_with("rnbqkbnr/pppp1ppp/8/4p3/8/5P2/PPPPP1PP/RNBQKBNR w"));
    lib.answer_card(card.id, true, 100, 0).unwrap();
    assert!(lib.due_cards(CardKind::Mistake, 100, 10).unwrap().is_empty());
    assert_eq!(lib.due_cards(CardKind::Mistake, 101, 10).unwrap().len(), 1);
    let counts = lib.card_counts(CardKind::Mistake, 101).unwrap();
    assert_eq!((counts.due, counts.total, counts.learned), (1, 1, 0));
    lib.delete(id).unwrap();
    assert_eq!(lib.card_counts(CardKind::Mistake, 101).unwrap().total, 0, "cards go with their game");
}

#[test]
fn a_repertoire_line_becomes_one_card_for_each_of_your_moves() {
    let mut lib = Library::in_memory().unwrap();
    let moves: Vec<String> = ["e2e4", "c7c5", "g1f3", "d7d6", "d2d4"].map(String::from).to_vec();
    assert_eq!(lib.add_line("white", &moves, "Sicilian Defense", 5).unwrap(), 3);
    assert_eq!(lib.add_line("white", &moves, "Sicilian Defense", 5).unwrap(), 0);
    // A different choice in a known position replaces the old one: a repertoire has one answer.
    let other: Vec<String> = ["e2e4", "c7c5", "c2c3"].map(String::from).to_vec();
    assert_eq!(lib.add_line("white", &other, "Alapin", 5).unwrap(), 1);
    // What followed the old choice goes with it: those positions can no longer come up.
    let cards = lib.cards(CardKind::Opening).unwrap();
    let mut answers: Vec<&str> = cards.iter().map(|c| c.answer_san.as_str()).collect();
    answers.sort();
    assert_eq!(answers, ["c3", "e4"]);
    assert!(cards.iter().any(|c| c.answer_san == "c3" && c.line == ["e2e4", "c7c5"]));
    lib.delete_card(cards[0].id).unwrap();
    assert_eq!(lib.cards(CardKind::Opening).unwrap().len(), 1);
}

#[test]
fn your_opening_tree_shows_how_each_move_has_scored() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(
        &[
            game("a", "Me", "X", "1-0", "1. e4 e5 2. Nf3"),
            game("b", "Me", "Y", "0-1", "1. e4 c5"),
            game("c", "Me", "Z", "1/2-1/2", "1. d4 d5"),
            game("d", "W", "Me", "1-0", "1. e4 e5"),
        ],
        Some("Me"),
    )
    .unwrap();
    let tree = lib.explore(START, Some("white")).unwrap();
    let e4 = &tree[0];
    assert_eq!((e4.san.as_str(), e4.white, e4.draws, e4.black), ("e4", 1, 0, 1));
    assert_eq!((tree[1].san.as_str(), tree[1].draws), ("d4", 1));
    assert_eq!(lib.explore(START, None).unwrap()[0].white, 2);
    // The same position is found whatever the move counters say.
    let after_e4 = "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 7 9";
    assert_eq!(lib.explore(after_e4, Some("black")).unwrap()[0].san, "e5");
}

#[test]
fn insights_add_up_what_reviews_found() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&[game("a", "Me", "Rival", "0-1", "1. f3 e5 2. g4 Qh4#"), game("b", "Other", "Me", "0-1", "1. f3 e5 2. g4 Qh4#")], Some("me")).unwrap();
    let ids: Vec<i64> = lib.list(&Filter { limit: 9, ..Default::default() }).unwrap().0.iter().map(|g| g.id).collect();
    let result = fools_mate();
    for id in ids {
        lib.save_review(id, &serde_json::to_string(&result).unwrap(), Some(40.0), Some(95.0)).unwrap();
    }
    let all = lib.insights().unwrap();
    assert_eq!((all.games, all.reviewed), (2, 2));
    assert_eq!((all.white.wins, all.white.losses, all.black.wins), (0, 1, 1));
    let blunders: u32 = all.classes.iter().filter(|(c, _)| c == "blunder").map(|(_, n)| n).sum();
    assert_eq!(blunders, 1, "the opponent's blunder in the other game is not yours");
    assert!(all.accuracy.is_empty(), "two moves are too few to measure");
    assert!(all.openings.iter().all(|o| o.games >= 1));
}

#[test]
fn bundled_puzzles_are_legal_and_their_mates_are_mates() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../resources/data/puzzles.db");
    assert!(path.exists(), "run scripts/build-puzzles.mjs first");
    let source = Puzzles::open(&path).unwrap();
    let themes = source.themes().unwrap();
    let skills = chess_services::training::SKILLS;
    assert!(skills.iter().all(|s| themes.iter().any(|(t, n)| t == s && *n >= 50)), "every skill has puzzles");
    for rating in (500..2700).step_by(5) {
        for theme in [None, Some("mateIn2")] {
            let p = source.next(rating, theme, &[]).unwrap().unwrap();
            let mut position = chess_core::Position::from_fen(&p.fen, false).unwrap();
            for uci in &p.moves {
                position.play_uci(uci).unwrap_or_else(|e| panic!("{}: {e}", p.code));
            }
            assert_eq!(p.moves.len() % 2, 0, "{} ends with the player's move", p.code);
            if p.themes.iter().any(|t| t.starts_with("mateIn")) {
                assert!(position.outcome().is_some() && position.in_check(), "{} is mate", p.code);
            }
        }
    }
}

#[test]
fn a_new_player_starts_near_their_real_strength() {
    let mut lib = Library::in_memory().unwrap();
    assert_eq!((lib.player_rating().unwrap(), lib.puzzle_rating().unwrap().rating), (None, 1200.0));
    let rated = |id: &str, mine, at| ImportedGame { white_rating: Some(mine), played_at: at, ..game(id, "Me", "X", "1-0", "1. e4 e5") };
    lib.add(&[rated("a", 1700, 10), rated("b", 1850, 20)], Some("me")).unwrap();
    assert_eq!((lib.player_rating().unwrap(), lib.puzzle_rating().unwrap().rating), (Some(1850), 1850.0), "the latest game counts");
}

#[test]
fn a_rush_climbs_in_difficulty_without_repeats() {
    let run = puzzles().run(700, 40, 30, &["p700".into()]).unwrap();
    assert_eq!(run.len(), 30);
    let ratings: Vec<u32> = run.iter().map(|p| p.rating).collect();
    assert!(ratings[0] < 800 && ratings[29] > 1700, "{ratings:?}");
    let mut codes: Vec<&str> = run.iter().map(|p| p.code.as_str()).collect();
    codes.sort_unstable();
    codes.dedup();
    assert!(codes.len() == 30 && !codes.contains(&"p700"));
}

#[test]
fn missed_puzzles_wait_until_they_are_solved_and_do_not_touch_the_rating() {
    let mut lib = Library::in_memory().unwrap();
    let source = puzzles();
    let [a, b] = ["p1500", "p1510"].map(|c| source.by_code(&[c.into()]).unwrap().remove(0));
    lib.record_puzzle(&a, false, 100).unwrap();
    lib.record_puzzle(&b, false, 200).unwrap();
    assert_eq!(lib.missed_puzzles(10).unwrap(), ["p1500", "p1510"], "the longest wait comes first");
    let before = lib.puzzle_rating().unwrap();
    lib.log_puzzle(&a, true, "missed", 300).unwrap();
    assert_eq!(lib.missed_puzzles(10).unwrap(), ["p1510"]);
    assert_eq!(lib.puzzle_rating().unwrap(), before);
    assert_eq!(lib.progress(0).unwrap().waiting, 1);
}

#[test]
fn every_kind_of_practice_counts_towards_the_day() {
    let mut lib = Library::in_memory().unwrap();
    let day = |d: i64| d * 86_400 + 60;
    lib.record_run("rush3", 12, day(10)).unwrap();
    lib.record_run("rush3", 9, day(11)).unwrap();
    lib.add_line("white", &["e2e4".into()], "King's Pawn", 0).unwrap();
    let card = lib.cards(CardKind::Opening).unwrap()[0].id;
    lib.answer_card(card, true, 12, day(12)).unwrap();
    let p = lib.progress(12).unwrap();
    assert_eq!((p.streak, p.activity), (3, vec![(10, 1), (11, 1), (12, 1)]));
    let bests = lib.bests(12).unwrap();
    let rush = bests.iter().find(|b| b.mode == "rush3").unwrap();
    assert_eq!((rush.best, rush.times, rush.today), (12, 2, 0));
    assert_eq!(bests.iter().find(|b| b.mode == "opening").unwrap().today, 1);
}

#[test]
fn gaps_are_replies_you_have_met_but_not_prepared_for() {
    let mut lib = Library::in_memory().unwrap();
    let games: Vec<_> = [("a", "1. e4 c5 2. Nf3"), ("b", "1. e4 c5 2. Nc3"), ("c", "1. e4 e5 2. Nf3"), ("d", "1. e4 e5 2. Nf3"), ("e", "1. d4 d5")]
        .map(|(id, moves)| game(id, "Me", "Rival", "1-0", moves))
        .into();
    lib.add(&games, Some("me")).unwrap();
    assert!(lib.gaps("white", 2).unwrap().is_empty(), "nothing prepared means nothing to fill");
    lib.add_line("white", &["e2e4", "e7e5", "g1f3"].map(String::from), "Open Game", 0).unwrap();
    let gaps = lib.gaps("white", 2).unwrap();
    assert_eq!(gaps.len(), 1);
    assert_eq!((gaps[0].san.as_str(), gaps[0].games, gaps[0].line.join(" ")), ("c5", 2, "e2e4 c7c5".into()));
    // As Black, the first question is what White opens with.
    lib.add(&[game("f", "Rival", "Me", "0-1", "1. d4 d5"), game("g", "Rival", "Me", "0-1", "1. e4 e5")], Some("me")).unwrap();
    lib.add_line("black", &["e2e4", "e7e5"].map(String::from), "Open Game", 0).unwrap();
    assert_eq!(lib.gaps("black", 1).unwrap().iter().map(|g| g.san.as_str()).collect::<Vec<_>>(), ["d4"]);
}
