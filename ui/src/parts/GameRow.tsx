import { Trash2 } from 'lucide-react'
import { useStore } from '../lib/store'
import type { GameRow as Row } from '../lib/types'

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

export function GameRow({ row, onDelete }: { row: Row; onDelete?: () => void }) {
  const openGame = useStore((s) => s.openGame)
  const { game, userColor, accuracy } = row
  const outcome = outcomeOf(row)
  const sign = { win: '+', loss: '−', draw: '=', none: '·' }[outcome]
  const mine = accuracy && userColor ? accuracy[userColor === 'white' ? 0 : 1] : null
  const name = (player: string, rating: number | null) => `${player}${rating ? ` (${rating})` : ''}`
  const open = () => void openGame(row.id)
  return (
    <div className="game" role="button" tabIndex={0} onClick={open} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && open()}>
      <span className={`result ${outcome}`} title={{ win: 'You won', loss: 'You lost', draw: 'Draw', none: game.result }[outcome]}>{sign}</span>
      <span className="grow">
        <span className="names cut" style={{ color: 'var(--ink)', fontSize: 14 }}>{name(game.white, game.whiteRating)} – {name(game.black, game.blackRating)}</span>
        <small>{SITES[game.source]}{game.speed && `, ${game.speed}`}</small>
      </span>
      <span className="cut">{row.opening ?? 'Unnamed opening'}</span>
      <span>{accuracy ? (mine != null ? `${Math.round(mine)}%` : 'Reviewed') : <span className="faint">Not reviewed</span>}</span>
      <small className="when">{when(game.playedAt)}</small>
      {onDelete ? <button className="icon-btn" title="Delete game" onClick={(e) => { e.stopPropagation(); onDelete() }}><Trash2 size={16} /></button> : <span />}
    </div>
  )
}
