import { Star } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { Arrow } from '../board/Board'
import { backend, message } from '../lib/backend'
import { DRILLS } from '../lib/drills'
import { COURSES, lessonById, LESSONS, type Step } from '../lib/lessons'
import { playMove, START_FEN, viewOf } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import type { Puzzle, Side } from '../lib/types'
import { Dots } from '../parts/Dots'
import { TaskTop } from '../parts/Mistakes'
import { OnePuzzle } from '../parts/OnePuzzle'
import { PracticeTable } from '../parts/PracticeTable'
import { drillMatch } from './Learn'

export function stepStart(step: Step): { fen: string; last: string | null } {
  let at = { fen: step.fen ?? START_FEN, last: null as string | null }
  for (const san of (step.moves ?? '').split(' ').filter(Boolean)) {
    const next = playMove(at.fen, san)!
    at = { fen: next.view.fen, last: next.played.uci }
  }
  return at
}

export function LessonPlayer({ id, onLeave }: { id: string; onLeave: () => void }) {
  const { tell, setSession } = useStore()
  const lesson = lessonById(id)!
  const [at, setAt] = useState(0)
  const [results, setResults] = useState<(boolean | null)[]>([])
  const [puzzles, setPuzzles] = useState<Puzzle[] | null>(lesson.practice ? null : [])
  useEffect(() => {
    const { practice } = lesson
    if (practice) backend.lessonPuzzles(practice.theme, practice.from, practice.count).then(setPuzzles, (e) => { setPuzzles([]); tell(message(e), true) })
  }, [lesson, tell])
  const total = lesson.steps.length + (puzzles?.length ?? lesson.practice?.count ?? 0)
  const next = (clean: boolean | null) => { setResults((r) => (r.length > at ? r : [...r, clean])); setAt(at + 1) }
  const misses = results.filter((r) => r === false).length
  const stars = Math.max(1, 3 - misses)
  const finished = puzzles !== null && at >= total
  useEffect(() => {
    if (!finished) return
    sounds.win()
    backend.recordRun(`lesson:${id}`, stars).catch((e) => tell(message(e), true))
    // Only once, at the end.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finished])
  const top = <><TaskTop name={COURSES.find((c) => c.lessons.includes(lesson))!.name} leave="Leave" onLeave={onLeave} /><Dots results={results} total={total} /></>

  if (finished) {
    const following = LESSONS[LESSONS.indexOf(lesson) + 1]
    const drill = DRILLS.find((d) => d.id === lesson.drill)
    return (
      <div className="page centred">
        <span className="stars" role="img" aria-label={`${stars} of 3 stars`}>{[1, 2, 3].map((n) => <Star key={n} size={44} className={n <= stars ? 'won' : ''} style={{ animationDelay: `${n * 0.13}s` }} />)}</span>
        <h1>{lesson.name}</h1>
        <p className="lead-text">{misses ? 'Lesson finished. Take it again whenever you like; it gets easier each time.' : 'Finished without a single slip.'}</p>
        <div className="row">
          {drill && <button className="btn main big" autoFocus onClick={() => setSession('learn', { kind: 'drill', match: drillMatch(drill) })}>Now play it out</button>}
          {following && <button className={`btn big ${drill ? '' : 'main'}`} autoFocus={!drill} onClick={() => setSession('learn', { kind: 'lesson', id: following.id })}>Next: {following.name}</button>}
          <button className="btn big plain" onClick={onLeave}>All lessons</button>
        </div>
      </div>
    )
  }
  const step = lesson.steps[at]
  if (step) return <OneStep key={at} step={step} name={lesson.name} top={top} last={at + 1 === total && !lesson.drill} onDone={next} />
  const puzzle = puzzles?.[at - lesson.steps.length]
  if (!puzzle) return null
  return <OnePuzzle key={puzzle.code} puzzle={puzzle} theme={lesson.practice!.theme} top={top} next={at + 1 < total ? 'Next' : 'Finish'} onNext={() => next(true)}
    onResult={(ok) => { setResults((r) => [...r, ok]); backend.logPuzzle(puzzle, ok, 'lesson').catch((e) => tell(message(e), true)) }} />
}

function OneStep({ step, name, top, last: final, onDone }: { step: Step; name: string; top: React.ReactNode; last: boolean; onDone: (clean: boolean | null) => void }) {
  const start = useMemo(() => stepStart(step), [step])
  const side: Side = start.fen.split(' ')[1] === 'w' ? 'white' : 'black'
  const [now, setNow] = useState({ ...start, n: 0 })
  const [state, setState] = useState<'yours' | 'wrong' | 'right'>(step.line ? 'yours' : 'right')
  const [said, setSaid] = useState('')
  const [clean, setClean] = useState(true)
  const [hint, setHint] = useState(false)
  const view = viewOf(now.fen)
  const { line } = step
  const theirs = now.n % 2 === 1

  // The other side answers by itself.
  useEffect(() => {
    if (!line || !theirs || state === 'right') return
    const timer = setTimeout(() => {
      const reply = playMove(now.fen, line[now.n]!)!
      soundForMove(reply.played)
      setNow({ fen: reply.view.fen, last: reply.played.uci, n: now.n + 1 })
    }, 480)
    return () => clearTimeout(timer)
  }, [line, theirs, state, now])

  const play = (uci: string) => {
    const tried = playMove(now.fen, uci)
    if (!tried || !line) return
    const { san } = tried.played
    const other = now.n === 0 && step.also?.includes(san)
    soundForMove(tried.played)
    if (san !== line[now.n] && !other) {
      sounds.wrong()
      setClean(false)
      setSaid(step.wrong?.[san] ?? `${san} is not what we are after here. Look again.`)
      return setState('wrong')
    }
    setHint(false)
    setNow({ fen: tried.view.fen, last: uci, n: now.n + 1 })
    if (other || now.n + 1 >= line.length) {
      setTimeout(sounds.right, 130)
      setState('right')
    } else {
      setSaid('Yes. And now?')
      setState('yours')
    }
  }
  const answer = line && !theirs && state !== 'right' ? view.moves.find((m) => m.san === line[now.n]) : undefined
  const shown: Arrow[] = now.n === 0 ? (step.show ?? []).map((s) => ({ from: s.slice(0, 2), to: s.slice(2, 4) || s.slice(0, 2), tone: s.length > 2 ? 'threat' : 'user' })) : []
  if (hint && answer) shown.push({ from: answer.from, to: answer.from, tone: 'user' })
  const solved = Boolean(line) && state === 'right'
  return (
    <PracticeTable fen={now.fen} moves={view.moves} side={side} live={state !== 'right' && !theirs} check={view.check} arrows={shown}
      last={now.last ? { from: now.last.slice(0, 2), to: now.last.slice(2, 4) } : null} onMove={play}
      footer={state === 'right'
        ? <button className="btn main big grow" autoFocus onClick={() => onDone(line ? clean : null)}>{final ? 'Finish' : 'Continue'}</button>
        : <button className="btn grow" disabled={theirs} onClick={() => { setHint(true); setClean(false) }}>Hint</button>}
    >
      {top}
      <h1 className={`task-title ${solved ? 'solved' : line ? state : ''}`} aria-live="polite">{solved ? 'That’s it' : state === 'wrong' ? 'Not quite' : name}</h1>
      <p className="lead-text">{solved ? step.right : state === 'wrong' ? said : now.n > 0 ? said : step.say}</p>
      {(state === 'wrong' || (solved && step.say)) && <p className="quiet">{step.say}</p>}
      {line && state === 'yours' && now.n === 0 && <p className="to-move"><i className={`swatch ${side}`} />{side === 'white' ? 'White' : 'Black'} to play. Your move.</p>}
    </PracticeTable>
  )
}
