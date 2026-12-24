//! Analyses every position of a game across several engine processes.
use crate::engine::{Engine, Limit, Setup};
use chess_core::review::EngineLine;
use std::path::Path;
use std::sync::Arc;
use std::sync::atomic::{AtomicUsize, Ordering};
use tokio::sync::{mpsc, watch};

const HASH_MB: u32 = 32;

pub struct Effort {
    /// Positions searched per move. A fixed count, rather than a time, makes reviews repeatable.
    pub nodes: u64,
    pub multipv: u32,
    pub workers: usize,
}

/// Returns the engine's lines for the start position and after every move. Each worker is
/// single-threaded and forgets between positions, so a game always gets the same result.
pub async fn analyse_game(
    engine: &Path,
    game: &Setup,
    effort: Effort,
    stop: watch::Receiver<bool>,
    mut on_progress: impl FnMut(usize, usize),
) -> Result<Vec<Vec<EngineLine>>, String> {
    let total = game.moves.len() + 1;
    let next = Arc::new(AtomicUsize::new(0));
    let (sender, mut results) = mpsc::channel(total);
    let mut workers = tokio::task::JoinSet::new();
    for _ in 0..effort.workers.clamp(1, total) {
        let (next, sender, stop) = (next.clone(), sender.clone(), stop.clone());
        let (path, game) = (engine.to_path_buf(), game.clone());
        let Effort { nodes, multipv, .. } = effort;
        workers.spawn(async move {
            let mut engine = Engine::start(&path, 1, HASH_MB).await?;
            loop {
                let index = next.fetch_add(1, Ordering::Relaxed);
                if index >= total || *stop.borrow() {
                    return Ok::<(), String>(());
                }
                engine.clear().await?;
                let setup = Setup { moves: game.moves[..index].to_vec(), ..game.clone() };
                let found = engine.analyse(&setup, Limit::Nodes(nodes), multipv, stop.clone(), |_| {}).await?;
                if sender.send((index, found.lines)).await.is_err() {
                    return Ok(());
                }
            }
        });
    }
    drop(sender);

    let mut lines = vec![Vec::new(); total];
    let mut done = 0;
    while let Some((index, found)) = results.recv().await {
        lines[index] = found;
        done += 1;
        on_progress(done, total);
    }
    while let Some(worker) = workers.join_next().await {
        worker.map_err(|e| format!("The review failed: {e}"))??;
    }
    if *stop.borrow() {
        return Err("The review was cancelled.".into());
    }
    Ok(lines)
}
