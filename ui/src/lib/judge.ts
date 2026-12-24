import { backend } from './backend'
import { winChance } from './classes'
import { playMove } from './rules'

/** Whether a move keeps the chances its player had: within 3 points of winning chance. */
export async function asGood(fen: string, uci: string, winBefore: number, chess960 = false) {
  const next = playMove(fen, uci, chess960)
  if (!next) return false
  const white = fen.split(' ')[1] === 'w'
  const { outcome } = next.view
  if (outcome) return outcome === (white ? 'whiteMates' : 'blackMates') || winBefore <= 53
  const found = await backend.analyse({ fen, moves: [uci], chess960 }, { kind: 'nodes', value: 600_000 }, 1, () => {})
  if (!found.lines[0]) return false
  const chance = winChance(found.lines[0].score)
  return winBefore - (white ? chance : 100 - chance) <= 3
}
