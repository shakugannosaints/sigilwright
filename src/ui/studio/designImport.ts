import type { Game, PreparedDesignImport } from '../../core/economy/game'
import type { DesignPackage } from '../../core/save/designPackage'
import type { SigilDoc } from '../../core/sigil/types'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { ANALYSIS_IDLE_TIMEOUT } from '../../core/performance'
import { unpackPreview, type PreviewResult } from './preview'
import { summariesFor, type SummaryResult } from '../blueprint/librarySummaries'

export type ImportProgress = { index: number; total: number; phase: 'geometry' | 'curve' }
export type DesignImportSource = DesignPackage | { legacy: { name: string; doc: SigilDoc } }
export interface ImportRequest { snapshot: string; bundle: DesignImportSource; curves: PreparedDesignImport['curves'] }
export type ImportReply = { type: 'progress'; progress: ImportProgress }
  | { type: 'result'; source: number; preview: PreviewResult; summary: SummaryResult }
  | { type: 'done'; prepared: Omit<PreparedDesignImport, 'analyses'> }
  | { type: 'error'; error: string }

/** Keep incoming drawings private until their exact business inputs are ready. */
export async function importDesignInBackground(g: Game, bundle: DesignImportSource, signal: AbortSignal,
  progress: (value: ImportProgress) => void) {
  if (signal.aborted) throw new DOMException('Import cancelled', 'AbortError')
  if (typeof Worker === 'undefined') return 'legacy' in bundle
    ? { roots: [g.createDesign(bundle.legacy.name, bundle.legacy.doc)], count: 1 } : g.importDesignBundle(bundle)
  const owner = g.state
  let worker: Worker | undefined
  try { for (;;) {
    if (signal.aborted || g.state !== owner) throw new DOMException('Import cancelled', 'AbortError')
    const result = await new Promise<{ prepared: PreparedDesignImport; summaries: SummaryResult[] }>((resolve, reject) => {
      worker ??= new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'import' })
      const active = worker
      const analyses: PreparedDesignImport['analyses'] = [], summaries: SummaryResult[] = []
      let timer: ReturnType<typeof setTimeout>
      let finished = false
      const finish = (error?: unknown, prepared?: PreparedDesignImport) => {
        if (finished) return
        finished = true
        clearTimeout(timer); signal.removeEventListener('abort', abort); active.onmessage = active.onerror = null
        if (error) reject(error); else resolve({ prepared: prepared!, summaries })
      }
      const abort = () => finish(new DOMException('Import cancelled', 'AbortError'))
      const renew = () => { clearTimeout(timer); timer = setTimeout(() => finish(new Error('Import analysis timed out')), ANALYSIS_IDLE_TIMEOUT) }
      signal.addEventListener('abort', abort, { once: true })
      active.onmessage = ({ data }: MessageEvent<ImportReply>) => {
        renew()
        if (data.type === 'progress') progress(data.progress)
        else if (data.type === 'result') { analyses.push({ source: data.source, analysis: unpackPreview(data.preview) }); summaries.push(data.summary) }
        else if (data.type === 'done') finish(undefined, { ...data.prepared, analyses })
        else finish(new Error(data.error))
      }
      active.onerror = event => finish(new Error(event.message))
      renew()
      try { active.postMessage({ snapshot: analysisSnapshot(g), bundle, curves: g.curveScoreSnapshot() } satisfies ImportRequest) }
      catch (error) { finish(error) }
    })
    const p = result.prepared
    if (signal.aborted || g.state !== owner) throw new DOMException('Import cancelled', 'AbortError')
    if (p.context !== g.geometryContextKey() || p.economy !== g.economicContextKey() || p.research !== g.state.research.join(',')
      || p.version !== g.designsKey() || p.nextId !== g.state.nextId) continue
    const imported = 'legacy' in bundle ? { roots: [g.createDesign(bundle.legacy.name, bundle.legacy.doc, p)], count: 1 }
      : g.importDesignBundle(bundle, p)
    for (const summary of result.summaries) summariesFor(g).accept(g, summary)
    return imported
  } } finally { worker?.terminate() }
}
