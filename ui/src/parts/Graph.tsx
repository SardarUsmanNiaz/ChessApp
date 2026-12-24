import { useState } from 'react'
import { CLASSES, scoreText, winChance } from '../lib/classes'
import type { Review } from '../lib/types'

/** White's winning chances through the game. `index` is the position shown, 0 being the start. */
export function Graph({ review, index, onPick }: { review: Review; index: number; onPick: (index: number) => void }) {
  const [hover, setHover] = useState<number | null>(null)
  const last = Math.max(1, review.scores.length - 1)
  const chances = review.scores.map(winChance)
  const points = chances.map((c, i) => `${(i / last) * 100},${100 - c}`)
  const pick = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return Math.round(Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)) * last)
  }
  const label = (i: number) => {
    const move = review.moves[i - 1]
    if (!move) return `Start, ${scoreText(review.scores[i]!)}`
    return `${Math.ceil(i / 2)}${i % 2 ? '.' : '...'} ${move.san}, ${scoreText(review.scores[i]!)}, ${CLASSES[move.class].label.toLowerCase()}`
  }
  const left = (i: number) => `calc(14px + (100% - 28px) * ${i / last})`
  return (
    <div className="graph">
      <svg
        viewBox="0 0 100 100" preserveAspectRatio="none" role="img"
        aria-label={`Winning chances through the game. ${review.summary}`}
        onPointerMove={(e) => { const i = pick(e); setHover(i); if (e.buttons === 1) onPick(i) }}
        onPointerDown={(e) => onPick(pick(e))}
        onPointerLeave={() => setHover(null)}
      >
        <polygon className="area" points={`0,100 ${points.join(' ')} 100,100`} />
        <line className="mid" x1="0" x2="100" y1="50" y2="50" />
        {hover !== null && <line className="cross" x1={(hover / last) * 100} x2={(hover / last) * 100} y1="0" y2="100" />}
        <line className="now" x1={(index / last) * 100} x2={(index / last) * 100} y1="0" y2="100" />
      </svg>
      {review.keyMoments.map((m) => (
        <i key={m} className={`pin c-${review.moves[m]!.class}`} style={{ left: left(m + 1), top: 12 + 86 * (1 - chances[m + 1]! / 100) }} />
      ))}
      {hover !== null && <div className="tip" style={{ left: `clamp(110px, ${left(hover)}, calc(100% - 110px))` }}>{label(hover)}</div>}
    </div>
  )
}
