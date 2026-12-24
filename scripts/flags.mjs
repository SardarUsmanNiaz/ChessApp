// Compiler flags that keep the folders of whoever builds the app out of what gets shipped.
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const cargo = process.env.CARGO_HOME ?? join(homedir(), '.cargo')
const rustup = process.env.RUSTUP_HOME ?? join(homedir(), '.rustup')
const flags = [[cargo, 'cargo'], [rustup, 'rustup'], [root, 'sessa-chess']].map(([from, to]) => `--remap-path-prefix=${from}=${to}`)

// The same for libraries written in C, which Microsoft's compiler would otherwise stamp with the full path of each file.
// It is the whole user folder because some build scripts write the folders inside it in Windows' short form.
const c = process.platform === 'win32' ? { CC_SHELL_ESCAPED_FLAGS: '1', CFLAGS: `${process.env.CFLAGS ?? ''} '/d1trimfile:${homedir()}\\'`.trim() } : {}

// Rust's flags are separated by the character cargo expects, because folders may contain spaces.
export const shipping = { ...process.env, ...c, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') }
