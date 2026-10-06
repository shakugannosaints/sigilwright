import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { ResetLayer } from '../../core/economy/reset'
import { useCurveScores } from '../stars/useCurveScores'
import { recoveryEstimatesFor, type RecoveryContext } from './recoveryEstimates'

/** Exact live gains stay on the main thread; rebuilding is a shared display estimate. */
export function useRecoveryEstimate(g: Game, layer: ResetLayer) {
  const curves = useCurveScores(g), ready = !curves.pending
  const preview = ready ? g.prestigePreview(layer, { recovery: false }) : undefined
  const stats = ready ? g.stats : undefined, flow = ready ? g.flow : undefined
  const key = preview ? `${preview.target}:${g.state.res[preview.currency].add(preview.gain).gte(preview.targetCost)}:${preview.gain.max(1).log2().floor()}` : ''
  const desired = useMemo<RecoveryContext | undefined>(() => stats && flow ? { stats, flow, key } : undefined, [stats, flow, key])
  const service = recoveryEstimatesFor(g, layer)
  useSyncExternalStore(service.subscribe, service.snapshot, service.snapshot)
  useEffect(() => { service.request(desired) }, [service, desired])
  const cached = service.estimate(desired)
  return { preview, seconds: cached?.seconds, missing: cached?.missing ?? [], pending: service.pending(desired),
    error: service.error || curves.error, retry: () => { curves.retry(); service.retry() } }
}
