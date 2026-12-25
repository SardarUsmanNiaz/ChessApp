import { useEffect, useMemo, useState } from 'react'
import { backend } from '../lib/backend'
import { atLevel, BOTS, CLOCKS, EVERYONE, SESSA, type Bot } from '../lib/bots'
import { against, ALL_GRAINS, climb, grainsOf, sessaLevel, standing } from '../lib/climb'
import { unpack, type MatchSetup } from '../lib/match'
import { opponentOf, written } from '../lib/repertoire'
import { chess960Start, START_FEN } from '../lib/rules'
import { sounds } from '../lib/sound'
import { recordName, type Target } from '../lib/scout'
import { useStore, type Plan } from '../lib/store'
import { fresh, greeting, speak } from '../lib/talk'
import { addLine, endOf, newTree } from '../lib/tree'
import type { Side } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { Figure } from '../parts/Figure'
import { Grain } from '../parts/Logo'
import { useBotGames } from '../parts/useBotGames'
import { Match } from './Match'

export function Play() {
  // A game left unfinished is waiting here, even after the app was closed.
  const [match, setMatch] = useState<MatchSetup | null>(() => {
    // Someone who asked to play a position should get to do that; the waiting game stays where it is.
    if (useStore.getState().playFrom || useStore.getState().plan) return null
    const waiting = unpack(useStore.getState().aside)
    return waiting && { ...waiting.match, left: waiting.left }
  })
  if (!match) return <Setup onStart={setMatch} />
  /** The same kind of game again, with the colours changed over. */
  const again = async (bot: Bot) => {
    const { tree, side, clock, book } = match
    const level = bot.id === SESSA.id && sessaLevel(await backend.botGames().catch(() => []), useStore.getState().settings.rating)
    const start = tree.nodes[0]!.fen
    // Prepared lines belong to one side, and so does a line that was already on the board.
    const plan = book && { book, side: null, line: match.line }
    setMatch(create(level ? atLevel(level) : bot, plan && (book?.kind === 'lines' || match.line?.length) ? side : opponentOf(side), clock, tree.chess960, tree.chess960 || start === START_FEN ? null : start, plan))
  }
  return <Match key={match.started} match={match} onLeave={() => setMatch(null)} onAgain={(bot) => void again(bot)} />
}

function create(bot: Bot, side: Side, clock: MatchSetup['clock'], chess960: boolean, fen: string | null = null, plan: Plan | null | undefined = null): MatchSetup {
  sounds.start()
  const tree = fen ? newTree(fen, chess960) : chess960 ? newTree(chess960Start(Math.floor(Math.random() * 960)), true) : addLine(newTree(), 0, plan?.line ?? []).tree
  return { bot, side, clock, tree, started: Date.now(), book: plan?.book, line: plan?.line }
}

function gapText(gap: number) {
  if (Math.abs(gap) < 120) return 'An even game for you.'
  if (gap > 0) return gap > 500 ? 'Far stronger than you. Use it to learn.' : 'A step up from you.'
  return gap < -500 ? 'You should win this comfortably.' : 'A little easier than your level.'
}

