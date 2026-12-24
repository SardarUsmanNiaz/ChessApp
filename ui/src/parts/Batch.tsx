import { useStore } from '../lib/store'

/** Reviews several games in a row, so patterns show up without opening each one. */
export function Batch() {
  const { batch, reviewMany, stopBatch } = useStore()
  if (!batch) return <button className="btn" onClick={() => void reviewMany(10)}>Review 10 games</button>
  return <button className="btn" onClick={stopBatch}>Reviewing {Math.min(batch.done + 1, batch.total)} of {batch.total}. Stop</button>
}
