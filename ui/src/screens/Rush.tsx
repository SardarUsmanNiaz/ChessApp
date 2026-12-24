import { Timer, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { backend, message } from '../lib/backend'
import type { RushMode } from '../lib/sessions'
import { playMove } from '../lib/rules'
import { sounds } from '../lib/sound'
import { useStore } from '../lib/store'
import type { Best, Puzzle } from '../lib/types'
import { usePuzzle } from '../lib/usePuzzle'
import { Diagram } from '../parts/Diagram'
import { solverOf } from '../parts/OnePuzzle'
import { clockText } from '../parts/Players'
import { PracticeTable } from '../parts/PracticeTable'
import { TaskTop } from '../parts/Mistakes'

export const RUSHES: { mode: RushMode; name: string; seconds: number }[] = [
  { mode: 'rush3', name: '3 minutes', seconds: 180 },
  { mode: 'rush5', name: '5 minutes', seconds: 300 },
  { mode: 'survival', name: 'No clock', seconds: 0 },
]
const LIVES = 3

/** Solve as many as you can: they get harder, and the third miss ends it. */
export function Rush({ mode, onLeave, onAgain }: { mode: RushMode; onLeave: () => void; onAgain: () => void }) {
  const { tell, practise } = useStore()
  const { name, seconds } = RUSHES.find((r) => r.mode === mode)!
  const [queue, setQueue] = useState<Puzzle[] | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [over, setOver] = useState(false)
  const [best, setBest] = useState<Best | null>(null)
  const ends = useRef(0)
  const score = results.filter(Boolean).length
  const misses = results.length - score

  useEffect(() => {
    Promise.all([backend.puzzleRun(70), backend.bests()]).then(([run, bests]) => {
      setBest(bests.find((b) => b.mode === mode) ?? null)
      setQueue(run)
      ends.current = Date.now() + seconds * 1000
      sounds.start()
    }, (e) => tell(message(e), true))
  }, [mode, seconds, tell])

  // The clock.
  const [, redraw] = useState(0)
  const warned = useRef(false)
  useEffect(() => {
    if (!queue || over || !seconds) return
    const timer = setInterval(() => {
      const left = ends.current - Date.now()
      if (left < 10_000 && !warned.current) { warned.current = true; sounds.lowTime() }
      if (left <= 0) setOver(true)
      redraw((n) => n + 1)
    }, 100)
    return () => clearInterval(timer)
  }, [queue, over, seconds])

  useEffect(() => {
    if (!over) return
    ;(score > (best?.best ?? 0) ? sounds.win : sounds.done)()
    backend.recordRun(mode, score).catch((e) => tell(message(e), true))
    // Only once, when the rush ends.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [over])

  if (!queue) return null
  const puzzle = queue[results.length]
  const left = seconds ? Math.max(0, (ends.current - Date.now()) / 1000) : 0
  if (over || !puzzle) {
    const missed = queue.filter((_, i) => results[i] === false)
    const hardest = Math.max(0, ...queue.filter((_, i) => results[i]).map((p) => p.rating))
    const record = score > (best?.best ?? 0)
    return (
      <div className="page centred rush-end">
        <p className="quiet">Rush, {name.toLowerCase()}</p>
        <div className="huge">{score}</div>
        <h1>{record ? (best?.best ? 'A new best' : 'Your first score to beat') : !best?.best ? 'Have another go' : score === best.best ? 'Level with your best' : `Your best is ${best.best}`}</h1>
        {hardest > 0 && <p className="lead-text">The hardest one you solved is rated {hardest}.</p>}
        <div className="row"><button className="btn main big" autoFocus onClick={onAgain}>Go again</button>
          {missed.length > 0 && <button className="btn big" onClick={() => practise('puzzles', { kind: 'missed' })}>Look at the ones you missed</button>}
          <button className="btn big plain" onClick={onLeave}>Back to puzzles</button></div>
        {missed.length > 0 && <div className="tiles three">{missed.map((p) => <span key={p.code} className="tile still"><Diagram fen={playMove(p.fen, p.moves[0]!)!.view.fen} side={solverOf(p)} last={p.moves[0]} /><small>Rated {p.rating}</small></span>)}</div>}
      </div>
    )
  }
  const answer = (solved: boolean) => {
    backend.logPuzzle(puzzle, solved, 'rush').catch((e) => tell(message(e), true))
    const lost = misses + (solved ? 0 : 1) >= LIVES
    setTimeout(() => { setResults((r) => [...r, solved]); if (lost) setOver(true) }, solved ? 220 : 650)
  }
  return <RushPuzzle key={puzzle.code} puzzle={puzzle} onResult={answer} side={
    <>
      <TaskTop name={`Rush, ${name.toLowerCase()}`} onLeave={() => (results.length ? setOver(true) : onLeave())} />
      <div className="huge">{score}</div>
      <p className="quiet">{best?.best ? (score > best.best ? 'Past your best. Keep going.' : `Your best is ${best.best}`) : 'Solved so far'}</p>
      {seconds > 0 && <><div className={`rush-clock ${left < 10 ? 'low' : ''}`}><Timer size={22} />{clockText(left)}</div><div className="progress"><i style={{ width: `${(left / seconds) * 100}%` }} /></div></>}
      <div className="lives" role="img" aria-label={`${misses} of ${LIVES} misses`}>{Array.from({ length: LIVES }, (_, i) => <span key={i} className={i < misses ? 'gone' : ''}><X size={22} /></span>)}</div>
    </>
  } />
}

function RushPuzzle({ puzzle, onResult, side }: { puzzle: Puzzle; onResult: (solved: boolean) => void; side: React.ReactNode }) {
  const [answered, setAnswered] = useState(false)
  const p = usePuzzle(puzzle.fen, puzzle.moves, (ok) => { setAnswered(true); onResult(ok) }, true)
  const mine = solverOf(puzzle)
  return (
    <PracticeTable fen={p.fen} moves={p.view.moves} side={mine} live={!answered && p.state === 'yours'} last={p.last} check={p.view.check} onMove={p.play}
      footer={<p className="quiet pad">Three misses end the rush.</p>}>
      {side}
      <h1 className={`task-title ${p.state}`} aria-live="polite">{p.state === 'wrong' ? 'Missed' : `${mine === 'white' ? 'White' : 'Black'} to play`}</h1>
    </PracticeTable>
  )
}
