import { Flame, Lightbulb } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { BOTS, CLOCKS } from '../lib/bots'
import { DRILLS, type Drill } from '../lib/drills'
import { asGood } from '../lib/judge'
import type { MatchSetup } from '../lib/match'
import { playMove, viewOf } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import { SKILL_GROUPS, skill } from '../lib/themes'
import { addLine, newTree } from '../lib/tree'
import type { Card, CardCounts, CardKind, Practice, Puzzle, Side } from '../lib/types'
import { usePuzzle } from '../lib/usePuzzle'
import { PracticeTable } from '../parts/PuzzleTable'
import { Match } from './Play'
import { prepareLine, Repertoire } from './Repertoire'

export type Session = { kind: 'puzzles'; theme: string | null } | { kind: 'cards'; cards: CardKind } | { kind: 'repertoire' } | { kind: 'drill'; match: MatchSetup }

/** Below this much uncertainty a rating means something. */
const SETTLED = 110
/** Short enough to finish in one sitting. */
const SESSION = 10

const drillMatch = (drill: Drill): MatchSetup => ({
  bot: { ...BOTS.at(-1)! }, side: drill.side, tree: newTree(drill.fen), clock: CLOCKS[0]!, started: Date.now(), drill,
})

export function Train() {
  const { practice: session, setPractice: setSession } = useStore()
  const leave = () => setSession(null)
  if (session?.kind === 'puzzles') return <Puzzles key={session.theme} theme={session.theme} onLeave={leave} />
  if (session?.kind === 'cards') return <Cards key={session.cards} kind={session.cards} onLeave={leave} />
  if (session?.kind === 'repertoire') return <Repertoire onLeave={leave} onPractise={() => setSession({ kind: 'cards', cards: 'opening' })} />
  if (session?.kind === 'drill') {
    const { match } = session
    return <Match key={match.started} match={match} onLeave={leave} onAgain={() => setSession({ kind: 'drill', match: drillMatch(match.drill!) })} />
  }
  return <Menu onStart={setSession} />
}

