// Makes the installer: node scripts/release.mjs   It ends up in target/release/bundle/nsis.
// With the signing key it also makes everything a release on GitHub needs, in target/release/publish. See docs/RELEASING.md.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { shipping } from './flags.mjs'
import { fingerprint, publishFiles } from './publish-files.mjs'

const root = join(import.meta.dirname, '..')
const version = readFileSync(join(root, 'Cargo.toml'), 'utf8').match(/^version = "(.+)"/m)[1]
const key = process.env.TAURI_SIGNING_PRIVATE_KEY ?? join(homedir(), '.tauri', 'sessa-chess.key')
const signed = Boolean(process.env.TAURI_SIGNING_PRIVATE_KEY) || existsSync(key)
const text = join(root, 'docs/releases', `${version}.md`)
if (signed && !existsSync(text)) throw new Error(`Say what is new in ${text} first`)

const signing = signed ? ['--config', JSON.stringify({ bundle: { createUpdaterArtifacts: true } })] : []
const env = signed ? { ...shipping, TAURI_SIGNING_PRIVATE_KEY: key, TAURI_SIGNING_PRIVATE_KEY_PASSWORD: process.env.TAURI_SIGNING_PRIVATE_KEY_PASSWORD ?? '' } : shipping
const tauri = (...what) => execFileSync(process.execPath, [join(root, 'ui/node_modules/@tauri-apps/cli/tauri.js'), ...what, ...signing], { cwd: join(root, 'src-tauri'), stdio: 'inherit', env })
tauri('build')

// Nothing that ships may name the person who built it.
const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target')
for (const file of [join(target, 'release/sessa-chess.exe'), join(root, 'ui/src/wasm/chess_wasm_bg.wasm')]) {
  const text = readFileSync(file).toString('latin1').toLowerCase()
  const home = homedir().toLowerCase()
  if (text.includes(home) || text.includes(home.replaceAll('\\', '/'))) throw new Error(`${file} contains the path of your user folder`)
}

if (signed) {
  const out = join(target, 'release/publish')
  const installer = join(target, 'release/bundle/nsis', `Sessa Chess_${version}_x64-setup.exe`)
  const light = installer.replace('-setup', '-update')
  // The small update is the same program in an installer without the big files. Both come out under one name.
  const [whole, small] = [[installer, `${installer}.whole`], [installer, light]].map(([from, to]) => () => { for (const end of ['', '.sig']) renameSync(from + end, to + end) })
  whole()
  try {
    tauri('bundle', '--config', 'tauri.light.json')
    small()
  } finally {
    for (const end of ['', '.sig']) renameSync(`${installer}.whole${end}`, installer + end)
  }
  publishFiles({ version, installer, light, needs: fingerprint(join(root, 'resources')), notes: readFileSync(text, 'utf8'), out })
  console.log(`Ready to publish: ${out}`)
} else console.log('No signing key, so this installer cannot be offered as an update.')
