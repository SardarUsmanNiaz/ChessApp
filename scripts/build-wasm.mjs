// Compiles the chess core to WebAssembly for the interface.
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const run = (program, args) => execFileSync(program, args, { cwd: root, stdio: 'inherit' })
run('cargo', ['build', '-q', '-p', 'chess-wasm', '--target', 'wasm32-unknown-unknown', '--profile', 'wasm'])
run('wasm-bindgen', ['--target', 'web', '--out-dir', 'ui/src/wasm', 'target/wasm32-unknown-unknown/wasm/chess_wasm.wasm'])
