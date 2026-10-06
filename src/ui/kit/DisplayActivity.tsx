import { createContext, useContext, type ReactNode } from 'react'

const Active = createContext(true)

/** Pause display subscriptions without unmounting controls or stopping simulation. */
export function DisplayActivity({ active, children }: { active: boolean; children: ReactNode }) {
  const parent = useContext(Active)
  return <Active.Provider value={parent && active}>{children}</Active.Provider>
}

export const useDisplayActive = () => useContext(Active)
