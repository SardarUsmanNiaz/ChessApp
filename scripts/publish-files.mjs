// The files that make up a release on GitHub: the installer, a small update for those who have the app,
// what the app reads to find them, and the text of the page.
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const REPOSITORY = 'https://github.com/SardarUsmanNiaz/Sessa-Chess'
/** The same in every release, so that a link to the newest one never changes. */
export const INSTALLER = 'Sessa-Chess-setup.exe'

export const LIGHT = 'Sessa-Chess-update.exe'

/** What the small update leaves out. The same names are in src-tauri/src/update.rs and src-tauri/installer/light.nsh. */
export const BIG_FILES = ['engine/stockfish.exe', 'models/maia2-rapid.onnx', 'data/puzzles.db']
/** One number for the big files in a folder. The app works it out in the same way. */
export function fingerprint(folder) {
  const hash = createHash('sha256')
  for (const name of BIG_FILES) {
    hash.update(`${name}\0${statSync(join(folder, name)).size}\0`)
    hash.update(readFileSync(join(folder, name)))
  }
  return hash.digest('hex')
}

/** `needs` is the fingerprint of the big files that the light installer counts on. */
export function publishFiles({ version, installer, light, needs, notes, out, from = `${REPOSITORY}/releases/download/v${version}` }) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  copyFileSync(installer, join(out, INSTALLER))
  copyFileSync(light, join(out, LIGHT))
  const signed = (file, name) => ({ signature: readFileSync(`${file}.sig`, 'utf8').trim(), url: `${from}/${name}` })
  const bytes = readFileSync(installer)
  writeFileSync(join(out, 'latest.json'), JSON.stringify({ version, notes: notes.trim(), pub_date: new Date().toISOString(), size: bytes.length, platforms: { 'windows-x86_64': signed(installer, INSTALLER) }, light: { needs, ...signed(light, LIGHT), size: statSync(light).size } }, null, 2))
  const size = Math.round(bytes.length / 2 ** 20) // counted the way Windows and GitHub do
  writeFileSync(`${out}-page.md`, `${notes.trim()}

## Install it

1. Download **${INSTALLER}** below (${size} MB). It is for Windows 10 and 11, 64-bit.
2. Open it. Windows may say it protected your PC, because the app is new and not signed with a paid certificate. Choose **More info**, then **Run anyway**.
3. That is all. It needs no administrator rights, and it tells you when there is a newer version.

The other files are for the app itself. It fetches what it needs when it updates.

To be sure the file is the one published here, compare its SHA-256 with \`Get-FileHash ${INSTALLER}\` in PowerShell:

\`\`\`
${createHash('sha256').update(bytes).digest('hex')}
\`\`\`

Sessa Chess comes with [Stockfish 19](https://github.com/official-stockfish/Stockfish/tree/sf_19), free software under the GPL. Every licence is in the app, under Settings.
`)
}
