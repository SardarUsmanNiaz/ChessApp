// Geometry shared by the playing board and the small pictures of one. One unit is one square.
export const FILES = 'abcdefgh'
/** All dark squares as one path. */
export const DARK = Array.from({ length: 64 }, (_, i) => [i % 8, i >> 3] as const).filter(([x, y]) => (x + y) % 2).map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')

export function placeOf(square: string, whiteBelow: boolean) {
  const file = FILES.indexOf(square[0]!)
  const rank = Number(square[1]) - 1
  return { x: whiteBelow ? file : 7 - file, y: whiteBelow ? 7 - rank : rank }
}

interface Spot { x: number; y: number }
export function arrowPoints(a: Spot, b: Spot): string {
  const length = Math.hypot(b.x - a.x, b.y - a.y)
  const [dx, dy] = [(b.x - a.x) / length, (b.y - a.y) / length]
  const tip = { x: b.x + 0.5 - dx * 0.12, y: b.y + 0.5 - dy * 0.12 }
  const head = Math.min(0.42, length * 0.36)
  const neck = { x: tip.x - dx * head, y: tip.y - dy * head }
  const tail = Math.min(0.3, length * 0.15)
  const points = [[a.x + 0.5 + dx * tail, a.y + 0.5 + dy * tail, 0.09], [neck.x, neck.y, 0.09], [neck.x, neck.y, 0.24]] as const
  const left = points.map(([x, y, w]) => `${x - dy * w},${y + dx * w}`)
  const right = points.map(([x, y, w]) => `${x + dy * w},${y - dx * w}`).reverse()
  return [...left, `${tip.x},${tip.y}`, ...right].join(' ')
}
