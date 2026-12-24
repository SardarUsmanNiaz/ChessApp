// Several games or positions can be open at once, each on its own board.
import { START_FEN } from './rules'
import { header, mainline, newTree } from './tree'
import type { GameRow, GameTree, Review, Side } from './types'

export type Tab = 'review' | 'analysis' | 'openings'

export interface OpenBoard {
  id: number
  tree: GameTree
  at: number
  /** The library game it came from, if any. */
  row: GameRow | null
  review: Review | null
  orientation: Side
  tab: Tab
}

export const blankBoard = (id: number): OpenBoard => ({ id, tree: newTree(), at: 0, row: null, review: null, orientation: 'white', tab: 'analysis' })

export const isBlank = ({ tree, row }: Pick<OpenBoard, 'tree' | 'row'>) => !row && tree.nodes.length <= 1 && (tree.nodes[0]?.fen ?? START_FEN) === START_FEN && !tree.chess960

/** Whether a review is about the moves on this board. Moves added after the end of the game do not matter. */
export function fits(review: Review, tree: GameTree): boolean {
  const line = mainline(tree)
  return review.moves.every((m, i) => tree.nodes[line[i + 1] ?? -1]?.uci === m.uci)
}

export function titleOf(board: Pick<OpenBoard, 'tree' | 'row'>): string {
  const { tree } = board
  const player = (key: string) => {
    const name = header(tree, key)?.split(',')[0]!.trim()
    return name && !name.startsWith('?') ? name : null
  }
  const [white, black] = [player('White'), player('Black')]
  if (white || black) return `${white ?? 'White'} – ${black ?? 'Black'}`
  if (isBlank(board)) return 'Empty board'
  if (tree.nodes[0]!.fen !== START_FEN) return tree.chess960 ? 'Chess960' : 'Position'
  return mainline(tree).slice(1, 4).map((id) => tree.nodes[id]!).map((n) => (n.ply % 2 ? `${(n.ply + 1) / 2}. ${n.san}` : n.san)).join(' ')
}

/** Reviews of library games are stored with the game, so only others are written down here. */
export function packBoards(boards: OpenBoard[], board: number): string {
  return JSON.stringify({ boards: boards.map((b) => (b.row ? { ...b, review: null } : b)), board })
}

export function unpackBoards(text: string): { boards: OpenBoard[]; board: number } | null {
  try {
    const saved = JSON.parse(text) as { boards: OpenBoard[]; board: number }
    const sound = saved.boards.length > 0 && saved.boards.every((b) => b.tree.nodes[b.at]) && saved.boards.some((b) => b.id === saved.board)
    return sound ? saved : null
  } catch {
    return null
  }
}
