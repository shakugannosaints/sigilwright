import { R } from '../registry'
import { contour, distinctInk, sameContour, type Contour } from '../geometry/contour'
import { polygonFacts } from '../geometry/facts'
import { EPS, TAU, angleNear, angleOf, len, modAngle, near, nearV } from '../math/vec'
import { rotationalOrder } from './symmetry'
import { xfReflect, xfRotate } from './xf'
import type { AnalyzeContext, Params, ShapeDef, ShapeGeom, SymmetryGeometry, SymmetryShape } from './types'

const TOL = EPS * 2
const geoms = new WeakMap<SymmetryShape, ShapeGeom>()
const ink = new WeakMap<SymmetryShape, Contour>()
const extents = new WeakMap<SymmetryShape, number>()
const classes = new WeakMap<SymmetryShape, string>()
const physical = (s: SymmetryShape) => {
  let value=ink.get(s)
  if (!value) { value=contour(geom(s).curves); ink.set(s,value) }
  return value
}
const comparisons = new WeakMap<SymmetryGeometry, WeakMap<SymmetryGeometry, Map<string, boolean>>>()
const reflections = new WeakMap<SymmetryGeometry, WeakMap<SymmetryGeometry, number[]>>()
const symmetryFacts = new Map<string, { order: number; axis?: number; retained: number[] }>()
let symmetryWeight = 0

/** Serialize the resolved DAG, preserving unresolved identities and aliased bodies.
 * Local indices avoid expanding a referenced body once for every placement. */
function bodyKey(root: SymmetryGeometry): string {
  const indices = new Map<SymmetryGeometry, number>(), bodies: unknown[] = []
  const visit = (body: SymmetryGeometry): number => {
    const previous = indices.get(body)
    if (previous !== undefined) return previous
    const index = bodies.length; indices.set(body, index); bodies.push(null)
    bodies[index] = [body.opaque ?? null, String(body.order),
      body.shapes.map(s => [s.prim, s.p, s.child ? visit(s.child) : null])]
    return index
  }
  visit(root); return JSON.stringify(bodies)
}
const geom = (s: SymmetryShape) => {
  let g = geoms.get(s)
  if (!g) { g = R.primitives.must(s.prim).geom(s.p); geoms.set(s, g) }
  return g
}

/** Match whole references, preserving component boundaries and using each child only once. */
function itemMatches(a: SymmetryShape, b: SymmetryShape, p: Params, _mirror: boolean, tol: number, transformedInk: () => Contour): boolean {
  if (a.prim !== 'sub' && b.prim !== 'sub') {
    const def=R.primitives.must(a.prim)
    return a.prim === b.prim && def.same(p,b.p,tol) || !def.nested && !R.primitives.must(b.prim).nested && sameContour(transformedInk(),physical(b),tol)
  }
  if (a.prim !== b.prim) return false
  if (!nearV({ x: p.cx, y: p.cy }, { x: b.p.cx, y: b.p.cy }, tol) || !near(p.r, b.p.r, tol)) return false
  if (!a.child || !b.child) return false
  // In the target reference's local coordinates the relative transform is still
  // a rotation/reflection about the origin. Never expand child cores or curves.
  const bw = b.p.w ?? 1
  return geometryMatches(a.child, b.child, bw * (p.rot - b.p.rot), (p.w ?? 1) !== bw)
}

