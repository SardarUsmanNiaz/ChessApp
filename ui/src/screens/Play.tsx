import { Flag, Lightbulb, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Board, type Arrow } from '../board/Board'
import { backend, message } from '../lib/backend'
import { BOTS, CLOCKS, thinkingTime, type Bot } from '../lib/bots'
import { pack, timeUp, unpack, type MatchSetup } from '../lib/match'
import { chess960Start, START_FEN, viewOf, writePgn } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import { addMove, endOf, movesTo, newTree, outcomeOf } from '../lib/tree'
import type { GameTree, Outcome, Side } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { MoveList } from '../parts/MoveList'
import { PlayerBar } from '../parts/Players'

interface End { result: string; title: string; reason: string }

const REASONS: Record<Outcome, string> = {
  whiteMates: 'by checkmate', blackMates: 'by checkmate', stalemate: 'by stalemate',
  insufficientMaterial: 'neither side can give mate', fiftyMoves: 'by the fifty-move rule', repetition: 'by repetition',
}
const other = (side: Side): Side => (side === 'white' ? 'black' : 'white')

export function Play() {
  // A game left unfinished is waiting here, even after the app was closed.
  const [match, setMatch] = useState<MatchSetup | null>(() => {
    // Someone who asked to play a position should get to do that; the waiting game stays where it is.
    if (useStore.getState().playFrom) return null
    const waiting = unpack(useStore.getState().aside)
    return waiting && { ...waiting.match, left: waiting.left }
  })
  return match ? <Match key={match.started} match={match} onLeave={() => setMatch(null)} onAgain={() => setMatch(create(match.bot, other(match.side), match.clock, match.tree.chess960, match.tree.chess960 || match.tree.nodes[0]!.fen === START_FEN ? null : match.tree.nodes[0]!.fen))} /> : <Setup onStart={setMatch} />
}

function create(bot: Bot, side: Side, clock: MatchSetup['clock'], chess960: boolean, fen: string | null = null): MatchSetup {
  sounds.start()
  const tree = fen ? newTree(fen, chess960) : chess960 ? newTree(chess960Start(Math.floor(Math.random() * 960)), true) : newTree()
  return { bot, side, clock, tree, started: Date.now() }
}

function Setup({ onStart }: { onStart: (m: MatchSetup) => void }) {
  const { settings, aside, playFrom } = useStore()
  const [from, setFrom] = useState(playFrom)
  useEffect(() => useStore.setState({ playFrom: null }), [])
  const nearest = BOTS.reduce((a, b) => (Math.abs(b.rating - settings.rating) < Math.abs(a.rating - settings.rating) ? b : a))
  const [bot, setBot] = useState(nearest)
  const [side, setSide] = useState<Side | 'random'>(from ? (from.fen.split(' ')[1] === 'w' ? 'white' : 'black') : 'random')
  const [clock, setClock] = useState(CLOCKS[0]!)
  const [chess960, setChess960] = useState(false)
  const begin = (against = bot) => onStart(create(against, side === 'random' ? (Math.random() < 0.5 ? 'white' : 'black') : side, clock, from ? from.chess960 : chess960, from?.fen))
  const waiting = unpack(aside)
  const gap = bot.rating - settings.rating
  return (
    <div className="page play-page">
      <header><div><h1>Play a bot</h1><p>Up to Ingrid, they play like people of their rating, mistakes included. They learned from millions of human games.</p></div></header>
      {waiting && (
        <div className="callout"><p className="grow">Your game against <strong>{waiting.match.bot.name}</strong> is still waiting. Starting a new one ends it.</p>
          <button className="btn" onClick={() => onStart({ ...waiting.match, left: waiting.left })}>Go back to it</button></div>
      )}
      <div className="lobby">
        <div className="bots">
          {BOTS.map((b) => (
            <button key={b.id} className="bot" aria-pressed={b.id === bot.id} onClick={() => setBot(b)} onDoubleClick={() => begin(b)}>
              <span className="face"><img src={`/pieces/${settings.pieces}/${b.piece}.svg`} alt="" /></span>
              <strong>{b.name}</strong><small>{b.rating}</small>
              {b === nearest && <em>Your level</em>}
            </button>
          ))}
        </div>
        <aside className="opponent">
          <span className="face large"><img src={`/pieces/${settings.pieces}/${bot.piece}.svg`} alt="" /></span>
          <h2>{bot.name} <span className="quiet">{bot.rating}</span></h2>
          <p>{bot.about}</p>
          <p className="quiet">{Math.abs(gap) < 120 ? 'An even game for you.' : gap > 0 ? (gap > 500 ? 'Far stronger than you. Use it to learn.' : 'A step up from you.') : gap < -500 ? 'You should win this comfortably.' : 'A little easier than your level.'}</p>
          {from && <div className="from-position"><Diagram fen={from.fen} side={side === 'random' ? 'white' : side} /><span><strong>From your position</strong><button className="link" onClick={() => setFrom(null)}>Use the normal start</button></span></div>}
          <span className="label">You play</span>
          <div className="choice wide">{(['white', 'random', 'black'] as const).map((s) => <button key={s} aria-pressed={side === s} onClick={() => setSide(s)}>{{ white: 'White', random: 'Either', black: 'Black' }[s]}</button>)}</div>
          <span className="label">Clock</span>
          <div className="choice wide">{CLOCKS.map((c) => <button key={c.label} title={c.base ? `${c.base / 60} minutes, plus ${c.step} seconds a move` : undefined} aria-pressed={clock === c} onClick={() => setClock(c)}>{c.label === 'No clock' ? 'None' : c.label}</button>)}</div>
          {!from && <><span className="label">Setup</span>
            <div className="choice wide">{[false, true].map((v) => <button key={String(v)} aria-pressed={chess960 === v} onClick={() => setChess960(v)}>{v ? 'Chess960' : 'Standard'}</button>)}</div></>}
          <button className="btn main big" onClick={() => begin()}>Play {bot.name}</button>
        </aside>
      </div>
    </div>
  )
}

