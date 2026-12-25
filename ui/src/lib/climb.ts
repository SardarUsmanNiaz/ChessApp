// How the player stands against the bots. Everything here follows from the games in the library.
import { BOTS, HIGHEST, LOWEST, SESSA, type Bot } from './bots'

export interface BotGame { id: number; bot: string; level: number | null; score: 0 | 0.5 | 1; helped: boolean; playedAt: number }
export interface Record { wins: number; draws: number; losses: number }

/** The bots in the order they are climbed. Each is worth twice the one before, like the squares of the legend. */
export const CLIMB = BOTS
export const grainsOf = (bot: Bot) => 2 ** CLIMB.indexOf(bot)
export const ALL_GRAINS = 2 ** CLIMB.length - 1

export function against(games: BotGame[], bot: string): Record {
  const scores = games.filter((g) => g.bot === bot).map((g) => g.score)
  const count = (score: number) => scores.filter((s) => s === score).length
  return { wins: count(1), draws: count(0.5), losses: count(0) }
}

const points = (whole: number, draws: number) => {
  const full = whole + Math.floor(draws / 2)
  return draws % 2 ? `${full || ''}½` : String(full)
}

export function standing({ wins, draws, losses }: Record, bot: string): string {
  if (!wins && !draws && !losses) return 'You have not played yet.'
  const [mine, theirs] = [points(wins, draws), points(losses, draws)]
  if (wins === losses) return `Level at ${mine} each.`
  return wins > losses ? `You lead ${mine} to ${theirs}.` : `${bot} leads ${theirs} to ${mine}.`
}

/** Who has been beaten without help, and who comes next. */
export function climb(games: BotGame[]): { beaten: Set<string>; grains: number; next: Bot | null } {
  const won = new Set(games.filter((g) => g.score === 1 && !g.helped).map((g) => g.bot))
  const beaten = CLIMB.filter((b) => won.has(b.name))
  return { beaten: new Set(beaten.map((b) => b.id)), grains: beaten.reduce((sum, b) => sum + grainsOf(b), 0), next: CLIMB.find((b) => !won.has(b.name)) ?? null }
}

/** Where Sessa plays next: up after a win, down after a loss, in steps that shrink as the level settles. */
export function sessaLevel(games: BotGame[], rating: number): number {
  const met = games.filter((g) => g.bot === SESSA.name && g.level !== null).sort((a, b) => a.playedAt - b.playedAt)
  const last = met.at(-1)
  const step = met.length < 3 ? 100 : met.length < 6 ? 60 : 30
  const change = !last || (last.helped && last.score === 1) ? 0 : (last.score * 2 - 1) * step
  return Math.min(HIGHEST, Math.max(LOWEST, Math.round(((last?.level ?? rating) + change) / 10) * 10))
}
