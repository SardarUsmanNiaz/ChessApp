export interface Piece { id: number; kind: string; square: string }

let nextId = 1

export function placement(fen: string): Map<string, string> {
  const found = new Map<string, string>()
  fen.split(' ')[0]!.split('/').forEach((row, r) => {
    let file = 0
    for (const c of row) {
      if (/\d/.test(c)) file += Number(c)
      else found.set('abcdefgh'[file++]! + (8 - r), (c === c.toUpperCase() ? 'w' : 'b') + c.toUpperCase())
    }
  })
  return found
}

const distance = (a: string, b: string) =>
  Math.hypot(a.charCodeAt(0) - b.charCodeAt(0), a.charCodeAt(1) - b.charCodeAt(1))

/** Matches the pieces on screen to a new position, so each one can glide to its new square. */
export function reconcile(shown: Piece[], fen: string): Piece[] {
  const wanted = placement(fen)
  const result: Piece[] = []
  const free: Piece[] = []
  for (const piece of shown) {
    if (wanted.get(piece.square) === piece.kind) {
      result.push(piece)
      wanted.delete(piece.square)
    } else free.push(piece)
  }
  for (const [square, kind] of wanted) {
    const nearest = free
      .filter((p) => p.kind === kind)
      .sort((a, b) => distance(a.square, square) - distance(b.square, square))[0]
    if (nearest) free.splice(free.indexOf(nearest), 1)
    result.push({ id: nearest?.id ?? nextId++, kind, square })
  }
  // A stable order keeps the browser from rebuilding elements mid-glide.
  return result.sort((a, b) => a.id - b.id)
}