/** Bijective matching prevents one nearby target from satisfying several instances. */
export function geometryMatches(a: SymmetryGeometry, b: SymmetryGeometry, angle: number, mirror = false, tol = TOL): boolean {
  if (a.opaque !== undefined || b.opaque !== undefined) {
    return !mirror && a.opaque === b.opaque && a.opaque !== undefined
      && (a.order === Infinity || angleNear(angle, 0, TAU / a.order, tol))
  }
  if (a.shapes.length !== b.shapes.length) return false
  let targets = comparisons.get(a)
  if (!targets) { targets = new WeakMap(); comparisons.set(a, targets) }
  let memo = targets.get(b)
  if (!memo) { memo = new Map(); targets.set(b, memo) }
  const key = `${mirror}:${modAngle(angle)}:${tol}`
  const cached = memo.get(key)
  if (cached !== undefined) return cached
  const groups = new Map<string, number[]>()
  b.shapes.forEach((s, i) => { const key = matchClass(s), group = groups.get(key) ?? []; group.push(i); groups.set(key, group) })
  const owners = new Map<number, number>()
  const xf = mirror ? xfReflect(angle / 2) : xfRotate(angle)
  const transformed = new Map<number, Params>()
  const transformedInk = new Map<number, Contour>()
  const assign = (i: number, visited: Set<number>): boolean => {
    let p = transformed.get(i)
    if (!p) { p = R.primitives.must(a.shapes[i].prim).transform(a.shapes[i].p, xf); transformed.set(i, p) }
    for (const j of groups.get(matchClass(a.shapes[i])) ?? []) {
      const sourceExtent = radialExtent(a.shapes[i]), targetExtent = radialExtent(b.shapes[j])
      if (sourceExtent !== targetExtent && Math.abs(sourceExtent - targetExtent) > tol * 4) continue
      if (visited.has(j) || !itemMatches(a.shapes[i], b.shapes[j], p, mirror, tol, () => {
        let value=transformedInk.get(i)
        if (!value) { value=contour(R.primitives.must(a.shapes[i].prim).geom(p!).curves); transformedInk.set(i,value) }
        return value
      })) continue
      visited.add(j)
      const owner = owners.get(j)
      if (owner === undefined || assign(owner, visited)) { owners.set(j, i); return true }
    }
    return false
  }
  const result = a.shapes.every((_s, i) => assign(i, new Set()))
  if (memo.size >= 256) memo.delete(memo.keys().next().value!)
  memo.set(key, result)
  return result
}

function divisors(n: number): number[] {
  const result: number[] = []
  for (let d = 1; d * d <= n; d++) if (n % d === 0) {
    result.push(d)
    if (d * d !== n) result.push(n / d)
  }
  return result
}

// Analytic curve kinds narrow candidates without introducing tool identity.
function matchClass(s: SymmetryShape): string {
  let value = classes.get(s)
  if (value === undefined) {
    const polygon = R.primitives.must(s.prim).nested ? undefined : polygonFacts(geom(s))
    value = R.primitives.must(s.prim).nested ? s.prim : polygon ? `polygon:${polygon.vertices.length}`
      : [...new Set(geom(s).curves.map(c => c.t))].sort().join(',')
    classes.set(s, value)
  }
  return value
}

/** Maximum distance of the actual ink from the origin is invariant under rotation.
 * Unlike tool-side radius/center metadata it is comparable across representations. */
function radialExtent(s: SymmetryShape): number {
  let value = extents.get(s)
  if (value === undefined) {
    value = Math.max(...geom(s).curves.map(c => c.t === 'ray' ? Infinity
      : c.t === 'circle' ? len(c.c) + c.r : Math.max(len(c.a), len(c.b))))
    extents.set(s, value)
  }
  return value
}

function continuous(s: SymmetryShape): boolean {
  if (s.prim === 'sub') return !!geom(s).center && len(geom(s).center!) <= TOL && s.child?.order === Infinity
  const curves = geom(s).curves
  return curves.length > 0 && curves.every(c => c.t === 'circle' && len(c.c) <= TOL)
}

