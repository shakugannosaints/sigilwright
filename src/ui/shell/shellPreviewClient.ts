import type { Game } from '../../core/economy/game'
import { processingPreparations } from '../../core/ink/production'
import { PROCESSING_CACHE_LIMIT } from '../../core/ink/processing'
import { SnapshotPreviewClient } from '../snapshotPreviewClient'
import { shellPreviewKey, shellFrame, unpackShell, adoptShellCaches, knownShellCaches, type ShellDisplay } from './shellPreview'
const clients = new WeakMap<Game, SnapshotPreviewClient<string, ShellDisplay, string>>()
export function shellPreviewsFor(g: Game) {
  let client = clients.get(g)
  if (!client) { client = new SnapshotPreviewClient(g, { role: 'shell', key: shellPreviewKey,
    unpack: unpackShell<ShellDisplay>, inventory: shellFrame, knownCaches: knownShellCaches, adopt: adoptShellCaches }); clients.set(g, client) }
  return client
}
const leases = new WeakMap<Game, () => void>()
/** Defer a foreground tick while immutable drawing caches are prepared.
 * The runtime retains elapsed time; this never publishes a simulated state. */
export function prepareOnlineCaches(g: Game): boolean {
  if (typeof Worker === 'undefined') return true // authoritative engine remains usable without Workers
  const processing = processingPreparations(g, false)
  const ready = g.state.blueprint.nodes.every(n => n.type !== 'sigil' || !n.design || !g.designReady(n.design) || !!g.peekProductionShape(n.design))
    // More active recipes than cache slots can evict each other as native tick
    // visits duplicate devices. Bounded preparation must not freeze that save.
    && (processing.length > PROCESSING_CACHE_LIMIT || processing.every(({ id, recipe }) => !!g.peekProcessingShape(id, recipe)))
  if (ready) { leases.get(g)?.(); leases.delete(g); return true }
  const client = shellPreviewsFor(g)
  if (!leases.has(g)) leases.set(g, client.subscribe(() => {}))
  const key = shellPreviewKey(g)
  client.request(key)
  if (client.current(key)?.display) client.refreshCaches(key)
  return false
}
export function releaseOnlineCaches(g: Game) { leases.get(g)?.(); leases.delete(g) }
