import { SITES, useStore, type Site } from '../lib/store'

/** Connects public accounts by username. No password is ever needed. */
export function Accounts() {
  const { settings, change, sync, syncing } = useStore()
  return (
    <div className="accounts">
      {(Object.entries(SITES) as [Site, string][]).map(([site, label]) => {
        const added = syncing[site]
        const busy = added !== undefined
        return (
          <form key={site} className="account" onSubmit={(e) => { e.preventDefault(); void sync(site) }}>
            <h3>{label}</h3>
            <div className="row">
              <input className="field" aria-label={`${label} username`} placeholder="Your username" spellCheck={false} disabled={busy} value={settings[site]} onChange={(e) => change({ [site]: e.target.value })} />
              <button className="btn main" disabled={!settings[site].trim() || busy}>{busy ? (added ? `${added} games…` : 'Looking…') : 'Sync games'}</button>
            </div>
          </form>
        )
      })}
    </div>
  )
}
