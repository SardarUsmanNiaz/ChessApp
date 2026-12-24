import type { ReactNode } from 'react'

/** Progress as a circle, with something in the middle. */
export function Ring({ part, whole, size = 64, children }: { part: number; whole: number; size?: number; children?: ReactNode }) {
  const share = whole ? Math.min(1, part / whole) : 0
  return (
    <span className={`ring-meter ${share >= 1 ? 'full' : ''}`} style={{ width: size, height: size }} role="meter" aria-valuemin={0} aria-valuemax={whole} aria-valuenow={part}>
      <svg viewBox="0 0 40 40">
        <circle cx="20" cy="20" r="17" />
        {share > 0 && <circle className="part" cx="20" cy="20" r="17" pathLength="100" strokeDasharray={`${share * 100} 100`} transform="rotate(-90 20 20)" />}
      </svg>
      <span>{children}</span>
    </span>
  )
}
