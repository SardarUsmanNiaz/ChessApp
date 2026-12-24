//! Chess rules, notation and analysis logic. Pure Rust, no I/O, also compiled to WebAssembly.
pub mod accuracy;
pub mod pgn;
pub mod position;

pub use pgn::{GameTree, Node, Shape};
pub use position::{MoveInfo, Outcome, Position};
