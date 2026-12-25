import { R } from '../registry'
import { contour, covered, distinctInk, INK_EPS, sameContour, type Contour } from '../geometry/contour'
import { circularPaths } from '../geometry/circular'
import { type BoundaryIndex } from '../geometry/entities'
import { straightSpans } from '../geometry/straight'
import { polygonFacts } from '../geometry/facts'
import { EPS, TAU, angleNear, angleOf, len, modAngle, near, nearV } from '../math/vec'
import { rotationalOrder } from './symmetry'
import { xfReflect, xfRotate } from './xf'
import type { AnalyzeContext, Params, ShapeDef, ShapeGeom, SymmetryGeometry, SymmetryShape, Xf } from './types'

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
type AngleMemo = Map<number, boolean>
const comparisonIds = new WeakMap<SymmetryGeometry, object>()
const comparisons = new WeakMap<object, WeakMap<object, Map<number, [AngleMemo, AngleMemo]>>>()
// A shared budget bounds exact-angle results without repeatedly evicting a
// deep reference's small working set during one parent comparison. Buckets do
// not retain geometry; retired bodies and their source drawings remain weak.
const comparisonWindows = new Map<AngleMemo, true>()
const COMPARISON_LIMIT = 262144
let comparisonSize = 0, lastComparison: AngleMemo | undefined
function touchComparison(memo: AngleMemo): void {
  if (lastComparison === memo) return
  comparisonWindows.delete(memo); comparisonWindows.set(memo, true); lastComparison = memo
}
const matchIndices = new WeakMap<SymmetryGeometry['shapes'], { groups: Map<string, number[]>; order: number[] }>()
const inkIndices = new WeakMap<number[], Map<number, Map<string, number[]>>>()
const rayIndices = new WeakMap<number[], number[][]>()

function matchIndex(shapes: SymmetryShape[]) {
  const cached = matchIndices.get(shapes)
  if (cached) return cached
  const groups = new Map<string, number[]>()
  shapes.forEach((s, i) => {
    const key = matchClass(s), group = groups.get(key)
    if (group) group.push(i)
    else groups.set(key, [i])
  })
  // Start with the fewest possible targets. Local ink still precedes recursive
  // references. Only the search order changes in this perfect-matching problem.
  const order = [...groups.values()].sort((a, b) =>
    Number(shapes[a[0]].prim === 'sub') - Number(shapes[b[0]].prim === 'sub') || a.length - b.length).flat()
  const index = { groups, order }
  matchIndices.set(shapes, index)
  return index
}

/** Search likely identical ink first, then every original target. This is only
 * an ordering hint: collisions, boundary roundoff and primitive aliases cannot
 * change the exact predicate or the existence of a one-to-one match. */
function preferredInk(body: SymmetryGeometry, group: number[], source: Contour, tol: number): number[] {
  if (!(tol > 0) || !Number.isFinite(tol) || !source.bounds.every(Number.isFinite)) return []
  const cell = tol * 4, x = Math.floor(source.bounds[0] / cell), y = Math.floor(source.bounds[1] / cell)
  if (!Number.isSafeInteger(x) || !Number.isSafeInteger(y)) return []
  let tolerances = inkIndices.get(group)
  if (!tolerances) { tolerances = new Map(); inkIndices.set(group, tolerances) }
  let grid = tolerances.get(tol)
  if (!grid) {
    grid = new Map(); tolerances.set(tol, grid)
    if (tolerances.size > 4) tolerances.delete(tolerances.keys().next().value!)
    for (const j of group) {
      const bounds = physical(body.shapes[j]).bounds
      if (!bounds.every(Number.isFinite)) continue
      const key = `${Math.floor(bounds[0] / cell)},${Math.floor(bounds[1] / cell)}`
      const row = grid.get(key) ?? []; row.push(j); grid.set(key, row)
    }
  }
  const likely: number[] = []
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
    for (const j of grid.get(`${x + dx},${y + dy}`) ?? []) {
      const target = physical(body.shapes[j]).bounds
      if (source.bounds.every((v, i) => Math.abs(v - target[i]) <= cell)) likely.push(j)
    }
  }
  return likely.sort((a, b) => a - b)
}

