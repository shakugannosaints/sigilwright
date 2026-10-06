import { useEffect, useRef } from 'react'
import type { Game } from '../../core/economy/game'

/** Display only: retained values never authorize a reset while scoring is pending. */
export function usePrestigeDisplay<T>(owner: Game, pending: boolean, read: () => T) {
  const previous = useRef<{ owner: Game; value: T } | undefined>(undefined)
  const value = pending ? previous.current?.owner === owner ? previous.current.value : undefined : read()
  useEffect(() => {
    if (!pending && value !== undefined) previous.current = { owner, value }
  }, [owner, pending, value])
  return value
}
