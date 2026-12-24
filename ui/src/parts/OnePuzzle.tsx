import { Lightbulb } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useStore } from '../lib/store'
import { skill } from '../lib/themes'
import { addLine, newTree } from '../lib/tree'
import type { Puzzle, Side } from '../lib/types'
import { usePuzzle } from '../lib/usePuzzle'
import { PracticeTable } from './PracticeTable'

/** The side that has to find the moves: the one that does not make the first move. */
export const solverOf = (puzzle: Pick<Puzzle, 'fen'>): Side => (puzzle.fen.split(' ')[1] === 'w' ? 'black' : 'white')

/** One puzzle with its help and explanation. What surrounds it depends on the kind of practice. */
export function OnePuzzle({ puzzle, theme, top, bottom, next = 'Next puzzle', onNext, onResult }: {
  puzzle: Puzzle; theme?: string | null; top: ReactNode; bottom?: ReactNode; next?: string; onNext: () => void; onResult: (solved: boolean) => void
}) {
  const [clean, setClean] = useState<boolean | null>(null)
  const p = usePuzzle(puzzle.fen, puzzle.moves, (solved) => { setClean(solved); onResult(solved) })
  const side = solverOf(puzzle)
  const done = p.state === 'solved' || p.state === 'shown'
  const openTree = useStore((s) => s.openTree)
  const lesson = theme && skill(theme)
  const play = `${side === 'white' ? 'White' : 'Black'} to play`
  const [title, text] = {
    watch: [play, 'Find the best move.'],
    yours: [play, p.played > 1 ? 'Good. Keep going.' : 'Find the best move.'],
    wrong: ['Not that one', 'Look at every check and capture, then ask what they would answer.'],
    solved: [clean ? 'Solved' : 'That is the idea', clean ? 'You found it without help.' : 'It does not count this time, but now you have seen it.'],
    shown: ['Here is how it goes', 'Choose Analyse to step through it at your own pace.'],
  }[p.state] as [string, string]
  return (
    <PracticeTable fen={p.fen} moves={p.view.moves} side={side} live={p.state === 'yours' || p.state === 'wrong'} last={p.last} check={p.view.check}
      arrows={p.hint ? [{ from: p.hint, to: p.hint, tone: 'user' }] : []} onMove={p.play}
      footer={done
        ? <><button className="btn main big grow" autoFocus onClick={onNext}>{next}</button>
            <button className="btn big" onClick={() => openTree(addLine(newTree(puzzle.fen), 0, puzzle.moves).tree, 1, { orientation: side })}>Analyse</button></>
        : <><button className="btn grow" disabled={p.state === 'watch'} onClick={p.help}><Lightbulb size={17} />Hint</button>
            <button className="btn grow" disabled={p.state === 'watch'} onClick={p.reveal}>Show solution</button></>}
    >
      {top}
      <h1 className={`task-title ${p.state}`} aria-live="polite">{title}</h1>
      <p className="lead-text">{text}</p>
      {lesson && !done && <p className="quiet">{lesson.about}</p>}
      {done && (
        <div className="found">
          <p>Puzzle rated {puzzle.rating}</p>
          {puzzle.themes.map(skill).filter((s) => s !== undefined).map((s) => <p key={s.id}><strong>{s.name}.</strong> <span className="quiet">{s.about}</span></p>)}
        </div>
      )}
      {bottom}
    </PracticeTable>
  )
}
