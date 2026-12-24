import { readFileSync } from 'node:fs'
import { describe, expect, test } from 'vitest'
import { dueLines, linesOf, movesOf, replacedBy, written } from './repertoire'
import { loadRulesFromBytes } from './rules'
import { addLine, newTree } from './tree'
import type { Card, Side } from './types'

// Before anything else: the cards below are built with the rules.
loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))

const card = (id: number, side: Side, line: string, answerUci: string, note = 'Line') => {
  const moves = line ? line.split(' ') : []
  const { tree, id: end } = addLine(newTree(), 0, moves)
  return { id, side, line: moves, fen: tree.nodes[end]!.fen, answerUci, note, schedule: { level: 0, dueDay: 0, lapses: 0 } } as unknown as Card
}

describe('repertoire', () => {
  // 1. e4, then against 1... c5 the Open Sicilian, and against 1... e5 the Italian.
  const cards = [
    card(1, 'white', '', 'e2e4', 'Sicilian'),
    card(2, 'white', 'e2e4 c7c5', 'g1f3', 'Sicilian'),
    card(3, 'white', 'e2e4 c7c5 g1f3 d7d6', 'd2d4', 'Sicilian'),
    card(4, 'white', 'e2e4 e7e5', 'g1f3', 'Italian'),
    card(5, 'black', 'e2e4', 'e7e5', 'Open Game'),
  ]

  test('cards that follow from each other read as one line', () => {
    const lines = linesOf(cards)
    expect(lines.map((l) => [l.side, l.name, l.cards.map((c) => c.id)])).toEqual([
      ['white', 'Sicilian', [1, 2, 3]],
      ['white', 'Italian', [1, 4]],
      ['black', 'Open Game', [5]],
    ])
    expect(lines[0]!.moves).toEqual(['e2e4', 'c7c5', 'g1f3', 'd7d6', 'd2d4'])
  })

  test('removing a line leaves the moves other lines still need', () => {
    expect(linesOf(cards).map((l) => l.own)).toEqual([[2, 3], [4], [5]])
  })

  test('a move is not mistaken for one it merely starts like', () => {
    // a7a8q begins with the same letters as a7a8 but is another move.
    expect(linesOf([card(1, 'white', '', 'a7a8'), card(2, 'white', 'a7a8q', 'b2b3')])).toHaveLength(2)
  })

  test('lines are written with move numbers', () => {
    expect(written(['e2e4', 'c7c5', 'g1f3'])).toBe('1. e4 c5 2. Nf3')
  })
})

test('a new repertoire says which prepared lines it would replace', () => {
  const cards = [card(1, 'white', '', 'd2d4'), card(2, 'white', 'd2d4 d7d5', 'c1f4'), card(3, 'black', 'e2e4', 'c7c6')]
  const kept = movesOf('d4 d5 Bf4 c5 e3')
  expect(replacedBy(cards, 'white', [kept])).toEqual([])
  expect(replacedBy(cards, 'white', [movesOf('d4 d5 c4')]).map((l) => l.moves.join(' '))).toEqual(['d2d4 d7d5 c1f4'])
  expect(replacedBy(cards, 'white', [movesOf('e4')])).toHaveLength(1)
  expect(replacedBy(cards, 'black', [movesOf('d4 d5')])).toEqual([])
})

test('a session goes through as few lines as cover what is due', () => {
  const due = (c: Card, day: number): Card => ({ ...c, schedule: { ...c.schedule, dueDay: day } })
  const cards = [
    due(card(1, 'white', '', 'e2e4'), 5), due(card(2, 'white', 'e2e4 e7e5', 'g1f3'), 5), due(card(3, 'white', 'e2e4 c7c5', 'c2c3'), 5), due(card(4, 'white', 'e2e4 e7e6', 'd2d4'), 99),
  ]
  const lines = dueLines(cards, 10)
  expect(lines).toHaveLength(2)
  expect(lines.map((l) => l.moves[1]).sort()).toEqual(['c7c5', 'e7e5'])
  expect(dueLines(cards, 1)).toEqual([])
})
