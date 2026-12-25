use chess_services::library::{Library, games_from_pgn};
use chess_services::scout::Rivals;
use chess_services::sync::{ImportedGame, Source};

/// A game of Rival's: the side they had, the moves, the result, both ratings, and how it ended.
fn game(n: i64, white: bool, moves: &str, result: &str, ratings: (u32, u32), speed: &str, ending: &str) -> ImportedGame {
    let (w, b) = if white { ("Rival", "Someone") } else { ("Someone", "Rival") };
    let (own, other) = ratings;
    let (we, be) = if white { (own, other) } else { (other, own) };
    let pgn = format!("[White \"{w}\"]\n[Black \"{b}\"]\n[WhiteElo \"{we}\"]\n[BlackElo \"{be}\"]\n[Result \"{result}\"]\n\n{moves} {result}\n");
    let mut game = games_from_pgn(&pgn).0.remove(0);
    game.source = Source::Lichess;
    game.external_id = format!("g{n}");
    game.played_at = 1_700_000_000 + n * 1000;
    game.speed = speed.into();
    game.ending = ending.into();
    game
}

const SPANISH: &str = "1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6";
const CARO: &str = "1. e4 c6 2. d4 d5 3. e5 Bf5 4. Nf3 e6";
const SICILIAN: &str = "1. e4 c5 2. Nf3 d6 3. d4 cxd4";

fn library(games: &[ImportedGame]) -> Library {
    let mut library = Library::in_memory().unwrap();
    library.add(games, Some("rival")).unwrap();
    library
}

/// Wins most Spanish games as White, and loses against the Caro-Kann.
fn mixed() -> Vec<ImportedGame> {
    let even = (1500, 1500);
    let mut games = Vec::new();
    for n in 0..14 {
        games.push(game(n, true, SPANISH, if n % 7 == 0 { "0-1" } else { "1-0" }, even, "blitz", "resign"));
    }
    for n in 20..29 {
        games.push(game(n, true, CARO, if n == 20 { "1/2-1/2" } else { "0-1" }, even, "blitz", if n % 2 == 0 { "timeout" } else { "resign" }));
    }
    for n in 40..46 {
        games.push(game(n, false, SICILIAN, if n % 2 == 0 { "1-0" } else { "0-1" }, (1500, 1500), "rapid", "checkmate"));
    }
    games
}

#[test]
fn says_who_they_are_and_how_they_score() {
    let about = library(&mixed()).dossier(None).unwrap();
    assert_eq!((about.name.as_str(), about.games), ("Rival", 29));
    assert_eq!((about.white.wins, about.white.draws, about.white.losses), (12, 1, 10));
    assert_eq!((about.black.wins, about.black.losses), (3, 3));
    let speeds: Vec<_> = about.speeds.iter().map(|s| (s.speed.as_str(), s.games, s.rating)).collect();
    assert_eq!(speeds, [("blitz", 23, Some(1500)), ("rapid", 6, Some(1500))]);
    assert_eq!((about.since, about.until), (1_700_000_000, 1_700_045_000));
}

#[test]
fn finds_the_line_where_they_struggle_and_the_one_to_avoid() {
    let about = library(&mixed()).dossier(None).unwrap();
    let weak = &about.weak[0];
    assert_eq!((weak.side.as_str(), weak.games, weak.points), ("white", 9, 0.5));
    assert!(weak.line.starts_with(&["e2e4".to_string(), "c7c6".into()]), "{:?}", weak.line);
    assert!(weak.name.as_deref().unwrap().contains("Caro-Kann"), "{:?}", weak.name);
    // Every other weak line would be the same games again.
    assert_eq!(about.weak.len(), 1);
    assert_eq!((about.strong[0].games, about.strong[0].points), (14, 12.0));
    assert!(about.strong[0].name.as_deref().unwrap().contains("Ruy Lopez"), "{:?}", about.strong[0].name);
}

#[test]
fn losing_to_much_stronger_players_is_no_weakness() {
    let games: Vec<_> = (0..12).map(|n| game(n, true, CARO, "0-1", (1500, 2300), "blitz", "resign")).collect();
    assert!(library(&games).dossier(None).unwrap().weak.is_empty());
}

