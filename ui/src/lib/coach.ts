// What the coach says: names for habits, what helps against them, and when there is enough to go on.
import { reconcile } from '../board/pieces'
import type { About, ClockUse, Coach, Habit, Week } from './types'

interface Cure {
  /** As a heading, and inside a sentence. */
  name: string; said: string
  /** The puzzle theme and the lesson that help. */
  puzzles: string | null; lesson: string | null
}

export const HABITS: Record<About, Cure> = {
  hanging: { name: 'Pieces left loose', said: 'loose pieces', puzzles: 'hangingPiece', lesson: 'safe' },
  fork: { name: 'Forks', said: 'forks', puzzles: 'fork', lesson: 'fork' },
  pin: { name: 'Pins', said: 'pins', puzzles: 'pin', lesson: 'pin' },
  skewer: { name: 'Skewers', said: 'skewers', puzzles: 'skewer', lesson: 'skewer' },
  discovery: { name: 'Discovered attacks', said: 'discovered attacks', puzzles: 'discoveredAttack', lesson: 'discovered' },
  trap: { name: 'Trapped pieces', said: 'trapped pieces', puzzles: 'trappedPiece', lesson: 'attacked' },
  material: { name: 'Lost material', said: 'lost material', puzzles: 'capturingDefender', lesson: 'count' },
  missedCapture: { name: 'Missed captures', said: 'missed captures', puzzles: 'hangingPiece', lesson: 'safe' },
  missedWin: { name: 'Missed tactics', said: 'missed tactics', puzzles: null, lesson: 'forcing' },
  mated: { name: 'Mating attacks', said: 'mating attacks', puzzles: 'mateIn2', lesson: 'back-rank' },
  missedMate: { name: 'Missed checkmates', said: 'missed checkmates', puzzles: 'mateIn2', lesson: 'back-rank' },
  kingSafety: { name: 'King safety', said: 'king safety', puzzles: 'exposedKing', lesson: 'castle' },
  chased: { name: 'Pieces driven back', said: 'pieces driven back', puzzles: null, lesson: 'early-queen' },
  threat: { name: 'Threats', said: 'threats', puzzles: 'defensiveMove', lesson: 'attacked' },
  passedPawn: { name: 'Passed pawns', said: 'passed pawns', puzzles: 'advancedPawn', lesson: 'passed' },
  pawns: { name: 'Weak pawns', said: 'weak pawns', puzzles: 'pawnEndgame', lesson: null },
  trade: { name: 'Trades', said: 'trades', puzzles: null, lesson: 'ahead' },
  development: { name: 'Slow development', said: 'slow development', puzzles: null, lesson: 'centre' },
}

/** Reviewed games, and cases among them, before a habit is more than a coincidence. */
const ENOUGH_GAMES = 5
const ENOUGH_CASES = 3

/** What to work on: the costliest habit there is good evidence for. */
export const focusOf = (coach: Coach, fits: (cure: Cure) => unknown = () => true): Habit | null =>
  (coach.games >= ENOUGH_GAMES && coach.habits.find((h) => h.count >= ENOUGH_CASES && fits(HABITS[h.about]))) || null

/** How much more or less a habit costs than it did, in percent; nothing when that may be chance. */
export function change({ count, countBefore, cost, before }: Habit): number | null {
  if (!before || Math.max(count, countBefore) < ENOUGH_CASES || Math.abs(cost - before) < 1) return null
  const by = Math.round((cost / before - 1) * 100)
  return Math.abs(by) < 25 ? null : by
}

/** A habit's part in everything the player's mistakes cost, in percent. */
export const shareOf = (coach: Coach, habit: Habit) => Math.round((100 * habit.cost) / coach.habits.reduce((sum, h) => sum + h.cost, 0))

/** The habit that improved the most. */
export const improved = (coach: Coach): Habit | null =>
  coach.habits.filter((h) => (change(h) ?? 0) < 0).sort((a, b) => b.before! - b.cost - (a.before! - a.cost))[0] ?? null

