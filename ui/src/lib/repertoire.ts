import { addLine, newTree, pathTo } from './tree'
import type { Card, Side } from './types'

/** One path through a repertoire, as far as it has been prepared. */
export interface PreparedLine {
  side: Side
  name: string
  moves: string[]
  /** The positions to know along the way, in order. */
  cards: Card[]
  /** The cards no other line passes through, which go when this line does. */
  own: number[]
}

const moves = (card: Card) => [...card.line, card.answerUci]
const startsWith = (long: string[], short: string[]) => short.every((move, i) => move === long[i])

export function linesOf(cards: Card[]): PreparedLine[] {
  const through = (end: Card) => cards.filter((c) => c.side === end.side && startsWith(moves(end), moves(c)))
  const ends = cards.filter((c) => !cards.some((o) => o !== c && o.side === c.side && startsWith(moves(o), moves(c))))
  const shared = new Map<number, number>()
  for (const end of ends) for (const c of through(end)) shared.set(c.id, (shared.get(c.id) ?? 0) + 1)
  return ends.map((end) => {
    const mine = through(end).sort((a, b) => a.line.length - b.line.length)
    return { side: end.side, name: end.note, moves: moves(end), cards: mine, own: mine.filter((c) => shared.get(c.id) === 1).map((c) => c.id) }
  })
}

/** Moves from the start position as a player would write them down. */
export function written(line: string[]): string {
  const { tree, id } = addLine(newTree(), 0, line)
  return pathTo(tree, id).slice(1).map((i) => tree.nodes[i]!).map((n) => (n.ply % 2 ? `${(n.ply + 1) / 2}. ${n.san}` : n.san)).join(' ')
}
