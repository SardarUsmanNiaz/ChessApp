// What a picture of a game says: composed from the game and its review, never made up.
import { verdictOf, winChance } from './classes'
import type { Picture } from './picture'
import { viewOf } from './rules'
import { header, mainline } from './tree'
import type { GameTree, Review, Side } from './types'

interface Shared {
  tree: GameTree; review: Review | null; at: number; side: Side; opening?: string | null
  /** Whether to show who played. */
  names: boolean
}
export type Pictures = { [K in Picture['kind']]?: Extract<Picture, { kind: K }> }

const COLOUR = { white: 'White', black: 'Black' } as const

/** Every picture that can be made of the game as it stands on the board. */
export function picturesOf({ tree, review, at, side, opening, names }: Shared): Pictures {
  const main = mainline(tree)
  const known = (key: string) => { const v = header(tree, key); return names && v && !v.startsWith('?') ? v : null }
  const name = (s: Side) => known(COLOUR[s])
  const both = name('white') && name('black') ? `${name('white')} against ${name('black')}` : null
  const node = tree.nodes[at]!
  const move = Math.ceil(node.ply / 2)
  const small = opening?.replaceAll("'", '’') ?? ''
  const view = viewOf(node.fen, tree.chess960)
  const pictures: Pictures = {
    position: {
      kind: 'position', fen: node.fen, side, last: node.uci || null,
      small: both ? (node.ply ? `${both}, after move ${move}` : both) : small,
      title: view.moves.length ? `${view.whiteToMove ? 'White' : 'Black'} to move` : view.check ? 'Checkmate' : 'Stalemate',
    },
  }
  if (!review || main.length < 2) return pictures

  const end = tree.nodes[main.at(-1)!]!
  const moves = `${Math.ceil((main.length - 1) / 2)} ${main.length > 3 ? 'moves' : 'move'}`
  const winner = { '1-0': 'white', '0-1': 'black' }[tree.result] as Side | undefined
  const sides: Side[] = side === 'white' ? ['black', 'white'] : ['white', 'black']
  pictures.game = {
    kind: 'game', fen: end.fen, side, last: end.uci, small, text: review.summary,
    title: winner ? `${name(winner) ?? COLOUR[winner]} won in ${moves}` : tree.result === '1/2-1/2' ? `A draw after ${moves}` : moves,
    players: sides.map((s) => ({ side: s, name: name(s) ?? COLOUR[s], rating: known(`${COLOUR[s]}Elo`), accuracy: review[s].accuracy })),
    chances: review.scores.map(winChance), pins: review.keyMoments.map((m) => ({ at: m + 1, kind: review.moves[m]!.class })),
  }
  const index = main.indexOf(at)
  const played = index > 0 ? review.moves[index - 1] : undefined
  if (played) {
    const { text, bestText } = played.explanation
    const said = bestText && !(played.bestSan && text.includes(played.bestSan))
    pictures.move = {
      kind: 'move', fen: node.fen, side, last: node.uci, badge: played.class, title: verdictOf(played.san, played.class),
      small: both ? `${both}, move ${move}` : `Move ${move}, ${node.ply % 2 ? 'White' : 'Black'}`, text: said ? `${text} ${bestText}` : text,
    }
  }
  return pictures
}
