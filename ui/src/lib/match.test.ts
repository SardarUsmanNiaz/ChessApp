import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { BOTS, CLOCKS } from './bots'
import { pack, timeUp, unpack } from './match'
import { loadRulesFromBytes } from './rules'
import { addLine, endOf, movesTo, newTree } from './tree'

beforeAll(() => {
  loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
})

describe('running out of time', () => {
  test('loses the game', () => {
    expect(timeUp('4k3/8/8/8/8/8/4P3/4K3 b - - 0 1', 'black')).toBe('white')
  })
  test('is a draw against a bare king, which can never give mate', () => {
    expect(timeUp('4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', 'white')).toBe('draw')
  })
})

describe('a game put aside', () => {
  const match = () => ({ bot: BOTS[2]!, side: 'black' as const, clock: CLOCKS[2]!, tree: newTree(), started: 1_798_000_000_000 })

  test('comes back exactly as it was left', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4', 'c7c5', 'g1f3'])
    const back = unpack(pack(match(), tree, { white: 171.5, black: 180 }))!
    expect(movesTo(back.match.tree, endOf(back.match.tree, 0))).toEqual(['e2e4', 'c7c5', 'g1f3'])
    expect([back.match.bot.id, back.match.side, back.match.clock, back.match.started]).toEqual(['otto', 'black', CLOCKS[2], 1_798_000_000_000])
    expect(back.left).toEqual({ white: 171.5, black: 180 })
  })
  test('keeps a Chess960 start', () => {
    const start = newTree('bqnbnrkr/pppppppp/8/8/8/8/PPPPPPPP/BQNBNRKR w KQkq - 0 1', true)
    const { tree } = addLine(start, 0, ['e2e4'])
    const back = unpack(pack({ ...match(), tree: start }, tree, { white: 0, black: 0 }))!
    expect([back.match.tree.chess960, back.match.tree.nodes[0]!.fen, back.match.tree.nodes.length]).toEqual([true, start.nodes[0]!.fen, 2])
  })
  test('is ignored when it cannot be read', () => {
    for (const broken of ['', 'null', '{"bot":"nobody"}', 'not json']) expect(unpack(broken)).toBeNull()
  })
})
