import { backend, message } from './backend'
import { useStore } from './store'
import { openPasted } from '../parts/Palette'

/** Adds every game in a PGN file to the library. */
async function importGames(text: string) {
  const { settings, tell } = useStore.getState()
  const { added, found, problems } = await backend.importPgn(text, settings.chesscom || settings.lichess || null)
  if (!found) tell(problems[0] ?? 'There are no games in that file.', true)
  else tell(`${added} new ${added === 1 ? 'game' : 'games'} added${found > added ? `, ${found - added} already here` : ''}${problems.length ? `, ${problems.length} could not be read` : ''}.`)
  useStore.setState((s) => ({ libraryVersion: s.libraryVersion + 1 }))
}

export const importFile = (path: string) =>
  backend.readFile(path).then(importGames).catch((e) => useStore.getState().tell(message(e), true))

/** Opens a file from Windows: a single game goes on the board, a collection into the library. */
export async function openFile(path: string) {
  const { go, tell } = useStore.getState()
  try {
    const text = await backend.readFile(path)
    if ((text.match(/^\s*\[Event\s/gm)?.length ?? 0) > 1) {
      go('library')
      await importGames(text)
    } else if (!openPasted(text)) tell('There is no game in that file.', true)
  } catch (e) {
    tell(message(e), true)
  }
}
