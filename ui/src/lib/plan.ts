// What to do today: a short list made from what is due, what was missed and what comes next.
import type { Best, CardCounts } from './types'

export interface Task { id: 'mistakes' | 'openings' | 'focus' | 'puzzles' | 'lesson'; title: string; done: number; of: number }

const PUZZLES = 10
const MOST_MISTAKES = 10
const MOST_POSITIONS = 20

export function planFor({ focus, today, mistakes, openings, bests, lesson }: {
  /** What costs the player most, with how many puzzles about it were tried today. */
  focus: { name: string; done: number } | null
  /** Puzzles tried today. */
  today: number
  mistakes: CardCounts
  openings: CardCounts
  bests: Best[]
  lesson: { id: string; name: string } | null
}): Task[] {
  const doneIn = (test: (mode: string) => boolean) => bests.filter((b) => test(b.mode)).reduce((n, b) => n + b.today, 0)
  const cards = (id: 'mistakes' | 'openings', title: string, due: number, mode: string, most: number): Task[] => {
    const done = doneIn((m) => m === mode)
    const of = Math.min(most, done + due)
    return of ? [{ id, title, done: Math.min(done, of), of }] : []
  }
  const half = PUZZLES / 2
  const focused = focus ? Math.min(focus.done, half, today) : 0
  const lessons = doneIn((m) => m.startsWith('lesson:'))
  return [
    ...cards('mistakes', 'Fix your own mistakes', mistakes.due, 'mistake', MOST_MISTAKES),
    ...cards('openings', 'Recall your openings', openings.due, 'opening', MOST_POSITIONS),
    ...(focus
      ? [{ id: 'focus' as const, title: `Work on ${focus.name}`, done: focused, of: half }, { id: 'puzzles' as const, title: 'Solve mixed puzzles', done: Math.min(today - focused, half), of: half }]
      : [{ id: 'puzzles' as const, title: 'Solve puzzles', done: Math.min(today, PUZZLES), of: PUZZLES }]),
    ...(lesson || lessons ? [{ id: 'lesson' as const, title: lessons ? 'Take a lesson' : `Lesson: ${lesson!.name}`, done: Math.min(1, lessons), of: 1 }] : []),
  ]
}

export interface CalendarDay { day: number; count: number; ahead: boolean }

/** Whole weeks from Monday, the last one holding today. Days are counted from 1 January 1970, a Thursday. */
export function calendar(activity: [number, number][], today: number, weeks: number): CalendarDay[][] {
  const counts = new Map(activity)
  const monday = today - ((today + 3) % 7)
  return Array.from({ length: weeks }, (_, w) => Array.from({ length: 7 }, (_, d) => {
    const day = monday - (weeks - 1 - w) * 7 + d
    return { day, count: counts.get(day) ?? 0, ahead: day > today }
  }))
}
