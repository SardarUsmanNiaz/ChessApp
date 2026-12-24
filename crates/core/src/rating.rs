//! Glicko-2 ratings, used for puzzles and training.
use serde::{Deserialize, Serialize};
use std::f64::consts::PI;

const SCALE: f64 = 173.7178;
/// How quickly volatility may change; Glickman suggests 0.3 to 1.2.
const TAU: f64 = 0.5;

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Rating {
    pub rating: f64,
    pub deviation: f64,
    pub volatility: f64,
}

impl Default for Rating {
    fn default() -> Self {
        Self { rating: 1500.0, deviation: 350.0, volatility: 0.06 }
    }
}

impl Rating {
    fn scaled(self) -> (f64, f64) {
        ((self.rating - 1500.0) / SCALE, self.deviation / SCALE)
    }

    /// The expected score against an opponent, 0 to 1.
    pub fn expected(self, opponent: Rating) -> f64 {
        let ((mu, _), (mu_j, phi_j)) = (self.scaled(), opponent.scaled());
        expected(mu, mu_j, phi_j)
    }

    /// The rating after a set of results, each an opponent and a score from 0 to 1.
    pub fn update(self, results: &[(Rating, f64)]) -> Rating {
        if results.is_empty() {
            return self;
        }
        let (mu, phi) = self.scaled();
        let (mut information, mut surprise) = (0.0, 0.0);
        for (opponent, score) in results {
            let (mu_j, phi_j) = opponent.scaled();
            let e = expected(mu, mu_j, phi_j);
            information += g(phi_j).powi(2) * e * (1.0 - e);
            surprise += g(phi_j) * (score - e);
        }
        let variance = 1.0 / information;
        let volatility = next_volatility(self.volatility, phi, variance, variance * surprise);
        let widened = phi.powi(2) + volatility.powi(2);
        let phi = 1.0 / (1.0 / widened + information).sqrt();
        Rating {
            rating: (mu + phi.powi(2) * surprise) * SCALE + 1500.0,
            deviation: (phi * SCALE).clamp(30.0, 350.0),
            volatility,
        }
    }
}

fn g(phi: f64) -> f64 {
    1.0 / (1.0 + 3.0 * phi.powi(2) / PI.powi(2)).sqrt()
}

fn expected(mu: f64, mu_j: f64, phi_j: f64) -> f64 {
    1.0 / (1.0 + (-g(phi_j) * (mu - mu_j)).exp())
}

/// Step 5 of Glickman's paper: solve for the new volatility by the Illinois method.
fn next_volatility(sigma: f64, phi: f64, v: f64, delta: f64) -> f64 {
    let a = sigma.powi(2).ln();
    let f = |x: f64| {
        let ex = x.exp();
        let total = phi.powi(2) + v + ex;
        ex * (delta.powi(2) - total) / (2.0 * total.powi(2)) - (x - a) / TAU.powi(2)
    };
    let mut low = a;
    let mut high = if delta.powi(2) > phi.powi(2) + v {
        (delta.powi(2) - phi.powi(2) - v).ln()
    } else {
        (1..100).map(|k| a - f64::from(k) * TAU).find(|&x| f(x) >= 0.0).unwrap_or(a - 100.0 * TAU)
    };
    let (mut f_low, mut f_high) = (f(low), f(high));
    for _ in 0..100 {
        if (high - low).abs() <= 1e-6 {
            break;
        }
        let mid = low + (low - high) * f_low / (f_high - f_low);
        let f_mid = f(mid);
        if f_mid * f_high <= 0.0 {
            (low, f_low) = (high, f_high);
        } else {
            f_low /= 2.0;
        }
        (high, f_high) = (mid, f_mid);
    }
    (low / 2.0).exp()
}
