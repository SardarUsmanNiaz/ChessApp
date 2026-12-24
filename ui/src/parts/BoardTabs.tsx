import { Plus, X } from 'lucide-react'
import { useEffect } from 'react'
import { titleOf } from '../lib/boards'
import { allBoards, useStore } from '../lib/store'

/** The open boards, like tabs in a browser. */
export function BoardTabs() {
  const store = useStore()
  const { board, showBoard, closeBoard, newBoard, reviewing } = store
  const boards = allBoards(store)
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const step = e.key === 'Tab' ? (e.shiftKey ? -1 : 1) : 0
      const key = e.key.toLowerCase()
      if (key === 't') newBoard()
      else if (key === 'w') closeBoard(board)
      else if (step && boards.length > 1) showBoard(boards[(boards.findIndex((b) => b.id === board) + step + boards.length) % boards.length]!.id)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', press)
    return () => window.removeEventListener('keydown', press)
  })
  return (
    <div className="board-tabs" role="tablist" aria-label="Open boards">
      {boards.map((b) => {
        const title = titleOf(b)
        return (
          <div key={b.id} className="board-tab" data-front={b.id === board || undefined} onAuxClick={(e) => e.button === 1 && closeBoard(b.id)}>
            <button role="tab" aria-selected={b.id === board} title={title} onClick={() => showBoard(b.id)}>{reviewing?.board === b.id && <i className="working" />}<span className="cut">{title}</span></button>
            <button className="close" title="Close (Ctrl+W)" aria-label={`Close ${title}`} onClick={() => closeBoard(b.id)}><X size={14} /></button>
          </div>
        )
      })}
      <button className="new-board" title="New board (Ctrl+T)" onClick={newBoard}><Plus size={16} />New board</button>
    </div>
  )
}
