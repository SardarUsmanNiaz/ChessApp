import { expect, test } from 'vitest'
import { placement, reconcile } from './pieces'

const at = (pieces: ReturnType<typeof reconcile>, square: string) => pieces.find((p) => p.square === square)

test('reads a position', () => {
  const p = placement('4k3/8/8/8/8/8/4P3/4K2R w K - 0 1')
  expect([...p]).toEqual([['e8', 'bK'], ['e2', 'wP'], ['e1', 'wK'], ['h1', 'wR']])
})
test('a moved piece keeps its identity', () => {
  const before = reconcile([], '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1')
  const after = reconcile(before, '4k3/8/8/8/4P3/8/8/4K3 b - - 0 1')
  expect(at(after, 'e4')!.id).toBe(at(before, 'e2')!.id)
})
test('castling moves both pieces and a capture removes one', () => {
  const before = reconcile([], '4k3/8/8/8/8/8/8/4K2R w K - 0 1')
  const after = reconcile(before, '4k3/8/8/8/8/8/8/5RK1 b - - 1 1')
  expect([at(after, 'g1')!.id, at(after, 'f1')!.id]).toEqual([at(before, 'e1')!.id, at(before, 'h1')!.id])
  expect(reconcile(before, '4k3/8/8/8/8/8/8/4K3 w - - 0 1')).toHaveLength(2)
})
test('of two identical pieces the nearer one moves', () => {
  const before = reconcile([], '4k3/8/8/8/8/8/8/N3K2N w - - 0 1')
  const after = reconcile(before, '4k3/8/8/8/8/6N1/8/N3K3 b - - 0 1')
  expect(at(after, 'g3')!.id).toBe(at(before, 'h1')!.id)
})
