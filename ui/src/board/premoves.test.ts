import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { loadRulesFromBytes, viewOf } from '../lib/rules'
import { premoveIn, premoveTargets } from './premoves'

const from = (fen: string, square: string) => premoveTargets(fen, square).sort().join(' ')

test('a pawn may step, jump or take, whatever stands there now', () => {
  expect(from('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', 'e2')).toBe('d3 e3 e4 f3')
  expect(from('4k3/8/8/8/4P3/8/8/4K3 b - - 0 1', 'e4')).toBe('d5 e5 f5')
  expect(from('4k3/p7/8/8/8/8/8/4K3 w - - 0 1', 'a7')).toBe('a5 a6 b6')
})
test('a knight and a king reach their squares', () => {
  expect(from('4k3/8/8/8/8/8/8/N3K3 b - - 0 1', 'a1')).toBe('b3 c2')
  expect(from('4k3/8/8/8/8/8/8/N3K3 b - - 0 1', 'e1')).toBe('d1 d2 e2 f1 f2')
})
test('long pieces look through others, because those may move or be taken', () => {
  expect(from('4k3/8/8/8/8/8/P7/R3K3 b - - 0 1', 'a1')).toBe('a2 a3 a4 a5 a6 a7 a8 b1 c1 d1 e1 f1 g1 h1')
  expect(from('4k3/8/8/8/8/8/1P6/B3K3 b - - 0 1', 'a1')).toBe('b2 c3 d4 e5 f6 g7 h8')
  expect(premoveTargets('4k3/8/8/8/3Q4/8/8/4K3 b - - 0 1', 'd4')).toHaveLength(27)
})
test('a king may castle while it has the right to', () => {
  expect(from('4k3/8/8/8/8/8/8/R3K2R b KQ - 0 1', 'e1')).toBe('c1 d1 d2 e2 f1 f2 g1')
  expect(from('r3k2r/8/8/8/8/8/8/4K3 w k - 0 1', 'e8')).toBe('d7 d8 e7 f7 f8 g8')
})
test('an empty square leads nowhere', () => {
  expect(from('4k3/8/8/8/8/8/8/4K3 b - - 0 1', 'c4')).toBe('')
})

describe('when the turn comes', () => {
  beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })
  const played = (fen: string, from: string, to: string) => premoveIn(viewOf(fen).moves, { from, to })
  test('it is played if it is possible, and forgotten if not', () => {
    expect(played('4k3/8/8/3p4/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5')).toBe('e4d5')
    expect(played('4k3/8/8/8/4P3/8/8/4K3 w - - 0 1', 'e4', 'd5')).toBeNull()
  })
  test('a pawn becomes a queen, and the king castles', () => {
    expect(played('8/P6k/8/8/8/8/7K/8 w - - 0 1', 'a7', 'a8')).toBe('a7a8q')
    expect(played('4k3/8/8/8/8/8/8/R3K2R w KQ - 0 1', 'e1', 'g1')).toMatch(/^e1[gh]1$/)
  })
})