export function Match({ match, onLeave, onAgain }: { match: MatchSetup; onLeave: () => void; onAgain: () => void }) {
  const { bot, side, clock, drill } = match
  const { settings, tell, openGame, setAside } = useStore()
  const [tree, setTree] = useState(match.tree)
  const [shown, setShown] = useState<number | null>(null) // looking back at an earlier move
  const [end, setEnd] = useState<End | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const [hint, setHint] = useState<Arrow | null>(null)
  const [veil, setVeil] = useState(true)
  const [left, setLeft] = useState(match.left ?? { white: clock.base, black: clock.base })
  const turnBegan = useRef(Date.now())
  const warned = useRef(false)

  const tip = endOf(tree, 0)
  const node = tree.nodes[tip]!
  const view = viewOf(node.fen, tree.chess960)
  const turn: Side = view.whiteToMove ? 'white' : 'black'
  const timed = clock.base > 0

  const finish = useCallback((outcome: End, final: GameTree) => {
    setEnd(outcome)
    setHint(null)
    const mine = outcome.result === (side === 'white' ? '1-0' : '0-1') || (drill?.goal === 'draw' && outcome.result === '1/2-1/2')
    ;(mine ? sounds.win : outcome.result === '1/2-1/2' ? sounds.draw : sounds.loss)()
    if (drill && mine) backend.recordRun(`drill:${drill.id}`, 1).catch((e) => tell(message(e), true))
    if (endOf(final, 0) === 0 || drill) return
    const names = { [side]: 'You', [other(side)]: bot.name } as Record<Side, string>
    const day = new Date(match.started)
    const headers: [string, string][] = [
      ['Event', 'Game against a bot'], ['Site', 'Sessa Chess'], ['Date', `${day.getFullYear()}.${String(day.getMonth() + 1).padStart(2, '0')}.${String(day.getDate()).padStart(2, '0')}`],
      ['White', names.white], ['Black', names.black], ['Result', outcome.result], [side === 'white' ? 'BlackElo' : 'WhiteElo', String(bot.rating)], ...final.headers,
    ]
    backend.saveGame({
      source: 'bot', externalId: String(match.started), url: null, pgn: writePgn({ ...final, headers, result: outcome.result }),
      white: names.white, black: names.black, whiteRating: side === 'black' ? bot.rating : null, blackRating: side === 'white' ? bot.rating : null,
      result: outcome.result, ending: outcome.reason, speed: '', timeControl: timed ? `${clock.base}+${clock.step}` : '-', rated: false, playedAt: Math.floor(match.started / 1000),
    }, 'You').then(setSaved, (e) => tell(message(e), true))
  }, [bot, side, clock, drill, match.started, timed, tell])

  // In a drill, the tablebase says at once when a move has thrown the goal away.
  const [slipped, setSlipped] = useState(false)
  useEffect(() => {
    if (!drill || turn === side || end) return
    setSlipped(false)
    let current = true
    backend.endgame(node.fen).then((e) => {
      if (!current || !e) return
      const lost = drill.goal === 'win' ? !e.category.endsWith('loss') : e.category.endsWith('win')
      if (lost) { setSlipped(true); sounds.wrong() }
    }, () => {})
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen])
  const passed = end && drill && (drill.goal === 'draw' ? end.result === '1/2-1/2' : end.result === (side === 'white' ? '1-0' : '0-1'))

  const winFor = (winner: Side, reason: string): End => ({ result: winner === 'white' ? '1-0' : '0-1', title: winner === side ? 'You won' : `${bot.name} won`, reason })

  const commit = useCallback((uci: string) => {
    const added = addMove(tree, tip, uci)
    if (!added) return false
    const move = view.moves.find((m) => m.uci === uci)!
    let next = added.tree
    if (timed) {
      const remaining = left[turn] - (Date.now() - turnBegan.current) / 1000 + clock.step
      setLeft((l) => ({ ...l, [turn]: remaining }))
      const nodes = next.nodes.slice()
      nodes[added.id] = { ...nodes[added.id]!, clock: Math.max(0, remaining) }
      next = { ...next, nodes }
    }
    turnBegan.current = Date.now()
    soundForMove(move)
    setTree(next)
    setShown(null)
    setHint(null)
    const outcome = outcomeOf(next, added.id)
    if (outcome === 'whiteMates' || outcome === 'blackMates') finish(winFor(outcome === 'whiteMates' ? 'white' : 'black', REASONS[outcome]), next)
    else if (outcome) finish({ result: '1/2-1/2', title: 'Draw', reason: REASONS[outcome] }, next)
    return true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, tip, view, left, turn, timed, finish])

  // The bot's turn.
  const commitRef = useRef(commit)
  commitRef.current = commit
  useEffect(() => {
    if (end || turn === side) return
    let current = true
    const pause = drill ? 300 : thinkingTime(view.moves.length, node.ply, timed ? left[turn] : null)
    const setup = { fen: tree.nodes[0]!.fen, moves: movesTo(tree, tip), chess960: tree.chess960 }
    const ask = () => backend.botMove(setup, bot.mind, settings.rating)
    Promise.all([ask().catch(ask), new Promise((r) => setTimeout(r, pause))]).then(
      ([uci]) => { if (current) commitRef.current(uci) },
      (e) => { if (current) tell(message(e), true) },
    )
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, end])

  // The clocks.
  const [, redraw] = useState(0)
  useEffect(() => {
    if (!timed || end) return
    const timer = setInterval(() => {
      const remaining = left[turn] - (Date.now() - turnBegan.current) / 1000
      if (turn === side && remaining < 20 && !warned.current) { warned.current = true; sounds.lowTime() }
      if (remaining <= 0) {
        setLeft((l) => ({ ...l, [turn]: 0 }))
        const winner = timeUp(node.fen, turn)
        if (winner === 'draw') finish({ result: '1/2-1/2', title: 'Draw', reason: 'on time, but a bare king cannot win' }, tree)
        else finish(winFor(winner, 'on time'), tree)
      }
      redraw((n) => n + 1)
    }, 100)
    return () => clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timed, end, turn, left, tree])

  // Leaving the screen or closing the app puts the game aside, with the clocks stopped.
  const aside = () => {
    const used = timed ? (Date.now() - turnBegan.current) / 1000 : 0
    return end || tip === 0 ? '' : pack(match, tree, { ...left, [turn]: Math.max(1, left[turn] - used) })
  }
  const asideRef = useRef(aside)
  asideRef.current = aside
  useEffect(() => {
    if (!drill) setAside(asideRef.current())
  }, [tree, end, drill, setAside])
  useEffect(() => () => { if (!drill) setAside(asideRef.current()) }, [drill, setAside])

  const time = (s: Side) => (timed ? Math.max(0, left[s] - (s === turn && !end ? (Date.now() - turnBegan.current) / 1000 : 0)) : null)

  const undo = () => {
    // Take back to the player's previous turn.
    const steps = turn === side ? 2 : 1
    let to = tip
    for (let i = 0; i < steps && tree.nodes[to]!.parent !== null; i++) to = tree.nodes[to]!.parent!
    const moves = movesTo(tree, to)
    let fresh = { tree: newTree(tree.nodes[0]!.fen, tree.chess960), id: 0 }
    for (const m of moves) fresh = addMove(fresh.tree, fresh.id, m)!
    setTree(fresh.tree)
    setSlipped(false)
    setShown(null)
    setHint(null)
    turnBegan.current = Date.now()
  }
  const askHint = async () => {
    const setup = { fen: tree.nodes[0]!.fen, moves: movesTo(tree, tip), chess960: tree.chess960 }
    const found = await backend.analyse(setup, { kind: 'nodes', value: 800_000 }, 1, () => {}).catch((e) => void tell(message(e), true))
    const uci = found?.lines[0]?.pv[0]
    if (uci) setHint({ from: uci.slice(0, 2), to: uci.slice(2, 4), tone: 'best' })
  }

  const looking = shown ?? tip
  const seen = tree.nodes[looking]!
  const current = looking === tip
  const seenView = current ? view : viewOf(seen.fen, tree.chess960)
  const canUndo = !end && movesTo(tree, tip).length >= (turn === side ? 2 : 1)
  const last = seen.uci ? { from: seen.uci.slice(0, 2), to: seen.uci.slice(2, 4) } : null
  const bar = (s: Side) => (
    <PlayerBar name={s === side ? 'You' : bot.name} rating={s === side ? null : String(bot.rating)} side={s} fen={seen.fen} pieceSet={settings.pieces}
      clock={time(s)} running={!end && s === turn} note={!end && s !== side && s === turn && !timed ? 'thinking…' : undefined} />
  )
  return (
    <div className="table">
      <div className="side-board">
        {bar(other(side))}
        <div className="stage" style={{ position: 'relative' }}>
          <Board fen={seen.fen} orientation={side} moves={seenView.moves} check={seenView.check} movable={current && !end ? side : null}
            lastMove={last} arrows={hint && current ? [hint] : []} pieceSet={settings.pieces} coordinates={settings.coordinates} onMove={commit} />
          {end && veil && (
            <div className="veil" onClick={() => setVeil(false)}>
              <div className="card" onClick={(e) => e.stopPropagation()}>
                <div><h2 style={{ fontSize: 26 }}>{drill ? (passed ? 'You did it' : 'Not this time') : end.title}</h2><p className="quiet" style={{ marginTop: 4 }}>{end.reason[0]!.toUpperCase() + end.reason.slice(1)}</p></div>
                {saved !== null && <button className="btn main big" onClick={() => void openGame(saved, true)}>Review game</button>}
                <button className={drill ? 'btn main big' : 'btn'} onClick={onAgain}>{drill ? 'Start again' : `Play ${bot.name} again`}</button>
                <button className="btn plain" onClick={onLeave}>{drill ? 'Back to Learn' : 'Choose another opponent'}</button>
              </div>
            </div>
          )}
        </div>
        {bar(side)}
      </div>
      <aside className="panel">
        <div className="verdict" style={{ minHeight: 0 }}>
          <h2>{drill ? drill.name : end ? `${end.title} ${end.reason}` : `Playing ${bot.name}`}</h2>
          <p className="quiet">{drill ? drill.lesson : end ? 'Review the game to see where it was decided.' : bot.about}</p>
          {drill && <p><strong>{drill.goal === 'win' ? 'Your goal is to win.' : 'Your goal is a draw.'}</strong></p>}
          {slipped && <p style={{ color: 'var(--bad)' }}>{drill?.goal === 'win' ? 'That lets the win slip.' : 'That loses.'} Take it back and look again.</p>}
        </div>
        <div className="panel-body"><MoveList tree={tree} at={looking} review={null} onPick={(id) => setShown(id === tip ? null : id)} /></div>
        <div className="transport">
          {end && drill ? <><button className="btn main grow" onClick={onAgain}>Start again</button><button className="btn" onClick={onLeave}>Back to Learn</button></> : end ? (
            <><button className="btn main grow" disabled={saved === null} onClick={() => saved !== null && void openGame(saved, true)}>Review game</button><button className="btn" onClick={onLeave}>New game</button></>
          ) : (
            <>
              <button className="btn grow" disabled={!canUndo} onClick={undo}><Undo2 size={17} />Take back</button>
              <button className="btn grow" disabled={turn !== side} onClick={() => void askHint()}><Lightbulb size={17} />Hint</button>
              {drill
                ? <button className="btn grow" onClick={onLeave}>Leave</button>
                : <button className="btn grow" onClick={() => finish(winFor(other(side), 'you resigned'), tree)}><Flag size={16} />Resign</button>}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}
