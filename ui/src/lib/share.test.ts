import { readFileSync } from 'node:fs'
import { beforeAll, expect, test } from 'vitest'
import { movesOf } from './repertoire'
import { loadRulesFromBytes } from './rules'
import { picturesOf } from './share'
import { addLine, newTree } from './tree'
import type { Review } from './types'

beforeAll(() => { loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url))) })

const game = (result = '1-0') => ({ ...addLine(newTree(), 0, movesOf('e4 e5 Bc4 Nc6 Qh5 Nf6 Qxf7#')).tree, result, headers: [['White', 'Anna'], ['Black', 'Ben'], ['WhiteElo', '1500']] as [string, string][] })
const review = {
  moves: movesOfReview(), scores: Array(8).fill({ kind: 'cp', value: 0 }), keyMoments: [5], summary: 'It was even until 3. ... Nf6.',
  white: { accuracy: 97.2, phases: [null, null, null], counts: [] }, black: { accuracy: 60, phases: [null, null, null], counts: [] }, division: { middle: null, end: null }, turningPoint: 5,
} as unknown as Review
function movesOfReview() {
  return ['e4', 'e5', 'Bc4', 'Nc6', 'Qh5', 'Nf6', 'Qxf7#'].map((san, i) => ({ san, uci: '', class: i === 5 ? 'blunder' : i === 6 ? 'best' : 'good', explanation: { text: `${san} said.`, bestText: i === 5 ? 'g6 keeps the balance.' : null } }))
}
const of = (at: number, names = true, part = {}) => picturesOf({ tree: game(), review, at, side: 'white', opening: "Bishop's Opening", names, ...part })

test('a game says who won, how well both played, and what decided it', () => {
  const picture = of(0).game!
  expect(picture).toMatchObject({ kind: 'game', title: 'Anna won in 4 moves', small: 'Bishop’s Opening', text: 'It was even until 3. ... Nf6.', last: 'h5f7', pins: [{ at: 6, kind: 'blunder' }] })
  expect(picture).toMatchObject({ players: [{ side: 'black', name: 'Ben', rating: null, accuracy: 60 }, { side: 'white', name: 'Anna', rating: '1500', accuracy: 97.2 }] })
})
test('names can be left out', () => {
  expect(of(0, false).game).toMatchObject({ title: 'White won in 4 moves', players: [{ name: 'Black', rating: null }, { name: 'White', rating: null }] })
  expect(of(6, false).move).toMatchObject({ small: 'Move 3, Black' })
})
test('a draw and an unfinished game are named as such', () => {
  expect(of(0, true, { tree: game('1/2-1/2') }).game).toMatchObject({ title: 'A draw after 4 moves' })
  expect(of(0, true, { tree: game('*') }).game).toMatchObject({ title: '4 moves' })
})
test('a move says what is good or bad about it', () => {
  expect(of(6).move).toMatchObject({ badge: 'blunder', title: 'Nf6 is a blunder', text: 'Nf6 said. g6 keeps the balance.', small: 'Anna against Ben, move 3', last: 'g8f6' })
  expect(of(7).move).toMatchObject({ badge: 'best', title: 'Qxf7# is best', text: 'Qxf7# said.' })
  expect(of(0).move).toBeUndefined()
})
test('any position can be shown, reviewed or not', () => {
  const unseen = of(6, true, { review: null })
  expect(Object.keys(unseen)).toEqual(['position'])
  expect(unseen.position).toMatchObject({ title: 'White to move', small: 'Anna against Ben, after move 3' })
  expect(of(7).position).toMatchObject({ title: 'Checkmate' })
  expect(picturesOf({ tree: newTree(), review: null, at: 0, side: 'black', names: true }).position).toMatchObject({ title: 'White to move', small: '', side: 'black' })
})
