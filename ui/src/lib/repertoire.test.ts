import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { linesOf, written } from './repertoire'
import { loadRulesFromBytes } from './rules'
import type { Card, Side } from './types'

beforeAll(() => {
  loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
})

const card = (id: number, side: Side, line: string, answerUci: string, note = 'Line') =>
  ({ id, side, line: line ? line.split(' ') : [], answerUci, note }) as Card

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
