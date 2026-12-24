//! Talks to the real sites. Run on demand: cargo test -p chess-services --test live_sync -- --ignored
use chess_services::sync::Client;

#[tokio::test]
#[ignore = "needs the network"]
async fn fetches_recent_chesscom_games() {
    let mut games = vec![];
    let n = Client::new().unwrap().chesscom("erik", 0, 5, |g| games.extend(g)).await.unwrap();
    assert_eq!((n, games.len()), (5, 5));
    assert!(games.windows(2).all(|w| w[0].played_at >= w[1].played_at));
}

#[tokio::test]
#[ignore = "needs the network"]
async fn fetches_recent_lichess_games() {
    let mut games = vec![];
    let n = Client::new().unwrap().lichess("DrNykterstein", 0, 5, |g| games.extend(g)).await.unwrap();
    assert_eq!((n, games.len()), (5, 5));
}

#[tokio::test]
#[ignore = "needs the network"]
async fn an_unknown_player_is_a_friendly_error() {
    let e = Client::new().unwrap().chesscom("zz-no-such-player-zz-9", 0, 5, |_| {}).await.unwrap_err();
    assert!(e.contains("no player"), "{e}");
}
