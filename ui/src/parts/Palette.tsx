import { useEffect, useMemo, useRef, useState } from 'react'
import { backend } from '../lib/backend'
import { BOTS } from '../lib/bots'
import { readPgn, viewOf } from '../lib/rules'
import { useStore } from '../lib/store'
import { SKILL_GROUPS } from '../lib/themes'
import { newTree } from '../lib/tree'
import type { GameRow } from '../lib/types'

interface Action { name: string; hint?: string; run: () => void }

/** Reads whatever was pasted: a position or a whole game. */
export function openPasted(text: string): boolean {
  const { openTree } = useStore.getState()
  const clean = text.trim()
  if (/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+( [wb].*)?$/.test(clean)) {
    // Positions copied from books and sites often leave out the last fields.
    const given = clean.split(/\s+/)
    const fen = ['', 'w', '-', '-', '0', '1'].map((usual, i) => given[i] ?? usual).join(' ')
    try {
      viewOf(fen, false)
      openTree(newTree(fen), 0)
      return true
    } catch {
      return false
    }
  }
  const [trees] = readPgn(clean)
  const tree = trees.find((t) => t.nodes.length > 1)
  if (tree) openTree(tree, 0)
  return Boolean(tree)
}

/** Ctrl+K: everything in the app, one search away. */
export function Palette({ onClose }: { onClose: () => void }) {
  const store = useStore()
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const [games, setGames] = useState<GameRow[]>([])
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (text.trim().length < 2) return setGames([])
    const wait = setTimeout(() => backend.games({ text, limit: 6, offset: 0 }).then((p) => setGames(p.games), () => {}), 100)
    return () => clearTimeout(wait)
  }, [text])
  const actions = useMemo<Action[]>(() => {
    const { go, setPractice, openTree, change, flip } = useStore.getState()
    const train = (theme: string | null) => () => { setPractice({ kind: 'puzzles', theme }); go('train') }
    return [
      { name: 'Solve puzzles', run: train(null) },
      { name: 'Practise your mistakes', run: () => { setPractice({ kind: 'cards', cards: 'mistake' }); go('train') } },
      { name: 'Play a bot', hint: `${BOTS[0]!.name} to ${BOTS.at(-1)!.name}`, run: () => go('play') },
      { name: 'Empty board', hint: 'Analyse from the start', run: () => openTree(newTree(), 0) },
      { name: 'Games', hint: 'Sync, search, open a PGN file', run: () => go('library') },
      { name: 'Insights', run: () => go('insights') },
      { name: 'Flip the board', hint: 'F', run: flip },
      { name: 'Dark theme', run: () => change({ theme: 'dark' }) },
      { name: 'Light theme', run: () => change({ theme: 'light' }) },
      { name: 'Settings', run: () => go('settings') },
      { name: 'Home', run: () => go('home') },
      ...SKILL_GROUPS.flatMap((g) => g.skills).map((s) => ({ name: s.name, hint: 'Puzzles', run: train(s.id) })),
    ]
  }, [])
  const words = text.toLowerCase().split(/\s+/).filter(Boolean)
  const pasted = text.length > 14 && /[/.]/.test(text)
  const found: Action[] = [
    ...(pasted ? [{ name: 'Open this position or game', run: () => { if (!openPasted(text)) store.tell('That is not a position or game that can be read.', true) } }] : []),
    ...actions.filter((a) => words.every((w) => `${a.name} ${a.hint ?? ''}`.toLowerCase().includes(w))).slice(0, words.length ? 9 : 8),
    ...games.map((g) => ({ name: `${g.game.white} – ${g.game.black}`, hint: g.opening ?? 'Game', run: () => void store.openGame(g.id) })),
  ]
  const chosen = Math.min(at, found.length - 1)
  useEffect(() => { list.current?.children[chosen]?.scrollIntoView({ block: 'nearest' }) }, [chosen])
  const run = (a?: Action) => { if (a) { onClose(); a.run() } }
  return (
    <div className="veil palette" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-label="Search everything">
        <input className="field" autoFocus placeholder="Search, or paste a position or game" value={text}
          onChange={(e) => { setText(e.target.value); setAt(0) }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') onClose()
            else if (e.key === 'Enter') run(found[chosen])
            else if (e.key === 'ArrowDown') { e.preventDefault(); setAt((chosen + 1) % Math.max(1, found.length)) }
            else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((chosen - 1 + found.length) % Math.max(1, found.length)) }
          }} />
        <div ref={list} className="results">
          {found.map((a, i) => <button key={a.name + i} aria-selected={i === chosen} onPointerMove={() => setAt(i)} onClick={() => run(a)}><span className="cut" style={{ color: 'inherit', fontSize: 14 }}>{a.name}</span><small className="cut">{a.hint}</small></button>)}
        </div>
        {!found.length && <p className="quiet" style={{ padding: 16 }}>Nothing matches.</p>}
      </div>
    </div>
  )
}
