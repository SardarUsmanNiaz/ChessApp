// Picks one clear example from the puzzles for every theme, for the pictures on the Puzzles and Learn screens.
import { readFileSync, writeFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { initSync, play } from '../ui/src/wasm/chess_wasm.js'

const root = new URL('..', import.meta.url)
initSync({ module: readFileSync(new URL('ui/src/wasm/chess_wasm_bg.wasm', root)) })
const db = new DatabaseSync(new URL('resources/data/puzzles.db', root), { readOnly: true })
const TACTICS = ['hangingPiece', 'fork', 'pin', 'skewer', 'discoveredAttack', 'trappedPiece', 'capturingDefender', 'deflection', 'attraction', 'intermezzo',
  'xRayAttack', 'interference', 'clearance', 'mateIn1', 'mateIn2', 'mateIn3', 'doubleCheck', 'exposedKing', 'attackingF2F7', 'kingsideAttack', 'sacrifice',
  'defensiveMove', 'quietMove', 'zugzwang', 'advancedPawn', 'promotion', 'underPromotion', 'pawnEndgame', 'rookEndgame', 'bishopEndgame', 'knightEndgame', 'queenEndgame']
const MATES = ['backRankMate', 'smotheredMate', 'operaMate', 'pillsburysMate', 'epauletteMate', 'anastasiaMate', 'arabianMate', 'cornerMate', 'blindSwineMate', 'hookMate',
  'swallowstailMate', 'killBoxMate', 'morphysMate', 'bodenMate', 'dovetailMate', 'triangleMate', 'balestraMate', 'vukovicMate', 'doubleBishopMate']
const pieces = (fen) => fen.split(' ')[0].replace(/[^a-z]/gi, '').length
const used = new Set()
const examples = {}
for (const theme of [...TACTICS, ...MATES]) {
  const mate = MATES.includes(theme)
  // The opponent moves first, so Black to move means White solves it, and the picture has White at the bottom.
  const rows = db.prepare("SELECT p.code, p.fen, p.moves, p.rating, p.themes FROM tags t JOIN puzzles p ON p.id = t.puzzle WHERE t.theme = ? AND p.fen LIKE '% b %' ORDER BY t.rating LIMIT 400").all(theme)
  const clear = (r) => Math.abs(pieces(r.fen) - 12) * 1.2 + r.themes.split(' ').length * 3 + r.moves.split(' ').length * 2 + r.rating / 150
  const best = rows.filter((r) => !used.has(r.code)).sort((a, b) => clear(a) - clear(b))[0]
  if (!best) { console.log(`no example for ${theme}`); continue }
  used.add(best.code)
  const moves = best.moves.split(' ')
  const shown = mate ? moves : moves.slice(0, 1)
  let fen = best.fen
  for (const uci of shown) fen = play(fen, uci, false, []).view.fen
  const move = mate ? moves.at(-1) : moves[1]
  examples[theme] = { fen, from: move.slice(0, 2), to: move.slice(2, 4) }
}
writeFileSync(new URL('ui/src/lib/examples.json', root), JSON.stringify(examples, null, 1).replace(/\n {2}/g, ' ').replace(/\n }/g, ' }') + '\n')
console.log(`${Object.keys(examples).length} examples`)
