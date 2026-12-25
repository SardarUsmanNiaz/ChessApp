import type { ReactNode } from 'react'
import { placement } from '../board/pieces'
import { header } from '../lib/tree'
import type { GameTree, Side } from '../lib/types'

const START = { P: 8, N: 2, B: 2, R: 2, Q: 1 } as const
const WORTH = { P: 1, N: 3, B: 3, R: 5, Q: 9 } as const
type Kind = keyof typeof START
const KINDS = Object.keys(START).reverse() as Kind[]

export function clockText(seconds: number) {
  const whole = Math.max(0, seconds)
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, Math.floor(whole % 60)]
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return whole < 20 && whole > 0 ? `0:${String(s).padStart(2, '0')}.${Math.floor((whole * 10) % 10)}` : `${m}:${String(s).padStart(2, '0')}`
}

/** What a side has captured, after equal trades cancel out. */
function captured(fen: string, side: Side) {
  const counts: Record<string, number> = {}
  for (const kind of placement(fen).values()) counts[kind] = (counts[kind] ?? 0) + 1
  const [us, them] = side === 'white' ? ['w', 'b'] : ['b', 'w']
  const ahead = KINDS.map((k) => [k, (counts[us + k] ?? 0) - (counts[them + k] ?? 0)] as const)
  const lead = ahead.reduce((sum, [k, n]) => sum + n * WORTH[k], 0)
  return { icons: ahead.flatMap(([k, n]) => Array<string>(Math.max(0, n)).fill(them + k)), lead }
}

interface Props { name: string; rating?: string | null; side: Side; fen: string; pieceSet: string; clock?: number | null; running?: boolean; note?: string; face?: ReactNode }

export function PlayerBar({ name, rating, side, fen, pieceSet, clock, running, note, face }: Props) {
  const { icons, lead } = captured(fen, side)
  return (
    <div className="player">
      <i className={`swatch ${side}`} aria-label={side} />
      {face && <span className="mini">{face}</span>}
      <span className="name">{name}</span>
      {rating && <span className="rating">{rating}</span>}
      <span className="taken">
        {icons.map((k, i) => <img key={i} src={`/pieces/${pieceSet}/${k}.svg`} alt="" />)}
        {lead > 0 && <span>+{lead}</span>}
      </span>
      {note && <span className="quiet">{note}</span>}
      {clock != null && <span className={`clock ${running ? 'on' : ''} ${running && clock < 20 ? 'low' : ''}`}>{clockText(clock)}</span>}
    </div>
  )
}

export const playerOf = (tree: GameTree, side: Side) => {
  const key = side === 'white' ? 'White' : 'Black'
  const clean = (v?: string) => (v && !v.startsWith('?') ? v : null)
  return { name: clean(header(tree, key)) ?? (side === 'white' ? 'White' : 'Black'), rating: clean(header(tree, `${key}Elo`)) }
}
