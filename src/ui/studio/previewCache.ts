import type { Game } from '../../core/economy/game'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import type { PreviewResult } from './preview'
import { geometryDoc, sameDoc } from '../../core/sigil/ops'
import { settleInscription } from '../../core/sigil/inscription-settle'
import type { ResonanceHint } from '../../core/sigil/resonance'

const MAX_ENTRY_WEIGHT = 200_000
const MAX_CURRENT_WEIGHT = 1_000_000
function previewWeight(key: string, a: SigilAnalysis, points: number): number {
  return key.length + points + a.cores.reduce((n, c) => n + 8 + c.core.vertices.length * 2 + c.muls.length * 2, 0)+(a.spatial?.paths.reduce((n,p)=>n+p.points.length*3,0)??0)
}
/** Check the history or current-preview budget before allocating point objects. */
export function canCachePackedPreview(key: string, reply: PreviewResult, current = false): boolean {
  return previewWeight(key, reply.analysis, 5 * (reply.points.offsets.length - 1) + reply.points.ids.length +
    (reply.points.geometryIds?.length ?? reply.points.ids.length)+(reply.points.spatial?.xyz.length??0))
    <= (current ? MAX_CURRENT_WEIGHT : MAX_ENTRY_WEIGHT)
}

/** Geometry-only previews; context, referenced revisions and self identity are exact. */
export function previewKey(doc: SigilDoc, context: string, version: string, id?: string): string {
  if(doc.dimension===3)return JSON.stringify([id,context,version,doc.dimension,doc.spatial])
  return JSON.stringify([id, context, version, geometryDoc(doc).shapes, doc.nextSeq, doc.purpose ?? 'amplifier'])
}
/** Check live state on delivery, including the interval before React renders an edit. */
export function currentPreviewContext(owner:Game,liveOwner:Game,doc:SigilDoc,context:string,references:string):boolean {
  return owner===liveOwner && owner.geometryContextKey()===context && owner.referencedDesignKey(doc)===references
}
export function previewHintsKey(doc: SigilDoc, context: string, dependencies: string, id: string | undefined, found: string[], progress = ''): string {
  return `${previewKey(doc, context, dependencies, id)}|${JSON.stringify([...found].sort())}|${progress}`
}

export class PreviewCache {
  private entries = new Map<string, { analysis: SigilAnalysis; weight: number }>()
  private weight = 0
  private current?: { key: string; analysis: SigilAnalysis }
  private hints = new Map<string, ResonanceHint[]>()

  getHints(key: string): ResonanceHint[] | undefined { return this.hints.get(key) }
  putHints(key: string, hints: ResonanceHint[]): void {
    if (key.length > 1_000_000 || hints.reduce((weight, hint) => weight + hint.shapes.length, 0) > 20_000) return
    this.hints.delete(key); this.hints.set(key, hints)
    while (this.hints.size > 4) this.hints.delete(this.hints.keys().next().value!)
  }

  get(key: string): SigilAnalysis | undefined {
    if (this.current?.key === key) return this.current.analysis
    const entry = this.entries.get(key)
    if (entry) { this.entries.delete(key); this.entries.set(key, entry) }
    return entry?.analysis
  }

  /** One large accepted current drawing, separate from the small history budget. */
  putCurrent(key: string, analysis: SigilAnalysis): void {
    const weight = previewWeight(key, analysis, analysis.features.points.reduce((n, p) => n + 5 + p.ids.length + (p.geometryIds ?? p.ids).length, 0))
    if (weight <= MAX_ENTRY_WEIGHT) { this.put(key, analysis); return }
    if (weight <= MAX_CURRENT_WEIGHT) this.current = { key, analysis }
  }

  put(key: string, analysis: SigilAnalysis): void {
    const weight = previewWeight(key, analysis, analysis.features.points.reduce((n, p) => n + 5 + p.ids.length + (p.geometryIds ?? p.ids).length, 0))
    // A huge one-off result must not evict every useful recent preview.
    if (weight > MAX_ENTRY_WEIGHT) return
    const old = this.entries.get(key)
    if (old) { this.weight -= old.weight; this.entries.delete(key) }
    this.entries.set(key, { analysis, weight }); this.weight += weight
    while (this.entries.size > 4 || this.weight > 600_000) {
      const first = this.entries.keys().next().value!
      this.weight -= this.entries.get(first)!.weight; this.entries.delete(first)
    }
  }
}

/** Ignore labels and the outer inscription; IDs, guides and construction bindings stay exact. */
export function samePreviewGeometry(a: SigilDoc, b: SigilDoc): boolean {
  return sameDoc(geometryDoc(a), geometryDoc(b))
}
export function savedPreview(game: Game, doc: SigilDoc, id?: string): SigilAnalysis | undefined {
  const saved = id && game.state.designs[id], analysis = id && game.peekAnalysis(id)
  if (!saved || !analysis || !samePreviewGeometry(saved.doc, doc)) return
  return { ...settleInscription(analysis, { ...doc, ins: undefined }, game.ctx()),
    curveQuality: analysis.curveQuality ?? game.peekCurveQuality(doc) }
}
export function rememberSavedPreview(game: Game, doc: SigilDoc, id: string | undefined, analysis: SigilAnalysis,
  context: string, version: string): boolean {
  const saved = id && game.state.designs[id]
  if (!saved || !samePreviewGeometry(saved.doc, doc)) return false
  return game.rememberAnalysis(saved.id, saved.doc, settleInscription(analysis, saved.doc, game.ctx()), game.ctx(), version, context)
}

const caches = new WeakMap<Game, PreviewCache>()
export function previewsFor(game: Game): PreviewCache {
  let cache = caches.get(game)
  if (!cache) { cache = new PreviewCache(); caches.set(game, cache) }
  return cache
}
