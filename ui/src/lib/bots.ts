import type { Mind, Style } from './backend'

export interface Bot { id: string; name: string; rating: number; about: string; piece: string; mind: Mind }

const human = (rating: number, temperature: number, care = 0, style: Style = {}): Mind => ({ kind: 'human', rating, temperature, care, style })

/**
 * Up to Ingrid, bots choose among the moves people play. `care` is how strictly Stockfish vetoes
 * blunders on their behalf. The ratings are measured, not guessed: after changing any number,
 * run `cargo run --release -p chess-services --example calibrate` and compare.
 */
export const BOTS: Bot[] = [
  { id: 'pip', name: 'Pip', rating: 800, about: 'Just learned how the pieces move. Leaves things hanging.', piece: 'wP', mind: human(1000, 1.03) },
  { id: 'juniper', name: 'Juniper', rating: 1100, about: 'Loves giving check, whether or not it helps.', piece: 'bP', mind: human(1100, 0.93, 0.01, { checks: 4 }) },
  { id: 'otto', name: 'Otto', rating: 1300, about: 'Solid openings, then loses the thread.', piece: 'wN', mind: human(1300, 0.9, 0.03, { opening: 0.6, endgame: 1.3 }) },
  { id: 'marisol', name: 'Marisol', rating: 1500, about: 'Trades whatever can be traded, then plays endgames with care.', piece: 'bN', mind: human(1500, 0.8, 0.045, { captures: 1.8, endgame: 0.7 }) },
  { id: 'kenji', name: 'Kenji', rating: 1700, about: 'Sharp until the endgame, where patience runs out.', piece: 'wB', mind: human(1700, 0.7, 0.06, { checks: 1.4, endgame: 1.4 }) },
  { id: 'ingrid', name: 'Ingrid', rating: 1900, about: 'A strong club player with few obvious weaknesses.', piece: 'bB', mind: human(1900, 0.6, 0.067) },
  { id: 'viktor', name: 'Viktor', rating: 2200, about: 'Calculates deeply and rarely slips.', piece: 'wR', mind: { kind: 'engine', rating: 2200 } },
  { id: 'adaeze', name: 'Adaeze', rating: 2600, about: 'Grandmaster strength. Every pawn matters.', piece: 'bQ', mind: { kind: 'engine', rating: 2600 } },
  { id: 'stockfish', name: 'Stockfish', rating: 3600, about: 'The strongest engine there is, holding nothing back.', piece: 'wK', mind: { kind: 'engine', rating: null } },
]

export const CLOCKS = [
  { label: 'No clock', base: 0, step: 0 },
  { label: '3 + 2', base: 180, step: 2 },
  { label: '5 + 3', base: 300, step: 3 },
  { label: '10 + 0', base: 600, step: 0 },
  { label: '15 + 10', base: 900, step: 10 },
]

/** How long a bot pretends to think: longer in rich positions, quick when short of time or forced. */
export function thinkingTime(choices: number, ply: number, clock: number | null): number {
  if (choices === 1) return 350
  const ease = ply < 12 ? 0.55 : 1
  const natural = (650 + Math.random() * 1500 + choices * 18) * ease
  return clock === null ? natural : Math.min(natural, (clock * 1000) / 25)
}
