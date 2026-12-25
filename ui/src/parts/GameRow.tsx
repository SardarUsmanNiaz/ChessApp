import { Trash2 } from 'lucide-react'
import { memo, useMemo } from 'react'
import { printed } from '../lib/classes'
import { readPgn } from '../lib/rules'
import { useStore } from '../lib/store'
import { endOf } from '../lib/tree'
import type { GameRow as Row } from '../lib/types'
import { Diagram } from './Diagram'

const SITES = { chesscom: 'Chess.com', lichess: 'Lichess', pgn: 'PGN file', bot: 'Against a bot' }

export function when(seconds: number) {
  if (!seconds) return 'No date'
  const days = Math.floor((Date.now() / 1000 - seconds) / 86_400)
  if (days < 1 && new Date(seconds * 1000).getDate() === new Date().getDate()) return 'Today'
  if (days < 2) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  const date = new Date(seconds * 1000)
  return date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })
}

export function outcomeOf({ game, userColor }: Row): 'win' | 'loss' | 'draw' | 'none' {
  if (game.result === '1/2-1/2') return 'draw'
  if (!userColor || game.result === '*') return 'none'
  return (game.result === '1-0') === (userColor === 'white') ? 'win' : 'loss'
}

const finals = new Map<number, { fen: string; last: string }>()
/** The position a game ended in, with its last move. */
export function finalOf({ id, game }: Row) {
  let end = finals.get(id)
  if (!end) {
    const tree = readPgn(game.pgn)[0][0]
    const node = tree && tree.nodes[endOf(tree, 0)]
    end = { fen: node?.fen ?? '8/8/8/8/8/8/8/8 w - - 0 1', last: node?.uci ?? '' }
    finals.set(id, end)
  }
  return end
}

const LABELS = { win: 'Won', loss: 'Lost', draw: 'Draw', none: '' }
export const rivalOf = ({ game, userColor }: Row) => (userColor === 'black' ? game.white : game.black)

/** How the user did, as a word on a colour. */
export function Outcome({ row }: { row: Row }) {
  const outcome = outcomeOf(row)
  return <span className={`result ${outcome}`}>{LABELS[outcome] || (row.game.result === '*' ? 'Open' : row.game.result)}</span>
}

export const GameRow = memo(function GameRow({ row, onDelete, compact = false }: { row: Row; onDelete?: () => void; compact?: boolean }) {
  const openGame = useStore((s) => s.openGame)
  const { game, userColor, accuracy } = row
  const { fen, last } = useMemo(() => finalOf(row), [row])
  const mine = accuracy && userColor ? accuracy[userColor === 'white' ? 0 : 1] : null
  const name = (side: 'white' | 'black') => {
    const rating = side === 'white' ? game.whiteRating : game.blackRating
    return <span className={userColor === side ? 'me' : ''}><i className={`swatch ${side}`} />{game[side]}{rating && <small>{rating}</small>}</span>
  }
  const open = () => void openGame(row.id)
  return (
    <div className={`game ${compact ? 'compact' : ''}`} role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}>
      <Diagram fen={fen} side={userColor ?? 'white'} last={last || null} />
      <span className="names">{name('white')}{name('black')}</span>
      <Outcome row={row} />
      {!compact && <>
        <span className="cut opening-name">{printed(row.opening ?? 'Unnamed opening')}<small>{SITES[game.source]}{game.speed && `, ${game.speed}`}, {Math.ceil(row.plies / 2)} moves</small></span>
        <span className="score">{accuracy ? (mine != null ? <><strong>{Math.round(mine)}%</strong><small>accuracy</small></> : <small>Reviewed</small>) : <small className="faint">Not reviewed</small>}</span>
        <small className="when">{when(game.playedAt)}</small>
        {onDelete ? <button className="icon-btn" title="Delete game" onClick={(e) => { e.stopPropagation(); onDelete() }}><Trash2 size={16} /></button> : <span />}
      </>}
    </div>
  )
})
