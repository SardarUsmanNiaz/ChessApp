// Run with: node --test scripts/publish-files.test.mjs
import assert from 'node:assert/strict'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, test } from 'node:test'
import { BIG_FILES, fingerprint, publishFiles } from './publish-files.mjs'

const folder = mkdtempSync(join(tmpdir(), 'sessa-publish-'))
after(() => rmSync(folder, { recursive: true, force: true }))
const put = (name, text) => { mkdirSync(dirname(join(folder, name)), { recursive: true }); writeFileSync(join(folder, name), text); return join(folder, name) }

test('the big files have one fingerprint, the same as the app finds (src-tauri/src/update.rs)', () => {
  BIG_FILES.forEach((name, i) => put(`big/${name}`, ['engine', 'model', 'puzzles'][i]))
  assert.equal(fingerprint(join(folder, 'big')), 'a659f704eab85c4597333b5f2aa2c10fe75291743af2f0179a06108845963ebb')
})

test('a release offers the whole app, and a small update for those who have the big files', () => {
  const installer = put('full.exe', 'the whole app'), light = put('light.exe', 'small')
  put('full.exe.sig', 'full signature\n'); put('light.exe.sig', 'light signature\n')
  const out = join(folder, 'publish')
  publishFiles({ version: '9.1.0', installer, light, needs: 'abc', notes: '- Better\n', out, from: 'https://example.org' })
  const news = JSON.parse(readFileSync(join(out, 'latest.json'), 'utf8'))
  // What version 1.0.0 reads.
  assert.deepEqual(news.platforms, { 'windows-x86_64': { signature: 'full signature', url: 'https://example.org/Sessa-Chess-setup.exe' } })
  assert.equal(news.size, 13)
  // What later versions look at first.
  assert.deepEqual(news.light, { needs: 'abc', signature: 'light signature', url: 'https://example.org/Sessa-Chess-update.exe', size: 5 })
  assert.ok(existsSync(join(out, 'Sessa-Chess-setup.exe')) && existsSync(join(out, 'Sessa-Chess-update.exe')))
  assert.match(readFileSync(`${out}-page.md`, 'utf8'), /Download \*\*Sessa-Chess-setup\.exe\*\*/)
})
