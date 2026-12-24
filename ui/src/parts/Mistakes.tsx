import { useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { asGood } from '../lib/judge'
import { playMove, viewOf } from '../lib/rules'
import { sounds, soundForMove } from '../lib/sound'
import { useStore } from '../lib/store'
import type { Card } from '../lib/types'
import { Dots } from './Dots'
import { PracticeTable } from './PracticeTable'

/** Short enough to finish in one sitting. */
const SESSION = 10

/** Positions from the player's own games where they went wrong, until they get them right. */
export function Mistakes({ onLeave }: { onLeave: () => void }) {
  const { tell } = useStore()
  const [cards, setCards] = useState<Card[] | null>(null)
  const [results, setResults] = useState<boolean[]>([])
  const [waiting, setWaiting] = useState(0)
  const [round, setRound] = useState(0)
  useEffect(() => {
    backend.cards('mistake', true).then((due) => { setWaiting(Math.max(0, due.length - SESSION)); setCards(due.slice(0, SESSION)) }, (e) => tell(message(e), true))
  }, [tell, round])
  if (!cards) return null
  const card = cards[results.length]
  if (!card) {
    return (
      <div className="page centred">
        <h1>{!cards.length ? 'Nothing to fix today' : waiting ? 'Good session' : 'Done for today'}</h1>
        <p className="lead-text">{cards.length ? `${results.filter(Boolean).length} of ${cards.length} right first time. The others come back tomorrow, and the rest after a longer gap.` : 'Review a game, and the moves that went wrong will wait for you here.'}</p>
        <div className="row">{waiting > 0 && <button className="btn main big" onClick={() => { setCards(null); setResults([]); setRound(round + 1) }}>Keep going, {waiting} more</button>}<button className={`btn big ${waiting ? '' : 'main'}`} onClick={onLeave}>Back to puzzles</button></div>
      </div>
    )
  }
  return <OneMistake key={card.id} card={card} results={results} total={cards.length} onLeave={onLeave} onDone={(ok) => setResults([...results, ok])} />
}

/** Turns a note such as "Allows Qxf7#." into a sentence about the move that was played. */
const asTold = (san: string, note: string) => note.startsWith('Winning chances fall')
  ? `In your game you played ${san}. ${note.replace('Winning chances fall', 'Your winning chances fell')}`
  : `In your game you played ${san}, which ${note.charAt(0).toLowerCase()}${note.slice(1)}`

function OneMistake({ card, results, total, onDone, onLeave }: { card: Card; results: boolean[]; total: number; onDone: (ok: boolean) => void; onLeave: () => void }) {
  const { tell, openGame } = useStore()
  const [state, setState] = useState<'yours' | 'checking' | 'right' | 'wrong'>('yours')
  const [first, setFirst] = useState<boolean | null>(null)
  const [fen, setFen] = useState(card.fen)
  const [tried, setTried] = useState('')
  const view = viewOf(fen, card.chess960)
  const finish = (ok: boolean) => {
    ;(ok ? sounds.right : sounds.wrong)()
    setState(ok ? 'right' : 'wrong')
    if (first !== null) return
    setFirst(ok)
    backend.answerCard(card.id, ok).catch((e) => tell(message(e), true))
  }
  const play = async (uci: string) => {
    const next = playMove(card.fen, uci, card.chess960)
    if (!next) return
    soundForMove(next.played)
    setTried(next.played.san)
    if (uci === card.answerUci) { setFen(next.view.fen); return finish(true) }
    if (card.winBefore === null) return finish(false)
    setState('checking')
    try {
      const ok = await asGood(card.fen, uci, card.winBefore, card.chess960)
      if (ok) setFen(next.view.fen)
      finish(ok)
    } catch (e) {
      tell(message(e), true)
      setState('yours')
    }
  }
  const reveal = () => {
    finish(false)
    setFen(playMove(card.fen, card.answerUci, card.chess960)?.view.fen ?? card.fen)
    setState('right')
    setTried(card.answerSan)
  }
  const last = card.line.at(-1)
  const [title, text] = {
    yours: ['Find a better move', asTold(card.playedSan!, card.note)],
    checking: [`Checking ${tried}…`, 'Comparing it with the best move.'],
    right: [first ? `${tried} is right` : `The move is ${tried}`, tried !== card.answerSan ? `Just as good as ${card.answerSan}.` : card.idea || (first ? 'Exactly the move the engine prefers.' : 'It keeps your chances where they were.')],
    wrong: [`${tried} is not it`, 'It still gives too much away.'],
  }[state] as [string, string]
  return (
    <PracticeTable fen={fen} moves={view.moves} side={card.side} live={state === 'yours' || state === 'wrong'} check={view.check}
      last={last && fen === card.fen ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null} onMove={(u) => void play(u)}
      footer={state === 'right'
        ? <><button className="btn main big grow" autoFocus onClick={() => onDone(first === true)}>{results.length + 1 < total ? 'Next' : 'Finish'}</button>
            {card.gameId !== null && <button className="btn big" onClick={() => void openGame(card.gameId!)}>Open the game</button>}</>
        : <button className="btn grow" disabled={state === 'checking'} onClick={reveal}>Show the answer</button>}
    >
      <TaskTop name="Your mistakes" onLeave={onLeave} />
      <Dots results={results} total={total} />
      <h1 className={`task-title ${state}`} aria-live="polite">{title}</h1>
      <p className="lead-text">{text}</p>
    </PracticeTable>
  )
}

export const TaskTop = ({ name, leave = 'Finish', onLeave }: { name: string; leave?: string; onLeave: () => void }) => (
  <div className="row task-top"><h3 className="grow quiet">{name}</h3><button className="btn plain" onClick={onLeave}>{leave}</button></div>
)
