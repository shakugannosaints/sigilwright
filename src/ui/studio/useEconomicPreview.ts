import { useEffect, useState } from 'react'
import type { Game } from '../../core/economy/game'
import type { SigilDoc } from '../../core/sigil/types'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { economicContext, economicPreview, type EconomicPreview } from '../sigil/economicPreview'
import { reportPerformance } from '../../core/performance'

/** Economic nesting runs independently of geometry/inscription highlighting. */
export function useEconomicPreview(g: Game, doc: SigilDoc, id?: string, enabled = true) {
  const active = enabled && g.hasResearch('r.sub') && doc.shapes.some(s => !s.guide && s.prim === 'sub')
  const key = active ? `${economicContext(g)}|${g.designsKey()}|${id}|${JSON.stringify(doc)}` : ''
  const [result, setResult] = useState<{ key: string; economy?: EconomicPreview; error?: boolean }>()
  useEffect(() => {
    if (!key) return
    let cancelled = false, worker: Worker | undefined, timeout: ReturnType<typeof setTimeout> | undefined
    const accept = (value: { economy?: EconomicPreview; error?: boolean }) => {
      if (!cancelled) setResult({ ...value, key })
      clearTimeout(timeout); worker?.terminate()
    }
    const timer = setTimeout(() => {
      if (typeof Worker === 'undefined') {
        try { accept({ economy: economicPreview(g, doc, id) }) } catch { accept({ error: true }) }
        return
      }
      try {
        worker = new Worker(new URL('./economy.worker.ts', import.meta.url), { type: 'module' })
        worker.onmessage = ({ data }) => {
          if (typeof data.performanceMs === 'number') reportPerformance('solve', data.performanceMs)
          else accept(data)
        }
        worker.onerror = () => accept({ error: true })
        timeout = setTimeout(() => accept({ error: true }), 30000)
        worker.postMessage({ snapshot: analysisSnapshot(g), doc, id })
      } catch { accept({ error: true }) }
    }, 80)
    return () => { cancelled = true; clearTimeout(timer); clearTimeout(timeout); worker?.terminate() }
  }, [g, key])
  return { economy: active && result?.key === key ? result.economy : undefined,
    pending: active && result?.key !== key, error: active && result?.key === key && result.error }
}
