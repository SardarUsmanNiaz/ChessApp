import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, test } from 'vitest'
import { EVERYONE } from './bots'
import { loadRulesFromBytes } from './rules'
import { fresh, KINDS, leadOf, momentOf, moodOf, openingTitle, speak, VOICES, type Moment } from './talk'
import { addLine, endOf, newTree } from './tree'
import type { Side } from './types'

beforeAll(() => {
  loadRulesFromBytes(readFileSync(new URL('../wasm/chess_wasm_bg.wasm', import.meta.url)))
})

/** What `bot` notices after the last of these moves. */
function after(moves: string, bot: Side, fen?: string): Moment | null {
  const { tree } = addLine(newTree(fen), 0, moves.split(' '))
  expect(tree.nodes.length).toBe(moves.split(' ').length + 1)
  return momentOf(tree, endOf(tree, 0), bot)
}

describe('what a bot notices', () => {
  test('nothing in a quiet move', () => {
    expect(after('e4 e5 Nf3', 'black')).toBeNull()
    expect(after('e4', 'white')).toBeNull()
  })
  test('a piece it won, once nobody can take back', () => {
    expect(after('e4 e5 Nf3 Nc6 Nxe5 Nxe5', 'black')).toEqual({ kind: 'took', piece: 'knight' })
  })
  test('a piece it lost', () => {
    expect(after('e4 e5 Nf3 Nc6 Nxe5 Nxe5', 'white')).toEqual({ kind: 'lost', piece: 'knight' })
  })
  test('not a piece that can still be taken back', () => {
    expect(after('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4', 'black')).toBeNull()
  })
  test('an even trade, once it is complete', () => {
    expect(after('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4', 'black')).toEqual({ kind: 'traded' })
    expect(after('e4 e5 Nf3 Nc6 d4 exd4 Nxd4 Nxd4 Qxd4', 'white')).toEqual({ kind: 'traded' })
    expect(after('e4 d5 exd5 Qxd5', 'black')).toBeNull()
  })
  test('not a pawn', () => {
    expect(after('e4 d5 exd5', 'black')).toBeNull()
  })
  test('the queens leaving the board', () => {
    expect(after('d4 d5 c4 dxc4 e4 e5 dxe5 Qxd1+ Kxd1', 'black')).toEqual({ kind: 'queensOff' })
  })
  test('checks, given and received', () => {
    expect(after('e4 e5 Qh5 Nc6 Qxf7+', 'black')).toEqual({ kind: 'inCheck' })
    expect(after('d4 e5 c3 Bb4 cxb4 Qh4 a3 Qxf2+', 'black')).toEqual({ kind: 'check' })
  })
  test('a new queen, whoever makes it', () => {
    const fen = '8/P5k1/8/8/8/8/6K1/8 w - - 0 1'
    expect(after('a8=Q', 'white', fen)).toEqual({ kind: 'promoted' })
    expect(after('a8=Q', 'black', fen)).toEqual({ kind: 'theirQueen' })
  })
  test('castling, its own and the player’s', () => {
    const fen = 'r3k2r/pppqpppp/2n2n2/3p4/3P4/2N2N2/PPPQPPPP/R3K2R w KQkq - 0 1'
    expect(after('O-O', 'white', fen)).toEqual({ kind: 'castled' })
    expect(after('O-O', 'black', fen)).toEqual({ kind: 'theirCastle' })
  })
  test('the endgame, when a trade brings it about', () => {
    const fen = '3rk2r/ppp2ppp/4n3/8/8/4B3/PPP2PPP/RN1R2K1 w - - 0 1'
    expect(after('Rxd8+ Kxd8', 'black', fen)).toEqual({ kind: 'endgame' })
  })
  test('nothing about the end of the game, which has its own words', () => {
    expect(after('f3 e5 g4 Qh4#', 'black')).toBeNull()
  })
})

