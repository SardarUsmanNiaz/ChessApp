import { open } from '@tauri-apps/plugin-dialog'
import { ClipboardPaste, FolderOpen } from 'lucide-react'
import { useState } from 'react'
import { NOT_CHESS, openCopied, openFile, openText } from '../lib/files'
import { readText } from '../lib/reading'

/** The place to bring a game in: paste it, type it, or open a file. */
export function Intake({ rows = 4 }: { rows?: number }) {
  const [text, setText] = useState('')
  const [refused, setRefused] = useState(false)
  const read = text.trim() ? readText(text) : null
  const go = async (what: string) => {
    const ok = await openText(what)
    setRefused(!ok)
    if (ok) setText('')
  }
  const file = async () => {
    const path = await open({ filters: [{ name: 'Chess games', extensions: ['pgn', 'txt'] }] })
    if (typeof path === 'string') void openFile(path)
  }
  const label = read && { position: 'Open this position', game: 'Open this game', games: read.kind === 'games' ? `Add ${read.count} games to your library` : '', link: 'Open this link' }[read.kind]
  return (
    <form className="intake" onSubmit={(e) => { e.preventDefault(); void go(text) }}>
      <textarea className="field" rows={rows} spellCheck={false} aria-label="Paste a game or position" aria-invalid={refused}
        placeholder={'Paste a game (PGN), a position (FEN),\nor a Lichess game link'} value={text}
        onChange={(e) => { setText(e.target.value); setRefused(false) }}
        // A paste that makes sense opens at once; there is nothing left to confirm.
        onPaste={(e) => { const pasted = e.clipboardData.getData('text'); if (!text.trim() && readText(pasted)) { e.preventDefault(); void go(pasted) } }}
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && read) { e.preventDefault(); void go(text) } }} />
      {refused && <p className="bad-text" role="alert">{NOT_CHESS}</p>}
      <div className="row wrap">
        {label ? <button className="btn main">{label}</button> : <button type="button" className="btn main" onClick={() => void openCopied()}><ClipboardPaste size={17} />Paste</button>}
        <button type="button" className="btn" onClick={() => void file()}><FolderOpen size={17} />Open a file</button>
      </div>
    </form>
  )
}
