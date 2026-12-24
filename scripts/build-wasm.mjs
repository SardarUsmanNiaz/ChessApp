// Compiles the chess core to WebAssembly for the interface.
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { shipping } from './flags.mjs'

const root = join(import.meta.dirname, '..')
const target = resolve(root, process.env.CARGO_TARGET_DIR ?? 'target')
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: 'inherit', env: shipping })
run('cargo', ['build', '-q', '-p', 'chess-wasm', '--target', 'wasm32-unknown-unknown', '--profile', 'wasm'])
run('wasm-bindgen', ['--target', 'web', '--out-dir', 'ui/src/wasm', join(target, 'wasm32-unknown-unknown/wasm/chess_wasm.wasm')])
