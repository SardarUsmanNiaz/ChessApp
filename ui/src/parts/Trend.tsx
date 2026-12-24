import { useEffect, useRef, useState } from 'react'

interface Point { value: number; label: string; open?: () => void }
const HEIGHT = 190
const PAD = { left: 44, right: 16, top: 14, bottom: 26 }

/** One measure over time, with its running average once there is enough to average. */
export function Trend({ points, unit }: { points: Point[]; unit: string }) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const watcher = new ResizeObserver(([e]) => setWidth(e!.contentRect.width))
    watcher.observe(box.current!)
    return () => watcher.disconnect()
  }, [])
  const values = points.map((p) => p.value)
  const spread = Math.max(...values) - Math.min(...values)
  const step = [5, 10, 20, 50, 100, 200, 500].find((s) => spread / s <= 4) ?? 1000
  const low = Math.floor(Math.min(...values) / step) * step
  const high = Math.max(low + step, Math.ceil(Math.max(...values) / step) * step)
  const x = (i: number) => PAD.left + (points.length === 1 ? 0.5 : i / (points.length - 1)) * (width - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + (1 - (v - low) / (high - low)) * (HEIGHT - PAD.top - PAD.bottom)
  const window = 10
  const averaged = points.length >= window * 2
  const trend = averaged ? values.map((_, i) => { const w = values.slice(Math.max(0, i - window + 1), i + 1); return w.reduce((a, b) => a + b, 0) / w.length }) : values
  const path = trend.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('')
  const at = (e: React.PointerEvent) => {
    const left = e.clientX - box.current!.getBoundingClientRect().left
    return Math.max(0, Math.min(points.length - 1, Math.round(((left - PAD.left) / (width - PAD.left - PAD.right)) * (points.length - 1))))
  }
  const ticks = Array.from({ length: Math.round((high - low) / step) + 1 }, (_, i) => low + i * step)
  const shown = hover === null ? null : points[hover]
  return (
    <div className="trend" ref={box} style={{ height: HEIGHT }}>
      <svg width={width} height={HEIGHT} role="img" aria-label={`${points.length} values, latest ${Math.round(values.at(-1)!)}${unit}`}
        onPointerMove={(e) => setHover(at(e))} onPointerLeave={() => setHover(null)} onClick={(e) => points[at(e as unknown as React.PointerEvent)]!.open?.()} style={{ cursor: points[0]!.open ? 'pointer' : 'default' }}>
        {ticks.map((t) => <g key={t}><line className="grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} /><text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">{t}{unit}</text></g>)}
        <text x={PAD.left} y={HEIGHT - 6}>{points[0]!.label}</text>
        <text x={width - PAD.right} y={HEIGHT - 6} textAnchor="end">{points.at(-1)!.label}</text>
        {hover !== null && <line className="grid strong" x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={HEIGHT - PAD.bottom} />}
        {averaged && values.map((v, i) => <circle key={i} className="dot" cx={x(i)} cy={y(v)} r={2.5} />)}
        <path className="line-mark" d={path} />
        {!averaged && points.length <= 30 && values.map((v, i) => <circle key={i} className="end" cx={x(i)} cy={y(v)} r={4} />)}
        {hover !== null && <circle className="end" cx={x(hover)} cy={y(values[hover]!)} r={5} />}
      </svg>
      {shown && <div className="tip" style={{ left: Math.max(70, Math.min(width - 70, x(hover!))), top: y(shown.value) - 40 }}><strong>{Math.round(shown.value)}{unit}</strong> {shown.label}</div>}
      {averaged && <p className="faint" style={{ fontSize: 12.5 }}>Dots are single games. The line is the average of the last {window}.</p>}
    </div>
  )
}
