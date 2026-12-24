import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { ChartSpline, House, Library as Books, Microscope, Search, Settings as Cog, Swords, Target } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backend } from './lib/backend'
import { openFile } from './lib/files'
import { START_FEN } from './lib/rules'
import { useStore, type Screen } from './lib/store'
import { newTree } from './lib/tree'
import { Logo } from './parts/Logo'
import { Game } from './screens/Game'
import { Palette, openPasted } from './parts/Palette'
import { Home } from './screens/Home'
import { Insights } from './screens/Insights'
import { Library } from './screens/Library'
import { Play } from './screens/Play'
import { Settings } from './screens/Settings'
import { Train } from './screens/Train'

const PLACES: [Screen, string, typeof House][] = [
  ['home', 'Home', House],
  ['play', 'Play', Swords],
  ['game', 'Board', Microscope],
  ['train', 'Train', Target],
  ['library', 'Games', Books],
  ['insights', 'Insights', ChartSpline],
]
const SCREENS = { home: Home, play: Play, game: Game, library: Library, train: Train, insights: Insights, settings: Settings }

export function App() {
  const { screen, go, notice, settings, aside } = useStore()
  const [searching, setSearching] = useState(false)
  useEffect(() => {
    const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const press = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching((s) => !s) }
      else if ((e.ctrlKey || e.metaKey) && /^[1-6]$/.test(e.key)) { e.preventDefault(); visit(PLACES[+e.key - 1]![0]) }
    }
    // Pasting anywhere opens the position or game.
    const paste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') ?? ''
      if (typing(e) || !text.trim()) return
      if (!openPasted(text)) useStore.getState().tell('Copy a position (FEN) or a game (PGN) first, then paste.', true)
    }
    window.addEventListener('keydown', press)
    window.addEventListener('paste', paste)
    return () => { window.removeEventListener('keydown', press); window.removeEventListener('paste', paste) }
  })
  useEffect(() => {
    const system = window.matchMedia('(prefers-color-scheme: light)')
    const apply = () => {
      const theme = settings.theme === 'system' ? (system.matches ? 'light' : 'dark') : settings.theme
      document.documentElement.dataset.theme = theme
      document.documentElement.dataset.board = settings.board
      const frame = getCurrentWindow()
      // The window opens hidden, so its first frame is already in the right colours.
      void frame.setTheme(settings.theme === 'system' ? null : theme).finally(() => frame.show())
    }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [settings.theme, settings.board])

  // Game files arrive by double-click in Windows, or by being dropped on the window.
  useEffect(() => {
    void backend.openedFile().then((path) => { if (path) void openFile(path) }, () => {})
    const opened = listen<string>('open-file', (e) => void openFile(e.payload))
    const dropped = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'drop' && payload.paths[0]) void openFile(payload.paths[0])
    })
    return () => { for (const stop of [opened, dropped]) void stop.then((f) => f()) }
  }, [])

  const Current = SCREENS[screen]
  const visit = (place: Screen) => {
    if (place === 'game' && !useStore.getState().tree.nodes.length) useStore.getState().openTree(newTree(START_FEN))
    else go(place)
  }
  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <Logo className="logo" />
        {PLACES.map(([place, label, Icon]) => (
          <button key={place} aria-current={screen === place || undefined} onClick={() => visit(place)} title={place === 'play' && aside ? 'Your game is waiting' : undefined}><Icon size={21} strokeWidth={1.8} />{label}{place === 'play' && aside && screen !== 'play' && <i className="waiting" />}</button>
        ))}
        <button className="end" onClick={() => setSearching(true)} title="Ctrl+K"><Search size={21} strokeWidth={1.8} />Search</button>
        <button aria-current={screen === 'settings' || undefined} onClick={() => go('settings')}><Cog size={21} strokeWidth={1.8} />Settings</button>
      </nav>
      <main className="screen" key={screen}><Current /></main>
      {searching && <Palette onClose={() => setSearching(false)} />}
      {notice && <div className={`notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}{notice.undo && <button onClick={notice.undo}>Undo</button>}</div>}
    </div>
  )
}
