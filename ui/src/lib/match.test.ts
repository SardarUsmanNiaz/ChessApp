import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { atLevel, BOTS, CLOCKS } from './bots'
import { goBack, pack, timeUp, unpack } from './match'
import { loadRulesFromBytes } from './rules'
import { rivalBot } from './scout'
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
  test('meets Sessa again at the same level', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4'])
    const back = unpack(pack({ ...match(), bot: atLevel(1460) }, tree, { white: 0, black: 0 }))!
    expect(back.match.bot).toEqual(atLevel(1460))
  })
  test('remembers the help that was used', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4'])
    const text = pack(match(), tree, { white: 0, black: 0 }, ['hints'])
    expect(unpack(text)!.match.help).toEqual(['hints'])
    const { help: _, ...older } = JSON.parse(text) as { help: string[] }
    expect(unpack(JSON.stringify(older))!.match.help).toEqual([])
  })
  test('against a rival comes back with their name, level and openings', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4'])
    const book = { kind: 'rival' as const, site: 'lichess' as const, name: 'Pip', speed: 'blitz' }
    const back = unpack(pack({ ...match(), bot: rivalBot('lichess', 'Pip', 1720), book }, tree, { white: 0, black: 0 }))!
    expect(back.match.bot).toEqual(rivalBot('lichess', 'Pip', 1720))
    expect(back.match.book).toEqual(book)
  })
  test('from an opening practice comes back with the prepared lines', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4'])
    const book = { kind: 'lines' as const, title: 'Caro-Kann', lines: [['e2e4', 'c7c6']] }
    expect(unpack(pack({ ...match(), book }, tree, { white: 0, black: 0 }))!.match.book).toEqual(book)
  })
  test('is ignored when it cannot be read', () => {
    for (const broken of ['', 'null', '{"bot":"nobody"}', 'not json']) expect(unpack(broken)).toBeNull()
  })
})

describe('going back', () => {
  test('drops the last moves and keeps the clock of the others', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4', 'c7c5', 'g1f3', 'd7d6'])
    const timed = { ...tree, nodes: tree.nodes.map((n, i) => ({ ...n, clock: i ? 300 - i : null })) }
    const { tree: back, id } = goBack(timed, 2)
    expect(movesTo(back, endOf(back, 0))).toEqual(['e2e4', 'c7c5'])
    expect([id, back.nodes[id]!.san, back.nodes[id]!.clock]).toEqual([endOf(back, 0), 'c5', 298])
  })
  test('stops at the start', () => {
    const { tree } = addLine(newTree(), 0, ['e2e4'])
    expect(movesTo(goBack(tree, 5).tree, goBack(tree, 5).id)).toEqual([])
  })
})
