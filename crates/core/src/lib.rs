//! Chess rules, notation and analysis logic. Pure Rust, no I/O, also compiled to WebAssembly.
pub mod accuracy;
pub mod explain;
pub mod openings;
pub mod pgn;
pub mod position;
pub mod rating;
pub mod review;
pub mod schedule;
pub mod tactics;

pub use pgn::{GameTree, Node, Shape};
pub use position::{MoveInfo, Outcome, Position};
