import { useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { readPgn } from '../lib/rules'
import { useStore } from '../lib/store'
import type { Explored, MasterGame, Side } from '../lib/types'

type Whose = 'masters' | Side
const WHOSE: [Whose, string][] = [['masters', 'Masters'], ['white', 'You as White'], ['black', 'You as Black']]
const cache = new Map<string, { moves: Explored[]; topGames: MasterGame[] }>()

/** What others, and you, have played from this position. */
export function Explorer({ fen, onPlay }: { fen: string; onPlay: (uci: string) => void }) {
  const { openTree, tell, orientation } = useStore()
  const [whose, setWhose] = useState<Whose>('masters')
  const [data, setData] = useState<{ moves: Explored[]; topGames: MasterGame[] } | null>(null)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    let current = true
    const show = (d: typeof data) => { if (current) { setData(d); setProblem('') } }
    const fail = (e: unknown) => { if (current) { setData(null); setProblem(message(e)) } }
    if (whose !== 'masters') {
      backend.explore(fen, whose).then((moves) => show({ moves, topGames: [] }), fail)
      return () => { current = false }
    }
    const known = cache.get(fen)
    if (known) { show(known); return }
    // Waits for the board to settle, so stepping through a game asks only once.
    const wait = setTimeout(() => {
      backend.masters(fen).then((d) => { cache.set(fen, d); show(d) }, fail)
    }, 250)
    return () => { current = false; clearTimeout(wait) }
  }, [fen, whose])
  const all = data?.moves.reduce((n, m) => n + m.white + m.draws + m.black, 0) ?? 0
  const openMaster = (id: string) =>
    backend.masterGame(id).then((pgn) => { const tree = readPgn(pgn)[0][0]; if (tree) openTree(tree, 0) }, (e) => tell(message(e), true))
  return (
    <div className="explorer">
      <div className="choice">{WHOSE.map(([w, label]) => <button key={w} aria-pressed={whose === w} onClick={() => setWhose(w)}>{label}</button>)}</div>
      {problem && <p className="quiet pad">{problem}</p>}
      {data && !data.moves.length && <p className="quiet pad">{whose === 'masters' ? 'No master games reached this position.' : `None of your games${whose === orientation ? '' : ` as ${whose === 'white' ? 'White' : 'Black'}`} reached this position.`}</p>}
      {data?.moves.map((m) => {
        const n = m.white + m.draws + m.black
        const share = (x: number) => Math.round((x / n) * 100)
        const parts = [['w', m.white], ['d', m.draws], ['b', m.black]] as const
        return (
          <button key={m.uci} className="choice-row" onClick={() => onPlay(m.uci)} title={`White won ${share(m.white)}%, drawn ${share(m.draws)}%, Black won ${share(m.black)}%`}>
            <strong>{m.san}</strong>
            <span className="quiet">{n / all < 0.005 ? '<1' : Math.round((n / all) * 100)}%</span>
            <span className="quiet">{n.toLocaleString()}</span>
            <span className="split">{parts.map(([k, x]) => x > 0 && <i key={k} className={k} style={{ flexGrow: x }}>{share(x) >= 14 ? `${share(x)}%` : ''}</i>)}</span>
          </button>
        )
      })}
      {data && data.topGames.length > 0 && <h3 className="pad" style={{ marginTop: 8 }}>Notable games</h3>}
      {data?.topGames.map((g) => (
        <button key={g.id} className="master" onClick={() => void openMaster(g.id)}>
          <span className="cut" style={{ color: 'var(--ink)' }}>{g.white.name} – {g.black.name}</span>
          <span className="quiet">{g.winner === 'white' ? '1-0' : g.winner === 'black' ? '0-1' : '½-½'}</span><span className="quiet">{g.year}</span>
        </button>
      ))}
    </div>
  )
}
