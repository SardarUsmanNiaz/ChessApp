use chess_services::library::{Filter, Library};
use chess_services::sync::{Source, parse_chesscom_month, parse_lichess_line, valid_username};

fn chesscom() -> Vec<chess_services::sync::ImportedGame> { parse_chesscom_month(include_str!("fixtures/chesscom-month.json")).unwrap() }
fn lichess() -> Vec<chess_services::sync::ImportedGame> {
    include_str!("fixtures/lichess-games.ndjson").lines().filter_map(|l| parse_lichess_line(l).unwrap()).collect()
}
fn all() -> Filter { Filter { limit: 50, ..Default::default() } }

#[test]
fn reads_chesscom_games_and_leaves_out_unsupported_variants() {
    let games = chesscom();
    assert_eq!(games.len(), 3);
    let g = &games[0];
    assert_eq!((g.source, g.white.as_str(), g.black.as_str(), g.result.as_str()), (Source::ChessCom, "PlayerA", "PlayerB", "1-0"));
    assert_eq!((g.ending.as_str(), g.speed.as_str(), g.rated), ("timeout", "bullet", true));
    assert!(g.white_rating.is_some() && g.played_at > 1_600_000_000 && g.pgn.contains("1. e4"));
}

#[test]
fn reads_lichess_games_including_computer_opponents() {
    let games = lichess();
    assert_eq!(games.len(), 2);
    let g = &games[0];
    assert_eq!((g.external_id.as_str(), g.result.as_str(), g.ending.as_str(), g.time_control.as_str()), ("abcd1234", "0-1", "resign", "300+3"));
    assert_eq!((g.black_rating, g.played_at), (Some(1520), 1795636441));
    assert_eq!((games[1].black.as_str(), games[1].result.as_str()), ("Stockfish level 3", "1-0"));
}

#[test]
fn a_bad_response_is_an_error_not_an_empty_library() {
    assert!(parse_chesscom_month("<html>busy</html>").is_err());
    assert!(parse_lichess_line("{oops").is_err());
    assert_eq!(parse_lichess_line("  ").unwrap(), None);
}

#[test]
fn usernames_cannot_smuggle_in_other_paths() {
    assert!(valid_username("Some_User-1"));
    for bad in ["", "a/b", "..", "a b", "a?x=1", "é", &"x".repeat(40)] { assert!(!valid_username(bad), "{bad}"); }
}

#[test]
fn syncing_twice_adds_nothing_new() {
    let mut lib = Library::in_memory().unwrap();
    assert_eq!(lib.add(&chesscom(), Some("playera")).unwrap(), 3);
    assert_eq!(lib.add(&chesscom(), Some("playera")).unwrap(), 0);
    assert_eq!(lib.list(&all()).unwrap().1, 3);
}

#[test]
fn games_know_which_side_you_played_and_their_opening() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&lichess()[..1], Some("PLAYERB")).unwrap();
    let (rows, _) = lib.list(&all()).unwrap();
    assert_eq!((rows[0].user_color.as_deref(), rows[0].plies), (Some("black"), 3));
    assert!(rows[0].opening.as_deref().unwrap().contains("Bongcloud"));
}

#[test]
fn filters_and_pages_newest_first() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&chesscom(), Some("PlayerA")).unwrap();
    lib.add(&lichess(), Some("PlayerA")).unwrap();
    let count = |f: Filter| lib.list(&f).unwrap().1;
    assert_eq!(count(Filter { source: Some("lichess".into()), ..all() }), 2);
    assert_eq!(count(Filter { text: "bongcloud".into(), ..all() }), 2);
    assert_eq!(count(Filter { text: "100%_".into(), ..all() }), 0);
    assert_eq!(count(Filter { source: Some("lichess".into()), outcome: Some("loss".into()), ..all() }), 1);
    let (page, total) = lib.list(&Filter { limit: 2, ..all() }).unwrap();
    assert_eq!((page.len(), total), (2, 5));
    assert!(page[0].game.played_at >= page[1].game.played_at);
}

#[test]
fn reviews_and_settings_survive_reopening() {
    let dir = std::env::temp_dir().join(format!("chess-library-test-{}", std::process::id()));
    std::fs::create_dir_all(&dir).unwrap();
    let path = dir.join("library.db");
    {
        let mut lib = Library::open(&path).unwrap();
        lib.add(&lichess(), None).unwrap();
        lib.save_review(1, "{\"x\":1}", Some(91.5), None).unwrap();
        lib.set_setting("theme", "dark").unwrap();
        lib.set_setting("theme", "light").unwrap();
    }
    let lib = Library::open(&path).unwrap();
    assert_eq!(lib.review(1).unwrap().as_deref(), Some("{\"x\":1}"));
    assert_eq!(lib.get(1).unwrap().unwrap().accuracy, Some((Some(91.5), None)));
    assert_eq!(lib.setting("theme").unwrap().as_deref(), Some("light"));
    assert_eq!(lib.list(&Filter { reviewed: Some(true), ..all() }).unwrap().1, 1);
    lib.delete(1).unwrap();
    assert_eq!((lib.get(1).unwrap(), lib.review(1).unwrap()), (None, None));
    drop(lib);
    std::fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn imports_pgn_files_with_whatever_details_they_have() {
    use chess_services::library::games_from_pgn;
    let text = "[Event \"Club\"]\n[Date \"2024.02.29\"]\n[White \"Ann\"]\n[Black \"Bob\"]\n[WhiteElo \"1600\"]\n[Result \"1-0\"]\n\n1. e4 e5 1-0\n\n[White \"?\"]\n[Date \"????.??.??\"]\n\n1. d4 *\n\n[Variant \"Atomic\"]\n\n1. e4 *\n";
    let (games, problems) = games_from_pgn(text);
    assert_eq!((games.len(), problems.len()), (2, 1));
    assert_eq!((games[0].white.as_str(), games[0].white_rating, games[0].black_rating, games[0].played_at), ("Ann", Some(1600), None, 1_709_164_800));
    assert_eq!((games[1].white.as_str(), games[1].played_at, games[1].result.as_str()), ("Unknown", 0, "*"));
    // The same file imported twice is recognised, even with different line endings.
    let mut lib = Library::in_memory().unwrap();
    assert_eq!(lib.add(&games, None).unwrap(), 2);
    assert_eq!(lib.add(&games_from_pgn(&text.replace('\n', "\r\n")).0, None).unwrap(), 0);
}

#[test]
fn a_backup_holds_everything_and_can_replace_a_library() {
    let folder = std::env::temp_dir().join(format!("chess-backup-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let (live, copy) = (folder.join("library.db"), folder.join("copy.db"));
    let mut lib = Library::open(&live).unwrap();
    lib.add(&chesscom(), Some("PlayerA")).unwrap();
    lib.back_up(&copy).unwrap();
    lib.back_up(&copy).unwrap(); // an older backup may be replaced
    lib.delete(lib.list(&all()).unwrap().0[0].id).unwrap();
    assert_eq!(lib.list(&all()).unwrap().1, 2);
    lib.restore(&copy).unwrap();
    assert_eq!(lib.list(&all()).unwrap().1, 3);

    let junk = folder.join("junk.db");
    std::fs::write(&junk, "not a library at all, but long enough to look at").unwrap();
    assert!(lib.restore(&junk).is_err());
    assert_eq!(lib.list(&all()).unwrap().1, 3, "a bad file changes nothing");
    drop(lib);
    std::fs::remove_dir_all(&folder).unwrap();
}
