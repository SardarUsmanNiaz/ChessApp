// Editing a game tree. Every function returns a new tree and leaves the old one alone.
import { playMove, START_FEN, viewOf } from './rules'
import type { GameTree, Outcome, TreeNode } from './types'

const blank = (): TreeNode => ({
  parent: null, children: [], ply: 0, uci: '', san: '', fen: START_FEN, comment: '', commentBefore: '',
  nags: [], shapes: [], clock: null, evalCp: null, evalMate: null,
})

export function newTree(fen = START_FEN, chess960 = false): GameTree {
  const view = viewOf(fen, chess960)
  const headers: [string, string][] = chess960 ? [['Variant', 'Chess960']] : []
  if (view.fen !== START_FEN) headers.push(['SetUp', '1'], ['FEN', view.fen])
  return { headers, chess960, nodes: [{ ...blank(), fen: view.fen, ply: view.ply }], result: '*', warnings: [] }
}

const node = (tree: GameTree, id: number) => tree.nodes[id]!

function edit(tree: GameTree, id: number, change: Partial<TreeNode>): GameTree {
  const nodes = tree.nodes.slice()
  nodes[id] = { ...node(tree, id), ...change }
  return { ...tree, nodes }
}

/** The nodes from the start to `id`, inclusive. */
export function pathTo(tree: GameTree, id: number): number[] {
  const path: number[] = []
  for (let at: number | null = id; at !== null; at = node(tree, at).parent) path.unshift(at)
  return path
}

export function mainline(tree: GameTree): number[] {
  const line = [0]
  for (let next = node(tree, 0).children[0]; next !== undefined; next = node(tree, next).children[0]) line.push(next)
  return line
}

/** The last move of the line that continues from `id`. */
export function endOf(tree: GameTree, id: number): number {
  const next = node(tree, id).children[0]
  return next === undefined ? id : endOf(tree, next)
}

export const isMainline = (tree: GameTree, id: number) =>
  pathTo(tree, id).every((at, i, path) => i === 0 || node(tree, path[i - 1]!).children[0] === at)

/** Plays a move from a node, following an existing branch if that move is already there. */
export function addMove(tree: GameTree, at: number, move: string): { tree: GameTree; id: number } | null {
  const history = pathTo(tree, at).slice(0, -1).map((i) => node(tree, i).fen)
  const from = node(tree, at)
  const result = playMove(from.fen, move, tree.chess960, history)
  if (!result) return null
  const existing = from.children.find((c) => node(tree, c).uci === result.played.uci)
  if (existing !== undefined) return { tree, id: existing }
  const id = tree.nodes.length
  const added = { ...blank(), parent: at, ply: from.ply + 1, uci: result.played.uci, san: result.played.san, fen: result.view.fen }
  const next = edit(tree, at, { children: [...from.children, id] })
  return { tree: { ...next, nodes: [...next.nodes, added] }, id }
}

export function addLine(tree: GameTree, at: number, moves: string[]) {
  let current = { tree, id: at }
  for (const move of moves) {
    const next = addMove(current.tree, current.id, move)
    if (!next) break
    current = next
  }
  return current
}

/** Removes a move and everything after it. Returns the node to show next. */
export function removeFrom(tree: GameTree, id: number): { tree: GameTree; id: number } {
  const parent = node(tree, id).parent
  if (parent === null) return { tree, id }
  return { tree: edit(tree, parent, { children: node(tree, parent).children.filter((c) => c !== id) }), id: parent }
}

/** Makes the whole line that contains `id` the main line. */
export function promote(tree: GameTree, id: number): GameTree {
  const path = pathTo(tree, id)
  return path.slice(1).reduce((t, at, i) => {
    const parent = path[i]!
    return edit(t, parent, { children: [at, ...node(t, parent).children.filter((c) => c !== at)] })
  }, tree)
}

/** How the game has ended at a node, if it has. Repetition needs the whole path. */
export function outcomeOf(tree: GameTree, id: number): Outcome | null {
  const { parent, uci } = node(tree, id)
  if (parent === null) return viewOf(node(tree, id).fen, tree.chess960).outcome
  const history = pathTo(tree, parent).slice(0, -1).map((i) => node(tree, i).fen)
  return playMove(node(tree, parent).fen, uci, tree.chess960, history)?.view.outcome ?? null
}

export const setComment = (tree: GameTree, id: number, comment: string) => edit(tree, id, { comment })

export function setGlyph(tree: GameTree, id: number, glyph: number): GameTree {
  const { nags } = node(tree, id)
  const others = nags.filter((n) => n > 6)
  return edit(tree, id, { nags: nags.includes(glyph) ? others : [glyph, ...others] })
}

export const header = (tree: GameTree, name: string) => tree.headers.find(([key]) => key === name)?.[1]

export const movesTo = (tree: GameTree, id: number) => pathTo(tree, id).slice(1).map((i) => node(tree, i).uci)
