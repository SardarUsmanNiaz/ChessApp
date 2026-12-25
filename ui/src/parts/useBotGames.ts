import { useEffect, useState } from 'react'
import { backend } from '../lib/backend'
import type { BotGame } from '../lib/climb'
import { useStore } from '../lib/store'

/** Every finished game against a bot, oldest first; null until they are read. */
export function useBotGames(): BotGame[] | null {
  const version = useStore((s) => s.libraryVersion)
  const [games, setGames] = useState<BotGame[] | null>(null)
  useEffect(() => { backend.botGames().then(setGames, () => setGames([])) }, [version])
  return games
}
