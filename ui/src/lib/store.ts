import { create } from 'zustand'
import { backend, message } from './backend'
import { readPgn } from './rules'
import { setVolume } from './sound'
import { endOf, header, newTree } from './tree'
import type { GameRow, GameTree, Review, Side } from './types'

export interface Settings {
  theme: 'system' | 'dark' | 'light'
  board: 'baize' | 'walnut' | 'slate' | 'rosewood' | 'contrast'
  pieces: 'staunton' | 'classic' | 'club' | 'rosewood'
  coordinates: boolean
  volume: number
  reviewNodes: number
  engineLines: number
  chesscom: string
  lichess: string
  rating: number
}

const DEFAULTS: Settings = {
  theme: 'system', board: 'baize', pieces: 'staunton', coordinates: true, volume: 0.7,
  reviewNodes: 700_000, engineLines: 3, chesscom: '', lichess: '', rating: 1200,
}

export type Screen = 'home' | 'play' | 'game' | 'library' | 'settings'

interface Store {
  settings: Settings
  screen: Screen
  notice: { text: string; bad: boolean } | null
  tree: GameTree
  at: number
  row: GameRow | null
  review: Review | null
  orientation: Side
  tab: 'review' | 'analysis'
  load: () => Promise<void>
  change: (part: Partial<Settings>) => void
  go: (screen: Screen) => void
  tell: (text: string, bad?: boolean) => void
  select: (at: number) => void
  setTree: (tree: GameTree, at: number) => void
  setReview: (review: Review | null) => void
  setTab: (tab: 'review' | 'analysis') => void
  flip: () => void
  openGame: (id: number) => Promise<void>
  openTree: (tree: GameTree, at?: number) => void
}

let noticeTimer: ReturnType<typeof setTimeout>

export const useStore = create<Store>((set, get) => ({
  settings: DEFAULTS,
  screen: 'home',
  notice: null,
  // Filled in by `load`, once the rules are ready.
  tree: { headers: [], chess960: false, nodes: [], result: '*', warnings: [] },
  at: 0,
  row: null,
  review: null,
  orientation: 'white',
  tab: 'analysis',

  load: async () => {
    const saved = await backend.setting('settings').catch(() => null)
    const settings = { ...DEFAULTS, ...(saved ? (JSON.parse(saved) as Partial<Settings>) : {}) }
    setVolume(settings.volume)
    set({ settings, tree: newTree() })
  },
  change: (part) => {
    const settings = { ...get().settings, ...part }
    if (part.volume !== undefined) setVolume(part.volume)
    set({ settings })
    backend.setSetting('settings', JSON.stringify(settings)).catch((e) => get().tell(message(e), true))
  },
  go: (screen) => set({ screen }),
  tell: (text, bad = false) => {
    clearTimeout(noticeTimer)
    set({ notice: { text, bad } })
    noticeTimer = setTimeout(() => set({ notice: null }), bad ? 7000 : 3500)
  },
  select: (at) => set({ at }),
  setTree: (tree, at) => set({ tree, at }),
  setReview: (review) => set({ review }),
  setTab: (tab) => set({ tab }),
  flip: () => set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' })),
  openGame: async (id) => {
    try {
      const [row, review] = await Promise.all([backend.game(id), backend.savedReview(id)])
      if (!row) throw new Error('That game is no longer in your library.')
      const tree = readPgn(row.game.pgn)[0][0]
      if (!tree) throw new Error('This game could not be read.')
      set({ row, review, tree, at: 0, orientation: row.userColor ?? 'white', tab: 'review', screen: 'game' })
    } catch (e) {
      get().tell(message(e), true)
    }
  },
  openTree: (tree, at) =>
    set({ tree, at: at ?? (header(tree, 'FEN') ? 0 : endOf(tree, 0)), row: null, review: null, orientation: 'white', tab: 'analysis', screen: 'game' }),
}))