function Menu({ onStart }: { onStart: (s: Session) => void }) {
  const { tell } = useStore()
  const [practice, setPractice] = useState<Practice | null>(null)
  const [mistakes, setMistakes] = useState<CardCounts | null>(null)
  const [openings, setOpenings] = useState<CardCounts | null>(null)
  useEffect(() => {
    Promise.all([backend.practice(), backend.cardCounts('mistake'), backend.cardCounts('opening')])
      .then(([p, m, o]) => { setPractice(p); setMistakes(m); setOpenings(o) }, (e) => tell(message(e), true))
  }, [tell])
  if (!practice || !mistakes || !openings) return null
  const record = new Map(practice.themes.map(([id, solved, all]) => [id, { solved, all }]))
  // The weakest theme with enough attempts to mean something.
  const weakest = practice.themes.filter(([id, , all]) => all >= 6 && skill(id)).sort((a, b) => a[1] / a[2] - b[1] / b[2])[0]
  const settled = practice.rating.deviation < SETTLED
  return (
    <div className="page">
      <header>
        <div>
          <h1>Train</h1>
          <p>{practice.attempted
            ? `Your puzzle rating is ${settled ? '' : 'about '}${Math.round(practice.rating.rating)}. ${practice.today ? `${practice.today} solved or tried today.` : 'Nothing yet today.'}`
            : 'Puzzles adjust to you as you go, so the first few settle your level.'}</p>
        </div>
        {practice.streak > 1 && <span className="streak"><Flame size={18} />{practice.streak} days in a row</span>}
      </header>
      <div className="paths">
        <button className="path lead" onClick={() => onStart({ kind: 'puzzles', theme: null })}>
          <h2>Puzzles</h2>
          <p>A mix of everything, at your level.</p>
          <span className="btn main">Solve puzzles</span>
        </button>
        <button className="path" disabled={!mistakes.due} onClick={() => onStart({ kind: 'cards', cards: 'mistake' })}>
          <h2>Your mistakes</h2>
          <p>{mistakes.total ? (mistakes.due ? `${mistakes.due} ready to try again.` : 'All done for today. They come back when you are about to forget.') : 'Review a game and the moves that went wrong appear here.'}</p>
          {mistakes.total > 0 && <Meter part={mistakes.learned} whole={mistakes.total} label={`${mistakes.learned} of ${mistakes.total} fixed for good`} />}
        </button>
        <button className="path" onClick={() => (openings.total ? onStart({ kind: 'repertoire' }) : prepareLine())}>
          <h2>Your openings</h2>
          <p>{openings.total ? (openings.due ? `${openings.due} positions to recall.` : 'All recalled for today.') : 'Play a line on the board and add it to your repertoire.'}</p>
          {openings.total > 0 && <Meter part={openings.learned} whole={openings.total} label={`${openings.learned} of ${openings.total} known by heart`} />}
        </button>
      </div>
      {weakest && (
        <div className="row"><p className="grow">You find <strong>{skill(weakest[0])!.name.toLowerCase()}</strong> hardest so far, with {weakest[1]} of {weakest[2]} solved.</p>
          <button className="btn" onClick={() => onStart({ kind: 'puzzles', theme: weakest[0] })}>Practise them</button></div>
      )}
      {SKILL_GROUPS.map((g) => (
        <section key={g.name}>
          <h2 style={{ marginBottom: 10 }}>{g.name}</h2>
          <div className="skills">
            {g.skills.map((s) => {
              const r = record.get(s.id)
              return (
                <button key={s.id} onClick={() => onStart({ kind: 'puzzles', theme: s.id })}>
                  <strong>{s.name}</strong><span className="tally-text">{r ? `${r.solved} of ${r.all}` : ''}</span>
                  <p>{s.about}</p>
                </button>
              )
            })}
          </div>
        </section>
      ))}
      <section>
        <h2>Play out an ending</h2>
        <p className="quiet" style={{ margin: '4px 0 12px' }}>Against perfect defence. If you let the result slip, you are told straight away.</p>
        <div className="skills">
          {DRILLS.map((d) => (
            <button key={d.id} onClick={() => onStart({ kind: 'drill', match: drillMatch(d) })}>
              <strong>{d.name}</strong><span className="tally-text">{d.goal === 'win' ? 'Win' : 'Draw'}</span>
              <p>{d.lesson.split('. ')[0]!.replace(/\.$/, '')}.</p>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}

const Meter = ({ part, whole, label }: { part: number; whole: number; label: string }) => (
  <span className="meter"><i className="progress"><i style={{ width: `${(part / whole) * 100}%` }} /></i><small>{label}</small></span>
)

function Puzzles({ theme, onLeave }: { theme: string | null; onLeave: () => void }) {
  const { tell } = useStore()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [rating, setRating] = useState<Practice['rating'] | null>(null)
  const [run, setRun] = useState<boolean[]>([])
  const load = useCallback(() => {
    backend.nextPuzzle(theme).then((p) => (p ? setPuzzle(p) : tell('There are no more puzzles on this theme for now.')), (e) => tell(message(e), true))
  }, [theme, tell])
  useEffect(load, [load])
  useEffect(() => { backend.practice().then((p) => setRating(p.rating), () => {}) }, [])
  if (!puzzle) return null
  return <OnePuzzle key={puzzle.code} puzzle={puzzle} theme={theme} rating={rating} run={run} onNext={load} onLeave={onLeave}
    onResult={(solved) => {
      setRun((r) => [...r, solved])
      backend.answerPuzzle(puzzle, solved).then(setRating, (e) => tell(message(e), true))
    }} />
}

function OnePuzzle({ puzzle, theme, rating, run, onNext, onLeave, onResult }: {
  puzzle: Puzzle; theme: string | null; rating: Practice['rating'] | null; run: boolean[]
  onNext: () => void; onLeave: () => void; onResult: (solved: boolean) => void
}) {
  const [before] = useState(rating)
  const [clean, setClean] = useState<boolean | null>(null)
  const p = usePuzzle(puzzle.fen, puzzle.moves, (solved) => { setClean(solved); onResult(solved) })
  const side: Side = puzzle.fen.split(' ')[1] === 'w' ? 'black' : 'white'
  const done = p.state === 'solved' || p.state === 'shown'
  const openTree = useStore((s) => s.openTree)
  const lesson = theme && skill(theme)
  const change = clean !== null && rating !== null && before !== null ? Math.round(rating.rating) - Math.round(before.rating) : 0
  const settling = rating !== null && rating.deviation >= SETTLED
  const [title, text] = {
    watch: [`${side === 'white' ? 'White' : 'Black'} to play`, 'Find the best move.'],
    yours: [`${side === 'white' ? 'White' : 'Black'} to play`, p.played > 1 ? 'Good. Keep going.' : 'Find the best move.'],
    wrong: ['Not that one', 'Look at every check and capture, then ask what they would answer.'],
    solved: [clean ? 'Solved' : 'That is the idea', clean ? 'You found it without help.' : 'It will not count this time, but now you have seen it.'],
    shown: ['Here is how it goes', 'Choose Analyse to step through it at your own pace.'],
  }[p.state] as [string, string]
  return (
    <PracticeTable fen={p.fen} moves={p.view.moves} side={side} live={p.state === 'yours' || p.state === 'wrong'} last={p.last} check={p.view.check}
      arrows={p.hint ? [{ from: p.hint, to: p.hint, tone: 'user' }] : []} onMove={p.play}
      footer={done
        ? <><button className="btn main big grow" autoFocus onClick={onNext}>Next puzzle</button>
            <button className="btn big" onClick={() => openTree(addLine(newTree(puzzle.fen), 0, puzzle.moves).tree, 1)}>Analyse</button></>
        : <><button className="btn grow" disabled={p.state === 'watch'} onClick={p.help}><Lightbulb size={17} />Hint</button>
            <button className="btn grow" disabled={p.state === 'watch'} onClick={p.reveal}>Show solution</button></>}
    >
      <div className="row"><h3 className="grow quiet">{lesson ? lesson.name : 'Puzzles'}</h3><button className="btn plain" onClick={onLeave}>Finish</button></div>
      <h1 className={`task-title ${p.state}`} aria-live="polite">{title}</h1>
      <p className="lead-text">{text}</p>
      {lesson && !done && <p className="quiet">{lesson.about}</p>}
      {done && (
        <div className="found">
          <p>Puzzle rated {puzzle.rating}</p>
          {puzzle.themes.map(skill).filter((s) => s !== undefined).map((s) => <p key={s.id}><strong>{s.name}.</strong> <span className="quiet">{s.about}</span></p>)}
        </div>
      )}
      <div className="standing">
        {rating !== null && <span className="number">{settling && '~'}{Math.round(rating.rating)}{change !== 0 && !settling && <small className={change > 0 ? 'up' : 'down'}>{change > 0 ? '+' : '−'}{Math.abs(change)}</small>}</span>}
        <span className="quiet">{settling ? 'Finding your level' : 'Your puzzle rating'}</span>
        <span className="run" aria-label={`${run.filter(Boolean).length} of ${run.length} solved this time`}>{run.slice(-14).map((r, i) => <i key={i} className={r ? 'yes' : 'no'}>{r ? '✓' : '×'}</i>)}</span>
      </div>
    </PracticeTable>
  )
}

function Cards({ kind, onLeave }: { kind: CardKind; onLeave: () => void }) {
  const { tell } = useStore()
  const [cards, setCards] = useState<Card[] | null>(null)
  const [i, setI] = useState(0)
  const [right, setRight] = useState(0)
  const [waiting, setWaiting] = useState(0)
  const [round, setRound] = useState(0)
  useEffect(() => { backend.cards(kind, true).then((due) => { setWaiting(Math.max(0, due.length - SESSION)); setCards(due.slice(0, SESSION)) }, (e) => tell(message(e), true)) }, [kind, tell, round])
  if (!cards) return null
  const card = cards[i]
  if (!card) {
    return (
      <div className="page" style={{ maxWidth: 560, paddingTop: '18vh' }}>
        <header><div><h1>{!cards.length ? 'Nothing due today' : waiting ? 'Good session' : 'Done for today'}</h1><p>{cards.length ? `${right} of ${cards.length} right first time. The others come back tomorrow, and the rest after a longer gap.` : 'Come back tomorrow.'}</p></div></header>
        <div className="row">{waiting > 0 && <button className="btn main big" onClick={() => { setCards(null); setI(0); setRight(0); setRound(round + 1) }}>Keep going, {waiting} more</button>}<button className={`btn big ${waiting ? '' : 'main'}`} onClick={onLeave}>Back to training</button></div>
      </div>
    )
  }
  return <OneCard key={card.id} card={card} kind={kind} left={cards.length - i} onLeave={onLeave}
    onDone={(ok) => { if (ok) setRight(right + 1); setI(i + 1) }} />
}

function OneCard({ card, kind, left, onDone, onLeave }: { card: Card; kind: CardKind; left: number; onDone: (ok: boolean) => void; onLeave: () => void }) {
  const { tell, openGame } = useStore()
  const [state, setState] = useState<'yours' | 'checking' | 'right' | 'wrong'>('yours')
  const [first, setFirst] = useState<boolean | null>(null)
  const [fen, setFen] = useState(card.fen)
  const [tried, setTried] = useState('')
  const view = viewOf(fen, card.chess960)
  const finish = (ok: boolean) => {
    ;(ok ? sounds.right : sounds.wrong)()
    setState(ok ? 'right' : 'wrong')
    if (first !== null) return
    setFirst(ok)
    backend.answerCard(card.id, ok).catch((e) => tell(message(e), true))
  }
  const play = async (uci: string) => {
    const next = playMove(card.fen, uci, card.chess960)
    if (!next) return
    soundForMove(next.played)
    setTried(next.played.san)
    if (uci === card.answerUci) { setFen(next.view.fen); return finish(true) }
    if (kind === 'opening' || card.winBefore === null) return finish(false)
    setState('checking')
    try {
      const ok = await asGood(card.fen, uci, card.winBefore, card.chess960)
      if (ok) setFen(next.view.fen)
      finish(ok)
    } catch (e) {
      tell(message(e), true)
      setState('yours')
    }
  }
  const reveal = () => {
    finish(false)
    setFen(playMove(card.fen, card.answerUci, card.chess960)?.view.fen ?? card.fen)
    setState('right')
    setTried(card.answerSan)
  }
  const last = card.line.at(-1)
  const opening = kind === 'opening'
  const [title, text] = {
    yours: opening ? ['What do you play here?', card.note] : ['Find a better move', `In your game you played ${card.playedSan}. ${card.note}`],
    checking: [`Checking ${tried}…`, 'Comparing it with the best move.'],
    right: [first ? `${tried} is right` : `The move is ${tried}`, opening ? card.note : tried !== card.answerSan ? `Just as good as ${card.answerSan}.` : card.idea || (first ? 'Exactly the move the engine prefers.' : 'It keeps your chances where they were.')],
    wrong: [`${tried} is not it`, opening ? 'That is not the move in your repertoire.' : 'It still gives too much away.'],
  }[state] as [string, string]
  return (
    <PracticeTable fen={fen} moves={view.moves} side={card.side} live={state === 'yours' || state === 'wrong'} check={view.check}
      last={last && fen === card.fen ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null} onMove={(u) => void play(u)}
      footer={state === 'right'
        ? <><button className="btn main big grow" autoFocus onClick={() => onDone(first === true)}>{left > 1 ? 'Next' : 'Finish'}</button>
            {card.gameId !== null && <button className="btn big" onClick={() => void openGame(card.gameId!)}>Open the game</button>}</>
        : <button className="btn grow" disabled={state === 'checking'} onClick={reveal}>Show the answer</button>}
    >
      <div className="row"><h3 className="grow quiet">{opening ? 'Your openings' : 'Your mistakes'}</h3><button className="btn plain" onClick={onLeave}>Finish</button></div>
      <h1 className={`task-title ${state}`} aria-live="polite">{title}</h1>
      <p className="lead-text">{text}</p>
      <p className="quiet">{left} to go</p>
    </PracticeTable>
  )
}
