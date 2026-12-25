import { create } from 'zustand'
import { backend, message } from './backend'
import { blankBoard, fits, isBlank, packBoards, titleOf, unpackBoards, type OpenBoard, type Tab } from './boards'
import { readPgn, writePgn } from './rules'
import type { Bot } from './bots'
import type { Book } from './book'
import type { Target } from './scout'
import type { Place, Sessions } from './sessions'
import { setVolume, sounds } from './sound'
import { endOf, header, mainline } from './tree'
import type { GameRow, GameTree, Review, Side, Site } from './types'

export type { Site } from './types'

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
  /** Look for a newer version of the app when it starts. */
  updates: boolean
  /** Bots say something now and then. */
  talk: boolean
  /** Ask "Are you sure?" before a big mistake against a bot. */
  guard: boolean
  /** In games with a clock, choose a move while the other side thinks. */
  premoves: boolean
}

/** A game that is about to be set up: what the bot plays from memory, and where it begins. */
export interface Plan { book: Book; side: Side | null; bot?: Bot; line?: string[] }

const DEFAULTS: Settings = {
  theme: 'system', board: 'baize', pieces: 'staunton', coordinates: true, volume: 0.7,
  reviewNodes: 700_000, engineLines: 3, chesscom: '', lichess: '', rating: 1200, updates: true, talk: true, guard: true, premoves: true,
}

export type Screen = 'home' | 'play' | 'scout' | 'game' | 'puzzles' | 'learn' | 'openings' | 'library' | 'insights' | 'settings'

export const SITES: Record<Site, string> = { chesscom: 'Chess.com', lichess: 'Lichess' }

interface Store {
  settings: Settings
  screen: Screen
  notice: { text: string; bad: boolean; undo?: () => void } | null
  /** Things on their way out, hidden from lists while they can still be brought back. */
  leaving: string[]
  /** Every open board in tab order. The one in front lives in the fields below; its entry here may be behind. */
  boards: OpenBoard[]
  board: number
  tree: GameTree
  at: number
  row: GameRow | null
  review: Review | null
  orientation: Side
  tab: Tab
  /** The review under way, and the board it belongs to. */
  reviewing: { board: number; done: number; total: number } | null
  /** Practice in progress, kept so that leaving the screen does not lose it. */
  sessions: { [P in Place]: Sessions[P] | null }
  /** A position to start the next bot game from. */
  playFrom: { fen: string; chess960: boolean } | null
  /** A bot game being prepared from an opening or for a rival. */
  plan: Plan | null
  /** The opponent who is being looked at; null while choosing one. */
  scouting: Target | null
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
  setTab: (tab: Tab) => void
  setSession: <P extends Place>(place: P, session: Sessions[P] | null) => void
  /** Opens a practice screen with something to do. */
  practise: <P extends Place>(place: P, session: Sessions[P]) => void
  newBoard: () => void
  showBoard: (id: number) => void
  closeBoard: (id: number) => void
  startReview: () => Promise<void>
  /** Puts the game on the board into the library, with its review. */
  keepGame: () => Promise<void>
  playPosition: (fen: string, chess960: boolean) => void
  prepare: (plan: Plan) => void
  scout: (target: Target | null) => void
  setAside: (aside: string) => void
  flip: () => void
  /** Opens a library game, at the given ply. With `begin` it is reviewed straight away if that has not been done. */
  openGame: (id: number, begin?: boolean, ply?: number) => Promise<void>
  openTree: (tree: GameTree, at?: number, part?: Partial<OpenBoard>) => void
}

/** Enough to find every real mistake; a single review goes deeper. */
const QUICK_NODES = 250_000

/** How long a removal can be undone, in milliseconds. */
const UNDO = 6000

let noticeTimer: ReturnType<typeof setTimeout>

