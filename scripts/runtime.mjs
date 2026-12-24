// Copies the Visual C++ runtime files the app needs into resources/runtime, so it also starts on
// PCs that never had them. Microsoft allows shipping these beside a program.
import { execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const FILES = ['msvcp140.dll', 'msvcp140_1.dll', 'vcruntime140.dll', 'vcruntime140_1.dll']
const vswhere = join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
const studio = execFileSync(vswhere, ['-latest', '-products', '*', '-property', 'installationPath'], { encoding: 'utf8' }).trim()
const redist = join(studio, 'VC', 'Redist', 'MSVC')
const version = readdirSync(redist).filter((f) => /^\d+\.\d+/.test(f)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).at(-1)
const folder = readdirSync(join(redist, version, 'x64')).find((f) => /^Microsoft\.VC\d+\.CRT$/.test(f))
const out = join(import.meta.dirname, '..', 'resources', 'runtime')
mkdirSync(out, { recursive: true })
for (const file of FILES) copyFileSync(join(redist, version, 'x64', folder, file), join(out, file))
console.log(`Visual C++ runtime ${version} is in place.`)
