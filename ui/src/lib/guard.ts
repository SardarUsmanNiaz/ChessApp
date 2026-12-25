import { winChance } from './classes'
import type { Score, Side } from './types'

/** Points of winning chance a move must throw away before "Are you sure?" is asked: about a piece in an even game. */
const TOO_MUCH = 20

/** Whether a move throws away so much that the player would surely want to look again. */
export function tooFar(before: Score, after: Score, side: Side): boolean {
  const lost = winChance(before) - winChance(after)
  return (side === 'white' ? lost : -lost) >= TOO_MUCH
}
