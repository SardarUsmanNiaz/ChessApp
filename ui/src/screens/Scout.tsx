import { ArrowLeft, RotateCcw } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { backend, message } from '../lib/backend'
import { printed } from '../lib/classes'
import { opponentOf, written } from '../lib/repertoire'
import { viewOf } from '../lib/rules'
import { firstMoves, pointsText, rivalBot, speedName, tellingHabits, THEIRS, type Target } from '../lib/scout'
import { SITES, useStore } from '../lib/store'
import { addLine, newTree } from '../lib/tree'
import type { Dossier, Explored, Met, Rival, Side, Site, Spot, Tally } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { Figure } from '../parts/Figure'
import { when } from '../parts/GameRow'

/** Their games are looked for again after this long, in seconds. */
const STALE = 86_400
const STUDY = 10

export function Scout() {
  const target = useStore((s) => s.scouting)
  return target ? <Person key={target.site + target.name.toLowerCase()} target={target} /> : <Front />
}

const colour = (side: Side) => (side === 'white' ? 'White' : 'Black')

/** Who to prepare for: anyone by name, or someone the player knows already. */
function Front() {
  const { scout, tell, leaving } = useStore()
  const [site, setSite] = useState<Site>(() => { const { chesscom, lichess } = useStore.getState().settings; return !chesscom && lichess ? 'lichess' : 'chesscom' })
  const [name, setName] = useState('')
  const [known, setKnown] = useState<Rival[]>([])
  const [met, setMet] = useState<Met[]>([])
  useEffect(() => { Promise.all([backend.rivals(), backend.peopleMet(24)]).then(([r, m]) => { setKnown(r); setMet(m) }, (e) => tell(message(e), true)) }, [tell, leaving])
  const look = (site: Site, name: string) => scout({ site, name, speed: null })
  const list = known.filter((r) => !leaving.includes(rivalKey(r)))
  return (
    <div className="page">
      <header><div><h1>Prepare for an opponent</h1><p>Look up anyone who plays online. You see how they open and where they lose, and you can practise against a bot that opens the way they do.</p></div></header>
      <form className="hero look-up" onSubmit={(e) => { e.preventDefault(); if (name.trim()) look(site, name.trim()) }}>
        <span className="perch"><Figure who="rival" tag="?" /></span>
        <div>
          <h2>Who are you going to play?</h2>
          <p>Only games that anyone can see on the site are used. They are kept on this computer.</p>
          <div className="row wrap">
            <div className="choice">{(Object.entries(SITES) as [Site, string][]).map(([s, label]) => <button key={s} type="button" aria-pressed={site === s} onClick={() => setSite(s)}>{label}</button>)}</div>
            <input className="field" autoFocus placeholder="Their username" aria-label="Their username" spellCheck={false} value={name} onChange={(e) => setName(e.target.value)} />
            <button className="btn main" disabled={!name.trim()}>Look them up</button>
          </div>
        </div>
      </form>
      {list.length > 0 && (
        <section><h2>Looked up before</h2>
          <div className="people">{list.map((r) => <PersonCard key={rivalKey(r)} name={r.name} rating={r.rating} about={`${r.games} games from ${SITES[r.site]}`} onOpen={() => look(r.site, r.name)} />)}</div></section>
      )}
      {met.length > 0 && (
        <section><h2>You have played them</h2>
          <div className="people">{met.map((m) => <PersonCard key={m.site + m.name} name={m.name} rating={m.rating} about={m.games === 1 ? `Once on ${SITES[m.site]}, you ${m.points === 1 ? 'won' : m.points ? 'drew' : 'lost'}` : `You scored ${pointsText(m.points)} of ${m.games} on ${SITES[m.site]}`} onOpen={() => look(m.site, m.name)} />)}</div></section>
      )}
    </div>
  )
}

const rivalKey = ({ site, name }: { site: Site; name: string }) => `rival ${site} ${name.toLowerCase()}`

