// The files that make up a release on GitHub: the installer, what the app reads to find it, and the text of the page.
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const REPOSITORY = 'https://github.com/SardarUsmanNiaz/Sessa-Chess'
/** The same in every release, so that a link to the newest one never changes. */
export const INSTALLER = 'Sessa-Chess-setup.exe'

export function publishFiles({ version, installer, notes, out, from = `${REPOSITORY}/releases/download/v${version}` }) {
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  copyFileSync(installer, join(out, INSTALLER))
  const bytes = readFileSync(installer)
  const entry = { signature: readFileSync(`${installer}.sig`, 'utf8').trim(), url: `${from}/${INSTALLER}` }
  writeFileSync(join(out, 'latest.json'), JSON.stringify({ version, notes: notes.trim(), pub_date: new Date().toISOString(), size: bytes.length, platforms: { 'windows-x86_64': entry } }, null, 2))
  const size = Math.round(bytes.length / 2 ** 20) // counted the way Windows and GitHub do
  writeFileSync(join(out, 'page.md'), `${notes.trim()}

## Install it

1. Download **${INSTALLER}** below (${size} MB). It is for Windows 10 and 11, 64-bit.
2. Open it. Windows may say it protected your PC, because the app is new and not signed with a paid certificate. Choose **More info**, then **Run anyway**.
3. That is all. It needs no administrator rights, and it tells you when there is a newer version.

To be sure the file is the one published here, compare its SHA-256 with \`Get-FileHash ${INSTALLER}\` in PowerShell:

\`\`\`
${createHash('sha256').update(bytes).digest('hex')}
\`\`\`

Sessa Chess comes with [Stockfish 19](https://github.com/official-stockfish/Stockfish/tree/sf_19), free software under the GPL. Every licence is in the app, under Settings.
`)
}
