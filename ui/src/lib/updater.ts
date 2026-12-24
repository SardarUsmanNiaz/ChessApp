import { create } from 'zustand'
import { backend, message } from './backend'
import { keepNow, useStore } from './store'
import type { Update, Updated } from './update'

interface Updater {
  update: Update | null
  /** The player has seen it and wants to carry on for now. */
  later: boolean
  looking: boolean
  /** What the last update brought, until it has been read. */
  updated: Updated | null
  begin: () => Promise<void>
  look: (quiet?: boolean) => Promise<void>
  download: () => Promise<void>
  cancel: () => void
  install: () => Promise<void>
}

const A_DAY = 86_400_000

export const useUpdate = create<Updater>((set, get) => {
  const stage = (part: Partial<Update>) => set((s) => ({ update: s.update && { ...s.update, ...part } }))
  const tell = (text: string, bad = false) => useStore.getState().tell(text, bad)
  return {
    update: null,
    later: false,
    looking: false,
    updated: null,
    begin: async () => {
      const updated = await backend.updated().catch(() => null)
      if (updated?.done) set({ updated })
      else if (updated) tell(`Version ${updated.version} was not installed, so you still have the old one. You can try again under Settings.`, true)
      const quietly = () => { if (useStore.getState().settings.updates) void get().look(true) }
      quietly()
      // Some players leave the app open for days.
      setInterval(quietly, A_DAY)
    },
    look: async (quiet = false) => {
      if (get().looking || get().update?.stage === 'loading' || get().update?.stage === 'installing') return
      set({ looking: true })
      try {
        const offer = await backend.checkUpdate()
        set({ update: offer && { ...offer, stage: offer.ready ? 'ready' : 'found', got: 0, total: offer.size ?? 0 } })
        if (!offer && !quiet) tell('You have the newest version.')
      } catch (e) {
        if (!quiet) tell(message(e), true)
      } finally {
        set({ looking: false })
      }
    },
    download: async () => {
      stage({ stage: 'loading', got: 0 })
      try {
        const whole = await backend.downloadUpdate(({ got, total }) => stage({ got, total: total ?? get().update?.total ?? 0 }))
        stage({ stage: whole ? 'ready' : 'found' })
        if (whole) set({ later: false })
      } catch (e) {
        stage({ stage: 'found' })
        tell(message(e), true)
      }
    },
    cancel: () => void backend.cancelUpdate(),
    install: async () => {
      stage({ stage: 'installing' })
      try {
        await keepNow()
        await backend.installUpdate()
      } catch (e) {
        stage({ stage: 'ready' })
        tell(message(e), true)
      }
    },
  }
})
