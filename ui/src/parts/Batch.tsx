import { useEffect, useState } from 'react'
import { backend } from '../lib/backend'
import { useStore } from '../lib/store'

const AT_ONCE = 10

/** Reviews several games in a row, so patterns show up without opening each one. Not there when none are left. */
export function Batch() {
  const { batch, reviewMany, stopBatch, libraryVersion } = useStore()
  const [left, setLeft] = useState(0)
  useEffect(() => { backend.games({ reviewed: false, limit: 1, offset: 0 }).then((page) => setLeft(page.total), () => {}) }, [libraryVersion])
  if (batch) return <button className="btn" onClick={stopBatch}>Reviewing {Math.min(batch.done + 1, batch.total)} of {batch.total}. Stop</button>
  const count = Math.min(left, AT_ONCE)
  return count > 0 && <button className="btn" onClick={() => void reviewMany(count)}>Review {count === 1 ? '1 game' : `${count} games`}</button>
}
