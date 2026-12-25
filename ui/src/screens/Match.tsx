import { BookOpen, Flag, Lightbulb, MessageCircle, MessageCircleOff, Undo2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Board, type Arrow } from '../board/Board'
import { premoveIn, type Premove } from '../board/premoves'
import { backend, message } from '../lib/backend'
import { printed } from '../lib/classes'
import { pick, recallText, remark, remembered, repliesIn, type Book, type Slip } from '../lib/book'
import { SESSA, thinkingTime, type Bot } from '../lib/bots'
import { against, climb, grainsOf, sessaLevel, type BotGame } from '../lib/climb'
import { tooFar } from '../lib/guard'
import { goBack, pack, timeUp, type Help, type MatchSetup } from '../lib/match'
import { START_FEN, viewOf, writePgn } from '../lib/rules'
import { opponentOf, place } from '../lib/repertoire'
import { recordName } from '../lib/scout'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import { fresh, greeting, leadOf, momentOf, moodOf, openingTitle, speak, type Moment } from '../lib/talk'
import { addMove, endOf, mainline, movesTo, outcomeOf } from '../lib/tree'
import type { Card, GameTree, Outcome, Review, Score, Side } from '../lib/types'
import { Figure } from '../parts/Figure'
import { Grain } from '../parts/Logo'
import { MoveList } from '../parts/MoveList'
import { PlayerBar } from '../parts/Players'

interface End { result: string; title: string; reason: string }
/** What a finished game changed: grains earned, Sessa's next level, or a win that does not count. */
interface News { gained: number; total: number; next: Bot | null; level: number | null; helped: boolean }

const REASONS: Record<Outcome, string> = {
  whiteMates: 'by checkmate', blackMates: 'by checkmate', stalemate: 'by stalemate',
  insufficientMaterial: 'neither side can give mate', fiftyMoves: 'by the fifty-move rule', repetition: 'by repetition',
}

/** How long a bot's words stay when nothing new is said, in plies. */
const WORDS_STAY = 8
/** By now an opening has earned its name. */
const NAMED = 8
/** With less time than this, "Are you sure?" would cost more than it saves. */
const TOO_SHORT = 20
/** Without a clock, a bot says something once when its opponent thinks for this long, in milliseconds. */
const LONG_THINK = 75_000
/** Shorter games have nothing to review. */
const WORTH_REVIEWING = 8
/** A premove is played this long after the other side's move, in milliseconds, so that the move can be seen. */
const PREMOVE_PAUSE = 110
/** Moves played from memory come quickly. */
const FROM_MEMORY = 500

/** What a bot plays from memory in a position, and what there is to say about it. */
async function recall(book: Book | undefined, fen: string, side: Side): Promise<{ uci: string; note: string | null } | null> {
  if (!book) return null
  if (book.kind === 'lines') {
    const uci = pick(repliesIn(book.lines, fen))
    return uci ? { uci, note: null } : null
  }
  const moves = await backend.rivalMoves(book.site, book.name, fen, side, book.speed)
  const uci = pick(moves.map((m) => ({ uci: m.uci, weight: m.white + m.draws + m.black })))
  return uci ? { uci, note: remark(moves, uci) } : null
}

interface Props { match: MatchSetup; onLeave: () => void; onAgain: (bot: Bot) => void }

