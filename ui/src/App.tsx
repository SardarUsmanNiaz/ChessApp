import { getCurrentWindow } from '@tauri-apps/api/window'
import { House, Library as Books, Microscope, Settings as Cog, Swords } from 'lucide-react'
import { useEffect } from 'react'
import { START_FEN } from './lib/rules'
import { useStore, type Screen } from './lib/store'
import { newTree } from './lib/tree'
import { Logo } from './parts/Logo'
import { Game } from './screens/Game'
import { Home } from './screens/Home'
import { Library } from './screens/Library'
import { Play } from './screens/Play'
import { Settings } from './screens/Settings'

const PLACES: [Screen, string, typeof House][] = [
  ['home', 'Home', House],
  ['play', 'Play', Swords],
  ['game', 'Board', Microscope],
  ['library', 'Games', Books],
]
const SCREENS = { home: Home, play: Play, game: Game, library: Library, settings: Settings }

export function App() {
  const { screen, go, notice, settings } = useStore()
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
          <button key={place} aria-current={screen === place || undefined} onClick={() => visit(place)}><Icon size={21} strokeWidth={1.8} />{label}</button>
        ))}
        <button className="end" aria-current={screen === 'settings' || undefined} onClick={() => go('settings')}><Cog size={21} strokeWidth={1.8} />Settings</button>
      </nav>
      <main className="screen" key={screen}><Current /></main>
      {notice && <div className={`notice ${notice.bad ? 'bad' : ''}`} role="status">{notice.text}</div>}
    </div>
  )
}
