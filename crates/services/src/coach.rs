//! What a player's reviewed games add up to: the habits that cost the most, how they use
//! their time, and how the last seven days went.
use crate::library::{Library, fail};
use crate::training::{Tally, mean};
use chess_core::explain::About;
use chess_core::pgn::parse_game;
use chess_core::review::{MoveClass, Review, ReviewedMove};
use rusqlite::params;
use serde::Serialize;
use std::collections::HashMap;

/// Habits are judged on this many of the latest games.
const RECENT: usize = 20;
/// And compared with up to this many before them, if there are at least a few.
const EARLIER: usize = 40;
const ENOUGH_EARLIER: usize = 5;
const WEEK: i64 = 7;
const WEEKS_BEFORE: i64 = 28;

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
pub struct Coach {
    /// How many of the latest reviewed games this is based on.
    pub games: u32,
    /// What the player's errors are about, the costliest first.
    pub habits: Vec<Habit>,
    pub clock: Clock,
    pub week: Week,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Habit {
    pub about: About,
    pub count: u32,
    /// How often it came up in the games before.
    pub count_before: u32,
    /// Winning chances lost to it in an average game, in percent.
    pub cost: f64,
    /// The same in the games before; none if there are too few to compare with.
    pub before: Option<f64>,
}

/// How the player's time was spent, over the latest games that recorded it.
#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Clock {
    pub games: u32,
    /// The player's own choices, without opening theory and forced moves.
    pub moves: u32,
    /// Blunders, mistakes and misses among them.
    pub mistakes: u32,
    /// Moves made with less than a tenth of the starting time left.
    pub low_moves: u32,
    pub low_mistakes: u32,
    /// Mistakes played in under a third of the player's average time, with over a third of the clock left.
    pub rushed: u32,
    /// Starting time still on the clock at the end of lost games, in percent.
    pub left_in_losses: Option<f64>,
}

#[derive(Clone, Debug, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Week {
    pub games: u32,
    pub reviewed: u32,
    pub record: Tally,
    pub accuracy: Option<f64>,
    /// Over the four weeks before.
    pub accuracy_before: Option<f64>,
    /// Days with practice.
    pub practised: u32,
}

/// One of the player's moves, with the time it took where that is known.
struct Choice<'a> {
    made: &'a ReviewedMove,
    time: Option<Time>,
}

struct Time {
    spent: f64,
    left: f64,
}

