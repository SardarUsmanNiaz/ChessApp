import { save } from '@tauri-apps/plugin-dialog'
import { ArrowUpToLine, BookmarkPlus, ChevronFirst, ChevronLast, ChevronLeft, ChevronRight, Copy, Download, Ellipsis, FlipVertical2, Grid2x2Plus, Power, Swords, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { Board, type Arrow } from '../board/Board'
import { backend, message } from '../lib/backend'
import { isBlank } from '../lib/boards'
import { asGood } from '../lib/judge'
import { CLASSES, CLASS_ORDER, ERRORS, scoreText, winChance } from '../lib/classes'
import { START_FEN, nameLine, viewOf, writePgn } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import { addLine, addMove, header, isMainline, mainline, movesTo, promote, removeFrom, setComment, setGlyph } from '../lib/tree'
import type { GameRow as Row, GameTree, Review, ReviewedMove, Side, Theory } from '../lib/types'
import { BoardTabs } from '../parts/BoardTabs'
import { Editor } from '../parts/Editor'
import { Explorer } from '../parts/Explorer'
import { GameRow } from '../parts/GameRow'
import { Graph } from '../parts/Graph'
import { Intake } from '../parts/Intake'
import { Menu } from '../parts/Menu'
import { MoveList } from '../parts/MoveList'
import { PlayerBar, playerOf } from '../parts/Players'
import { Rim } from '../parts/Rim'
import { Tablebase } from '../parts/Tablebase'
import { useEngine } from '../parts/useEngine'

interface Retry { index: number; state: 'trying' | 'checking' | 'right' | 'wrong'; san?: string }

export function Game() {
  const board = useStore((s) => s.board)
  // The position being changed, and the board it belongs to.
  const [editing, setEditing] = useState<{ board: number; fen: string } | null>(null)
  return (
    <div className="workspace">
      <BoardTabs />
      <div className="table">{editing?.board === board ? <Editor key={board} fen={editing.fen} onLeave={() => setEditing(null)} /> : <Workspace key={board} onEdit={(fen) => setEditing({ board, fen })} />}</div>
    </div>
  )
}

function Workspace({ onEdit }: { onEdit: (fen: string) => void }) {
  const { tree, at, review, tab, orientation, settings, row, board, reviewing, startReview, keepGame, playPosition, select, setTree, setTab, flip, tell } = useStore()
  const [engineOn, setEngineOn] = useState(true)
  const progress = reviewing?.board === board ? reviewing : null
  const blank = isBlank({ tree, row })
  const [retry, setRetry] = useState<Retry | null>(null)
  const [theory, setTheory] = useState<Theory | null>(null)

  const node = tree.nodes[at]!
  const view = viewOf(node.fen, tree.chess960)
  const main = useMemo(() => mainline(tree), [tree])
  const index = main.indexOf(at) // the reviewed position, or -1 inside a variation
  const live = useEngine(tab === 'analysis' && engineOn && !progress && !blank)
  const verdict = index > 0 ? review?.moves[index - 1] : undefined
  const reviewed = verdict?.uci === node.uci ? verdict : undefined

  const show = useCallback((id: number) => {
    const next = tree.nodes[id]!
    if (next.parent === at && next.san) {
      soundForMove({ capture: next.san.includes('x'), check: /[+#]/.test(next.san), castle: next.san.startsWith('O'), promotion: next.san.includes('=') ? 'q' : null })
    } else if (id !== at) sounds.move()
    setRetry(null)
    select(id)
  }, [tree, at, select])

  const step = useCallback((by: 'first' | 'back' | 'next' | 'last') => {
    const target = { first: 0, back: node.parent ?? 0, next: node.children[0] ?? at, last: main.at(-1)! }[by]
    if (target !== at) show(target)
  }, [node, at, main, show])

  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey) return
      const action = { ArrowLeft: 'back', ArrowRight: 'next', ArrowUp: 'first', ArrowDown: 'last' }[e.key]
      if (action) { e.preventDefault(); step(action as 'back') }
      else if (e.key === 't') flip()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [step, flip])

  useEffect(() => {
    let current = true
    const setup = { fen: tree.nodes[0]!.fen, moves: movesTo(tree, at), chess960: tree.chess960 }
    if (!tree.chess960) backend.openings(setup).then((t) => current && setTheory(t), () => {})
    return () => { current = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node.fen])
  const opening = theory?.names.findLast(Boolean)

  const play = (uci: string) => {
    if (retry) return void judge(uci)
    const added = addMove(tree, at, uci)
    if (!added) return
    const move = view.moves.find((m) => m.uci === uci)
    if (move) soundForMove(move)
    setTree(added.tree, added.id)
  }

  /** Checks a second attempt at a mistake: the best move is right, and so is anything as good. */
  const judge = async (uci: string) => {
    const target = review!.moves[retry!.index]!
    const move = view.moves.find((m) => m.uci === uci)!
    soundForMove(move)
    if (uci === target.bestUci) {
      sounds.right()
      return setRetry({ ...retry!, state: 'right', san: move.san })
    }
    setRetry({ ...retry!, state: 'checking', san: move.san })
    try {
      const good = await asGood(node.fen, uci, target.winBefore, tree.chess960)
      ;(good ? sounds.right : sounds.wrong)()
      setRetry({ ...retry!, state: good ? 'right' : 'wrong', san: move.san })
    } catch (e) {
      tell(message(e), true)
      setRetry(null)
    }
  }

  const beginRetry = () => {
    const i = index - 1
    select(main[i]!)
    setRetry({ index: i, state: 'trying' })
  }

  const learnLine = async () => {
    try {
      const added = await backend.addLine(orientation, movesTo(tree, at), opening?.name ?? 'Your line')
      tell(added ? `${added} ${added === 1 ? 'move' : 'moves'} for ${orientation === 'white' ? 'White' : 'Black'} added. Practise them under Openings.` : 'This line is already in your repertoire.')
    } catch (e) {
      tell(message(e), true)
    }
  }

  const exportPgn = async () => {
    const name = `${playerOf(tree, 'white').name} vs ${playerOf(tree, 'black').name}.pgn`.replace(/[<>:"/\\|?*]/g, '')
    const path = await save({ defaultPath: name, filters: [{ name: 'Chess games', extensions: ['pgn'] }] })
    if (!path) return
    backend.writeFile(path, writePgn(tree)).then(() => tell('Game saved.'), (e) => tell(message(e), true))
  }

  const copy = (text: string, what: string) => void navigator.clipboard.writeText(text).then(() => tell(`${what} copied.`), () => tell('Windows did not allow copying.', true))
  const choices = [
    { label: 'Copy the position', hint: 'FEN', icon: <Copy size={16} />, run: () => copy(node.fen, 'Position') },
    { label: 'Copy the game', hint: 'PGN', icon: <Copy size={16} />, run: () => copy(writePgn(tree), 'Game') },
    { label: 'Save as a file', hint: 'PGN', icon: <Download size={16} />, run: () => void exportPgn() },
    { label: row ? 'Already in your games' : 'Keep in your games', icon: <BookmarkPlus size={16} />, run: () => void keepGame(), disabled: Boolean(row) || main.length < 2 },
    { label: 'Play from here', icon: <Swords size={16} />, run: () => playPosition(node.fen, tree.chess960), disabled: !view.moves.length },
    { label: 'Change the position', icon: <Grid2x2Plus size={16} />, run: () => onEdit(node.fen), disabled: tree.chess960 },
  ]

  const arrows: Arrow[] = []
  if (tab === 'review' && reviewed?.bestUci && !retry && ERRORS.has(reviewed.class)) {
    // Shown over the position after the move, as "this was the idea instead".
    arrows.push({ from: reviewed.bestUci.slice(0, 2), to: reviewed.bestUci.slice(2, 4), tone: 'best' })
  }
  const topMove = live?.lines[0]?.pv[0]
  if (tab === 'analysis' && engineOn && topMove) arrows.push({ from: topMove.slice(0, 2), to: topMove.slice(2, 4), tone: 'best' })

  const score = (tab === 'analysis' ? live?.lines[0]?.score : null) ?? (index >= 0 ? review?.scores[index] : null) ?? null
  const last = node.uci && !retry ? { from: node.uci.slice(0, 2), to: landing(node.uci, node.san, node.ply) } : null
  const [top, bottom]: Side[] = orientation === 'white' ? ['black', 'white'] : ['white', 'black']
  const clockOf = (side: Side) => {
    for (let id: number | null = at; id !== null; id = tree.nodes[id]!.parent) {
      const n = tree.nodes[id]!
      if (n.clock !== null && (n.ply % 2 === 1) === (side === 'white')) return n.clock
    }
    return null
  }
  const overview = tab === 'review' && review && index === 0 && !retry
  const graph = review && <Graph review={review} index={Math.max(0, index)} onPick={(i) => main[i] !== at && show(main[i]!)} />
  const bar = (side: Side) => <PlayerBar {...playerOf(tree, side)} side={side} fen={node.fen} pieceSet={settings.pieces} clock={clockOf(side)} />

  return (
    <>
      <div className="side-board">
        {bar(top!)}
        <div className="stage">
          <Rim score={score} orientation={orientation} />
          <Board
            fen={node.fen} orientation={orientation} moves={view.moves} check={view.check} lastMove={last} arrows={arrows}
            movable={progress || (retry && retry.state !== 'trying') ? null : 'both'}
            badge={tab === 'review' && reviewed && last && !retry ? { square: last.to, kind: reviewed.class } : null}
            pieceSet={settings.pieces} coordinates={settings.coordinates} onMove={play}
          />
        </div>
        {bar(bottom!)}
      </div>
      {blank ? <Start onEdit={() => onEdit(node.fen)} /> : <aside className="panel">
        <div className="tabs" role="tablist">
          {(['review', 'analysis', 'openings'] as const).map((t) => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setTab(t); setRetry(null) }}>{t[0]!.toUpperCase() + t.slice(1)}</button>
          ))}
          <Menu title="Copy, save or play on" icon={<Ellipsis size={18} />} choices={choices} />
        </div>
        {tab === 'review' && !review && <StartReview tree={tree} row={row} moves={main.length - 1} progress={progress} busy={Boolean(reviewing) && !progress} onStart={() => void startReview()} />}
        {tab === 'review' && review && (
          <>
            {retry
              ? <RetryCard retry={retry} target={review.moves[retry.index]!} onAgain={() => setRetry({ ...retry, state: 'trying' })} onDone={() => { setRetry(null); select(main[retry.index + 1]!) }} />
              : index === 0
                ? <Overview review={review} tree={tree} row={row} onNext={() => step('next')} graph={graph} />
                : <Verdict move={reviewed} review={review} index={index} tree={tree} at={at} onRetry={beginRetry}
                    onShowBest={() => {
                      const parent = main[index - 1]!
                      const { bestLine, bestUci } = reviewed!
                      const line = addLine(tree, parent, bestLine.length ? bestLine : [bestUci!])
                      const first = line.tree.nodes[parent]!.children.find((c) => line.tree.nodes[c]!.uci === bestUci)
                      setTree(line.tree, first ?? line.id)
                    }}
                    onKey={(i) => show(main[i + 1]!)} onReturn={() => { let id = at; while (!isMainline(tree, id)) id = tree.nodes[id]!.parent!; show(id) }} />}
            {!overview && graph}
          </>
        )}
        {tab === 'analysis' && (
          <div className="lines">
            <div className="top">
              <button className="icon-btn" aria-pressed={engineOn} title={engineOn ? 'Pause the engine' : 'Start the engine'} onClick={() => setEngineOn(!engineOn)}><Power size={17} /></button>
              <span className="grow">{engineOn ? (live ? `Depth ${live.depth}, ${(live.nps / 1e6).toFixed(1)}M positions a second` : view.moves.length ? 'Thinking…' : 'The game is over here.') : 'Engine paused'}</span>
              {!isMainline(tree, at) && <button className="icon-btn" title="Make this the main line" onClick={() => setTree(promote(tree, at), at)}><ArrowUpToLine size={16} /></button>}
              {at !== 0 && <button className="icon-btn" title="Delete from here" onClick={() => { const r = removeFrom(tree, at); setTree(r.tree, r.id) }}><Trash2 size={16} /></button>}
            </div>
            {live?.lines.map((l, i) => {
              const named = nameLine(node.fen, l.pv.slice(0, 12), tree.chess960)
              const ahead = winChance(l.score) >= 50
              return (
                <div className="line" key={i}>
                  <span className={`val ${ahead ? 'w' : 'b'}`}>{scoreText(l.score)}</span>
                  <span className="sans">
                    {named.map(([m], j) => (
                      <button key={j} onClick={() => { const r = addLine(tree, at, l.pv.slice(0, j + 1)); setTree(r.tree, r.id); soundForMove(m) }}>{m.san}</button>
                    ))}
                  </span>
                </div>
              )
            })}
          </div>
        )}
        {tab === 'analysis' && !tree.chess960 && <Tablebase fen={node.fen} onPlay={play} />}
        {!overview && opening && (
          <div className="opening row"><span className="grow">{opening.name} <span className="faint">{opening.eco}</span></span>
            {tab === 'openings' && at !== 0 && !tree.chess960 && tree.nodes[0]!.fen === START_FEN && <button className="btn small" onClick={() => void learnLine()}>Add to repertoire</button>}</div>
        )}
        {tab === 'openings' && !tree.chess960 && <Explorer fen={node.fen} onPlay={play} />}
        {tab === 'openings' && tree.chess960 && <p className="quiet pad">Chess960 games start from shuffled positions, so there is no opening theory for them.</p>}
        {!overview && <div className="panel-body"><MoveList tree={tree} at={at} review={review} onPick={show} /></div>}
        {tab === 'analysis' && at !== 0 && <Notes key={at} tree={tree} at={at} onChange={(t) => setTree(t, at)} />}
        <div className="transport">
          <button className="icon-btn" title="Start (Up)" onClick={() => step('first')}><ChevronFirst size={20} /></button>
          <button className="icon-btn" title="Back (Left)" onClick={() => step('back')}><ChevronLeft size={20} /></button>
          <button className="icon-btn" title="Forward (Right)" onClick={() => step('next')}><ChevronRight size={20} /></button>
          <button className="icon-btn" title="End (Down)" onClick={() => step('last')}><ChevronLast size={20} /></button>
          <button className="icon-btn" title="Turn the board (T)" onClick={flip}><FlipVertical2 size={18} /></button>
        </div>
      </aside>}
    </>
  )
}

/** What an empty board offers: every way to put something on it. */
function Start({ onEdit }: { onEdit: () => void }) {
  const [recent, setRecent] = useState<Row[]>([])
  const version = useStore((s) => s.libraryVersion)
  useEffect(() => { backend.games({ limit: 5, offset: 0 }).then((p) => setRecent(p.games), () => {}) }, [version])
  return (
    <aside className="panel">
      <div className="panel-body start">
        <h2>What shall we look at?</h2>
        <p className="quiet">Paste it here and it opens. Or just start moving pieces.</p>
        <Intake />
        <button className="wide-choice" onClick={onEdit}><Grid2x2Plus size={20} /><span><strong>Set up a position</strong><small>Place the pieces yourself</small></span></button>
        {recent.length > 0 && <><h3>Your latest games</h3><div className="games compact">{recent.map((g) => <GameRow key={g.id} row={g} compact />)}</div></>}
      </div>
    </aside>
  )
}

const GLYPHS: [number, string, string][] = [[1, '!', 'Good move'], [2, '?', 'Mistake'], [3, '!!', 'Brilliant move'], [4, '??', 'Blunder'], [5, '!?', 'Interesting move'], [6, '?!', 'Doubtful move']]

/** Your own marks and words on a move. They are saved with the game. */
function Notes({ tree, at, onChange }: { tree: GameTree; at: number; onChange: (tree: GameTree) => void }) {
  const { nags, comment } = tree.nodes[at]!
  const [text, setText] = useState(comment)
  const keep = () => { if (text.trim() !== comment) onChange(setComment(tree, at, text.trim())) }
  return (
    <div className="notes">
      <div className="row">{GLYPHS.map(([n, sign, name]) => <button key={n} title={name} aria-pressed={nags.includes(n)} onClick={() => onChange(setGlyph(tree, at, n))}>{sign}</button>)}</div>
      <input className="field" placeholder={`Your note on ${tree.nodes[at]!.san}`} aria-label="Your note" value={text} onChange={(e) => setText(e.target.value)} onBlur={keep} onKeyDown={(e) => e.key === 'Enter' && keep()} />
    </div>
  )
}

/** Where and when a game was played, and how it ended. */
function facts(tree: GameTree, row: Row | null): string {
  const known = (key: string) => { const v = header(tree, key); return v && !v.startsWith('?') ? v : null }
  const year = known('Date')?.slice(0, 4)
  const place = row && row.game.source !== 'pgn' ? null : known('Site')?.startsWith('http') ? null : known('Site') ?? known('Event')
  const result = { '1-0': 'White won', '0-1': 'Black won', '1/2-1/2': 'Draw' }[tree.result]
  return [result, row?.game.ending && result ? { resign: 'by resignation', mate: 'by checkmate', checkmated: 'by checkmate', timeout: 'on time', outoftime: 'on time' }[row.game.ending] : null].filter(Boolean).join(' ')
    + (place ? `${result ? '. ' : ''}${place}` : '') + (year ? `${place || result ? ', ' : ''}${year}` : '')
}

/** Where the moving piece ended up; for castling that is the king's square, not the rook's. */
function landing(uci: string, san: string, ply: number) {
  const rank = ply % 2 === 1 ? '1' : '8'
  if (san.startsWith('O-O-O')) return `c${rank}`
  return san.startsWith('O-O') ? `g${rank}` : uci.slice(2, 4)
}

function StartReview({ tree, row, moves, progress, busy, onStart }: { tree: GameTree; row: Row | null; moves: number; progress: { done: number; total: number } | null; busy: boolean; onStart: () => void }) {
  if (progress) {
    return (
      <div className="centre" style={{ justifyItems: 'stretch' }}>
        <h2>Reviewing the game</h2>
        <div className="progress"><i style={{ width: `${(progress.done / progress.total) * 100}%` }} /></div>
        <div className="row"><span className="quiet grow">{progress.done} of {progress.total} positions</span><button className="btn plain" onClick={() => void backend.cancelReview()}>Cancel</button></div>
      </div>
    )
  }
  return (
    <div className="centre">
      <h2>{moves ? 'See what decided this game' : 'Nothing to review yet'}</h2>
      {moves > 0 && facts(tree, row) && <p>{facts(tree, row)}</p>}
      <p className="quiet">{moves ? 'Every move is checked by Stockfish, then explained: what went wrong, why, and what was better.' : 'Play some moves on the board, or open a game from your library.'}</p>
      {moves > 0 && <button className="btn main big" disabled={busy} onClick={onStart}>{busy ? 'Another review is running' : 'Review game'}</button>}
    </div>
  )
}

function Overview({ review, tree, row, onNext, graph }: { review: Review; tree: GameTree; row: Row | null; onNext: () => void; graph: ReactNode }) {
  const count = (side: Side, kind: string) => review[side].counts.find(([c]) => c === kind)?.[1] ?? 0
  const phases = ['Opening', 'Middlegame', 'Endgame']
  const show = (v: number | null) => (v === null ? '–' : Math.round(v))
  return (
    <div className="panel-body overview">
      <div className="score-pair">
        {(['white', 'black'] as const).map((side) => (
          <div key={side}>
            <span className="who"><i className={`swatch ${side}`} />{playerOf(tree, side).name}</span>
            {review[side].accuracy === null
              ? <p className="quiet" style={{ paddingTop: 8 }}>Too few moves to measure</p>
              : <div className="number">{Math.round(review[side].accuracy!)}<small>% accuracy</small></div>}
          </div>
        ))}
      </div>
      {graph}
      <p className="story">{review.summary}</p>
      {facts(tree, row) && <p className="quiet pad">{facts(tree, row)}</p>}
      <div className="row wrap pad"><button className="btn main big" onClick={onNext}>Walk through the game</button>
        {!row && <button className="btn big" title="It joins your games, with this review" onClick={() => void useStore.getState().keepGame()}><BookmarkPlus size={17} />Keep it</button>}</div>
      <table className="tally">
        <tbody>
          {CLASS_ORDER.filter((c) => count('white', c) + count('black', c) > 0).map((c) => (
            <tr key={c}>
              <td className={count('white', c) ? '' : 'none'}>{count('white', c)}</td>
              <td><span className="cls"><span className={`badge c-${c}`}>{CLASSES[c].symbol}</span>{CLASSES[c].label}</span></td>
              <td className={count('black', c) ? '' : 'none'}>{count('black', c)}</td>
            </tr>
          ))}
          {phases.map((name, i) => (
            <tr key={name}>
              <td>{show(review.white.phases[i as 0])}</td>
              <td className="quiet">{name} accuracy</td>
              <td>{show(review.black.phases[i as 0])}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const article = (word: string) => (/^[aeiou]/i.test(word) ? 'an' : 'a')

function Verdict({ move, review, index, tree, at, onRetry, onShowBest, onKey, onReturn }: {
  move?: ReviewedMove; review: Review; index: number; tree: Parameters<typeof playerOf>[0]; at: number
  onRetry: () => void; onShowBest: () => void; onKey: (i: number) => void; onReturn: () => void
}) {
  if (!move) {
    return (
      <div className="verdict">
        <h2>{tree.nodes[at]!.san || 'Variation'}</h2>
        <p className="quiet">Off the game’s own path. Step forward to follow the line, or try your own moves. Analysis has the engine’s view.</p>
        <div className="actions"><button className="btn" onClick={onReturn}>Back to the game</button></div>
      </div>
    )
  }
  const name = CLASSES[move.class].label.toLowerCase()
  const title = { best: 'is best', book: 'is a book move', forced: 'is forced', miss: 'is a missed chance' }[move.class as string]
    ?? (['excellent', 'good', 'great', 'brilliant'].includes(move.class) ? `is ${name}` : `is ${article(name)} ${name}`)
  const next = review.keyMoments.find((k) => k > index - 1)
  const bad = ERRORS.has(move.class)
  return (
    <div className="verdict">
      <h2><span className={`badge c-${move.class}`}>{CLASSES[move.class].symbol}</span>{move.san} {title}</h2>
      <p>{move.explanation.text}</p>
      {move.explanation.bestText && <p className="quiet">{move.explanation.bestText}</p>}
      <div className="actions">
        {bad && move.bestUci && <button className="btn main" onClick={onRetry}>Try again</button>}
        {bad && move.bestUci && <button className="btn" onClick={onShowBest}>Show {move.bestSan}</button>}
        {next !== undefined && <button className={`btn ${bad ? 'plain' : ''}`} onClick={() => onKey(next)}>Next key moment</button>}
      </div>
    </div>
  )
}

function RetryCard({ retry, target, onAgain, onDone }: { retry: Retry; target: ReviewedMove; onAgain: () => void; onDone: () => void }) {
  const text = {
    trying: ['Find a better move', `You played ${target.san} here. Play what you would choose now.`],
    checking: [`Checking ${retry.san}…`, 'Comparing it with the best line.'],
    right: [`${retry.san} is right`, target.explanation.bestText && retry.san === target.bestSan ? target.explanation.bestText : 'It keeps your chances as well as the best move does.'],
    wrong: [`${retry.san} is not it`, 'It still gives away too much. Look at what your opponent threatens.'],
  }[retry.state]
  return (
    <div className="verdict">
      <h2>{text[0]}</h2>
      <p>{text[1]}</p>
      <div className="actions">
        {retry.state === 'wrong' && <button className="btn main" onClick={onAgain}>Try another move</button>}
        <button className={`btn ${retry.state === 'right' ? 'main' : 'plain'}`} onClick={onDone}>{retry.state === 'right' ? 'Continue' : 'Show the answer'}</button>
      </div>
    </div>
  )
}
