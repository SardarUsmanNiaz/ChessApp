// Seeing the board: who attacks what, which pieces stand alone, and where a knight can go.
import { placement } from '../board/pieces'
import type { MoveInfo, PositionView } from './types'

const FILES = 'abcdefgh'
const STRAIGHT = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
const DIAGONAL = [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const
const LEAPS = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]] as const
const STEPS: Record<string, readonly (readonly [number, number])[]> = { N: LEAPS, K: [...STRAIGHT, ...DIAGONAL], B: DIAGONAL, R: STRAIGHT, Q: [...STRAIGHT, ...DIAGONAL] }

export type VisionMode = 'coordinates' | 'checks' | 'loose' | 'knight'

export const SQUARES = [...FILES].flatMap((f) => [1, 2, 3, 4, 5, 6, 7, 8].map((r) => f + r))

const shift = (square: string, [dx, dy]: readonly [number, number]): string | null => {
  const file = FILES[FILES.indexOf(square[0]!) + dx]
  const rank = Number(square[1]) + dy
  return file && rank >= 1 && rank <= 8 ? file + rank : null
}

function reach(pieces: Map<string, string>, from: string): string[] {
  const [colour, kind] = pieces.get(from)! as unknown as [string, string]
  if (kind === 'P') return ([[-1, 1], [1, 1]] as const).map(([dx, dy]) => shift(from, [dx, colour === 'w' ? dy : -dy])).filter((s) => s !== null)
  const slides = kind === 'B' || kind === 'R' || kind === 'Q'
  return STEPS[kind]!.flatMap((step) => {
    const seen: string[] = []
    for (let at = shift(from, step); at; at = slides && !pieces.has(at) ? shift(at, step) : null) seen.push(at)
    return seen
  })
}

/** The squares from which one side attacks a square, or defends its own piece there. */
export function attackers(fen: string, square: string, side: 'w' | 'b'): string[] {
  const pieces = placement(fen)
  return [...pieces.keys()].filter((from) => pieces.get(from)![0] === side && from !== square && reach(pieces, from).includes(square))
}

/** Pieces of either side that nothing protects. Pawns and kings are left out. */
export function loosePieces(fen: string): string[] {
  return [...placement(fen)].filter(([square, kind]) => !'PK'.includes(kind[1]!) && !attackers(fen, square, kind[0] as 'w' | 'b').length).map(([square]) => square)
}

/** The different ways to give check. Promotions to other pieces are the same answer. */
export const checksIn = (view: PositionView): MoveInfo[] =>
  view.moves.filter((m) => m.check).filter((m, i, all) => all.findIndex((o) => o.from === m.from && o.to === m.to) === i)

/** The squares a knight visits on a shortest way that avoids `closed`, or null when there is none. */
export function knightRoute(from: string, to: string, closed: Set<string>): string[] | null {
  const came = new Map<string, string | null>([[from, null]])
  const queue = [from]
  for (const at of queue) {
    if (at === to) {
      const path: string[] = []
      for (let s: string | null = at; s && s !== from; s = came.get(s)!) path.unshift(s)
      return path
    }
    for (const leap of LEAPS) {
      const next = shift(at, leap)
      if (next && !came.has(next) && !closed.has(next)) { came.set(next, at); queue.push(next) }
    }
  }
  return null
}
