import { expect, test } from 'vitest'
import { asTold, change, clockFacts, focusOf, HABITS, improved, marked, shareOf, timeSpent, weekHeadline } from './coach'
import { lessonById } from './lessons'
import { ALL_SKILLS } from './themes'
import type { Coach, Habit } from './types'

const habit = (about: Habit['about'], count: number, cost: number, before: number | null = null): Habit => ({ about, count, countBefore: 4, cost, before })
const clock = { games: 0, moves: 0, mistakes: 0, lowMoves: 0, lowMistakes: 0, rushed: 0, leftInLosses: null }
const week = { games: 0, reviewed: 0, record: { wins: 0, draws: 0, losses: 0 }, accuracy: null, accuracyBefore: null, practised: 0 }
const coach = (habits: Habit[], games = 20): Coach => ({ games, habits, clock, week })

test('every habit has a cure that exists', () => {
  for (const [id, h] of Object.entries(HABITS)) {
    expect(h.puzzles || h.lesson, id).toBeTruthy()
    if (h.puzzles) expect(ALL_SKILLS.some((s) => s.id === h.puzzles), id).toBe(true)
    if (h.lesson) expect(lessonById(h.lesson), id).toBeTruthy()
  }
})

test('the focus is the costliest habit that is more than a coincidence', () => {
  expect(focusOf(coach([habit('fork', 2, 9), habit('hanging', 6, 7), habit('pin', 5, 3)]))?.about).toBe('hanging')
  expect(focusOf(coach([habit('fork', 9, 9)], 4))).toBeNull()
  expect(focusOf(coach([]))).toBeNull()
})

test('a change has to be large enough to mean something', () => {
  expect(change(habit('fork', 5, 4, 8))).toBe(-50)
  expect(change(habit('fork', 5, 9, 4))).toBe(125)
  expect(change(habit('fork', 5, 9, 8))).toBeNull()
  expect(change(habit('fork', 5, 0.2, 0.6))).toBeNull()
  expect(change(habit('fork', 5, 9))).toBeNull()
  // One bad blunder in many games is not a habit that was overcome.
  expect(change({ ...habit('fork', 0, 0, 3), countBefore: 1 })).toBeNull()
  expect(improved(coach([habit('fork', 5, 4, 8), habit('pin', 0, 0, 6), habit('trap', 9, 9, 2)]))?.about).toBe('pin')
})

test('shares are parts of everything the mistakes cost', () => {
  const c = coach([habit('fork', 5, 30), habit('pin', 5, 10)])
  expect(c.habits.map((h) => shareOf(c, h))).toEqual([75, 25])
})

test('the week is summed up by what is known about it', () => {
  expect(weekHeadline(week)).toBeNull()
  expect(weekHeadline({ ...week, games: 6 })).toBe('Six games, none reviewed yet')
  expect(weekHeadline({ ...week, games: 1, reviewed: 1, accuracy: 80 })).toBe('One game this week')
  const known = { ...week, games: 6, reviewed: 5, accuracyBefore: 74 }
  expect(weekHeadline({ ...known, accuracy: 79.4 })).toBe('Your accuracy is up 5 points')
  expect(weekHeadline({ ...known, accuracy: 70.6 })).toBe('Your accuracy is down 3 points')
  expect(weekHeadline({ ...known, accuracy: 74.6 })).toBe('Holding steady at 75% accuracy')
})

test('the clock is only read when there is enough to read', () => {
  expect(clockFacts({ ...clock, games: 2, moves: 60, mistakes: 9 })).toEqual([])
  const facts = clockFacts({ games: 12, moves: 400, mistakes: 30, lowMoves: 40, lowMistakes: 10, rushed: 12, leftInLosses: 48.2 })
  expect(facts.map((f) => f.figure)).toEqual(['12 of 30', '1 in 4', '48%'])
  expect(facts[1]!.text).toBe('moves goes wrong when you are short of time. Otherwise it is 1 in 18.')
  // No worse than usual, so it should not sound like a problem.
  expect(clockFacts({ games: 12, moves: 589, mistakes: 93, lowMoves: 60, lowMistakes: 9, rushed: 12, leftInLosses: null })[1]!.text).toBe('moves goes wrong when you are short of time, no more than usual.')
  // Never short of time: nothing to say about it.
  expect(clockFacts({ games: 12, moves: 400, mistakes: 30, lowMoves: 2, lowMistakes: 1, rushed: 0, leftInLosses: null }).map((f) => f.figure)).toEqual(['0 of 30'])
})

test('a mistake is told as a sentence about your game', () => {
  expect(asTold('f3', 'Winning chances fall from 50% to 30%.')).toBe('In your game you played f3. Your winning chances fell from 50% to 30%.')
  expect(asTold('f3', 'Allows mate in 1 with Qh4#.')).toBe('In your game you played f3, which allows mate in 1 with Qh4#.')
  expect(asTold('f3', 'After Qh4+ the king can no longer castle.')).toBe('In your game you played f3. After Qh4+ the king can no longer castle.')
  expect(asTold('f3', 'There was a way to win material.')).toBe('In your game you played f3. There was a way to win material.')
})

test('a mark stays with its piece and leaves with it', () => {
  // The knight on e4 is attacked by Re1, stays for a move, and is then taken.
  const fens = ['4k3/8/8/8/4n3/8/8/5RK1 w', '4k3/8/8/8/4n3/8/8/4R1K1 b', '3k4/8/8/8/4n3/8/8/4R1K1 w', '3k4/8/8/8/4R3/8/8/6K1 b']
  expect(fens.map((_, i) => marked(fens, i, ['e4'], 'threat'))).toEqual([[], ['e4'], ['e4'], []])
  // A king that lost its castling is marked where it ends up.
  const walk = ['4k3/8/8/7q/8/8/8/4K3 b', '4k3/8/8/8/7q/8/8/4K3 w', '4k3/8/8/8/7q/8/3K4/8 b']
  expect(walk.map((_, i) => marked(walk, i, ['d2'], 'kingSafety'))).toEqual([[], [], ['d2']])
})

test('time spent on a move comes from the clock before it and the increment', () => {
  const clocks = [null, 298, 300, 270, 290]
  expect(timeSpent(clocks, 1, '300+3')).toEqual({ spent: 5, left: 300 })
  expect(timeSpent(clocks, 3, '300+3')).toEqual({ spent: 31, left: 298 })
  expect(timeSpent(clocks, 3, '1/86400')).toBeNull()
  expect(timeSpent([null, 298, null, null], 3, '300')).toBeNull()
})
