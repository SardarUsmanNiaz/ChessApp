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

/** Moves written as in a book, turned into the form the library keeps. */
export function movesOf(sans: string): string[] {
  const { tree, id } = addLine(newTree(), 0, sans.split(' '))
  return pathTo(tree, id).slice(1).map((i) => tree.nodes[i]!.uci)
}

export const opponentOf = (side: Side): Side => (side === 'white' ? 'black' : 'white')

/** What makes two positions the same, whatever came before. */
export const place = (fen: string) => fen.split(' ').slice(0, 4).join(' ')

/** The prepared lines that would be lost by adding new ones, because they answer a position differently. */
export function replacedBy(cards: Card[], side: Side, lines: string[][]): PreparedLine[] {
  const answers = new Map<string, string>()
  for (const line of lines) {
    const { tree, id } = addLine(newTree(), 0, line)
    for (const i of pathTo(tree, id).slice(1)) {
      const node = tree.nodes[i]!
      if ((node.ply % 2 === 1) === (side === 'white')) answers.set(place(tree.nodes[node.parent!]!.fen), node.uci)
    }
  }
  const clash = (c: Card) => c.side === side && (answers.get(place(c.fen)) ?? c.answerUci) !== c.answerUci
  return linesOf(cards).filter((l) => l.side === side && l.cards.some(clash))
}

/** Lines to go through today: enough of them to meet every position that is due, most urgent first. */
export function dueLines(cards: Card[], today: number): PreparedLine[] {
  const open = new Set(cards.filter((c) => c.schedule.dueDay <= today).map((c) => c.id))
  const lines = linesOf(cards)
  const chosen: PreparedLine[] = []
  while (open.size) {
    const due = (l: PreparedLine) => l.cards.filter((c) => open.has(c.id)).length
    const best = lines.reduce((a, b) => (due(b) > due(a) ? b : a))
    if (!due(best)) break
    for (const c of best.cards) open.delete(c.id)
    chosen.push(best)
  }
  return chosen
}
