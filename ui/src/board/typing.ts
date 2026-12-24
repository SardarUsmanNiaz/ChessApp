import type { MoveInfo } from '../lib/types'

/** Leaves only what tells moves apart, so "exd5", "ed5" and "ED5" are the same. */
const plain = (text: string) => text.replace(/[x=+#\-\s]/g, '').replace(/0/g, 'o').toLowerCase()

/**
 * The move meant by what has been typed so far, if it is certain, and whether typing more could
 * still lead to another one. Understands "Nf3" as well as "g1f3".
 */
export function matchTyped(text: string, moves: MoveInfo[]): { move: string | null; open: boolean } {
  const want = plain(text)
  if (!want) return { move: null, open: true }
  // A capital B is always a bishop; a small one is the b-pawn when both fit.
  const able = text.startsWith('B') ? moves.filter((m) => m.san.startsWith('B')) : moves
  const forms = (m: MoveInfo) => [plain(m.san), m.uci]
  let exact = able.filter((m) => forms(m).includes(want))
  if (exact.length > 1) exact = exact.filter((m) => m.san.startsWith('b'))
  return { move: exact.length === 1 ? exact[0]!.uci : null, open: able.some((m) => forms(m).some((f) => f !== want && f.startsWith(want))) }
}
