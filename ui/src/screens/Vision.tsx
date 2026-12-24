import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Board, type Arrow } from '../board/Board'
import { FILES } from '../board/shapes'
import { backend, message } from '../lib/backend'
import { playMove, viewOf } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import type { MoveInfo, Side } from '../lib/types'
import { attackers, checksIn, knightRoute, loosePieces, SQUARES, type VisionMode } from '../lib/vision'
import { TaskTop } from '../parts/Mistakes'
import { clockText } from '../parts/Players'

export const VISIONS: { mode: VisionMode; name: string; about: string; task: string; seconds: number }[] = [
  { mode: 'loose', name: 'Loose pieces', about: 'Spot every piece that nobody protects.', task: 'Click every piece that nothing protects, on both sides. Pawns and kings do not count.', seconds: 90 },
  { mode: 'checks', name: 'Every check', about: 'Find all the ways to give check.', task: 'Play every move that gives check. The board goes back after each one.', seconds: 90 },
  { mode: 'knight', name: 'Knight journeys', about: 'Take the shortest safe road.', task: 'Bring the knight to the ringed square in as few moves as you can. Stay off squares Black attacks.', seconds: 90 },
  { mode: 'coordinates', name: 'Coordinates', about: 'Know every square without looking.', task: 'Click the square that is named.', seconds: 45 },
]
const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)]!

