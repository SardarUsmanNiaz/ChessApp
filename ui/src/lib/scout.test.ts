import { describe, expect, test } from 'vitest'
import { HABITS } from './coach'
import { BOTS, SESSA } from './bots'
import { firstMoves, pointsText, recordName, rivalBot, THEIRS, tellingHabits } from './scout'
import type { Studied } from './types'

describe('a rival at the board', () => {
  test('plays at their rating, within what the bots can do', () => {
    expect(rivalBot('lichess', 'Rival', 1650)).toMatchObject({ id: 'rival', name: 'Rival', rating: 1650, mind: { kind: 'human' } })
    expect(rivalBot('lichess', 'Rival', 2900)).toMatchObject({ rating: 2900, mind: { kind: 'engine', rating: 2600 } })
    expect(rivalBot('chesscom', 'Rival', 300)).toMatchObject({ rating: 300, mind: { kind: 'human', rating: 1000 } })
  })
  test('is never mistaken for a bot of the climb, whatever they are called', () => {
    expect(recordName(rivalBot('lichess', 'Pip', 900))).toBe('Pip (practice bot)')
    expect([...BOTS, SESSA].map(recordName)).toEqual([...BOTS, SESSA].map((b) => b.name))
  })
})

test('points are written as chess players write them', () => {
  expect([0, 0.5, 1, 2.5, 7].map(pointsText)).toEqual(['0', '½', '1', '2½', '7'])
})

test('first moves show the common ones and gather the rest', () => {
  const move = (san: string, n: number) => ({ uci: san, san, white: n, draws: 0, black: 0 })
  expect(firstMoves([move('e4', 60), move('d4', 25), move('c4', 9), move('Nf3', 4), move('b3', 2)], 3)).toEqual([
    { uci: 'e4', san: 'e4', games: 60, share: 60 }, { uci: 'd4', san: 'd4', games: 25, share: 25 }, { uci: 'c4', san: 'c4', games: 9, share: 9 },
  ])
  expect(firstMoves([], 3)).toEqual([])
})

describe('their habits', () => {
  test('have words of their own, for every kind of mistake', () => {
    expect(Object.keys(THEIRS).sort()).toEqual(Object.keys(HABITS).sort())
    for (const { name, use } of Object.values(THEIRS)) {
      expect(name).not.toMatch(/you|'/i)
      expect(use).toMatch(/^[A-Z].*\.$/)
      expect(use).not.toMatch(/'/)
    }
  })
  test('are told only when they come up often enough', () => {
    const habit = (about: 'hanging' | 'fork', count: number, cost: number) => ({ about, count, countBefore: 0, cost, before: null })
    const studied: Studied = { games: 10, accuracy: 80, phases: [null, null, null], habits: [habit('hanging', 6, 9), habit('fork', 2, 5)] }
    expect(tellingHabits(studied).map((h) => h.about)).toEqual(['hanging'])
    expect(tellingHabits({ ...studied, games: 3 })).toEqual([])
  })
})
