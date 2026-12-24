import { RotateCcw, Zap } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { playMove } from '../lib/rules'
import type { Sessions } from '../lib/sessions'
import { useStore } from '../lib/store'
import { MATES, SKILL_GROUPS, skill } from '../lib/themes'
import type { Best, Card, CardCounts, Practice, Puzzle } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { Dots } from '../parts/Dots'
import { Grain } from '../parts/Logo'
import { Mistakes, TaskTop } from '../parts/Mistakes'
import { OnePuzzle, solverOf } from '../parts/OnePuzzle'
import { SkillTile } from '../parts/Skill'
import { RUSHES, Rush } from './Rush'

/** Below this much uncertainty a rating means something. */
const SETTLED = 110

export function Puzzles() {
  const session = useStore((s) => s.sessions.puzzles)
  const setSession = useStore((s) => s.setSession)
  const start = (s: Sessions['puzzles'] | null) => setSession('puzzles', s)
  const leave = () => start(null)
  if (session?.kind === 'puzzles') return <Solving key={session.theme} theme={session.theme} first={session.first ?? null} onLeave={leave} />
  if (session?.kind === 'mistakes') return <Mistakes onLeave={leave} />
  if (session?.kind === 'missed') return <Missed onLeave={leave} />
  if (session?.kind === 'rush') return <Rush key={session.started} mode={session.mode} onLeave={leave} onAgain={() => start({ ...session, started: Date.now() })} />
  return <Hub onStart={start} />
}

function Hub({ onStart }: { onStart: (s: Sessions['puzzles']) => void }) {
  const { tell } = useStore()
  const [data, setData] = useState<{ practice: Practice; mistakes: CardCounts; next: Puzzle | null; card: Card | null; missed: Puzzle | null; bests: Best[] } | null>(null)
  useEffect(() => {
    Promise.all([backend.practice(), backend.cardCounts('mistake'), backend.nextPuzzle(null), backend.cards('mistake', true), backend.missedPuzzles(1), backend.bests()])
      .then(([practice, mistakes, next, cards, missed, bests]) => setData({ practice, mistakes, next, card: cards[0] ?? null, missed: missed[0] ?? null, bests }), (e) => tell(message(e), true))
  }, [tell])
  if (!data) return null
  const { practice, mistakes, next, card, missed, bests } = data
  const record = new Map(practice.themes.map(([id, solved, all]) => [id, { solved, all }]))
  // The weakest theme with enough attempts to mean something.
  const weakest = practice.themes.filter(([id, , all]) => all >= 6 && skill(id)).sort((a, b) => a[1] / a[2] - b[1] / b[2])[0]
  const settled = practice.rating.deviation < SETTLED
  const at = (p: Puzzle) => playMove(p.fen, p.moves[0]!)!.view.fen
  const theme = (id: string) => () => onStart({ kind: 'puzzles', theme: id })
  return (
    <div className="page">
      <header>
        <div><h1>Puzzles</h1><p>{practice.attempted ? `${practice.solved} solved so far${practice.today ? `, ${practice.today} tried today` : ''}.` : 'They adjust to you as you go. The first few settle your level.'}</p></div>
        <div className="stand">
          {practice.streak > 1 && <span className="streak"><Grain size={18} />{practice.streak} days in a row</span>}
          <span className="figure"><strong>{settled ? '' : '~'}{Math.round(practice.rating.rating)}</strong><small>Your puzzle rating</small></span>
        </div>
      </header>
      <div className="lead-row">
        <button className="feature" onClick={() => onStart({ kind: 'puzzles', theme: null, first: next })}>
          {next && <Diagram fen={at(next)} side={solverOf(next)} last={next.moves[0]} />}
          <span className="feature-text"><h2>{next ? `${solverOf(next) === 'white' ? 'White' : 'Black'} to play` : 'Puzzles'}</h2><p>A mix of everything, at your level. This one is next.</p><span className="btn main big">Solve puzzles</span></span>
        </button>
        <div className="feature upright">
          <h2><Zap size={20} />Rush</h2>
          <p>They start easy and keep getting harder. Three misses and it is over.</p>
          <div className="modes">{RUSHES.map((r) => {
            const best = bests.find((b) => b.mode === r.mode)
            return <button key={r.mode} className="mode" onClick={() => onStart({ kind: 'rush', mode: r.mode, started: Date.now() })}><strong>{r.name}</strong><small>{best ? `Best ${best.best}` : 'No score yet'}</small></button>
          })}</div>
        </div>
      </div>
      <div className="pair">
        <button className="strip" disabled={!mistakes.due} onClick={() => onStart({ kind: 'mistakes' })}>
          {card ? <Diagram fen={card.fen} side={card.side} last={card.line.at(-1)} /> : <span className="strip-icon"><RotateCcw size={24} /></span>}
          <span><h3>Your own mistakes</h3><p>{mistakes.total ? (mistakes.due ? `${mistakes.due} positions from your games to play better this time.` : 'All done for today. They come back when you are about to forget.') : 'Review a game, and the moves that went wrong wait for you here.'}</p>
            {mistakes.total > 0 && <small>{mistakes.learned} of {mistakes.total} fixed for good</small>}</span>
        </button>
        <button className="strip" disabled={!practice.waiting} onClick={() => onStart({ kind: 'missed' })}>
          {missed ? <Diagram fen={at(missed)} side={solverOf(missed)} last={missed.moves[0]} /> : <span className="strip-icon"><RotateCcw size={24} /></span>}
          <span><h3>Puzzles you missed</h3><p>{practice.waiting ? `${practice.waiting} to try again. They leave the list once you solve them.` : 'Nothing here. Puzzles you miss wait here until you solve them.'}</p></span>
        </button>
      </div>
      {weakest && (
        <div className="callout"><p className="grow">You find <strong>{skill(weakest[0])!.name.toLowerCase()}</strong> hardest so far, with {weakest[1]} of {weakest[2]} solved.</p>
          <button className="btn" onClick={theme(weakest[0])}>Practise them</button></div>
      )}
      {[...SKILL_GROUPS, { name: 'Checkmates to know by sight', skills: MATES }].map((g) => (
        <section key={g.name}>
          <h2>{g.name}</h2>
          <div className="tiles">{g.skills.map((s) => <SkillTile key={s.id} skill={s} {...record.get(s.id)} onPick={theme(s.id)} />)}</div>
        </section>
      ))}
    </div>
  )
}

