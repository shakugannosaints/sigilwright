import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react'

const Active = createContext(true)
const subscribe = (fn: () => void) => { document.addEventListener('visibilitychange', fn); return () => document.removeEventListener('visibilitychange', fn) }
const visible = () => typeof document === 'undefined' || !document.hidden

/** Pause display subscriptions without unmounting controls or stopping simulation. */
export function DisplayActivity({ active, children }: { active: boolean; children: ReactNode }) {
  const parent = useContext(Active)
  const shown = useSyncExternalStore(subscribe, visible, () => true)
  return <Active.Provider value={parent && active && shown}>{children}</Active.Provider>
}

export const useDisplayActive = () => useContext(Active)
