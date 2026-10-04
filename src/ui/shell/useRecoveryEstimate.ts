import { useEffect, useMemo, useReducer, useRef, useState } from 'react'
import type { Game } from '../../core/economy/game'
import type { ResetLayer } from '../../core/economy/reset'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { useCurveScores } from '../stars/useCurveScores'

interface Desired { stats: Game['stats']; flow: Game['flow']; key: string }
interface Estimate extends Desired { seconds: number; missing: string[] }
const caches = new WeakMap<Game, Map<ResetLayer, Estimate>>()

/** Exact live gains stay on the main thread. The isolated rebuilding simulation is only a display estimate. */
export function useRecoveryEstimate(g: Game, layer: ResetLayer) {
  const curves = useCurveScores(g), ready = !curves.pending
  const preview = ready ? g.prestigePreview(layer, { recovery: false }) : undefined
  const stats = ready ? g.stats : undefined, flow = ready ? g.flow : undefined
  const key = preview ? `${preview.target}:${g.state.res[preview.currency].add(preview.gain).gte(preview.targetCost)}:${preview.gain.max(1).log2().floor()}` : ''
  const desired = useMemo<Desired | undefined>(() => stats && flow ? { stats, flow, key } : undefined, [stats, flow, key])
  let cache = caches.get(g)
  if (!cache) { cache = new Map(); caches.set(g, cache) }
  const entry = cache.get(layer)
  const cached = desired && entry?.stats === desired.stats && entry.flow === desired.flow ? entry : undefined
  const pending = !desired || cached?.key !== desired.key
  const [, refresh] = useReducer(n => n + 1, 0)
  const [error, setError] = useState(false)
  const [attempt, retry] = useReducer(n => n + 1, 0)
  const latest = useRef(desired); latest.current = desired
  const work = useRef<{ busy: boolean; worker?: Worker; timer?: ReturnType<typeof setTimeout>; seq: number }>({ busy: false, seq: 0 })
  const submit = useRef<() => void>(() => {})

  useEffect(() => {
    const state = work.current
    state.busy = false
    setError(false)
    return () => { clearTimeout(state.timer); state.worker?.terminate(); state.worker = undefined; state.busy = false; state.seq++ }
  }, [g, layer, attempt])

  submit.current = () => {
    const state = work.current, want = latest.current
    if (state.busy || !want || error) return
    const current = cache!.get(layer)
    if (current?.stats === want.stats && current.flow === want.flow && current.key === want.key) return
    state.busy = true
    const id = ++state.seq
    const fail = () => { if (state.seq !== id) return; clearTimeout(state.timer); state.worker?.terminate(); state.worker = undefined; state.busy = false; setError(true) }
    const complete = (seconds: number, missing: string[] = []) => {
      if (state.seq !== id) return
      clearTimeout(state.timer); state.busy = false
      const now = latest.current
      // A payout bucket may advance during a long forecast. Keep it visibly updating;
      // a geometry/economy edit, however, must never publish a forecast for the old state.
      if (now?.stats === want.stats && now.flow === want.flow) cache!.set(layer, { ...want, seconds, missing })
      refresh()
      state.timer = setTimeout(() => submit.current(), 200)
    }
    if (typeof Worker !== 'undefined') {
      try {
        state.worker ??= new Worker(new URL('./recovery.worker.ts', import.meta.url), { type: 'module' })
        state.worker.onmessage = ({ data }) => {
          if (data.id !== id || state.seq !== id) return
          if (data.error || typeof data.seconds !== 'number') fail()
          else complete(data.seconds, Array.isArray(data.missing) ? data.missing.filter((id: unknown) => typeof id === 'string') : [])
        }
        state.worker.onerror = fail
        state.timer = setTimeout(fail, 30000)
        state.worker.postMessage({ id, layer, snapshot: analysisSnapshot(g), scores: g.curveScoreSnapshot() })
      } catch { fail() }
    } else {
      state.timer = setTimeout(() => {
        try { complete(g.prestigePreview(layer).recoverySeconds, g.recoveryMissingIncome(layer)) } catch { fail() }
      }, 0)
    }
  }
  useEffect(() => {
    if (!pending || error || work.current.busy) return
    work.current.timer = setTimeout(() => submit.current(), 80)
    return () => { if (!work.current.busy) clearTimeout(work.current.timer) }
  }, [desired, pending, error, attempt, g, layer])
  return { preview, seconds: cached?.seconds, missing: cached?.missing ?? [], pending, error: error || curves.error, retry: () => { curves.retry(); retry(); setError(false) } }
}
