// Picks a well-tested set of puzzles from the Lichess database (CC0) and packs it for the app.
// Usage: node scripts/build-puzzles.mjs <lichess_db_puzzle.csv.zst>   (from https://database.lichess.org/#puzzles)
import { closeSync, openSync, readFileSync, readSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { zstdDecompressSync } from 'node:zlib'

const PER_BAND = 4500 // puzzles for each 100 rating points, so every level has plenty
const MIN_PER_THEME = 260 // extra puzzles for themes that would otherwise be thin
const source = process.argv[2]
if (!source) throw new Error('Give the path of lichess_db_puzzle.csv.zst')
const out = join(import.meta.dirname, '../resources/data/puzzles.db')

// A fixed pseudo-random order, so the same database always gives the same set.
const shuffleKey = (id) => {
  let h = 2166136261
  for (const c of id) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  return (h ^ (h >>> 15)) >>> 0
}
const bands = new Map()
const themed = new Map()
const keep = (map, key, puzzle, limit) => {
  const list = map.get(key) ?? map.set(key, []).get(key)
  list.push(puzzle)
  if (list.length > limit * 4) trim(list, limit)
}
const trim = (list, limit) => { list.sort((a, b) => a.key - b.key); list.length = Math.min(list.length, limit) }

/** Lichess writes pzstd files: frames of data, each announced by a 12-byte marker holding its size. */
function* lines(path) {
  const file = openSync(path)
  const marker = Buffer.alloc(12)
  let at = 0
  let rest = ''
  while (readSync(file, marker, 0, 12, at) === 12) {
    if (marker.readUInt32LE(0) !== 0x184d2a50) throw new Error('This is not the file format Lichess publishes')
    const frame = Buffer.alloc(marker.readUInt32LE(8))
    readSync(file, frame, 0, frame.length, at + 12)
    at += 12 + frame.length
    const parts = (rest + zstdDecompressSync(frame).toString('latin1')).split('\n')
    rest = parts.pop()
    yield* parts
  }
  if (rest) yield rest
  closeSync(file)
}

let read = 0
for (const line of lines(source)) {
  if (read++ === 0) continue
  const [code, fen, moves, rating, deviation, popularity, plays, themes] = line.split(',')
  if (+popularity < 90 || +plays < 800 || +deviation > 85) continue
  const puzzle = { code, fen, moves, rating: +rating, themes, key: shuffleKey(code) }
  keep(bands, Math.min(28, Math.max(5, Math.floor(rating / 100))), puzzle, PER_BAND)
  for (const theme of themes.split(' ')) keep(themed, theme, puzzle, MIN_PER_THEME)
}
for (const list of bands.values()) trim(list, PER_BAND)
for (const list of themed.values()) trim(list, MIN_PER_THEME)
const chosen = new Map([...bands.values(), ...themed.values()].flat().map((p) => [p.code, p]))

rmSync(out, { force: true })
const db = new DatabaseSync(out)
db.exec('PRAGMA journal_mode = OFF; PRAGMA synchronous = OFF; BEGIN')
db.exec(readFileSync(join(import.meta.dirname, 'puzzles.sql'), 'utf8'))
const insert = db.prepare('INSERT INTO puzzles (code, fen, moves, rating, themes) VALUES (?, ?, ?, ?, ?)')
const tag = db.prepare('INSERT OR IGNORE INTO tags (theme, rating, puzzle) VALUES (?, ?, ?)')
for (const p of [...chosen.values()].sort((a, b) => a.rating - b.rating || (a.code < b.code ? -1 : 1))) {
  const { lastInsertRowid } = insert.run(p.code, p.fen, p.moves, p.rating, p.themes)
  for (const theme of p.themes.split(' ')) if (theme) tag.run(theme, p.rating, lastInsertRowid)
}
db.exec('COMMIT; VACUUM')
db.close()
console.log(`${read - 1} read, ${chosen.size} kept, ${(statSync(out).size / 1e6).toFixed(1)} MB`)
for (const [band, list] of [...bands].sort((a, b) => a[0] - b[0])) console.log(band * 100, list.length)
