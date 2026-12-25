// A picture of a game or a move to send to someone, drawn as an SVG that brings its pieces and letters along.
import { placement } from '../board/pieces'
import { DARK, placeOf } from '../board/shapes'
import { CLASSES } from './classes'
import type { MoveClass, Side } from './types'

export const WIDTH = 1600
export const HEIGHT = 900

interface Base {
  fen: string
  /** The side at the bottom of the board. */
  side: Side
  /** The last move, to mark on the board. */
  last: string | null
  /** A quiet line above the title. */
  small: string
  title: string
  text?: string
}
export interface Player { side: Side; name: string; rating: string | null; accuracy: number | null }
export type Picture =
  | (Base & { kind: 'game'; players: Player[]; chances: number[]; pins: { at: number; kind: MoveClass }[] })
  | (Base & { kind: 'move'; badge: MoveClass })
  | (Base & { kind: 'position' })

export interface Look {
  /** The colours of the squares, and each piece as a data address. */
  light: string; dark: string; pieces: Record<string, string>
  /** Style rules that bring the font along. */
  fonts: string
  colours?: Partial<Record<MoveClass, string>>
  /** How wide a text is, in pixels. */
  measure: (text: string, size: number, weight?: number) => number
}

const FIELD = '#17362f'
const BAIZE = '#1f4a40'
const IVORY = '#f7f1e2'
const QUIET = '#b4c9c0'
const GRAIN = '#f3c363'

/** Shortens a text to one line, and shows that it did. */
export function cut(text: string, width: number, size: number, measure: Look['measure'], weight = 400): string {
  if (measure(text, size, weight) <= width) return text
  let short = text
  while (short.length > 1 && measure(`${short}…`, size, weight) > width) short = short.slice(0, -1)
  return `${short.replace(/[\s,.;:]+$/, '')}…`
}

/** Breaks a text into lines of at most `width`. What does not fit into `most` lines is left out, and shown to be. */
export function wrap(text: string, width: number, size: number, most: number, measure: Look['measure'], weight = 400): string[] {
  const fits = (line: string) => measure(line, size, weight) <= width
  const words = text.split(/\s+/).filter(Boolean)
  const lines: string[] = []
  while (words.length && lines.length < most) {
    let line = words.shift()!
    while (words.length && fits(`${line} ${words[0]}`)) line += ` ${words.shift()}`
    lines.push(line)
  }
  return lines.map((line, i) => {
    const more = i === lines.length - 1 && words.length > 0
    // The dots take room too, even where the line alone would fit.
    return more ? `${cut(`${line}…`, width, size, measure, weight).replace(/[\s,.;:…]+$/, '')}…` : cut(line, width, size, measure, weight)
  })
}