// Rays have no finite bounding box. Index directions once per target group,
// including adjacent sectors across zero. The sector width affects search
// order only. Matching still checks the actual origins and directions.
const RAY_SECTORS = 512
const raySector = (angle: number) => Math.floor(modAngle(angle) / TAU * RAY_SECTORS) % RAY_SECTORS
function preferredRays(body: SymmetryGeometry, group: number[], angle: number): number[] {
  let sectors = rayIndices.get(group)
  if (!sectors) {
    sectors = []
    for (const j of group) {
      const target = body.shapes[j]
      if (target.prim !== 'ray') continue
      const center = raySector(target.p.a)
      for (let d = -1; d <= 1; d++) {
        const sector = (center + d + RAY_SECTORS) % RAY_SECTORS
        sectors[sector] ??= []
        sectors[sector].push(j)
      }
    }
    rayIndices.set(group, sectors)
  }
  return sectors[raySector(angle)] ?? []
}

type PhaseTarget = { index: number; phase: number }
type ReferenceIndex = { order: number; byW: Map<number, PhaseTarget[]> }
const referenceIndices = new WeakMap<SymmetryGeometry, WeakMap<object, ReferenceIndex>>()
const reflections = new WeakMap<SymmetryGeometry, WeakMap<SymmetryGeometry, number[]>>()
const symmetryFacts = new Map<string, { order: number; axis?: number; retained: number[]; comparisonId: object }>()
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
      body.shapes.map(s => [s.prim, s.p, s.outline, s.child ? visit(s.child) : null])]
    return index
  }
  visit(root); return JSON.stringify(bodies)
}
const geom = (s: SymmetryShape) => {
  if (s.outline) return s.outline
  let g = geoms.get(s)
  if (!g) { g = R.primitives.must(s.prim).geom(s.p); geoms.set(s, g) }
  return g
}

/** Match whole references, preserving component boundaries and using each child only once. */
function itemMatches(a: SymmetryShape, b: SymmetryShape, p: Params, _mirror: boolean, tol: number, transformedInk: () => Contour): boolean {
  if (a.prim !== 'sub' && b.prim !== 'sub') {
    const def=R.primitives.must(a.prim)
    return !a.outline && !b.outline && a.prim === b.prim && def.same(p,b.p,tol) || !def.nested && !R.primitives.must(b.prim).nested && sameContour(transformedInk(),physical(b),tol)
  }
  if (a.prim !== b.prim) return false
  if (!nearV({ x: p.cx, y: p.cy }, { x: b.p.cx, y: b.p.cy }, tol) || !near(p.r, b.p.r, tol)) return false
  if (!a.child || !b.child) return false
  // In the target reference's local coordinates the relative transform is still
  // a rotation/reflection about the origin. Never expand child cores or curves.
  const bw = b.p.w ?? 1
  return geometryMatches(a.child, b.child, bw * (p.rot - b.p.rot), (p.w ?? 1) !== bw)
}

/** Index only the search order. A missed or imperfect hint still falls back to
 * every target and the exact recursive predicate; no angle is rounded. */
function preferredReferences(body: SymmetryGeometry, child: SymmetryGeometry, p: Params, tol: number): number[] {
  const identity = comparisonIds.get(child) ?? child, period = TAU / child.order
  if (!(period > 0) && child.order !== Infinity) return []
  let children = referenceIndices.get(body)
  if (!children) { children = new WeakMap(); referenceIndices.set(body, children) }
  let index = children.get(identity)
  if (!index || index.order !== child.order) {
    index = { order: child.order, byW: new Map() }; children.set(identity, index)
    body.shapes.forEach((target, j) => {
      if (target.prim !== 'sub' || !target.child || (comparisonIds.get(target.child) ?? target.child) !== identity) return
      const w = target.p.w ?? 1
      if (w !== 1 && w !== -1) return
      const row = index!.byW.get(w) ?? []
      row.push({ index: j, phase: child.order === Infinity ? 0 : modAngle(target.p.rot, period) }); index!.byW.set(w, row)
    })
    for (const row of index.byW.values()) row.sort((a, b) => a.phase - b.phase)
  }
  const likely = new Set<number>()
  const keep = (j: number) => {
    const target = body.shapes[j].p
    if (nearV({ x: p.cx, y: p.cy }, { x: target.cx, y: target.cy }, tol) && near(p.r, target.r, tol)) likely.add(j)
  }
  for (const [w, row] of index.byW) {
    const axis = (p.w ?? 1) !== w ? child.axis : 0
    if (axis === undefined) continue
    if (child.order === Infinity || period <= TOL * 2) { row.forEach(t => keep(t.index)); continue }
    const phase = modAngle(p.rot - w * axis * 2, period)
    // Search both sides of the periodic boundary. The extra candidates are
    // harmless: matching still uses the original relative-angle arithmetic.
    for (const center of [phase - period, phase, phase + period]) {
      let lo = 0, hi = row.length
      while (lo < hi) { const mid = (lo + hi) >>> 1; if (row[mid].phase < center - TOL) lo = mid + 1; else hi = mid }
      for (let j = lo; j < row.length && row[j].phase <= center + TOL; j++) keep(row[j].index)
    }
  }
  return [...likely]
}

