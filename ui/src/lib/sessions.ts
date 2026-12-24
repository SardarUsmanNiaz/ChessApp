// What a practice screen is busy with. Kept in the store, so that leaving the screen loses nothing.
import type { MatchSetup } from './match'
import type { Puzzle, Side } from './types'
import type { VisionMode } from './vision'

export type RushMode = 'rush3' | 'rush5' | 'survival'

export interface Sessions {
  puzzles: { kind: 'puzzles'; theme: string | null; first?: Puzzle | null } | { kind: 'mistakes' } | { kind: 'missed' } | { kind: 'rush'; mode: RushMode; started: number }
  learn: { kind: 'lesson'; id: string } | { kind: 'vision'; mode: VisionMode } | { kind: 'drill'; match: MatchSetup }
  openings: { kind: 'due' } | { kind: 'line'; side: Side; moves: string[]; name: string }
}
export type Place = keyof Sessions