function PersonCard({ name, rating, about, onOpen }: { name: string; rating: number | null; about: string; onOpen: () => void }) {
  return <button className="person" onClick={onOpen}><span className="initial" aria-hidden="true">{name[0]!.toUpperCase()}</span><span><strong className="cut">{name} {rating && <small>{rating}</small>}</strong><small className="cut">{about}</small></span></button>
}

function Person({ target }: { target: Target }) {
  const { site, name, speed } = target
  const { scout, prepare, tell, removeSoon, reviewing, batch } = useStore()
  const [data, setData] = useState<Dossier | null | undefined>()
  const [finding, setFinding] = useState<number | null>(null)
  const [problem, setProblem] = useState('')
  const [seen, setSeen] = useState(0)
  const [met, setMet] = useState<Met | null>(null)
  const [study, setStudy] = useState<{ done: number; total: number } | null>(null)
  const busy = useRef(false)
  const here = useRef(true)
  useEffect(() => { here.current = true; return () => { here.current = false } }, [])

  const load = useCallback(() => backend.dossier(site, name, speed).then(setData, (e) => tell(message(e), true)), [site, name, speed, tell])
  useEffect(() => { void load() }, [load])
  const lookUp = useCallback(async (quiet = false) => {
    if (busy.current) return
    busy.current = true
    setProblem('')
    setFinding(0)
    try {
      const done = await backend.lookUp(site, name, setFinding)
      if (done) await load()
      else if (here.current && !quiet) scout(null)
      setSeen(Date.now() / 1000)
    } catch (e) {
      if (!quiet) setProblem(message(e))
    } finally {
      busy.current = false
      setFinding(null)
    }
  }, [site, name, load, scout])
  useEffect(() => { if (data === null) void lookUp() }, [data, lookUp])
  useEffect(() => {
    const same = (r: { site: Site; name: string }) => rivalKey(r) === rivalKey({ site, name })
    backend.rivals().then((all) => { const r = all.find(same); if (r) { setSeen(r.seen); if (Date.now() / 1000 - r.seen > STALE) void lookUp(true) } }, () => {})
    backend.peopleMet(100_000).then((all) => setMet(all.find(same) ?? null), () => {})
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site, name])

  const back = <button className="btn plain back" onClick={() => scout(null)}><ArrowLeft size={17} />Someone else</button>
  if (!data) {
    return (
      <div className="page centred">
        {problem ? <><h1>{name} was not found</h1><p className="lead-text">{problem}</p><div className="row"><button className="btn main big" onClick={() => void lookUp()}>Try again</button>{back}</div></>
          : finding !== null && <><span className="perch big-perch"><Figure who="rival" mood="thinking" tag={name[0]!.toUpperCase()} /></span><h1>Fetching {name}’s games</h1><p className="lead-text" aria-live="polite">{finding ? `${finding} so far.` : `Asking ${SITES[site]}…`}</p><button className="btn" onClick={() => void backend.cancelLookUp()}>Cancel</button></>}
      </div>
    )
  }

  const rated = data.speeds.find((s) => (speed ? s.speed === speed : s.rating))
  const bot = rivalBot(site, data.name, rated?.rating ?? 1500)
  const practise = (side: Side | null = null, line: string[] = []) => prepare({ book: { kind: 'rival', site, name: data.name, speed }, bot, side, line })
  const steer = data.weak[0]
  const studying = async () => {
    setStudy({ done: 0, total: 1 })
    try {
      const n = await backend.studyRival(site, name, speed, STUDY, setStudy)
      if (!n) tell('There are no more games to study.')
      await load()
    } catch (e) {
      tell(message(e), true)
    } finally {
      setStudy(null)
    }
  }
  const forget = () => {
    scout(null)
    removeSoon(rivalKey(target), `${data.name}’s games will be removed.`, () => backend.forgetRival(site, name))
  }
  return (
    <div className="page">
      <header>
        <div>{back}<h1>{data.name}</h1>
          <p>{data.games} {data.games === 1 ? 'game' : 'games'} from {SITES[site]}, {span(data.since, data.until)}.{met && ` You have met ${met.games === 1 ? 'once' : `${met.games} times`} and scored ${pointsText(met.points)}.`}
            {' '}<button className="link soft" disabled={finding !== null} onClick={() => void lookUp(true)}>{finding !== null ? 'Looking for new games…' : seen ? `Looked up ${when(seen).toLowerCase()}, look again` : 'Look for new games'}</button></p></div>
        <button className={`btn big ${steer ? '' : 'main'}`} onClick={() => practise()}>Play their bot</button>
      </header>
      {data.speeds.length > 1 && (
        <div className="choice">
          <button aria-pressed={speed === null} onClick={() => scout({ site, name, speed: null })}>All games</button>
          {data.speeds.map((s) => <button key={s.speed} aria-pressed={speed === s.speed} onClick={() => scout({ site, name, speed: s.speed })}>{speedName(s.speed)} {s.rating && <small>{s.rating}</small>}</button>)}
        </div>
      )}
      <Habitual target={target} data={data} />
      {steer && (
        <div className="hero">
          <Diagram {...endOf(steer.line)} side={opponentOf(steer.side)} />
          <div><p>Steer for this with {colour(opponentOf(steer.side))}</p><h2>{printed(steer.name ?? written(steer.line))}</h2>
            <p>{written(steer.line)}</p><p>{scored(steer)}</p>
            <button className="btn main big" onClick={() => practise(opponentOf(steer.side), steer.line)}>Practise it against their bot</button></div>
        </div>
      )}
      <Tree target={target} name={data.name} onPractise={practise} />
      {(data.weak.length > 1 || data.strong.length > 0) && (
        <div className="two even">
          <Spots title="Where else they struggle" none="Nothing else stands out." spots={data.weak.slice(1)} onPick={practise} />
          <Spots title="Where they are strong" none="No line stands out." spots={data.strong} onPick={practise} />
        </div>
      )}
      <div className="two even">
        <Losses data={data} />
        <section>
          <h2>What they get wrong</h2>
          <Mistakes data={data} />
          {study ? <div className="looking" style={{ marginTop: 14 }}><small>Studying their latest games</small><div className="progress"><i style={{ width: `${(study.done / study.total) * 100}%` }} /></div><div><button className="btn" onClick={() => void backend.cancelReview()}>Stop, and keep what is done</button></div></div>
            : <button className="btn" style={{ marginTop: 14 }} disabled={Boolean(reviewing || batch)} title={reviewing || batch ? 'Another review is running' : undefined} onClick={() => void studying()}>Study {STUDY} {data.studied.games ? 'more' : 'of their games'}</button>}
        </section>
      </div>
      <div><button className="btn plain back" onClick={forget}>Remove {data.name}’s games from this computer</button></div>
    </div>
  )
}

