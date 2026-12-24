//! Spaced repetition for mistakes and opening lines. Days are counted from the Unix epoch.
use serde::{Deserialize, Serialize};

const GAPS: [i64; 7] = [1, 3, 7, 16, 35, 80, 180];
const LEARNED_LEVEL: u8 = 5;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Card {
    /// Correct answers in a row, which sets the next gap.
    pub level: u8,
    pub lapses: u32,
    pub due_day: i64,
}

impl Card {
    pub fn new(today: i64) -> Self {
        Self { level: 0, lapses: 0, due_day: today }
    }

    pub fn answer(self, correct: bool, today: i64) -> Self {
        if !correct {
            return Self { level: 0, lapses: self.lapses + 1, due_day: today + 1 };
        }
        let gap = GAPS[usize::from(self.level).min(GAPS.len() - 1)];
        Self { level: self.level.saturating_add(1), due_day: today + gap, ..self }
    }

    pub fn is_learned(self) -> bool {
        self.level >= LEARNED_LEVEL
    }
}
