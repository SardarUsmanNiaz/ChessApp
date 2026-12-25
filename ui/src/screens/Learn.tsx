import { Check, Eye, Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { BOTS, CLOCKS } from '../lib/bots'
import { DRILLS, type Drill } from '../lib/drills'
import { COURSES, LESSONS, nextLesson, type Lesson } from '../lib/lessons'
import type { MatchSetup } from '../lib/match'
import { useStore } from '../lib/store'
import { newTree } from '../lib/tree'
import type { Best } from '../lib/types'
import { Diagram } from '../parts/Diagram'
import { Ring } from '../parts/Ring'
import { LessonPlayer, stepStart } from './Lesson'
import { Match } from './Match'
import { Vision, VISIONS } from './Vision'

export const drillMatch = (drill: Drill): MatchSetup => ({
  bot: { ...BOTS.at(-1)! }, side: drill.side, tree: newTree(drill.fen), clock: CLOCKS[0]!, started: Date.now(), drill,
})

export function Learn() {
  const session = useStore((s) => s.sessions.learn)
  const setSession = useStore((s) => s.setSession)
  const leave = () => setSession('learn', null)
  if (session?.kind === 'lesson') return <LessonPlayer key={session.id} id={session.id} onLeave={leave} />
  if (session?.kind === 'vision') return <Vision key={session.mode} mode={session.mode} onLeave={leave} />
  if (session?.kind === 'drill') {
    const { match } = session
    return <Match key={match.started} match={match} onLeave={leave} onAgain={() => setSession('learn', { kind: 'drill', match: drillMatch(match.drill!) })} />
  }
  return <Hub />
}

/** The most telling position of a lesson: the first one with something to find. */
const pictureOf = (lesson: Lesson) => {
  const step = lesson.steps.find((s) => s.line) ?? lesson.steps[0]!
  const { fen, last } = stepStart(step)
  return { fen, last, side: fen.split(' ')[1] === 'w' ? 'white' as const : 'black' as const }
}

const Stars = ({ won }: { won: number }) => <span className="stars small" role="img" aria-label={`${won} of 3 stars`}>{[1, 2, 3].map((n) => <Star key={n} size={13} className={n <= won ? 'won' : ''} />)}</span>

function Hub() {
  const { tell, setSession } = useStore()
  const [bests, setBests] = useState<Map<string, Best> | null>(null)
  useEffect(() => { backend.bests().then((all) => setBests(new Map(all.map((b) => [b.mode, b]))), (e) => tell(message(e), true)) }, [tell])
  if (!bests) return null
  const starsOf = (l: Lesson) => bests.get(`lesson:${l.id}`)?.best ?? 0
  const done = new Set(LESSONS.filter(starsOf).map((l) => l.id))
  const next = nextLesson(done)
  const open = (id: string) => setSession('learn', { kind: 'lesson', id })
  const solved = DRILLS.filter((d) => bests.has(`drill:${d.id}`)).length
  return (
    <div className="page">
      <header>
        <div><h1>Learn</h1><p>Short lessons you play instead of read. Each one takes a few minutes.</p></div>
        <div className="stand"><Ring part={done.size} whole={LESSONS.length}>{done.size}</Ring><span className="quiet">of {LESSONS.length}<br />lessons done</span></div>
      </header>
      <div className={next ? 'lead-row' : ''}>
        {next && (
          <button className="feature" onClick={() => open(next.id)}>
            <Diagram {...pictureOf(next)} />
            <span className="feature-text"><p>{COURSES.find((c) => c.lessons.includes(next))!.name}</p><h2>{next.name}</h2><p>{next.about}</p><span className="btn main big">{done.size ? 'Next lesson' : 'Start the first lesson'}</span></span>
          </button>
        )}
        <div className="feature upright">
          <h2><Eye size={20} />Board vision</h2>
          <p>Short exercises for the eye. Most games are lost by not seeing something.</p>
          <div className="modes square">{VISIONS.map((v) => {
            const best = bests.get(`vision:${v.mode}`)
            return <button key={v.mode} className="mode" title={v.about} onClick={() => setSession('learn', { kind: 'vision', mode: v.mode })}><strong>{v.name}</strong><small>{best ? `Best ${best.best}` : 'No score yet'}</small></button>
          })}</div>
        </div>
      </div>
      {COURSES.map((c) => (
        <section key={c.id}>
          <div className="section-top"><h2>{c.name}</h2><p>{c.about}</p></div>
          <div className="tiles">
            {c.lessons.map((l) => (
              <button key={l.id} className="tile" onClick={() => open(l.id)}>
                <Diagram {...pictureOf(l)} />
                <strong>{l.name}</strong>
                {done.has(l.id) ? <Stars won={starsOf(l)} /> : <small>{l.about}</small>}
              </button>
            ))}
          </div>
        </section>
      ))}
      <section>
        <div className="section-top"><h2>Play out an ending</h2><p>Against perfect defence. If you let the result slip, you are told straight away. {solved ? `${solved} of ${DRILLS.length} done.` : ''}</p></div>
        <div className="tiles">
          {DRILLS.map((d) => (
            <button key={d.id} className="tile" title={d.lesson} onClick={() => setSession('learn', { kind: 'drill', match: drillMatch(d) })}>
              <Diagram fen={d.fen} side={d.side} />
              <strong>{d.name}</strong>
              <small className="goal">{bests.has(`drill:${d.id}`) && <Check size={14} />}{d.goal === 'win' ? 'Win it' : 'Hold the draw'}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  )
}
