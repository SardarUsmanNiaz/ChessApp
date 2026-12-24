import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { loadRulesFromBytes, START_FEN } from './rules'
import { arrange, castlingOpen, fenOf, problemWith } from './setup'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })

test('a position survives being taken apart and put together', () => {
  for (const fen of [START_FEN, '8/5k2/8/1P6/8/8/8/K7 b - - 0 1', 'r3k2r/8/8/8/8/8/8/R3K2R w KQ - 0 1']) expect(fenOf(arrange(fen))).toBe(fen)
})

test('castling is dropped when a king or rook has moved away', () => {
  const at = arrange(START_FEN)
  at.pieces.delete('h1')
  expect(castlingOpen(at.pieces)).toBe('Qkq')
  expect(fenOf(at)).toContain(' w Qkq ')
})

test('impossible positions are explained', () => {
  const look = (fen: string) => problemWith(arrange(fen))
  expect(look(START_FEN)).toBeNull()
  expect(look('8/8/8/8/8/8/8/K7 w - - 0 1')).toBe('Black needs a king.')
  expect(look('kk6/8/8/8/8/8/8/K7 w - - 0 1')).toBe('Black has more than one king.')
  expect(look('k6P/8/8/8/8/8/8/K7 w - - 0 1')).toBe('Pawns cannot stand on the first or last rank.')
  expect(look('k6R/8/8/8/8/8/8/K7 w - - 0 1')).toBe('Black is in check, so it cannot be White’s move.')
})
