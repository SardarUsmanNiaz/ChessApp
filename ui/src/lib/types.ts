export type Score = { kind: 'cp' | 'mate' | 'won'; value: number }
export type Side = 'white' | 'black'

export interface MoveInfo {
  uci: string
  san: string
  from: string
  to: string
  promotion: string | null
  capture: boolean
  check: boolean
  castle: boolean
}

export type Outcome = 'whiteMates' | 'blackMates' | 'stalemate' | 'insufficientMaterial' | 'fiftyMoves' | 'repetition'

export interface PositionView {
  fen: string
  whiteToMove: boolean
  ply: number
  check: boolean
  moves: MoveInfo[]
  outcome: Outcome | null
}

export interface Shape { color: string; from: string; to: string | null }

export interface TreeNode {
  parent: number | null
  children: number[]
  ply: number
  uci: string
  san: string
  fen: string
  comment: string
  commentBefore: string
  nags: number[]
  shapes: Shape[]
  clock: number | null
  evalCp: number | null
  evalMate: number | null
}

export interface GameTree {
  headers: [string, string][]
  chess960: boolean
  nodes: TreeNode[]
  result: string
  warnings: string[]
}

export interface EngineLine { score: Score; pv: string[]; depth: number }
export interface Snapshot { depth: number; nodes: number; nps: number; lines: EngineLine[] }
export interface Setup { fen: string; moves: string[]; chess960: boolean }
export type Limit = { kind: 'nodes' | 'depth' | 'millis'; value: number } | { kind: 'infinite' }

export type MoveClass =
  | 'brilliant' | 'great' | 'best' | 'excellent' | 'good' | 'book' | 'forced'
  | 'inaccuracy' | 'miss' | 'mistake' | 'blunder'

export interface ReviewedMove {
  uci: string
  san: string
  class: MoveClass
  winBefore: number
  winAfter: number
  loss: number
  accuracy: number
  bestUci: string | null
  bestSan: string | null
  explanation: { text: string; bestText: string | null; motifs: { kind: string }[] }
}

export interface SideSummary {
  accuracy: number | null
  phases: [number | null, number | null, number | null]
  counts: [MoveClass, number][]
}

export interface Review {
  moves: ReviewedMove[]
  scores: Score[]
  white: SideSummary
  black: SideSummary
  division: { middle: number | null; end: number | null }
  keyMoments: number[]
  turningPoint: number | null
  summary: string
}

export type Source = 'chesscom' | 'lichess' | 'pgn' | 'bot'

export interface ImportedGame {
  source: Source
  externalId: string
  url: string | null
  pgn: string
  white: string
  black: string
  whiteRating: number | null
  blackRating: number | null
  result: string
  ending: string
  speed: string
  timeControl: string
  rated: boolean
  playedAt: number
}

export interface GameRow {
  id: number
  game: ImportedGame
  userColor: Side | null
  eco: string | null
  opening: string | null
  plies: number
  accuracy: [number | null, number | null] | null
}

export interface Filter {
  text?: string
  source?: string | null
  speed?: string | null
  outcome?: string | null
  reviewed?: boolean | null
  limit: number
  offset: number
}

export interface Theory { names: ({ eco: string; name: string } | null)[]; bookPlies: number }
