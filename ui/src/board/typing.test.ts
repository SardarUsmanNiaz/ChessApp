import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { loadRulesFromBytes, START_FEN, viewOf } from '../lib/rules'
import { matchTyped } from './typing'

beforeAll(() => {
  loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
})

const typed = (text: string, fen = START_FEN) => {
  const { move, open } = matchTyped(text, viewOf(fen).moves)
  return `${move ?? '-'} ${open ? 'open' : 'closed'}`
}

describe('typing a move', () => {
  test('is played as soon as only one move fits', () => {
    expect(typed('N')).toBe('- open')
    expect(typed('Nf')).toBe('- open')
    expect(typed('Nf3')).toBe('g1f3 closed')
    expect(typed('e4')).toBe('e2e4 closed')
    expect(typed('e2e4')).toBe('e2e4 closed')
  })
  test('forgives case, and leaves out what players often skip', () => {
    expect(typed('nf3')).toBe('g1f3 closed')
    const fen = 'rnbqkbnr/ppp1pppp/8/3p4/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2'
    expect(typed('exd5', fen)).toBe('e4d5 closed')
    expect(typed('ed5', fen)).toBe('e4d5 closed')
  })
  test('tells a bishop from a b-pawn', () => {
    // Both Bxc3 and bxc3 are possible.
    const fen = '4k3/8/8/8/1b6/2n5/1P1B4/4K3 w - - 0 1'
    expect(typed('Bc3', fen)).toBe('d2c3 closed')
    expect(typed('bc3', fen)).toBe('b2c3 closed')
  })
  test('waits when a longer move could still be meant', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'
    expect(typed('O-O', fen)).toMatch(/^e1(g1|h1) open$/)
    expect(typed('0-0-0', fen)).toMatch(/^e1(c1|a1) closed$/)
  })
  test('asks which piece a pawn becomes', () => {
    const fen = '8/P6k/8/8/8/8/7K/8 w - - 0 1'
    expect(typed('a8', fen)).toBe('- open')
    expect(typed('a8=N', fen)).toBe('a7a8n closed')
  })
  test('knows when nothing fits', () => {
    expect(typed('Qh5')).toBe('- closed')
    expect(typed('')).toBe('- open')
  })
})
