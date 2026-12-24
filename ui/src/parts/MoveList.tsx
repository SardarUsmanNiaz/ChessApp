import { useEffect, useRef, type ReactNode } from 'react'
import { CLASSES, NOTABLE } from '../lib/classes'
import { mainline } from '../lib/tree'
import type { GameTree, Review } from '../lib/types'
import { clockText } from './Players'

const GLYPHS: Record<number, string> = { 1: '!', 2: '?', 3: '!!', 4: '??', 5: '!?', 6: '?!' }

interface Props { tree: GameTree; at: number; review: Review | null; onPick: (id: number) => void }

/** The game as a score sheet: main moves in two columns, variations tucked beneath. */
export function MoveList({ tree, at, review, onPick }: Props) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    box.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const glyph = (id: number) => tree.nodes[id]!.nags.map((n) => GLYPHS[n] ?? '').join('')
  const number = (ply: number) => Math.ceil(ply / 2)

  const button = (id: number, mainIndex?: number) => {
    const node = tree.nodes[id]!
    const verdict = mainIndex !== undefined ? review?.moves[mainIndex] : undefined
    const marked = verdict && verdict.uci === node.uci && NOTABLE.has(verdict.class)
    return (
      <button key={id} className="mv" aria-current={id === at || undefined} onClick={() => onPick(id)}>
        {node.san}{glyph(id)}
        {marked && <span className={`badge c-${verdict.class}`} title={CLASSES[verdict.class].label}>{CLASSES[verdict.class].symbol}</span>}
        {mainIndex !== undefined && node.clock !== null && <span className="time">{clockText(node.clock)}</span>}
      </button>
    )
  }

  const branch = (start: number): ReactNode[] => {
    const out: ReactNode[] = []
    let id: number | undefined = start
    let numbered = true
    while (id !== undefined) {
      const node: GameTree['nodes'][number] = tree.nodes[id]!
      if (node.ply % 2 === 1) out.push(<span key={`n${id}`} className="faint">{number(node.ply)}. </span>)
      else if (numbered) out.push(<span key={`n${id}`} className="faint">{number(node.ply)}... </span>)
      out.push(button(id), ' ')
      if (node.comment) out.push(<span key={`c${id}`}>{node.comment} </span>)
      const [next, ...others]: number[] = node.children
      for (const other of others) out.push(<span key={`v${other}`}>({branch(other)}) </span>)
      numbered = others.length > 0 || Boolean(node.comment)
      id = next
    }
    return out
  }

  const rows: ReactNode[] = []
  let column = 0 // 0 = a new row is due, 1 = White is written and Black is due
  const intro = tree.nodes[0]!.comment
  if (intro) rows.push(<div key="intro" className="note">{intro}</div>)
  mainline(tree).slice(1).forEach((id, i) => {
    const node = tree.nodes[id]!
    const white = node.ply % 2 === 1
    if (white || column === 0) {
      rows.push(<span key={`n${id}`} className="no">{number(node.ply)}</span>)
      if (!white) rows.push(<span key={`gap${id}`} className="mv faint">…</span>)
    }
    rows.push(button(id, i))
    column = white ? 1 : 0
    const siblings = tree.nodes[node.parent!]!.children.slice(1)
    if (node.comment || siblings.length) {
      if (white) rows.push(<span key={`fill${id}`} />)
      column = 0
      if (node.comment) rows.push(<div key={`note${id}`} className="note">{node.comment}</div>)
      for (const s of siblings) rows.push(<div key={`side${s}`} className="side">{branch(s)}</div>)
    }
  })
  return <div className="moves" ref={box}>{rows}</div>
}