impl Library {
    pub fn coach(&self, today: i64) -> Result<Coach, String> {
        let mut query = self
            .db
            .prepare(
                "SELECT g.pgn, g.time_control, g.user_color, g.result, r.data FROM games g JOIN reviews r ON r.game_id = g.id
                 WHERE g.user_color IS NOT NULL ORDER BY g.played_at DESC, g.id DESC LIMIT ?1",
            )
            .map_err(fail)?;
        let rows: Vec<(String, String, String, String, String)> = query
            .query_map([(RECENT + EARLIER) as i64], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .and_then(Iterator::collect)
            .map_err(fail)?;
        let (mut recent, mut earlier) = (HashMap::new(), HashMap::new());
        let (mut games, mut games_before) = (0, 0);
        let mut clock = Clock::default();
        let mut left = Vec::new();
        for (pgn, control, side, result, data) in rows {
            let Ok(review) = serde_json::from_str::<Review>(&data) else { continue };
            let first = usize::from(side != "white");
            let errors = || review.moves.iter().skip(first).step_by(2).filter(|m| m.class.is_error());
            let latest = games < RECENT;
            *(if latest { &mut games } else { &mut games_before }) += 1;
            for m in errors() {
                let Some(about) = m.explanation.theme() else { continue };
                let entry: &mut (u32, f64) = (if latest { &mut recent } else { &mut earlier }).entry(about).or_default();
                entry.0 += 1;
                entry.1 += m.loss;
            }
            let Some((start, step)) = limits(&control).filter(|_| latest) else { continue };
            let choices = choices(&pgn, &review, first, start, step);
            if choices.iter().any(|c| c.time.is_some()) {
                clock.add(&choices, start);
                let lost = result == if side == "white" { "0-1" } else { "1-0" };
                left.extend(choices.iter().rev().find_map(|c| c.time.as_ref()).filter(|_| lost).map(|t| 100.0 * (t.left + step - t.spent) / start));
            }
        }
        clock.left_in_losses = mean(&left);
        let comparable = games_before >= ENOUGH_EARLIER;
        let mut habits: Vec<Habit> = recent
            .into_iter()
            .map(|(about, (count, loss))| {
                let (count_before, lost) = earlier.get(&about).copied().unwrap_or_default();
                let before = comparable.then(|| lost / games_before as f64);
                Habit { about, count, count_before, cost: loss / games as f64, before }
            })
            .collect();
        // Something that used to cost points and no longer comes up is worth knowing as well.
        if comparable {
            let gone: Vec<Habit> = earlier
                .iter()
                .filter(|(about, _)| habits.iter().all(|h| h.about != **about))
                .map(|(&about, e)| Habit { about, count: 0, count_before: e.0, cost: 0.0, before: Some(e.1 / games_before as f64) })
                .collect();
            habits.extend(gone);
        }
        habits.sort_by(|a, b| b.cost.total_cmp(&a.cost).then_with(|| format!("{:?}", a.about).cmp(&format!("{:?}", b.about))));
        Ok(Coach { games: games as u32, habits, clock, week: self.week(today)? })
    }

    fn week(&self, today: i64) -> Result<Week, String> {
        let from = today - WEEK + 1;
        let mut query = self
            .db
            .prepare(
                "SELECT g.played_at / 86400, g.user_color, g.result, r.game_id IS NOT NULL, IIF(g.user_color = 'white', r.white_accuracy, r.black_accuracy)
                 FROM games g LEFT JOIN reviews r ON r.game_id = g.id WHERE g.user_color IS NOT NULL AND g.played_at / 86400 BETWEEN ?1 AND ?2",
            )
            .map_err(fail)?;
        let rows: Vec<(i64, String, String, bool, Option<f64>)> = query
            .query_map(params![from - WEEKS_BEFORE, today], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)))
            .and_then(Iterator::collect)
            .map_err(fail)?;
        let mut week = Week::default();
        let (mut now, mut before) = (Vec::new(), Vec::new());
        for (day, side, result, reviewed, accuracy) in rows {
            if day < from {
                before.extend(accuracy);
                continue;
            }
            now.extend(accuracy);
            week.games += 1;
            week.reviewed += u32::from(reviewed);
            week.record.count(&result, side == "white");
        }
        (week.accuracy, week.accuracy_before) = (mean(&now), mean(&before));
        let sql = "SELECT COUNT(DISTINCT day) FROM (SELECT at / 86400 AS day FROM attempts UNION ALL SELECT at / 86400 FROM runs) WHERE day BETWEEN ?1 AND ?2";
        week.practised = self.db.query_row(sql, params![from, today], |r| r.get(0)).map_err(fail)?;
        Ok(week)
    }
}

impl Clock {
    fn add(&mut self, choices: &[Choice], start: f64) {
        let timed: Vec<(&ReviewedMove, &Time)> = choices.iter().filter_map(|c| Some((c.made, c.time.as_ref()?))).collect();
        let usual = timed.iter().map(|(_, t)| t.spent).sum::<f64>() / timed.len() as f64;
        self.games += 1;
        for (made, time) in timed {
            let mistake = u32::from(matches!(made.class, MoveClass::Blunder | MoveClass::Mistake | MoveClass::Miss));
            let low = u32::from(time.left < start / 10.0);
            self.moves += 1;
            self.mistakes += mistake;
            self.low_moves += low;
            self.low_mistakes += low * mistake;
            self.rushed += mistake * u32::from(time.spent < usual / 3.0 && time.left > start / 3.0);
        }
    }
}

/// The player's own choices in a game. Theory and forced moves are left out, because their pace says nothing.
fn choices<'a>(pgn: &str, review: &'a Review, first: usize, start: f64, step: f64) -> Vec<Choice<'a>> {
    let clocks: Vec<Option<f64>> = parse_game(pgn).map_or(Vec::new(), |t| t.mainline().iter().skip(1).map(|&n| t.nodes[n].clock).collect());
    let mut left = Some(start);
    let mut all = Vec::new();
    for (ply, made) in review.moves.iter().enumerate().skip(first).step_by(2) {
        let now = clocks.get(ply).copied().flatten();
        let time = left.zip(now).map(|(left, now)| Time { spent: (left + step - now).max(0.0), left });
        left = now;
        if !matches!(made.class, MoveClass::Book | MoveClass::Forced) {
            all.push(Choice { made, time });
        }
    }
    all
}

/// Starting time and increment in seconds, as in "300+3". Games over days have neither.
fn limits(control: &str) -> Option<(f64, f64)> {
    let (start, step) = control.split_once('+').unwrap_or((control, "0"));
    let start: f64 = start.parse().ok().filter(|s| *s > 0.0)?;
    Some((start, step.parse().ok()?))
}
