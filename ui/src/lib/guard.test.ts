import { describe, expect, test } from 'vitest'
import { tooFar } from './guard'
import type { Score } from './types'

const cp = (value: number): Score => ({ kind: 'cp', value })
const mate = (value: number): Score => ({ kind: 'mate', value })

describe('asking “Are you sure?”', () => {
  test('when a move gives away a piece or more', () => {
    expect(tooFar(cp(30), cp(-300), 'white')).toBe(true)
    expect(tooFar(cp(-30), cp(300), 'black')).toBe(true)
  })
  test('when a move walks into mate', () => {
    expect(tooFar(cp(0), mate(-2), 'white')).toBe(true)
    expect(tooFar(cp(0), mate(2), 'black')).toBe(true)
  })
  test('when a won game is thrown away', () => {
    expect(tooFar(cp(500), cp(0), 'white')).toBe(true)
  })
  test('not for small mistakes', () => {
    expect(tooFar(cp(30), cp(-90), 'white')).toBe(false)
    expect(tooFar(cp(-30), cp(90), 'black')).toBe(false)
  })
  test('not while the game stays won, or was lost already', () => {
    expect(tooFar(mate(3), cp(900), 'white')).toBe(false)
    expect(tooFar(cp(1200), cp(600), 'white')).toBe(false)
    expect(tooFar(cp(-900), mate(-3), 'white')).toBe(false)
  })
  test('not when a move is better than expected', () => {
    expect(tooFar(cp(0), cp(400), 'white')).toBe(false)
  })
})
