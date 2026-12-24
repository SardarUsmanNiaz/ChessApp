import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { loadRulesFromBytes, nameLine, playMove, readPgn, START_FEN, viewOf, writePgn } from './rules'
import { addLine, addMove, endOf, isMainline, mainline, movesTo, newTree, outcomeOf, promote, removeFrom, setComment, setGlyph } from './tree'

beforeAll(() => {
  loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
})

const sans = (tree: ReturnType<typeof newTree>) => mainline(tree).slice(1).map((i) => tree.nodes[i]!.san)

describe('rules bridge', () => {
  test('reports legal moves and refuses illegal ones', () => {
    expect(viewOf(START_FEN).moves).toHaveLength(20)
    expect(playMove(START_FEN, 'e2e5')).toBeNull()
    expect(playMove(START_FEN, 'Nf3')?.played.uci).toBe('g1f3')
  })
  test('sees repetition through the history', () => {
    const { tree, id } = addLine(newTree(), 0, ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1'])
    const fens = mainline(tree).slice(0, -1).map((i) => tree.nodes[i]!.fen)
    expect(playMove(tree.nodes[id]!.fen, 'f6g8', false, fens)?.view.outcome).toBe('repetition')
  })
  test('a game ends on the third repetition and on checkmate, not before', () => {
    const moves = ['g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8']
    const { tree, id } = addLine(newTree(), 0, moves)
    expect(outcomeOf(tree, id)).toBe('repetition')
    expect(outcomeOf(tree, id - 1)).toBeNull()
    const mate = addLine(newTree(), 0, ['f3', 'e5', 'g4', 'Qh4'])
    expect(outcomeOf(mate.tree, mate.id)).toBe('blackMates')
  })
  test('names engine lines and stops at a move that does not fit', () => {
    expect(nameLine(START_FEN, ['e2e4', 'e7e5', 'e2e4']).map(([m]) => m.san)).toEqual(['e4', 'e5'])
  })
})

describe('game tree', () => {
  test('replaying a known move follows it instead of duplicating it', () => {
    const first = addMove(newTree(), 0, 'e4')!
    const again = addMove(first.tree, 0, 'e2e4')!
    expect(again.id).toBe(first.id)
    expect(again.tree).toBe(first.tree)
  })
  test('a different move starts a variation, which can become the main line', () => {
    const main = addLine(newTree(), 0, ['e4', 'e5', 'Nf3'])
    const side = addLine(main.tree, 1, ['c5', 'd4'])
    expect(sans(side.tree)).toEqual(['e4', 'e5', 'Nf3'])
    expect(isMainline(side.tree, side.id)).toBe(false)
    const promoted = promote(side.tree, side.id)
    expect(sans(promoted)).toEqual(['e4', 'c5', 'd4'])
    expect(isMainline(promoted, side.id)).toBe(true)
    expect(movesTo(promoted, side.id)).toEqual(['e2e4', 'c7c5', 'd2d4'])
  })
  test('removing a move removes what follows and never changes the original', () => {
    const { tree } = addLine(newTree(), 0, ['e4', 'e5', 'Nf3'])
    const removed = removeFrom(tree, 2)
    expect(sans(removed.tree)).toEqual(['e4'])
    expect(removed.id).toBe(1)
    expect(sans(tree)).toEqual(['e4', 'e5', 'Nf3'])
    expect(endOf(tree, 0)).toBe(3)
  })
  test('comments, glyphs and removed moves survive saving as PGN', () => {
    let { tree } = addLine(newTree(), 0, ['e4', 'e5', 'Nf3'])
    tree = removeFrom(setGlyph(setComment(tree, 1, 'Best by test'), 1, 1), 3).tree
    const [[back]] = readPgn(writePgn(tree))
    expect(sans(back!)).toEqual(['e4', 'e5'])
    expect(back!.nodes[1]).toMatchObject({ comment: 'Best by test', nags: [1] })
    expect(setGlyph(tree, 1, 1).nodes[1]!.nags).toEqual([])
  })
  test('custom starting positions are kept', () => {
    const fen = '4k3/8/8/8/8/8/4P3/4K3 b - - 0 7'
    const [[back]] = readPgn(writePgn(addMove(newTree(fen), 0, 'Kd7')!.tree))
    expect(back!.nodes[0]!.fen).toBe(fen)
  })
})
