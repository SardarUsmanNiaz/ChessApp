import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { PACKS } from './packs'
import { loadRulesFromBytes, playMove, START_FEN } from './rules'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })

test('a repertoire never gives two answers to the same position, and ends on your own move', () => {
  for (const pack of PACKS) {
    const answers = new Map<string, string>()
    for (const line of pack.lines) {
      const sans = line.moves.split(' ')
      expect(sans.length % 2, line.name).toBe(pack.side === 'white' ? 1 : 0)
      let fen = START_FEN
      sans.forEach((san, i) => {
        const key = fen.split(' ').slice(0, 4).join(' ')
        if ((i % 2 === 0) === (pack.side === 'white')) {
          expect(answers.get(key) ?? san, `${line.name}, move ${i + 1}`).toBe(san)
          answers.set(key, san)
        }
        fen = playMove(fen, san)!.view.fen
      })
    }
  }
})