const endOf = (line: string[]) => { const { tree, id } = addLine(newTree(), 0, line); return { fen: tree.nodes[id]!.fen, last: tree.nodes[id]!.uci || null } }
const scored = ({ points, games, expected }: Spot) => `They scored ${pointsText(points)} of ${games} here. Their rating promises ${pointsText(Math.round(expected * 2) / 2)}.`
function span(since: number, until: number) {
  const [a, b] = [new Date(since * 1000), new Date(until * 1000)]
  const month = (d: Date, year = true) => d.toLocaleDateString(undefined, { month: 'long', year: year ? 'numeric' : undefined })
  return month(a) === month(b) ? month(b) : `${month(a, a.getFullYear() !== b.getFullYear())} to ${month(b)}`
}

/** Their usual first moves, and how they score. */
function Habitual({ target: { site, name, speed }, data }: { target: Target; data: Dossier }) {
  const [moves, setMoves] = useState<(Explored[] | null)[]>([])
  useEffect(() => {
    let current = true
    const ask = (line: string[], side: Side) => backend.rivalMoves(site, name, endOf(line).fen, side, speed)
    Promise.all([ask([], 'white'), ask(['e2e4'], 'black'), ask(['d2d4'], 'black')]).then((all) => { if (current) setMoves(all) }, () => {})
    return () => { current = false }
  }, [site, name, speed, data])
  const said = ['First move with White', 'Against 1. e4', 'Against 1. d4']
  const score = (t: Tally) => { const n = t.wins + t.draws + t.losses; return n ? `${Math.round(((t.wins + t.draws / 2) / n) * 100)}%` : '–' }
  return (
    <div className="figures">
      {said.map((label, i) => {
        const [first, second] = firstMoves(moves[i] ?? [], 2)
        return <div key={label}><span className="number">{first ? first.san : '–'}</span><span className="quiet">{label}{first && `, ${first.share}%`}{second && second.share >= 10 && ` (or ${second.san}, ${second.share}%)`}</span></div>
      })}
      {(['white', 'black'] as const).map((side) => <div key={side}><span className="number">{score(data[side])}</span><span className="quiet">Score with {colour(side)}, {data[side].wins + data[side].draws + data[side].losses} games</span></div>)}
    </div>
  )
}