/** A finite component orbit bounds the group's order, independent of progression caps. */
function rotationCandidates(body: SymmetryGeometry): number[] | undefined {
  let best: Set<number> | undefined
  for (const s of body.shapes) {
    const g = geom(s), off = !!g.center && len(g.center) > TOL
    if (continuous(s)) continue
    const radius = radialExtent(s)
    const count = body.shapes.filter(t => matchClass(t) === matchClass(s)
      && (radialExtent(t) === radius || Math.abs(radialExtent(t) - radius) <= TOL * 2)
      && (!off || !!geom(t).center && len(geom(t).center!) > TOL)).length
    const own = off ? 1 : s.prim === 'sub' ? s.child?.order ?? 1
      : rotationalOrder([{ id: '', seq: 0, prim: s.prim, p: s.p }], Math.max(2, polygonFacts(g)?.vertices.length ?? g.sides ?? g.curve?.n ?? 1))
    const candidates = new Set<number>()
    // After L turns an instance returns to itself: n must divide L × ownOrder.
    for (let l = 1; l <= count; l++) for (const n of divisors(l * own)) if (n >= 2) candidates.add(n)
    if (!best || candidates.size < best.size) best = candidates
    if (best.size === 0) break
  }
  return best ? [...best].sort((a, b) => b - a) : undefined
}

/** Candidate reflection transforms that map source components to target components. */
function reflectionAngles(a: SymmetryGeometry, b: SymmetryGeometry): number[] {
  if (a.opaque !== undefined || b.opaque !== undefined) return []
  let targets = reflections.get(a)
  if (!targets) { targets = new WeakMap(); reflections.set(a, targets) }
  const cached = targets.get(b)
  if (cached) return cached
  const candidates = new Set<number>()
  for (const s of a.shapes) {
    const g = geom(s)
    if (continuous(s)) continue
    for (const t of b.shapes.filter(t => matchClass(t) === matchClass(s))) {
      const h = geom(t)
      if (g.center && len(g.center) > TOL && h.center && len(h.center) > TOL) {
        candidates.add(modAngle(angleOf(g.center) + angleOf(h.center)))
      } else if (s.prim === 'sub' && s.child && t.child) {
        const sameW = (s.p.w ?? 1) === (t.p.w ?? 1)
        const target = sameW ? t.child : { ...t.child, shapes: t.child.shapes.map(child => ({ ...child, p: R.primitives.must(child.prim).transform(child.p, xfReflect(0)) })) }
        for (const angle of reflectionAngles(s.child, target)) candidates.add(modAngle((t.p.w ?? 1) * (sameW ? angle : -angle) + s.p.rot + t.p.rot))
      } else if (g.family === 'ray') {
        const source = g.curves.find(c => c.t === 'ray'), target = h.curves.find(c => c.t === 'ray')
        if (source?.t === 'ray' && target?.t === 'ray') candidates.add(modAngle(angleOf(source.d) + angleOf(target.d)))
      } else if (g.curve && h.curve) {
        for (let j = 0; j < g.curve.n; j++) candidates.add(modAngle(g.curve.rot + h.curve.rot + j * TAU / g.curve.n))
      } else {
        const p = g.vertices.find(p => len(p) > TOL)
        if (p) for (const q of h.vertices) if (len(q) > TOL) candidates.add(modAngle(angleOf(p) + angleOf(q)))
      }
    }
    // One non-continuous component must map to one target; its candidates are sufficient.
    break
  }
  if (candidates.size === 0 && a.shapes.length > 0 && rotationCandidates(a) === undefined) candidates.add(0)
  const result = [...candidates].filter(angle => geometryMatches(a, b, angle, true))
  targets.set(b, result)
  return result
}

/** Rotational facts alone; frame checks reuse the body's already computed shape geometry. */
export function geometryRotationOrder(body: SymmetryGeometry): number {
  if (body.shapes.length === 0) return 1
  const candidates = rotationCandidates(body)
  return candidates === undefined ? Infinity : candidates.find(n => geometryMatches(body, body, TAU / n)) ?? 1
}

/** Plain recursive geometry is shared by references; it contains no economic rewards. */
export function symmetryGeometry(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'> = {}, built?: ReadonlyMap<string, ShapeGeom>): SymmetryGeometry {
  return buildSymmetryGeometry(shapes, ctx, built, true)
}

