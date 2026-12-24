// Writes resources/THIRD-PARTY-NOTICES.txt: everything the app ships with that others made.
// Fails if a linked library has a licence that is not on the list below.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = join(import.meta.dirname, '..')
const TARGET = 'x86_64-pc-windows-msvc'
const FINE = new Set(['MIT', 'MIT-0', 'Apache-2.0', 'ISC', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'Zlib', 'Unlicense', 'CC0-1.0', 'Unicode-3.0', 'MPL-2.0', 'OFL-1.1', 'BSL-1.0'])
const read = (path) => readFileSync(path, 'utf8').replace(/\r\n/g, '\n').trim()

/** True if the licence can be met with permissive terms alone: all of "AND", any of "OR". */
function acceptable(expression) {
  const text = expression.replace(/\s*\/\s*/g, ' OR ')
  const tokens = text.match(/\(|\)|[^\s()]+/g) ?? []
  let i = 0
  const one = () => {
    if (tokens[i] === '(') { i++; const v = any(); i++; return v }
    const v = FINE.has(tokens[i++])
    if (tokens[i] === 'WITH') i += 2
    return v
  }
  const all = () => { let v = one(); while (tokens[i] === 'AND') { i++; v = one() && v } return v }
  const any = () => { let v = all(); while (tokens[i] === 'OR') { i++; v = all() || v } return v }
  return tokens.length > 0 && any()
}

/** The licence files a package comes with; for a choice that includes MIT, the MIT one is enough. */
function textsIn(folder, licence) {
  const files = readdirSync(folder).filter((f) => /^(licen[cs]e|copying|notice|copyright)/i.test(f) && !/\.(rs|js|toml|spdx)$/i.test(f))
  const mit = files.filter((f) => /mit/i.test(f))
  const choice = /\bOR\b|\//.test(licence) && !/\bAND\b/.test(licence)
  return (choice && mit.length ? mit : files).map((f) => join(folder, f)).filter((f) => !f.endsWith('LICENSES')).flatMap((f) => { try { return [read(f)] } catch { return [] } })
}

const packages = []
const linked = new Set(
  execFileSync('cargo', ['tree', '-p', 'sessa-chess', '-e', 'normal', '--target', TARGET, '--prefix', 'none', '-f', '{p}'], { cwd: root, encoding: 'utf8' })
    .split('\n').map((l) => l.trim().split(' ').slice(0, 2).join(' ')).filter(Boolean))
const metadata = JSON.parse(execFileSync('cargo', ['metadata', '--format-version', '1', '--filter-platform', TARGET], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 }))
for (const p of metadata.packages) {
  if (!linked.has(`${p.name} v${p.version}`) || !p.source) continue // our own crates have no source
  packages.push({ name: `${p.name} ${p.version}`, licence: p.license ?? '', link: p.repository ?? '', texts: textsIn(dirname(p.manifest_path), p.license ?? '') })
}
const lock = JSON.parse(read(join(root, 'ui', 'package-lock.json')))
for (const [path, entry] of Object.entries(lock.packages)) {
  if (!path || entry.dev || entry.optional) continue
  const folder = join(root, 'ui', path)
  if (!existsSync(folder)) throw new Error(`${path} is not installed. Run npm ci in ui first.`)
  const p = JSON.parse(read(join(folder, 'package.json')))
  packages.push({ name: `${p.name} ${p.version}`, licence: p.license ?? '', link: '', texts: textsIn(folder, p.license ?? '') })
}
const refused = packages.filter((p) => !acceptable(p.licence))
if (refused.length) throw new Error(`Check these licences by hand: ${refused.map((p) => `${p.name} (${p.licence || 'none given'})`).join(', ')}`)

const own = (file) => read(join(root, 'licences', file))
const parts = [
  ['Stockfish 19', 'The chess engine. It runs as a separate program, unmodified, under the GNU General Public License version 3.\nIts licence is in STOCKFISH-LICENCE.txt beside it. Source code: https://github.com/official-stockfish/Stockfish/tree/sf_19'],
  ['Maia-2', `The model behind the human-like bots, converted to ONNX. https://github.com/CSSLab/maia2\n\n${own('maia2.txt')}`],
  ['ONNX Runtime', `Runs the Maia-2 model. https://github.com/microsoft/onnxruntime\n\n${own('onnxruntime.txt')}`],
  ['Microsoft Visual C++ Runtime', 'msvcp140.dll, msvcp140_1.dll, vcruntime140.dll and vcruntime140_1.dll, distributed under the Microsoft Visual Studio licence terms.'],
  ['Lichess', 'Puzzles and opening names come from the Lichess open databases, released under CC0 1.0. https://database.lichess.org'],
  ['Staunton pieces', `"Celtic" by Maurizio Monge, recoloured. https://github.com/maurimo/chess-art\n\n${own('chess-art.txt')}`],
  ['Classic pieces', 'By Colin M.L. Burnett, used under the Creative Commons Attribution-ShareAlike 3.0 licence.\nhttps://commons.wikimedia.org/wiki/Category:SVG_chess_pieces\nhttps://creativecommons.org/licenses/by-sa/3.0/'],
  ['Club pieces', `"Chessnut" by Alexis Luengas. https://github.com/LexLuengas/chessnut-pieces\n\n${own('chessnut.txt')}`],
  ['Rosewood pieces', 'By RhosGFX, released under CC0 1.0. https://rhosgfx.itch.io'],
]
const rule = '\n\n' + '='.repeat(80) + '\n'
const shared = new Map()
for (const p of packages) for (const text of p.texts.length ? p.texts : ['']) shared.set(text, [...(shared.get(text) ?? []), p])
const libraries = [...shared].sort((a, b) => a[1][0].name.localeCompare(b[1][0].name)).map(([text, users]) =>
  users.map((p) => `${p.name} (${p.licence})${!text || /MPL/.test(p.licence) ? ` ${p.link}` : ''}`).join('\n') + (text ? `\n\n${text}` : '\n\nNo licence file is included in this package; its terms are the ones named above.'))
const out = join(root, 'resources', 'THIRD-PARTY-NOTICES.txt')
writeFileSync(out, 'This app is built on the work of others. Thank you.' + parts.map(([title, body]) => `${rule}${title}\n\n${body}`).join('') + libraries.map((l) => rule + l).join('') + '\n')
console.log(`${packages.length} libraries, ${packages.filter((p) => !p.texts.length).length} without a licence file, ${Math.round(readFileSync(out).length / 1024)} KB.`)
