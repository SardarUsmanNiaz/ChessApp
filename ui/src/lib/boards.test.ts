import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { blankBoard, isBlank, packBoards, titleOf, unpackBoards } from './boards'
import { readText } from './reading'
import { loadRulesFromBytes } from './rules'
import { addLine, newTree } from './tree'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })

test('a board is blank until something is on it', () => {
  expect(isBlank(blankBoard(1))).toBe(true)
  const played = addLine(newTree(), 0, ['e2e4'])
  expect(isBlank({ ...blankBoard(1), tree: played.tree })).toBe(false)
  expect(isBlank({ ...blankBoard(1), tree: newTree('8/8/8/4k3/8/8/8/K6Q w - - 0 1') })).toBe(false)
})

test('a tab is named after what is on it', () => {
  const named = (text: string) => { const r = readText(text); return r?.kind === 'game' || r?.kind === 'position' ? titleOf({ ...blankBoard(1), tree: r.tree }) : null }
  expect(titleOf(blankBoard(1))).toBe('Empty board')
  expect(named('[White "Morphy, Paul"]\n[Black "Karl"]\n\n1. e4 e5 *')).toBe('Morphy – Karl')
  expect(named('1. e4 e5 2. Nf3')).toBe('1. e4 e5 2. Nf3')
  expect(named('8/8/8/4k3/8/8/8/K6Q w - - 0 1')).toBe('Position')
})

test('boards come back as they were left', () => {
  const { tree, id } = addLine(newTree(), 0, ['e2e4', 'e7e5'])
  const boards = [{ ...blankBoard(4), tree, at: id, orientation: 'black' as const }, blankBoard(7)]
  expect(unpackBoards(packBoards(boards, 7))).toEqual({ boards, board: 7 })
  expect(unpackBoards('not json')).toBeNull()
  expect(unpackBoards('{"boards":[],"board":1}')).toBeNull()
})

test('whatever is pasted is recognised', () => {
  const kind = (text: string) => readText(text)?.kind ?? null
  expect(kind('rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1')).toBe('position')
  expect(kind('  r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w  ')).toBe('position')
  expect(kind('1. e4 e5 2. Nf3 Nc6')).toBe('game')
  expect(kind('e4 e5 Nf3')).toBe('game')
  expect(kind('https://lichess.org/abcd1234')).toBe('link')
  expect(kind('www.chess.com/game/live/123456789')).toBe('link')
  expect(kind('[Event "A"]\n\n1. e4 *\n\n[Event "B"]\n\n1. d4 *')).toBe('games')
  expect(kind('hello there')).toBeNull()
  expect(kind('')).toBeNull()
})
