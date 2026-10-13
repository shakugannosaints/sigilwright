import { useEffect, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import { summariesFor } from './librarySummaries'
import { librarySummariesFor } from './librarySummaryClient'
import { economicContext } from '../sigil/economicPreview'
import { useDisplayActive } from '../kit/DisplayActivity'
import { useShellDisplay } from '../shell/ShellDisplay'
import { useSigilPreviews } from '../kit/PreviewPolicy'

/** Shared requests depend on drawing semantics, never ordinary income notifications. */
export function useLibrarySummaries(g: Game, requested = true, ids?: readonly string[]) {
  const active = useDisplayActive(), previews = useSigilPreviews(), shell = useShellDisplay(), owner = g.state
  // Complete the deployed flow before scanning unrelated drawings. Standalone
  // views and a failed shell retain their independent preparation path.
  const enabled = previews && requested && active && !(shell.owner === owner && shell.pending && !shell.error)
  const cache = summariesFor(g), client = librarySummariesFor(g)
  const version = `${economicContext(g)}|${g.designsKey()}`
  const scopeKey = ids === undefined ? undefined : JSON.stringify(ids)
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  useEffect(() => {
    if (!previews) { client.pausePreviews(); return }
    if (enabled) return client.watch(scopeKey === undefined ? undefined : JSON.parse(scopeKey))
  }, [client, previews, enabled, owner, version, scopeKey])
  return { cache, pending: enabled && cache.pending(g, ids).length > 0, error: enabled && client.error, retry: client.retry }
}