function Setup({ onStart }: { onStart: (m: MatchSetup) => void }) {
  const { settings, aside, playFrom, change, scout } = useStore()
  const games = useBotGames()
  const [from, setFrom] = useState(playFrom)
  const [plan, setPlan] = useState(useStore.getState().plan)
  useEffect(() => useStore.setState({ playFrom: null, plan: null }), [])
  const rival = plan?.bot
  const [chosen, setChosen] = useState<string | null>(rival?.id ?? null)
  const [side, setSide] = useState<Side | 'random'>(plan?.side ? plan.side : from ? (from.fen.split(' ')[1] === 'w' ? 'white' : 'black') : 'random')
  const [clock, setClock] = useState(CLOCKS[0]!)
  const [chess960, setChess960] = useState(false)

  const last = EVERYONE.find((b) => b.name === games?.at(-1)?.bot)
  const id = (chosen === 'rival' && !rival ? null : chosen) ?? last?.id ?? SESSA.id
  const sessa = useMemo(() => atLevel(sessaLevel(games ?? [], settings.rating)), [games, settings.rating])
  const bot = id === SESSA.id ? sessa : id === 'rival' ? rival! : BOTS.find((b) => b.id === id)!
  const nearest = BOTS.reduce((a, b) => (Math.abs(b.rating - settings.rating) < Math.abs(a.rating - settings.rating) ? b : a))
  const record = against(games ?? [], recordName(bot))
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const words = useMemo(() => (settings.talk ? speak(id, { kind: greeting(record) }, 0, fresh()) : null), [id, games, settings.talk])
  if (!games) return <div className="page play-page" />

  const { beaten, grains, next } = climb(games)
  // What a rival plays from memory belongs to them; prepared lines can be tried against anyone.
  const planned = plan && (plan.book.kind === 'lines' || bot === rival) ? plan : null
  const begin = (against = bot) => {
    const with_ = plan && (plan.book.kind === 'lines' || against === rival) ? plan : null
    onStart(create(against, with_?.side ?? (side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side), clock, from ? from.chess960 : !with_ && chess960, from?.fen, with_))
  }
  const waiting = unpack(aside)
  const stand = (b: Bot) => {
    const played = against(games, recordName(b))
    return greeting(played) === 'hello' ? 'Not played yet' : standing(played, b.rival ? 'The bot' : b.name)
  }
  return (
    <div className="page play-page">
      <header><div><h1>Play a bot</h1><p>Up to Ingrid, they play like people of their rating, mistakes included. They learned from millions of human games.</p></div></header>
      {waiting && (
        <div className="callout"><p className="grow">Your game against <strong>{waiting.match.bot.name}</strong> is still waiting. Starting a new one ends it.</p>
          <button className="btn" onClick={() => onStart({ ...waiting.match, left: waiting.left })}>Go back to it</button></div>
      )}
      <div className="lobby">
        <div className="room">
          <div className="tables">
          <button className="bot wide" aria-pressed={bot === sessa} onClick={() => setChosen(SESSA.id)} onDoubleClick={() => begin(sessa)}>
            <span className="perch"><Figure who="sessa" mood={bot === sessa ? 'pleased' : 'calm'} /></span>
            <span className="who">
              <strong>Sessa <small>{sessa.rating}</small></strong>
              <span>Plays as well as you do, and moves up or down with you.</span>
              <small>{stand(sessa)}</small>
            </span>
          </button>
          <button className="bot wide" aria-pressed={rival ? bot === rival : undefined} onClick={() => (rival ? setChosen('rival') : scout(null))} onDoubleClick={() => rival && begin(rival)}>
            <span className="perch"><Figure who="rival" tag={rival?.name[0] ?? '?'} mood={rival && bot === rival ? 'pleased' : 'calm'} /></span>
            <span className="who">
              <strong>{rival ? <>{rival.name} <small>{rival.rating}</small></> : 'Someone you know'}</strong>
              <span>{rival ? 'A bot that opens the way they do.' : 'Look up a real opponent, and practise against a bot that opens like them.'}</span>
              <small>{rival ? stand(rival) : 'From Chess.com or Lichess'}</small>
            </span>
          </button>
          </div>
          <div className="climb">
            <h2>The climb</h2>
            <p>{next
              ? grains ? <><strong>{grains}</strong> of {ALL_GRAINS} grains. {next.name} is next.</> : 'Win without help to earn a bot’s grains. Each is worth twice the one before.'
              : <><strong>{ALL_GRAINS} grains.</strong> Nobody is left to beat. The king owes you a reward.</>}</p>
          </div>
          <div className="bots">
            {BOTS.map((b) => (
              <button key={b.id} className="bot" aria-label={`${b.name}, ${b.rating}. ${stand(b).replace(/\.$/, '')}. ${beaten.has(b.id) ? 'Beaten' : 'Worth'}, ${grainsOf(b)} ${grainsOf(b) === 1 ? 'grain' : 'grains'}.`} aria-pressed={b === bot} onClick={() => setChosen(b.id)} onDoubleClick={() => begin(b)}>
                <span className="perch">
                  <Figure who={b.id} mood={b === bot ? 'pleased' : 'calm'} />
                  <span className={`worth ${beaten.has(b.id) ? 'won' : ''}`} title={beaten.has(b.id) ? `You beat ${b.name}` : `Beat ${b.name} without help to earn this`}><Grain size={14} />{grainsOf(b)}</span>
                  {b === nearest && <em>Your level</em>}
                </span>
                <span className="who"><strong>{b.name} <small>{b.rating}</small></strong><small>{stand(b)}</small></span>
              </button>
            ))}
          </div>
        </div>
        <aside className="opponent">
          <div className="seat">
            <span className="perch"><Figure key={id} who={id} mood="pleased" tag={bot.name[0]} /></span>
            {bot.rival ? <p className="quiet">{bot.about}</p> : words && <p key={words} className="bubble">{words}</p>}
          </div>
          <h2>{bot.name} <span className="quiet">{bot.rating}</span></h2>
          <p>{!bot.rival && bot.about}{bot !== sessa && <span className="quiet"> {gapText(bot.rating - settings.rating)}</span>}</p>
          {from && <div className="from-position"><Diagram fen={from.fen} side={side === 'random' ? 'white' : side} /><span><strong>From your position</strong><button className="link" onClick={() => setFrom(null)}>Use the normal start</button></span></div>}
          {planned && <PlanCard plan={planned} onDrop={() => setPlan(planned.bot && planned.line?.length ? { ...planned, side: null, line: [] } : null)} />}
          {bot.rival && <button className="link" style={{ justifySelf: 'start' }} onClick={() => scout({ site: bot.rival!, name: bot.name, speed: plan!.book.kind === 'rival' ? plan!.book.speed : null } satisfies Target)}>Back to their games</button>}
          {!planned?.side && <><span className="label">You play</span>
          <div className="choice wide">{(['white', 'random', 'black'] as const).map((s) => <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{{ white: 'White', random: 'Either', black: 'Black' }[s]}</button>)}</div></>}
          <span className="label">Clock</span>
          <div className="choice wide">{CLOCKS.map((c) => <button key={c.label} title={c.base ? `${c.base / 60} minutes, plus ${c.step} seconds a move` : undefined} aria-pressed={clock === c} onClick={() => setClock(c)}>{c.label === 'No clock' ? 'None' : c.label}</button>)}</div>
          {!from && !planned && <><span className="label">Setup</span>
            <div className="choice wide">{[false, true].map((v) => <button key={String(v)} aria-pressed={chess960 === v} onClick={() => setChess960(v)}>{v ? 'Chess960' : 'Standard'}</button>)}</div></>}
          <label className="guard"><input type="checkbox" checked={settings.guard} onChange={(e) => change({ guard: e.target.checked })} /><span>Warn me before a big mistake</span></label>
          <button className="btn main big" onClick={() => begin()}>{bot.rival ? 'Play their bot' : `Play ${bot.name}`}</button>
        </aside>
      </div>
    </div>
  )
}

/** The opening a game is about, or the line that is already on the board when it begins. */
function PlanCard({ plan, onDrop }: { plan: Plan; onDrop: () => void }) {
  const { book, line = [], side } = plan
  const lines = book.kind === 'lines' ? book.lines : []
  if (book.kind === 'rival' && !line.length) return null
  const { tree } = addLine(newTree(), 0, line.length ? line : lines[0] ?? [])
  const end = tree.nodes[endOf(tree, 0)]!
  return (
    <div className="from-position"><Diagram fen={end.fen} side={side ?? 'white'} last={end.uci || null} />
      <span><strong>{book.kind === 'lines' ? book.title : `From ${written(line)}`}</strong>
        <small className="quiet">{book.kind === 'lines' ? `You play ${side === 'white' ? 'White' : 'Black'}. The bot plays into ${lines.length === 1 ? 'this line' : 'your lines'}.` : `You play ${side === 'white' ? 'White' : 'Black'} from here.`}</small>
        <button className="link" onClick={onDrop}>{book.kind === 'lines' ? 'Play without it' : 'Start from the first move'}</button></span></div>
  )
}