type Front = Omit<OpenBoard, 'id'>
const front = (b: Front): Front => ({ tree: b.tree, at: b.at, row: b.row, review: b.review, orientation: b.orientation, tab: b.tab })
/** All boards, with the one in front as it is right now. */
export const allBoards = (s: Pick<Store, 'boards' | 'board'> & Front): OpenBoard[] => s.boards.map((b) => (b.id === s.board ? { id: b.id, ...front(s) } : b))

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
  boards: [],
  board: 1,
  reviewing: null,
  sessions: { puzzles: null, learn: null, openings: null },
  playFrom: null,
  plan: null,
  scouting: null,
  aside: '',
  syncing: {},
  libraryVersion: 0,
  batch: null,

  load: async () => {
    const [saved, aside, left] = await Promise.all(['settings', 'match', 'boards'].map((key) => backend.setting(key).catch(() => null)))
    const settings = { ...DEFAULTS, ...(saved ? (JSON.parse(saved) as Partial<Settings>) : {}) }
    setVolume(settings.volume)
    const { boards, board } = unpackBoards(left ?? '') ?? { boards: [blankBoard(1)], board: 1 }
    const current = boards.find((b) => b.id === board)!
    set({ settings, aside: aside ?? '', boards, board, ...front(current) })
    // Reviews of library games are kept with the game.
    for (const { id, row, tree } of boards) if (row) void backend.savedReview(row.id).then((review) => patch(id, { review: review && fits(review, tree) ? review : null }), () => {})
    keepBoards()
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
      get().tell(games.length === 1 ? '1 game reviewed.' : `${games.length} games reviewed.`)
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
  setTree: (tree, at) => set(({ review }) => ({ tree, at, review: review && fits(review, tree) ? review : null })),
  setTab: (tab) => set({ tab }),
  setSession: (place, session) => set((s) => ({ sessions: { ...s.sessions, [place]: session } })),
  practise: (place, session) => set((s) => ({ sessions: { ...s.sessions, [place]: session }, screen: place })),
  newBoard: () => {
    const boards = allBoards(get())
    const empty = boards.find(isBlank)
    const next = empty ?? blankBoard(Math.max(...boards.map((b) => b.id)) + 1)
    set({ boards: empty ? boards : [...boards, next], board: next.id, ...front(next), tab: 'analysis', screen: 'game' })
  },
  showBoard: (id) => {
    const boards = allBoards(get())
    const next = boards.find((b) => b.id === id)
    if (next) set({ boards, board: id, ...front(next), screen: 'game' })
  },
  closeBoard: (id) => {
    const before = allBoards(get())
    const { board, reviewing } = get()
    const i = before.findIndex((b) => b.id === id)
    const closed = before[i]
    if (!closed) return
    if (reviewing?.board === id) void backend.cancelReview()
    const rest = before.filter((b) => b.id !== id)
    const boards = rest.length ? rest : [blankBoard(id + 1)]
    const next = id === board ? boards[Math.min(i, boards.length - 1)]! : boards.find((b) => b.id === board)!
    set({ boards, board: next.id, ...front(next) })
    if (!isBlank(closed)) {
      get().tell(`Closed ${titleOf(closed)}.`, false, () => {
        const now = allBoards(get()).filter((b) => rest.length || !isBlank(b))
        set({ boards: [...now.slice(0, i), closed, ...now.slice(i)], board: id, ...front(closed), screen: 'game', notice: null })
      })
    }
  },
  startReview: async () => {
    const { board, tree, row, settings, reviewing } = get()
    if (reviewing) return
    const moves = mainline(tree).slice(1).map((id) => tree.nodes[id]!.uci)
    if (!moves.length) return
    const progress = (p: { done: number; total: number }) => set({ reviewing: { board, ...p } })
    progress({ done: 0, total: moves.length + 1 })
    try {
      const review = await backend.review({ fen: tree.nodes[0]!.fen, moves, chess960: tree.chess960 }, settings.reviewNodes, row?.id ?? null, progress)
      patch(board, { review, at: 0, tab: 'review' })
      set((s) => ({ libraryVersion: s.libraryVersion + 1 }))
      sounds.done()
    } catch (e) {
      if (!message(e).includes('cancelled')) get().tell(message(e), true)
    } finally {
      set({ reviewing: null })
    }
  },
  keepGame: async () => {
    const { tree, review, board, settings } = get()
    const user = settings.chesscom || settings.lichess || null
    const name = (key: string) => header(tree, key) ?? '?'
    const number = (key: string) => Number(header(tree, key)) || null
    const played = Date.parse((header(tree, 'Date') ?? '').replace(/\./g, '-'))
    try {
      const id = await backend.saveGame({
        source: 'pgn', externalId: `kept-${Date.now()}`, url: null, pgn: writePgn(tree), white: name('White'), black: name('Black'),
        whiteRating: number('WhiteElo'), blackRating: number('BlackElo'), result: tree.result, ending: '', speed: '',
        timeControl: header(tree, 'TimeControl') ?? '-', rated: false, playedAt: Number.isNaN(played) ? 0 : played / 1000,
      }, user)
      if (review) await backend.saveReview(id, review)
      patch(board, { row: await backend.game(id) })
      set((s) => ({ libraryVersion: s.libraryVersion + 1 }))
      get().tell('Kept in your games.')
    } catch (e) {
      get().tell(message(e), true)
    }
  },
  playPosition: (fen, chess960) => set({ playFrom: { fen, chess960 }, screen: 'play' }),
  prepare: (plan) => set({ plan, screen: 'play' }),
  scout: (scouting) => set({ scouting, screen: 'scout' }),
  setAside: (aside) => {
    if (aside === get().aside) return
    set({ aside })
    backend.setSetting('match', aside).catch((e) => get().tell(message(e), true))
  },
  flip: () => set((s) => ({ orientation: s.orientation === 'white' ? 'black' : 'white' })),
  openGame: async (id, begin = false, ply) => {
    const open = allBoards(get()).find((b) => b.row?.id === id)
    if (open) get().showBoard(open.id)
    else {
      try {
        const [row, review, study] = await Promise.all([backend.game(id), backend.savedReview(id), backend.study(id)])
        if (!row) throw new Error('That game is no longer in your library.')
        const tree = readPgn(study ?? row.game.pgn)[0][0]
        if (!tree) throw new Error('This game could not be read.')
        get().openTree(tree, 0, { row, review: review && fits(review, tree) ? review : null, orientation: row.userColor ?? 'white', tab: 'review' })
      } catch (e) {
        return get().tell(message(e), true)
      }
    }
    if (ply !== undefined) set((s) => ({ at: mainline(s.tree)[ply] ?? s.at }))
    if (begin && !get().review) void get().startReview()
  },
  openTree: (tree, at, part) => {
    const boards = allBoards(get())
    const { settings } = get()
    const mine = [settings.chesscom, settings.lichess].filter(Boolean).map((n) => n.toLowerCase())
    const next: OpenBoard = {
      id: Math.max(0, ...boards.map((b) => b.id)) + 1, tree, at: at ?? (header(tree, 'FEN') ? 0 : endOf(tree, 0)), row: null, review: null,
      orientation: mine.includes(header(tree, 'Black')?.toLowerCase() ?? '') ? 'black' : 'white', tab: 'analysis', ...part,
    }
    // An empty board in front is used up; anything else stays open beside the new one.
    const kept = boards.filter((b) => !isBlank(b))
    set({ boards: [...kept, next], board: next.id, ...front(next), screen: 'game' })
  },
}))

