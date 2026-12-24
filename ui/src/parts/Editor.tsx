import { Eraser, FlipVertical2 } from 'lucide-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { DARK, FILES, placeOf } from '../board/shapes'
import { START_FEN } from '../lib/rules'
import { arrange, castlingOpen, fenOf, problemWith, type Arrangement } from '../lib/setup'
import { sounds } from '../lib/sound'
import { useStore } from '../lib/store'
import { newTree } from '../lib/tree'

const KINDS = ['K', 'Q', 'R', 'B', 'N', 'P']
const RIGHTS = [['K', 'White, short'], ['Q', 'White, long'], ['k', 'Black, short'], ['q', 'Black, long']] as const

/** Set up any position: pick a piece and click squares, or drag pieces around. */
export function Editor({ fen, onLeave }: { fen: string; onLeave: () => void }) {
  const { settings, openTree, playPosition, orientation, flip } = useStore()
  const [now, setNow] = useState<Arrangement>(() => arrange(fen))
  const [brush, setBrush] = useState<string | null>(null) // a kind of piece, or "x" to remove
  const [held, setHeld] = useState<{ kind: string; from: string | null; x: number; y: number } | null>(null)
  const [typed, setTyped] = useState<string | null>(null)
  const frame = useRef<HTMLDivElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(0)
  const dropped = useRef(false) // a drag from the tray also ends in a click, which must not pick the piece
  useLayoutEffect(() => {
    const watcher = new ResizeObserver(([e]) => setSize(Math.floor(Math.min(e!.contentRect.width, e!.contentRect.height) / 8) * 8))
    watcher.observe(frame.current!)
    return () => watcher.disconnect()
  }, [])
  const white = orientation === 'white'
  const image = (kind: string) => `/pieces/${settings.pieces}/${kind}.svg`
  const change = (edit: (pieces: Map<string, string>) => void) => {
    const pieces = new Map(now.pieces)
    edit(pieces)
    // A king or rook put back home may castle again.
    const fresh = [...castlingOpen(pieces)].filter((right) => !castlingOpen(now.pieces).includes(right))
    setNow({ ...now, pieces, castling: now.castling + fresh.filter((r) => !now.castling.includes(r)).join('') })
    setTyped(null)
  }
  const squareAt = (x: number, y: number) => {
    const box = board.current!.getBoundingClientRect()
    const [f, r] = [Math.floor(((x - box.left) / box.width) * 8), Math.floor(((y - box.top) / box.height) * 8)]
    return f < 0 || r < 0 || f > 7 || r > 7 ? null : FILES[white ? f : 7 - f]! + (white ? 8 - r : r + 1)
  }
  const paint = (square: string) => {
    if (!brush || now.pieces.get(square) === (brush === 'x' ? undefined : brush)) return
    change((p) => (brush === 'x' ? p.delete(square) : p.set(square, brush)))
    sounds.move()
  }
  const down = (e: React.PointerEvent) => {
    const square = squareAt(e.clientX, e.clientY)
    if (!square) return
    e.currentTarget.setPointerCapture(e.pointerId)
    if (e.button === 2) return change((p) => p.delete(square))
    if (brush) return paint(square)
    const kind = now.pieces.get(square)
    if (kind) setHeld({ kind, from: square, x: e.clientX, y: e.clientY })
  }
  const move = (e: React.PointerEvent) => {
    if (held) setHeld({ ...held, x: e.clientX, y: e.clientY })
    else if (brush && e.buttons === 1) { const square = squareAt(e.clientX, e.clientY); if (square) paint(square) }
  }
  const up = (e: React.PointerEvent) => {
    if (!held) return
    const square = squareAt(e.clientX, e.clientY)
    // Dropped back on the tray without moving means the piece was only picked.
    if (square || held.from) change((p) => { if (held.from) p.delete(held.from); if (square) p.set(square, held.kind) })
    if (square) sounds.move()
    dropped.current = Boolean(square) && !held.from
    setHeld(null)
  }
  const text = typed ?? fenOf(now)
  const problem = problemWith(now)
  const read = (value: string) => {
    setTyped(value)
    if (/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+(\s|$)/.test(value.trim())) setNow(arrange(value.trim()))
  }
  const open = castlingOpen(now.pieces)
  const tray = (colour: 'w' | 'b') => (
    <div className="tray" role="group" aria-label={colour === 'w' ? 'White pieces' : 'Black pieces'}>
      {KINDS.map((k) => (
        <button key={k} aria-pressed={brush === colour + k} onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setHeld({ kind: colour + k, from: null, x: e.clientX, y: e.clientY }) }}
          onPointerMove={move} onPointerUp={up} onClick={() => { if (dropped.current) dropped.current = false; else setBrush(brush === colour + k ? null : colour + k) }}><img src={image(colour + k)} alt={{ K: 'King', Q: 'Queen', R: 'Rook', B: 'Bishop', N: 'Knight', P: 'Pawn' }[k]} draggable={false} /></button>
      ))}
    </div>
  )
  return (
    <>
      <div className="side-board">
        {tray(white ? 'b' : 'w')}
        <div className="stage">
          <div className="board-frame" ref={frame}>
            <div ref={board} className={`board editing ${brush ? 'painting' : ''}`} style={{ width: size, height: size }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onContextMenu={(e) => e.preventDefault()}>
              <svg className="squares" viewBox="0 0 8 8" shapeRendering="crispEdges"><path d={DARK} /></svg>
              {[...now.pieces].filter(([square]) => square !== held?.from).map(([square, kind]) => {
                const { x, y } = placeOf(square, white)
                return <div key={square} className="piece" style={{ width: size / 8, height: size / 8, transform: `translate(${(x * size) / 8}px, ${(y * size) / 8}px)`, backgroundImage: `url(${image(kind)})` }} />
              })}
            </div>
          </div>
        </div>
        {tray(white ? 'w' : 'b')}
      </div>
      <aside className="panel">
        <div className="panel-body task">
          <h2>Set up a position</h2>
          <p className="quiet">Drag pieces around, or pick one and click squares. Click with the right button to remove one.</p>
          <div className="row wrap">
            <button className="btn" aria-pressed={brush === 'x'} onClick={() => setBrush(brush === 'x' ? null : 'x')}><Eraser size={17} />Remove</button>
            <button className="btn" onClick={() => change((p) => p.clear())}>Clear</button>
            <button className="btn" onClick={() => { setNow(arrange(START_FEN)); setTyped(null) }}>Start position</button>
            <button className="icon-btn" title="Turn the board" onClick={flip}><FlipVertical2 size={18} /></button>
          </div>
          <h3>To move</h3>
          <div className="choice">{(['white', 'black'] as const).map((s) => <button key={s} aria-pressed={now.turn === s} onClick={() => { setNow({ ...now, turn: s }); setTyped(null) }}>{s === 'white' ? 'White' : 'Black'}</button>)}</div>
          <h3>Castling still allowed</h3>
          <div className="checks">
            {RIGHTS.map(([right, label]) => (
              <label key={right}><input type="checkbox" disabled={!open.includes(right)} checked={open.includes(right) && now.castling.includes(right)}
                onChange={(e) => { setNow({ ...now, castling: 'KQkq'.split('').filter((r) => (r === right ? e.target.checked : now.castling.includes(r))).join('') }); setTyped(null) }} />{label}</label>
            ))}
          </div>
          <h3>As text (FEN)</h3>
          <input className="field" spellCheck={false} aria-label="Position as FEN" value={text} onChange={(e) => read(e.target.value)} />
          <p className="bad-text" role="status">{problem}</p>
        </div>
        <div className="transport">
          <button className="btn main big grow" disabled={Boolean(problem)} onClick={() => { openTree(newTree(fenOf(now)), 0, { orientation }); onLeave() }}>Analyse</button>
          <button className="btn big" disabled={Boolean(problem)} onClick={() => playPosition(fenOf(now), false)}>Play a bot</button>
          <button className="btn big plain" onClick={onLeave}>Cancel</button>
        </div>
      </aside>
      {held && <div className="carried" style={{ width: size / 8, height: size / 8, left: held.x - size / 16, top: held.y - size / 16, backgroundImage: `url(${image(held.kind)})` }} />}
    </>
  )
}