export function Match({ match, onLeave, onAgain }: Props) {
  const { bot, side, clock, drill, book } = match
  const lines = book?.kind === 'lines' ? book.lines : null
  const called = bot.rival ? 'The bot' : bot.name
  const theirs = opponentOf(side)
  const { settings, change, tell, setAside } = useStore()
  const [tree, setTree] = useState(match.tree)
  const [shown, setShown] = useState<number | null>(null) // looking back at an earlier move
  const [end, setEnd] = useState<End | null>(null)
  const [saved, setSaved] = useState<number | null>(null)
  const [hint, setHint] = useState<Arrow | null>(null)
  const [veil, setVeil] = useState(true)
  const [left, setLeft] = useState(match.left ?? { white: clock.base, black: clock.base })
  /** A question that waits for an answer: a big mistake, or a move that leaves the prepared line. */
  const [doubt, setDoubt] = useState<{ prepared: string | null } | null>(null)
  const [premove, setPremove] = useState<Premove | null>(null)
  const [memory, setMemory] = useState<string | null>(null) // what is known about a rival's last move
  const slips = useRef<Slip[]>([])
  const [news, setNews] = useState<News | null>(null)
  const turnBegan = useRef(Date.now())
  const warned = useRef(false)
  const help = useRef(new Set<Help>(match.help))

  const tip = endOf(tree, 0)
  const node = tree.nodes[tip]!
  const view = viewOf(node.fen, tree.chess960)
  const turn: Side = view.whiteToMove ? 'white' : 'black'
  const timed = clock.base > 0
  const setup = { fen: tree.nodes[0]!.fen, moves: movesTo(tree, tip), chess960: tree.chess960 }

  // What the bot says. It speaks a moment after the move, as people do.
  const chat = useRef(fresh())
  const [words, setWords] = useState<{ text: string; ply: number } | null>(null)
  const [quiet, setQuiet] = useState<string | null>(null) // a position it has already seen, after a move was taken back
  const seated = useRef(true)
  useEffect(() => { seated.current = true; return () => { seated.current = false } }, [])
  const say = useCallback((moment: Moment, ply: number) => {
    if (drill || bot.rival || !seated.current || !useStore.getState().settings.talk) return
    const text = speak(bot.id, moment, ply, chat.current)
    if (!text) return
    const { lines, kinds } = chat.current
    chat.current = { lines: [...lines, text], kinds: [...kinds, moment.kind], at: ply }
    setWords({ text, ply })
    sounds.say()
  }, [bot, drill])
  const moment = useMemo(() => (drill || node.fen === quiet ? null : momentOf(tree, tip, theirs)), [drill, tree, tip, theirs, quiet, node.fen])
  // Someone who has just taken something back is over it.
  const previous = useMemo(() => (drill || !node.parent || node.san.includes('x') ? undefined : momentOf(tree, node.parent, theirs)?.kind), [drill, tree, node.parent, node.san, theirs])
  const before = useRef<BotGame[]>([])
  useEffect(() => {
    if (drill) return
    let current = true
    backend.botGames().then((games) => {
      before.current = games
      if (current && match.tree.nodes.length === 1) say({ kind: greeting(against(games, recordName(bot))) }, 0)
    }, () => {})
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  useEffect(() => {
    if (drill || end || !node.ply || node.fen === quiet) return
    let current = true
    const timer = setTimeout(async () => {
      if (moment) return say(moment, node.ply)
      if (node.ply < NAMED || node.ply > NAMED + 6 || chat.current.kinds.includes('opening') || tree.nodes[0]!.fen !== START_FEN) return
      const name = (await backend.openings(setup).catch(() => null))?.names.findLast((n) => n)?.name
      if (current && name) say({ kind: 'opening', opening: printed(openingTitle(name)) }, node.ply)
    }, 380)
    return () => { current = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, end])
  useEffect(() => {
    if (drill || end || timed || turn !== side || !node.ply) return
    const timer = setTimeout(() => say({ kind: 'waiting' }, node.ply), LONG_THINK)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, end])

  const won = (result: string) => result === (side === 'white' ? '1-0' : '0-1')
  const finish = useCallback((outcome: End, final: GameTree) => {
    setEnd(outcome)
    setHint(null)
    setDoubt(null)
    setPremove(null)
    const mine = won(outcome.result)
    const drawn = outcome.result === '1/2-1/2'
    const passed = mine || (drill?.goal === 'draw' && drawn)
    ;(passed ? sounds.win : drawn ? sounds.draw : sounds.loss)()
    if (drill && passed) backend.recordRun(`drill:${drill.id}`, 1).catch((e) => tell(message(e), true))
    if (endOf(final, 0) === 0 || drill) return
    setTimeout(() => say({ kind: mine ? 'beaten' : drawn ? 'draw' : outcome.reason === 'you resigned' ? 'resigned' : 'won' }, 9999), 700)
    const names = { [side]: 'You', [theirs]: recordName(bot) } as Record<Side, string>
    const day = new Date(match.started)
    const used = [...help.current].join(', ')
    const headers: [string, string][] = [
      ['Event', lines ? 'Opening practice' : 'Game against a bot'], ['Site', 'Sessa Chess'], ['Date', `${day.getFullYear()}.${String(day.getMonth() + 1).padStart(2, '0')}.${String(day.getDate()).padStart(2, '0')}`],
      ['White', names.white], ['Black', names.black], ['Result', outcome.result], [side === 'white' ? 'BlackElo' : 'WhiteElo', String(bot.rating)],
      ...(used ? [['Help', used[0]!.toUpperCase() + used.slice(1)] as [string, string]] : []), ...final.headers,
    ]
    backend.saveGame({
      source: 'bot', externalId: String(match.started), url: null, pgn: writePgn({ ...final, headers, result: outcome.result }),
      white: names.white, black: names.black, whiteRating: side === 'black' ? bot.rating : null, blackRating: side === 'white' ? bot.rating : null,
      result: outcome.result, ending: outcome.reason, speed: '', timeControl: timed ? `${clock.base}+${clock.step}` : '-', rated: false, playedAt: Math.floor(match.started / 1000),
    }, 'You').then(async (id) => {
      setSaved(id)
      useStore.setState((s) => ({ libraryVersion: s.libraryVersion + 1 }))
      const games = await backend.botGames()
      // A game from a position of your own is not among them, and neither is opening practice.
      if (!games.some((g) => g.id === id)) return
      if (bot.rival) return
      const [was, is] = [climb(before.current), climb(games)]
      const level = bot.id === SESSA.id ? sessaLevel(games, useStore.getState().settings.rating) : null
      setNews({ gained: is.grains - was.grains, total: is.grains, next: is.next, level, helped: mine && Boolean(used) && !was.beaten.has(bot.id) })
    }).catch((e) => tell(message(e), true))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bot, side, clock, drill, match.started, timed, tell, say])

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
  const passed = end && drill && (drill.goal === 'draw' ? end.result === '1/2-1/2' : won(end.result))

  const winFor = (winner: Side, reason: string): End => ({ result: winner === 'white' ? '1-0' : '0-1', title: winner === side ? 'You won' : `${called} won`, reason })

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

  // While the player thinks, the engine quietly finds out what the position is worth, to judge the move that follows.
  const guarded = settings.guard && !drill && !end
  const known = useRef<{ fen: string; score: Promise<Score | null> } | null>(null)
  const trusted = useRef('') // the position after a move the player stands by
  const worth = (nodes: number) => backend.analyse(setup, { kind: 'nodes', value: nodes }, 1, () => {}).then((s) => s.lines[0]?.score ?? null, () => null)
  useEffect(() => {
    if (guarded && turn === side) known.current = { fen: node.fen, score: worth(250_000) }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, guarded])
  // Prepared moves that are due count as practised when they are played in a game, once each.
  const cards = useRef<Promise<Card[]> | null>(null)
  const answered = useRef(new Set<number>())
  useEffect(() => { if (lines) cards.current = backend.cards('opening', true).catch(() => []) }, [lines])
  /** Looks at the player's last move: what they had prepared instead, or null if there is nothing to say. */
  const leftLine = () => {
    if (!lines || node.parent === null || trusted.current === node.fen) return null
    const from = tree.nodes[node.parent]!.fen
    const prepared = repliesIn(lines, from)
    if (!prepared.length) return null
    const right = prepared.some((m) => m.uci === node.uci)
    void cards.current?.then((all) => {
      const card = all.find((c) => c.side === side && place(c.fen) === place(from))
      if (!card || answered.current.has(card.id)) return
      answered.current.add(card.id)
      backend.answerCard(card.id, right).catch((e) => tell(message(e), true))
    })
    if (right) return null
    const { san } = viewOf(from).moves.find((m) => m.uci === prepared[0]!.uci)!
    slips.current.push({ move: Math.ceil(node.ply / 2), played: node.san, prepared: san })
    return san
  }
  /** Whether the player's last move throws a lot away. */
  const doubtful = async () => {
    const was = known.current
    if (!guarded || node.parent === null || was?.fen !== tree.nodes[node.parent]!.fen || trusted.current === node.fen) return false
    if (timed && left[side] < TOO_SHORT) return false
    const [first, now] = [await was.score, await worth(180_000)]
    return Boolean(first && now && tooFar(first, now, side))
  }

  // The bot's turn.
  const commitRef = useRef(commit)
  commitRef.current = commit
  useEffect(() => {
    if (end || turn === side || doubt) return
    let current = true
    const prepared = leftLine()
    if (prepared) { setDoubt({ prepared }); sounds.doubt(); return }
    const wait = (time: number) => new Promise((r) => setTimeout(r, time))
    const began = Date.now()
    const ask = () => backend.botMove(setup, bot.mind, settings.rating)
    const stop = doubtful()
    void stop.then((yes) => { if (yes && current) { setDoubt({ prepared: null }); sounds.doubt() } })
    const choose = async () => {
      const known = await recall(book, node.fen, turn).catch(() => null)
      const pause = drill ? 300 : thinkingTime(view.moves.length, node.ply, timed ? left[turn] : null)
      const uci = known?.uci ?? (await ask().catch(ask))
      await wait((known ? Math.min(pause, FROM_MEMORY) : pause) - (Date.now() - began))
      return { uci, note: known?.note ?? null }
    }
    Promise.all([choose(), stop]).then(
      ([{ uci, note }, stopped]) => { if (current && !stopped) { setMemory(note ?? (bot.rival ? `This position is new to them, so the bot plays like anyone rated ${bot.rating}.` : null)); commitRef.current(uci) } },
      (e) => { if (current) tell(message(e), true) },
    )
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, end, doubt])

  // A move made in advance, as soon as it is the player's turn.
  useEffect(() => {
    if (!premove || turn !== side || end) return
    const timer = setTimeout(() => {
      setPremove(null)
      const uci = premoveIn(view.moves, premove)
      if (!uci) return
      // Someone who moves in advance has decided to take the risk.
      trusted.current = addMove(tree, tip, uci)!.tree.nodes.at(-1)!.fen
      commitRef.current(uci)
    }, PREMOVE_PAUSE)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen, premove, end])

  // The clocks. They stand still while a question is open.
  const [, redraw] = useState(0)
  const ticking = timed && !end && !doubt
  useEffect(() => {
    if (!ticking) return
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
  }, [ticking, turn, left, tree])
  const time = (s: Side) => (timed ? Math.max(0, left[s] - (s === turn && ticking ? (Date.now() - turnBegan.current) / 1000 : 0)) : null)

  // Leaving the screen or closing the app puts the game aside, with the clocks stopped.
  const aside = () => (end || tip === 0 ? '' : pack(match, tree, timed ? { ...left, [turn]: Math.max(1, time(turn)!) } : left, [...help.current]))
  const asideRef = useRef(aside)
  asideRef.current = aside
  useEffect(() => {
    if (!drill) setAside(asideRef.current())
  }, [tree, end, drill, setAside])
  useEffect(() => () => { if (!drill) setAside(asideRef.current()) }, [drill, setAside])

  const rewind = (plies: number) => {
    const back = goBack(tree, plies)
    setTree(back.tree)
    setQuiet(back.tree.nodes[back.id]!.fen)
    setSlipped(false)
    setShown(null)
    setHint(null)
    setDoubt(null)
    setPremove(null)
    setMemory(null)
    turnBegan.current = Date.now()
  }
  const undo = () => {
    // Take back to the player's previous turn.
    help.current.add('moves taken back')
    rewind(turn === side ? 2 : 1)
    say({ kind: 'takeback' }, node.ply)
  }
  const thinkAgain = () => {
    if (!doubt?.prepared) help.current.add('warnings')
    if (timed) setLeft((l) => ({ ...l, [side]: l[side] - clock.step }))
    rewind(1)
  }
  const playOn = () => {
    trusted.current = node.fen
    turnBegan.current = Date.now()
    setDoubt(null)
  }
  const askHint = async () => {
    help.current.add('hints')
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
  const early = settings.premoves && timed && !drill && !end && !doubt && current ? side : null
  const farewell: Moment | null = end && { kind: end.result === '1/2-1/2' ? 'draw' : won(end.result) ? 'beaten' : 'won' }
  const mood = !drill && !end && tip === 0 && turn === side ? 'pleased' : moodOf(farewell ?? moment, leadOf(node.fen, theirs), !end && turn !== side && !doubt, previous)
  const bar = (s: Side) => (
    <PlayerBar name={s === side ? 'You' : bot.rival ? recordName(bot) : bot.name} rating={s === side ? null : String(bot.rating)} side={s} fen={seen.fen} pieceSet={settings.pieces}
      face={s === side ? undefined : <Figure who={bot.id} mood={mood} tag={bot.name[0]} />}
      clock={time(s)} running={!end && s === turn} note={!end && s !== side && s === turn && !timed && !doubt ? 'thinking…' : undefined} />
  )
  const talking = !drill && settings.talk && words && (end || node.ply - words.ply < WORDS_STAY)
  const ending = end && !drill && saved !== null && mainline(tree).length > WORTH_REVIEWING && <Verdict game={saved} tree={tree} side={side} called={called} />
  const recalled = end && lines && tip !== 0 && <p className="news"><BookOpen size={20} /><span>{recallText(remembered(tree, lines, side, slips.current))}</span></p>
  const inLine = lines && !end && (repliesIn(lines, node.fen).length > 0 || (doubt?.prepared ?? null) !== null)
  const leave = bot.rival ? 'Back to their games' : lines ? 'Back to your openings' : 'Choose another opponent'
  const depart = () => { onLeave(); if (bot.rival || lines) useStore.getState().go(bot.rival ? 'scout' : 'openings') }
  return (
    <div className="table">
      <div className="side-board">
        {bar(theirs)}
        <div className="stage" style={{ position: 'relative' }}>
          <Board fen={seen.fen} orientation={side} moves={seenView.moves} check={seenView.check} movable={current && !end && !doubt ? side : null}
            lastMove={last} arrows={hint && current ? [hint] : []} pieceSet={settings.pieces} coordinates={settings.coordinates} onMove={commit}
            premovable={early} premove={current ? premove : null} onPremove={setPremove} />
          {end && veil && (
            <div className="veil" onClick={() => setVeil(false)}>
              <div className="card ending" onClick={(e) => e.stopPropagation()}>
                <div className="ending-top">
                  {!drill && <span className="perch"><Figure who={bot.id} mood={mood} tag={bot.name[0]} /></span>}
                  <div><h2>{drill ? (passed ? 'You did it' : 'Not this time') : end.title}</h2><p className="quiet">{end.reason[0]!.toUpperCase() + end.reason.slice(1)}</p></div>
                </div>
                {news && <NewsLine news={news} bot={bot} />}
                {recalled}
                {ending}
                {saved !== null && <button className="btn main big" onClick={() => void useStore.getState().openGame(saved, true)}>Review game</button>}
                {news && news.gained > 0 && news.next && <button className="btn" onClick={() => onAgain(news.next!)}>Play {news.next.name} next</button>}
                <button className={drill ? 'btn main big' : 'btn'} onClick={() => onAgain(bot)}>{drill ? 'Start again' : bot.rival || lines ? 'Play again' : `Play ${bot.name} again`}</button>
                <button className="btn plain" onClick={drill ? onLeave : depart}>{drill ? 'Back to Learn' : leave}</button>
              </div>
            </div>
          )}
        </div>
        {doubt ? (
          <div className="player doubt" role="alertdialog" aria-label={doubt.prepared ? 'That leaves your line' : 'Are you sure?'}>
            <strong>{doubt.prepared ? 'That leaves your line.' : 'Are you sure?'}</strong><span className="grow">{doubt.prepared ? `You prepared ${doubt.prepared}.` : 'That gives a lot away.'}</span>
            <button className="btn small main" autoFocus onClick={thinkAgain}>Take it back</button>
            <button className="btn small" onClick={playOn}>Play it anyway</button>
          </div>
        ) : bar(side)}
      </div>
      <aside className="panel">
        {drill ? (
          <div className="verdict" style={{ minHeight: 0 }}>
            <h2>{drill.name}</h2>
            <p className="quiet">{drill.lesson}</p>
            <p><strong>{drill.goal === 'win' ? 'Your goal is to win.' : 'Your goal is a draw.'}</strong></p>
            {slipped && <p style={{ color: 'var(--bad)' }}>{drill.goal === 'win' ? 'That lets the win slip.' : 'That loses.'} Take it back and look again.</p>}
          </div>
        ) : (
          <div className="seat across">
            <span className="perch"><Figure who={bot.id} mood={mood} tag={bot.name[0]} /></span>
            <div>
              <h2>{bot.name} <span className="quiet">{bot.rating}</span></h2>
              <div aria-live="polite">{talking ? <p key={words.text} className="bubble">{words.text}</p> : <p className="quiet">{(!end && memory) || bot.about}</p>}</div>
            </div>
            {!bot.rival && <button className="icon-btn hush" title={settings.talk ? 'Ask for quiet' : 'Let the bots talk'} onClick={() => change({ talk: !settings.talk })}>{settings.talk ? <MessageCircle size={16} /> : <MessageCircleOff size={16} />}</button>}
          </div>
        )}
        {lines && !end && <p className="in-line"><BookOpen size={16} />{inLine ? book!.kind === 'lines' && book!.title : 'Your line ends here. From now on you both think for yourselves.'}</p>}
        {end && !veil && ending && <div className="after"><h3>{end.title} {end.reason}</h3>{recalled}{ending}</div>}
        <div className="panel-body"><MoveList tree={tree} at={looking} review={null} onPick={(id) => setShown(id === tip ? null : id)} /></div>
        <div className="transport">
          {end && drill ? <><button className="btn main grow" onClick={() => onAgain(bot)}>Start again</button><button className="btn" onClick={onLeave}>Back to Learn</button></> : end ? (
            <><button className="btn main grow" disabled={saved === null} onClick={() => saved !== null && void useStore.getState().openGame(saved, true)}>Review game</button><button className="btn" onClick={bot.rival || lines ? depart : onLeave}>{bot.rival || lines ? leave : 'New game'}</button></>
          ) : (
            <>
              <button className="btn grow" disabled={!canUndo} onClick={undo}><Undo2 size={17} />Take back</button>
              <button className="btn grow" disabled={turn !== side} onClick={() => void askHint()}><Lightbulb size={17} />Hint</button>
              {drill
                ? <button className="btn grow" onClick={onLeave}>Leave</button>
                : <button className="btn grow" onClick={() => finish(winFor(theirs, 'you resigned'), tree)}><Flag size={16} />Resign</button>}
            </>
          )}
        </div>
      </aside>
    </div>
  )
}

/** What the game changed on the climb, or at Sessa's table. */
function NewsLine({ news, bot }: { news: News; bot: Bot }) {
  if (news.gained > 0) {
    return <p className="news"><Grain size={26} /><span><strong>{bot.name} is beaten.</strong> {grainsOf(bot) === 1 ? 'One grain' : `${grainsOf(bot)} grains`} for you{news.total > news.gained ? `, ${news.total} in all.` : ', the first of many.'}</span></p>
  }
  if (news.level !== null && news.level !== bot.rating) return <p className="news">Next time Sessa plays {news.level > bot.rating ? 'a little stronger' : 'a little gentler'}, at {news.level}.</p>
  if (news.helped) return <p className="news">You had help, so {bot.id === SESSA.id ? 'Sessa stays at this level' : `${bot.name}’s grains are still to be earned`}.</p>
  return null
}

const verdicts = new Map<number, Promise<Review>>()

/** Reviews a game as soon as it is over: how well both played, and where it was decided. */
function Verdict({ game, tree, side, called }: { game: number; tree: GameTree; side: Side; called: string }) {
  const { settings, openGame } = useStore()
  const [review, setReview] = useState<Review | null>(null)
  const [share, setShare] = useState<number | null>(0)
  useEffect(() => {
    let current = true
    let work = verdicts.get(game)
    if (!work) {
      const moves = mainline(tree).slice(1).map((id) => tree.nodes[id]!.uci)
      work = backend.review({ fen: tree.nodes[0]!.fen, moves, chess960: tree.chess960 }, settings.reviewNodes, game, ({ done, total }) => { if (current) setShare(done / total) })
      verdicts.set(game, work)
      work.then(() => useStore.setState((s) => ({ libraryVersion: s.libraryVersion + 1 })), () => verdicts.delete(game))
    }
    work.then((r) => { if (current) setReview(r) }, () => { if (current) setShare(null) })
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game])
  if (!review) return share === null ? null : <div className="looking"><small>Looking through the game</small><div className="progress"><i style={{ width: `${share * 100}%` }} /></div></div>
  const number = (s: Side) => (review[s].accuracy === null ? '–' : `${Math.round(review[s].accuracy)}%`)
  return (
    <div className="outcome">
      <dl><div><dt>Your accuracy</dt><dd>{number(side)}</dd></div><div><dt>{called}’s</dt><dd>{number(opponentOf(side))}</dd></div></dl>
      <p>{review.summary} {review.turningPoint !== null && <button className="link" onClick={() => void openGame(game, true, review.turningPoint! + 1)}>Show me</button>}</p>
    </div>
  )
}
