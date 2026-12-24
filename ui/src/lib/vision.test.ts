import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { loadRulesFromBytes, viewOf } from './rules'
import { attackers, checksIn, knightRoute, loosePieces } from './vision'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })

test('attackers respect how each piece moves and what is in the way', () => {
  const fen = '4k3/8/8/3p4/4P3/2N5/B7/4K2R w K - 0 1'
  expect(attackers(fen, 'd5', 'w').sort()).toEqual(['a2', 'c3', 'e4'])
  expect(attackers(fen, 'e4', 'b')).toEqual(['d5'])
  expect(attackers('4k3/8/8/8/8/8/P7/R3K3 w - - 0 1', 'a8', 'w')).toEqual([])
  expect(attackers('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', 'd1', 'w').sort()).toEqual(['a1', 'e1'])
})

test('loose pieces have no defender; pawns and kings do not count', () => {
  // The knight on f3 is covered by the pawn on g2; the bishop on c4 and the queen on d8 stand alone or not.
  expect(loosePieces('r3k3/8/8/8/2B5/5N2/6P1/4K3 w - - 0 1').sort()).toEqual(['a8', 'c4'])
  expect(loosePieces('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1').sort()).toEqual(['a1', 'a8', 'h1', 'h8'])
})

test('every checking move is listed once per from and to square', () => {
  const fen = '4k3/P7/8/8/8/8/8/K6Q w - - 0 1'
  expect(checksIn(viewOf(fen)).map((m) => m.from + m.to).sort()).toEqual(['a7a8', 'h1a8', 'h1c6', 'h1e1', 'h1e4', 'h1h5', 'h1h8'])
})

test('the knight takes the shortest safe road', () => {
  expect(knightRoute('a1', 'b3', new Set())).toEqual(['b3'])
  expect(knightRoute('a1', 'c5', new Set())).toHaveLength(2)
  const around = knightRoute('a1', 'c5', new Set(['b3']))!
  expect(around.length).toBeGreaterThan(2)
  expect(around).not.toContain('b3')
  expect(knightRoute('a1', 'h8', new Set(['b3', 'c2']))).toBeNull()
})
