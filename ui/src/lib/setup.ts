// Putting a position together by hand.
import { placement } from '../board/pieces'
import { FILES } from '../board/shapes'
import { viewOf } from './rules'
import type { Side } from './types'

export interface Arrangement { pieces: Map<string, string>; turn: Side; castling: string }

export function arrange(fen: string): Arrangement {
  const [, turn, castling] = fen.split(' ')
  return { pieces: placement(fen), turn: turn === 'b' ? 'black' : 'white', castling: castling === '-' ? '' : castling ?? '' }
}

/** Castling is only possible while the king and that rook stand at home. */
export function castlingOpen(pieces: Map<string, string>): string {
  return ([['K', 'wK', 'e1', 'h1'], ['Q', 'wK', 'e1', 'a1'], ['k', 'bK', 'e8', 'h8'], ['q', 'bK', 'e8', 'a8']] as const)
    .filter(([, king, home, rook]) => pieces.get(home) === king && pieces.get(rook) === `${king[0]}R`).map(([right]) => right).join('')
}

export function fenOf({ pieces, turn, castling }: Arrangement): string {
  const rows = [8, 7, 6, 5, 4, 3, 2, 1].map((rank) => [...FILES].map((file) => {
    const kind = pieces.get(file + rank)
    return kind ? (kind[0] === 'w' ? kind[1]! : kind[1]!.toLowerCase()) : '1'
  }).join('').replace(/1+/g, (empty) => String(empty.length)))
  const open = castlingOpen(pieces)
  const rights = [...castling].filter((right) => open.includes(right)).join('')
  return `${rows.join('/')} ${turn === 'white' ? 'w' : 'b'} ${rights || '-'} - 0 1`
}

/** What keeps an arrangement from being a position, in words; null when it is fine. */
export function problemWith(arrangement: Arrangement): string | null {
  const kinds = [...arrangement.pieces.values()]
  for (const [king, name] of [['wK', 'White'], ['bK', 'Black']] as const) {
    const count = kinds.filter((k) => k === king).length
    if (count !== 1) return count ? `${name} has more than one king.` : `${name} needs a king.`
  }
  if ([...arrangement.pieces].some(([square, kind]) => kind[1] === 'P' && '18'.includes(square[1]!))) return 'Pawns cannot stand on the first or last rank.'
  try {
    viewOf(fenOf(arrangement))
    return null
  } catch {
    return `${arrangement.turn === 'white' ? 'Black' : 'White'} is in check, so it cannot be ${arrangement.turn === 'white' ? 'White' : 'Black'}’s move.`
  }
}
