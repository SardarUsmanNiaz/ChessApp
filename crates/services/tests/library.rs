use chess_services::library::{BotGame, Filter, Library};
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

#[test]
fn a_library_from_the_first_version_is_upgraded_with_everything_kept() {
    let folder = std::env::temp_dir().join(format!("sessa-upgrade-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let path = folder.join("library.db");
    let mut lib = Library::open(&path).unwrap();
    lib.add(&chesscom(), Some("PlayerA")).unwrap();
    drop(lib);
    let old = rusqlite::Connection::open(&path).unwrap();
    old.execute_batch(
        "DROP TABLE runs; DROP TABLE studies; DROP INDEX attempts_by_code; ALTER TABLE attempts DROP COLUMN mode; PRAGMA user_version = 1;
         INSERT INTO attempts (code, rating, themes, solved, rating_after, at) VALUES ('x', 900, 'fork', 0, 880, 86400);",
    )
    .unwrap();
    drop(old);
    let lib = Library::open(&path).unwrap();
    assert_eq!(lib.list(&all()).unwrap().1, 3);
    let progress = lib.progress(1).unwrap();
    assert_eq!((progress.attempted, progress.waiting, progress.streak), (1, 1, 1));
    drop(lib);
    std::fs::remove_dir_all(folder).unwrap();
}

#[test]
fn a_library_moves_in_from_the_folder_of_the_old_name() {
    let folder = std::env::temp_dir().join(format!("sessa-move-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let (old, new) = (folder.join("old.db"), folder.join("new.db"));
    // Nothing to bring along: a fresh library.
    assert_eq!(Library::open_or_move_in(&new, &old).unwrap().list(&all()).unwrap().1, 0);
    std::fs::remove_file(&new).unwrap();

    let mut lib = Library::open(&old).unwrap();
    lib.add(&chesscom(), Some("PlayerA")).unwrap();
    lib.set_setting("theme", "dark").unwrap();
    drop(lib);
    let before = std::fs::read(&old).unwrap();
    let lib = Library::open_or_move_in(&new, &old).unwrap();
    assert_eq!((lib.list(&all()).unwrap().1, lib.setting("theme").unwrap().as_deref()), (3, Some("dark")));
    assert!(std::fs::read(&old).unwrap() == before, "the old library is only read");

    // It moves in once. After that the new library goes its own way.
    let id = lib.list(&all()).unwrap().0[0].id;
    lib.delete(id).unwrap();
    drop(lib);
    assert_eq!(Library::open_or_move_in(&new, &old).unwrap().list(&all()).unwrap().1, 2);
    std::fs::remove_dir_all(folder).unwrap();
}

#[test]
fn an_old_library_that_cannot_be_read_is_not_replaced_by_an_empty_one() {
    let folder = std::env::temp_dir().join(format!("sessa-broken-{}", std::process::id()));
    std::fs::create_dir_all(&folder).unwrap();
    let (old, new) = (folder.join("old.db"), folder.join("new.db"));
    std::fs::write(&old, "not a library at all, but long enough to look like a file with something in it".repeat(40)).unwrap();
    assert!(Library::open_or_move_in(&new, &old).is_err());
    assert!(!new.exists());
    std::fs::remove_dir_all(folder).unwrap();
}

#[test]
fn notes_on_a_game_are_kept_beside_it_and_go_with_it() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&chesscom(), Some("playera")).unwrap();
    let row = lib.list(&all()).unwrap().0.remove(0);
    assert_eq!(lib.study(row.id).unwrap(), None);
    lib.save_study(row.id, "1. e4 {Mine} *").unwrap();
    lib.save_study(row.id, "1. e4 $1 {Mine, again} *").unwrap();
    assert_eq!(lib.study(row.id).unwrap().as_deref(), Some("1. e4 $1 {Mine, again} *"));
    assert_eq!(lib.get(row.id).unwrap().unwrap().game.pgn, row.game.pgn, "the game as it was played stays untouched");
    lib.delete(row.id).unwrap();
    assert_eq!(lib.study(row.id).unwrap(), None);
}

#[test]
fn a_game_is_found_by_its_chesscom_number() {
    let mut lib = Library::in_memory().unwrap();
    let games = chesscom();
    lib.add(&games, None).unwrap();
    let url = games[1].url.clone().unwrap();
    let number = url.rsplit('/').next().unwrap();
    let id = lib.by_number(number).unwrap().unwrap();
    assert_eq!(lib.get(id).unwrap().unwrap().game.url, Some(url));
    assert_eq!(lib.by_number("1").unwrap(), None);
}

#[test]
fn links_to_games_are_recognised() {
    use chess_services::online::{Link, game_link};
    let lichess = |id: &str| Some(Link::Lichess(id.into()));
    let chesscom = |id: &str| Some(Link::ChessCom(id.into()));
    assert_eq!(game_link("https://lichess.org/abcd1234"), lichess("abcd1234"));
    assert_eq!(game_link(" lichess.org/abcd1234/black#23 "), lichess("abcd1234"));
    assert_eq!(game_link("https://lichess.org/abcd1234wxyz"), lichess("abcd1234"), "a player's own link has four more letters");
    assert_eq!(game_link("https://www.chess.com/game/live/123456789?tab=review"), chesscom("123456789"));
    assert_eq!(game_link("https://www.chess.com/analysis/game/live/123456789/analysis"), chesscom("123456789"));
    assert_eq!(game_link("https://www.chess.com/game/123456789"), chesscom("123456789"));
    for other in ["https://lichess.org/training", "https://lichess.org/@/someone", "https://example.com/abcd1234", "1. e4 e5"] {
        assert_eq!(game_link(other), None, "{other}");
    }
}

fn against_bot(id: u32, white: &str, black: &str, result: &str, headers: &str) -> chess_services::sync::ImportedGame {
    chess_services::sync::ImportedGame {
        source: Source::Bot, external_id: id.to_string(), url: None, pgn: format!("{headers}\n1. e4 e5 {result}"), white: white.into(), black: black.into(),
        white_rating: (white != "You").then_some(1300), black_rating: (black != "You").then_some(1300), result: result.into(), ending: String::new(),
        speed: String::new(), time_control: "-".into(), rated: false, played_at: 1_798_000_000 + i64::from(id),
    }
}

#[test]
fn remembers_how_games_against_bots_went() {
    let mut lib = Library::in_memory().unwrap();
    lib.add(&chesscom(), Some("You")).unwrap();
    lib.add(&[
        against_bot(1, "You", "Otto", "1-0", ""),
        against_bot(2, "Otto", "You", "1-0", ""),
        against_bot(3, "Sessa", "You", "1/2-1/2", ""),
        against_bot(4, "You", "Pip", "1-0", "[Help \"Hints\"]\n"),
        against_bot(8, "You", "Pip", "0-1", "[Event \"Opening practice\"]\n"),
    ], Some("You")).unwrap();
    let games = lib.bot_games().unwrap();
    let seen: Vec<_> = games.iter().map(|BotGame { bot, level, score, helped, .. }| (bot.as_str(), *level, *score, *helped)).collect();
    assert_eq!(seen, [("Otto", Some(1300), 1.0, false), ("Otto", Some(1300), 0.0, false), ("Sessa", Some(1300), 0.5, false), ("Pip", Some(1300), 1.0, true)]);
    assert!(games.windows(2).all(|w| w[0].played_at < w[1].played_at));
}

#[test]
fn games_from_a_position_of_your_own_do_not_count_against_a_bot() {
    let mut lib = Library::in_memory().unwrap();
    let fen = "[SetUp \"1\"]\n[FEN \"4k3/8/8/8/8/8/4P3/4K3 w - - 0 1\"]\n";
    lib.add(&[
        against_bot(1, "You", "Stockfish", "1-0", fen),
        against_bot(2, "You", "Pip", "1-0", &format!("[Variant \"Chess960\"]\n{fen}")),
    ], Some("You")).unwrap();
    assert_eq!(lib.bot_games().unwrap().iter().map(|g| g.bot.as_str()).collect::<Vec<_>>(), ["Pip"]);
}
