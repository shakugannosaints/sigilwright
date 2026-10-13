import { measureMainThread } from '../../core/performance'
import '../../content'
import { Game } from '../../core/economy/game'
import { deserialize } from '../../core/save/save'
import { resonanceSteps, type ResonanceHint } from '../../core/sigil/resonance'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { R } from '../../core/registry'
import { recognizeNamed } from '../../core/sigil/analyze'
import { boundaryIndex, boundaryMembership } from '../../core/geometry/entities'

/** Preview work scales with boundary pieces, not just the number of tools used.
 * Nested drawings count their contents once; dense sampled curves stay costly. */
export function requiresBackgroundPreview(doc: SigilDoc, nestedDoc: (id: string) => SigilDoc | undefined = () => undefined): boolean {
  if(doc.dimension===3)return true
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
  spatial?: { xyz:Float64Array;offsets:Uint32Array;paths:Omit<import('../../core/spatial/types').SpatialPath,'points'>[] }
  xy: Float64Array
  offsets: Uint32Array
  ids: Uint32Array
  names: string[]
  geometryOffsets?: Uint32Array
  geometryIds?: Uint32Array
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
  const geometryOffsets = new Uint32Array(points.length + 1)
  const geometryIds = new Uint32Array(points.reduce((n, p) => n + (p.geometryIds ?? p.ids).length, 0))
  const intern = (name: string) => {
    let n = index.get(name)
    if (n === undefined) { n = names.length; names.push(name); index.set(name, n) }
    return n
  }
  let cursor = 0, geometryCursor = 0
  for (let i = 0; i < points.length; i++) {
    xy[2 * i] = points[i].p.x; xy[2 * i + 1] = points[i].p.y
    offsets[i] = cursor
    for (const name of points[i].ids) ids[cursor++] = intern(name)
    geometryOffsets[i] = geometryCursor
    for (const name of points[i].geometryIds ?? points[i].ids) geometryIds[geometryCursor++] = intern(name)
  }
  offsets[points.length] = cursor
  geometryOffsets[points.length] = geometryCursor
  const features = { ...a.features, points: [] }
  delete features.ctx // Context contains callbacks; the UI consumes the resolved data.
  let spatial:PackedPoints['spatial']
  if(a.spatial) {
    const xyz=new Float64Array(a.spatial.paths.reduce((n,p)=>n+p.points.length*3,0)),offsets=new Uint32Array(a.spatial.paths.length+1)
    let pos=0;const paths=a.spatial.paths.map((p,i)=>{offsets[i]=pos;for(const q of p.points){xyz[pos++]=q.x;xyz[pos++]=q.y;xyz[pos++]=q.z}const {points:_points,...meta}=p;return meta});offsets[paths.length]=pos
    spatial={xyz,offsets,paths}
  }
  const analysis = { ...a, features,...(a.spatial?{spatial:{...a.spatial,paths:[]}}:{}) }
  return { id, analysis, trial: trial ? { ...trial, a: analysis } : undefined, points: { xy, offsets, ids, names, geometryOffsets, geometryIds,...(spatial?{spatial}:{}) } }
}

export function pointTransfers(points: PackedPoints): Transferable[] {
  const buffers: Transferable[] = [points.xy.buffer, points.offsets.buffer, points.ids.buffer]
  if (points.geometryOffsets) buffers.push(points.geometryOffsets.buffer)
  if (points.geometryIds) buffers.push(points.geometryIds.buffer)
  if(points.spatial)buffers.push(points.spatial.xyz.buffer,points.spatial.offsets.buffer)
  return buffers
}

export function unpackPreview(reply: PreviewResult): SigilAnalysis {
  return measureMainThread('result', () => {
    const { xy, offsets, ids, names, geometryOffsets, geometryIds } = reply.points
    const points = Array.from({ length: offsets.length - 1 }, (_, i) => ({
      p: { x: xy[2 * i], y: xy[2 * i + 1] }, ids: Array.from(ids.subarray(offsets[i], offsets[i + 1]), n => names[n]),
    }))
    const features = { ...reply.analysis.features, points }
    if (geometryOffsets && geometryIds) {
      for (const [i, p] of (points as SigilAnalysis['features']['points']).entries())
        p.geometryIds = Array.from(geometryIds.subarray(geometryOffsets[i], geometryOffsets[i + 1]), n => names[n])
    } else {
      // Compatibility for previously packed replies. New workers transfer their
      // settled membership; the receiving UI does no boundary analysis.
      const index = boundaryIndex(features)
      for (const p of points as SigilAnalysis['features']['points']) p.geometryIds = boundaryMembership(index, p, features.tol)
    }
    const packed=reply.points.spatial
    const spatial=reply.analysis.spatial&&packed?{...reply.analysis.spatial,paths:packed.paths.map((p,i)=>({...p,points:Array.from({length:(packed.offsets[i+1]-packed.offsets[i])/3},(_,j)=>{const k=packed.offsets[i]+j*3;return {x:packed.xyz[k],y:packed.xyz[k+1],z:packed.xyz[k+2]}})}))}:reply.analysis.spatial
    return { ...reply.analysis, features,...(spatial?{spatial}:{}) }
  })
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
      base.features.ctx = game.analysisContext(request.doc, request.selfId)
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
    const ctx = t ? this.game.trialCtx(t) : this.game.analysisContext(request.doc, request.selfId)
    const found = new Set(request.namedFound)
    return yield* resonanceSteps(request.doc, ctx, a, { namedFound: id => found.has(id), namedReady: id => this.game!.namedReady(id) })
  }
}
