import type { ReactNode } from 'react'
import { Board, type Arrow } from '../board/Board'
import { useStore } from '../lib/store'
import type { MoveInfo, Side } from '../lib/types'

/** Board on the left, task on the right: the layout every kind of practice shares. */
export function PracticeTable({ fen, moves, side, live, last, check, arrows, mark, onMove, children, footer }: {
  fen: string; moves: MoveInfo[]; side: Side; live: boolean; last: { from: string; to: string } | null; check: boolean
  arrows?: Arrow[]; mark?: ReactNode; onMove: (uci: string) => void; children: ReactNode; footer: ReactNode
}) {
  const { settings } = useStore()
  return (
    <div className="table">
      <div className="side-board">
        <div className="stage">
          <Board fen={fen} moves={moves} orientation={side} movable={live ? side : null} lastMove={last} check={check} arrows={arrows}
            pieceSet={settings.pieces} coordinates={settings.coordinates} onMove={onMove} />
        </div>
      </div>
      <aside className="panel">
        <div className="panel-body task">{children}</div>
        {mark}
        <div className="transport">{footer}</div>
      </aside>
    </div>
  )
}
