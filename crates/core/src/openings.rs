//! Opening names and known theory, from the Lichess opening collection (CC0).
use crate::Position;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::sync::LazyLock;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
pub struct Opening {
    pub eco: &'static str,
    pub name: &'static str,
}

struct Book {
    named: HashMap<u64, Opening>,
    /// Every position that occurs along a named line.
    known: HashSet<u64>,
}

static BOOK: LazyLock<Book> = LazyLock::new(|| {
    let mut book = Book { named: HashMap::new(), known: HashSet::new() };
    for row in include_str!("../data/openings.tsv").lines() {
        let mut columns = row.split('\t');
        let (Some(eco), Some(name), Some(line)) = (columns.next(), columns.next(), columns.next()) else { continue };
        let mut position = Position::startpos();
        for san in line.split_whitespace().filter(|w| !w.ends_with('.')) {
            if position.play_san(san).is_err() {
                break;
            }
            book.known.insert(key(&position));
        }
        book.named.insert(key(&position), Opening { eco, name });
    }
    book
});

fn key(p: &Position) -> u64 {
    p.board().hash_without_ep()
}

/// The opening this exact position is named after, however it was reached.
pub fn find(p: &Position) -> Option<Opening> {
    BOOK.named.get(&key(p)).copied()
}

/// The most specific opening name a game reached. `positions` starts with the start position.
pub fn name_game(positions: &[Position]) -> Option<Opening> {
    positions.iter().take(40).rev().find_map(find)
}

/// How many moves from the start stay within known lines.
pub fn book_plies(positions: &[Position]) -> usize {
    positions.iter().skip(1).take_while(|p| BOOK.known.contains(&key(p))).count()
}
