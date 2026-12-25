import { listen } from '@tauri-apps/api/event'
import { getCurrentWebview } from '@tauri-apps/api/webview'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { BookOpen, ChartSpline, GraduationCap, House, Library as Books, Microscope, Puzzle, Search, Settings as Cog, Swords } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backend } from './lib/backend'
import { NOT_CHESS, openFile, openText } from './lib/files'
import { useStore, type Screen } from './lib/store'
import { useUpdate } from './lib/updater'
import { Logo } from './parts/Logo'
import { Game } from './screens/Game'
import { Palette } from './parts/Palette'
import { Home } from './screens/Home'
import { Insights } from './screens/Insights'
import { Learn } from './screens/Learn'
import { Library } from './screens/Library'
import { Openings } from './screens/Openings'
import { Play } from './screens/Play'
import { Puzzles } from './screens/Puzzles'
import { Scout } from './screens/Scout'
import { Settings } from './screens/Settings'

const PLACES: [Screen, string, typeof House][] = [
  ['home', 'Home', House],
  ['play', 'Play', Swords],
  ['game', 'Analyse', Microscope],
  ['puzzles', 'Puzzles', Puzzle],
  ['learn', 'Learn', GraduationCap],
  ['openings', 'Openings', BookOpen],
  ['library', 'Games', Books],
  ['insights', 'Insights', ChartSpline],
]
const SCREENS = { home: Home, play: Play, scout: Scout, game: Game, library: Library, puzzles: Puzzles, learn: Learn, openings: Openings, insights: Insights, settings: Settings }

export function App() {
  const { screen, go, notice, settings, aside } = useStore()
  const [searching, setSearching] = useState(false)
  const newer = useUpdate((s) => s.update)
  useEffect(() => {
    const typing = (e: Event) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement
    const press = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearching((s) => !s) }
      else if ((e.ctrlKey || e.metaKey) && /^[1-8]$/.test(e.key)) { e.preventDefault(); go(PLACES[+e.key - 1]![0]) }
    }
    // Pasting anywhere opens the position or game.
    const paste = (e: ClipboardEvent) => {
      const text = e.clipboardData?.getData('text') ?? ''
      if (typing(e) || !text.trim()) return
      void openText(text).then((ok) => { if (!ok) useStore.getState().tell(NOT_CHESS, true) })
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
      const style = getComputedStyle(document.documentElement)
      const colour = (name: string) => parseInt(style.getPropertyValue(name).trim().slice(1), 16)
      void backend.colourFrame(colour('--frame'), colour('--frame-ink')).catch(() => {})
      // The window opens hidden, so its first frame is already in the right colours.
      void frame.setTheme(settings.theme === 'system' ? null : theme).finally(() => frame.show())
    }
    apply()
    system.addEventListener('change', apply)
    return () => system.removeEventListener('change', apply)
  }, [settings.theme, settings.board])

  // Game files arrive by double-click in Windows, or by being dropped on the window.
  useEffect(() => {
    void backend.displayFailed().then((failed) => { if (failed) useStore.getState().tell('Windows stopped showing the app, so it started again. Your boards are still open.', true) }, () => {})
    void backend.openedFile().then((path) => { if (path) void openFile(path) }, () => {})
    const opened = listen<string>('open-file', (e) => void openFile(e.payload))
    const dropped = getCurrentWebview().onDragDropEvent(({ payload }) => {
      if (payload.type === 'drop' && payload.paths[0]) void openFile(payload.paths[0])
    })
    return () => { for (const stop of [opened, dropped]) void stop.then((f) => f()) }
  }, [])

  const Current = SCREENS[screen]
  const [visit, setVisit] = useState(0)
  // Choosing the place you are already in goes back to its front page.
  const again = (place: Screen) => {
    if (place === screen && (place === 'puzzles' || place === 'learn' || place === 'openings')) useStore.getState().setSession(place, null)
    // From a game that is over, back to choosing an opponent.
    if (place === 'play' && place === screen && !aside) setVisit(visit + 1)
    go(place)
  }
  return (
    <div className="app">
      <nav className="rail" aria-label="Main">
        <Logo className="logo" />
        {PLACES.map(([place, label, Icon]) => (
          <button key={place} aria-current={screen === place || (screen === 'scout' && place === 'play') || undefined} onClick={() => again(place)} title={place === 'play' && aside ? 'Your game is waiting' : undefined}><Icon size={21} strokeWidth={1.8} /><span>{label}</span>{place === 'play' && aside && screen !== 'play' && <i className="waiting" />}</button>
        ))}
        <button className="end" onClick={() => setSearching(true)} title="Ctrl+K"><Search size={21} strokeWidth={1.8} /><span>Search</span></button>
        <button aria-current={screen === 'settings' || undefined} onClick={() => go('settings')} title={newer ? `Version ${newer.version} is here` : undefined}><Cog size={21} strokeWidth={1.8} /><span>Settings</span>{newer && screen !== 'settings' && <i className="waiting" />}</button>
      </nav>
      <main className="screen" key={`${screen} ${visit}`}><Current /></main>
      {searching && <Palette onClose={() => setSearching(false)} />}
      {notice && <div className={`notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}{notice.undo && <button onClick={notice.undo}>Undo</button>}</div>}
    </div>
  )
}