#[test]
fn a_handful_of_games_proves_nothing() {
    let games: Vec<_> = (0..4).map(|n| game(n, true, CARO, "0-1", (1500, 1500), "blitz", "resign")).collect();
    assert!(library(&games).dossier(None).unwrap().weak.is_empty());
}

#[test]
fn one_speed_can_be_looked_at_alone() {
    let library = library(&mixed());
    let rapid = library.dossier(Some("rapid")).unwrap();
    assert_eq!((rapid.games, rapid.white.wins, rapid.black.wins, rapid.speeds.len()), (6, 0, 3, 2));
    let start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
    assert_eq!(library.explore_at(start, Some("black"), Some("rapid")).unwrap()[0].white, 3);
    assert!(library.explore_at(start, Some("white"), Some("rapid")).unwrap().is_empty());
}

#[test]
fn says_how_their_lost_games_ended() {
    let losses = library(&mixed()).dossier(None).unwrap().losses;
    // Two Spanish games, eight against the Caro-Kann (four of them on time) and three Sicilians.
    assert_eq!((losses.games, losses.on_time, losses.resigned, losses.mated), (13, 4, 6, 3));
    assert_eq!(losses.short, 13);
}

#[test]
fn rivals_have_files_of_their_own() {
    let folder = std::env::temp_dir().join(format!("sessa-rivals-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&folder);
    let rivals = Rivals::new(folder.clone());
    assert!(rivals.list().unwrap().is_empty());
    assert!(rivals.find(Source::Lichess, "rival").unwrap().is_none());
    assert_eq!(rivals.keep(Source::Lichess, "rival", &mixed(), 1_800_000_000).unwrap(), 29);
    assert_eq!(rivals.keep(Source::Lichess, "RIVAL", &mixed(), 1_800_000_500).unwrap(), 0);
    let list = rivals.list().unwrap();
    assert_eq!(list.len(), 1);
    let r = &list[0];
    assert_eq!((r.site, r.name.as_str(), r.games, r.rating, r.seen), (Source::Lichess, "Rival", 29, Some(1500), 1_800_000_500));
    assert_eq!(rivals.newest(Source::Lichess, "rival").unwrap(), Some(1_700_045_000));
    assert!(rivals.keep(Source::Lichess, "../elsewhere", &mixed(), 0).is_err());
    rivals.forget(Source::Lichess, "Rival").unwrap();
    assert!(rivals.list().unwrap().is_empty());
    std::fs::remove_dir_all(&folder).unwrap();
}

#[test]
fn games_worth_studying_are_the_latest_that_were_not_looked_at() {
    let library = library(&mixed());
    let first = library.unstudied(None, 3, 4).unwrap();
    assert_eq!(first.len(), 3);
    assert!(library.get(first[0]).unwrap().unwrap().game.external_id == "g45");
    library.save_review(first[0], "{}", None, None).unwrap();
    assert_eq!(library.get(library.unstudied(None, 3, 4).unwrap()[0]).unwrap().unwrap().game.external_id, "g44");
    assert!(library.unstudied(None, 3, 40).unwrap().is_empty());
    assert!(library.get(library.unstudied(Some("blitz"), 3, 4).unwrap()[0]).unwrap().unwrap().game.speed == "blitz");
}

#[test]
fn knows_the_people_you_have_met() {
    let mut own = Library::in_memory().unwrap();
    own.add(&mixed()[..5], Some("someone")).unwrap();
    let mut other = game(90, true, SPANISH, "1-0", (1500, 1700), "blitz", "resign");
    other.white = "Anonymous".into();
    own.add(&[other], Some("someone")).unwrap();
    let met = own.people_met(8).unwrap();
    assert_eq!(met.len(), 1);
    // The points are the player's own: Rival won four of the five.
    assert_eq!((met[0].name.as_str(), met[0].site, met[0].games, met[0].points, met[0].rating), ("Rival", Source::Lichess, 5, 1.0, Some(1500)));
}
