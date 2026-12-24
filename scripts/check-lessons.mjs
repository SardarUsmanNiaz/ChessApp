// Plays through every lesson, repertoire and ending, and has Stockfish confirm each answer.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { initSync, look, play } from '../ui/src/wasm/chess_wasm.js'
import { LESSONS } from '../ui/src/lib/lessons.ts'
import { DRILLS } from '../ui/src/lib/drills.ts'

const root = new URL('..', import.meta.url)
initSync({ module: readFileSync(new URL('ui/src/wasm/chess_wasm_bg.wasm', root)) })
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'
const packs = await import('../ui/src/lib/packs.ts').then((m) => m.PACKS, () => [])

/** Several engines side by side, each answering one question at a time. */
function engine() {
  const sf = spawn(fileURLToPath(new URL('resources/engine/stockfish.exe', root)))
  let onLine = () => {}
  let rest = ''
  sf.stdout.on('data', (d) => { const lines = (rest + d).split(/\r?\n/); rest = lines.pop(); lines.forEach((l) => onLine(l)) })
  sf.stdin.write('uci\nsetoption name Hash value 32\nsetoption name MultiPV value 40\nisready\n')
  return {
    quit: () => sf.stdin.write('quit\n'),
    scores: (fen, nodes) => new Promise((done) => {
      // Only a depth that covered every move is fair to compare; the last one is often cut short.
      const depths = new Map()
      onLine = (l) => {
        const m = l.match(/ depth (\d+) .* score (cp|mate) (-?\d+).* pv (\S+)/)
        if (m && !/bound/.test(l)) {
          if (!depths.has(m[1])) depths.set(m[1], new Map())
          depths.get(m[1]).set(m[4], m[2] === 'mate' ? Math.sign(+m[3] || -1) * (30000 - Math.abs(+m[3]) * 10) : +m[3])
        }
        if (l.startsWith('bestmove')) {
          const all = [...depths.values()]
          done(all.findLast((d) => d.size === Math.max(...all.map((x) => x.size))))
        }
      }
      sf.stdin.write(`position fen ${fen}\ngo nodes ${nodes}\n`)
    }),
  }
}
const win = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)

const questions = []
const problems = []
const notes = []
const go = (fen, san, where) => { try { return play(fen, san, false, []) } catch { problems.push(`${where}: ${san} cannot be played`); return null } }
for (const lesson of LESSONS) {
  if (lesson.drill && !DRILLS.some((d) => d.id === lesson.drill)) problems.push(`${lesson.id}: no ending called ${lesson.drill}`)
  lesson.steps.forEach((step, i) => {
    const where = `${lesson.id} ${i + 1}`
    let fen = step.fen ?? START
    for (const san of (step.moves ?? '').split(' ').filter(Boolean)) fen = go(fen, san, where)?.view.fen ?? fen
    try { look(fen, false) } catch (e) { problems.push(`${where}: ${e.message}`); return }
    for (const san of Object.keys(step.wrong ?? {})) go(fen, san, where)
    step.line?.forEach((san, n) => {
      const next = go(fen, san, where)
      if (!next) return
      if (next.played.san !== san) problems.push(`${where}: write ${san} as ${next.played.san}`)
      if (n % 2 === 0) {
        const also = n ? [] : (step.also ?? []).map((s) => go(fen, s, where)?.played.uci).filter(Boolean)
        const bad = n ? [] : Object.keys(step.wrong ?? {}).map((s) => go(fen, s, where)?.played.uci).filter(Boolean)
        questions.push({ where, fen, san, uci: next.played.uci, also, bad, slack: 6 })
      }
      fen = next.view.fen
    })
  })
}
for (const pack of packs) for (const line of pack.lines) {
  let fen = START
  line.moves.split(' ').forEach((san, n) => {
    const where = `${pack.id}, ${line.name}`
    const next = go(fen, san, where)
    if (!next) return
    if (next.played.san !== san) problems.push(`${where}: write ${san} as ${next.played.san}`)
    // Openings are a matter of taste, so a move only has to be sound.
    if ((n % 2 === 0) === (pack.side === 'white')) questions.push({ where, fen, san, uci: next.played.uci, also: [], bad: [], slack: 9, opening: true })
    fen = next.view.fen
  })
}
const seen = new Set()
const todo = questions.filter((q) => !seen.has(q.fen + q.uci) && seen.add(q.fen + q.uci))
const total = todo.length
await Promise.all(Array.from({ length: 6 }, async () => {
  const sf = engine()
  for (let q; (q = todo.shift());) {
    const scores = await sf.scores(q.fen, q.opening ? 700_000 : 500_000)
    const best = Math.max(...scores.values())
    const loss = (uci) => (scores.has(uci) ? win(best) - win(scores.get(uci)) : 99)
    const named = (uci) => play(q.fen, uci, false, []).played.san
    for (const uci of [q.uci, ...q.also]) if (loss(uci) > q.slack) problems.push(`${q.where}: ${named(uci)} gives away ${loss(uci).toFixed(0)}% against ${named([...scores.keys()].find((k) => scores.get(k) === best))}`)
    if (q.opening) continue
    // A move that is as good but refused would teach something false.
    const equal = [...scores.keys()].filter((u) => u !== q.uci && !q.also.includes(u) && !q.bad.includes(u) && loss(u) < 1.5)
    if (equal.length) notes.push(`${q.where}: as good as ${q.san}: ${equal.map(named).join(', ')}`)
  }
  sf.quit()
}))
console.log(`${total} answers checked, ${problems.length} problems`)
for (const p of problems) console.log(`  ${p}`)
if (process.argv.includes('--notes')) { console.log('Also good, but not accepted:'); for (const n of notes) console.log(`  ${n}`) }
process.exit(problems.length ? 1 : 0)
