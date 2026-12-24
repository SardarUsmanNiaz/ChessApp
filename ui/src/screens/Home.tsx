import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { useStore } from '../lib/store'
import type { GameRow as Row, Puzzle } from '../lib/types'
import { Accounts } from '../parts/Accounts'
import { GameRow, outcomeOf } from '../parts/GameRow'
import { Teaser } from '../parts/Teaser'

// Morphy's finish in the Paris opera house, 1858, after the bishop takes on d7.
const OPERA = { fen: '4kb1r/p2B1ppp/4qn2/4p1B1/4P3/1Q6/PPP2PPP/2KR4 b k - 0 15', moves: ['f6d7', 'b3b8', 'd7b8', 'd1d8'] }

export function Home() {
  const { go, tell, openGame, setPractice, libraryVersion, leaving } = useStore()
  const [puzzle, setPuzzle] = useState<Puzzle | null>(null)
  const [games, setGames] = useState<Row[] | null>(null)
  const load = useCallback(() => {
    backend.games({ limit: 6, offset: 0 }).then((p) => setGames(p.games), (e) => { setGames([]); tell(message(e), true) })
  }, [tell])
  useEffect(load, [load, libraryVersion])
  useEffect(() => { backend.nextPuzzle(null).then(setPuzzle, () => {}) }, [])
  const morePuzzles = () => { setPractice({ kind: 'puzzles', theme: null }); go('train') }
  if (!games) return null

  if (!games.length) {
    return (
      <div className="page welcome">
        <div className="pitch">
          <h1>Your own games are the best teacher</h1>
          <p className="lead-text">Bring in the games you have already played and find out what is really costing you points. Only your public username is needed.</p>
          <Accounts />
          <div className="row wrap">
            <span className="quiet">Nothing to bring in yet?</span>
            <button className="btn" onClick={() => go('play')}>Play a bot</button>
            <button className="btn" onClick={() => go('library')}>Open a PGN file</button>
          </div>
        </div>
        <Teaser {...OPERA} title="Paris, 1858. Morphy, as White, saw mate in two. Can you?" solved="Just as Morphy played it." onNext={morePuzzles} />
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
      <div className="welcome">
      <div className="pitch">
          <h1>{next ? (lost ? `Find out what went wrong against ${rival}` : `Look back at your game with ${rival}`) : 'You have reviewed your latest games'}</h1>
          <p>{next ? next.opening ?? 'Every move checked and explained.' : 'Play another, or sync to bring in new ones.'}</p>
        <div>{next ? <button className="btn main big" onClick={() => void openGame(next.id)}>Review this game</button> : <button className="btn main big" onClick={() => go('play')}>Play a bot</button>}</div>
      </div>
      {puzzle && <Teaser key={puzzle.code} fen={puzzle.fen} moves={puzzle.moves} title={`A puzzle for you. ${puzzle.fen.includes(' w ') ? 'Black' : 'White'} to play.`} solved="Solved without help." onNext={morePuzzles}
        onResult={(ok) => void backend.answerPuzzle(puzzle, ok).catch((e) => tell(message(e), true))} />}
      </div>
      <section>
        <div className="row" style={{ marginBottom: 8 }}><h2 className="grow">Latest games</h2><button className="btn plain" onClick={() => go('library')}>All games</button></div>
        <div className="games">{games.filter((g) => !leaving.includes(`game ${g.id}`)).map((g) => <GameRow key={g.id} row={g} />)}</div>
      </section>
      <Accounts />
    </div>
  )
}
