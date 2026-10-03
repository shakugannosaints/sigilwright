import { useEffect, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import { curveScoresFor } from './curveScores'

export function useCurveScores(g: Game, enabled = true) {
  const cache = curveScoresFor(g)
  useSyncExternalStore(cache.subscribe, cache.snapshot, cache.snapshot)
  const version = `${g.designsKey()}|${g.state.ward}|${g.state.research.join(',')}`
  useEffect(() => { if (enabled) cache.start() }, [cache, enabled, version])
  return { pending: enabled && cache.pending(), error: enabled && cache.error, retry: cache.retry }
}
