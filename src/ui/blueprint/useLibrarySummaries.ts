import { useEffect, useReducer, useRef, useState } from 'react'
import type { Game } from '../../core/economy/game'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { computeSummary, summariesFor, type SummaryResult } from './librarySummaries'
import { economicContext } from '../sigil/economicPreview'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'
import { useDisplayActive } from '../kit/DisplayActivity'

/** Requests depend on drawing semantics, never ordinary income / purchase notifications. */
export function useLibrarySummaries(g: Game, requested = true) {
  const active = useDisplayActive(), enabled = requested && active
  const cache = summariesFor(g), version = `${economicContext(g)}|${g.designsKey()}`
  const [, refresh] = useReducer(n => n + 1, 0)
  const [attempt, retry] = useReducer(n => n + 1, 0)
  const [error, setError] = useState(false)
  const channel = useRef<{ worker?: Worker; busy: boolean; seq: number; timer?: ReturnType<typeof setTimeout>; queued?: () => void }>({ busy: false, seq: 0 })
  const pending = enabled ? cache.pending(g) : []
  useEffect(() => () => {
    const work = channel.current
    work.seq++; clearTimeout(work.timer); work.worker?.terminate()
    work.worker = work.queued = undefined; work.busy = false
  }, [g])
  useEffect(() => {
    if (!enabled) {
      const work = channel.current
      work.seq++; clearTimeout(work.timer); work.worker?.terminate()
      work.worker = work.queued = undefined; work.busy = false
      return
    }
    const requests = cache.pending(g)
    if (!requests.length) { setError(false); return }
    let cancelled = false, timer: ReturnType<typeof setTimeout>, refreshTimer: ReturnType<typeof setTimeout> | undefined
    setError(false)
    const accept = (results: SummaryResult[]) => {
      // A superseded batch can still provide valid unchanged rows. accept()
      // checks each actual key; only the active effect refreshes React state.
      for (const result of results) cache.accept(g, result)
      // Worker results arrive one drawing at a time. Accept them immediately,
      // but publish them together instead of rendering the entire library per row.
      if (!cancelled && refreshTimer === undefined) refreshTimer = setTimeout(() => {
        refreshTimer = undefined
        if (!cancelled) refresh()
      }, 100)
    }
    const work = channel.current
    const resume = () => {
      work.busy = false; clearTimeout(work.timer)
      const next = work.queued; work.queued = undefined; next?.()
    }
    const fail = () => {
      work.worker?.terminate(); work.worker = undefined
      if (!cancelled) setError(true)
      resume()
    }
    const dispatch = () => {
      if (cancelled) return
      if (work.busy) { work.queued = dispatch; return }
      const current = cache.pending(g)
      if (!current.length) { setError(false); refresh(); return }
      const seq = ++work.seq; work.busy = true
      try {
        work.worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'library' })
        const worker = work.worker
        worker.onmessage = event => {
          if (work.worker !== worker || !work.busy || event.data.seq !== seq || seq !== work.seq) return
          clearTimeout(work.timer)
          if (typeof event.data.performanceMs === 'number') {
            reportBackgroundPerformance('solve', event.data.performanceMs)
            work.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
          } else if (event.data.error) fail()
          else {
            accept(event.data.results)
            if (event.data.done) resume()
            else work.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
          }
        }
        worker.onerror = () => { if (work.worker === worker && work.busy && seq === work.seq) fail() }
        work.timer = setTimeout(fail, ANALYSIS_IDLE_TIMEOUT)
        work.worker.postMessage({ seq, snapshot: analysisSnapshot(g), requests: current })
      } catch { fail() }
    }
    if (typeof Worker !== 'undefined') {
      dispatch()
    } else {
      // Compatibility branch: one design per task instead of a synchronous full-library scan.
      let i = 0
      const next = () => {
        if (cancelled) return
        try { accept([computeSummary(g, requests[i++])]) } catch { fail(); return }
        if (i < requests.length) timer = setTimeout(next, 0)
      }
      timer = setTimeout(next, 0)
    }
    return () => {
      cancelled = true; clearTimeout(timer); clearTimeout(refreshTimer)
      if (work.queued === dispatch) work.queued = undefined
    }
  }, [g, cache, version, attempt, enabled])
  return { cache, pending: pending.length > 0, error, retry }
}
