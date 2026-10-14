import { useEffect, useMemo, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { economicVersion } from '../sigil/economicPreview'
import { EconomicPreviewClient } from './economicPreviewClient'
import { useDisplayActive } from '../kit/DisplayActivity'
import { withoutShapeNames } from '../../core/sigil/ops'

/** Actual delivery, including overlap tax, runs independently of quality P. */
export function useEconomicPreview(g: Game, doc: SigilDoc, id?: string, enabled = true, compare = false, background = false) {
  const visible = useDisplayActive()
  const active = (background || visible) && enabled
  const context = active ? economicVersion(g, doc, compare ? id : undefined) : ''
  const key = useMemo(() => active ? `${context}|${id}|${compare}|${JSON.stringify(withoutShapeNames(doc))}` : '', [active, context, doc, id, compare])
  const client = useMemo(() => new EconomicPreviewClient(g), [g])
  useSyncExternalStore(client.subscribe, client.snapshot, client.snapshot)
  const desired = useMemo(() => active ? { key, context, doc, id, compare } : undefined, [active, key, context, doc, id, compare])
  useEffect(() => { client.request(desired) }, [client, desired])
  const result = client.current(key)
  useEffect(() => { if (background && active && result?.economy?.paint) g.noticePaint(result.economy.paint) }, [g, background, active, key, result])
  return { economy: active ? result?.economy : undefined, inspection: active ? result?.inspection : undefined,
    baseline: active ? result?.baseline : undefined, pending: active && !result,
    error: active && result?.error }
}
