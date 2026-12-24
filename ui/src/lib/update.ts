/** A newer version of the app, as the shell reports it. */
export interface Offer { version: string; notes: string; size: number | null; ready: boolean }
/** How the update went that the app was closed for. */
export interface Updated { version: string; notes: string; done: boolean }
export interface Update extends Offer { stage: 'found' | 'loading' | 'ready' | 'installing'; got: number; total: number }

export interface Block { list: boolean; lines: string[] }

/** Release notes are written once, for GitHub. This keeps their paragraphs and lists and drops the rest. */
export function noteBlocks(notes: string): Block[] {
  const blocks: Block[] = []
  let open = false
  for (const raw of notes.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) { open = false; continue }
    const list = /^[-*] /.test(line)
    const text = line.replace(/^([-*]|#+) /, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\*\*|`/g, '')
    const last = blocks.at(-1)
    if (list && last?.list) last.lines.push(text)
    else if (!list && open && last) last.lines.push(`${last.lines.pop()} ${text}`)
    else blocks.push({ list, lines: [text] })
    open = true
  }
  return blocks
}

export const inMegabytes = (bytes: number) => `${Math.max(1, Math.round(bytes / 1_000_000))} MB`

export const shareLoaded = (got: number, total: number) => (total ? Math.min(100, Math.round((got / total) * 100)) : null)
