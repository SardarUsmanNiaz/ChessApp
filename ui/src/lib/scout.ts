// Preparing for a real opponent: the bot that stands in for them, and what to make of their games.
import { HIGHEST, LOWEST, mindAt, type Bot } from './bots'
import type { About, Explored, Habit, Site, Studied } from './types'

/** Who is being prepared for, and at which speed; null for all of them. */
export interface Target { site: Site; name: string; speed: string | null }

/** Opens like the rival, and then plays like anyone of their rating. */
export function rivalBot(site: Site, name: string, rating: number): Bot {
  return {
    id: 'rival', name, rating, rival: site,
    about: `Opens the way ${name} does. After that it plays like anyone of that rating.`,
    mind: mindAt(Math.min(HIGHEST, Math.max(LOWEST, rating))),
  }
}

/** The name a bot has in the library. A stand-in is not the real person, and never one of the climb. */
export const recordName = (bot: Bot) => (bot.rival ? `${bot.name} (practice bot)` : bot.name)

export const pointsText = (points: number) => (points % 1 ? `${Math.floor(points) || ''}½` : String(points))

export interface FirstMove { uci: string; san: string; games: number; share: number }

/** The most common moves from a position, with their share in percent. */
export function firstMoves(moves: Explored[], count: number): FirstMove[] {
  const games = (m: Explored) => m.white + m.draws + m.black
  const all = moves.reduce((sum, m) => sum + games(m), 0)
  return moves.slice(0, count).map((m) => ({ uci: m.uci, san: m.san, games: games(m), share: Math.round((100 * games(m)) / all) }))
}

/** What a rival tends to get wrong, and what to do about it. */
export const THEIRS: Record<About, { name: string; use: string }> = {
  hanging: { name: 'Leaves pieces loose', use: 'After each of their moves, look for something undefended.' },
  fork: { name: 'Walks into forks', use: 'Bring a knight to the centre, where it can hit two things at once.' },
  pin: { name: 'Walks into pins', use: 'Line up bishops and rooks with their king and queen.' },
  skewer: { name: 'Walks into skewers', use: 'Look along open lines for two of their pieces in a row.' },
  discovery: { name: 'Overlooks discovered attacks', use: 'Look for a piece that uncovers another when it moves.' },
  trap: { name: 'Gets pieces trapped', use: 'When a piece goes deep into your half, count its ways out.' },
  material: { name: 'Loses material in exchanges', use: 'Count attackers and defenders before every exchange.' },
  missedCapture: { name: 'Overlooks free captures', use: 'Never rely on it, but do not panic when something of yours hangs.' },
  missedWin: { name: 'Misses tactics', use: 'Stay in the game when you stand worse. The blow may not come.' },
  mated: { name: 'Gets caught in mating attacks', use: 'Keep pieces near their king, and look at checks first.' },
  missedMate: { name: 'Misses checkmates', use: 'Play on in a bad position. They do not always finish.' },
  kingSafety: { name: 'Neglects the king', use: 'Open lines towards their king before you trade pieces.' },
  chased: { name: 'Lets pieces be driven back', use: 'Gain time by attacking their pieces with pawns.' },
  threat: { name: 'Overlooks threats', use: 'Make a threat whenever a good move offers one.' },
  passedPawn: { name: 'Lets passed pawns run', use: 'Make a passed pawn, and push it.' },
  pawns: { name: 'Ends up with weak pawns', use: 'Trade pieces, then go for the pawns that nobody can defend.' },
  trade: { name: 'Trades at the wrong moment', use: 'Offer the trades that help you. They may well accept.' },
  development: { name: 'Develops slowly', use: 'Open the position early, while their pieces are still at home.' },
}

const ENOUGH_GAMES = 5
const ENOUGH_CASES = 3

/** The habits there is good evidence for, the costliest first. */
export const tellingHabits = ({ games, habits }: Studied): Habit[] => (games < ENOUGH_GAMES ? [] : habits.filter((h) => h.count >= ENOUGH_CASES).slice(0, 4))

const SPEEDS: { [speed: string]: string } = { ultraBullet: 'UltraBullet', bullet: 'Bullet', blitz: 'Blitz', rapid: 'Rapid', classical: 'Classical', daily: 'Daily', correspondence: 'Correspondence' }
export const speedName = (speed: string) => SPEEDS[speed] ?? speed
