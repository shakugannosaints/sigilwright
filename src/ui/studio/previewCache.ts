import type { Game } from '../../core/economy/game'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'

/** Geometry-only previews; context, referenced revisions and self identity are exact. */
export function previewKey(doc: SigilDoc, context: string, version: string, id?: string): string {
  return JSON.stringify([id, context, version, doc.shapes, doc.nextSeq])
}

export class PreviewCache {
  private entries = new Map<string, { analysis: SigilAnalysis; weight: number }>()
  private weight = 0

  get(key: string): SigilAnalysis | undefined {
    const entry = this.entries.get(key)
    if (entry) { this.entries.delete(key); this.entries.set(key, entry) }
    return entry?.analysis
  }

  put(key: string, analysis: SigilAnalysis): void {
    const weight = key.length + analysis.features.points.reduce((n, p) => n + 4 + p.ids.length, 0)
      + analysis.cores.reduce((n, c) => n + 8 + c.core.vertices.length * 2 + c.muls.length * 2, 0)
    // A huge one-off result must not evict every useful recent preview.
    if (weight > 200_000) return
    const old = this.entries.get(key)
    if (old) { this.weight -= old.weight; this.entries.delete(key) }
    this.entries.set(key, { analysis, weight }); this.weight += weight
    while (this.entries.size > 4 || this.weight > 600_000) {
      const first = this.entries.keys().next().value!
      this.weight -= this.entries.get(first)!.weight; this.entries.delete(first)
    }
  }
}

const caches = new WeakMap<Game, PreviewCache>()
export function previewsFor(game: Game): PreviewCache {
  let cache = caches.get(game)
  if (!cache) { cache = new PreviewCache(); caches.set(game, cache) }
  return cache
}
