// Makes the installer: node scripts/release.mjs   It ends up in target/release/bundle/nsis.
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { shipping } from './flags.mjs'

const root = join(import.meta.dirname, '..')
execFileSync(process.execPath, [join(root, 'ui/node_modules/@tauri-apps/cli/tauri.js'), 'build'], { cwd: join(root, 'src-tauri'), stdio: 'inherit', env: shipping })

// Nothing that ships may name the person who built it.
const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target')
for (const file of [join(target, 'release/sessa-chess.exe'), join(root, 'ui/src/wasm/chess_wasm_bg.wasm')]) {
  const text = readFileSync(file).toString('latin1').toLowerCase()
  const home = homedir().toLowerCase()
  if (text.includes(home) || text.includes(home.replaceAll('\\', '/'))) throw new Error(`${file} contains the path of your user folder`)
}
