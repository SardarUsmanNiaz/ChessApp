import { Check } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { printed } from '../lib/classes'
import { change, focusOf, HABITS, improved, shareOf, weekHeadline } from '../lib/coach'
import { LESSONS, nextLesson } from '../lib/lessons'
import { calendar, planFor, type Task } from '../lib/plan'
import { useStore } from '../lib/store'
import type { Best, CardCounts, Coach, GameRow as Row, Practice } from '../lib/types'
import { Accounts } from '../parts/Accounts'
import { Diagram } from '../parts/Diagram'
import { finalOf, GameRow, Outcome, outcomeOf, rivalOf, when } from '../parts/GameRow'
import { Intake } from '../parts/Intake'
import { Grain } from '../parts/Logo'
import { Ring } from '../parts/Ring'
import { Teaser } from '../parts/Teaser'
import { UpdateStrip } from '../parts/Update'

// Morphy's finish in the Paris opera house, 1858, after the bishop takes on d7.
const OPERA = { fen: '4kb1r/p2B1ppp/4qn2/4p1B1/4P3/1Q6/PPP2PPP/2KR4 b k - 0 15', moves: ['f6d7', 'b3b8', 'd7b8', 'd1d8'] }

function greeting() {
  const hour = new Date().getHours()
  return hour < 5 ? 'Still up?' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
}

export function Home() {
  const { go, tell, practise, libraryVersion } = useStore()
  const [games, setGames] = useState<Row[] | null>(null)
  const load = useCallback(() => {
    backend.games({ limit: 12, offset: 0 }).then((p) => setGames(p.games), (e) => { setGames([]); tell(message(e), true) })
  }, [tell])
  useEffect(load, [load, libraryVersion])
  if (!games) return null
  if (games.length) return <Today games={games} />
  return (
    <div className="page welcome">
      <UpdateStrip />
      <div className="pitch">
        <h1>Your own games are the best teacher</h1>
        <p className="lead-text">Bring in the games you have already played and find out what is really costing you points. Only your public username is needed.</p>
        <Accounts />
        <h3>Or start with one game</h3>
        <Intake rows={3} />
        <div className="row wrap">
          <span className="quiet">Nothing to bring in yet?</span>
          <button className="btn" onClick={() => go('play')}>Play a bot</button>
          <button className="btn" onClick={() => go('learn')}>Take a lesson</button>
        </div>
      </div>
      <Teaser {...OPERA} title="Paris, 1858. Morphy, as White, saw mate in two. Can you?" solved="Just as Morphy played it." onNext={() => practise('puzzles', { kind: 'puzzles', theme: null })} />
    </div>
  )
}

function Today({ games }: { games: Row[] }) {
  const { go, tell, openGame, practise, leaving, libraryVersion, syncing } = useStore()
  const [data, setData] = useState<{ practice: Practice; mistakes: CardCounts; openings: CardCounts; bests: Best[]; coach: Coach } | null>(null)
  useEffect(() => {
    Promise.all([backend.practice(), backend.cardCounts('mistake'), backend.cardCounts('opening'), backend.bests(), backend.coach()])
      .then(([practice, mistakes, openings, bests, coach]) => setData({ practice, mistakes, openings, bests, coach }), (e) => tell(message(e), true))
  }, [tell, libraryVersion])
  if (!data) return null
  const { practice, mistakes, openings, bests, coach } = data
  // The day is built around what costs this player the most.
  const costly = focusOf(coach)
  const weak = focusOf(coach, (cure) => cure.puzzles)
  const theme = weak && HABITS[weak.about].puzzles
  const focus = weak && { name: HABITS[weak.about].said, done: practice.themesToday.find(([id]) => id === theme)?.[1] ?? 0 }
  const taken = new Set(LESSONS.filter((l) => bests.some((b) => b.mode === `lesson:${l.id}`)).map((l) => l.id))
  const lesson = nextLesson(taken, costly && HABITS[costly.about].lesson)
  const plan = planFor({ focus, today: practice.today, mistakes, openings, bests, lesson })
  const start: Record<Task['id'], () => void> = {
    mistakes: () => practise('puzzles', { kind: 'mistakes' }),
    openings: () => practise('openings', { kind: 'due' }),
    focus: () => practise('puzzles', { kind: 'puzzles', theme }),
    puzzles: () => practise('puzzles', { kind: 'puzzles', theme: null }),
    lesson: () => (lesson ? practise('learn', { kind: 'lesson', id: lesson.id }) : go('learn')),
  }
  const step = plan.find((t) => t.done < t.of)
  const share = plan.reduce((sum, t) => sum + t.done / t.of, 0)

  // The most useful game to look at: the latest loss that has not been reviewed, or the latest game.
  const shown = games.filter((g) => !leaving.includes(`game ${g.id}`))
  const unseen = shown.filter((g) => !g.accuracy)
  const next = unseen.find((g) => outcomeOf(g) === 'loss') ?? unseen[0] ?? shown[0]
  const end = next && finalOf(next)
  return (
    <div className="page home">
      <header>
        <div><h1>{greeting()}</h1><p>{Object.keys(syncing).length ? 'Looking for new games…' : step ? 'Here is what would help you most today.' : 'Everything on your list is done. Enjoy a game.'}</p></div>
        {practice.streak > 0 && <span className="streak"><Grain size={20} />{practice.streak} {practice.streak === 1 ? 'day' : 'days in a row'}</span>}
      </header>
      <UpdateStrip />
      <div className="today">
        {next && end && (
          <section className="hero">
            <Diagram fen={end.fen} side={next.userColor ?? 'white'} last={end.last || null} />
            <div>
              <div className="row"><Outcome row={next} /><span className="quiet">{when(next.game.playedAt)}</span></div>
              <h2>{next.accuracy ? 'Another look at' : outcomeOf(next) === 'loss' ? 'What went wrong against' : 'Your game against'} {rivalOf(next)}{next.accuracy ? '' : outcomeOf(next) === 'loss' ? '?' : ''}</h2>
              <p className="quiet">{printed(next.opening ?? 'Unnamed opening')}, {Math.ceil(next.plies / 2)} moves</p>
              <button className="btn main big" onClick={() => void openGame(next.id, true)}>{next.accuracy ? 'Open the review' : 'Review this game'}</button>
            </div>
          </section>
        )}
        <section className="plan">
          <div className="row"><h2 className="grow">Today’s training</h2><Ring part={share} whole={plan.length} size={46}>{share >= plan.length ? <Check size={18} /> : null}</Ring></div>
          <ul>
            {plan.map((t) => {
              const done = t.done >= t.of
              return (
                <li key={t.id}><button className={done ? 'done' : t === step ? 'now' : ''} onClick={start[t.id]}>
                  <i className="tick">{done && <Check size={14} />}</i><span>{t.title}</span><small>{t.of > 1 ? `${t.done} of ${t.of}` : done ? 'Done' : 'One lesson'}</small>
                </button></li>
              )
            })}
          </ul>
          {step && <button className="btn main" onClick={start[step.id]}>{share ? 'Carry on' : 'Begin'}</button>}
        </section>
      </div>
      <WeekStrip coach={coach} done={taken} />
      <div className="home-rest">
        <section>
          <div className="section-top"><h2>Latest games</h2><button className="btn plain" onClick={() => go('library')}>All games</button></div>
          <div className="games">{shown.slice(0, 7).map((g) => <GameRow key={g.id} row={g} compact />)}</div>
        </section>
        <div className="side-stack">
          <section><div className="section-top"><h2>Look at any game</h2></div><Intake rows={3} /></section>
          <section><h2>Your practice</h2><Calendar practice={practice} /></section>
        </div>
      </div>
    </div>
  )
}

