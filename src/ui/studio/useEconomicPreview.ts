import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { economicVersion } from '../sigil/economicPreview'
import { EconomicPreviewClient } from './economicPreviewClient'
import { useDisplayActive } from '../kit/DisplayActivity'

/** Economic nesting runs independently of geometry/inscription highlighting. */
export function useEconomicPreview(g: Game, doc: SigilDoc, id?: string, enabled = true) {
  const visible = useDisplayActive()
  const active = visible && enabled && g.hasResearch('r.sub') && doc.shapes.some(s => !s.guide && s.prim === 'sub')
  const context = active ? economicVersion(g, doc) : ''
  const key = useMemo(() => active ? `${context}|${id}|${JSON.stringify(doc)}` : '', [active, context, doc, id])
  const client = useMemo(() => new EconomicPreviewClient(g), [g])
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  const desired = useMemo(() => active ? { key, context, doc, id } : undefined, [active, key, context, doc, id])
  useEffect(() => { client.request(desired) }, [client, desired])
  const result = client.current(key)
  return { economy: active ? result?.economy : undefined, inspection: active ? result?.inspection : undefined, pending: active && !result,
    error: active && result?.error }
}