const NUMBERS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve']

/** The week in one line, or nothing when no games were played. */
export function weekHeadline({ games, reviewed, accuracy, accuracyBefore }: Week): string | null {
  if (!games) return null
  const count = `${NUMBERS[games] ?? games} ${games === 1 ? 'game' : 'games'}`
  if (!reviewed) return `${count}, ${games === 1 ? 'not' : 'none'} reviewed yet`
  if (accuracy === null || accuracyBefore === null || reviewed < 3) return `${count} this week`
  const points = Math.round(accuracy - accuracyBefore)
  if (Math.abs(points) < 2) return `Holding steady at ${Math.round(accuracy)}% accuracy`
  return `Your accuracy is ${points > 0 ? 'up' : 'down'} ${Math.abs(points)} points`
}

export interface ClockFact { figure: string; text: string }

/** What the clock says, as far as there are enough moves to say it. */
export function clockFacts(c: ClockUse): ClockFact[] {
  if (c.games < 3 || c.mistakes < 5) return []
  const every = (moves: number, mistakes: number) => Math.max(1, Math.round(moves / mistakes))
  const facts: ClockFact[] = [{
    figure: `${c.rushed} of ${c.mistakes}`,
    text: 'mistakes were rushed: played in under a third of your usual time, with plenty left on the clock.',
  }]
  const rest = c.mistakes - c.lowMistakes
  if (c.lowMoves >= 10 && c.lowMistakes && rest) {
    const usual = every(c.moves - c.lowMoves, rest)
    const worse = c.lowMistakes / c.lowMoves > (1.3 * rest) / (c.moves - c.lowMoves)
    facts.push({ figure: `1 in ${every(c.lowMoves, c.lowMistakes)}`, text: `moves goes wrong when you are short of time${worse ? `. Otherwise it is 1 in ${usual}.` : ', no more than usual.'}` })
  }
  if (c.leftInLosses !== null) facts.push({ figure: `${Math.round(c.leftInLosses)}%`, text: 'of your time was still on the clock when you lost.' })
  return facts
}

/** A mistake from one of the player's games, before they look for something better. */
export function asTold(san: string, note: string): string {
  if (note.startsWith('Winning chances fall')) return `In your game you played ${san}. ${note.replace('Winning chances fall', 'Your winning chances fell')}`
  // "Allows Qh4" can go on with "which"; "After Qh4 the king…" cannot.
  if (/^[A-Z][a-z]+s\b/.test(note)) return `In your game you played ${san}, which ${note.charAt(0).toLowerCase()}${note.slice(1)}`
  return `In your game you played ${san}. ${note}`
}

/** Reasons that can be seen as soon as the first move of the line is made. The others show at its end. */
const AT_ONCE = new Set<About>(['hanging', 'fork', 'pin', 'skewer', 'discovery', 'trap', 'material', 'threat', 'mated'])

/** Which of a line's marked squares to show after `step` moves: those that still hold the piece in question. */
export function marked(fens: string[], step: number, marks: string[], about: About | null | undefined): string[] {
  if (step < 1) return []
  const on = (fen: string, square: string) => reconcile([], fen).find((p) => p.square === square)?.kind
  const seen = fens[about && AT_ONCE.has(about) ? 1 : fens.length - 1]!
  return marks.filter((square) => on(seen, square) && on(fens[step]!, square) === on(seen, square))
}

/** Seconds spent on a move, and those left before it. `clocks` holds the start position and then every move. */
export function timeSpent(clocks: (number | null)[], ply: number, control: string): { spent: number; left: number } | null {
  const limits = /^(\d+)(?:\+(\d+))?$/.exec(control)
  const now = clocks[ply]
  if (!limits || now == null) return null
  const left = ply <= 2 ? Number(limits[1]) : clocks[ply - 2]
  return left == null ? null : { spent: Math.max(0, left + Number(limits[2] ?? 0) - now), left }
}
