import { BookPlus, Swords, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { backend, message } from '../lib/backend'
import { PACKS, type Pack } from '../lib/packs'
import { dueLines, linesOf, movesOf, replacedBy, written, type PreparedLine } from '../lib/repertoire'
import { playMove, START_FEN, viewOf } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import { addLine, newTree } from '../lib/tree'
import type { Card, Gap, Side } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { TaskTop } from '../parts/Mistakes'
import { PracticeTable } from '../parts/PracticeTable'

/** Opens the board ready for a line to be prepared or continued. */
export function prepareLine(side: Side = 'white', moves: string[] = []) {
  const { openTree, tell } = useStore.getState()
  openTree(addLine(newTree(), 0, moves).tree, undefined, { orientation: side, tab: 'openings' })
  tell(moves.length ? 'Play your answer, then choose “Add to repertoire”.' : 'Play the line for both sides, then choose “Add to repertoire”.')
}

const endOfLine = (moves: string[]) => {
  const { tree, id } = addLine(newTree(), 0, moves)
  return { fen: tree.nodes[id]!.fen, last: tree.nodes[id]!.uci }
}
const IDEAS = new Map(PACKS.flatMap((p) => p.lines).map((l) => [l.name, l.idea]))

export function Openings() {
  const session = useStore((s) => s.sessions.openings)
  const setSession = useStore((s) => s.setSession)
  const { tell, libraryVersion } = useStore()
  const [cards, setCards] = useState<Card[] | null>(null)
  const load = useCallback(() => { backend.cards('opening', false).then(setCards, (e) => tell(message(e), true)) }, [tell])
  useEffect(load, [load, libraryVersion])
  if (!cards) return null
  if (session) {
    const lines = session.kind === 'due' ? undefined : linesOf(cards).filter((l) => l.side === session.side && l.moves.join() === session.moves.join())
    return <Run key={JSON.stringify(session)} cards={cards} only={lines} onLeave={() => { setSession('openings', null); load() }} />
  }
  return <Hub cards={cards} reload={load} />
}

function Hub({ cards, reload }: { cards: Card[]; reload: () => void }) {
  const { tell, leaving, removeSoon, setSession, prepare } = useStore()
  const [gaps, setGaps] = useState<{ side: Side; gap: Gap }[]>([])
  const [asking, setAsking] = useState<{ pack: Pack; lost: PreparedLine[] } | null>(null)
  const today = backend.today()
  useEffect(() => {
    Promise.all((['white', 'black'] as const).map((side) => backend.gaps(side).then((all) => all.slice(0, 4).map((gap) => ({ side, gap })))))
      .then((found) => setGaps(found.flat().sort((a, b) => b.gap.games - a.gap.games)), (e) => tell(message(e), true))
  }, [cards, tell])
  const key = (l: PreparedLine) => `line ${l.side} ${l.moves.join(' ')}`
  const lines = useMemo(() => linesOf(cards), [cards]).filter((l) => !leaving.includes(key(l)))
  const due = cards.filter((c) => c.schedule.dueDay <= today).length
  const first = useMemo(() => dueLines(cards, today)[0], [cards, today])
  const names = new Set(cards.map((c) => c.note))
  const has = (p: Pack) => p.lines.filter((l) => names.has(l.name)).length

  const add = async (pack: Pack, sure = false) => {
    const moves = pack.lines.map((l) => movesOf(l.moves))
    const lost = replacedBy(cards, pack.side, moves)
    if (lost.length && !sure) return setAsking({ pack, lost })
    setAsking(null)
    try {
      // The moves are kept even where another line already covers them, so this order gives each its own name.
      for (const [i, line] of pack.lines.entries()) await backend.addLine(pack.side, moves[i]!, line.name)
      reload()
      tell(`${pack.name} is in your repertoire.`)
    } catch (e) {
      tell(message(e), true)
    }
  }
  const play = (title: string, side: Side, some: PreparedLine[]) => prepare({ book: { kind: 'lines', title, lines: some.map((l) => l.moves) }, side })
  const learn = (l: PreparedLine) => setSession('openings', { kind: 'line', side: l.side, moves: l.moves, name: l.name })
  const shelf = (title: string, about: string, packs: Pack[]) => (
    <section key={title}>
      <div className="section-top"><h2>{title}</h2><p>{about}</p></div>
      <div className="packs">
        {packs.map((p) => {
          const main = endOfLine(movesOf(p.lines[0]!.moves))
          const mine = has(p)
          return (
            <article key={p.id} className="pack">
              <Diagram fen={main.fen} side={p.side} last={main.last} />
              <div><h3>{p.name}</h3><p>{p.about}</p>
                <small>{p.lines.length} lines</small>
                {mine >= p.lines.length - 1 ? <span className="owned">In your repertoire</span> : <button className="btn" onClick={() => void add(p)}><BookPlus size={16} />{mine ? 'Add the rest' : 'Learn this'}</button>}</div>
            </article>
          )
        })}
      </div>
    </section>
  )
  return (
    <div className="page">
      <header>
        <div><h1>Openings</h1><p>{cards.length ? (due ? 'Recall the moves just before you would forget them, and they stay with you.' : 'You have recalled everything due today.') : 'Choose an opening for each side. You learn it by playing it, a few lines a day.'}</p></div>
      </header>
      {first && (
        <button className="feature" onClick={() => setSession('openings', { kind: 'due' })}>
          <Diagram {...endOfLine(first.moves)} side={first.side} />
          <span className="feature-text"><p>As {first.side === 'white' ? 'White' : 'Black'}</p><h2>{first.name}</h2><p>{IDEAS.get(first.name) ?? 'Your own preparation.'}</p>
            <span className="btn main big">Practise {due} {due === 1 ? 'position' : 'positions'}</span></span>
        </button>
      )}
      {gaps.length > 0 && (
        <section>
          <div className="section-top"><h2>You keep meeting these</h2><p>Moves from your own games that you have no answer prepared for.</p></div>
          <div className="tiles">
            {gaps.slice(0, 5).map(({ side, gap }) => {
              const end = endOfLine(gap.line)
              return (
                <button key={side + gap.line.join()} className="tile" onClick={() => prepareLine(side, gap.line)}>
                  <Diagram fen={end.fen} side={side} last={end.last} />
                  <strong>{Math.ceil(gap.line.length / 2)}{gap.line.length % 2 ? '. ' : '... '}{gap.san}</strong>
                  <small>{gap.games} games, as {side === 'white' ? 'White' : 'Black'}</small>
                </button>
              )
            })}
          </div>
        </section>
      )}
      {(['white', 'black'] as const).map((side) => {
        const mine = lines.filter((l) => l.side === side)
        if (!cards.length) return null
        return (
          <section key={side}>
            <div className="section-top"><h2>Your lines as {side === 'white' ? 'White' : 'Black'}</h2><span className="row">{mine.length > 0 && <button className="btn" title="The bot plays into these lines, and you answer from memory" onClick={() => play(`Your lines as ${side === 'white' ? 'White' : 'Black'}`, side, mine)}><Swords size={16} />Try them against a bot</button>}<button className="btn" onClick={() => prepareLine(side)}>Add your own line</button></span></div>
            {mine.length ? (
              <div className="prepared-lines">
                {mine.map((l) => {
                  const end = endOfLine(l.moves)
                  const known = l.cards.reduce((n, c) => n + Math.min(1, c.schedule.level / 4), 0) / l.cards.length
                  return (
                    <div key={key(l)} className="prepared" role="button" tabIndex={0} onClick={() => learn(l)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && learn(l)}>
                      <Diagram fen={end.fen} side={side} last={end.last} />
                      <span><strong>{l.name}</strong><small>{written(l.moves)}</small>
                        <span className="gauge" title="How well you know it"><i style={{ width: `${known * 100}%` }} /></span></span>
                      <span className="tools"><button className="btn plain" title="Play this line against a bot" onClick={(e) => { e.stopPropagation(); play(l.name, side, [l]) }}>Play it</button>
                      <button className="btn plain" onClick={(e) => { e.stopPropagation(); prepareLine(side, l.moves) }}>Extend</button>
                      <button className="icon-btn" title="Remove this line" onClick={(e) => { e.stopPropagation(); removeSoon(key(l), `Removed ${l.name}.`, () => Promise.all(l.own.map(backend.deleteCard))) }}><Trash2 size={16} /></button></span>
                    </div>
                  )
                })}
              </div>
            ) : <p className="quiet">Nothing yet. Choose one below, or add your own.</p>}
          </section>
        )
      })}
      {shelf('Play White', 'One of these covers every answer Black has.', PACKS.filter((p) => p.side === 'white'))}
      {shelf('As Black against 1. e4', 'The move you will meet most.', PACKS.filter((p) => p.side === 'black' && p.against === '1. e4'))}
      {shelf('As Black against 1. d4', 'Quieter to begin with, just as sharp later.', PACKS.filter((p) => p.side === 'black' && p.against === '1. d4'))}
      {asking && (
        <div className="veil over" onPointerDown={(e) => e.target === e.currentTarget && setAsking(null)}>
          <div className="card" role="dialog" aria-label="Replace lines">
            <h2>Switch to the {asking.pack.name}?</h2>
            <p className="quiet">You can prepare one answer to each position. This replaces {asking.lost.length === 1 ? asking.lost[0]!.name : `${asking.lost.length} of your lines, such as ${asking.lost[0]!.name}`}, and what you learned there.</p>
            <button className="btn main big" onClick={() => void add(asking.pack, true)}>Switch</button>
            <button className="btn" autoFocus onClick={() => setAsking(null)}>Keep what I have</button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Plays lines through from the start: first shown with arrows if they are new, then from memory. */
function Run({ cards, only, onLeave }: { cards: Card[]; only?: PreparedLine[]; onLeave: () => void }) {
  const [lines] = useState(() => (only ?? dueLines(cards, backend.today())).slice(0, 6))
  const [at, setAt] = useState(0)
  const [missed, setMissed] = useState(0)
  const line = lines[at]
  useEffect(() => { if (!line && lines.length) sounds.done() }, [line, lines.length])
  if (!line) {
    return (
      <div className="page centred">
        <h1>{lines.length ? 'Lines done' : 'Nothing due today'}</h1>
        <p className="lead-text">{!lines.length ? 'They come back just before you would forget them.' : missed ? `${missed} ${missed === 1 ? 'move' : 'moves'} slipped. Those come back tomorrow, the others later.` : 'Every move from memory. The next time is further away.'}</p>
        <div><button className="btn main big" autoFocus onClick={onLeave}>Back to openings</button></div>
      </div>
    )
  }
  return <OneLine key={at} line={line} forced={Boolean(only)} count={lines.length > 1 ? `Line ${at + 1} of ${lines.length}` : ''} onLeave={onLeave} onDone={(slips) => { setMissed(missed + slips); setAt(at + 1) }} />
}

function OneLine({ line, forced, count, onDone, onLeave }: { line: PreparedLine; forced: boolean; count: string; onDone: (slips: number) => void; onLeave: () => void }) {
  const { tell } = useStore()
  const today = backend.today()
  const isDue = (c: Card) => c.schedule.dueDay <= today
  const isNew = (c: Card) => isDue(c) && c.schedule.level === 0 && c.schedule.lapses === 0
  const [showing, setShowing] = useState(line.cards.some(isNew))
  const [n, setN] = useState(0)
  const [state, setState] = useState<'yours' | 'wrong' | 'shown'>('yours')
  const [slips, setSlips] = useState<Set<number>>(new Set())
  const positions = useMemo(() => line.moves.reduce((all, uci) => [...all, playMove(all.at(-1)!, uci)!.view.fen], [START_FEN]), [line])
  const fen = positions[n]!
  const view = viewOf(fen)
  const over = n >= line.moves.length
  const own = (n % 2 === 0) === (line.side === 'white')
  const card = own ? line.cards.find((c) => c.line.length === n) : undefined
  // Known moves on the way to the first due one play themselves.
  const first = line.cards.find((c) => forced || isDue(c))?.line.length ?? 0
  const auto = !over && (!own || (!showing && n < first))
  const answer = view.moves.find((m) => m.uci === line.moves[n])
  const step = () => { if (answer) soundForMove(answer); setN(n + 1); setState('yours') }
  useEffect(() => {
    if (!auto) return
    const timer = setTimeout(step, n < first ? 260 : 460)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [n, auto])
  const record = (ok: boolean) => { if (card && isDue(card)) backend.answerCard(card.id, ok).catch((e) => tell(message(e), true)) }
  const slip = () => {
    if (!card || slips.has(card.id)) return
    if (!showing) record(false)
    setSlips(new Set(slips).add(card.id))
  }
  const play = (uci: string) => {
    if (uci === line.moves[n]) {
      if (!showing && card && !slips.has(card.id)) record(true)
      return step()
    }
    sounds.wrong()
    if (!showing) slip()
    setState('wrong')
  }
  const missing = state !== 'yours' || (card && slips.has(card.id))
  const last = n ? line.moves[n - 1]! : null
  return (
    <PracticeTable fen={fen} moves={view.moves} side={line.side} live={own && !over && !auto} check={view.check} onMove={play}
      last={last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null}
      arrows={answer && own && !auto && (showing || missing) ? [{ from: answer.from, to: answer.to, tone: 'best' }] : []}
      footer={over
        ? showing ? <button className="btn main big grow" autoFocus onClick={() => { setShowing(false); setN(0); setSlips(new Set()) }}>Now from memory</button> : <button className="btn main big grow" autoFocus onClick={() => onDone(slips.size)}>Continue</button>
        : <button className="btn grow" disabled={!own || auto || showing} onClick={() => { slip(); setState('shown') }}>Show the move</button>}
    >
      <TaskTop name={count || 'Your openings'} onLeave={onLeave} />
      <h1 className={`task-title ${over && !showing ? 'solved' : state}`} aria-live="polite">{over ? (showing ? 'That is the line' : slips.size ? 'Line finished' : 'Perfect recall') : showing ? 'Follow the arrows' : state === 'wrong' ? 'Not your move here' : state === 'shown' ? 'Here it is' : 'What do you play?'}</h1>
      <h3>{line.name}</h3>
      <p className="lead-text">{IDEAS.get(line.name) ?? 'Your own preparation.'}</p>
      <p className="line-so-far">{written(line.moves.slice(0, n)) || 'From the first move'}</p>
    </PracticeTable>
  )
}
