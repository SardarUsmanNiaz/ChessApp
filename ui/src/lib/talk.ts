// When a bot speaks. It only notices what has already happened on the board, for everyone to see.
// What it thinks of the position stays with it, so talk can never give a move away.
import { placement } from '../board/pieces'
import type { Record as Score } from './climb'
import { viewOf } from './rules'
import { pathTo } from './tree'
import type { GameTree, Side } from './types'
import { VOICES, type Kind } from './voices'

export { KINDS, VOICES, type Kind } from './voices'

export interface Moment { kind: Kind; piece?: string; opening?: string }
export type Mood = 'calm' | 'thinking' | 'pleased' | 'worried' | 'startled'

const NAMES: { [kind: string]: string } = { N: 'knight', B: 'bishop', R: 'rook', Q: 'queen' }
const WORTH: { [kind: string]: number } = { P: 1, N: 3, B: 3, R: 5, Q: 9, K: 0 }
/** The bots play an endgame from this many pieces on, pawns and kings aside. See `Style::temperature`. */
const ENDGAME_PIECES = 6

const men = (fen: string) => [...placement(fen).values()]
const count = (fen: string, test: (kind: string) => boolean) => men(fen).filter((m) => test(m[1]!)).length

/** How much more a side has on the board, counted in pawns. */
export const leadOf = (fen: string, side: Side) =>
  men(fen).reduce((sum, m) => sum + (m[0] === side[0] ? 1 : -1) * WORTH[m[1]!]!, 0)

/** What there is to say about the move that led to `id`, as the bot playing `bot` sees it. */
export function momentOf(tree: GameTree, id: number, bot: Side): Moment | null {
  const path = pathTo(tree, id).map((i) => tree.nodes[i]!)
  const now = path.at(-1)!
  const before = path.at(-2)
  if (!before) return null
  const view = viewOf(now.fen, tree.chess960)
  if (view.outcome) return null
  const own = (before.fen.split(' ')[1] === 'w' ? 'white' : 'black') === bot
  const mover: Side = own ? bot : bot === 'white' ? 'black' : 'white'
  if (now.uci.length === 5) return { kind: own ? 'promoted' : 'theirQueen' }

  const square = now.uci.slice(2, 4)
  const taken = placement(before.fen).get(square)
  const settled = !view.moves.some((m) => m.capture && m.to === square)
  // A piece is won only if the count is better than before this exchange began.
  const gain = Math.min(...[-3, -5].flatMap((back) => path.at(back) ?? []).map((n) => leadOf(now.fen, mover) - leadOf(n.fen, mover)))
  if (taken && taken[0] !== mover[0] && NAMES[taken[1]!] && settled && gain >= 2) return { kind: own ? 'took' : 'lost', piece: NAMES[taken[1]!] }

  const passed = (test: (fen: string) => boolean) => taken && settled && test(now.fen) && path.slice(-5, -1).some((n) => !test(n.fen))
  if (passed((fen) => !count(fen, (k) => k === 'Q'))) return { kind: 'queensOff' }
  if (passed((fen) => count(fen, (k) => k !== 'P' && k !== 'K') <= ENDGAME_PIECES)) return { kind: 'endgame' }
  if (view.check) return { kind: own ? 'check' : 'inCheck' }
  // Both sides gave up a piece on this square, and nobody can go on.
  const earlier = path.at(-3)
  const given = earlier && before.uci.slice(2, 4) === square && placement(earlier.fen).get(square)
  if (settled && taken && NAMES[taken[1]!] && given && NAMES[given[1]!]) return { kind: 'traded' }
  if (viewOf(before.fen, tree.chess960).moves.find((m) => m.uci === now.uci)?.castle) return { kind: own ? 'castled' : 'theirCastle' }
  return null
}

/** What was said in this game, so that nothing is said twice. */
export interface Chat { lines: string[]; kinds: Kind[]; at: number }
export const fresh = (): Chat => ({ lines: [], kinds: [], at: -99 })

const ONCE = new Set<Kind>(['opening', 'queensOff', 'endgame', 'castled', 'theirCastle', 'waiting'])
/** Things worth a word only when it has been quiet for a while. */
const SMALL = new Set<Kind>(['check', 'inCheck', 'castled', 'theirCastle', 'traded'])
const QUIET_PLIES = 6

/** What a bot says about a moment, or null when it would rather be quiet. */
export function speak(bot: string, moment: Moment, ply: number, chat: Chat, pick = Math.random(), willing = Math.random() < 0.7): string | null {
  const { kind } = moment
  if (ONCE.has(kind) && chat.kinds.includes(kind)) return null
  if (SMALL.has(kind) && (!willing || ply - chat.at < QUIET_PLIES)) return null
  const lines = (VOICES[bot]?.[kind] ?? []).map((line) => line.replace('{piece}', moment.piece ?? '').replace('{opening}', moment.opening ?? ''))
  const unsaid = lines.filter((line) => !chat.lines.includes(line))
  return unsaid[Math.floor(pick * unsaid.length)] ?? null
}

export const greeting = ({ wins, draws, losses }: Score): Kind =>
  !wins && !draws && !losses ? 'hello' : wins > losses ? 'behind' : wins < losses ? 'ahead' : 'level'

const FACES: Partial<Record<Kind, Mood>> = {
  took: 'pleased', promoted: 'pleased', won: 'pleased', hello: 'pleased', castled: 'pleased', check: 'pleased',
  lost: 'startled', inCheck: 'startled', theirQueen: 'startled', beaten: 'calm', draw: 'calm',
}

/**
 * The face that goes with the moment, or else with how many pieces the bot is ahead or behind.
 * `previous` is what happened a move ago, for things that take longer to get over.
 */
export function moodOf(moment: Moment | null, lead: number, thinking: boolean, previous?: Kind): Mood {
  const face = moment && FACES[moment.kind]
  if (face) return face
  if (thinking) return 'thinking'
  if (previous === 'lost') return 'worried'
  return lead >= 3 ? 'pleased' : lead <= -3 ? 'worried' : 'calm'
}

/** "Italian Game: Two Knights Defense" is simply the Italian Game in conversation. */
export const openingTitle = (name: string) => name.split(/[:,]/)[0]!.trim()