/** The last seven days: how they went, what got better, and what still costs the most. */
function WeekStrip({ coach, done }: { coach: Coach; done: Set<string> }) {
  const { go, practise } = useStore()
  const { week } = coach
  const better = improved(coach)
  const worst = focusOf(coach)
  const title = weekHeadline(week) ?? (worst || better ? `Your last ${coach.games} reviewed games` : null)
  if (!title) return null
  const { wins, draws, losses } = week.record
  const cure = worst && HABITS[worst.about]
  const study = cure && !cure.puzzles && !done.has(cure.lesson!) ? cure.lesson : null
  const work = () => (study ? practise('learn', { kind: 'lesson', id: study }) : practise('puzzles', { kind: 'puzzles', theme: cure!.puzzles }))
  return (
    <section className="week">
      <div>
        <h2>{title}</h2>
        {week.games > 0 && <p>{wins} won, {draws} drawn, {losses} lost in the last seven days.{week.practised > 0 && ` You practised on ${week.practised === 7 ? 'all of them' : `${week.practised} of them`}.`}</p>}
        <button className="btn plain" onClick={() => go('insights')}>See all insights</button>
      </div>
      {better && <div><h3>Getting better: {HABITS[better.about].said}</h3><p>{better.count ? `Costs you ${-change(better)!}% less than in the games before.` : `None in your last ${coach.games} reviewed games.`}</p></div>}
      {worst && cure && (
        <div><h3>Costs you the most: {cure.said}</h3><p>{worst.count} times in your last {coach.games} reviewed games, and {shareOf(coach, worst)}% of what your mistakes cost you.</p>
          <button className="btn" onClick={work}>{study ? 'Take the lesson' : cure.puzzles ? `Work on ${cure.said}` : 'Solve puzzles'}</button></div>
      )}
    </section>
  )
}

const WEEKS = 20
function Calendar({ practice }: { practice: Practice }) {
  const weeks = calendar(practice.activity, backend.today(), WEEKS)
  const total = weeks.flat().reduce((n, d) => n + (d.count ? 1 : 0), 0)
  const name = (day: number) => new Date(day * 86_400_000).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  return (
    <>
      <div className="calendar" role="img" aria-label={`Practised on ${total} days in the last ${WEEKS} weeks`}>
        {weeks.map((week) => <span key={week[0]!.day}>{week.map((d) => <i key={d.day} className={d.ahead ? 'ahead' : `l${d.count === 0 ? 0 : d.count < 5 ? 1 : d.count < 15 ? 2 : 3}`} title={d.ahead ? undefined : `${name(d.day)}: ${d.count ? `${d.count} exercises` : 'nothing'}`} />)}</span>)}
      </div>
      <small className="quiet">{total ? `${total} ${total === 1 ? 'day' : 'days'} of practice in ${WEEKS} weeks` : 'Every day you practise lays a grain on the board.'}</small>
    </>
  )
}
