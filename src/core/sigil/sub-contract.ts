import { cloneDoc, resolveDoc } from './ops'
import { R } from '../registry'
import { hasInput, isFamilyShape } from './family'
import { identityRotationOrder } from './symmetry-policy'
import type { AnalyzeContext, SigilAnalysis, SigilDoc, SubInfo } from './types'

/** Geometric content, independent of names, IDs and inscription aliases. The
 * caller supplies already bounded child identities for cyclic programs. */
export function contentKey(doc: SigilDoc, identity: (did: number) => string, rotationOrder: (did: number) => number): string {
  const parts = resolveDoc(cloneDoc(doc)).shapes.filter(s => !s.guide).map(s => {
    if (isFamilyShape(s)) {
      const helpers = [s.p.seed, s.p.seed2, s.p.anchor].map(seq => doc.shapes.find(p => p.seq === seq)?.p ?? null)
      return JSON.stringify([s.prim, { ...s.p, did: identity(s.p.did) }, helpers])
    }
    if (!R.primitives.must(s.prim).nested) {
      const point = (p: { x: number; y: number }) => [Math.round(p.x * 1e9) / 1e9, Math.round(p.y * 1e9) / 1e9]
      const curves = R.primitives.must(s.prim).geom(s.p).curves.map(c => {
        if (c.t === 'circle') return JSON.stringify([c.t, point(c.c), Math.round(c.r * 1e9) / 1e9])
        if (c.t === 'ray') { const length = Math.hypot(c.d.x, c.d.y); return JSON.stringify([c.t, point(c.o), point({ x: c.d.x / length, y: c.d.y / length })]) }
        return JSON.stringify([c.t, [point(c.a), point(c.b)].sort((a, b) => a[0] - b[0] || a[1] - b[1])])
      }).sort()
      return JSON.stringify([s.prim, [...new Set(curves)]])
    }
    const p: Record<string, number | string> = { ...s.p }
    if (s.prim === 'sub') p.did = identity(s.p.did)
    const n = s.prim === 'sub' ? rotationOrder(s.p.did) : 1
    if (typeof p.rot === 'number') {
      const period = Math.PI * 2 / n
      p.rot = n === Infinity ? 0 : Math.round((((p.rot % period) + period) % period) * 1e9) / 1e9
    }
    return JSON.stringify([s.prim, Object.keys(p).sort().map(k => [k, p[k]])])
  }).sort()
  const program = doc.shapes.filter(s => hasInput(s) || s.p.familyOutput === 1).map(s => [s.prim, s.p, s.bind,
    s.bind?.construct === 'advance' ? doc.shapes.find(m => m.seq === s.bind!.args.mapper)?.p : undefined])
  return JSON.stringify([...new Set(parts), ...(program.length ? [JSON.stringify(program)] : [])])
}

/** Intern exact, normalized document contents bottom-up; IDs are aliases, not geometry. */
export function designIdentities(docs: Record<string, { doc: SigilDoc }>) {
  const cyclic = Symbol('cyclic library')
  const keys = new Map<string, string>(), pool = new Map<string, string>(), active = new Set<string>()
  const visit = (id: string): string => {
    if (keys.has(id)) return keys.get(id)!
    if (active.has(id)) throw cyclic
    const d = docs[id]?.doc
    if (!d) return `missing:${id}`
    active.add(id)
    const signature = contentKey(d, did => visit(`d${did}`), rotationOrder)
    let token = pool.get(signature)
    if (!token) { token = `g${pool.size}`; pool.set(signature, token) }
    active.delete(id); keys.set(id, token)
    return token
  }
  const orders = new Map<number, number>()
  const finding = new Set<number>()
  const identity = (did: number): string => visit(`d${did}`)
  const rotationOrder = (did: number): number => {
    if (orders.has(did)) return orders.get(did)!
    if (finding.has(did)) return 1
    finding.add(did)
    const doc = docs[`d${did}`]?.doc
    const n = !doc ? 1 : identityRotationOrder(resolveDoc(cloneDoc(doc)).shapes.filter(s => !s.guide), identity, rotationOrder)
    finding.delete(did)
    orders.set(did, n)
    return n
  }
  try { for (const id of Object.keys(docs)) visit(id) }
  catch (error) { if (error === cyclic) return boundedIdentities(docs); throw error }
  return { identity, rotationOrder }
}

/** The graduation campaign has at most ten economic reference edges. For a
 * cyclic library use that finite content graph, never a source ID as identity.
 * Local rotation normalization still follows each bounded child. */
function boundedIdentities(docs: Record<string, { doc: SigilDoc }>) {
  const memo = new Map<string, { identity: string; rotation: number }>(), pool = new Map<string, string>()
  const visit = (did: number, depth: number): { identity: string; rotation: number } => {
    const key = `${did}:${depth}`, old = memo.get(key)
    if (old) return old
    const saved = docs[`d${did}`]?.doc
    if (!saved) return { identity: 'missing', rotation: 1 }
    const doc = depth ? saved : { ...saved, shapes: saved.shapes.map(s => s.prim === 'sub'
      ? { ...s, prim: 'circle', p: { cx: s.p.cx, cy: s.p.cy, r: s.p.r }, bind: undefined } : s) }
    const identity = (child: number) => depth ? visit(child, depth - 1).identity : 'terminal'
    const rotation = (child: number) => depth ? visit(child, depth - 1).rotation : 1
    const signature = contentKey(doc, identity, rotation)
    let token = pool.get(signature)
    if (!token) { token = `bounded:${pool.size}`; pool.set(signature, token) }
    const result = { identity: token, rotation: identityRotationOrder(resolveDoc(cloneDoc(doc)).shapes.filter(s => !s.guide), identity, rotation) }
    memo.set(key, result); return result
  }
  return { identity: (did: number) => visit(did, 10).identity, rotationOrder: (did: number) => visit(did, 10).rotation }
}

/** Export true active geometry; reward caps and unknown symmetry rules cannot alter it. */
export function subInfoFromAnalysis(a: SigilAnalysis): SubInfo | null {
  return a.kind === 'generator' ? { output: a.output, total: a.total, load: a.load, expandedLoad: a.expandedLoad,
    sym: a.features.geometry?.order ?? a.symmetry.n, geometry: a.features.geometry } : null
}

/** Preserve original shape IDs/merged diagnostics while making content aliases compare equal. */
export function canonicalSubDoc(doc: SigilDoc, ctx: AnalyzeContext): SigilDoc {
  if (!ctx.subIdentity) return doc
  const aliases = new Map<string, number>()
  return { ...doc, shapes: doc.shapes.map(s => {
    if (s.prim !== 'sub') return s
    const key = ctx.subIdentity!(s.p.did)
    const did = aliases.get(key) ?? s.p.did
    if (!s.guide) aliases.set(key, did)
    const order = ctx.sub?.(s.p.did)?.geometry?.order ?? ctx.subSymmetry?.(s.p.did) ?? 1
    const period = Math.PI * 2 / order
    const rot = order === Infinity ? 0 : Math.round(((((s.p.rot ?? 0) % period) + period) % period) * 1e9) / 1e9
    return did === s.p.did && rot === s.p.rot ? s : { ...s, p: { ...s.p, did, rot } }
  }) }
}

/** Identity below the reference; continuous compression above it, always ≤ input. */
export const compressSubQuality = (q: number, reference: number) =>
  q <= reference ? q : reference * (1 + Math.log(q / reference))
