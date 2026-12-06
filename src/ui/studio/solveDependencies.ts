import { completeDesignSolve, type Game } from '../../core/economy/game'
import { R } from '../../core/registry'
import type { SigilDoc } from '../../core/sigil/types'
import { ANALYSIS_IDLE_TIMEOUT } from '../../core/performance'
import { analysisSnapshot } from '../sigil/analysisSnapshot'
import { solvedProduction } from './metrics'
import { unpackPreview } from './preview'
import type { DependencyReply, DependencyResult } from './dependencies.worker'

/** Leaf-first order, once per saved design even for shared or cyclic references. */
export function unresolvedDependencies(g: Game, doc: SigilDoc, selfId?: string): string[] {
  const seen = new Set<string>(selfId ? [selfId] : [])
  const ids: string[] = []
  function visit(body: SigilDoc) {
    for (const shape of body.shapes) {
      const ref = !shape.guide && R.primitives.get(shape.prim)?.nested?.(shape.p)
      if (!ref) continue
      const id = 'd' + ref.did
      if (seen.has(id)) continue
      seen.add(id)
      const child = g.state.designs[id]
      if (!child) continue
      visit(child.doc)
      if (child.unresolved) ids.push(id)
    }
  }
  visit(doc)
  return ids
}

export function applyDependency(g: Game, result: DependencyResult): boolean {
  const d = g.state.designs[result.id]
  if (!d?.unresolved || g.designsKey() !== result.version || g.geometryContextKey() !== result.context ||
    g.economicContextKey() !== result.economyContext) return false
  const analysis = unpackPreview(result.preview)
  return completeDesignSolve(g, d.id, d.doc, analysis, result.context, result.version, solvedProduction(analysis, result.detail))
}

export async function solveDependencies(g: Game, doc: SigilDoc, selfId: string | undefined, signal: AbortSignal,
  onProgress: (done: number, total: number) => void): Promise<void> {
  signal.throwIfAborted()
  const ids = unresolvedDependencies(g, doc, selfId)
  onProgress(0, ids.length)
  signal.throwIfAborted()
  if (!ids.length) return
  const state = g.state
  const worker = new Worker(new URL('../compute.worker.ts', import.meta.url), { type: 'module', name: 'dependencies' })
  let abort: () => void
  let timer: ReturnType<typeof setTimeout>
  try {
    await new Promise<void>((resolve, reject) => {
      let done = 0
      abort = () => reject(new DOMException('Dependency solve cancelled', 'AbortError'))
      signal.addEventListener('abort', abort, { once: true })
      const renew = () => {
        clearTimeout(timer)
        timer = setTimeout(() => reject(new Error('Dependency solve timed out')), ANALYSIS_IDLE_TIMEOUT)
      }
      worker.onmessage = ({ data }: MessageEvent<DependencyReply>) => {
        try {
          if (signal.aborted || g.state !== state) return abort()
          if ('error' in data) throw new Error(data.error)
          if (ids[done] !== data.id || !applyDependency(g, data)) throw new Error('Dependency solve inputs changed')
          onProgress(++done, ids.length)
          if (done === ids.length) resolve()
          else renew()
        } catch (error) { reject(error) }
      }
      worker.onerror = event => reject(new Error(event.message))
      worker.onmessageerror = () => reject(new Error('Unreadable dependency solve result'))
      renew()
      worker.postMessage({ snapshot: analysisSnapshot(g), ids })
    })
  } finally {
    clearTimeout(timer!)
    signal.removeEventListener('abort', abort!)
    worker.terminate()
  }
}
