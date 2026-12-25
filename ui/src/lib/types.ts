export type Score = { kind: 'cp' | 'mate' | 'won'; value: number }
export type Side = 'white' | 'black'
export type Site = 'chesscom' | 'lichess'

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

/** What a mistake is about. */
export type About =
  | 'mated' | 'missedMate' | 'hanging' | 'fork' | 'pin' | 'skewer' | 'discovery' | 'trap' | 'material' | 'missedCapture' | 'missedWin'
  | 'kingSafety' | 'chased' | 'threat' | 'passedPawn' | 'pawns' | 'trade' | 'development'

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
  bestLine: string[]
  /** Reviews from before there were reasons have only the texts. */
  explanation: { text: string; bestText: string | null; motifs: { kind: string }[]; about?: About | null; line?: string[]; marks?: string[] }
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

export interface Puzzle { code: string; fen: string; moves: string[]; rating: number; themes: string[] }
export interface Schedule { level: number; lapses: number; dueDay: number }
export type CardKind = 'mistake' | 'opening'
export interface Card {
  id: number; side: Side; fen: string; chess960: boolean; line: string[]
  answerUci: string; answerSan: string; playedSan: string | null; winBefore: number | null
  note: string; idea: string; gameId: number | null; schedule: Schedule; learned: boolean
}
export interface CardCounts { due: number; total: number; learned: number }
export interface Practice {
  rating: { rating: number; deviation: number }
  solved: number; attempted: number; streak: number; today: number
  themes: [string, number, number][]
  themesToday: [string, number][]
  history: [number, number][]
  /** How much was practised, by day. */
  activity: [number, number][]
  /** Puzzles missed and not solved since. */
  waiting: number
}
export interface Best { mode: string; best: number; times: number; today: number }
export interface Gap { line: string[]; san: string; games: number; name: string }
export interface Explored { uci: string; san: string; white: number; draws: number; black: number }
export interface MasterGame {
  id: string; winner: string | null; year: number | null
  white: { name: string; rating: number | null }; black: { name: string; rating: number | null }
}
export interface Masters { moves: Explored[]; topGames: MasterGame[] }
export interface Endgame {
  category: string; dtm: number | null; dtz: number | null
  moves: { uci: string; san: string; category: string; dtm: number | null; dtz: number | null }[]
}
export interface Tally { wins: number; draws: number; losses: number }
export interface Insights {
  games: number; reviewed: number; white: Tally; black: Tally
  classes: [MoveClass, number][]
  phases: [number | null, number | null, number | null]
  accuracy: { gameId: number; playedAt: number; accuracy: number }[]
  openings: { name: string; side: Side; games: number; record: Tally; accuracy: number | null }[]
}

/** What a kind of mistake costs in an average game, in winning chances; `before` is the same for earlier games. */
export interface Habit { about: About; count: number; countBefore: number; cost: number; before: number | null }
export interface ClockUse { games: number; moves: number; mistakes: number; lowMoves: number; lowMistakes: number; rushed: number; leftInLosses: number | null }
export interface Week { games: number; reviewed: number; record: Tally; accuracy: number | null; accuracyBefore: number | null; practised: number }
export interface Coach { games: number; habits: Habit[]; clock: ClockUse; week: Week }

/** Someone who was looked up, and someone the player has met online. */
export interface Rival { site: Site; name: string; games: number; rating: number | null; seen: number }
export interface Met { site: Site; name: string; games: number; points: number; rating: number | null }
/** A line in which a rival does worse or better than the ratings promise. `side` is theirs. */
export interface Spot { side: Side; line: string[]; name: string | null; games: number; points: number; expected: number }
/** What the engine found in a rival's games. */
export interface Studied { games: number; accuracy: number | null; phases: [number | null, number | null, number | null]; habits: Habit[] }
export interface Dossier {
  name: string; games: number; since: number; until: number
  speeds: { speed: string; games: number; rating: number | null }[]
  white: Tally; black: Tally; weak: Spot[]; strong: Spot[]
  losses: { games: number; onTime: number; resigned: number; mated: number; short: number }
  studied: Studied
}

export interface Theory { names: ({ eco: string; name: string } | null)[]; bookPlies: number }
