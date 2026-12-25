// Moves made before it is one's turn. What will stand where is not known yet, so other pieces do not get in the way.
import type { MoveInfo } from '../lib/types'
import { placement } from './pieces'
import { FILES } from './shapes'

export interface Premove { from: string; to: string }

const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const SLANTED = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const JUMPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]] as const

/** Every square the piece on `square` might go to, once it may move. */
export function premoveTargets(fen: string, square: string): string[] {
  const kind = placement(fen).get(square)
  if (!kind) return []
  const [file, rank] = [FILES.indexOf(square[0]!), Number(square[1])]
  const found = new Set<string>()
  const add = (dx: number, dy: number) => {
    const [x, y] = [file + dx, rank + dy]
    if (x < 0 || x > 7 || y < 1 || y > 8) return false
    found.add(FILES[x]! + y)
    return true
  }
  const lines = (ways: readonly (readonly [number, number])[], far = 7) => {
    for (const [dx, dy] of ways) for (let n = 1; n <= far && add(dx * n, dy * n); n++);
  }
  const white = kind[0] === 'w'
  switch (kind[1]) {
    case 'P': {
      const up = white ? 1 : -1
      lines([[0, up]], rank === (white ? 2 : 7) ? 2 : 1)
      lines([[1, up], [-1, up]], 1)
      break
    }
    case 'N': lines(JUMPS, 1); break
    case 'B': lines(SLANTED); break
    case 'R': lines(STRAIGHT); break
    case 'Q': lines([...STRAIGHT, ...SLANTED]); break
    case 'K': {
      lines([...STRAIGHT, ...SLANTED], 1)
      for (const right of fen.split(' ')[2]!.replace('-', '')) {
        if ((right === right.toUpperCase()) !== white) continue
        const side = right.toLowerCase()
        // Chess960 names the rook's file instead of its side.
        const short = side === 'k' || (side !== 'q' && FILES.indexOf(side) > file)
        found.add((short ? 'g' : 'c') + rank)
        if (side !== 'k' && side !== 'q') found.add(side + rank)
      }
      found.delete(square)
    }
  }
  return [...found]
}

/** The move a premove has become, or null when it is no longer possible. A pawn becomes a queen. */
export function premoveIn(moves: MoveInfo[], { from, to }: Premove): string | null {
  const move = moves.find((m) => m.from === from && (m.to === to || (m.castle && m.uci.slice(2, 4) === to)) && (!m.promotion || m.promotion === 'q'))
  return move?.uci ?? null
}