/** Changes a board whether or not it is the one in front. */
function patch(id: number, part: Partial<Front>) {
  useStore.setState((s) => ({ boards: s.boards.map((b) => (b.id === id ? { ...b, ...part } : b)), ...(s.board === id ? part : {}) }))
}

/** Writes down at once what would otherwise be written in a moment, for when the app is about to close. */
export let keepNow: () => Promise<unknown> = async () => {}

/** Writes the open boards down a moment after they change, so they are there next time. */
function keepBoards() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let known = useStore.getState()
  // Notes and side lines on a library game are also kept with that game, so closing its board loses nothing.
  const studies = new Map<number, GameTree>()
  useStore.subscribe((s) => {
    if (s.row && s.row.id === known.row?.id && s.board === known.board && s.tree !== known.tree) studies.set(s.row.id, s.tree)
    // A rush cannot be picked up again halfway.
    if (known.screen === 'puzzles' && s.screen !== 'puzzles' && s.sessions.puzzles?.kind === 'rush') queueMicrotask(() => s.setSession('puzzles', null))
    const same = s.boards === known.boards && s.board === known.board && s.tree === known.tree && s.at === known.at && s.review === known.review && s.tab === known.tab && s.orientation === known.orientation
    known = s
    if (same) return
    clearTimeout(timer)
    timer = setTimeout(() => void keepNow(), 700)
  })
  keepNow = () => {
    clearTimeout(timer)
    const saving = [...studies].map(([id, tree]) => backend.saveStudy(id, writePgn(tree)).catch((e) => useStore.getState().tell(message(e), true)))
    studies.clear()
    return Promise.all([...saving, backend.setSetting('boards', packBoards(allBoards(useStore.getState()), useStore.getState().board)).catch(() => {})])
  }
}
