import { open } from '@tauri-apps/plugin-dialog'
import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { useStore } from '../lib/store'
import type { GameRow as Row } from '../lib/types'
import { Accounts } from '../parts/Accounts'
import { Batch } from '../parts/Batch'
import { GameRow } from '../parts/GameRow'

const PAGE = 60
const OUTCOMES = [['', 'All'], ['win', 'Wins'], ['loss', 'Losses'], ['draw', 'Draws']] as const

export function Library() {
  const { tell, settings, libraryVersion, leaving, removeSoon } = useStore()
  const [text, setText] = useState('')
  const [outcome, setOutcome] = useState('')
  const [unreviewed, setUnreviewed] = useState(false)
  const [games, setGames] = useState<Row[]>([])
  const [total, setTotal] = useState<number | null>(null)

  const load = useCallback(async (offset = 0) => {
    try {
      const page = await backend.games({ text, outcome: outcome || null, reviewed: unreviewed ? false : null, limit: PAGE, offset })
      setGames((g) => (offset ? [...g, ...page.games] : page.games))
      setTotal(page.total)
    } catch (e) {
      tell(message(e), true)
    }
  }, [text, outcome, unreviewed, tell])
  useEffect(() => {
    const wait = setTimeout(() => void load(), 120)
    return () => clearTimeout(wait)
  }, [load, libraryVersion])

  const importFile = async () => {
    const path = await open({ filters: [{ name: 'Chess games', extensions: ['pgn', 'txt'] }] })
    if (typeof path !== 'string') return
    try {
      const { added, found, problems } = await backend.importPgn(await backend.readFile(path), settings.chesscom || settings.lichess || null)
      if (!found) tell(problems[0] ?? 'There are no games in that file.', true)
      else tell(`${added} new ${added === 1 ? 'game' : 'games'} added${found > added ? `, ${found - added} already here` : ''}${problems.length ? `, ${problems.length} could not be read` : ''}.`)
      void load()
    } catch (e) {
      tell(message(e), true)
    }
  }
  const remove = ({ id, game }: Row) => removeSoon(`game ${id}`, `Deleted ${game.white} – ${game.black}.`, () => backend.deleteGame(id))
  const shown = games.filter((g) => !leaving.includes(`game ${g.id}`))
  const filtered = Boolean(text || outcome || unreviewed)
  return (
    <div className="page">
      <header><div><h1>Games</h1><p>{total === null ? '' : filtered ? `${total} match` : `${total} in your library`}</p></div><div className="row"><Batch /><button className="btn" onClick={importFile}>Open a PGN file</button></div></header>
      <Accounts />
      <section>
        <div className="row wrap" style={{ marginBottom: 10 }}>
          <input className="field" style={{ width: 280 }} type="search" placeholder="Search players or openings" value={text} onChange={(e) => setText(e.target.value)} />
          <div className="choice">{OUTCOMES.map(([v, label]) => <button key={v} aria-pressed={outcome === v} onClick={() => setOutcome(v)}>{label}</button>)}</div>
          <div className="choice"><button aria-pressed={unreviewed} onClick={() => setUnreviewed(!unreviewed)}>Not reviewed</button></div>
        </div>
        <div className="games">{shown.map((g) => <GameRow key={g.id} row={g} onDelete={() => remove(g)} />)}</div>
        {total === 0 && <p className="quiet" style={{ padding: '24px 12px' }}>{filtered ? 'No games match. Try a shorter search or clear the filters.' : 'Sync an account or open a PGN file to fill your library.'}</p>}
        {total !== null && games.length < total && <button className="btn" style={{ marginTop: 14 }} onClick={() => void load(games.length)}>Show more games</button>}
      </section>
    </div>
  )
}
