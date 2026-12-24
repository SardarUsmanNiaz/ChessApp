import { useEffect, useState } from 'react'
import { placement } from '../board/pieces'
import { backend } from '../lib/backend'
import type { Endgame } from '../lib/types'

const RESULT: Record<string, string> = { win: 'win', loss: 'loss', draw: 'draw', 'cursed-win': 'draw', 'blessed-loss': 'draw', 'syzygy-win': 'win', 'syzygy-loss': 'loss' }

/** With seven pieces or fewer the answer is known exactly. Quietly absent when offline. */
export function Tablebase({ fen, onPlay }: { fen: string; onPlay: (uci: string) => void }) {
  const [known, setKnown] = useState<{ fen: string; endgame: Endgame } | null>(null)
  const small = placement(fen).size <= 7
  useEffect(() => {
    if (!small) return
    let current = true
    const wait = setTimeout(() => backend.endgame(fen).then((e) => current && e && setKnown({ fen, endgame: e }), () => {}), 200)
    return () => { current = false; clearTimeout(wait) }
  }, [fen, small])
  if (!small || known?.fen !== fen) return null
  const { category, dtm, moves } = known.endgame
  const mover = fen.split(' ')[1] === 'w' ? 'White' : 'Black'
  const other = mover === 'White' ? 'Black' : 'White'
  const result = RESULT[category]
  const winner = result === 'win' ? mover : result === 'loss' ? other : null
  if (!result) return null
  const inMoves = dtm ? `, mate in ${Math.ceil(Math.abs(dtm) / 2)}` : ''
  // The best replies keep the result; a move is named by what it leaves the opponent with.
  const keeping = moves.filter((m) => RESULT[m.category] === ({ win: 'loss', loss: 'win', draw: 'draw' } as Record<string, string>)[result])
  return (
    <div className="opening solved">
      <strong>{winner ? `${winner} wins${inMoves}` : 'A draw with best play'}</strong>
      <span className="sans">{keeping.slice(0, 8).map((m) => <button key={m.uci} onClick={() => onPlay(m.uci)}>{m.san}</button>)}</span>
    </div>
  )
}
