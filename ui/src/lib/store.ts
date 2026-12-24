import { create } from 'zustand'
import { backend, message } from './backend'
import { readPgn } from './rules'
import { setVolume } from './sound'
import { endOf, header, mainline, newTree } from './tree'
import type { Session } from '../screens/Train'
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

export type Screen = 'home' | 'play' | 'game' | 'train' | 'library' | 'insights' | 'settings'

export type Site = 'chesscom' | 'lichess'
export const SITES: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' }

interface Store {
  settings: Settings
  screen: Screen
  notice: { text: string; bad: boolean; undo?: () => void } | null
  /** Things on their way out, hidden from lists while they can still be brought back. */
  leaving: string[]
  tree: GameTree
  at: number
  row: GameRow | null
  review: Review | null
  orientation: Side
  tab: Tab
  /** The training in progress, kept so that leaving the screen does not lose it. */
  practice: Session | null
  /** An unfinished game against a bot, written down by `pack`; empty when there is none. */
  aside: string
  /** New games so far for each site being synced. */
  syncing: Partial<Record<Site, number>>
  /** Goes up whenever the library changes, so lists know to look again. */
  libraryVersion: number
  batch: { done: number; total: number } | null

  load: () => Promise<void>
  sync: (site: Site, quiet?: boolean) => Promise<void>
  reviewMany: (count: number) => Promise<void>
  stopBatch: () => void
  change: (part: Partial<Settings>) => void
  go: (screen: Screen) => void
  tell: (text: string, bad?: boolean, undo?: () => void) => void
  /** Hides something at once and really removes it when the chance to undo has passed. */
  removeSoon: (key: string, text: string, remove: () => Promise<unknown>) => void
  select: (at: number) => void
  setTree: (tree: GameTree, at: number) => void
  setReview: (review: Review | null) => void
  setTab: (tab: Tab) => void
  setPractice: (practice: Session | null) => void
  setAside: (aside: string) => void
  flip: () => void
  openGame: (id: number) => Promise<void>
  openTree: (tree: GameTree, at?: number) => void
}

export type Tab = 'review' | 'analysis' | 'openings'

/** Enough to find every real mistake; a single review goes deeper. */
const QUICK_NODES = 250_000

/** How long a removal can be undone, in milliseconds. */
const UNDO = 6000

let noticeTimer: ReturnType<typeof setTimeout>

export const useStore = create<Store>((set, get) => ({
  settings: DEFAULTS,
  screen: 'home',
  notice: null,
  leaving: [],
  // Filled in by `load`, once the rules are ready.
  tree: { headers: [], chess960: false, nodes: [], result: '*', warnings: [] },
  at: 0,
  row: null,
  review: null,
  orientation: 'white',
  tab: 'analysis',
  practice: null,
  aside: '',
  syncing: {},
  libraryVersion: 0,
  batch: null,

  load: async () => {
    const [saved, aside] = await Promise.all(['settings', 'match'].map((key) => backend.setting(key).catch(() => null)))
    const settings = { ...DEFAULTS, ...(saved ? (JSON.parse(saved) as Partial<Settings>) : {}) }
    setVolume(settings.volume)
    set({ settings, tree: newTree(), aside: aside ?? '' })
  },
  sync: async (site, quiet = false) => {
    const user = get().settings[site].trim()
    if (!user || site in get().syncing) return
    const progress = (added: number) =>
      set((s) => ({ syncing: { ...s.syncing, [site]: added }, libraryVersion: s.libraryVersion + (added ? 1 : 0) }))
    progress(0)
    try {
      const added = await backend.sync(site, user, progress)
      if (added) get().tell(`${added} new ${added === 1 ? 'game' : 'games'} from ${SITES[site]}.`)
      else if (!quiet) get().tell(`You are up to date with ${SITES[site]}.`)
      // Bots and puzzles start from the player's real level, unless they have set one themselves.
      const rating = await backend.playerRating()
      if (rating && get().settings.rating === DEFAULTS.rating) get().change({ rating })
    } catch (e) {
      if (!quiet) get().tell(message(e), true)
    } finally {
      set((s) => ({ syncing: Object.fromEntries(Object.entries(s.syncing).filter(([k]) => k !== site)), libraryVersion: s.libraryVersion + 1 }))
    }
  },
  reviewMany: async (count) => {
    if (get().batch) return
    try {
      const { games } = await backend.games({ reviewed: false, limit: count, offset: 0 })
      set({ batch: { done: 0, total: games.length } })
      for (const [i, row] of games.entries()) {
        if (!get().batch) return
        const tree = readPgn(row.game.pgn)[0][0]
        const moves = tree ? mainline(tree).slice(1).map((id) => tree.nodes[id]!.uci) : []
        if (tree && moves.length) {
          await backend.review({ fen: tree.nodes[0]!.fen, moves, chess960: tree.chess960 }, QUICK_NODES, row.id, () => {})
        }
        set((s) => ({ batch: s.batch && { ...s.batch, done: i + 1 }, libraryVersion: s.libraryVersion + 1 }))
      }
      get().tell(`${games.length} games reviewed.`)
    } catch (e) {
      if (get().batch) get().tell(message(e), true)
    } finally {
      set({ batch: null })
    }
  },
  stopBatch: () => {
    set({ batch: null })
    void backend.cancelReview()
  },
  change: (part) => {
    const settings = { ...get().settings, ...part }
    if (part.volume !== undefined) setVolume(part.volume)
    set({ settings })
    backend.setSetting('settings', JSON.stringify(settings)).catch((e) => get().tell(message(e), true))
  },
  go: (screen) => set({ screen }),
  tell: (text, bad = false, undo) => {
    clearTimeout(noticeTimer)
    set({ notice: { text, bad, undo } })
    noticeTimer = setTimeout(() => set({ notice: null }), undo ? UNDO : bad ? 7000 : 3500)
  },
  removeSoon: (key, text, remove) => {
    if (get().leaving.includes(key)) return
    set((s) => ({ leaving: [...s.leaving, key] }))
    const show = () => set((s) => ({ leaving: s.leaving.filter((k) => k !== key) }))
    const timer = setTimeout(() => {
      remove().then(
        () => {
          set((s) => ({ libraryVersion: s.libraryVersion + 1 }))
          // Lists need a moment to read again; until then the row must stay hidden.
          setTimeout(show, 1000)
        },
        (e) => { show(); get().tell(message(e), true) },
      )
    }, UNDO)
    get().tell(text, false, () => { clearTimeout(timer); show(); set({ notice: null }) })
  },
  select: (at) => set({ at }),
  setTree: (tree, at) => set({ tree, at }),
  setReview: (review) => set({ review }),
  setTab: (tab) => set({ tab }),
  setPractice: (practice) => set({ practice }),
  setAside: (aside) => {
    if (aside === get().aside) return
    set({ aside })
    backend.setSetting('match', aside).catch((e) => get().tell(message(e), true))
  },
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
