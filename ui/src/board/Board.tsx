import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { CLASSES } from '../lib/classes'
import { sounds } from '../lib/sound'
import type { MoveClass, MoveInfo, Side } from '../lib/types'
import { placement, reconcile, type Piece } from './pieces'
import { premoveTargets, type Premove } from './premoves'
import { arrowPoints, DARK, FILES, placeOf } from './shapes'
import { matchTyped } from './typing'

export interface Arrow { from: string; to: string; tone: 'best' | 'played' | 'threat' | 'user' }

interface Props {
  fen: string
  orientation: Side
  moves: MoveInfo[]
  /** Which side the player may move; none makes the board view-only. */
  movable: Side | 'both' | null
  lastMove?: { from: string; to: string } | null
  check?: boolean
  arrows?: Arrow[]
  badge?: { square: string; kind: MoveClass } | null
  pieceSet: string
  coordinates: boolean
  onMove: (uci: string) => void
  /** Lets this side choose its next move while the other one is thinking. */
  premovable?: Side | null
  premove?: Premove | null
  onPremove?: (premove: Premove | null) => void
  /** For exercises that ask for a square instead of a move. */
  onSquare?: (square: string) => void
}

const GLIDE = 170

export function Board(props: Props) {
  const { fen, orientation, moves, movable, lastMove, check, arrows = [], badge, pieceSet, coordinates, onMove, onSquare, premovable, premove, onPremove } = props
  const board = useRef<HTMLDivElement>(null)
  const frame = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(0)
  const [pieces, setPieces] = useState<Piece[]>(() => reconcile([], fen))
  const [selected, setSelected] = useState<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const [promoting, setPromoting] = useState<MoveInfo[] | null>(null)
  const [drawn, setDrawn] = useState<Arrow[]>([])
  const [typed, setTyped] = useState('')
  const drag = useRef<{ square: string; element: HTMLElement; wasSelected: boolean; moved: boolean; x: number; y: number } | null>(null)
  const drawing = useRef<string | null>(null)
  const droppedAt = useRef<string | null>(null)
  /** The kind of piece chosen while it is not yet this side's turn. */
  const held = useRef<string | null>(null)

  useLayoutEffect(() => {
    const box = frame.current!
    // Whole screen pixels per square keep every edge crisp, at any display scaling.
    const fit = () => {
      const dpr = window.devicePixelRatio
      setSize((Math.floor((Math.min(box.clientWidth, box.clientHeight) * dpr) / 8) * 8) / dpr)
    }
    fit()
    const watcher = new ResizeObserver(fit)
    watcher.observe(box)
    return () => watcher.disconnect()
  }, [])

  useLayoutEffect(() => {
    setPieces((shown) => reconcile(shown, fen))
    // Someone about to move in advance keeps hold of their piece when the other side moves.
    setSelected((s) => (s && held.current && placement(fen).get(s) === held.current ? s : null))
    setPromoting(null)
    setDrawn([])
    setTyped('')
  }, [fen])

  useEffect(() => { droppedAt.current = null }, [pieces])

  const white = orientation === 'white'
  const place = (square: string) => placeOf(square, white)
  const squareAt = (clientX: number, clientY: number) => {
    const box = board.current!.getBoundingClientRect()
    const x = Math.floor(((clientX - box.left) / box.width) * 8)
    const y = Math.floor(((clientY - box.top) / box.height) * 8)
    if (x < 0 || y < 0 || x > 7 || y > 7) return null
    return FILES[white ? x : 7 - x]! + (white ? 8 - y : y + 1)
  }

  const turn: Side = fen.split(' ')[1] === 'w' ? 'white' : 'black'
  const canMove = movable === 'both' || movable === turn
  const bySquare = useMemo(() => new Map(pieces.map((p) => [p.square, p.kind])), [pieces])
  const early = !canMove && premovable && premovable !== turn ? premovable : null
  const targets = selected && canMove ? moves.filter((m) => m.from === selected) : []
  const reach = useMemo(() => (selected && early ? premoveTargets(fen, selected) : []), [selected, early, fen])
  const king = check ? pieces.find((p) => p.kind === (turn === 'white' ? 'wK' : 'bK'))?.square : null

  const attempt = (from: string, to: string) => {
    if (early) {
      if (!premoveTargets(fen, from).includes(to)) return false
      onPremove?.({ from, to })
      return true
    }
    // Castling also accepts the king being dropped on its own rook.
    const found = moves.filter((m) => m.from === from && (m.to === to || (m.castle && m.uci.slice(2, 4) === to)))
    if (found.length > 1 && found[0]!.promotion) {
      setPromoting(found)
      return true
    }
    if (!found[0]) return false
    onMove(found[0].uci)
    return true
  }

  const down = (e: React.PointerEvent) => {
    const square = squareAt(e.clientX, e.clientY)
    if (!square || promoting) return
    if (e.button === 2) {
      if (premove) return onPremove?.(null)
      drawing.current = square
      return
    }
    if (e.button !== 0) return
    if (onSquare) return onSquare(square)
    setDrawn([])
    if (premove) onPremove?.(null)
    if (selected && selected !== square && (canMove || early) && attempt(selected, square)) {
      setSelected(null)
      return
    }
    const kind = bySquare.get(square)
    const mine = kind && (canMove || early) && kind[0] === (early ?? turn)[0]
    held.current = mine && early ? kind : null
    if (!mine) {
      setSelected(null)
      return
    }
    const element = board.current!.querySelector<HTMLElement>(`[data-square="${square}"]`)
    if (!element) return
    board.current!.setPointerCapture(e.pointerId)
    drag.current = { square, element, wasSelected: selected === square, moved: false, x: e.clientX, y: e.clientY }
    setSelected(square)
  }

  const move = (e: React.PointerEvent) => {
    const grip = drag.current
    if (!grip) return
    if (!grip.moved && Math.hypot(e.clientX - grip.x, e.clientY - grip.y) < 4) return
    grip.moved = true
    const box = board.current!.getBoundingClientRect()
    const unit = box.width / 8
    grip.element.classList.add('held')
    grip.element.style.transform = `translate(${e.clientX - box.left - unit / 2}px, ${e.clientY - box.top - unit / 2}px)`
    setHover(squareAt(e.clientX, e.clientY))
  }

  const up = (e: React.PointerEvent) => {
    if (e.button === 2 && drawing.current) {
      const from = drawing.current
      const to = squareAt(e.clientX, e.clientY)
      drawing.current = null
      if (!to) return
      setDrawn((all) => {
        const same = all.some((a) => a.from === from && a.to === to)
        return same ? all.filter((a) => a.from !== from || a.to !== to) : [...all, { from, to, tone: 'user' }]
      })
      return
    }
    const grip = drag.current
    drag.current = null
    setHover(null)
    if (!grip) return
    grip.element.classList.remove('held')
    grip.element.style.transform = grip.element.dataset.home!
    if (!grip.moved) {
      if (grip.wasSelected) setSelected(null)
      return
    }
    const to = squareAt(e.clientX, e.clientY)
    if (to && to !== grip.square) {
      if (early) {
        // The piece goes back until it is really its turn.
        if (attempt(grip.square, to)) setSelected(null)
        else sounds.illegal()
        return
      }
      droppedAt.current = to
      if (!attempt(grip.square, to)) {
        droppedAt.current = null
        sounds.illegal()
      }
    }
  }

  const unit = size / 8
  const at = (square: string) => {
    const { x, y } = place(square)
    return `translate(${x * unit}px, ${y * unit}px)`
  }
  const mark = (square: string, name: string) => (
    <div key={name + square} className={`mark ${name}`} style={{ transform: at(square), width: unit, height: unit }} />
  )
  const line = ({ from, to, tone }: Arrow) => {
    const [a, b] = [place(from), place(to)]
    if (from === to) return <circle key={from + tone} className={`ring ${tone}`} cx={a.x + 0.5} cy={a.y + 0.5} r={0.44} />
    return <polygon key={from + to + tone} className={`arrow ${tone}`} points={arrowPoints(a, b)} />
  }
  const ranks = white ? [8, 7, 6, 5, 4, 3, 2, 1] : [1, 2, 3, 4, 5, 6, 7, 8]
  const files = white ? [...FILES] : [...FILES].reverse()

  useEffect(() => {
    if (!premove) return
    const press = (e: KeyboardEvent) => { if (e.key === 'Escape') onPremove?.(null) }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  }, [premove, onPremove])

  // Moves can be typed, as in "Nf3" or "exd5".
  useEffect(() => {
    if (!canMove || promoting) return
    const press = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.ctrlKey || e.metaKey || e.altKey) return
      if (typed && e.key === 'Escape') return setTyped('')
      if (typed && e.key === 'Backspace') return setTyped(typed.slice(0, -1))
      const enter = typed && e.key === 'Enter'
      if (!enter && !(typed ? /^[a-hknoqrx1-80=-]$/i : /^[a-hknoqr0]$/i).test(e.key)) return
      e.preventDefault()
      const first = matchTyped(enter ? typed : typed + e.key, moves)
      if (first.move && (enter || !first.open)) { setTyped(''); return onMove(first.move) }
      if (enter) return
      if (first.open || first.move) return setTyped(typed + e.key)
      sounds.illegal()
      setTyped('')
    }
    window.addEventListener('keydown', press)
    const forget = typed ? setTimeout(() => setTyped(''), 5000) : undefined
    return () => { window.removeEventListener('keydown', press); clearTimeout(forget) }
  }, [canMove, promoting, typed, moves, onMove])

  return (
    <div className="board-frame" ref={frame}>
      <div
        ref={board}
        className={`board ${canMove || early ? 'live' : ''} ${onSquare ? 'asking' : ''}`}
        style={{ width: size, height: size }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={() => { drag.current = null; setHover(null) }}
        onContextMenu={(e) => e.preventDefault()}
        role="img"
        aria-label={`Chess board, ${turn} to move`}
      >
        <svg className="squares" viewBox="0 0 8 8" shapeRendering="crispEdges"><path d={DARK} /></svg>
        {lastMove && [mark(lastMove.from, 'last'), mark(lastMove.to, 'last')]}
        {selected && mark(selected, 'chosen')}
        {king && mark(king, 'check')}
        {premove && [mark(premove.from, 'pre'), mark(premove.to, 'pre')]}
        {hover && (targets.some((m) => m.to === hover) || reach.includes(hover)) && mark(hover, 'over')}
        {reach.map((square) => mark(square, bySquare.has(square) ? 'take early' : 'dot early'))}
        {coordinates && ranks.map((r, i) => <span key={r} className={`coord rank ${i % 2 ? 'on-dark' : 'on-light'}`} style={{ top: i * unit }}>{r}</span>)}
        {coordinates && files.map((f, i) => <span key={f} className={`coord file ${i % 2 ? 'on-light' : 'on-dark'}`} style={{ left: (i + 1) * unit }}>{f}</span>)}
        {targets.filter((m, i) => targets.findIndex((o) => o.to === m.to) === i).map((m) => mark(m.to, m.capture ? 'take' : 'dot'))}
        {pieces.map((p) => (
          <div
            key={p.id}
            className="piece"
            data-square={p.square}
            data-home={at(p.square)}
            style={{
              width: unit,
              height: unit,
              transform: at(p.square),
              backgroundImage: `url(/pieces/${pieceSet}/${p.kind}.svg)`,
              // A piece the player just dropped is already there; only the other pieces glide.
              transitionDuration: droppedAt.current === p.square ? '0ms' : `${GLIDE}ms`,
            }}
          />
        ))}
        <svg className="arrows" viewBox="0 0 8 8">{[...arrows, ...drawn].map(line)}</svg>
        {badge && (
          <div key={badge.square + badge.kind} className="badge-seat" style={{ transform: at(badge.square), width: unit, height: unit }}>
            <span className={`badge c-${badge.kind}`} title={CLASSES[badge.kind].label}>{CLASSES[badge.kind].symbol}</span>
          </div>
        )}
        {typed && <output className="typed">{typed}</output>}
        {promoting && (
          <div className="promotion" onPointerDown={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) setPromoting(null) }}>
            {['q', 'n', 'r', 'b'].map((p, i) => {
              const choice = promoting.find((m) => m.promotion === p)
              if (!choice) return null
              const { x, y } = place(choice.to)
              const top = y === 0 ? i : 7 - i
              return (
                <button
                  key={p}
                  autoFocus={i === 0}
                  aria-label={`Promote to ${{ q: 'queen', n: 'knight', r: 'rook', b: 'bishop' }[p]}`}
                  style={{ left: x * unit, top: top * unit, width: unit, height: unit, backgroundImage: `url(/pieces/${pieceSet}/${turn[0]}${p.toUpperCase()}.svg)` }}
                  onClick={() => { setPromoting(null); onMove(choice.uci) }}
                />
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
