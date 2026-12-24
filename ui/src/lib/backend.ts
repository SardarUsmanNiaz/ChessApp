import { Channel, invoke } from '@tauri-apps/api/core'
import type { Filter, GameRow, ImportedGame, Limit, Review, Setup, Snapshot, Theory } from './types'

function listen<T>(handler?: (value: T) => void) {
  const channel = new Channel<T>()
  if (handler) channel.onmessage = handler
  return channel
}

export type Mind = { kind: 'human'; rating: number; temperature: number } | { kind: 'engine'; rating: number | null }

export const backend = {
  analyse: (setup: Setup, limit: Limit, multipv: number, onUpdate: (s: Snapshot) => void) =>
    invoke<Snapshot>('analyse', { setup, limit, multipv, updates: listen(onUpdate) }),
  stopAnalysis: () => invoke<void>('stop_analysis'),
  review: (setup: Setup, nodes: number, gameId: number | null, onProgress: (p: { done: number; total: number }) => void) =>
    invoke<Review>('review_game', { setup, nodes, gameId, progress: listen(onProgress) }),
  cancelReview: () => invoke<void>('cancel_review'),
  botMove: (setup: Setup, mind: Mind, opponent: number) => invoke<string>('bot_move', { setup, mind, opponent }),
  openings: (setup: Setup) => invoke<Theory>('openings_along', { setup }),
  games: (filter: Filter) => invoke<{ games: GameRow[]; total: number }>('list_games', { filter }),
  game: (id: number) => invoke<GameRow | null>('get_game', { id }),
  savedReview: (id: number) => invoke<Review | null>('get_review', { id }),
  deleteGame: (id: number) => invoke<void>('delete_game', { id }),
  saveGame: (game: ImportedGame, user: string | null) => invoke<number>('save_game', { game, user }),
  importPgn: (text: string, user: string | null) =>
    invoke<{ added: number; found: number; problems: string[] }>('import_pgn', { text, user }),
  readFile: (path: string) => invoke<string>('read_text_file', { path }),
  writeFile: (path: string, text: string) => invoke<void>('write_text_file', { path, text }),
  sync: (site: string, username: string, onProgress: (added: number) => void) =>
    invoke<number>('sync_games', { site, username, progress: listen(onProgress) }),
  setting: (key: string) => invoke<string | null>('get_setting', { key }),
  setSetting: (key: string, value: string) => invoke<void>('set_setting', { key, value }),
}

export const message = (error: unknown) => (error instanceof Error ? error.message : String(error))
