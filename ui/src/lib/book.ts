// What a bot plays from memory before it has to think for itself: someone's own openings, or the player's repertoire.
import { place } from './repertoire'
import { addLine, mainline, newTree, pathTo } from './tree'
import type { Explored, GameTree, Side, Site } from './types'

export type Book =
  /** The games of a real opponent, at one speed or at all. */
  | { kind: 'rival'; site: Site; name: string; speed: string | null }
  /** Lines the player has prepared and wants to try out. */
  | { kind: 'lines'; title: string; lines: string[][] }

export interface Reply { uci: string; weight: number }

const known = new WeakMap<string[][], Map<string, Map<string, number>>>()

/** Every position of the lines, with how many of them go on with which move. */
function positionsOf(lines: string[][]) {
  let all = known.get(lines)
  if (!all) {
    all = new Map()
    for (const line of lines) {
      const { tree, id } = addLine(newTree(), 0, line)
      for (const i of pathTo(tree, id).slice(1)) {
        const { parent, uci } = tree.nodes[i]!
        const at = place(tree.nodes[parent!]!.fen)
        const moves = all.get(at) ?? new Map<string, number>()
        all.set(at, moves.set(uci, (moves.get(uci) ?? 0) + 1))
      }
    }
    known.set(lines, all)
  }
  return all
}

/** How the lines go on from a position, however it was reached. */
export const repliesIn = (lines: string[][], fen: string): Reply[] =>
  [...(positionsOf(lines).get(place(fen)) ?? [])].map(([uci, weight]) => ({ uci, weight })).sort((a, b) => b.weight - a.weight)

/** Chooses a move, the common ones more often. `roll` is a random number from 0 to 1. */
export function pick(moves: Reply[], roll = Math.random()): string | null {
  let left = roll * moves.reduce((sum, m) => sum + m.weight, 0)
  for (const { uci, weight } of moves) if ((left -= weight) < 0) return uci
  return moves.at(-1)?.uci ?? null
}

export interface Slip { move: number; played: string; prepared: string }
export interface Recall { known: number; of: number; slip: Slip | null }

/** How many of the prepared moves the player found, and where they first played something else. `slips` are all of those, also the corrected ones. */
export function remembered(tree: GameTree, lines: string[][], side: Side, slips: Slip[] = []): Recall {
  const found = faced(tree, lines, side)
  const corrected = slips.filter((s) => s.move !== found.slip?.move)
  const first = [...slips, ...(found.slip ? [found.slip] : [])].sort((a, b) => a.move - b.move)[0]
  return { known: Math.max(0, found.known - new Set(corrected.map((s) => s.move)).size), of: found.of, slip: first ?? null }
}

export function recallText({ known, of, slip }: Recall): string {
  if (!of) return 'The game left your lines before your first move.'
  if (!slip) return of === 1 ? 'You remembered your move.' : `You remembered all ${of} of your moves.`
  return `You remembered ${known} of ${of} ${of === 1 ? 'move' : 'moves'}. On move ${slip.move} you had prepared ${slip.prepared}, not ${slip.played}.`
}

function faced(tree: GameTree, lines: string[][], side: Side): Recall {
  const found: Recall = { known: 0, of: 0, slip: null }
  for (const id of mainline(tree).slice(1)) {
    const node = tree.nodes[id]!
    const before = tree.nodes[node.parent!]!.fen
    if ((before.split(' ')[1] === 'w' ? 'white' : 'black') !== side) continue
    const prepared = repliesIn(lines, before)[0]
    if (!prepared) break
    found.of++
    if (prepared.uci !== node.uci) {
      const { tree: other, id: there } = addLine(newTree(before), 0, [prepared.uci])
      return { ...found, slip: { move: Math.ceil(node.ply / 2), played: node.san, prepared: other.nodes[there]!.san } }
    }
    found.known++
  }
  return found
}

/** How usual a move is for a rival, from what they have played in the same position. */
export function remark(moves: Explored[], uci: string): string {
  const games = (m?: Explored) => (m ? m.white + m.draws + m.black : 0)
  const [here, all] = [games(moves.find((m) => m.uci === uci)), moves.reduce((sum, m) => sum + games(m), 0)]
  if (all === 1) return 'They were here once, and played this.'
  if (all === 2 && here === 2) return 'They were here twice, and played this both times.'
  return here === all ? `They always play this here. ${here} games out of ${all}.` : `Played in ${here} of their ${all} games here.`
}
