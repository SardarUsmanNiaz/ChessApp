// Makes every picture file of the brand from the drawings in brand/, using the installed Edge: node scripts/brand.mjs
import { createRequire } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const { chromium } = createRequire(join(root, 'ui/package.json'))('playwright-core')
const drawing = (name) => readFileSync(join(root, 'brand', name), 'utf8')
const icons = join(root, 'src-tauri/icons'), installer = join(root, 'src-tauri/installer')
for (const folder of [icons, installer]) mkdirSync(folder, { recursive: true })

const browser = await chromium.launch({ channel: 'msedge' })
const page = await browser.newPage()
/** Draws some HTML at an exact size. Gives the PNG file and its pixels (red, green, blue, alpha). */
async function draw(html, width, height) {
  await page.setViewportSize({ width, height })
  await page.setContent(`<style>body{margin:0;background:transparent}svg{display:block}</style>${html}`)
  const png = await page.screenshot({ omitBackground: true })
  const pixels = await page.evaluate(async (data) => {
    const picture = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
    const canvas = new OffscreenCanvas(picture.width, picture.height).getContext('2d')
    canvas.drawImage(picture, 0, 0)
    return Array.from(canvas.getImageData(0, 0, picture.width, picture.height).data)
  }, png.toString('base64'))
  return { png, pixels, width, height }
}
const sized = (name, width, height = width) => drawing(name).replace('<svg ', `<svg width="${width}" height="${height}" `)

/** Up to 32 pixels a drawing of its own is used, with every edge on a whole pixel. */
const icon = (size) => draw(sized(size <= 32 ? 'icon-small.svg' : 'icon.svg', size), size, size)

function bitmap({ pixels, width, height }, bytes) {
  const line = Math.ceil((width * bytes) / 4) * 4, out = Buffer.alloc(line * height)
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const from = (y * width + x) * 4, to = (height - 1 - y) * line + x * bytes
    out[to] = pixels[from + 2]; out[to + 1] = pixels[from + 1]; out[to + 2] = pixels[from]
    if (bytes === 4) out[to + 3] = pixels[from + 3]
  }
  return out
}
function bitmapHeader(width, height, bits, size) {
  const head = Buffer.alloc(40)
  head.writeUInt32LE(40, 0); head.writeInt32LE(width, 4); head.writeInt32LE(height, 8)
  head.writeUInt16LE(1, 12); head.writeUInt16LE(bits, 14); head.writeUInt32LE(size, 20)
  return head
}
function bmp(picture) {
  const data = bitmap(picture, 3), head = Buffer.alloc(14)
  head.write('BM'); head.writeUInt32LE(54 + data.length, 2); head.writeUInt32LE(54, 10)
  return Buffer.concat([head, bitmapHeader(picture.width, picture.height, 24, data.length), data])
}
function ico(pictures) {
  // Windows wants plain bitmaps inside, except for the largest one.
  const parts = pictures.map((p) => {
    if (p.width === 256) return p.png
    const data = bitmap(p, 4), mask = Buffer.alloc(Math.ceil(p.width / 32) * 4 * p.height)
    return Buffer.concat([bitmapHeader(p.width, p.height * 2, 32, data.length + mask.length), data, mask])
  })
  const head = Buffer.alloc(6 + 16 * parts.length)
  head.writeUInt16LE(1, 2); head.writeUInt16LE(parts.length, 4)
  let at = head.length
  parts.forEach((part, i) => {
    const entry = 6 + 16 * i
    head[entry] = head[entry + 1] = pictures[i].width % 256
    head.writeUInt16LE(1, entry + 4); head.writeUInt16LE(32, entry + 6)
    head.writeUInt32LE(part.length, entry + 8); head.writeUInt32LE(at, entry + 12)
    at += part.length
  })
  return Buffer.concat([head, ...parts])
}

for (const [name, size] of [['32x32', 32], ['128x128', 128], ['128x128@2x', 256]]) writeFileSync(join(icons, `${name}.png`), (await icon(size)).png)
// The first size is the one Tauri shows in the title bar.
const sizes = []
for (const size of [32, 16, 20, 24, 40, 48, 64, 96, 128, 256]) sizes.push(await icon(size))
writeFileSync(join(icons, 'icon.ico'), ico(sizes))

// The installer: a small logo at the top of each step, and a tall picture beside the first and the last.
const grain = (x, y, turn, size = 1) => `<path fill="#f3c363" transform="translate(${x} ${y}) rotate(${turn}) scale(${size})" d="M0-7C1 -7 1.500 -6.500 2 -6C4 -4 5 -1.500 5 1.500C5 5 3 7 0 7C-3 7 -5 5 -5 1.500C-5 -1.500 -4 -4 -2 -6C-1.500 -6.500 -1 -7 0 -7Z"/>`
const square = 41, rows = 8
let board = ''
for (let y = 0; y < rows; y++) for (let x = 0; x < 4; x++) board += `<rect x="${x * square}" y="${314 - (rows - y) * square}" width="${square}" height="${square}" fill="${(x + y) % 2 ? '#1d4238' : '#17362f'}"/>`
const lots = [[[0, 0, 0, 1.3]], [[-7, 3, -14, 1], [7, -3, 16, 1]], [[-8, -8, -12, 0.9], [8, -8, 14, 0.9], [-8, 9, 10, 0.9], [8, 9, -8, 0.9]], [[-12, -11, -20, 0.8], [0, -11, 8, 0.8], [12, -10, 30, 0.8], [-6, 1, 40, 0.8], [7, 1, -25, 0.8], [-12, 12, 12, 0.8], [0, 12, -10, 0.8], [12, 12, 18, 0.8]]]
const spilled = lots.map((lot, i) => lot.map(([x, y, turn, size]) => grain((i + 0.5) * square + x, 314 - square / 2 + y, turn, size)).join('')).join('')
const inner = (name) => drawing(name).replace(/<\/?svg[^>]*>/g, '')
const side = `<svg xmlns="http://www.w3.org/2000/svg" width="164" height="314">${board}<g transform="translate(18 44) scale(2)"><g transform="translate(0 -8)">${inner('mark-on-dark.svg')}</g></g><g transform="translate(-35.500 170) scale(.86)">${inner('stacked-on-dark.svg').replace(/<g[\s\S]*?<\/g>/, '')}</g>${spilled}</svg>`
writeFileSync(join(installer, 'sidebar.bmp'), bmp(await draw(side, 164, 314)))
const top = `<div style="width:150px;height:57px;background:#fff;display:grid;place-items:center">${sized('logo-on-light.svg', 138, 23)}</div>`
writeFileSync(join(installer, 'header.bmp'), bmp(await draw(top, 150, 57)))
await browser.close()
