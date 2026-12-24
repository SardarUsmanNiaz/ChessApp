import { expect, test } from 'vitest'
import { calendar, planFor } from './plan'

const none = { due: 0, total: 0, learned: 0 }
const base = { today: 0, mistakes: none, openings: none, bests: [], lesson: null }

test('a new player gets puzzles and a lesson, and nothing that is empty', () => {
  const plan = planFor({ ...base, lesson: { id: 'safe', name: 'Is it safe?' } })
  expect(plan.map((t) => [t.id, t.done, t.of])).toEqual([['puzzles', 0, 10], ['lesson', 0, 1]])
})

test('what is due today joins the plan, and what was done today counts', () => {
  const plan = planFor({
    ...base, today: 4, mistakes: { due: 30, total: 40, learned: 0 }, openings: { due: 0, total: 9, learned: 2 },
    bests: [{ mode: 'opening', best: 1, times: 20, today: 6 }, { mode: 'mistake', best: 1, times: 3, today: 3 }, { mode: 'lesson:safe', best: 3, times: 1, today: 1 }],
  })
  // At most ten mistakes a day; openings are finished, because nothing more is due.
  expect(plan.map((t) => [t.id, t.done, t.of])).toEqual([['mistakes', 3, 10], ['openings', 6, 6], ['puzzles', 4, 10], ['lesson', 1, 1]])
})

test('the calendar ends today and fills whole weeks from Monday', () => {
  // Day 20 in this count is a Wednesday (1 January 1970 was a Thursday).
  const weeks = calendar([[20, 3], [12, 1]], 20, 2)
  expect(weeks.map((w) => w.map((d) => d.day))).toEqual([[11, 12, 13, 14, 15, 16, 17], [18, 19, 20, 21, 22, 23, 24]])
  expect(weeks[0]![1]!.count).toBe(1)
  expect(weeks[1]![2]).toEqual({ day: 20, count: 3, ahead: false })
  expect(weeks[1]![3]!.ahead).toBe(true)
})
