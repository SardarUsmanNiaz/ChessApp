// Renders a local HTML file or URL with the installed Edge. Usage: node scripts/shot.mjs <page> <out.png> [width] [height] [transparent]
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const { chromium } = createRequire(resolve(import.meta.dirname, '../ui/package.json'))('playwright-core')
const [page, out, width = 1200, height = 800, transparent] = process.argv.slice(2)
const browser = await chromium.launch({ channel: 'msedge' })
const tab = await browser.newPage({ viewport: { width: +width, height: +height } })
await tab.goto(/^https?:/.test(page) ? page : pathToFileURL(resolve(page)).href)
await tab.waitForLoadState('networkidle')
await tab.screenshot({ path: out, omitBackground: Boolean(transparent) })
await browser.close()