const safe = (text: string) =>
  // eslint-disable-next-line no-control-regex
  text.replace(/[\u0000-\u001f\u007f\ufffe\uffff]/g, '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

/** The first squares of Sessa's board: where one, two, four and eight grains lie. */
export const GRAINS: [number, number][][] = [
  [[0.5, 0.5]],
  [[0.33, 0.5], [0.67, 0.5]],
  [[0.33, 0.29], [0.67, 0.29], [0.33, 0.71], [0.67, 0.71]],
  [[0.24, 0.22], [0.5, 0.22], [0.76, 0.22], [0.37, 0.5], [0.63, 0.5], [0.24, 0.78], [0.5, 0.78], [0.76, 0.78]],
]
const GRAIN_SIZE = [0.6, 0.46, 0.34, 0.25]
const GRAIN_PATH = 'M12 1.500C13 1.500 13.700 2 14.300 2.600C17.800 6.200 20 10 20 14.200C20 19.300 16.700 22.500 12 22.500C7.300 22.500 4 19.300 4 14.200C4 10 6.200 6.200 9.700 2.600C10.300 2 11 1.500 12 1.500Z'

const ALPHABETS = { 'latin-ext': /[\u0100-\u02ff\u1e00-\u1eff]/, cyrillic: /[\u0400-\u045f\u0490-\u0491]/, greek: /[\u0370-\u03ff]/ }
export type Alphabet = 'latin' | keyof typeof ALPHABETS
/** The parts of the font that a text needs. */
export const fontsFor = (text: string): Alphabet[] => ['latin', ...(Object.keys(ALPHABETS) as (keyof typeof ALPHABETS)[]).filter((a) => ALPHABETS[a].test(text))]

const BOARD = 740
const UNIT = BOARD / 8
const EDGE = 80
const X = 890
const W = WIDTH - EDGE - X

interface Type { size: number; weight?: number; fill?: string; flared?: boolean; end?: boolean; middle?: boolean }
function write(x: number, y: number, inner: string, { size, weight = 400, fill = IVORY, flared, end, middle }: Type) {
  return `<text x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}"${flared ? ' class="flared"' : ''}${end ? ' text-anchor="end"' : middle ? ' text-anchor="middle"' : ''}>${inner}</text>`
}

/** The whole picture. Nothing in it is loaded from anywhere else. */
export function drawing(picture: Picture, look: Look): string {
  const parts = [board(picture, look)]
  let y = EDGE + 26
  if (picture.small) parts.push(write(X, y, safe(cut(picture.small, W, 24, look.measure)), { size: 24, fill: QUIET }))
  const big = picture.kind === 'game' ? 46 : 60
  // Without that line the title starts at the top of the board itself.
  y += picture.small ? 22 : -18 - big * 0.4
  const colour = (kind: MoveClass) => look.colours?.[kind] ?? '#8f9f8a'
  if (picture.kind === 'move') {
    y += 14
    parts.push(badge(X + 44, y + 44, 44, picture.badge, colour(picture.badge)))
    y += 104
  }
  for (const line of wrap(picture.title, W, big, 2, look.measure, 680)) {
    y += big * 1.12
    parts.push(write(X, y, safe(line), { size: big, weight: 680, flared: true }))
  }
  if (picture.kind === 'game') {
    y += 34
    const measured = picture.players.some((p) => p.accuracy !== null)
    for (const player of picture.players) {
      const number = player.accuracy === null ? '–' : String(Math.round(player.accuracy))
      const name = cut(player.name, W - 42 - (measured ? 150 : 0) - (player.rating ? 90 : 0), 32, look.measure, 640)
      parts.push(
        `<circle cx="${X + 13}" cy="${y + 41}" r="12" fill="${player.side === 'white' ? IVORY : '#0b1211'}" stroke="${QUIET}" stroke-width="2"/>`,
        write(X + 42, y + 52, `${safe(name)}${player.rating ? `<tspan dx="12" font-size="25" font-weight="400" fill="${QUIET}">${safe(player.rating)}</tspan>` : ''}`, { size: 32, weight: 640 }),
        !measured ? '' : write(X + W, y + 61, `<tspan>${number}</tspan>${player.accuracy === null ? '' : `<tspan font-size="28" dx="4">%</tspan>`}`, { size: 60, weight: 660, flared: true, end: true }),
      )
      y += 80
    }
    if (measured) parts.push(write(X + W, y + 12, 'accuracy', { size: 20, fill: QUIET, end: true }))
    y += measured ? 32 : 20
    parts.push(graph(picture.chances, picture.pins, y, colour))
    y += 150 + 10
  } else y += 18
  const size = picture.kind === 'game' ? 25 : 32
  const room = Math.floor((EDGE + BOARD - 96 - y) / (size * 1.42))
  for (const line of wrap(picture.text ?? '', W, size, Math.max(0, room), look.measure)) {
    y += size * 1.42
    parts.push(write(X, y, safe(line), { size, fill: picture.kind === 'game' ? IVORY : '#dfe8dd' }))
  }
  parts.push(signature())
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}">`
    + `<style>${look.fonts}text{font-family:'Commissioner Picture','Segoe UI',sans-serif;font-feature-settings:'tnum','lnum'}.flared{font-variation-settings:'FLAR' 100,'VOLM' 60;letter-spacing:-0.012em}</style>`
    + `<rect width="${WIDTH}" height="${HEIGHT}" fill="${FIELD}"/>${parts.join('')}</svg>`
}

