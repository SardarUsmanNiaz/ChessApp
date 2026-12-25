import { describe, expect, test } from 'vitest'
import { BOTS } from './bots'
import { against, climb, CLIMB, grainsOf, sessaLevel, standing, type BotGame } from './climb'

let id = 0
const game = (bot: string, score: BotGame['score'], more: Partial<BotGame> = {}): BotGame => ({ id: ++id, bot, level: null, score, helped: false, playedAt: id, ...more })

describe('the score against a bot', () => {
  const games = [game('Otto', 1), game('Otto', 0), game('Otto', 0.5), game('Otto', 0), game('Pip', 1)]
  test('counts only games against that bot', () => {
    expect(against(games, 'Otto')).toEqual({ wins: 1, draws: 1, losses: 2 })
  })
  test('is put in words, with halves for draws', () => {
    expect(standing(against([], 'Otto'), 'Otto')).toBe('You have not played yet.')
    expect(standing(against(games, 'Otto'), 'Otto')).toBe('Otto leads 2½ to 1½.')
    expect(standing({ wins: 3, draws: 0, losses: 1 }, 'Pip')).toBe('You lead 3 to 1.')
    expect(standing({ wins: 1, draws: 1, losses: 1 }, 'Pip')).toBe('Level at 1½ each.')
    expect(standing({ wins: 0, draws: 1, losses: 0 }, 'Pip')).toBe('Level at ½ each.')
  })
})

describe('the climb', () => {
  test('has nine steps, each worth twice the one before', () => {
    expect(CLIMB.map((b) => b.id)).toEqual(BOTS.map((b) => b.id))
    expect(CLIMB.map(grainsOf)).toEqual([1, 2, 4, 8, 16, 32, 64, 128, 256])
    for (let i = 1; i < CLIMB.length; i++) expect(CLIMB[i]!.rating).toBeGreaterThan(CLIMB[i - 1]!.rating)
  })
  test('starts at the bottom', () => {
    expect(climb([])).toEqual({ beaten: new Set(), grains: 0, next: CLIMB[0] })
  })
  test('gathers the grains of everyone beaten once, in any order', () => {
    const { beaten, grains, next } = climb([game('Pip', 1), game('Pip', 1), game('Otto', 1), game('Juniper', 0.5), game('Marisol', 0)])
    expect([[...beaten], grains, next?.name]).toEqual([['pip', 'otto'], 5, 'Juniper'])
  })
  test('does not count a win with help', () => {
    expect(climb([game('Pip', 1, { helped: true })]).grains).toBe(0)
  })
  test('ends when all are beaten', () => {
    const all = climb(CLIMB.map((b) => game(b.name, 1)))
    expect([all.grains, all.next]).toEqual([511, null])
  })
})

describe('the level Sessa plays at', () => {
  const met = (level: number, score: BotGame['score'], more = {}) => game('Sessa', score, { level, ...more })
  test('begins at the player’s own', () => {
    expect(sessaLevel([], 1234)).toBe(1230)
    expect(sessaLevel([game('Pip', 1)], 1500)).toBe(1500)
  })
  test('goes up after a win and down after a loss, in smaller and smaller steps', () => {
    expect(sessaLevel([met(1200, 1)], 1200)).toBe(1300)
    expect(sessaLevel([met(1200, 0)], 1200)).toBe(1100)
    expect(sessaLevel([met(1200, 0.5)], 1200)).toBe(1200)
    expect(sessaLevel([met(1200, 1), met(1300, 1), met(1400, 0)], 1200)).toBe(1340)
    expect(sessaLevel([...Array.from({ length: 5 }, () => met(1400, 0.5)), met(1400, 1)], 1200)).toBe(1430)
  })
  test('goes by the latest game, however the list is sorted', () => {
    const [a, b] = [met(1200, 1), met(1300, 0)]
    expect(sessaLevel([b, a], 1200)).toBe(sessaLevel([a, b], 1200))
    expect(sessaLevel([b, a], 1200)).toBe(1200)
  })
  test('does not go up for a win with help', () => {
    expect(sessaLevel([met(1200, 1, { helped: true })], 1200)).toBe(1200)
  })
  test('stays within what Sessa can play', () => {
    expect([sessaLevel([], 300), sessaLevel([], 3000), sessaLevel([met(2600, 1)], 0)]).toEqual([700, 2600, 2600])
  })
})
