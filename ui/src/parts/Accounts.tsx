import { useState } from 'react'
import { backend, message } from '../lib/backend'
import { useStore } from '../lib/store'

const SITES = [['chesscom', 'Chess.com'], ['lichess', 'Lichess']] as const

/** Connects public accounts by username. No password is ever needed. */
export function Accounts({ onSynced }: { onSynced: () => void }) {
  const { settings, change, tell } = useStore()
  const [busy, setBusy] = useState<Record<string, number>>({})
  const sync = async (site: 'chesscom' | 'lichess', label: string) => {
    const user = settings[site].trim()
    if (!user || site in busy) return
    setBusy((b) => ({ ...b, [site]: 0 }))
    try {
      const added = await backend.sync(site, user, (n) => { setBusy((b) => ({ ...b, [site]: n })); onSynced() })
      tell(added ? `${added} new ${added === 1 ? 'game' : 'games'} from ${label}.` : `You are up to date with ${label}.`)
      onSynced()
    } catch (e) {
      tell(message(e), true)
    } finally {
      setBusy(({ [site]: _, ...rest }) => rest)
    }
  }
  return (
    <div className="accounts">
      {SITES.map(([site, label]) => (
        <form key={site} className="account" onSubmit={(e) => { e.preventDefault(); void sync(site, label) }}>
          <h3>{label}</h3>
          <div className="row">
            <input className="field" aria-label={`${label} username`} placeholder="Your username" spellCheck={false} value={settings[site]} onChange={(e) => change({ [site]: e.target.value })} />
            <button className="btn main" disabled={!settings[site].trim() || site in busy}>{site in busy ? (busy[site] ? `${busy[site]} games` : 'Looking…') : 'Sync games'}</button>
          </div>
        </form>
      ))}
    </div>
  )
}
