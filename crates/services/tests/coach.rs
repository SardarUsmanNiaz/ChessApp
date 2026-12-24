//! What the coach concludes from a player's reviewed games.
use chess_core::accuracy::Score::Cp;
use chess_core::explain::About;
use chess_core::review::{EngineLine, MoveClass, Review, ReviewInput, review};
use chess_services::library::{Filter, Library};
use chess_services::sync::{ImportedGame, Source};

const START: &str = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const MOVES: &str = "e4 e5, Nf3 Nc6, Bb5 a6, Ba4 Nf6, O-O Be7, Re1 b5";
const DAY: i64 = 86_400;

/// Adds a game by "Me" as White on this day, with White's clock after each move, and returns its number.
fn add(lib: &mut Library, name: &str, result: &str, day: i64, clocks: &[u32]) -> i64 {
    let mut text = String::new();
    for (i, pair) in MOVES.split(", ").enumerate() {
        let (white, black) = pair.split_once(' ').unwrap();
        let time = clocks.get(i).map_or(String::new(), |s| format!(" {{ [%clk 0:{:02}:{:02}] }}", s / 60, s % 60));
        text += &format!("{}. {white}{time} {}{black} ", i + 1, if time.is_empty() { String::new() } else { format!("{}... ", i + 1) });
    }
    let game = ImportedGame {
        source: Source::Lichess, external_id: name.into(), url: None,
        pgn: format!("[White \"Me\"]\n[Black \"Rival\"]\n[Result \"{result}\"]\n\n{text}{result}"),
        white: "Me".into(), black: "Rival".into(), white_rating: None, black_rating: None, result: result.into(),
        ending: String::new(), speed: "blitz".into(), time_control: "300".into(), rated: true, played_at: day * DAY + 60,
    };
    lib.add(&[game], Some("me")).unwrap();
    lib.list(&Filter { limit: 500, ..Default::default() }).unwrap().0.iter().find(|g| g.game.external_id == name).unwrap().id
}

/// A review of that game in which White's moves with these numbers are blunders about something.
fn reviewed(mistakes: &[(usize, About, f64)]) -> Review {
    let moves = ["e2e4", "e7e5", "g1f3", "b8c6", "f1b5", "a7a6", "b5a4", "g8f6", "e1g1", "f8e7", "f1e1", "b7b5"].map(String::from).to_vec();
    let lines = (0..=moves.len()).map(|_| vec![EngineLine { score: Cp(20), pv: vec![], depth: 12 }]).collect();
    let mut r = review(&ReviewInput { start_fen: START.into(), moves, lines, ..Default::default() }).unwrap();
    for (number, about, loss) in mistakes {
        let m = &mut r.moves[(number - 1) * 2];
        (m.class, m.loss, m.explanation.about) = (MoveClass::Blunder, *loss, Some(*about));
    }
    r
}

fn save(lib: &mut Library, id: i64, r: &Review, accuracy: f64) {
    lib.save_review(id, &serde_json::to_string(r).unwrap(), Some(accuracy), Some(90.0)).unwrap();
}

#[test]
fn a_new_library_has_nothing_to_say() {
    let coach = Library::in_memory().unwrap().coach(100).unwrap();
    assert_eq!((coach.games, coach.habits.len(), coach.clock.games, coach.week.games), (0, 0, 0, 0));
}

#[test]
fn habits_are_ranked_by_what_they_cost_and_compared_with_earlier_games() {
    let mut lib = Library::in_memory().unwrap();
    for i in 0..35 {
        let id = add(&mut lib, &format!("g{i}"), "1-0", 100 + i, &[]);
        // Forks used to cost 30 a game. In the latest twenty games they cost 10, and loose pieces 20.
        let r = if i < 15 { reviewed(&[(3, About::Fork, 30.0)]) } else { reviewed(&[(3, About::Fork, 10.0), (4, About::Hanging, 20.0)]) };
        save(&mut lib, id, &r, 80.0);
    }
    let coach = lib.coach(200).unwrap();
    assert_eq!(coach.games, 20);
    let seen: Vec<_> = coach.habits.iter().map(|h| (h.about, h.count, h.count_before, h.cost.round(), h.before.map(f64::round))).collect();
    assert_eq!(seen, [(About::Hanging, 20, 0, 20.0, Some(0.0)), (About::Fork, 20, 15, 10.0, Some(30.0))]);
}

#[test]
fn a_few_games_are_not_compared_with_nothing() {
    let mut lib = Library::in_memory().unwrap();
    let id = add(&mut lib, "a", "0-1", 100, &[]);
    save(&mut lib, id, &reviewed(&[(3, About::Pin, 25.0)]), 70.0);
    let coach = lib.coach(100).unwrap();
    assert_eq!((coach.habits[0].about, coach.habits[0].before), (About::Pin, None));
}

#[test]
fn the_clock_tells_rushed_mistakes_from_time_trouble() {
    let mut lib = Library::in_memory().unwrap();
    // Seconds used: 20, 20, 1, 219, 30, 5. The third is a rushed mistake with 4:20 left; the sixth a mistake with 10 seconds left.
    let id = add(&mut lib, "a", "0-1", 100, &[280, 260, 259, 40, 10, 5]);
    save(&mut lib, id, &reviewed(&[(3, About::Fork, 20.0), (6, About::Hanging, 40.0)]), 60.0);
    // Without clock times a game says nothing about time.
    let other = add(&mut lib, "b", "0-1", 101, &[]);
    save(&mut lib, other, &reviewed(&[(3, About::Fork, 20.0)]), 60.0);
    let clock = lib.coach(101).unwrap().clock;
    assert_eq!((clock.games, clock.moves, clock.mistakes), (1, 6, 2));
    assert_eq!((clock.low_moves, clock.low_mistakes, clock.rushed), (1, 1, 1));
    assert_eq!(clock.left_in_losses.map(f64::round), Some(2.0), "percent of the starting time");
}

#[test]
fn the_week_is_the_last_seven_days_against_the_four_weeks_before() {
    let mut lib = Library::in_memory().unwrap();
    for (name, result, day, accuracy) in [("old", "0-1", 180, 70.0), ("older", "0-1", 175, 74.0), ("far", "1-0", 100, 99.0), ("new", "1-0", 199, 80.0), ("newer", "1/2-1/2", 200, 84.0)] {
        let id = add(&mut lib, name, result, day, &[]);
        save(&mut lib, id, &reviewed(&[]), accuracy);
    }
    add(&mut lib, "unseen", "0-1", 194, &[]);
    lib.record_run("lesson:safe", 1, 198 * DAY).unwrap();
    let week = lib.coach(200).unwrap().week;
    assert_eq!((week.games, week.reviewed, week.record.wins, week.record.draws, week.record.losses), (3, 2, 1, 1, 1));
    assert_eq!((week.accuracy, week.accuracy_before), (Some(82.0), Some(72.0)));
    assert_eq!(week.practised, 1);
}

#[test]
fn a_practice_card_never_names_its_answer() {
    let mut lib = Library::in_memory().unwrap();
    let id = add(&mut lib, "a", "0-1", 100, &[]);
    let mut r = reviewed(&[(3, About::MissedWin, 20.0)]);
    let m = &mut r.moves[4];
    (m.best_uci, m.best_san, m.explanation.text) = (Some("f3e5".into()), Some("Nxe5".into()), "Misses Nxe5, which wins a pawn.".into());
    lib.learn_from(id, &r, 100).unwrap();
    let card = &lib.due_cards(chess_services::training::CardKind::Mistake, 100, 1).unwrap()[0];
    assert_eq!(card.note, "There was a way to win material.");
}
