import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { resonanceSteps, type ResonanceHint } from '../../core/sigil/resonance'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { R } from '../../core/registry'
import { recognizeNamed } from '../../core/sigil/analyze'

/** Preview work scales with boundary pieces, not just the number of tools used.
 * Nested drawings count their contents once; dense sampled curves stay costly. */
export function requiresBackgroundPreview(doc: SigilDoc, nestedDoc: (id: string) => SigilDoc | undefined = () => undefined): boolean {
  let weight = 0
  const seen = new Set<string>(), pending = [doc]
  while (pending.length) {
    for (const s of pending.pop()!.shapes) {
      const def = R.primitives.get(s.prim), n = def?.nested?.(s.p)
      weight += ['rose', 'cycloid', 'spiral'].includes(s.prim) ? 64
        : n ? 1 : Math.max(1, def?.geom(s.p).curves.length ?? 1)
      if (weight >= 96) return true
      const id = n ? `d${n.did}` : ''
      if (id && !seen.has(id)) { seen.add(id); const child = nestedDoc(id); if (child) pending.push(child) }
    }
  }
  return false
}

export interface PreviewRequest {
  id: number
  snapshot?: string
  doc: SigilDoc
  selfId?: string
  trial?: string
  namedFound: string[]
  base?: PreviewResult
}
export interface PackedPoints {
  xy: Float64Array
  offsets: Uint32Array
  ids: Uint32Array
  names: string[]
}
export interface PreviewResult {
  id: number
  analysis: SigilAnalysis
  trial?: ReturnType<Game['trialCheck']>
  points: PackedPoints
}
export type PreviewReply = ({ type: 'analysis' } & PreviewResult) |
  { type: 'performance'; id: number; ms: number } |
  { type: 'hints'; id: number; hints: ResonanceHint[] } | { type: 'error'; id: number; message: string }

/** Transfer the quadratic point graph as compact buffers, without cloning its objects. */
export function packPreview(id: number, a: SigilAnalysis, trial?: ReturnType<Game['trialCheck']>): PreviewResult {
  const points = a.features.points, xy = new Float64Array(points.length * 2), offsets = new Uint32Array(points.length + 1)
  const ids = new Uint32Array(points.reduce((n, p) => n + p.ids.length, 0)), names: string[] = [], index = new Map<string, number>()
  let cursor = 0
  for (let i = 0; i < points.length; i++) {
    xy[2 * i] = points[i].p.x; xy[2 * i + 1] = points[i].p.y
    offsets[i] = cursor
    for (const name of points[i].ids) {
      let n = index.get(name)
      if (n === undefined) { n = names.length; names.push(name); index.set(name, n) }
      ids[cursor++] = n
    }
  }
  offsets[points.length] = cursor
  const features = { ...a.features, points: [] }
  delete features.ctx // Context contains callbacks; the UI consumes the resolved data.
  const analysis = { ...a, features }
  return { id, analysis, trial: trial ? { ...trial, a: analysis } : undefined, points: { xy, offsets, ids, names } }
}

export function unpackPreview(reply: PreviewResult): SigilAnalysis {
  const { xy, offsets, ids, names } = reply.points
  const points = Array.from({ length: offsets.length - 1 }, (_, i) => ({
    p: { x: xy[2 * i], y: xy[2 * i + 1] }, ids: Array.from(ids.subarray(offsets[i], offsets[i + 1]), n => names[n]),
  }))
  return { ...reply.analysis, features: { ...reply.analysis.features, points } }
}

/** Reuse a context snapshot across editor changes; this Game has no tick or save writes. */
export class PreviewEngine {
  private game?: Game
  private load(request: PreviewRequest): Game {
    if (request.snapshot !== undefined) {
      const next = new Game(deserialize(request.snapshot))
      if (this.game) next.reuseAnalysisCaches(this.game)
      this.game = next
    }
    if (!this.game) throw new Error('Missing preview context')
    return this.game
  }
  /** The strict result is already complete; only the original loose-tolerance
   * hint passes remain. Do not repeat scoring or named recognition here. */
  hintBase(request: PreviewRequest): SigilAnalysis {
    this.load(request)
    if (!request.base) throw new Error('Missing cached geometry')
    return unpackPreview(request.base)
  }
  compute(request: PreviewRequest): PreviewResult {
    const game = this.load(request)
    const trial = request.trial ? game.trialCheck(request.trial, request.doc) : undefined
    const base = !request.trial && request.base ? unpackPreview(request.base) : undefined
    if (base) {
      base.features.ctx = request.selfId ? { ...game.ctx(), sub: game.subResolver(1, [request.selfId]) } : game.ctx()
      base.named = recognizeNamed(base.features)
    }
    const a = trial?.a ?? base ?? game.analyzeDoc(request.doc, request.selfId)
    return packPreview(request.id, { ...a, curveQuality: base?.curveQuality ?? game.curveQuality(request.doc) }, trial)
  }
  hints(request: PreviewRequest, a: SigilAnalysis): ResonanceHint[] {
    const steps = this.hintSteps(request, a)
    let step = steps.next()
    while (!step.done) step = steps.next()
    return step.value
  }
  *hintSteps(request: PreviewRequest, a: SigilAnalysis): Generator<void, ResonanceHint[]> {
    if (!this.game) return []
    const t = request.trial ? R.trials.get(request.trial) : undefined
    const ctx = t ? this.game.trialCtx(t) : this.game.ctx()
    const found = new Set(request.namedFound)
    return yield* resonanceSteps(request.doc, request.selfId && !t ? { ...ctx, sub: this.game.subResolver(1, [request.selfId]) } : ctx, a, { namedFound: id => found.has(id) })
  }
}
