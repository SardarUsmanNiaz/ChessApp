import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { loadRules } from './lib/rules'
import { useStore } from './lib/store'
import './styles/base.css'

await loadRules()
await useStore.getState().load()
const { sync } = useStore.getState()
void sync('chesscom', true)
void sync('lichess', true)
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>)
