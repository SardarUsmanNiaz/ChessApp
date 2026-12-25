import cyrillic from '@fontsource-variable/commissioner/files/commissioner-cyrillic-full-normal.woff2?url'
import greek from '@fontsource-variable/commissioner/files/commissioner-greek-full-normal.woff2?url'
import latinExt from '@fontsource-variable/commissioner/files/commissioner-latin-ext-full-normal.woff2?url'
import latin from '@fontsource-variable/commissioner/files/commissioner-latin-full-normal.woff2?url'
import { save } from '@tauri-apps/plugin-dialog'
import { Copy, Download, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { backend, message } from '../lib/backend'
import { drawing, fontsFor, HEIGHT, WIDTH, type Alphabet, type Look, type Picture } from '../lib/picture'
import { CLASS_ORDER } from '../lib/classes'
import { picturesOf } from '../lib/share'
import { useStore } from '../lib/store'
import { mainline } from '../lib/tree'
import type { GameTree, Review, Side } from '../lib/types'

const FONTS: Record<Alphabet, string> = { latin, 'latin-ext': latinExt, cyrillic, greek }
const RANGES: Record<Alphabet, string> = { latin: 'U+0000-00FF,U+2000-206F,U+2122,U+2212', 'latin-ext': 'U+0100-02FF,U+1E00-1EFF', cyrillic: 'U+0400-045F,U+0490-0491', greek: 'U+0370-03FF' }
const NAMES: Record<Picture['kind'], string> = { game: 'The game', move: 'This move', position: 'The position' }

const files = new Map<string, Promise<string>>()
/** A file of the app as a data address, so that a picture can carry it. */
function carried(address: string) {
  let file = files.get(address)
  if (!file) {
    file = fetch(address).then((r) => r.blob()).then((blob) => new Promise<string>((done, fail) => {
      const reader = new FileReader()
      reader.onload = () => done(reader.result as string)
      reader.onerror = () => fail(reader.error)
      reader.readAsDataURL(blob)
    }))
    files.set(address, file)
  }
  return file
}

const paper = document.createElement('canvas').getContext('2d')!
const measure: Look['measure'] = (text, size, weight = 400) => {
  paper.font = `${weight} ${size}px 'Commissioner Variable', 'Segoe UI', sans-serif`
  return paper.measureText(text).width
}

async function render(picture: Picture, set: string): Promise<Blob> {
  const words = [picture.small, picture.title, picture.text, ...(picture.kind === 'game' ? picture.players.map((p) => p.name) : [])].join(' ')
  const kinds = [...'PNBRQK'].flatMap((k) => [`w${k}`, `b${k}`])
  const [pieces, fonts] = await Promise.all([
    Promise.all(kinds.map(async (k) => [k, await carried(`/pieces/${set}/${k}.svg`)] as const)),
    Promise.all(fontsFor(words).map(async (a) => `@font-face{font-family:'Commissioner Picture';font-weight:100 900;src:url(${await carried(FONTS[a])}) format('woff2');unicode-range:${RANGES[a]}}`)),
    document.fonts.load("16px 'Commissioner Variable'"),
  ])
  const style = getComputedStyle(document.documentElement)
  const colour = (name: string) => style.getPropertyValue(name).trim()
  const svg = drawing(picture, {
    light: colour('--sq-light'), dark: colour('--sq-dark'), pieces: Object.fromEntries(pieces), fonts: fonts.join(''), measure,
    colours: Object.fromEntries(CLASS_ORDER.map((c) => [c, colour(`--c-${c}`)])),
  })
  const image = new Image()
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await image.decode()
  const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT })
  canvas.getContext('2d')!.drawImage(image, 0, 0)
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error('The picture could not be made.'))), 'image/png'))
}

/** Makes a picture of the game, a move or the position. What is shown is exactly what is sent. */
export function Share({ first, onClose, ...game }: { first: Picture['kind']; tree: GameTree; review: Review | null; at: number; side: Side; onClose: () => void }) {
  const { settings, tell } = useStore()
  const { tree, review, at, side } = game
  const [opening, setOpening] = useState<string | null>(null)
  const [wanted, setKind] = useState(first)
  const [names, setNames] = useState(true)
  const [made, setMade] = useState<{ blob: Blob; address: string } | null>(null)
  const pictures = useMemo(() => picturesOf({ tree, review, at, side, opening, names }), [tree, review, at, side, opening, names])
  useEffect(() => {
    if (tree.chess960) return
    // The whole game's opening, wherever on it the board stands.
    const moves = mainline(tree).slice(1).map((id) => tree.nodes[id]!.uci)
    backend.openings({ fen: tree.nodes[0]!.fen, moves, chess960: false }).then((theory) => setOpening(theory.names.findLast(Boolean)?.name ?? null), () => {})
  }, [tree])
  const kind = pictures[wanted] ? wanted : 'position'
  const picture = pictures[kind]!
  useEffect(() => {
    let current = true
    render(picture, settings.pieces).then((blob) => {
      if (current) setMade({ blob, address: URL.createObjectURL(blob) })
    }, (e) => tell(message(e), true))
    return () => { current = false }
  }, [picture, settings.pieces, settings.board, tell])
  // The old picture stays on show until the new one takes its place.
  useEffect(() => () => { if (made) URL.revokeObjectURL(made.address) }, [made])
  useEffect(() => {
    const press = (e: KeyboardEvent) => { e.stopPropagation(); if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', press, true)
    return () => window.removeEventListener('keydown', press, true)
  }, [onClose])
  const copy = () => navigator.clipboard.write([new ClipboardItem({ 'image/png': made!.blob })]).then(() => { tell('Picture copied. Paste it into a message.'); onClose() }, () => tell('Windows did not allow copying. Save it as a file instead.', true))
  const keep = async () => {
    const path = await save({ defaultPath: `${picture.title.replace(/[<>:"/\\|?*#]/g, '')}.png`, filters: [{ name: 'Picture', extensions: ['png'] }] })
    if (path) backend.savePicture(path, made!.blob).then(() => { tell('Picture saved.'); onClose() }, (e) => tell(message(e), true))
  }
  return (
    <div className="veil over" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="card share" role="dialog" aria-label="A picture to share">
        <div className="top"><h2 className="grow">A picture to share</h2><button className="icon-btn" title="Close" onClick={onClose}><X size={18} /></button></div>
        <div className="sheet">{made && <img src={made.address} alt={`${picture.title}. ${picture.text ?? ''}`} />}</div>
        <div className="row wrap">
          {Object.keys(pictures).length > 1 && <div className="choice">{(['game', 'move', 'position'] as const).filter((k) => pictures[k]).map((k) => <button key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>{NAMES[k]}</button>)}</div>}
          <label className="grow"><input type="checkbox" checked={names} onChange={(e) => setNames(e.target.checked)} />Show who played</label>
          <button className="btn" disabled={!made} onClick={() => void keep()}><Download size={16} />Save as a file</button>
          <button className="btn main" autoFocus disabled={!made} onClick={() => void copy()}><Copy size={16} />Copy the picture</button>
        </div>
      </div>
    </div>
  )
}
