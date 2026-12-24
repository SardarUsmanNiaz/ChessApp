// The chess rules, from the same Rust core the app uses natively, compiled to WebAssembly.
import init, { chess960_start, initSync, line, look, play, read_pgn, write_pgn } from '../wasm/chess_wasm.js'
import type { GameTree, MoveInfo, PositionView } from './types'

export const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'

export const loadRules = () => init()
export const loadRulesFromBytes = (bytes: BufferSource) => initSync({ module: bytes })

const views = new Map<string, PositionView>()

/** Everything about a position. Cached, because the board asks for the same one often. */
export function viewOf(fen: string, chess960 = false): PositionView {
  const key = chess960 + fen
  let view = views.get(key)
  if (!view) {
    view = look(fen, chess960) as PositionView
    if (views.size > 600) views.clear()
    views.set(key, view)
  }
  return view
}

/** Plays UCI or SAN. Returns null when the move is not legal. */
export function playMove(fen: string, move: string, chess960 = false, history: string[] = []) {
  try {
    return play(fen, move, chess960, history) as { played: MoveInfo; view: PositionView }
  } catch {
    return null
  }
}

/** Turns engine moves into named moves, each with the position it leads to. */
export const nameLine = (fen: string, moves: string[], chess960 = false) =>
  line(fen, moves, chess960) as [MoveInfo, string][]

export const chess960Start = (number: number) => chess960_start(number)
export const readPgn = (text: string) => read_pgn(text) as [GameTree[], string[]]
export const writePgn = (tree: GameTree) => write_pgn(tree)
