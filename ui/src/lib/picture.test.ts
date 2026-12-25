import { describe, expect, test } from 'vitest'
import { cut, drawing, fontsFor, GRAINS, wrap, type Look, type Picture } from './picture'

const measure = (text: string, size: number) => text.length * size * 0.5
const look: Look = { light: '#eee', dark: '#555', pieces: { wK: 'data:wK', bK: 'data:bK', wP: 'data:wP' }, fonts: '', measure }
const base = { fen: '4k3/8/8/8/8/8/4P3/4K3 w - - 0 1', side: 'white' as const, last: 'e2e4', small: 'Lichess, 2026', title: 'White won in 34 moves' }
const players = [{ side: 'white' as const, name: 'Anna', rating: '1500', accuracy: 91.4 }, { side: 'black' as const, name: 'Ben', rating: null, accuracy: null }]
const game: Picture = { ...base, kind: 'game', players, chances: [50, 60, 80, 100], pins: [{ at: 2, kind: 'blunder' }], text: 'White was ahead from move 12 on.' }

describe('breaking text into lines', () => {
  test('happens between words, within the width', () => {
    expect(wrap('one two three four', 40, 10, 9, measure)).toEqual(['one two', 'three', 'four'])
    expect(wrap('one two', 400, 10, 9, measure)).toEqual(['one two'])
    expect(wrap('', 400, 10, 9, measure)).toEqual([])
  })
  test('ends with dots when there is no more room', () => {
    expect(wrap('one two three four five', 40, 10, 2, measure)).toEqual(['one two', 'three…'])
  })
  test('cuts a single word that is too long', () => {
    expect(wrap('averyveryverylongname', 40, 10, 1, measure)).toEqual(['averyve…'])
  })
})

test('a name is cut by letters, so that most of it stays', () => {
  expect(cut('Maximilian Longname', 60, 10, measure)).toBe('Maximilian…')
  expect(cut('Maximilian Longname', 70, 10, measure)).toBe('Maximilian Lo…')
  expect(cut('Max', 70, 10, measure)).toBe('Max')
})

describe('the drawing', () => {
  test('is a picture of 1600 by 900 that brings everything along', () => {
    const svg = drawing(game, look)
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"[^>]* viewBox="0 0 1600 900"/)
    expect(svg).not.toMatch(/href="(?!data:)/)
    expect(svg.match(/<image /g)).toHaveLength(3)
  })
  test('shows both accuracies, and none where there was too little to measure', () => {
    const svg = drawing(game, look)
    expect(svg).toContain('>91<')
    expect(svg).toContain('>–<')
    expect(svg).toContain('Anna')
  })
  test('leaves accuracy out when nobody has one', () => {
    const svg = drawing({ ...game, players: players.map((p) => ({ ...p, accuracy: null })) }, look)
    expect(svg).not.toMatch(/>–<|accuracy/)
  })
  test('starts at the top of the board, with or without a line above the title', () => {
    const top = (picture: Picture) => { const [, y, size] = /<text x="890" y="([\d.]+)" font-size="(\d+)"/.exec(drawing(picture, look))!; return Number(y) - Number(size) * 0.72 }
    for (const small of ['Philidor Defense', '']) expect(Math.abs(top({ ...game, small }) - 88)).toBeLessThan(3)
  })
  test('is safe with any name', () => {
    const svg = drawing({ ...game, players: [{ ...players[0]!, name: '<b>"A&B"\u0007' }, players[1]!] }, look)
    expect(svg).toContain('&lt;b&gt;&quot;A&amp;B&quot;')
    expect(svg).not.toMatch(/<b>|\u0007/)
  })
  test('puts the mark of a move on its square, from either side', () => {
    const move: Picture = { ...base, kind: 'move', badge: 'brilliant', text: 'It wins the queen.' }
    expect(drawing(move, look)).toContain('data-mark="4 4"')
    expect(drawing({ ...move, side: 'black' }, look)).toContain('data-mark="3 3"')
  })
  test('holds one, two, four and eight grains', () => {
    expect(GRAINS.map((g) => g.length)).toEqual([1, 2, 4, 8])
    expect(drawing(game, look).match(/data-grain/g)).toHaveLength(15)
  })
})

test('letters from other alphabets bring their own font', () => {
  expect(fontsFor('Anna 1. e4')).toEqual(['latin'])
  expect(fontsFor('Łukasz')).toEqual(['latin', 'latin-ext'])
  expect(fontsFor('Анна Ελένη')).toEqual(['latin', 'cyrillic', 'greek'])
})