/** Bijective matching prevents one nearby target from satisfying several instances. */
export function geometryMatches(a: SymmetryGeometry, b: SymmetryGeometry, angle: number, mirror = false, tol = TOL): boolean {
  if (a.opaque !== undefined || b.opaque !== undefined) {
    return !mirror && a.opaque === b.opaque && a.opaque !== undefined
      && (a.order === Infinity || angleNear(angle, 0, TAU / a.order, tol))
  }
  if (a.shapes.length !== b.shapes.length) return false
  const aId = comparisonIds.get(a) ?? a, bId = comparisonIds.get(b) ?? b
  let targets = comparisons.get(aId)
  if (!targets) { targets = new WeakMap(); comparisons.set(aId, targets) }
  let tolerances = targets.get(bId)
  if (!tolerances) { tolerances = new Map(); targets.set(bId, tolerances) }
  let pair = tolerances.get(tol)
  if (!pair) { pair = [new Map(), new Map()]; tolerances.set(tol, pair) }
  const memo = pair[Number(mirror)], key = modAngle(angle)
  touchComparison(memo)
  const cached = memo.get(key)
  if (cached !== undefined) return cached
  const { groups } = matchIndex(b.shapes)
  const owners = new Map<number, number>()
  const xf = mirror ? xfReflect(angle / 2) : xfRotate(angle)
  const transformed = new Map<number, Params>()
  const transformedInk = new Map<number, Contour>()
  const inkFor = (i: number, p: Params): Contour => {
    let value = transformedInk.get(i)
    if (!value) { value = contour(a.shapes[i].outline ? transformOutline(a.shapes[i].outline!, xf).curves : R.primitives.must(a.shapes[i].prim).geom(p).curves); transformedInk.set(i, value) }
    return value
  }
  const hints = new Map<number, number[]>()
  const candidatesFor = (i: number, group: number[]): number[] => {
    const old = hints.get(i)
    if (old) return old
    const source = a.shapes[i], child = source.prim === 'sub' ? source.child : undefined
    if (!child && group.length < 48) return group
    let p = transformed.get(i)
    if (!p) { p = R.primitives.must(source.prim).transform(source.p, xf); transformed.set(i, p) }
    const likely = child ? preferredReferences(b, child, p, tol)
      : source.prim === 'ray' ? preferredRays(b, group, p.a) : preferredInk(b, group, inkFor(i, p), tol)
    const candidates = likely.length ? likely : group
    hints.set(i, candidates)
    return candidates
  }
  // An augmenting path can revisit the same source/target pair many times.
  // Cache the exact predicate, including negative recursive child comparisons.
  const edges = new Map<number, Map<number, boolean>>()
  const matches = (i: number, j: number): boolean => {
    let row = edges.get(i)
    if (!row) { row = new Map(); edges.set(i, row) }
    const old = row.get(j)
    if (old !== undefined) return old
    const sourceExtent = radialExtent(a.shapes[i]), targetExtent = radialExtent(b.shapes[j])
    if (sourceExtent !== targetExtent && Math.abs(sourceExtent - targetExtent) > tol * 4) { row.set(j, false); return false }
    let p = transformed.get(i)
    if (!p) { p = R.primitives.must(a.shapes[i].prim).transform(a.shapes[i].p, xf); transformed.set(i, p) }
    const result = itemMatches(a.shapes[i], b.shapes[j], p, mirror, tol, () => inkFor(i, p!))
    row.set(j, result); return result
  }
  const assign = (i: number, visited: Set<number>): boolean => {
    const group = groups.get(matchClass(a.shapes[i]))
    if (!group) return false
    const preferred = candidatesFor(i, group)
    const free = (j: number) => !owners.has(j) && !visited.has(j) && matches(i, j)
    // Most hints yield a free match. Only scan the rest of the group on a miss.
    const target = preferred.find(free) ?? (preferred === group ? undefined : group.find(free))
    if (target !== undefined) {
      visited.add(target); owners.set(target, i); return true
    }
    for (const j of group) {
      if (visited.has(j) || !matches(i, j)) continue
      visited.add(j)
      const owner = owners.get(j)
      if (owner === undefined || assign(owner, visited)) { owners.set(j, i); return true }
    }
    return false
  }
  const result = matchIndex(a.shapes).order.every(i => assign(i, new Set()))
  // A recursive call may have retired this bucket while computing the result.
  touchComparison(memo)
  if (!memo.has(key)) comparisonSize++
  memo.set(key, result)
  while (comparisonSize > COMPARISON_LIMIT) {
    const oldest = comparisonWindows.keys().next().value!
    comparisonSize -= oldest.size; oldest.clear(); comparisonWindows.delete(oldest)
    if (lastComparison === oldest) lastComparison = undefined
  }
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
  // Every rotation must fit the ordinary matching tolerance. The largest
  // displacement of a centre is its full diameter, reached at a half-turn.
  if (s.prim === 'sub') return !!geom(s).center && 2 * len(geom(s).center!) <= TOL && s.child?.order === Infinity
  const curves = geom(s).curves
  return curves.length > 0 && curves.every(c => c.t === 'circle' && 2 * len(c.c) <= TOL)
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
    // A continuous child not accepted above is displaced from the ward centre;
    // its placement has no infinite stabilizer and must not enter divisors(Infinity).
    const own = off ? 1 : s.prim === 'sub' ? (s.child?.order === Infinity ? 1 : s.child?.order ?? 1)
      : s.outline ? polygonFacts(g)?.regular?.n ?? g.star?.n ?? (g.family === 'segment' ? 2 : 1)
        : rotationalOrder([{ id: '', seq: 0, prim: s.prim, p: s.p }], Math.max(2, polygonFacts(g)?.vertices.length ?? g.sides ?? g.curve?.n ?? 1))
    const candidates = new Set<number>()
    // An off-centre component cannot stabilize under a nontrivial turn. Its
    // invariant group consists of full n-member orbits, so n divides count.
    // Centred components can have shorter orbits through their own symmetry.
    if (off) {
      for (const n of divisors(count)) if (n >= 2) candidates.add(n)
    } else {
      for (let l = 1; l <= count; l++) for (const n of divisors(l * own)) if (n >= 2) candidates.add(n)
    }
    best = best ? new Set([...best].filter(n => candidates.has(n))) : candidates
    if (best.size === 0) break
  }
  return best ? [...best].sort((a, b) => b - a) : undefined
}

