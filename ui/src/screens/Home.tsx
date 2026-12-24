import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { useStore } from '../lib/store'
import type { GameRow as Row } from '../lib/types'
import { Accounts } from '../parts/Accounts'
import { GameRow, outcomeOf } from '../parts/GameRow'

export function Home() {
  const { go, tell, openGame } = useStore()
  const [games, setGames] = useState<Row[] | null>(null)
  const load = useCallback(() => {
    backend.games({ limit: 6, offset: 0 }).then((p) => setGames(p.games), (e) => { setGames([]); tell(message(e), true) })
  }, [tell])
  useEffect(load, [load])
  if (!games) return null

  if (!games.length) {
    return (
      <div className="page" style={{ maxWidth: 780, paddingTop: '11vh' }}>
        <header><div>
          <h1>Your own games are the best teacher</h1>
          <p>Bring in the games you have already played and find out what is really costing you points. Only your public username is needed.</p>
        </div></header>
        <Accounts onSynced={load} />
        <div className="row wrap">
          <span className="quiet">Nothing to bring in yet?</span>
          <button className="btn" onClick={() => go('play')}>Play a bot</button>
          <button className="btn" onClick={() => go('library')}>Open a PGN file</button>
        </div>
      </div>
    )
  }

  // The most useful next step: the latest loss that has not been looked at, or the latest game.
  const waiting = games.filter((g) => !g.accuracy)
  const next = waiting.find((g) => outcomeOf(g) === 'loss') ?? waiting[0]
  const rival = next && (next.userColor === 'black' ? next.game.white : next.game.black)
  const lost = next && outcomeOf(next) === 'loss'
  return (
    <div className="page">
      <header>
        <div>
          <h1>{next ? (lost ? `Find out what went wrong against ${rival}` : `Look back at your game with ${rival}`) : 'You have reviewed your latest games'}</h1>
          <p>{next ? next.opening ?? 'Every move checked and explained.' : 'Play another, or sync to bring in new ones.'}</p>
        </div>
        {next ? <button className="btn main big" onClick={() => void openGame(next.id)}>Review this game</button> : <button className="btn main big" onClick={() => go('play')}>Play a bot</button>}
      </header>
      <section>
        <div className="row" style={{ marginBottom: 8 }}><h2 className="grow">Latest games</h2><button className="btn plain" onClick={() => go('library')}>All games</button></div>
        <div className="games">{games.map((g) => <GameRow key={g.id} row={g} />)}</div>
      </section>
      <Accounts onSynced={load} />
    </div>
  )
}
