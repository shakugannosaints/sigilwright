import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { findResonance, type ResonanceHint } from '../../core/sigil/resonance'
import { emptyDoc, type AnalyzeContext, type SigilAnalysis, type SigilDoc } from '../../core/sigil/types'
import { game } from '../runtime'
import { useUI } from '../store'
import { packPreview, pointTransfers, requiresBackgroundPreview, unpackPreview, type PreviewReply, type PreviewRequest } from './preview'
import { settleInscription } from '../../core/sigil/inscription-settle'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { canCachePackedPreview, currentPreviewContext, previewHintsKey, previewKey, previewsFor, rememberSavedPreview, savedPreview, samePreviewGeometry } from './previewCache'
import { reportBackgroundPerformance } from '../../core/performance'
import { draftPreviewSignal } from './draftPreviewSignal'
import { geometryDoc, sameDoc } from '../../core/sigil/ops'
import { R } from '../../core/registry'

interface Desired { owner: typeof game; doc: SigilDoc; ctx: AnalyzeContext; contextKey: string; references: string; namedProgress: string; version: string; selfId?: string; trial?: string; epoch: number }
interface Settled { desired: Desired; analysis: SigilAnalysis; trial?: ReturnType<typeof game.trialCheck>; hints: ResonanceHint[] }
interface Failed { owner: typeof game; key: string; epoch: number; trial?: string; message: string }

export function substantial(doc: SigilDoc): boolean {
  return requiresBackgroundPreview(doc, id => game.state.designs[id]?.doc)
}

