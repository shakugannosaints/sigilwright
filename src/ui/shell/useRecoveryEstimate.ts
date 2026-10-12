import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { ResetLayer } from '../../core/economy/reset'
import { useShellDisplay } from './ShellDisplay'
import { recoveryEstimatesFor, type RecoveryContext } from './recoveryEstimates'

/** Read-only previews and recovery estimates never solve on the live Game. */
export function useRecoveryEstimate(g: Game, layer: ResetLayer) {
  const shell = useShellDisplay(), preview = shell.display?.forecasts[layer]
  const key = preview ? `${preview.target}:${g.state.res[preview.currency].add(preview.gain).gte(preview.targetCost)}:${preview.gain.max(1).log2().floor()}` : ''
  const owner = g.state, semantic = shell.key
  const desired = useMemo<RecoveryContext | undefined>(() => preview ? { owner, semantic, key } : undefined, [owner, semantic, key, !!preview])
  const service = recoveryEstimatesFor(g, layer)
  useSyncExternalStore(service.subscribe, service.snapshot, service.snapshot)
  useEffect(() => { service.request(desired) }, [service, desired])
  const cached = service.estimate(desired)
  return { preview, seconds: cached?.seconds, missing: cached?.missing ?? [], pending: service.pending(desired),
    error: service.error || shell.error, retry: () => { shell.retry(); service.retry() } }
}
