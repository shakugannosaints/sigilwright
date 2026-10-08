import { useEffect, useMemo, useState } from 'react'
import { game } from '../runtime'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { ANALYSIS_IDLE_TIMEOUT } from '../../core/performance'
import { findResonance, type ResonanceHint } from '../../core/sigil/resonance'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { packPreview, pointTransfers, type PreviewRequest } from './preview'
import { previewHintsKey, previewsFor } from './previewCache'
import type { HintsReply } from './hints.worker'

/** Preserve diagnostic hints when the editor adopts an already solved drawing. */
export function useCachedHints(source: SigilDoc, selfId: string | undefined, geometry: SigilAnalysis, enabled: boolean) {
  const owner = game, context = owner.geometryContextKey()
  const progress = owner.namedProgressKey()
  const doc = useMemo(() => ({ shapes: source.shapes, nextSeq: source.nextSeq }), [source.shapes, source.nextSeq])
  const dependencies = enabled ? owner.referencedDesignKey(doc) : ''
  const found = enabled ? Object.keys(owner.state.named).filter(id => owner.state.named[id] > 0).sort() : []
  const foundKey = JSON.stringify(found), key = enabled ? previewHintsKey(doc, context, dependencies, selfId, found, progress) : ''
  const cache = previewsFor(owner), cached = cache.getHints(key)
  const [settled, setSettled] = useState<{ owner: typeof game; key: string; hints: ResonanceHint[] }>()
  const hints = cached ?? (settled?.owner === owner && settled.key === key ? settled.hints : undefined)
  useEffect(() => {
    if (!enabled || hints !== undefined) return
    const state = owner.state
    let cancelled = false, worker: Worker | undefined, timer: ReturnType<typeof setTimeout>
    const accept = (result: ResonanceHint[]) => {
      if (cancelled || owner !== game || owner.state !== state || owner.geometryContextKey() !== context
        || owner.referencedDesignKey(doc) !== dependencies
        || owner.namedProgressKey() !== progress
        || JSON.stringify(Object.keys(owner.state.named).filter(id => owner.state.named[id] > 0).sort()) !== foundKey) return
      cache.putHints(key, result); setSettled({ owner, key, hints: result })
      clearTimeout(timer); worker?.terminate()
    }
    if (typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'hints' })
        const renew = () => { clearTimeout(timer); timer = setTimeout(() => worker?.terminate(), ANALYSIS_IDLE_TIMEOUT) }
        worker.onmessage = ({ data }: MessageEvent<HintsReply>) => {
          if (cancelled) return
          if (data.type === 'hints') accept(data.hints)
          else if (data.type === 'error') { clearTimeout(timer); worker?.terminate() }
          else renew()
        }
        worker.onerror = () => { clearTimeout(timer); worker?.terminate() }
        renew()
        const base = packPreview(1, geometry)
        worker.postMessage({ id: 1, snapshot: analysisSnapshot(owner), doc, selfId, namedFound: found, base } satisfies PreviewRequest,
          pointTransfers(base.points))
      } catch { clearTimeout(timer!); worker?.terminate() }
    } else timer = setTimeout(() => accept(findResonance(doc, owner.ctx(), geometry, { namedFound: id => found.includes(id), namedReady: id => owner.namedReady(id) })), 520)
    return () => {
      cancelled = true; clearTimeout(timer)
      if (worker) { worker.onmessage = worker.onerror = null; worker.terminate() }
    }
  }, [owner, key, enabled, geometry, hints])
  return enabled ? hints : undefined
}
