import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { App } from './App'
import { message } from './lib/backend'
import { loadRules } from './lib/rules'
import { useStore } from './lib/store'
import { useUpdate } from './lib/updater'
import './styles/base.css'

const root = document.getElementById('root')!
try {
  await loadRules()
  await useStore.getState().load()
  const { sync } = useStore.getState()
  void sync('chesscom', true)
  void sync('lichess', true)
  void useUpdate.getState().begin()
  createRoot(root).render(<StrictMode><App /></StrictMode>)
} catch (e) {
  // The window stays hidden until the app is ready, so a problem has to bring it up itself.
  root.innerHTML = '<div class="page"><h1>Sessa Chess could not start</h1><p>Close it and open it again. If that does not help, installing it again keeps your library.</p><p class="faint"></p></div>'
  root.querySelector('.faint')!.textContent = message(e)
  void getCurrentWindow().show()
}
