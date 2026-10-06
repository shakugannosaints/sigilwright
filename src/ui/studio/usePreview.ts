import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { findResonance, type ResonanceHint } from '../../core/sigil/resonance'
import { emptyDoc, type AnalyzeContext, type SigilAnalysis, type SigilDoc } from '../../core/sigil/types'
import { game } from '../runtime'
import { useUI } from '../store'
import { requiresBackgroundPreview, unpackPreview, type PreviewReply, type PreviewRequest } from './preview'
import { settleInscription } from '../../core/sigil/inscription-settle'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { canCachePackedPreview, previewKey, previewsFor } from './previewCache'
import { reportPerformance } from '../../core/performance'
import { draftPreviewSignal } from './draftPreviewSignal'

interface Desired { owner: typeof game; doc: SigilDoc; ctx: AnalyzeContext; contextKey: string; version: string; selfId?: string; trial?: string; epoch: number }
interface Settled { desired: Desired; analysis: SigilAnalysis; trial?: ReturnType<typeof game.trialCheck>; hints: ResonanceHint[] }

export function substantial(doc: SigilDoc): boolean {
  return requiresBackgroundPreview(doc, id => game.state.designs[id]?.doc)
}

/** One background job plus the latest desired document; mouse moves never build a job queue. */
export function usePreview(sourceDoc: SigilDoc, selfId?: string, trial?: string) {
  const doc = useMemo<SigilDoc>(() => ({ shapes: sourceDoc.shapes, nextSeq: sourceDoc.nextSeq }), [sourceDoc.shapes, sourceDoc.nextSeq])
  const currentCtx = game.ctx(), contextKey = game.geometryContextKey(), version = game.designsKey()
  // Ordinary income upgrades recreate ctx callbacks but do not change geometric semantics.
  const ctx = useMemo(() => currentCtx, [game, contextKey])
  const epoch = useUI(s => s.studioNonce)
  const desired = useMemo(() => ({ owner: game, doc, selfId, trial, ctx, contextKey, version, epoch }), [game, doc, selfId, trial, ctx, contextKey, version, epoch])
  const cacheKey = useMemo(() => previewKey(doc, contextKey, version, selfId), [doc, contextKey, version, selfId])
  const cached = useMemo(() => trial ? undefined : previewsFor(game).get(cacheKey), [game, cacheKey, trial])
  const background = useMemo(() => substantial(doc), [doc, version])
  const latest = useRef(desired); latest.current = desired
  const [settled, setSettled] = useState<Settled>()
  const work = useRef<{ worker?: Worker; busy: boolean; seq: number; timer?: number; quiet: number; sent?: Desired; job?: { id: number; desired: Desired }; fallback?: boolean }>({ busy: false, seq: 0, quiet: 0 })
  const synchronous = useMemo(() => {
    if (background) return undefined
    const res = trial ? game.trialCheck(trial, doc) : undefined
    return { analysis: { ...(res?.a ?? game.analyzeDoc(doc, selfId)), curveQuality: game.curveQuality(doc) }, trial: res }
  }, [background, desired])
  const empty = useMemo(() => game.analyzeDoc(emptyDoc()), [ctx])
  const previous = useRef<{ desired: Desired; analysis: SigilAnalysis; trial?: Settled['trial']; game: typeof game } | undefined>(undefined)
  const complete = synchronous?.analysis ?? (settled?.desired === desired ? settled.analysis : undefined) ?? cached
  const trialResult = synchronous?.trial ?? (settled?.desired === desired ? settled.trial : undefined)
  useLayoutEffect(() => {
    if (complete) {
      previous.current = { desired, analysis: complete, trial: trialResult, game }
      if (!trial) previewsFor(game).put(cacheKey, complete)
    }
  }, [complete, trialResult, desired, cacheKey, trial])
  const old = previous.current
  const retained = old?.game === game && old.desired.selfId === selfId && old.desired.trial === trial
    && old.desired.epoch === epoch && doc.shapes.length > 0 ? old : undefined
  const submit = useRef<() => void>(() => {})

  useEffect(() => {
    if (!background) return
    const state = work.current
    state.busy = false; state.sent = undefined; state.fallback = false
    const fallback = () => {
      state.worker?.terminate(); state.worker = undefined; state.busy = false; state.fallback = true
      state.timer = window.setTimeout(() => submit.current(), 80)
    }
    try {
      const worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
      state.worker = worker
      worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
        if (data.type === 'performance') { reportPerformance('solve', data.ms); return }
        if (data.type === 'error') { console.warn('[preview]', data.message); fallback(); return }
        if (data.type === 'hints') {
          if (data.id === state.seq) setSettled(old => old?.desired === latest.current ? { ...old, hints: data.hints } : old)
          return
        }
        const job = state.job
        state.busy = false
        const current = job && data.id === job.id && data.id === state.seq && job.desired === latest.current
        const want = job?.desired, next = latest.current
        const reusable = want && !want.trial && want.owner === next.owner && want.contextKey === next.contextKey && want.version === next.version
        const key = reusable ? previewKey(want.doc, want.contextKey, want.version, want.selfId) : undefined
        const analysis = job && data.id === job.id && (current || (key !== undefined && canCachePackedPreview(key, data))) ? unpackPreview(data) : undefined
        if (job && analysis && !job.desired.trial) {
          const completed = job.desired
          previewsFor(completed.owner).put(key ?? previewKey(completed.doc, completed.contextKey, completed.version, completed.selfId), analysis)
        }
        if (job && current) {
          const want = job.desired
          if (want.selfId && !want.trial) game.rememberAnalysis(want.selfId, want.doc, analysis!, want.ctx, want.version, want.contextKey)
          setSettled({ desired: job.desired, analysis: analysis!, trial: data.trial ? { ...data.trial, a: analysis! } : undefined, hints: [] })
        } else {
          const want = latest.current
          const reused = !want.trial && previewsFor(want.owner).get(previewKey(want.doc, want.contextKey, want.version, want.selfId))
          if (reused) { setSettled({ desired: want, analysis: reused, hints: [] }); return }
          window.clearTimeout(state.timer)
          state.timer = window.setTimeout(() => submit.current(), Math.max(0, state.quiet + 80 - performance.now()))
        }
      }
      worker.onerror = error => { console.warn('[preview] worker', error.message); fallback() }
    } catch (error) { console.warn('[preview] worker unavailable', error); fallback() }
    return () => { window.clearTimeout(state.timer); state.worker?.terminate(); state.worker = undefined; state.job = state.sent = undefined; state.busy = false }
  }, [background])

  submit.current = () => {
    if (cached) return
    const state = work.current, want = latest.current
    if (state.busy) return
    if (state.fallback) {
      const trial = want.trial ? game.trialCheck(want.trial, want.doc) : undefined
      const analysis = trial?.a ?? game.analyzeDoc(want.doc, want.selfId)
      const hints = findResonance(want.doc, want.ctx, analysis, { namedFound: id => (game.state.named[id] ?? 0) > 0 })
      setSettled({ desired: want, analysis: { ...analysis, curveQuality: game.curveQuality(want.doc) }, trial, hints }); return
    }
    if (!state.worker) return
    // History is irrelevant to scoring and can dwarf the current geometry.
    const snapshot = state.sent?.owner === want.owner && state.sent.contextKey === want.contextKey && state.sent.version === want.version ? undefined : analysisSnapshot(want.owner)
    const request: PreviewRequest = { id: state.seq, snapshot, doc: want.doc, selfId: want.selfId, trial: want.trial,
      namedFound: Object.keys(game.state.named).filter(id => game.state.named[id] > 0) }
    state.busy = true; state.sent = want; state.job = { id: request.id, desired: want }
    state.worker.postMessage(request)
  }
  useEffect(() => {
    if (!background) return
    const state = work.current
    state.seq++; state.quiet = performance.now()
    window.clearTimeout(state.timer)
    if (!cached) state.timer = window.setTimeout(() => submit.current(), 80)
    return () => window.clearTimeout(state.timer)
  }, [background, desired, cached])
  const pending = background && !complete
  const geometry = complete ?? retained?.analysis ?? empty
  const inscriptionCtx = useMemo(() => trial ? ctx : selfId ? { ...ctx, sub: game.subResolver(1, [selfId]) } : ctx, [ctx, selfId, trial])
  const analysis = useMemo(() => trial ? geometry : settleInscription(geometry, sourceDoc, inscriptionCtx), [geometry, sourceDoc.ins, inscriptionCtx, trial])
  useLayoutEffect(() => {
    if (complete && !trial && game.rememberDraftAnalysis(sourceDoc, selfId, analysis, contextKey, version)) draftPreviewSignal(game).publish()
  }, [complete, trial, sourceDoc, selfId, analysis, contextKey, version])
  return { analysis, geometry,
    trial: trialResult ?? retained?.trial, background, pending, workerActive: background && !!work.current.worker, hints: !pending ? settled?.hints : undefined }
}
