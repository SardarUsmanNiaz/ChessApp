import { useState } from 'react'
import { Board } from '../board/Board'
import { useStore } from '../lib/store'
import type { Side } from '../lib/types'
import { usePuzzle } from '../lib/usePuzzle'

/** A small board to play on straight away. */
export function Teaser({ fen, moves, title, solved, onResult, onNext }: {
  fen: string; moves: string[]; title: string; solved: string; onResult?: (ok: boolean) => void; onNext: () => void
}) {
  const { settings } = useStore()
  const [clean, setClean] = useState(true)
  const p = usePuzzle(fen, moves, (ok) => { setClean(ok); onResult?.(ok) })
  const side: Side = fen.split(' ')[1] === 'w' ? 'black' : 'white'
  const done = p.state === 'solved' || p.state === 'shown'
  return (
    <div className="teaser">
      <div className="teaser-board">
        <Board fen={p.fen} moves={p.view.moves} orientation={side} movable={p.state === 'yours' || p.state === 'wrong' ? side : null} lastMove={p.last} check={p.view.check}
          arrows={p.hint ? [{ from: p.hint, to: p.hint, tone: 'user' }] : []} pieceSet={settings.pieces} coordinates={false} onMove={p.play} />
      </div>
      <div className="row">
        <p className="grow" aria-live="polite">{done ? (clean ? solved : 'Now you have seen it.') : p.state === 'wrong' ? 'Not that one. Try again.' : title}</p>
        {done ? <button className="btn main" onClick={onNext}>More puzzles</button> : <button className="btn plain" disabled={p.state === 'watch'} onClick={p.help}>Hint</button>}
      </div>
    </div>
  )
}
