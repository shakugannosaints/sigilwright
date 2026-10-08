import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { Game } from '../../core/economy/game'
import { R } from '../../core/registry'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { game } from '../runtime'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import type { PreviewReply, PreviewRequest } from '../studio/preview'
import { draftPreviewSignal } from '../studio/draftPreviewSignal'

export interface GuideGeometry { hasCore: boolean; hasCircum: boolean }
const empty: GuideGeometry = { hasCore: false, hasCircum: false }
const inactive = () => () => {}
export const guideGeometry = (a: SigilAnalysis): GuideGeometry => ({
  hasCore: a.cores.length > 0,
  hasCircum: a.cores.some(k => k.muls.some(m => m.rule === 'st.circum')),
})

/** Saving a design (or a later milestone) already completes the drawing steps. */
export function needsGuideGeometry(g: Game): boolean {
  if (g.state.designOrder.length || g.state.research.length) return false
  const save = R.guide.get('g.save')
  if (save && R.guide.all().some(s => s.milestone && s.order >= save.order && g.state.guide.done.includes(s.id))) return false
  return !g.state.guide.done.includes('g.core') || !g.state.guide.done.includes('g.circum')
}

/** Read settled editor facts; a guide never starts a solve during React render. */
export function useGuideGeometry(doc: SigilDoc, selfId: string | undefined, trial: string | undefined, view: string): GuideGeometry {
  const needed = needsGuideGeometry(game) && doc.shapes.length > 0
  const signal = draftPreviewSignal(game)
  useSyncExternalStore(needed ? signal.subscribe : inactive, signal.snapshot, signal.snapshot)
  const owner = game, context = needed ? game.geometryContextKey() : '', version = needed ? game.designsKey() : ''
  const cached = needed && !trial ? game.draftAnalysis(doc, selfId) : undefined
  const desired = useMemo(() => ({ owner, doc, selfId, context, version }), [owner, doc, selfId, context, version])
  const [settled, setSettled] = useState<{ desired: typeof desired; facts: GuideGeometry }>()
  useEffect(() => {
    // The mounted editor owns its preview, including error recovery. Reuse it
    // on the next guide tick instead of launching a competing worker.
    if (!needed || cached || (view === 'studio' && !trial)) return
    let cancelled = false, worker: Worker | undefined
    const accept = (a: SigilAnalysis) => { if (!cancelled) setSettled({ desired, facts: guideGeometry(a) }) }
    const fallback = () => {
      if (cancelled) return
      worker?.terminate(); worker = undefined
      // Preserve tutorial progress on browsers without Worker support, using
      // the same compatibility path as the editor, outside React render.
      accept(owner.analyzeDoc(doc, selfId))
    }
    const timer = window.setTimeout(() => {
      const ready = !trial && owner.draftAnalysis(doc, selfId)
      if (ready) { accept(ready); return }
      try {
        worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'analysis' })
        worker.onmessage = ({ data }: MessageEvent<PreviewReply>) => {
          if (cancelled || data.id !== 1) return
          if (data.type === 'analysis') { accept(data.analysis); worker?.terminate(); worker = undefined }
          else if (data.type === 'error') fallback()
        }
        worker.onerror = fallback
        const request: PreviewRequest = { id: 1, snapshot: analysisSnapshot(owner), doc, selfId, namedFound: [] }
        worker.postMessage(request)
      } catch { fallback() }
    }, 100)
    return () => { cancelled = true; window.clearTimeout(timer); worker?.terminate() }
  }, [needed, cached, desired, view, trial])
  return useMemo(() => !needed ? empty : cached ? guideGeometry(cached)
    : settled?.desired === desired ? settled.facts : empty, [needed, cached, settled, desired])
}
