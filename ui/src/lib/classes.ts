import type { MoveClass, Score } from './types'

/** Each class has its own symbol, so colour is never the only signal. */
export const CLASSES: Record<MoveClass, { label: string; symbol: string }> = {
  brilliant: { label: 'Brilliant', symbol: '!!' },
  great: { label: 'Great', symbol: '!' },
  best: { label: 'Best', symbol: '★' },
  excellent: { label: 'Excellent', symbol: '✓' },
  good: { label: 'Good', symbol: '•' },
  book: { label: 'Book', symbol: '≡' },
  forced: { label: 'Forced', symbol: '▸' },
  inaccuracy: { label: 'Inaccuracy', symbol: '?!' },
  miss: { label: 'Miss', symbol: '×' },
  mistake: { label: 'Mistake', symbol: '?' },
  blunder: { label: 'Blunder', symbol: '??' },
}
export const CLASS_ORDER = Object.keys(CLASSES) as MoveClass[]
/** Worth marking in the move list; the rest would only be noise. */
export const NOTABLE = new Set<MoveClass>(['brilliant', 'great', 'inaccuracy', 'miss', 'mistake', 'blunder'])
export const ERRORS = new Set<MoveClass>(['inaccuracy', 'miss', 'mistake', 'blunder'])

/** An opening's name as it is printed. It is stored and searched with the apostrophe people type. */
export const printed = (name: string) => name.replaceAll("'", '’')

/** What a move was, as a sentence: "Nf3 is best", "Qd2 is a mistake". */
export function verdictOf(san: string, kind: MoveClass): string {
  const name = CLASSES[kind].label.toLowerCase()
  const said = { best: 'best', book: 'a book move', forced: 'forced', miss: 'a missed chance' }[kind as string]
    ?? (['excellent', 'good', 'great', 'brilliant'].includes(kind) ? name : `${/^[aeiou]/.test(name) ? 'an' : 'a'} ${name}`)
  return `${san} is ${said}`
}

/** White's winning chances, 0 to 100, on the same curve the review uses. */
export function winChance(score: Score): number {
  const cp = score.kind === 'cp' ? Math.max(-1000, Math.min(1000, score.value)) : 1000 * Math.sign(score.value)
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)
}

export function scoreText(score: Score): string {
  if (score.kind === 'won') return score.value > 0 ? '1-0' : '0-1'
  if (score.kind === 'mate') return `${score.value < 0 ? '-' : ''}M${Math.abs(score.value)}`
  const pawns = score.value / 100
  return `${pawns > 0 ? '+' : pawns < 0 ? '−' : ''}${Math.abs(pawns).toFixed(1)}`
}