function badge(x: number, y: number, r: number, kind: MoveClass, colour: string) {
  const ink = ['inaccuracy', 'excellent', 'good'].includes(kind) ? '#1b1a0c' : '#fff'
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="${colour}"/>${write(x, y + r * 0.37, safe(CLASSES[kind].symbol), { size: r * 1.05, weight: 800, fill: ink, middle: true })}`
}

function board(picture: Picture, { light, dark, pieces, colours }: Look) {
  const white = picture.side === 'white'
  const at = (square: string) => placeOf(square, white)
  const [from, to] = [picture.last?.slice(0, 2), picture.last?.slice(2, 4)]
  const square = (s: string) => { const { x, y } = at(s); return `<rect x="${x}" y="${y}" width="1" height="1" fill="#e2b95a" fill-opacity=".5"/>` }
  const men = [...placement(picture.fen)].map(([s, kind]) => { const { x, y } = at(s); return `<image href="${pieces[kind] ?? 'data:,'}" x="${x}" y="${y}" width="1" height="1"/>` })
  let mark = ''
  if (picture.kind === 'move' && to) {
    const { x, y } = at(to)
    mark = `<g data-mark="${x} ${y}">${badge(EDGE + Math.min(7.86, x + 0.93) * UNIT, EDGE + Math.max(0.14, y + 0.07) * UNIT, 25, picture.badge, colours?.[picture.badge] ?? '#8f9f8a')}</g>`
  }
  return `<clipPath id="edge"><rect width="8" height="8" rx=".1"/></clipPath><g transform="translate(${EDGE} ${EDGE}) scale(${UNIT})" clip-path="url(#edge)">`
    + `<rect width="8" height="8" fill="${light}"/><path d="${DARK}" fill="${dark}" shape-rendering="crispEdges"/>${from && to ? square(from) + square(to) : ''}${men.join('')}</g>${mark}`
}

function graph(chances: number[], pins: { at: number; kind: MoveClass }[], y: number, colour: (kind: MoveClass) => string) {
  const last = Math.max(1, chances.length - 1)
  const spot = (i: number) => [X + (i / last) * W, y + 150 * (1 - chances[i]! / 100)] as const
  const line = chances.map((_, i) => spot(i).map((n) => n.toFixed(1)).join(',')).join(' ')
  return `<clipPath id="chances"><rect x="${X}" y="${y}" width="${W}" height="150" rx="8"/></clipPath><g clip-path="url(#chances)"><rect x="${X}" y="${y}" width="${W}" height="150" fill="#0b1211"/>`
    + `<polygon points="${X},${y + 150} ${line} ${X + W},${y + 150}" fill="#ece4d0"/><path d="M${X} ${y + 75}h${W}" stroke="#879b91" stroke-opacity=".6" stroke-width="1.500"/></g>`
    + pins.filter((p) => chances[p.at] !== undefined).map((p) => { const [cx, cy] = spot(p.at); return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8" fill="${colour(p.kind)}" stroke="${FIELD}" stroke-width="3"/>` }).join('')
}

/** The pawn, the name, and the first four squares. */
function signature() {
  const bottom = EDGE + BOARD
  const cell = 50
  const squares = GRAINS.map((grains, i) => {
    const [x, y] = [X + W - cell * (4 - i), bottom - cell]
    const size = GRAIN_SIZE[i]! * cell
    return `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="${i % 2 ? '#2c574c' : BAIZE}"/>`
      + grains.map(([gx, gy]) => `<path data-grain="" transform="translate(${(x + gx * cell - size / 2).toFixed(2)} ${(y + gy * cell - size / 2).toFixed(2)}) scale(${(size / 24).toFixed(4)})" d="${GRAIN_PATH}" fill="${GRAIN}"/>`).join('')
  })
  const pawn = `<svg x="${X}" y="${bottom - 53}" width="38" height="53" viewBox="14 8 36 50"><path fill="${GRAIN}" d="M32 9.800C33.200 9.800 34 10.200 35 10.900C40 14.500 43 18.300 43 22.300C43 27.800 38.400 32 32 32C25.600 32 21 27.800 21 22.300C21 18.300 24 14.500 29 10.900C30 10.200 30.800 9.800 32 9.800ZM24 34H32V46H18C22 42.800 24 39 24 34ZM24 48H32V56H24ZM40 48H46C47.100 48 48 48.900 48 50V55C48 55.600 47.600 56 47 56H40Z"/><path fill="${IVORY}" d="M40 34H32V46H46C42 42.800 40 39 40 34ZM18 48H24V56H17C16.400 56 16 55.600 16 55V50C16 48.900 16.900 48 18 48ZM32 48H40V56H32Z"/></svg>`
  return pawn + write(X + 54, bottom - 11, 'Sessa Chess', { size: 34, weight: 680, flared: true }) + squares.join('')
}
