import { atLevel, BOTS, CLOCKS, SESSA, type Bot } from './bots'
import type { Book } from './book'
import type { Drill } from './drills'
import { addLine, endOf, mainline, movesTo, newTree, removeFrom } from './tree'
import { rivalBot } from './scout'
import type { GameTree, Side, Site } from './types'

export type Clocks = Record<Side, number>
export interface MatchSetup {
  bot: Bot; side: Side; tree: GameTree; clock: (typeof CLOCKS)[number]; started: number; drill?: Drill
  /** Time left when a game is picked up again. */
  left?: Clocks
  /** Help used so far in a game that is picked up again. */
  help?: Help[]
  /** What the bot plays from memory. */
  book?: Book
  /** The moves that were on the board when the game began. */
  line?: string[]
}

/** Help the player had. A win with any of it does not count for the climb. */
export type Help = 'hints' | 'moves taken back' | 'warnings'

/** Who wins when `loser` runs out of time. A bare king can never give mate, so then it is a draw. */
export function timeUp(fen: string, loser: Side): Side | 'draw' {
  const winner: Side = loser === 'white' ? 'black' : 'white'
  const theirs = fen.split(' ')[0]!.match(winner === 'white' ? /[A-Z]/g : /[a-z]/g) ?? []
  return theirs.length > 1 ? winner : 'draw'
}

/** The game without its last moves. */
export function goBack(tree: GameTree, plies: number): { tree: GameTree; id: number } {
  const line = mainline(tree)
  const first = line[Math.max(1, line.length - plies)]
  return first === undefined ? { tree, id: 0 } : removeFrom(tree, first)
}

/** Writes down a game in progress, so it can wait until the player comes back. */
export function pack({ bot, side, clock, started, book, line }: MatchSetup, tree: GameTree, left: Clocks, help: Help[] = []): string {
  const { fen } = tree.nodes[0]!
  const clocks = mainline(tree).slice(1).map((id) => tree.nodes[id]!.clock)
  return JSON.stringify({ bot: bot.id, level: bot.rating, rival: bot.rival && { site: bot.rival, name: bot.name }, book, line, side, clock: clock.label, started, fen, chess960: tree.chess960, moves: movesTo(tree, endOf(tree, 0)), clocks, left, help })
}

export function unpack(text: string): { match: MatchSetup; left: Clocks } | null {
  try {
    const saved = JSON.parse(text) as { bot: string; level?: number; side: Side; clock: string; started: number; fen: string; chess960: boolean; moves: string[]; clocks: (number | null)[]; left: Clocks; help?: Help[]; rival?: { site: Site; name: string }; book?: Book; line?: string[] }
    const bot = saved.rival ? rivalBot(saved.rival.site, saved.rival.name, saved.level ?? 1500) : saved.bot === SESSA.id && saved.level ? atLevel(saved.level) : BOTS.find((b) => b.id === saved.bot)
    const clock = CLOCKS.find((c) => c.label === saved.clock)
    if (!bot || !clock) return null
    const { tree } = addLine(newTree(saved.fen, saved.chess960), 0, saved.moves)
    const nodes = tree.nodes.map((n, i) => (i ? { ...n, clock: saved.clocks[i - 1] ?? null } : n))
    return { match: { bot, side: saved.side, clock, started: saved.started, help: saved.help ?? [], book: saved.book, line: saved.line, tree: { ...tree, nodes } }, left: saved.left }
  } catch {
    return null
  }
}
