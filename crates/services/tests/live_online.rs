//! Talks to Lichess. Run on demand: cargo test -p chess-services --test live_online -- --ignored
use chess_core::Position;
use chess_core::pgn::parse_game;
use chess_services::online::Online;

#[tokio::test]
#[ignore = "needs the network"]
async fn finds_master_games_and_opens_one() {
    let online = Online::new().unwrap();
    let found = online.masters(&Position::startpos()).await.unwrap();
    assert_eq!(found.moves[0].san, "e4");
    let game = online.master_game(&found.top_games[0].id).await.unwrap();
    assert!(parse_game(&game).unwrap().nodes.len() > 10);
    assert!(online.master_game("../x").await.is_err());
}

#[tokio::test]
#[ignore = "needs the network"]
async fn solves_small_endgames_only() {
    let online = Online::new().unwrap();
    let won = Position::from_fen("8/8/8/4k3/8/8/8/K6Q w - - 0 1", false).unwrap();
    assert_eq!(online.endgame(&won).await.unwrap().unwrap().category, "win");
    assert_eq!(online.endgame(&Position::startpos()).await.unwrap(), None);
}
