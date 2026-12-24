import { useEffect, useState } from 'react'
import { backend, message } from '../lib/backend'
import { useStore } from '../lib/store'
import { movesTo } from '../lib/tree'
import type { Snapshot } from '../lib/types'

/** Live analysis of the position being shown, restarted whenever that position changes. */
export function useEngine(on: boolean) {
  const { tree, at, settings, tell } = useStore()
  const [snapshot, setSnapshot] = useState<(Snapshot & { fen: string }) | null>(null)
  const fen = tree.nodes[at]!.fen
  useEffect(() => {
    if (!on) return
    let current = true
    const show = (s: Snapshot) => { if (current && s.lines.length) setSnapshot({ ...s, fen }) }
    const setup = { fen: tree.nodes[0]!.fen, moves: movesTo(tree, at), chess960: tree.chess960 }
    // A short pause, so stepping quickly through a game does not start a search per move.
    const wait = setTimeout(() => {
      backend.analyse(setup, { kind: 'depth', value: 40 }, settings.engineLines, show).then(show, (e) => {
        if (current) tell(message(e), true)
      })
    }, 90)
    return () => {
      current = false
      clearTimeout(wait)
      void backend.stopAnalysis()
    }
    // Only the position matters: comments and glyphs must not restart the engine.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [on, fen, settings.engineLines])
  return snapshot?.fen === fen ? snapshot : null
}
