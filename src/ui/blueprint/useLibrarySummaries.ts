import { useEffect, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import { summariesFor } from './librarySummaries'
import { librarySummariesFor } from './librarySummaryClient'
import { economicContext } from '../sigil/economicPreview'
import { useDisplayActive } from '../kit/DisplayActivity'
import { useShellDisplay } from '../shell/ShellDisplay'

/** Shared requests depend on drawing semantics, never ordinary income notifications. */
export function useLibrarySummaries(g: Game, requested = true) {
  const active = useDisplayActive(), shell = useShellDisplay(), owner = g.state
  // Complete the deployed flow before scanning unrelated drawings. Standalone
  // views and a failed shell retain their independent preparation path.
  const enabled = requested && active && !(shell.owner === owner && shell.pending && !shell.error)
  const cache = summariesFor(g), client = librarySummariesFor(g)
  const version = `${economicContext(g)}|${g.designsKey()}`
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  useEffect(() => {
    if (enabled) return client.watch()
  }, [client, enabled, owner, version])
  return { cache, pending: requested && active && cache.pending(g).length > 0, error: client.error, retry: client.retry }
}