/** Their openings to walk through, move by move. */
function Tree({ target: { site, name: id, speed }, name, onPractise }: { target: Target; name: string; onPractise: (side: Side, line: string[]) => void }) {
  const [side, setSide] = useState<Side>('white')
  const [line, setLine] = useState<string[]>([])
  const [moves, setMoves] = useState<Explored[] | null>(null)
  const [opening, setOpening] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  const { fen, last } = endOf(line)
  useEffect(() => {
    let current = true
    setOver(null)
    backend.rivalMoves(site, id, fen, side, speed).then((m) => { if (current) setMoves(m) }, () => { if (current) setMoves([]) })
    backend.openings({ fen: endOf([]).fen, moves: line, chess960: false }).then((t) => { if (current) setOpening(t.names.findLast(Boolean)?.name ?? null) }, () => {})
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [site, id, speed, side, fen])
  const theirs = viewOf(fen).whiteToMove === (side === 'white')
  const games = (m: Explored) => m.white + m.draws + m.black
  const all = moves?.reduce((n, m) => n + games(m), 0) ?? 0
  return (
    <section>
      <div className="section-top"><h2>Walk through their openings</h2>
        <div className="choice">{(['white', 'black'] as const).map((s) => <button key={s} aria-pressed={side === s} onClick={() => { setSide(s); setLine([]) }}>With {colour(s)}</button>)}</div></div>
      <div className="walk">
        <Diagram fen={fen} side={side} last={last} arrow={over ? { from: over.slice(0, 2), to: over.slice(2, 4) } : undefined} />
        <div>
          <div className="walk-top"><div><strong>{printed(opening ?? 'The start of the game')}</strong><small>{written(line) || `${all} games`}</small></div>
            <button className="icon-btn" title="Back one move" disabled={!line.length} onClick={() => setLine(line.slice(0, -1))}><ArrowLeft size={18} /></button>
            <button className="icon-btn" title="Back to the start" disabled={!line.length} onClick={() => setLine([])}><RotateCcw size={16} /></button></div>
          <p className="quiet">{moves && !moves.length ? 'None of their games went further than this.' : theirs ? `What ${name} plays here` : `What others play against ${name}`}</p>
          <div onPointerLeave={() => setOver(null)}>
            {moves?.slice(0, 7).map((m) => {
              const share = (x: number) => Math.round((x / games(m)) * 100)
              const [won, lost] = side === 'white' ? [m.white, m.black] : [m.black, m.white]
              return (
                <button key={m.uci} className="choice-row" onPointerEnter={() => setOver(m.uci)} onClick={() => setLine([...line, m.uci])} title={`${name} won ${share(won)}%, drew ${share(m.draws)}%, lost ${share(lost)}%`}>
                  <strong>{m.san}</strong><span className="quiet">{Math.round((games(m) / all) * 100) || '<1'}%</span><span className="quiet">{games(m)} {games(m) === 1 ? 'game' : 'games'}</span>
                  <span className="split">{([['w', m.white], ['d', m.draws], ['b', m.black]] as const).map(([k, x]) => x > 0 && <i key={k} className={k} style={{ flexGrow: x }}>{share(x) >= 14 ? `${share(x)}%` : ''}</i>)}</span>
                </button>
              )
            })}
          </div>
          {line.length > 0 && viewOf(fen).moves.length > 0 && <button className="btn" onClick={() => onPractise(opponentOf(side), line)}>Practise from here</button>}
        </div>
      </div>
    </section>
  )
}

function Spots({ title, none, spots, onPick }: { title: string; none: string; spots: Spot[]; onPick: (side: Side, line: string[]) => void }) {
  return (
    <section><h2>{title}</h2>
      {spots.length ? <div className="spots">{spots.map((s) => (
        <div key={s.side + s.line.join()}><Diagram {...endOf(s.line)} side={opponentOf(s.side)} />
          <span><strong>{printed(s.name ?? written(s.line))}</strong><small>With {colour(s.side)}. {written(s.line)}</small><small>{scored(s)}</small></span>
          <button className="btn" onClick={() => onPick(opponentOf(s.side), s.line)}>Practise</button></div>
      ))}</div> : <p className="quiet">{none}</p>}
    </section>
  )
}

function Losses({ data: { losses, games } }: { data: Dossier }) {
  const bars = ([['They resigned', losses.resigned], ['Checkmate', losses.mated], ['Out of time', losses.onTime], ['Another way', losses.games - losses.resigned - losses.mated - losses.onTime]] as const).filter(([, n]) => n > 0)
  return (
    <section>
      <h2>How they lose</h2>
      {losses.games ? <>
        <p className="quiet">{losses.games} of {games} games.{losses.short > 0 && ` ${losses.short} of them were over within 25 moves.`}</p>
        <div className="bars plain">{bars.map(([label, n]) => <div key={label}><span>{label}</span><i className="track"><i style={{ width: `${(n / losses.games) * 100}%` }} /></i><span>{n}</span></div>)}</div>
      </> : <p className="quiet">They have not lost any of these games.</p>}
    </section>
  )
}

function Mistakes({ data: { studied } }: { data: Dossier }) {
  const habits = tellingHabits(studied)
  const phases = (['opening', 'middlegame', 'endgame'] as const).map((name, i) => ({ name, value: studied.phases[i] })).filter((p) => p.value != null)
  const worst = phases.length > 1 ? phases.reduce((a, b) => (b.value! < a.value! ? b : a)) : null
  if (!studied.games) return <p className="quiet">Stockfish can go through their latest games and look for mistakes that keep coming back.</p>
  return (
    <>
      <p className="quiet">From {studied.games} studied {studied.games === 1 ? 'game' : 'games'}.{studied.accuracy !== null && ` Their accuracy is ${Math.round(studied.accuracy)}% on average`}{worst ? `, and lowest in the ${worst.name} at ${Math.round(worst.value!)}%.` : studied.accuracy !== null && '.'}</p>
      {habits.length ? <dl className="tips">{habits.map((h) => <div key={h.about}><dt>{THEIRS[h.about].name} <small>{h.count} times</small></dt><dd>{THEIRS[h.about].use}</dd></div>)}</dl> : <p className="quiet" style={{ marginTop: 8 }}>No mistake comes back often enough to count on yet.</p>}
    </>
  )
}