/** Short timed exercises that train the eye. Each task solved scores a point. */
export function Vision({ mode, onLeave }: { mode: VisionMode; onLeave: () => void }) {
  const { tell } = useStore()
  const about = VISIONS.find((v) => v.mode === mode)!
  const [round, setRound] = useState(0)
  const [state, setState] = useState<'ready' | 'on' | 'over'>('ready')
  const [score, setScore] = useState(0)
  const [best, setBest] = useState<number | null>(null)
  const [fens, setFens] = useState<string[]>([])
  const ends = useRef(0)
  useEffect(() => { backend.bests().then((b) => setBest(b.find((x) => x.mode === `vision:${mode}`)?.best ?? null), () => {}) }, [mode, round])

  // Real positions to look at, a fresh set each round.
  useEffect(() => {
    if (mode !== 'checks' && mode !== 'loose') return
    backend.lessonPuzzles('middlegame', 700 + Math.floor(Math.random() * 400), 20).then((found) => {
      const after = found.map((p) => playMove(p.fen, p.moves[0]!)!.view)
      const fits = after.filter((v) => !v.check).filter((v) => { const n = mode === 'checks' ? checksIn(v).length : loosePieces(v.fen).length; return n > 1 && n < 7 })
      setFens(fits.map((v) => v.fen))
    }, (e) => tell(message(e), true))
  }, [mode, round, tell])

  const [, redraw] = useState(0)
  useEffect(() => {
    if (state !== 'on') return
    const timer = setInterval(() => { if (Date.now() >= ends.current) setState('over'); redraw((n) => n + 1) }, 100)
    return () => clearInterval(timer)
  }, [state])
  useEffect(() => {
    if (state !== 'over') return
    ;(score > (best ?? 0) ? sounds.win : sounds.done)()
    backend.recordRun(`vision:${mode}`, score).catch((e) => tell(message(e), true))
    // Only once, when time runs out.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state])
  const begin = () => {
    setScore(0)
    if (state === 'over') setRound((r) => r + 1)
    ends.current = Date.now() + about.seconds * 1000
    setState('on')
    sounds.start()
  }
  const point = useCallback((n = 1) => setScore((s) => s + n), [])
  const cost = useCallback((seconds: number) => { ends.current -= seconds * 1000 }, [])
  const left = state === 'on' ? Math.max(0, (ends.current - Date.now()) / 1000) : about.seconds
  const panel = (note?: ReactNode) => (
    <aside className="panel">
      <div className="panel-body task">
        <TaskTop name="Board vision" leave="Leave" onLeave={onLeave} />
        <h1 className="task-title">{about.name}</h1>
        <p className="lead-text">{about.task}</p>
        {note}
        <div className="standing">
          <span className="huge">{score}</span>
          <span className="quiet">{best === null ? 'Points' : `Your best is ${best}`}</span>
          <div className={`rush-clock ${left < 10 && state === 'on' ? 'low' : ''}`}>{clockText(left)}</div>
          <div className="progress"><i style={{ width: `${(left / about.seconds) * 100}%` }} /></div>
        </div>
      </div>
    </aside>
  )
  const exercise = { point, cost, panel, on: state === 'on' }
  return (
    <div className="table" key={round}>
      {mode === 'coordinates' ? <Coordinates {...exercise} /> : mode === 'knight' ? <Knight {...exercise} /> : fens.length ? <Spotting {...exercise} mode={mode} fens={fens} /> : panel()}
      {state !== 'on' && (
        <div className="veil"><div className="card">
          <h2>{state === 'over' ? `${score} ${score === 1 ? 'point' : 'points'}` : about.name}</h2>
          <p className="quiet">{state === 'over' ? (!score ? 'It gets easier quickly. Have another go.' : best !== null && score <= best ? `Your best is ${best}.` : 'That is your best so far.') : `${about.task} You have ${about.seconds} seconds.`}</p>
          <button className="btn main big" autoFocus onClick={begin}>{state === 'over' ? 'Go again' : 'Start'}</button>
          <button className="btn plain" onClick={onLeave}>Back to Learn</button>
        </div></div>
      )}
    </div>
  )
}

/** Shown before the clock starts, so nobody gets a head start. */
const EMPTY = '8/8/8/8/8/8/8/8 w - - 0 1'

interface Exercise { point: (n?: number) => void; cost: (seconds: number) => void; panel: (note?: ReactNode) => ReactNode; on: boolean }

function useFlash() {
  const [flash, setFlash] = useState<Arrow | null>(null)
  useEffect(() => {
    if (!flash) return
    const timer = setTimeout(() => setFlash(null), 420)
    return () => clearTimeout(timer)
  }, [flash])
  return [flash, (square: string, tone: Arrow['tone']) => setFlash({ from: square, to: square, tone })] as const
}

function Stage({ children, over }: { children: ReactNode; over?: ReactNode }) {
  return <div className="side-board"><div className="stage" style={{ position: 'relative' }}>{children}{over}</div></div>
}

function Coordinates({ point, cost, panel, on }: Exercise) {
  const { settings } = useStore()
  const [side, setSide] = useState<Side>('white')
  const [asked, setAsked] = useState(() => pick(SQUARES))
  const [flash, show] = useFlash()
  const answer = (square: string) => {
    if (!on) return
    if (square === asked) { sounds.move(); point(); show(square, 'best'); setAsked(pick(SQUARES.filter((s) => s !== asked))) }
    else { sounds.wrong(); cost(2); show(square, 'threat') }
  }
  return (
    <>
      <Stage over={on && <div className="asked" key={asked}>{asked}</div>}>
        <Board fen={EMPTY} orientation={side} moves={[]} movable={null} arrows={flash ? [flash] : []} pieceSet={settings.pieces} coordinates={false} onMove={() => {}} onSquare={answer} />
      </Stage>
      {panel(<><p className="quiet">A wrong square costs two seconds.</p><div className="choice">{(['white', 'black'] as const).map((s) => <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{s === 'white' ? 'White’s side' : 'Black’s side'}</button>)}</div></>)}
    </>
  )
}

/** Finding all checks, or all loose pieces, in real positions. */
function Spotting({ mode, fens, point, cost, panel, on }: Exercise & { mode: VisionMode; fens: string[] }) {
  const { settings } = useStore()
  const [at, setAt] = useState(0)
  const [found, setFound] = useState<string[]>([])
  const [flash, show] = useFlash()
  const view = useMemo(() => viewOf(fens[at % fens.length]!), [fens, at])
  const checks = mode === 'checks'
  const wanted = useMemo(() => (checks ? checksIn(view).map((m) => m.from + m.to) : loosePieces(view.fen)), [checks, view])
  const side: Side = view.whiteToMove ? 'white' : 'black'
  const hit = (what: string, square: string) => {
    if (!on || found.includes(what)) return
    if (!wanted.includes(what)) { sounds.wrong(); cost(3); return show(square, 'threat') }
    const all = [...found, what]
    point()
    if (all.length === wanted.length) {
      sounds.right()
      setFound(all)
      setTimeout(() => { setFound([]); setAt((n) => n + 1) }, 420)
    } else setFound(all)
  }
  const marks: Arrow[] = [...found.map((f) => ({ from: f.slice(0, 2), to: f.slice(2, 4) || f.slice(0, 2), tone: 'best' as const })), ...(flash ? [flash] : [])]
  return (
    <>
      <Stage>
        <Board key={at} fen={on ? view.fen : EMPTY} orientation={side} moves={checks && on ? view.moves : []} movable={checks && on ? side : null} check={view.check} arrows={marks} pieceSet={settings.pieces} coordinates={settings.coordinates}
          onMove={(uci) => { const m = view.moves.find((x) => x.uci === uci)!; soundForMove(m); hit(m.from + m.to, m.to) }} onSquare={checks ? undefined : (s) => { sounds.move(); hit(s, s) }} />
      </Stage>
      {panel(<>
        {on && <p className="found-count"><strong>{found.length} of {wanted.length}</strong> found</p>}
        {checks && on && <p className="to-move"><i className={`swatch ${side}`} />{side === 'white' ? 'White' : 'Black'} to play</p>}
        <div><button className="btn" disabled={!on} onClick={() => { cost(5); setFound([]); setAt(at + 1) }}>Skip, five seconds</button></div>
      </>)}
    </>
  )
}

function journey() {
  for (;;) {
    const [knight, target, a, b] = [...SQUARES].sort(() => Math.random() - 0.5) as [string, string, string, string]
    const pieces = new Map([[a, pick(['r', 'b', 'q'])], [b, pick(['r', 'b', 'n'])], [knight, 'N']])
    const rows = [8, 7, 6, 5, 4, 3, 2, 1].map((r) => [...FILES].map((f) => pieces.get(f + r) ?? '1').join('').replace(/1+/g, (e) => String(e.length)))
    const fen = `${rows.join('/')} w - - 0 1`
    // The knight itself blocks lines only while it stands there, so squares are judged without it.
    const without = fen.replace('N', '1')
    const closed = new Set(SQUARES.filter((s) => s === a || s === b || attackers(without, s, 'b').length))
    if (closed.has(knight) || closed.has(target)) continue
    const route = knightRoute(knight, target, closed)
    if (route && route.length >= 2 && route.length <= 5) return { fen, knight, target, closed, shortest: route.length }
  }
}

function Knight({ point, cost, panel, on }: Exercise) {
  const { settings } = useStore()
  const [task, setTask] = useState(journey)
  const [at, setAt] = useState(task.knight)
  const [steps, setSteps] = useState(0)
  const [note, setNote] = useState('')
  const [flash, show] = useFlash()
  const fen = useMemo(() => {
    const cells = task.fen.split(' ')[0]!.split('/').map((row) => row.replace(/\d/g, (n) => '1'.repeat(Number(n))).replace('N', '1').split(''))
    cells[8 - Number(at[1])]![FILES.indexOf(at[0]!)] = 'N'
    return `${cells.map((row) => row.join('')).join('/')} w - - 0 1`
  }, [task, at])
  const moves: MoveInfo[] = SQUARES.filter((s) => { const [x, y] = [Math.abs(s.charCodeAt(0) - at.charCodeAt(0)), Math.abs(+s[1]! - +at[1]!)]; return x * y === 2 })
    .map((to) => ({ uci: at + to, san: `N${to}`, from: at, to, promotion: null, capture: false, check: false, castle: false }))
  const fresh = () => { const next = journey(); setTask(next); setAt(next.knight); setSteps(0) }
  const go = (uci: string) => {
    if (!on) return
    const to = uci.slice(2, 4)
    if (task.closed.has(to)) { sounds.wrong(); cost(3); show(to, 'threat'); return setNote(`${to} is attacked.`) }
    sounds.move()
    if (to !== task.target) { setAt(to); setNote(''); return setSteps(steps + 1) }
    const short = steps + 1 === task.shortest
    point(short ? 2 : 1)
    sounds.right()
    setNote(short ? 'The shortest road. Two points.' : `One point. It could be done in ${task.shortest}.`)
    fresh()
  }
  return (
    <>
      <Stage>
        <Board fen={on ? fen : EMPTY} orientation="white" moves={on ? moves : []} movable={on ? 'white' : null} arrows={on ? [{ from: task.target, to: task.target, tone: 'user' }, ...(flash ? [flash] : [])] : []} pieceSet={settings.pieces} coordinates={settings.coordinates} onMove={go} />
      </Stage>
      {panel(<><p className="found-count"><strong>{steps}</strong> {steps === 1 ? 'move' : 'moves'} so far</p><p className="quiet">{note || 'The shortest road earns two points.'}</p></>)}
    </>
  )
}
