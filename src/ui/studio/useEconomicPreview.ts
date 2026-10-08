import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { economicVersion } from '../sigil/economicPreview'
import { EconomicPreviewClient } from './economicPreviewClient'
import { useDisplayActive } from '../kit/DisplayActivity'
import { withoutShapeNames } from '../../core/sigil/ops'

/** Economic nesting runs independently of geometry/inscription highlighting. */
export function useEconomicPreview(g: Game, doc: SigilDoc, id?: string, enabled = true, compare = false, background = false) {
  const visible = useDisplayActive()
  const base = compare && id && g.state.designs[id]?.doc
  const nested = (d?: SigilDoc) => d?.shapes.some(s => !s.guide && s.prim === 'sub')
  const active = (background || visible) && enabled && g.hasResearch('r.sub') && !!(nested(doc) || nested(base || undefined))
  const context = active ? economicVersion(g, doc, compare ? id : undefined) : ''
  const key = useMemo(() => active ? `${context}|${id}|${compare}|${JSON.stringify(withoutShapeNames(doc))}` : '', [active, context, doc, id, compare])
  const client = useMemo(() => new EconomicPreviewClient(g), [g])
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  const desired = useMemo(() => active ? { key, context, doc, id, compare } : undefined, [active, key, context, doc, id, compare])
  useEffect(() => { client.request(desired) }, [client, desired])
  const result = client.current(key)
  return { economy: active ? result?.economy : undefined, inspection: active ? result?.inspection : undefined,
    baseline: active ? result?.baseline : undefined, pending: active && !result,
    error: active && result?.error }
}
