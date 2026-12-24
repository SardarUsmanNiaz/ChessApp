// Downloads the engine the app ships with, checks it, and unpacks it into resources/.
// Usage: node scripts/fetch-assets.mjs [already-downloaded.zip]
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const engine = {
  version: 'Stockfish 19',
  url: 'https://github.com/official-stockfish/Stockfish/releases/download/sf_19/stockfish-windows-x86-64-universal.zip',
  sha256: '3c8bf1f9ea66a09350a40df4f632288285ac206d99f33ab5842c408fc30b48a7',
  binary: 'stockfish/stockfish-windows-x86-64-universal.exe',
  licence: 'stockfish/Copying.txt',
}

const out = join(import.meta.dirname, '..', 'resources', 'engine')
const target = join(out, 'stockfish.exe')
if (existsSync(target)) {
  console.log(`${engine.version} is already in place.`)
  process.exit(0)
}

let zip
if (process.argv[2]) {
  zip = readFileSync(process.argv[2])
} else {
  console.log(`Downloading ${engine.version}...`)
  const response = await fetch(engine.url)
  if (!response.ok) throw new Error(`Download failed: ${response.status}`)
  zip = Buffer.from(await response.arrayBuffer())
}
const digest = createHash('sha256').update(zip).digest('hex')
if (digest !== engine.sha256) throw new Error(`Checksum mismatch: expected ${engine.sha256}, got ${digest}`)

const work = mkdtempSync(join(tmpdir(), 'chess-engine-'))
try {
  writeFileSync(join(work, 'engine.zip'), zip)
  // Windows ships bsdtar, which reads zip files.
  const tar = join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe')
  execFileSync(tar, ['-xf', 'engine.zip', engine.binary, engine.licence], { cwd: work })
  mkdirSync(out, { recursive: true })
  copyFileSync(join(work, engine.binary), target)
  copyFileSync(join(work, engine.licence), join(out, 'STOCKFISH-LICENCE.txt'))
} finally {
  rmSync(work, { recursive: true, force: true })
}
console.log(`${engine.version} is ready.`)
