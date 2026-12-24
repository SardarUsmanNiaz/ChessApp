use chess_core::openings::{book_plies, find, name_game};
use chess_core::rating::Rating;
use chess_core::schedule::Card;
use chess_core::Position;

fn play(sans: &str) -> Vec<Position> {
    let mut all = vec![Position::startpos()];
    for san in sans.split_whitespace() {
        let mut p = all.last().unwrap().clone();
        p.play_san(san).unwrap();
        all.push(p);
    }
    all
}

#[test]
fn names_openings_by_position_not_move_order() {
    let ruy = play("e4 e5 Nf3 Nc6 Bb5");
    assert_eq!(find(ruy.last().unwrap()).map(|o| (o.eco, o.name)), Some(("C60", "Ruy Lopez")));
    let a = play("d4 Nf6 c4 e6 Nc3 Bb4");
    let b = play("c4 e6 Nc3 Nf6 d4 Bb4");
    assert_eq!(find(a.last().unwrap()).unwrap().name, find(b.last().unwrap()).unwrap().name);
    assert!(find(&Position::startpos()).is_none());
}

#[test]
fn a_game_keeps_the_last_opening_name_it_reached() {
    let g = play("e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 h4 h5 Rh3 Rh6");
    assert!(name_game(&g).unwrap().name.starts_with("Sicilian Defense: Najdorf"));
}

#[test]
fn book_ends_where_known_lines_end() {
    assert_eq!(book_plies(&play("e4 e5 Nf3 Nc6 Bb5 a6")), 6);
    assert_eq!(book_plies(&play("e4 e5 Ke2 Nc6 Ke1 Nb8")), 3); // the Bongcloud has a name
    assert_eq!(book_plies(&play("")), 0);
}

#[test]
fn rating_update_matches_glickmans_worked_example() {
    let r = |rating, deviation| Rating { rating, deviation, volatility: 0.06 };
    let new = r(1500.0, 200.0).update(&[(r(1400.0, 30.0), 1.0), (r(1550.0, 100.0), 0.0), (r(1700.0, 300.0), 0.0)]);
    assert!((new.rating - 1464.06).abs() < 0.1, "{new:?}");
    assert!((new.deviation - 151.52).abs() < 0.1, "{new:?}");
    assert!((new.volatility - 0.05999).abs() < 0.0001, "{new:?}");
}

#[test]
fn expected_score_is_even_between_equals() {
    let r = Rating { rating: 1500.0, deviation: 60.0, volatility: 0.06 };
    assert!((r.expected(r) - 0.5).abs() < 1e-9);
    assert!(Rating { rating: 1900.0, ..r }.expected(r) > 0.85);
}

#[test]
fn correct_answers_space_reviews_out_and_a_miss_brings_them_back() {
    let mut card = Card::new(100);
    assert_eq!(card.due_day, 100);
    let mut gaps = vec![];
    let mut today = 100;
    for _ in 0..6 {
        card = card.answer(true, today);
        gaps.push(card.due_day - today);
        today = card.due_day;
    }
    assert!(gaps.windows(2).all(|w| w[1] > w[0]), "{gaps:?}");
    assert!(card.is_learned());
    let missed = card.answer(false, today);
    assert_eq!((missed.due_day, missed.lapses, missed.is_learned()), (today + 1, 1, false));
}
