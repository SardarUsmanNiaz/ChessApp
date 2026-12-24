import { X } from 'lucide-react'
import { useState } from 'react'
import { inMegabytes, noteBlocks, shareLoaded } from '../lib/update'
import { useUpdate } from '../lib/updater'

export function Notes({ text }: { text: string }) {
  return <div className="release-notes">{noteBlocks(text).map((b, i) => (b.list ? <ul key={i}>{b.lines.map((l) => <li key={l}>{l}</li>)}</ul> : <p key={i}>{b.lines[0]}</p>))}</div>
}

/** Offers a newer version. It never starts a download or closes the app without being asked. */
export function UpdateOffer({ onLater }: { onLater?: () => void }) {
  const { update, download, cancel, install } = useUpdate()
  const [reading, setReading] = useState(!onLater)
  if (!update) return null
  const { stage, version, notes, size, got, total } = update
  const share = shareLoaded(got, total)
  return (
    <section className="update">
      <div className="row">
        <div className="grow">
          <strong>{stage === 'found' ? `Version ${version} is here` : stage === 'loading' ? `Downloading version ${version}` : stage === 'ready' ? `Version ${version} is ready` : `Installing version ${version}`}</strong>
          <p>{stage === 'found' ? `${size ? `A download of ${inMegabytes(size)}. ` : ''}Your games and progress stay as they are.`
            : stage === 'loading' ? `${inMegabytes(got)}${total ? ` of ${inMegabytes(total)}` : ''}. You can carry on meanwhile.`
              : stage === 'ready' ? 'The app closes for a moment and opens again with your boards as they are.' : 'The app opens again by itself.'}</p>
        </div>
        {stage === 'found' && <button className="btn main" onClick={() => void download()}>Download</button>}
        {stage === 'loading' && <button className="btn" onClick={cancel}>Cancel</button>}
        {stage === 'ready' && <button className="btn main" onClick={() => void install()}>Install and reopen</button>}
        {notes && onLater && <button className="btn plain" aria-expanded={reading} onClick={() => setReading(!reading)}>What is new</button>}
        {onLater && stage !== 'installing' && <button className="icon-btn" aria-label="Later" title="Later. It stays under Settings." onClick={onLater}><X size={18} /></button>}
      </div>
      {stage === 'loading' && <div className="progress" role="progressbar" aria-label="Download" aria-valuenow={share ?? undefined}><i style={{ width: `${share ?? 0}%` }} /></div>}
      {reading && notes && <Notes text={notes} />}
    </section>
  )
}

/** On Home: a newer version to get, or what the one just installed brought. */
export function UpdateStrip() {
  const { update, later, updated } = useUpdate()
  if (updated) return (
    <section className="update">
      <div className="row"><strong className="grow">You now have version {updated.version}</strong><button className="icon-btn" aria-label="Close" onClick={() => useUpdate.setState({ updated: null })}><X size={18} /></button></div>
      <Notes text={updated.notes} />
    </section>
  )
  return update && !later ? <UpdateOffer onLater={() => useUpdate.setState({ later: true })} /> : null
}
