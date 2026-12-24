import type { Side } from './types'

export interface Drill { id: string; name: string; fen: string; side: Side; goal: 'win' | 'draw'; lesson: string; group: string }

/** Every goal here has been checked against the endgame tablebase. */
export const DRILLS: Drill[] = [
  { id: 'queen', group: 'Basic checkmates', name: 'King and queen', fen: '8/8/8/4k3/8/8/8/K6Q w - - 0 1', side: 'white', goal: 'win', lesson: 'Use the queen to shrink the box around the king, then bring your own king to help. Watch for stalemate at the edge.' },
  { id: 'rook', group: 'Basic checkmates', name: 'King and rook', fen: '8/8/8/4k3/8/8/8/K6R w - - 0 1', side: 'white', goal: 'win', lesson: 'Cut the king off with the rook. Give check when the kings stand face to face, and it must step back.' },
  { id: 'bishops', group: 'Basic checkmates', name: 'Two bishops', fen: '8/8/8/4k3/8/8/8/K1B2B2 w - - 0 1', side: 'white', goal: 'win', lesson: 'Side by side, the bishops build a wall the king cannot cross. Drive it to a corner with your king close behind.' },
  { id: 'knight', group: 'Basic checkmates', name: 'Bishop and knight', fen: '8/8/8/4k3/8/8/8/K1B3N1 w - - 0 1', side: 'white', goal: 'win', lesson: 'The hardest basic mate. It only works in a corner of the bishop’s colour, so herd the king along the edge towards one.' },
  { id: 'lead', group: 'Pawn endings', name: 'King in front of the pawn', fen: '4k3/8/4K3/4P3/8/8/8/8 w - - 0 1', side: 'white', goal: 'win', lesson: 'A king on the sixth rank ahead of its pawn always wins. Step aside and escort it home.' },
  { id: 'oppose', group: 'Pawn endings', name: 'Hold with the opposition', fen: '4k3/8/8/4P3/4K3/8/8/8 b - - 0 1', side: 'black', goal: 'draw', lesson: 'Stay in front of the pawn. When the white king steps up, face it with one square between you.' },
  { id: 'race', group: 'Pawn endings', name: 'Outrun the king', fen: '8/8/8/1P6/8/8/6k1/K7 w - - 0 1', side: 'white', goal: 'win', lesson: 'Picture a square from the pawn to its last rank. If the king cannot step inside it, just run. Then finish with the queen.' },
  { id: 'catch', group: 'Pawn endings', name: 'Catch the runner', fen: '8/5k2/8/1P6/8/8/8/K7 b - - 0 1', side: 'black', goal: 'draw', lesson: 'You can still step into the pawn’s square. Head diagonally towards the promotion square.' },
  { id: 'reti', group: 'Pawn endings', name: 'Réti’s idea', fen: '7K/8/k1P5/7p/8/8/8/8 w - - 0 1', side: 'white', goal: 'draw', lesson: 'It looks hopeless: their pawn is too far and yours is caught. Walk a diagonal that chases one and helps the other.' },
  { id: 'corner', group: 'Pawn endings', name: 'The wrong bishop', fen: 'k7/8/8/8/P7/8/1K6/2B5 b - - 0 1', side: 'black', goal: 'draw', lesson: 'Their bishop cannot control your corner. Sit in it and never leave.' },
  { id: 'lucena', group: 'Rook endings', name: 'Build a bridge', fen: '1K6/1P1k4/8/8/8/8/r7/2R5 w - - 0 1', side: 'white', goal: 'win', lesson: 'The Lucena position. Push their king away with a check, bring the rook to your fourth rank, and use it to block the checks.' },
  { id: 'philidor', group: 'Rook endings', name: 'Hold the third rank', fen: '4k3/7R/r7/3KP3/8/8/8/8 b - - 0 1', side: 'black', goal: 'draw', lesson: 'The Philidor position. Keep the rook on the sixth rank until the pawn steps there, then drop back and check from behind.' },
  { id: 'queen-pawn', group: 'Queen endings', name: 'Queen against a far pawn', fen: '7Q/8/8/8/8/K7/4pk2/8 w - - 0 1', side: 'white', goal: 'win', lesson: 'Check until the king has to block its own pawn. Each time it does, bring your king one step closer.' },
]
