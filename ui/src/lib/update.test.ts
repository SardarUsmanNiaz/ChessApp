import { describe, expect, test } from 'vitest'
import { inMegabytes, noteBlocks, shareLoaded } from './update'

describe('release notes', () => {
  test('are read as paragraphs and lists', () => {
    expect(noteBlocks('A coach that tells you why.\nIt never guesses.\n\n- Reasons for mistakes\n- Your habits\n\nThank you.')).toEqual([
      { list: false, lines: ['A coach that tells you why. It never guesses.'] },
      { list: true, lines: ['Reasons for mistakes', 'Your habits'] },
      { list: false, lines: ['Thank you.'] },
    ])
  })
  test('lose the marks that only make sense on GitHub', () => {
    expect(noteBlocks('## What is new\n\n- **Coach.** Says `why`, see [the guide](https://example.org)\n  in detail')).toEqual([
      { list: false, lines: ['What is new'] },
      { list: true, lines: ['Coach. Says why, see the guide in detail'] },
    ])
  })
  test('may be missing', () => expect(noteBlocks('')).toEqual([]))
})

describe('the download', () => {
  test('is measured in whole megabytes', () => {
    expect(inMegabytes(169_156_585)).toBe('169 MB')
    expect(inMegabytes(400_000)).toBe('1 MB')
  })
  test('has a share only when its size is known', () => {
    expect(shareLoaded(50, 200)).toBe(25)
    expect(shareLoaded(250, 200)).toBe(100)
    expect(shareLoaded(50, 0)).toBeNull()
  })
})
