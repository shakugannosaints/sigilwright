import { R } from '../registry'
import { hasInternalGeometry } from './defs'
import { contour, distinctInk, sameContour } from '../geometry/contour'
import { EPS, TAU, angleOf, len, modAngle, sub } from '../math/vec'
import { xfReflect, xfRotate } from './xf'
import type { Params, ShapeDef, Xf } from './types'

interface Item {
  prim: string
  p: Params
}

type ShapeEquality = (prim: string, a: Params, b: Params, tol: number) => boolean
function mapsOntoItself(items: Item[], xf: Xf, same?: ShapeEquality): boolean {
  const ink = items.map(it => contour(R.primitives.must(it.prim).geom(it.p).curves))
  const owners = new Map<number, number>()
  const moved = new Map<number, ReturnType<typeof contour>>()
  const params = items.map(it => R.primitives.must(it.prim).transform(it.p, xf))
  const assign = (index: number, visited: Set<number>): boolean => {
    const it = items[index]
    const def = R.primitives.must(it.prim)
    const t = params[index]
    for (let i = 0; i < items.length; i++) {
      if (visited.has(i)) continue
      const o = items[i], target = R.primitives.must(o.prim)
      const parameterMatch = o.prim === it.prim && (same ? same(it.prim, o.p, t, EPS * 2) : def.same(o.p, t, EPS * 2))
      if (!parameterMatch) {
        if (hasInternalGeometry(def) || hasInternalGeometry(target)) continue
        let transformed = moved.get(index)
        if (!transformed) { transformed = contour(def.geom(t).curves); moved.set(index, transformed) }
        if (!sameContour(transformed, ink[i], EPS * 2)) continue
      }
      visited.add(i)
      const owner = owners.get(i)
      if (owner === undefined || assign(owner, visited)) { owners.set(i, index); return true }
    }
    return false
  }
  return items.every((_it, i) => assign(i, new Set()))
}

/** Largest n in [2, cap] such that rotating by 2π/n about the ward center maps the design onto itself; 1 if none. */
export function rotationalOrder(shapes: ShapeDef[], cap: number, same?: ShapeEquality): number {
  if (shapes.some(s => R.primitives.get(s.prim)?.symbolicGeometry)) return 1
  const items = distinctInk(shapes, s => hasInternalGeometry(R.primitives.must(s.prim)) ? undefined : contour(R.primitives.must(s.prim).geom(s.p).curves))
    .map(s => ({ prim: s.prim, p: s.p }))
  if (items.length === 0) return 1
  for (let n = Math.floor(cap); n >= 2; n--) if (mapsOntoItself(items, xfRotate(TAU / n), same)) return n
  return 1
}

/** Finds a mirror axis through the ward center; returns the axis angle or undefined. */
export function mirrorAxis(shapes: ShapeDef[]): number | undefined {
  if (shapes.some(s => R.primitives.get(s.prim)?.symbolicGeometry)) return undefined
  const items = distinctInk(shapes, s => hasInternalGeometry(R.primitives.must(s.prim)) ? undefined : contour(R.primitives.must(s.prim).geom(s.p).curves))
    .map(s => ({ prim: s.prim, p: s.p }))
  if (items.length === 0) return undefined
  const cands: number[] = []
  const push = (a: number) => {
    const m = modAngle(a, Math.PI)
    if (!cands.some(c => Math.abs(c - m) < 1e-4 || Math.abs(c - m) > Math.PI - 1e-4)) cands.push(m)
  }
  for (const s of shapes) {
    const g = R.primitives.must(s.prim).geom(s.p)
    if (g.center && len(g.center) > EPS) push(angleOf(g.center))
    if ((g.family === 'polygon' || g.family === 'star') && g.sides) {
      const p = g.vertices.find(p => len(p) > EPS)
      if (p) for (const q of g.vertices) if (len(q) > EPS) push((angleOf(p) + angleOf(q)) / 2)
    }
    if (g.family === 'segment' && g.vertices.length === 2) {
      push(angleOf(sub(g.vertices[1], g.vertices[0])))
      push(angleOf(sub(g.vertices[1], g.vertices[0])) + Math.PI / 2)
    }
    if (g.family === 'ray') push(s.p.a)
    if (g.family === 'curve' && g.curve && g.curve.kind !== 'spiral') for (let j = 0; j < g.curve.n; j++) push(g.curve.rot + (j * Math.PI) / g.curve.n)
    if (g.family === 'arc' && g.arc) {
      push(angleOf(sub(g.arc.p1, g.arc.p0)) + Math.PI / 2)
      push(angleOf(sub(g.arc.p1, g.arc.p0)))
    }
    if (cands.length > 96) break
  }
  if (cands.length === 0) cands.push(Math.PI / 2)
  for (const a of cands) if (mapsOntoItself(items, xfReflect(a))) return a
  return undefined
}
