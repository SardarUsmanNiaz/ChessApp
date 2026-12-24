import { scoreText, winChance } from '../lib/classes'
import type { Score, Side } from '../lib/types'

/** The evaluation gauge along the board's edge. Ivory rises as White does better. */
export function Rim({ score, orientation, height }: { score: Score | null; orientation: Side; height?: string }) {
  const share = score ? winChance(score) / 100 : 0.5
  const text = score ? scoreText(score).replace(/^[+−-]/, '') : ''
  const whiteAhead = share >= 0.5
  const atBottom = whiteAhead === (orientation === 'white')
  return (
    <div className={`rim ${orientation === 'black' ? 'turned' : ''}`} style={{ height: height ?? '100%' }} role="meter" aria-label="Evaluation" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)} aria-valuetext={score ? scoreText(score) : 'Not evaluated'}>
      <div className="fill" style={{ transform: `scaleY(${share})` }} />
      <span className={`value ${atBottom ? 'low' : 'high'} ${whiteAhead ? 'on-ivory' : 'on-ebony'}`}>{text}</span>
    </div>
  )
}
