import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { pick, recallText, remark, remembered, repliesIn } from './book'
import { movesOf } from './repertoire'
import { loadRulesFromBytes, START_FEN } from './rules'
import { addLine, newTree } from './tree'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
  LINES = ['e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5', 'e4 c6 d4 d5 e5 Bf5', 'e4 c6 d4 d5 exd5 cxd5', 'e4 c6 Nc3 d5'].map(movesOf)
})

let LINES: string[][]
const at = (sans: string) => { const { tree, id } = addLine(newTree(), 0, sans ? movesOf(sans) : []); return tree.nodes[id]!.fen }

describe('what is played from memory', () => {
  test('is every move the lines go on with, the common ones more often', () => {
    expect(repliesIn(LINES, START_FEN)).toEqual([{ uci: 'e2e4', weight: 4 }])
    expect(repliesIn(LINES, at('e4 c6'))).toEqual([{ uci: 'd2d4', weight: 3 }, { uci: 'b1c3', weight: 1 }])
  })
  test('finds its way back by another order of moves', () => {
    expect(repliesIn(LINES, at('d4 c6 e4 d5')).map((r) => r.uci)).toEqual(['b1c3', 'e4e5', 'e4d5'])
  })
  test('ends where the lines end', () => {
    expect(repliesIn(LINES, at('e4 c6 d4 d5 e5 Bf5'))).toEqual([])
    expect(repliesIn(LINES, at('d4 d5'))).toEqual([])
  })
  test('is chosen by weight', () => {
    const moves = [{ uci: 'a', weight: 3 }, { uci: 'b', weight: 1 }]
    expect([0, 0.5, 0.74, 0.76, 0.999].map((roll) => pick(moves, roll))).toEqual(['a', 'a', 'a', 'b', 'b'])
    expect(pick([], 0.5)).toBeNull()
  })
})

describe('how much of the preparation was remembered', () => {
  const played = (sans: string) => addLine(newTree(), 0, movesOf(sans)).tree
  test('counts the player’s moves until the line ends', () => {
    expect(remembered(played('e4 c6 d4 d5 e5 Bf5 Nf3 e6'), LINES, 'black')).toEqual({ known: 3, of: 3, slip: null })
  })
  test('names the first move that was something else', () => {
    expect(remembered(played('e4 c6 d4 d5 e5 e6 Nf3 c5'), LINES, 'black')).toEqual({ known: 2, of: 3, slip: { move: 3, played: 'e6', prepared: 'Bf5' } })
  })
  test('counts a move that was taken back and corrected as not remembered', () => {
    const slip = { move: 3, played: 'e6', prepared: 'Bf5' }
    expect(remembered(played('e4 c6 d4 d5 e5 Bf5 Nf3 e6'), LINES, 'black', [slip])).toEqual({ known: 2, of: 3, slip })
    expect(remembered(played('e4 c6 d4 d5 e5 e6 Nf3 c5'), LINES, 'black', [slip])).toEqual({ known: 2, of: 3, slip })
    expect(remembered(played('e4 c6 d4 d5 e5 e6'), LINES, 'black', [{ move: 1, played: 'e5', prepared: 'c6' }, slip])).toEqual({ known: 1, of: 3, slip: { move: 1, played: 'e5', prepared: 'c6' } })
  })
  test('is put into words', () => {
    expect(recallText({ known: 3, of: 3, slip: null })).toBe('You remembered all 3 of your moves.')
    expect(recallText({ known: 1, of: 1, slip: null })).toBe('You remembered your move.')
    expect(recallText({ known: 2, of: 3, slip: { move: 3, played: 'e6', prepared: 'Bf5' } })).toBe('You remembered 2 of 3 moves. On move 3 you had prepared Bf5, not e6.')
    expect(recallText({ known: 0, of: 0, slip: null })).toBe('The game left your lines before your first move.')
  })
  test('does not blame the player when the other side leaves the line', () => {
    expect(remembered(played('e4 c6 a4 e5'), LINES, 'black')).toEqual({ known: 1, of: 1, slip: null })
  })
})

describe('what is said about a rival’s move', () => {
  const moves = [{ uci: 'e2e4', san: 'e4', white: 8, draws: 1, black: 3 }, { uci: 'd2d4', san: 'd4', white: 2, draws: 0, black: 1 }]
  test('is how often they played it', () => {
    expect(remark(moves, 'e2e4')).toBe('Played in 12 of their 15 games here.')
    expect(remark(moves.slice(1), 'd2d4')).toBe('They always play this here. 3 games out of 3.')
    expect(remark([{ uci: 'c2c4', san: 'c4', white: 1, draws: 1, black: 0 }], 'c2c4')).toBe('They were here twice, and played this both times.')
    expect(remark([{ uci: 'g1f3', san: 'Nf3', white: 0, draws: 0, black: 1 }], 'g1f3')).toBe('They were here once, and played this.')
  })
})
