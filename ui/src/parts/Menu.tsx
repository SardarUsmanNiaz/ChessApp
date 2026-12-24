import { useEffect, useRef, useState, type ReactNode } from 'react'

export interface Choice { label: string; hint?: string; icon?: ReactNode; run: () => void; disabled?: boolean }

/** A button that opens a short list of actions. */
export function Menu({ title, icon, choices }: { title: string; icon: ReactNode; choices: Choice[] }) {
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    box.current?.querySelector<HTMLElement>('.menu button:not(:disabled)')?.focus()
    const outside = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }
    const press = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus() }
      const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
      if (!step) return
      e.preventDefault()
      e.stopPropagation()
      const items = [...box.current!.querySelectorAll<HTMLElement>('.menu button:not(:disabled)')]
      items[(items.indexOf(document.activeElement as HTMLElement) + step + items.length) % items.length]?.focus()
    }
    window.addEventListener('pointerdown', outside)
    window.addEventListener('keydown', press, true)
    return () => { window.removeEventListener('pointerdown', outside); window.removeEventListener('keydown', press, true) }
  }, [open])
  return (
    <div className="menu-seat" ref={box}>
      <button className="icon-btn" title={title} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>{icon}</button>
      {open && (
        <div className="menu" role="menu">
          {choices.map((c) => <button key={c.label} role="menuitem" disabled={c.disabled} onClick={() => { setOpen(false); c.run() }}>{c.icon}<span>{c.label}</span>{c.hint && <small>{c.hint}</small>}</button>)}
        </div>
      )}
    </div>
  )
}
