import { Channel, invoke } from '@tauri-apps/api/core'
import type {
  Best, Card, CardCounts, CardKind, Coach, Dossier, Endgame, Explored, Filter, Gap, GameRow, ImportedGame, Insights, Limit, Masters, Met, Practice, Puzzle, Review, Rival, Setup, Side, Site, Snapshot, Theory,
} from './types'
import type { BotGame } from './climb'
import type { Offer, Updated } from './update'

function listen<T>(handler?: (value: T) => void) {
  const channel = new Channel<T>()
  if (handler) channel.onmessage = handler
  return channel
}

/** Seconds on the player's own clock, so that days of practice turn over at their midnight. */
const now = () => Math.floor(Date.now() / 1000) - new Date().getTimezoneOffset() * 60

export interface Style { checks?: number; captures?: number; opening?: number; endgame?: number }
export type Mind = { kind: 'human'; rating: number; temperature: number; care?: number; style?: Style } | { kind: 'engine'; rating: number | null }

export const backend = {
  analyse: (setup: Setup, limit: Limit, multipv: number, onUpdate: (s: Snapshot) => void) =>
    invoke<Snapshot>('analyse', { setup, limit, multipv, updates: listen(onUpdate) }),
  stopAnalysis: () => invoke<void>('stop_analysis'),
  review: (setup: Setup, nodes: number, gameId: number | null, onProgress: (p: { done: number; total: number }) => void) =>
    invoke<Review>('review_game', { setup, nodes, gameId, now: now(), progress: listen(onProgress) }),
  cancelReview: () => invoke<void>('cancel_review'),
  botMove: (setup: Setup, mind: Mind, opponent: number) => invoke<string>('bot_move', { setup, mind, opponent }),
  /** Every finished game against a bot, oldest first. */
  botGames: () => invoke<BotGame[]>('bot_games'),
  openings: (setup: Setup) => invoke<Theory>('openings_along', { setup }),
  games: (filter: Filter) => invoke<{ games: GameRow[]; total: number }>('list_games', { filter }),
  game: (id: number) => invoke<GameRow | null>('get_game', { id }),
  saveStudy: (id: number, pgn: string) => invoke<void>('save_study', { id, pgn }),
  study: (id: number) => invoke<string | null>('get_study', { id }),
  savedReview: (id: number) => invoke<Review | null>('get_review', { id }),
  deleteGame: (id: number) => invoke<void>('delete_game', { id }),
  saveGame: (game: ImportedGame, user: string | null) => invoke<number>('save_game', { game, user }),
  importPgn: (text: string, user: string | null) =>
    invoke<{ added: number; found: number; problems: string[] }>('import_pgn', { text, user }),
  readFile: (path: string) => invoke<string>('read_text_file', { path }),
  /** Saves a finished picture, as PNG. */
  savePicture: async (path: string, picture: Blob) => invoke<void>('save_picture', { path, data: [...new Uint8Array(await picture.arrayBuffer())] }),
  writeFile: (path: string, text: string) => invoke<void>('write_text_file', { path, text }),
  sync: (site: string, username: string, onProgress: (added: number) => void) =>
    invoke<number>('sync_games', { site, username, progress: listen(onProgress) }),
  /** Fetches someone's latest public games. Resolves to false when it was cancelled. */
  lookUp: (site: Site, name: string, onProgress: (found: number) => void) => invoke<boolean>('look_up', { site, name, now: Math.floor(Date.now() / 1000), progress: listen(onProgress) }),
  cancelLookUp: () => invoke<void>('cancel_look_up'),
  rivals: () => invoke<Rival[]>('rivals'),
  forgetRival: (site: Site, name: string) => invoke<void>('forget_rival', { site, name }),
  peopleMet: (count: number) => invoke<Met[]>('people_met', { count }),
  dossier: (site: Site, name: string, speed: string | null) => invoke<Dossier | null>('dossier', { site, name, speed }),
  rivalMoves: (site: Site, name: string, fen: string, side: Side, speed: string | null) => invoke<Explored[]>('rival_moves', { site, name, fen, side, speed }),
  studyRival: (site: Site, name: string, speed: string | null, count: number, onProgress: (p: { done: number; total: number }) => void) =>
    invoke<number>('study_rival', { site, name, speed, count, progress: listen(onProgress) }),
  nextPuzzle: (theme: string | null) => invoke<Puzzle | null>('next_puzzle', { theme }),
  answerPuzzle: (puzzle: Puzzle, solved: boolean) => invoke<Practice['rating']>('answer_puzzle', { puzzle, solved, now: now() }),
  logPuzzle: (puzzle: Puzzle, solved: boolean, mode: string) => invoke<void>('log_puzzle', { puzzle, solved, mode, now: now() }),
  puzzleRun: (count: number) => invoke<Puzzle[]>('puzzle_run', { count }),
  missedPuzzles: (count: number) => invoke<Puzzle[]>('missed_puzzles', { count }),
  lessonPuzzles: (theme: string, from: number, count: number) => invoke<Puzzle[]>('lesson_puzzles', { theme, from, count }),
  /** Remembers a finished exercise; the best score of each mode is kept. */
  recordRun: (mode: string, score: number) => invoke<void>('record_run', { mode, score, now: now() }),
  bests: () => invoke<Best[]>('bests', { now: now() }),
  gaps: (side: Side) => invoke<Gap[]>('gaps', { side }),
  saveReview: (id: number, review: Review) => invoke<void>('save_review', { id, review, now: now() }),
  openLink: (link: string) => invoke<{ kind: 'saved'; value: number } | { kind: 'pgn'; value: string } | null>('open_link', { link }),
  copiedText: () => invoke<string>('copied_text'),
  colourFrame: (frame: number, ink: number) => invoke<void>('colour_frame', { frame, ink }),
  /** Today, counted in days, as the library counts them. */
  today: () => Math.floor(now() / 86_400),
  playerRating: () => invoke<number | null>('player_rating'),
  practice: () => invoke<Practice>('progress', { now: now() }),
  cards: (kind: CardKind, dueOnly: boolean) => invoke<Card[]>('cards', { kind, dueOnly, now: now() }),
  cardCounts: (kind: CardKind) => invoke<CardCounts>('card_counts', { kind, now: now() }),
  answerCard: (id: number, correct: boolean) => invoke<void>('answer_card', { id, correct, now: now() }),
  deleteCard: (id: number) => invoke<void>('delete_card', { id }),
  addLine: (side: Side, moves: string[], name: string) => invoke<number>('add_line', { side, moves, name, now: now() }),
  explore: (fen: string, side: Side | null) => invoke<Explored[]>('explore', { fen, side }),
  masters: (fen: string) => invoke<Masters>('masters', { fen }),
  masterGame: (id: string) => invoke<string>('master_game', { id }),
  endgame: (fen: string) => invoke<Endgame | null>('endgame', { fen }),
  insights: () => invoke<Insights>('insights'),
  coach: () => invoke<Coach>('coach', { now: now() }),
  backUp: (path: string) => invoke<void>('back_up', { path }),
  restore: (path: string) => invoke<void>('restore', { path }),
  displayFailed: () => invoke<boolean>('display_failed'),
  openedFile: () => invoke<string | null>('opened_file'),
  checkUpdate: () => invoke<Offer | null>('check_update'),
  /** Resolves to false when it was cancelled. */
  downloadUpdate: (onProgress: (p: { got: number; total: number | null }) => void) => invoke<boolean>('download_update', { progress: listen(onProgress) }),
  cancelUpdate: () => invoke<void>('cancel_update'),
  /** Closes the app. Comes back only if that did not work. */
  installUpdate: () => invoke<void>('install_update'),
  updated: () => invoke<Updated | null>('updated'),
  showNotices: () => invoke<void>('show_notices'),
  setting: (key: string) => invoke<string | null>('get_setting', { key }),
  setSetting: (key: string, value: string) => invoke<void>('set_setting', { key, value }),
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
