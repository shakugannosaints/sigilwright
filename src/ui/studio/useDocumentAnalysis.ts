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
  const state = g.state, context = g.geometryContextKey(), version = g.designsKey()
  const key = enabled ? `${context}|${version}|${id}|${JSON.stringify(doc)}` : ''
  const cached = id && doc && g.state.designs[id] && sameDoc(doc, g.state.designs[id].doc) ? g.peekAnalysis(id) : undefined
  const [settled, setSettled] = useState<{ owner: Game; state: Game['state']; key: string; a: SigilAnalysis }>()
  const analysis = cached ?? (settled?.owner === g && settled.state === state && settled.key === key ? settled.a : undefined)
  useEffect(() => {
    if (!enabled || !doc || analysis) return
    let stopped = false, worker: Worker | undefined
    let timer: ReturnType<typeof setTimeout> | undefined
    const stop = () => { if (stopped) return; stopped = true; clearTimeout(timer); worker?.terminate() }
    const renew = () => { clearTimeout(timer); timer = setTimeout(stop, ANALYSIS_IDLE_TIMEOUT) }
    const complete = (a: SigilAnalysis) => {
      if (stopped) return
      stop()
      if (g.state !== state || g.geometryContextKey() !== context || g.designsKey() !== version) return
      if (id) g.rememberAnalysis(id, doc, a, g.ctx(), version, context)
      setSettled({ owner: g, state, key, a })
    }
    if (typeof Worker !== 'undefined') {
      try {
        worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'analysis' })
        worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
          if (stopped) return
          if (data.type === 'performance') { reportBackgroundPerformance('solve', data.ms); renew() }
          else if (data.type === 'progress') renew()
          else if (data.type === 'analysis') complete(unpackPreview(data))
          else if (data.type === 'error' || data.type === 'cancelled') stop()
        }
        worker.onerror = event => { event.preventDefault(); stop() }
        renew()
        worker.postMessage({ id: 1, snapshot: analysisSnapshot(g), doc, selfId: id, namedFound: [] })
      } catch { stop() }
    } else timer = setTimeout(() => complete(g.analyzeDoc(doc, id)), 0)
    return stop
  }, [g, state, key, enabled, analysis])
  return enabled ? analysis : undefined
}