/** One background job plus the latest desired document; mouse moves never build a job queue. */
export function usePreview(sourceDoc: SigilDoc, selfId?: string, trial?: string, enabled = true) {
  const processingTrial = !!(trial && R.trials.get(trial)?.processing)
  const previousDoc = useRef<SigilDoc>(undefined)
  const doc = useMemo(() => {
    if (!enabled) return emptyDoc()
    // Ordinary quality previews discard pigment. Processing trial scores and
    // budget checks must instead see the retained bands on every edit.
    const next = processingTrial ? sourceDoc : geometryDoc(sourceDoc)
    if (previousDoc.current && sameDoc(previousDoc.current, next)) return previousDoc.current
    previousDoc.current = next
    return next
  }, [sourceDoc.shapes, sourceDoc.nextSeq, sourceDoc.purpose, enabled, processingTrial])
  const contextKey = game.geometryContextKey(), version = game.designsKey()
  const namedProgress = game.namedProgressKey()
  // Ordinary income upgrades recreate ctx callbacks but do not change geometric semantics.
  const ctx = useMemo(() => !enabled || trial ? game.ctx() : game.analysisContext(doc, selfId), [game, contextKey, version, doc, selfId, trial, enabled])
  const epoch = useUI(s => s.studioNonce)
  const dependencies = game.referencedDesignKey(doc)
  const desired = useMemo(() => ({ owner: game, doc, selfId, trial, ctx, contextKey, references:dependencies, namedProgress, version, epoch }), [game, doc, selfId, trial, ctx, contextKey, dependencies, namedProgress, version, epoch])
  const fresh = (want:Desired) => currentPreviewContext(want.owner,game,want.doc,want.contextKey,want.references)
  const cacheKey = useMemo(() => previewKey(doc, contextKey, dependencies, selfId), [doc, contextKey, dependencies, selfId])
  const [failed, setFailed] = useState<Failed>()
  const error = enabled && failed?.owner === game && failed.key === cacheKey && failed.epoch === epoch && failed.trial === trial ? failed.message : undefined
  const previous = useRef<{ desired: Desired; analysis: SigilAnalysis; trial?: Settled['trial']; game: typeof game } | undefined>(undefined)
  const last = previous.current
  // The hook already retains its current result, even when it exceeds the
  // shared history budget. Reuse that exact geometry while its inputs agree.
  const currentGeometry = last?.game === game && last.desired.doc === doc && last.desired.selfId === selfId
    && last.desired.epoch === epoch && last.desired.trial === trial && last.desired.contextKey === contextKey
    && last.desired.references === dependencies && last.desired.namedProgress === namedProgress ? last.analysis : undefined
  // A completed job writes this cache without changing its semantic key. Read
  // it on render so a previously memoized miss cannot cause a redundant job.
  const cachedGeometry = !enabled || trial ? undefined : previewsFor(game).get(cacheKey) ?? currentGeometry ?? savedPreview(game, doc, selfId)
  const cached = useMemo(() => {
    if (!cachedGeometry) return
    // putCurrent retains this result. Wrapping it again on each render changes
    // geometry identity, restarting hint workers and repainting an unchanged scene.
    if (cachedGeometry.curveQuality) return cachedGeometry
    const quality = game.peekCurveQuality(doc)
    return quality ? { ...cachedGeometry, curveQuality: quality } : undefined
  }, [cachedGeometry, game, doc])
  const background = useMemo(() => enabled && substantial(doc), [doc, version, enabled])
  const latest = useRef(desired); latest.current = desired
  const [partial, setPartial] = useState<{ desired: Desired; analysis: SigilAnalysis }>()
  const [settled, setSettled] = useState<Settled>()
  const work = useRef<{ worker?: Worker; busy: boolean; seq: number; timer?: number; quiet: number; sent?: Desired; job?: { id: number; desired: Desired; hintsKey: string; geometry?: SigilAnalysis; cancelling?: boolean }; fallback?: boolean }>({ busy: false, seq: 0, quiet: 0 })
  const synchronous = useMemo(() => {
    if (!enabled) return undefined
    if (cached) return { analysis: cached, trial: undefined }
    if (background) return undefined
    const res = trial ? game.trialCheck(trial, doc) : undefined
    return { analysis: { ...(res?.a ?? game.analyzeDoc(doc, selfId)), curveQuality: game.curveQuality(doc) }, trial: res }
  }, [background, desired, cached, enabled])
  const empty = useMemo(() => game.analyzeDoc(emptyDoc()), [ctx])
  const complete = enabled ? synchronous?.analysis ?? (settled?.desired === desired ? settled.analysis : undefined) ?? cached : undefined
  const trialResult = synchronous?.trial ?? (settled?.desired === desired ? settled.trial : undefined)
  useLayoutEffect(() => {
    if (complete) {
      previous.current = { desired, analysis: complete, trial: trialResult, game }
      if (!trial) { previewsFor(game).putCurrent(cacheKey, complete); rememberSavedPreview(game, doc, selfId, complete, contextKey, version) }
    }
  }, [complete, trialResult, desired, cacheKey, trial])
  const old = previous.current
  const retained = old?.game === game && old.desired.selfId === selfId && old.desired.trial === trial
    && old.desired.epoch === epoch && doc.shapes.length > 0 ? old : undefined
  const submit = useRef<() => void>(() => {})
  const openWorker = useRef<() => void>(() => {})

  useEffect(() => {
    if (!background) return
    setFailed(undefined)
    const state = work.current
    state.busy = false; state.sent = undefined; state.fallback = false
    const fallback = () => {
      state.worker?.terminate(); state.worker = undefined; state.busy = false; state.fallback = true
      state.timer = window.setTimeout(() => submit.current(), 80)
    }
    const fail = (message: string) => {
      const want = state.job?.desired ?? latest.current
      state.worker?.terminate(); state.worker = undefined
      state.busy = false; state.job = undefined; state.sent = undefined
      window.clearTimeout(state.timer)
      if (fresh(want)) setFailed({ owner: want.owner, key: previewKey(want.doc, want.contextKey, want.references, want.selfId), epoch: want.epoch, trial: want.trial, message })
      if (want !== latest.current) state.timer = window.setTimeout(() => submit.current(), 80)
    }
    const connect = () => {
      if (typeof Worker === 'undefined') { fallback(); return }
      try {
        const worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'analysis' })
        state.worker = worker
        worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
          if (data.type === 'progress') return
          if (data.type === 'performance') { reportBackgroundPerformance('solve', data.ms); return }
          if (data.type === 'cancelled') {
            if (data.id === state.job?.id) {
              state.busy = false; state.job = undefined
              window.clearTimeout(state.timer)
              state.timer = window.setTimeout(() => submit.current(), Math.max(0, state.quiet + 80 - performance.now()))
            }
            return
          }
          if (data.type === 'error') {
            console.warn('[preview]', data.message)
            if (state.job && data.id !== state.job.id) return
            // A failed solve is not evidence that the main thread can solve it.
            // A later optional-hints failure cannot invalidate settled geometry.
            if (state.busy) fail(data.message)
            else { state.worker?.terminate(); state.worker = undefined; state.sent = undefined }
            return
          }
          if (data.type === 'hints') {
            if (data.id === state.seq) {
              const job = state.job
              if (job?.desired === latest.current && fresh(job.desired) && !job.desired.trial) previewsFor(job.desired.owner).putHints(job.hintsKey, data.hints)
              setSettled(old => old?.desired === latest.current && fresh(old.desired) ? { ...old, hints: data.hints } : old)
            }
            return
          }
          const job = state.job
          const current = job && data.id === job.id && data.id === state.seq && job.desired === latest.current && fresh(job.desired)
          if (data.type === 'geometry') {
            if (current) {
              job.geometry = unpackPreview(data)
              setPartial({ desired: job.desired, analysis: job.geometry })
            }
            return
          }
          if (!job || job.id !== data.id) return
          state.busy = false
          const want = job.desired, next = latest.current
          const reusable = fresh(want) && !want.trial && want.owner === next.owner && want.contextKey === next.contextKey && want.version === next.version
          const key = reusable ? previewKey(want.doc, want.contextKey, want.owner.referencedDesignKey(want.doc), want.selfId) : undefined
          let analysis: SigilAnalysis | undefined
          if (data.type === 'quality') {
            if (job.geometry && (current || reusable)) analysis = { ...job.geometry, curveQuality: data.quality }
            job.geometry = undefined
          } else if (current || (key !== undefined && canCachePackedPreview(key, data))) {
            analysis = unpackPreview(data)
          }
          setPartial(undefined)
          if (analysis && !job.desired.trial) {
            const completed = job.desired
            const completedKey = key ?? previewKey(completed.doc, completed.contextKey, completed.owner.referencedDesignKey(completed.doc), completed.selfId)
            if (current) previewsFor(completed.owner).putCurrent(completedKey, analysis)
            else previewsFor(completed.owner).put(completedKey, analysis)
          }
          if (current && analysis) {
            setFailed(undefined)
            const want = job.desired
            if (want.selfId && !want.trial) rememberSavedPreview(game, want.doc, want.selfId, analysis, want.contextKey, want.version)
            setSettled({ desired: job.desired, analysis, trial: data.type === 'analysis' && data.trial ? { ...data.trial, a: analysis } : undefined, hints: [] })
          } else {
            const want = latest.current
            const reused = !want.trial && previewsFor(want.owner).get(previewKey(want.doc, want.contextKey, want.owner.referencedDesignKey(want.doc), want.selfId))
            if (reused) { setSettled({ desired: want, analysis: reused, hints: [] }); return }
            window.clearTimeout(state.timer)
            state.timer = window.setTimeout(() => submit.current(), Math.max(0, state.quiet + 80 - performance.now()))
          }
        }
        worker.onerror = error => {
          error.preventDefault(); console.warn('[preview] worker', error.message)
          if (state.busy) fail(error.message)
          else { state.worker?.terminate(); state.worker = undefined; state.sent = undefined }
        }
      } catch (error) { console.warn('[preview] worker unavailable', error); fail(String(error)) }
    }
    openWorker.current = connect
    return () => { window.clearTimeout(state.timer); state.worker?.terminate(); state.worker = undefined; state.job = state.sent = undefined; state.busy = false }
  }, [background])

  submit.current = () => {
    if (!enabled || cached || error) return
    const state = work.current, want = latest.current
    if (!fresh(want)) return
    if (state.busy) {
      if (state.job && state.job.desired !== want && !state.job.cancelling) {
        state.job.cancelling = true
        state.worker?.postMessage({ type: 'cancel', id: state.job.id })
      }
      return
    }
    if (state.fallback) {
      const trial = want.trial ? game.trialCheck(want.trial, want.doc) : undefined
      const analysis = trial?.a ?? game.analyzeDoc(want.doc, want.selfId)
      const hints = findResonance(want.doc, want.ctx, analysis, { namedFound: id => game.namedDiscovered(id), namedReady: id => game.namedReady(id) })
      setSettled({ desired: want, analysis: { ...analysis, curveQuality: game.curveQuality(want.doc) }, trial, hints }); return
    }
    if (!state.worker) openWorker.current()
    if (!state.worker) return
    // History is irrelevant to scoring and can dwarf the current geometry.
    const snapshot = state.sent?.owner === want.owner && state.sent.contextKey === want.contextKey && state.sent.namedProgress === want.namedProgress && state.sent.version === want.version ? undefined : analysisSnapshot(want.owner)
    const request: PreviewRequest = { id: state.seq, snapshot, staged: !want.trial, doc: want.doc, selfId: want.selfId, trial: want.trial,
      namedFound: game.namedDiscoveryIds() }
    const saved = want.selfId && game.state.designs[want.selfId]
    const seed = !want.trial && (cachedGeometry ?? (saved && samePreviewGeometry(saved.doc, want.doc)
      ? game.peekGeometryAnalysis(saved.id) : undefined))
    if (seed) request.base = packPreview(request.id, settleInscription(seed, want.doc, want.ctx))
    state.busy = true; state.sent = want; state.job = { id: request.id, desired: want,
      hintsKey: previewHintsKey(want.doc, want.contextKey, game.referencedDesignKey(want.doc), want.selfId, request.namedFound, want.namedProgress) }
    const points = request.base?.points
    state.worker.postMessage(request, points ? pointTransfers(points) : [])
  }
  useEffect(() => {
    if (!background) return
    const state = work.current
    state.seq++; state.quiet = performance.now()
    window.clearTimeout(state.timer)
    if (!cached) state.timer = window.setTimeout(() => submit.current(), 80)
    return () => window.clearTimeout(state.timer)
  }, [background, desired, cached, enabled])
  const pending = background && !complete
  const early = partial?.desired === desired ? partial.analysis : undefined
  const geometry = enabled ? complete ?? early ?? retained?.analysis ?? empty : empty
  const analysis = useMemo(() => !enabled || trial ? geometry : settleInscription(geometry, sourceDoc, ctx), [geometry, sourceDoc.ins, ctx, trial, enabled])
  useLayoutEffect(() => {
    if (complete && !trial && game.rememberDraftAnalysis(sourceDoc, selfId, analysis, contextKey, version)) draftPreviewSignal(game).publish()
  }, [complete, trial, sourceDoc, selfId, analysis, contextKey, version])
  return { analysis, geometry, error, geometryPending: pending && !early,
    trial: enabled ? trialResult ?? retained?.trial : undefined, background, pending, workerActive: background && !!work.current.worker, hints: !pending && settled?.desired === desired ? settled.hints : undefined }
}
