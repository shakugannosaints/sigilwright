import { useEffect, useReducer, useState } from 'react'
import type { Game } from '../../core/economy/game'
import { serialize } from '../../core/save/save'
import { computeSummary, summariesFor, type SummaryResult } from './librarySummaries'

/** Requests depend on drawing semantics, never ordinary income / purchase notifications. */
export function useLibrarySummaries(g: Game) {
  const cache = summariesFor(g), version = `${g.geometryContextKey()}|${g.designsKey()}`
  const [, refresh] = useReducer(n => n + 1, 0)
  const [attempt, retry] = useReducer(n => n + 1, 0)
  const [error, setError] = useState(false)
  const pending = cache.pending(g)
  useEffect(() => {
    const requests = cache.pending(g)
    if (!requests.length) { setError(false); return }
    let cancelled = false, worker: Worker | undefined, timer: ReturnType<typeof setTimeout>
    setError(false)
    const fail = () => { if (!cancelled) { worker?.terminate(); setError(true) } }
    const accept = (results: SummaryResult[]) => {
      if (cancelled) return
      for (const result of results) cache.accept(g, result)
      refresh()
    }
    if (typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL('./library.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = event => {
          clearTimeout(timer)
          if (event.data.error) fail()
          else { accept(event.data.results); worker?.terminate() }
        }
        worker.onerror = () => { clearTimeout(timer); fail() }
        timer = setTimeout(fail, 30000)
        // Analysis reads current drawings, never undo history or the speedrun log.
        const designs = Object.fromEntries(g.state.designOrder.filter(id=>g.state.designs[id]).map(id=>[id,{...g.state.designs[id],history:[]}]))
        worker.postMessage({ snapshot: serialize({ ...g.state, designs, speedrun: undefined }), requests })
      } catch { fail() }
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
    return () => { cancelled = true; clearTimeout(timer); worker?.terminate() }
  }, [g, cache, version, attempt])
  return { cache, pending: pending.length > 0, error, retry }
}
