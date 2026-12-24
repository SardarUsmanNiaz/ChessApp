// Compiler flags that keep the folders of whoever builds the app out of what gets shipped.
import { homedir } from 'node:os'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const cargo = process.env.CARGO_HOME ?? join(homedir(), '.cargo')
const rustup = process.env.RUSTUP_HOME ?? join(homedir(), '.rustup')
const flags = [[cargo, 'cargo'], [rustup, 'rustup'], [root, 'tabiya']].map(([from, to]) => `--remap-path-prefix=${from}=${to}`)

// Separated by the character cargo expects, because folders may contain spaces.
export const shipping = { ...process.env, CARGO_ENCODED_RUSTFLAGS: flags.join('\x1f') }
