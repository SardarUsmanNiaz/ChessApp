import { BOTS, CLOCKS, type Bot } from './bots'
import type { Drill } from './drills'
import { addLine, endOf, mainline, movesTo, newTree } from './tree'
import type { GameTree, Side } from './types'

export type Clocks = Record<Side, number>
export interface MatchSetup {
  bot: Bot; side: Side; tree: GameTree; clock: (typeof CLOCKS)[number]; started: number; drill?: Drill
  /** Time left when a game is picked up again. */
  left?: Clocks
}

/** Who wins when `loser` runs out of time. A bare king can never give mate, so then it is a draw. */
export function timeUp(fen: string, loser: Side): Side | 'draw' {
  const winner: Side = loser === 'white' ? 'black' : 'white'
  const theirs = fen.split(' ')[0]!.match(winner === 'white' ? /[A-Z]/g : /[a-z]/g) ?? []
  return theirs.length > 1 ? winner : 'draw'
}

/** Writes down a game in progress, so it can wait until the player comes back. */
export function pack({ bot, side, clock, started }: MatchSetup, tree: GameTree, left: Clocks): string {
  const { fen } = tree.nodes[0]!
  const clocks = mainline(tree).slice(1).map((id) => tree.nodes[id]!.clock)
  return JSON.stringify({ bot: bot.id, side, clock: clock.label, started, fen, chess960: tree.chess960, moves: movesTo(tree, endOf(tree, 0)), clocks, left })
}

export function unpack(text: string): { match: MatchSetup; left: Clocks } | null {
  try {
    const saved = JSON.parse(text) as { bot: string; side: Side; clock: string; started: number; fen: string; chess960: boolean; moves: string[]; clocks: (number | null)[]; left: Clocks }
    const bot = BOTS.find((b) => b.id === saved.bot)
    const clock = CLOCKS.find((c) => c.label === saved.clock)
    if (!bot || !clock) return null
    const { tree } = addLine(newTree(saved.fen, saved.chess960), 0, saved.moves)
    const nodes = tree.nodes.map((n, i) => (i ? { ...n, clock: saved.clocks[i - 1] ?? null } : n))
    return { match: { bot, side: saved.side, clock, started: saved.started, tree: { ...tree, nodes } }, left: saved.left }
  } catch {
    return null
  }
}
