import { describe, expect, test } from 'vitest'
import { BOTS, mindAt } from './bots'

describe('a mind for any level', () => {
  test('is Pip’s at Pip’s level, and Ingrid’s at Ingrid’s', () => {
    for (const id of ['pip', 'ingrid']) {
      const bot = BOTS.find((b) => b.id === id)!
      const { style: _, ...plain } = bot.mind as Extract<typeof bot.mind, { kind: 'human' }>
      expect(mindAt(bot.rating)).toMatchObject(plain)
    }
  })
  test('gets stronger and steadier with every step', () => {
    let last = mindAt(700)
    for (let level = 800; level <= 1900; level += 50) {
      const mind = mindAt(level)
      if (mind.kind !== 'human' || last.kind !== 'human') throw new Error('should play like a person')
      expect(mind.temperature).toBeLessThan(last.temperature)
      expect(mind.rating).toBeGreaterThanOrEqual(last.rating)
      expect(mind.care).toBeGreaterThanOrEqual(last.care!)
      expect(Number.isInteger(mind.rating)).toBe(true)
      last = mind
    }
  })
  test('hands over to the engine above the strongest human bot', () => {
    expect(mindAt(2300)).toEqual({ kind: 'engine', rating: 2300 })
  })
})