/** Candidate reflection transforms that map source components to target components. */
/** All proved axes, shared by local correspondence rules as well as the HUD. */
export function geometryReflectionAxes(g: SymmetryGeometry): number[] { return reflectionAngles(g, g).map(angle => angle / 2) }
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
      if (g.center && len(g.center) > INK_EPS && h.center && len(h.center) > INK_EPS) {
        candidates.add(modAngle(angleOf(g.center) + angleOf(h.center)))
        // Near-centred components can also match through their local axes.
        if (len(g.center) > TOL && len(h.center) > TOL) continue
      }
      if (s.prim === 'sub' && s.child && t.child) {
        const sameW = (s.p.w ?? 1) === (t.p.w ?? 1)
        const target = sameW ? t.child : { ...t.child, shapes: t.child.shapes.map(child => ({ ...child,
          p: R.primitives.must(child.prim).transform(child.p, xfReflect(0)),
          outline: child.outline ? transformOutline(child.outline, xfReflect(0)) : undefined })) }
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
  return candidates === undefined ? Infinity : candidates.find(n => {
    // A near single-step match need not close into an n-fold rotation group.
    // Check every power against the original ink, without accumulating error.
    for (let k = 1; k < n; k++) if (!geometryMatches(body, body, k * TAU / n)) return false
    return true
  }) ?? 1
}

/** Plain recursive geometry is shared by references; it contains no economic rewards. */
export function symmetryGeometry(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'> = {}, built?: ReadonlyMap<string, ShapeGeom>, boundaries?: BoundaryIndex): SymmetryGeometry {
  return buildSymmetryGeometry(shapes, ctx, built, true, boundaries)
}

export function symmetryGeometryUncached(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'> = {}, built?: ReadonlyMap<string, ShapeGeom>): SymmetryGeometry {
  return buildSymmetryGeometry(shapes, ctx, built, false)
}