describe('what it says', () => {
  const always = 0
  test('speaks in its own voice about what happened', () => {
    const line = speak('viktor', { kind: 'took', piece: 'rook' }, 20, fresh(), always)!
    expect(VOICES.viktor!.took.map((l) => l.replaceAll('{piece}', 'rook'))).toContain(line)
  })
  test('never says the same thing twice in a game', () => {
    let chat = fresh()
    const said = new Set<string>()
    for (let i = 0; i < 12; i++) {
      const line = speak('pip', { kind: 'lost', piece: 'knight' }, i * 20, chat, always)
      if (!line) break
      expect(said.has(line)).toBe(false)
      said.add(line)
      chat = { ...chat, lines: [...chat.lines, line], at: i * 20 }
    }
    expect(said.size).toBe(VOICES.pip!.lost.length)
  })
  test('does not chatter: small things wait until it has been quiet for a while', () => {
    const chat = { lines: ['Hello.'], kinds: [], at: 10 }
    expect(speak('juniper', { kind: 'check' }, 12, chat, always, true)).toBeNull()
    expect(speak('juniper', { kind: 'check' }, 18, chat, always, true)).not.toBeNull()
    expect(speak('juniper', { kind: 'lost', piece: 'queen' }, 12, chat, always)).not.toBeNull()
  })
  test('mentions the endgame, the queens and the opening only once', () => {
    for (const kind of ['endgame', 'queensOff', 'opening', 'waiting', 'theirCastle'] as const) {
      expect(speak('otto', { kind, opening: 'Italian Game' }, 40, { lines: [], kinds: [kind], at: 0 }, always, true)).toBeNull()
    }
  })
  test('fills in every gap', () => {
    for (const { id } of EVERYONE) for (const kind of KINDS) for (let i = 0; i < VOICES[id]![kind].length; i++) {
      const line = speak(id, { kind, piece: 'bishop', opening: 'Caro-Kann Defense' }, 99, fresh(), (i + 0.01) / VOICES[id]![kind].length, true)
      expect(line, `${id} ${kind} ${i}`).toBeTruthy()
      expect(line).not.toMatch(/[{}]/)
    }
  })
})

describe('the voices', () => {
  const lines = Object.entries(VOICES).flatMap(([bot, voice]) => Object.entries(voice).flatMap(([kind, all]) => all.map((line) => ({ bot, kind, line }))))
  test('every bot has something to say about everything', () => {
    for (const { id } of EVERYONE) for (const kind of KINDS) expect(VOICES[id]?.[kind]?.length, `${id} ${kind}`).toBeGreaterThan(0)
  })
  test('things that happen often have several lines', () => {
    for (const { id } of EVERYONE) for (const kind of ['took', 'lost', 'check', 'inCheck', 'traded'] as const) expect(VOICES[id]![kind].length, `${id} ${kind}`).toBeGreaterThan(2)
  })
  test('no two bots share a line', () => {
    const seen = new Map<string, string>()
    for (const { bot, kind, line } of lines) {
      expect(seen.get(line), `${bot} ${kind}: ${line}`).toBeUndefined()
      seen.set(line, bot)
    }
  })
  test('lines are short, finished sentences without decoration', () => {
    for (const { bot, kind, line } of lines) {
      expect(line.length, `${bot} ${kind}: ${line}`).toBeLessThanOrEqual(96)
      expect(line, `${bot} ${kind}`).toMatch(/^[A-Z{].*[.?!…]$/)
      expect(line).not.toMatch(/[·→—']|\p{Extended_Pictographic}/u)
    }
  })
  test('greetings fit beside the face in the lobby', () => {
    for (const { bot, kind, line } of lines) if (['hello', 'ahead', 'behind', 'level'].includes(kind)) expect(line.length, `${bot}: ${line}`).toBeLessThanOrEqual(58)
  })
  test('pieces and openings are named only where there is one', () => {
    for (const { bot, kind, line } of lines) {
      if (line.includes('{piece}')) expect(['took', 'lost'], `${bot}: ${line}`).toContain(kind)
      if (line.includes('{opening}')) expect(kind, `${bot}: ${line}`).toBe('opening')
      expect(line.replace(/\{(piece|opening)\}/g, '')).not.toMatch(/[{}]/)
    }
  })
})

describe('how it looks', () => {
  test('shows what just happened, then how the game is going', () => {
    expect(moodOf({ kind: 'lost', piece: 'rook' }, -5, true)).toBe('startled')
    expect(moodOf({ kind: 'inCheck' }, 0, true)).toBe('startled')
    expect(moodOf({ kind: 'took', piece: 'rook' }, 5, false)).toBe('pleased')
    expect(moodOf(null, 0, true)).toBe('thinking')
    expect(moodOf(null, 4, false)).toBe('pleased')
    expect(moodOf(null, -4, false)).toBe('worried')
    expect(moodOf(null, 1, false)).toBe('calm')
  })
  test('does not smile right after losing a piece, even when ahead', () => {
    expect(moodOf(null, 4, false, 'lost')).toBe('worried')
    expect(moodOf(null, 4, false, 'check')).toBe('pleased')
  })
  test('is a good sport at the end', () => {
    expect(moodOf({ kind: 'beaten' }, -9, false)).toBe('calm')
    expect(moodOf({ kind: 'draw' }, -9, false)).toBe('calm')
    expect(moodOf({ kind: 'won' }, 9, false)).toBe('pleased')
  })
  test('goes by the pieces on the board', () => {
    expect(leadOf('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 'white')).toBe(6)
    expect(leadOf('4k3/8/8/8/8/8/4P3/R3K3 w - - 0 1', 'black')).toBe(-6)
  })
})

test('an opening is called by its short name', () => {
  expect(openingTitle('Italian Game: Two Knights Defense, Modern Bishop’s Opening')).toBe('Italian Game')
  expect(openingTitle('Queen’s Gambit Declined')).toBe('Queen’s Gambit Declined')
})
