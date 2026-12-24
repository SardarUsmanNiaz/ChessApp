import { memo } from 'react'
import { placement } from '../board/pieces'
import { arrowPoints, DARK, placeOf } from '../board/shapes'
import { useStore } from '../lib/store'
import type { Side } from '../lib/types'

/** A small picture of a position. Light enough to show dozens at once. */
export const Diagram = memo(function Diagram({ fen, side = 'white', last, arrow, className = '' }: {
  fen: string; side?: Side; last?: string | null; arrow?: { from: string; to: string }; className?: string
}) {
  const set = useStore((s) => s.settings.pieces)
  const white = side === 'white'
  const place = (square: string) => placeOf(square, white)
  return (
    <svg className={`diagram ${className}`} viewBox="0 0 8 8" aria-hidden="true">
      <path className="dark" d={DARK} shapeRendering="crispEdges" />
      {last && [last.slice(0, 2), last.slice(2, 4)].map((s) => <rect key={s} className="last" width="1" height="1" {...place(s)} />)}
      {[...placement(fen)].map(([square, kind]) => <image key={square} href={`/pieces/${set}/${kind}.svg`} width="1" height="1" {...place(square)} />)}
      {arrow && <polygon className="arrow best" points={arrowPoints(place(arrow.from), place(arrow.to))} />}
    </svg>
  )
})
