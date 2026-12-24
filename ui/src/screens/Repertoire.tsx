import { Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { linesOf, written, type PreparedLine } from '../lib/repertoire'
import { useStore } from '../lib/store'
import { addLine, newTree } from '../lib/tree'
import type { Card, Side } from '../lib/types'

/** Opens the board ready for a line to be prepared or continued. */
export function prepareLine(side: Side = 'white', moves: string[] = []) {
  const { openTree, setTab, flip, tell } = useStore.getState()
  openTree(addLine(newTree(), 0, moves).tree)
  if (side === 'black') flip()
  setTab('openings')
  if (!moves.length) tell(`Play the line for both sides, then choose “Add to repertoire”.${side === 'white' ? ' Flip the board to prepare for Black.' : ''}`)
}

const SIDES: [Side, string, string][] = [
  ['white', 'As White', 'Nothing prepared for White yet.'],
  ['black', 'As Black', 'Nothing prepared for Black yet.'],
]

export function Repertoire({ onLeave, onPractise }: { onLeave: () => void; onPractise: () => void }) {
  const { tell, leaving, removeSoon, libraryVersion } = useStore()
  const [cards, setCards] = useState<Card[] | null>(null)
  const [due, setDue] = useState(0)
  const load = useCallback(() => {
    Promise.all([backend.cards('opening', false), backend.cardCounts('opening')])
      .then(([all, counts]) => { setCards(all); setDue(counts.due) }, (e) => tell(message(e), true))
  }, [tell])
  useEffect(load, [load, libraryVersion])
  if (!cards) return null
  const key = (l: PreparedLine) => `line ${l.side} ${l.moves.join(' ')}`
  const lines = linesOf(cards).filter((l) => !leaving.includes(key(l)))
  const remove = (l: PreparedLine) =>
    removeSoon(key(l), `Removed ${l.name}.`, () => Promise.all(l.own.map(backend.deleteCard)))
  return (
    <div className="page">
      <header>
        <div>
          <h1>Your openings</h1>
          <p>{due ? 'Recall the moves just before you would forget them, and they stay with you.' : 'You have recalled everything due today.'}</p>
        </div>
        <div className="row">
          <button className="btn plain" onClick={onLeave}>Back to training</button>
          {due > 0 && <button className="btn main" autoFocus onClick={onPractise}>Practise {due} {due === 1 ? 'position' : 'positions'}</button>}
        </div>
      </header>
      {SIDES.map(([side, title, empty]) => {
        const mine = lines.filter((l) => l.side === side)
        return (
          <section key={side}>
            <div className="row" style={{ marginBottom: 8 }}><h2 className="grow">{title}</h2><button className="btn" onClick={() => prepareLine(side)}>Add a line</button></div>
            {mine.length ? (
              <div className="games">
                {mine.map((l) => (
                  <div key={key(l)} className="game prepared" role="button" tabIndex={0} onClick={() => prepareLine(side, l.moves)}
                    onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && prepareLine(side, l.moves)}>
                    <span><strong>{l.name}</strong><small className="moves-text">{written(l.moves)}</small></span>
                    <span className="cut">{l.cards.filter((c) => c.learned).length} of {l.cards.length} known by heart</span>
                    <button className="icon-btn" title="Remove this line" onClick={(e) => { e.stopPropagation(); remove(l) }}><Trash2 size={16} /></button>
                  </div>
                ))}
              </div>
            ) : <p className="quiet">{empty}</p>}
          </section>
        )
      })}
    </div>
  )
}
