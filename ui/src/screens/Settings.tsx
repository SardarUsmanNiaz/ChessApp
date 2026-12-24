import { openUrl } from '@tauri-apps/plugin-opener'
import type { CSSProperties, ReactNode } from 'react'
import { sounds } from '../lib/sound'
import { useStore, type Settings as Values } from '../lib/store'

export function Settings() {
  const { settings, change } = useStore()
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
      </div>
      <p className="faint" style={{ maxWidth: '68ch' }}>
        Analysis by Stockfish 19, free software under the GPL (<button style={{ textDecoration: 'underline' }} onClick={() => void openUrl('https://github.com/official-stockfish/Stockfish/tree/sf_19')}>source code</button>).
        Human-like play by Maia-2 from the University of Toronto. Openings from Lichess. Pieces by Maurizio Monge, Colin M.L. Burnett, Alexis Luengas and RhosGFX.
      </p>
    </div>
  )
}