function Solving({ theme, first, onLeave }: { theme: string | null; first: Puzzle | null; onLeave: () => void }) {
  const { tell, setSession } = useStore()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(first)
  const [rating, setRating] = useState<Practice['rating'] | null>(null)
  const [change, setChange] = useState(0)
  const [run, setRun] = useState<boolean[]>([])
  const load = useCallback(() => {
    setChange(0)
    backend.nextPuzzle(theme).then((p) => (p ? setPuzzle(p) : tell('There are no more puzzles on this theme for now.')), (e) => tell(message(e), true))
  }, [theme, tell])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!puzzle) load() }, [])
  useEffect(() => { backend.practice().then((p) => setRating(p.rating), () => {}) }, [])
  if (!puzzle) return null
  const settling = rating !== null && rating.deviation >= SETTLED
  return (
    <OnePuzzle key={puzzle.code} puzzle={puzzle} theme={theme} onNext={load}
      onResult={(solved) => {
        setRun((r) => [...r, solved])
        // Coming back to this screen later must not offer the same puzzle again.
        setSession('puzzles', { kind: 'puzzles', theme })
        backend.answerPuzzle(puzzle, solved).then((next) => { if (rating) setChange(Math.round(next.rating) - Math.round(rating.rating)); setRating(next) }, (e) => tell(message(e), true))
      }}
      top={<TaskTop name={(theme && skill(theme)?.name) || 'Puzzles'} onLeave={onLeave} />}
      bottom={
        <div className="standing">
          {rating !== null && <span className="number">{settling && '~'}{Math.round(rating.rating)}{change !== 0 && !settling && <small className={change > 0 ? 'up' : 'down'}>{change > 0 ? '+' : '−'}{Math.abs(change)}</small>}</span>}
          <span className="quiet">{settling ? 'Finding your level' : 'Your puzzle rating'}</span>
          <span className="run" aria-label={`${run.filter(Boolean).length} of ${run.length} solved this time`}>{run.slice(-14).map((r, i) => <i key={i} className={r ? 'yes' : 'no'}>{r ? '✓' : '×'}</i>)}</span>
        </div>
      } />
  )
}

/** Puzzles that went wrong, once more. They do not change the rating. */
function Missed({ onLeave }: { onLeave: () => void }) {
  const { tell } = useStore()
  const [queue, setQueue] = useState<Puzzle[] | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [at, setAt] = useState(0)
  useEffect(() => { backend.missedPuzzles(10).then(setQueue, (e) => tell(message(e), true)) }, [tell])
  if (!queue) return null
  const puzzle = queue[at]
  if (!puzzle) {
    return (
      <div className="page centred">
        <h1>{queue.length ? `${results.filter(Boolean).length} of ${queue.length} solved` : 'Nothing missed'}</h1>
        <p className="lead-text">{results.includes(false) ? 'The others stay on your list for another day.' : 'Your list is clear for now.'}</p>
        <div><button className="btn main big" autoFocus onClick={onLeave}>Back to puzzles</button></div>
      </div>
    )
  }
  return <OnePuzzle key={puzzle.code} puzzle={puzzle} next={at + 1 < queue.length ? 'Next puzzle' : 'Finish'} onNext={() => setAt(at + 1)}
    onResult={(ok) => { setResults([...results, ok]); backend.logPuzzle(puzzle, ok, 'missed').catch((e) => tell(message(e), true)) }}
    top={<><TaskTop name="Puzzles you missed" onLeave={onLeave} /><Dots results={results} total={queue.length} /></>} />
}