export function symmetryGeometryUncached(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'> = {}, built?: ReadonlyMap<string, ShapeGeom>): SymmetryGeometry {
  return buildSymmetryGeometry(shapes, ctx, built, false)
}

function buildSymmetryGeometry(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'>, built: ReadonlyMap<string, ShapeGeom> | undefined, cached: boolean): SymmetryGeometry {
  const body: SymmetryGeometry = { shapes: shapes.map(s => {
    const item: SymmetryShape = { prim: s.prim, p: s.p }
    const g = built?.get(s.id)
    if (g) geoms.set(item, g)
    if (s.prim === 'sub') {
      const info = ctx.sub?.(s.p.did)
      item.child = info?.geometry ?? (info ? { shapes: [], order: info.sym, opaque: s.p.did } : undefined)
    }
    return item
  }), order: 1 }
  if (body.shapes.length === 0) return body
  const key = cached ? bodyKey(body) : ''
  const facts = cached ? symmetryFacts.get(key) : undefined
  if (facts) {
    symmetryFacts.delete(key); symmetryFacts.set(key, facts)
    body.shapes = facts.retained.map(i => body.shapes[i])
    body.order = facts.order; body.axis = facts.axis; return body
  }
  const original = body.shapes
  body.shapes = distinctInk(original, s => R.primitives.must(s.prim).nested ? undefined : physical(s))
  body.order = geometryRotationOrder(body)
  body.axis = reflectionAngles(body, body)[0]
  if (body.axis !== undefined) body.axis /= 2
  if (cached) {
    symmetryFacts.set(key, { order: body.order, axis: body.axis, retained: body.shapes.map(s => original.indexOf(s)) }); symmetryWeight += key.length * 2
    while (symmetryFacts.size > 1 && (symmetryFacts.size > 2048 || symmetryWeight > 16 * 1024 * 1024)) {
      const first = symmetryFacts.keys().next().value!
      symmetryWeight -= first.length * 2; symmetryFacts.delete(first)
    }
  }
  return body
}

/** Exact imported geometry at one placement, including different saved aliases. */
export function sameSubGeometry(a: Params, b: Params, ctx: Pick<AnalyzeContext, 'sub'>, tol: number): boolean {
  if (!nearV({ x: a.cx, y: a.cy }, { x: b.cx, y: b.cy }, tol) || !near(a.r, b.r, tol)) return false
  // Identical references remain duplicates even when a cycle/depth cutoff prevents
  // proving their full body symmetry. An unresolved component cannot manufacture copies.
  const sameW = (a.w ?? 1) === (b.w ?? 1)
  if (sameW && a.did === b.did && angleNear(a.rot ?? 0, b.rot ?? 0, TAU, tol)) return true
  const x = ctx.sub?.(a.did), y = ctx.sub?.(b.did)
  if (x?.geometry && y?.geometry) return geometryMatches(x.geometry, y.geometry, (b.w ?? 1) * ((a.rot ?? 0) - (b.rot ?? 0)), !sameW)
  return sameW && a.did === b.did && (x?.sym === Infinity || angleNear(a.rot ?? 0, b.rot ?? 0, TAU / (x?.sym ?? 1), tol))
}

/** One complete orbit, independently of unrelated or misplaced references. */
export function subOrbitMembers(seed: ShapeDef, shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'>, n: number, tol: number): string[] {
  if (!Number.isFinite(n) || n > shapes.length) return []
  const ids: string[] = []
  for (let i = 0; i < n; i++) {
    const p = R.primitives.must('sub').transform(seed.p, xfRotate(i * TAU / n))
    const target = shapes.find(t => !ids.includes(t.id) && sameSubGeometry(p, t.p, ctx, tol))
    if (!target) return []
    ids.push(target.id)
  }
  return ids
}
