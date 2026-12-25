import { useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { CLASS_ORDER, CLASSES, printed } from '../lib/classes'
import { change, clockFacts, focusOf, HABITS, shareOf } from '../lib/coach'
import { useStore } from '../lib/store'
import type { Coach, Insights as Data, Practice, Tally } from '../lib/types'
import { Batch } from '../parts/Batch'
import { Trend } from '../parts/Trend'

/** Reviewed games needed before calling one phase the weakest. */
const ENOUGH = 5
const played = (t: Tally) => t.wins + t.draws + t.losses
const points = (t: Tally) => (played(t) ? Math.round(((t.wins + t.draws / 2) / played(t)) * 100) : null)

export function Insights() {
  const { tell, go, openGame, practise, libraryVersion } = useStore()
  const [data, setData] = useState<Data | null>(null)
  const [practice, setTraining] = useState<Practice | null>(null)
  const [coach, setCoach] = useState<Coach | null>(null)
  useEffect(() => {
    Promise.all([backend.insights(), backend.practice(), backend.coach()]).then(([d, p, c]) => { setData(d); setTraining(p); setCoach(c) }, (e) => tell(message(e), true))
  }, [tell, libraryVersion])
  if (!data || !practice || !coach) return null
  if (!data.games) {
    return (
      <div className="page" style={{ maxWidth: 620, paddingTop: '16vh' }}>
        <header><div><h1>Your patterns will show here</h1><p>Bring in your games and review a few. You will see which phase costs you most, which openings serve you, and what you keep missing.</p></div></header>
        <div><button className="btn main big" onClick={() => go('library')}>Bring in games</button></div>
      </div>
    )
  }
  const phases = (['Opening', 'Middlegame', 'Endgame'] as const).map((name, i) => ({ name, value: data.phases[i] ?? null }))
  const measured = phases.filter((p) => p.value !== null)
  const worst = measured.length > 1 && data.reviewed >= ENOUGH ? measured.reduce((a, b) => (b.value! < a.value! ? b : a)) : null
  const moves = data.classes.reduce((n, [, c]) => n + c, 0)
  const counts = new Map(data.classes)
  const most = Math.max(1, ...counts.values())
  const habits = coach.habits.filter((h) => h.count > 0).slice(0, 8)
  const focus = focusOf(coach, (cure) => cure.puzzles)
  const facts = clockFacts(coach.clock)
  return (
    <div className="page">
      <header><div>
        <h1>{worst ? `Your ${worst.name.toLowerCase()} costs you the most` : 'Your play so far'}</h1>
        <p>From {data.reviewed} reviewed {data.reviewed === 1 ? 'game' : 'games'} of {data.games}. {data.reviewed < ENOUGH ? `Review ${ENOUGH} to see which phase costs you most.` : data.reviewed < 10 && 'Review more to make this reliable.'}</p>
      </div><Batch /></header>
      <div className="figures">
        {phases.map((p) => <div key={p.name}><span className="number">{p.value === null ? '–' : `${Math.round(p.value)}%`}</span><span className="quiet">{p.name} accuracy</span></div>)}
        <div><span className="number">{points(data.white) === null ? '–' : `${points(data.white)}%`}</span><span className="quiet">Score as White, {played(data.white)} games</span></div>
        <div><span className="number">{points(data.black) === null ? '–' : `${points(data.black)}%`}</span><span className="quiet">Score as Black, {played(data.black)} games</span></div>
      </div>
      {data.accuracy.length > 1 && (
        <section>
          <h2>Accuracy, game by game</h2>
          <Trend unit="%" points={data.accuracy.map((a) => ({ value: a.accuracy, label: a.playedAt ? new Date(a.playedAt * 1000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'No date', open: () => void openGame(a.gameId) }))} />
        </section>
      )}
      <div className="two">
        {habits.length > 0 && (
          <section>
            <h2>What your mistakes are about</h2>
            <p className="quiet">Each one’s share of what your mistakes cost you, in your last {coach.games === 1 ? 'reviewed game' : `${coach.games} reviewed games`}.{habits.some((h) => change(h) !== null) && ' Up and down compare the cost with the games before those.'}</p>
            <div className="bars habits">
              {habits.map((h) => (
                <div key={h.about}><span>{HABITS[h.about].name}</span><i className="track"><i style={{ width: `${(h.cost / habits[0]!.cost) * 100}%` }} /></i>
                  <span>{shareOf(coach, h) || '<1'}%{change(h) !== null && <small className={change(h)! < 0 ? 'better' : 'worse'}>{change(h)! < 0 ? `Down ${-change(h)!}%` : `Up ${change(h)}%`}</small>}</span></div>
              ))}
            </div>
            {focus && <button className="btn" style={{ marginTop: 16 }} onClick={() => practise('puzzles', { kind: 'puzzles', theme: HABITS[focus.about].puzzles })}>Work on {HABITS[focus.about].said}</button>}
          </section>
        )}
        {moves > 0 && (
          <section>
            <h2>How your moves are judged</h2>
            <div className="bars">
              {CLASS_ORDER.filter((c) => counts.get(c)).map((c) => (
                <div key={c}><span className="cls"><span className={`badge c-${c}`}>{CLASSES[c].symbol}</span>{CLASSES[c].label}</span>
                  <i className="track"><i style={{ width: `${(counts.get(c)! / most) * 100}%` }} /></i>
                  <span>{counts.get(c)} <span className="faint">{((counts.get(c)! / moves) * 100).toFixed(1)}%</span></span></div>
              ))}
            </div>
          </section>
        )}
      </div>
      {facts.length > 0 && (
        <section>
          <h2>How you use your time</h2>
          <div className="facts">{facts.map((f) => <div key={f.figure + f.text}><span className="number">{f.figure}</span><p>{f.text}</p></div>)}</div>
        </section>
      )}
      {data.openings.length > 0 && (
        <section>
          <h2>Openings</h2>
          <table className="stats">
            <thead><tr><th>Opening</th><th>You play</th><th>Games</th><th>Won</th><th>Drawn</th><th>Lost</th><th>Score</th><th>Accuracy</th></tr></thead>
            <tbody>
              {data.openings.slice(0, 14).map((o) => (
                <tr key={o.name + o.side}><td>{printed(o.name)}</td><td>{o.side === 'white' ? 'White' : 'Black'}</td><td>{o.games}</td><td>{o.record.wins}</td><td>{o.record.draws}</td><td>{o.record.losses}</td><td>{points(o.record)}%</td><td>{o.accuracy === null ? '–' : `${Math.round(o.accuracy)}%`}</td></tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
      {practice.history.length > 1 && (
        <section>
          <h2>Puzzle rating</h2>
          <Trend unit="" points={practice.history.map(([day, value]) => ({ value, label: new Date(day * 86_400_000).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }) }))} />
        </section>
      )}
    </div>
  )
}