function transformOutline(g: ShapeGeom, xf: Xf): ShapeGeom {
  return { ...g, center: g.center ? xf.point(g.center) : undefined, vertices: g.vertices.map(xf.point),
    anchorPoints: g.anchorPoints.map(xf.point), star: g.star ? { ...g.star, inner: g.star.inner.map(xf.point) } : undefined,
    curves: g.curves.map(c => c.t === 'seg' ? { ...c, a: xf.point(c.a), b: xf.point(c.b) }
      : c.t === 'circle' ? { ...c, c: xf.point(c.c) } : { ...c, o: xf.point(c.o), d: { x: xf.point(c.d).x - xf.point({ x: 0, y: 0 }).x, y: xf.point(c.d).y - xf.point({ x: 0, y: 0 }).y } }) }
}

/** Canonical maximal straight ink is invariant under editing factorization.
 * Greedy polygon grouping is ambiguous when outlines share sides; compare the
 * union of ordinary strokes while keeping analytic curves and child DAGs intact. */
function assembledComponents(shapes: ShapeDef[], items: SymmetryShape[], boundaries?: BoundaryIndex): SymmetryShape[] {
  const ordinary = items.filter(s => !s.child && !R.primitives.must(s.prim).nested && !geom(s).arc && !geom(s).curve &&
    geom(s).curves.length > 0 && geom(s).curves.every(c => c.t === 'seg'))
  if (!ordinary.length) return items
  const spans = boundaries?.strokes ?? straightSpans(shapes.flatMap((s, i) => ordinary.includes(items[i])
    ? [{ id: s.id, prim: s.prim, geom: geom(items[i]) }] : []))
  const strokes: SymmetryShape[] = spans.map(s => ({ prim: 'segment', p: { x1: s.a.x, y1: s.a.y, x2: s.b.x, y2: s.b.y } }))
  return strokes.concat(items.filter(s => !ordinary.includes(s)))
}

/** Circular ink has the same union semantics as maximal straight strokes.
 * This view affects symmetry only; source tools, costs and cores stay intact. */
function assembledCircularComponents(items: SymmetryShape[]): SymmetryShape[] {
  if (!items.some(s => geom(s).arc && !R.primitives.must(s.prim).nested)) return items
  const circular = new Set(items.filter(s => !s.child && !R.primitives.must(s.prim).nested &&
    (geom(s).arc || geom(s).curves.length > 0 && geom(s).curves.every(c => c.t === 'circle'))))
  const paths = circularPaths({ active: [...circular].map((s, i) => ({ id: `symmetry:${i}`, prim: s.prim, geom: geom(s) })) })
  const proved = paths.flatMap(p => p.curves)
  const consumed = new Set([...circular].filter(s => geom(s).curves.every(c => covered(c, proved, INK_EPS))))
  const normalized = paths.map(({ c, r, start, sweep, closed }): SymmetryShape => {
    if (closed) return { prim: 'circle', p: { cx: c.x, cy: c.y, r } }
    return { prim: 'arc', p: { x1: c.x + r * Math.cos(start), y1: c.y + r * Math.sin(start),
      x2: c.x + r * Math.cos(start + sweep), y2: c.y + r * Math.sin(start + sweep), h: -2 * r * Math.sin(sweep / 4) ** 2 } }
  })
  // A nearly flat or otherwise unproved arc must retain all of its original ink.
  return normalized.concat(items.filter(s => !consumed.has(s)))
}

function buildSymmetryGeometry(shapes: ShapeDef[], ctx: Pick<AnalyzeContext, 'sub'>, built: ReadonlyMap<string, ShapeGeom> | undefined, cached: boolean, boundaries?: BoundaryIndex): SymmetryGeometry {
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
  body.shapes = assembledCircularComponents(assembledComponents(shapes, body.shapes, boundaries))
  if (body.shapes.length === 0) return body
  const key = cached ? bodyKey(body) : ''
  const facts = cached ? symmetryFacts.get(key) : undefined
  if (facts) {
    symmetryFacts.delete(key); symmetryFacts.set(key, facts)
    body.shapes = facts.retained.map(i => body.shapes[i])
    body.order = facts.order; body.axis = facts.axis
    comparisonIds.set(body, facts.comparisonId)
    return body
  }
  const comparisonId = {}; comparisonIds.set(body, comparisonId)
  const original = body.shapes
  body.shapes = distinctInk(original, s => R.primitives.must(s.prim).nested ? undefined : physical(s))
  body.order = geometryRotationOrder(body)
  body.axis = reflectionAngles(body, body)[0]
  if (body.axis !== undefined) body.axis /= 2
  if (cached) {
    symmetryFacts.set(key, { order: body.order, axis: body.axis, retained: body.shapes.map(s => original.indexOf(s)), comparisonId }); symmetryWeight += key.length * 2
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
