import type { Game } from '../../core/economy/game'
import { processingPreparations } from '../../core/ink/production'
import { PROCESSING_CACHE_LIMIT } from '../../core/ink/processing'
import { SnapshotPreviewClient } from '../snapshotPreviewClient'
import { shellPreviewKey, shellFrame, unpackShell, adoptShellCaches, knownShellCaches, shellCacheSeed, type ShellDisplay, type ShellDemand, type ShellPayload } from './shellPreview'
import { curveScoresFor } from '../stars/curveScores'
const demands = new WeakMap<Game, ShellDemand>()
export const setShellDemand = (g: Game, demand: ShellDemand) => demands.set(g,demand)
export const activeShellDemand = (g: Game): ShellDemand => demands.get(g) ?? 'full'
export const activeShellKey = (g: Game) => shellPreviewKey(g, activeShellDemand(g))
const clients = new WeakMap<Game, SnapshotPreviewClient<ShellPayload, ShellDisplay, string>>()
export function shellPreviewsFor(g: Game) {
  let client = clients.get(g)
  if (!client) { client = new SnapshotPreviewClient(g, { role: 'shell', key: activeShellKey, options: () => ({ demand: activeShellDemand(g) }),
    unpack: unpackShell<ShellDisplay>, inventory: shellFrame, seed: game => shellCacheSeed(game, activeShellDemand(game)), knownCaches: knownShellCaches, adopt: adoptShellCaches,
    settle: (display, previous) => {
      if (display.blueprint && previous.blueprint?.key === display.blueprint.key)
        display.blueprint.display.designs = previous.blueprint.display.designs
      return display
    } }); clients.set(g, client) }
  return client
}
const leases = new WeakMap<Game, () => void>()
/** Defer a foreground tick while immutable drawing caches are prepared.
 * The runtime retains elapsed time; this never publishes a simulated state. */
export function prepareOnlineCaches(g: Game): boolean {
  if (typeof Worker === 'undefined') return true // authoritative engine remains usable without Workers
  const processing = processingPreparations(g, false)
  const pendingCurves = g.state.ward >= 4 ? g.pendingCurveScores() : []
  const ready = g.state.blueprint.nodes.every(n => n.type !== 'sigil' || !n.design || !g.designReady(n.design) || !!g.peekProductionShape(n.design))
    // More active recipes than cache slots can evict each other as native tick
    // visits duplicate devices. Bounded preparation must not freeze that save.
    && (processing.length > PROCESSING_CACHE_LIMIT || processing.every(({ id, recipe }) => !!g.peekProcessingShape(id, recipe)))
    && pendingCurves.length === 0
  if (pendingCurves.length) curveScoresFor(g).start()
  if (ready) { leases.get(g)?.(); leases.delete(g); return true }
  const client = shellPreviewsFor(g)
  if (!leases.has(g)) leases.set(g, client.subscribe(() => {}))
  const key = activeShellKey(g)
  client.request(key)
  if (client.current(key)?.display) client.refreshCaches(key)
  return false
}
export function releaseOnlineCaches(g: Game) { leases.get(g)?.(); leases.delete(g) }
