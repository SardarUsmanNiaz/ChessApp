import { backend, message } from './backend'
import { readText } from './reading'
import { readPgn } from './rules'
import { useStore } from './store'
import type { GameTree } from './types'

/** Adds every game in a PGN text to the library. */
async function importGames(text: string) {
  const { settings, tell } = useStore.getState()
  const { added, found, problems } = await backend.importPgn(text, settings.chesscom || settings.lichess || null)
  if (!found) tell(problems[0] ?? 'There are no games in that file.', true)
  else tell(`${added} new ${added === 1 ? 'game' : 'games'} added${found > added ? `, ${found - added} already here` : ''}${problems.length ? `, ${problems.length} could not be read` : ''}.`)
  useStore.setState((s) => ({ libraryVersion: s.libraryVersion + 1 }))
}

export const importFile = (path: string) =>
  backend.readFile(path).then(importGames).catch((e) => useStore.getState().tell(message(e), true))

const showGame = (tree: GameTree) => useStore.getState().openTree(tree, 0, { tab: 'review' })

/** Opens anything that was pasted. False when it is not chess. */
export async function openText(text: string): Promise<boolean> {
  const { openTree, openGame, go, tell } = useStore.getState()
  const read = readText(text)
  if (!read) return false
  // An earlier complaint about something unreadable no longer applies.
  if (useStore.getState().notice?.bad) useStore.setState({ notice: null })
  try {
    if (read.kind === 'position') openTree(read.tree, 0)
    else if (read.kind === 'game') showGame(read.tree)
    else if (read.kind === 'games') {
      go('library')
      await importGames(text)
    } else {
      const found = await backend.openLink(text)
      if (!found) tell('That link does not lead to a single game.', true)
      else if (found.kind === 'saved') await openGame(found.value)
      else {
        const tree = readPgn(found.value)[0][0]
        if (tree) showGame(tree)
      }
    }
  } catch (e) {
    tell(message(e), true)
  }
  return true
}

export const NOT_CHESS = 'That is not a game (PGN), a position (FEN) or a link to a game.'

/** For Paste buttons: opens whatever the player has copied. */
export async function openCopied() {
  const { tell } = useStore.getState()
  try {
    if (!(await openText(await backend.copiedText()))) tell(NOT_CHESS, true)
  } catch (e) {
    tell(message(e), true)
  }
}

/** Opens a file from Windows: a single game goes on the board, a collection into the library. */
export async function openFile(path: string) {
  const { tell } = useStore.getState()
  try {
    if (!(await openText(await backend.readFile(path)))) tell('There is no game in that file.', true)
  } catch (e) {
    tell(message(e), true)
  }
}
