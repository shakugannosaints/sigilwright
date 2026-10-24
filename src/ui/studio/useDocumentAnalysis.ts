import { useEffect, useState } from 'react'
import { designDependenciesReady, type Game } from '../../core/economy/game'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { sameDoc } from '../../core/sigil/ops'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { unpackPreview, type PreviewReply } from './preview'
import { ANALYSIS_IDLE_TIMEOUT, reportBackgroundPerformance } from '../../core/performance'

/** Read-only geometry for baseline comparisons and hovered candidates; never replace the editor draft. */
export function useDocumentAnalysis(g: Game, doc?: SigilDoc, id?: string, enabled = true): SigilAnalysis | undefined {
  enabled = enabled && !!doc && designDependenciesReady(g, doc, id) && (!id || !g.state.designs[id] || !sameDoc(doc, g.state.designs[id].doc) || g.designReady(id))
  const context = g.geometryContextKey(), version = g.designsKey()
  const key = enabled ? `${context}|${version}|${id}|${JSON.stringify(doc)}` : ''
  const cached = id && doc && g.state.designs[id] && sameDoc(doc, g.state.designs[id].doc) ? g.peekAnalysis(id) : undefined
  const [settled, setSettled] = useState<{ key: string; a: SigilAnalysis }>()
  const analysis = cached ?? (settled?.key === key ? settled.a : undefined)
  useEffect(() => {
    if (!enabled || !doc || analysis) return
    let cancelled = false, worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout>
    const complete = (a: SigilAnalysis) => {
      if (cancelled || g.geometryContextKey() !== context || g.designsKey() !== version) return
      if (id) g.rememberAnalysis(id, doc, a, g.ctx(), version, context)
      setSettled({ key, a }); clearTimeout(timer); worker?.terminate()
    }
    if (typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'analysis' })
        worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
          if (data.type === 'performance') reportBackgroundPerformance('solve', data.ms)
          else if (data.type === 'analysis') complete(unpackPreview(data))
        }
        worker.onerror = event => { event.preventDefault(); clearTimeout(timer); worker?.terminate() }
        timer = setTimeout(() => worker?.terminate(), ANALYSIS_IDLE_TIMEOUT)
        worker.postMessage({ id: 1, snapshot: analysisSnapshot(g), doc, selfId: id, namedFound: [] })
      } catch { worker?.terminate() }
    } else timer = setTimeout(() => complete(g.analyzeDoc(doc, id)), 0)
    return () => { cancelled = true; clearTimeout(timer); worker?.terminate() }
  }, [g, key, enabled, analysis])
  return enabled ? analysis : undefined
}
