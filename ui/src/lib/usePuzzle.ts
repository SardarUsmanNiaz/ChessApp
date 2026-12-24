import { useEffect, useMemo, useState } from 'react'
import { playMove, viewOf } from './rules'
import { sounds, soundForMove } from './sound'

export type PuzzleState = 'watch' | 'yours' | 'wrong' | 'solved' | 'shown'

/**
 * Plays through a puzzle whose first move is the opponent's. `onResult` fires once: with
 * false at the first wrong move or any help, or with true when solved without either.
 */
export function usePuzzle(start: string, moves: string[], onResult: (solved: boolean) => void, quick = false) {
  const [line, setLine] = useState(moves)
  const [played, setPlayed] = useState(0)
  const [wrong, setWrong] = useState(false)
  const [reported, setReported] = useState(false)
  const [showing, setShowing] = useState(false)
  const [hint, setHint] = useState(false)
  const positions = useMemo(() => {
    const fens = [start]
    for (const uci of line) fens.push(playMove(fens.at(-1)!, uci, false)!.view.fen)
    return fens
  }, [start, line])
  const fen = positions[played]!
  const view = viewOf(fen, false)
  const over = played >= line.length
  const theirs = played % 2 === 0
  const report = (solved: boolean) => {
    if (reported) return
    setReported(true)
    onResult(solved)
  }
  const advance = () => {
    const move = view.moves.find((m) => m.uci === line[played])
    if (move) soundForMove(move)
    setPlayed(played + 1)
    setHint(false)
  }

  useEffect(() => {
    if (over || (!theirs && !showing)) return
    const timer = setTimeout(advance, played === 0 ? (quick ? 260 : 650) : showing ? 750 : quick ? 200 : 380)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [played, showing])

  const state: PuzzleState = over ? (showing ? 'shown' : 'solved') : theirs || showing ? 'watch' : wrong ? 'wrong' : 'yours'
  const answer = line[played]
  const last = played ? line[played - 1]! : null
  return {
    fen, view, state, played,
    last: last ? { from: last.slice(0, 2), to: last.slice(2, 4) } : null,
    hint: hint && answer ? answer.slice(0, 2) : null,
    play: (uci: string) => {
      const attempt = playMove(fen, uci, false)
      if (!attempt) return
      // Any checkmate is as good as the one in the book.
      const mates = attempt.view.outcome === 'whiteMates' || attempt.view.outcome === 'blackMates'
      if (uci !== answer && !mates) {
        sounds.wrong()
        setWrong(true)
        report(false)
        return
      }
      setWrong(false)
      if (uci !== answer) setLine([...line.slice(0, played), uci])
      if (played + 1 >= line.length || mates) {
        report(true)
        setTimeout(sounds.right, 130)
      }
      soundForMove(attempt.played)
      setPlayed(played + 1)
      setHint(false)
    },
    help: () => { setHint(true); report(false) },
    reveal: () => { setShowing(true); report(false) },
  }
}
