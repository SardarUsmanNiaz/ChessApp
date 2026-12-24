// Makes sense of whatever a player pastes: a position, a game, several games, or a link to one.
import { readPgn, viewOf } from './rules'
import { newTree } from './tree'
import type { GameTree } from './types'

export type Reading = { kind: 'position' | 'game'; tree: GameTree } | { kind: 'games'; count: number } | { kind: 'link' } | null

export function readText(text: string): Reading {
  const clean = text.trim()
  if (!clean) return null
  if (/^(https?:\/\/)?(www\.)?(lichess\.org|chess\.com)\/\S+$/.test(clean)) return { kind: 'link' }
  if (/^([pnbrqkPNBRQK1-8]+\/){7}[pnbrqkPNBRQK1-8]+(\s+[wb].*)?$/.test(clean)) {
    // Positions copied from books and sites often leave out the last fields.
    const given = clean.split(/\s+/)
    const fen = ['', 'w', '-', '-', '0', '1'].map((usual, i) => given[i] ?? usual).join(' ')
    try {
      viewOf(fen, false)
      return { kind: 'position', tree: newTree(fen) }
    } catch {
      return null
    }
  }
  const games = readPgn(clean)[0].filter((t) => t.nodes.length > 1)
  if (games.length > 1) return { kind: 'games', count: games.length }
  return games[0] ? { kind: 'game', tree: games[0] } : null
}
