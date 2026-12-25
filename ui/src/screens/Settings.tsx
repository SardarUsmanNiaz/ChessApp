import { getVersion } from '@tauri-apps/api/app'
import { ask, open, save } from '@tauri-apps/plugin-dialog'
import { openUrl } from '@tauri-apps/plugin-opener'
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { backend, message } from '../lib/backend'
import { sounds } from '../lib/sound'
import { useStore, type Settings as Values } from '../lib/store'
import { useUpdate } from '../lib/updater'
import { Logo } from '../parts/Logo'
import { UpdateOffer } from '../parts/Update'

export function Settings() {
  const { settings, change, tell, load } = useStore()
  const { update, looking, look } = useUpdate()
  const [version, setVersion] = useState('')
  useEffect(() => { getVersion().then(setVersion, () => {}) }, [])
  const backUp = async () => {
    const path = await save({ defaultPath: `Sessa Chess ${new Date().toISOString().slice(0, 10)}.backup`, filters: [{ name: 'Library backup', extensions: ['backup'] }] })
    if (path) backend.backUp(path).then(() => tell('Backup saved.'), (e) => tell(message(e), true))
  }
  const restore = async () => {
    const path = await open({ filters: [{ name: 'Library backup', extensions: ['backup'] }] })
    if (typeof path !== 'string') return
    const sure = await ask('Everything in your library now is replaced by the backup.', { title: 'Restore this backup?', kind: 'warning', okLabel: 'Restore', cancelLabel: 'Keep my library' })
    if (sure) backend.restore(path).then(async () => { await load(); tell('Backup restored.') }, (e) => tell(message(e), true))
  }
  const choose = <K extends keyof Values>(key: K, options: [Values[K], string][]) => (
    <div className="choice" style={{ justifySelf: 'start' }}>
      {options.map(([value, label]) => <button key={label} aria-pressed={settings[key] === value} onClick={() => change({ [key]: value })}>{label}</button>)}
    </div>
  )
  const swatches = <K extends 'board' | 'pieces'>(key: K, options: [Values[K], string][], draw: (v: Values[K]) => ReactNode) => (
    <div className="swatches">
      {options.map(([value, label]) => <button key={label} aria-pressed={settings[key] === value} onClick={() => change({ [key]: value })}>{draw(value)}{label}</button>)}
    </div>
  )
  const pair = (set: string) => <><img src={`/pieces/${set}/wN.svg`} alt="" /><img src={`/pieces/${set}/bK.svg`} alt="" /></>
  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <header><h1>Settings</h1></header>
      {update && <UpdateOffer />}
      <div className="options">
        <span>Theme</span>{choose('theme', [['system', 'Match Windows'], ['dark', 'Dark'], ['light', 'Light']])}
        <span>Board</span>
        {swatches('board', [['baize', 'Baize'], ['walnut', 'Walnut'], ['slate', 'Slate'], ['rosewood', 'Rosewood'], ['contrast', 'High contrast']], (v) => <span className="preview" data-board={v}>{pair(settings.pieces)}</span>)}
        <span>Pieces</span>
        {swatches('pieces', [['staunton', 'Staunton'], ['classic', 'Classic'], ['club', 'Club'], ['rosewood', 'Rosewood']], (v) => <span className="preview">{pair(v)}</span>)}
        <span>Coordinates</span>{choose('coordinates', [[true, 'Show'], [false, 'Hide']])}
        <span>Sound</span>
        <input type="range" min={0} max={1} step={0.05} value={settings.volume} style={{ '--share': `${settings.volume * 100}%` } as CSSProperties} aria-label="Volume" onChange={(e) => change({ volume: +e.target.value })} onPointerUp={() => sounds.move()} />
        <span>Review depth <small>Deeper is slower and more exact</small></span>
        {choose('reviewNodes', [[250_000, 'Quick'], [700_000, 'Standard'], [2_500_000, 'Deep']])}
        <span>Engine lines</span>{choose('engineLines', [[1, '1'], [2, '2'], [3, '3'], [5, '5']])}
        <span>Your rating <small>Helps bots judge you as an opponent</small></span>
        <input className="field" style={{ width: 110 }} type="number" min={400} max={3000} step={50} value={settings.rating} aria-label="Your rating" onChange={(e) => change({ rating: Math.max(100, +e.target.value || 1200) })} />
        <span>Bots talk <small>Only about what happened, never a hint</small></span>{choose('talk', [[true, 'Yes'], [false, 'No']])}
        <span>Warn me <small>“Are you sure?” before a big mistake against a bot</small></span>{choose('guard', [[true, 'Yes'], [false, 'No']])}
        <span>Premoves <small>In games with a clock, choose your next move while the bot thinks</small></span>{choose('premoves', [[true, 'Yes'], [false, 'No']])}
        <span>New versions <small>The app asks GitHub which version is newest</small></span>
        <div className="row wrap">{choose('updates', [[true, 'Look at each start'], [false, 'Only when I ask']])}{!update && <button className="btn" disabled={looking} onClick={() => void look()}>{looking ? 'Looking…' : 'Look now'}</button>}</div>
      </div>
      <section>
        <h2>Keyboard</h2>
        <dl className="keys">
          <dt>Nf3, exd5, O-O</dt><dd>Type a move to play it</dd>
          <dt>Left, Right</dt><dd>Step through a game</dd>
          <dt>Up, Down</dt><dd>Go to the start or the end</dd>
          <dt>Escape</dt><dd>Cancel a premove, as a right click does</dd>
          <dt>T</dt><dd>Turn the board</dd>
          <dt>Ctrl+T, Ctrl+W</dt><dd>Open a new board, close this one</dd>
          <dt>Ctrl+Tab</dt><dd>Go to the next open board</dd>
          <dt>Ctrl+1 to 8</dt><dd>Go to a place in the app</dd>
          <dt>Ctrl+K</dt><dd>Search everything</dd>
          <dt>Ctrl+V</dt><dd>Open a copied game, position or Lichess link</dd>
        </dl>
      </section>
      <section>
        <h2>Your library</h2>
        <p className="quiet" style={{ margin: '4px 0 12px' }}>Games, reviews and training live on this computer. A backup holds all of it in one file.</p>
        <div className="row"><button className="btn" onClick={() => void backUp()}>Save a backup</button><button className="btn" onClick={() => void restore()}>Restore a backup</button></div>
      </section>
      <section className="about">
        <Logo />
        <div>
          <h2>Sessa Chess</h2>
          <p>In the legend, Sessa invented chess and asked for a small reward: one grain of wheat on the first square, two on the second, four on the third, and so on. No king could pay it. Every move adds up.</p>
          {version && <p className="version">Version {version}</p>}
        </div>
      </section>
      <p className="faint" style={{ maxWidth: '68ch' }}>
        Analysis by Stockfish 19, free software under the GPL (<button style={{ textDecoration: 'underline' }} onClick={() => void openUrl('https://github.com/official-stockfish/Stockfish/tree/sf_19')}>source code</button>).
        Human-like play by Maia-2 from the University of Toronto. Openings from Lichess. Pieces by Maurizio Monge, Colin M.L. Burnett (CC BY-SA 3.0), Alexis Luengas and RhosGFX.
        {' '}<button style={{ textDecoration: 'underline' }} onClick={() => void backend.showNotices().catch((e) => tell(message(e), true))}>All licences</button>
      </p>
    </div>
  )
}
