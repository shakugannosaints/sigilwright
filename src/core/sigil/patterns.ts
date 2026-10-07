/**
 * Generic construction patterns found in a design's features. Techniques (content) combine
 * these to recognise hand-made constructions; nothing here knows about specific tools.
 */
import { R } from '../registry'
import { contour, sameContour } from '../geometry/contour'
import { sameSubGeometry } from './symmetry-geometry'
import { TAU, angleNear, angleOf, dist, len, sub, type V2 } from '../math/vec'
import { xfReflect, xfRotate } from './xf'
import type { Features, FeatureShape, ShapeDef } from './types'

const O: V2 = { x: 0, y: 0 }
/** Reference points closer than this to the ward center count as centered. */
const CENTERED = 0.05

const defsOf = (f: Features): ShapeDef[] => f.active.map(s => f.src.get(s.id)).filter((d): d is ShapeDef => !!d)

function equivalent(f: Features, src: ShapeDef, p: ShapeDef['p'], target: ShapeDef): boolean {
  if (src.prim === 'sub' || target.prim === 'sub') return src.prim === target.prim && sameSubGeometry(p, target.p, f.ctx ?? {}, f.tol)
  const prim = R.primitives.must(src.prim)
  return src.prim === target.prim && prim.same(p, target.p, f.tol)
    || sameContour(contour(prim.geom(p).curves), contour(f.byId.get(target.id)!.geom.curves), f.tol)
}

/** Center of a shape, or the mean of its vertices for open shapes. */
export function refPoint(s: FeatureShape): V2 {
  if (s.geom.center) return s.geom.center
  const vs = s.geom.vertices
  if (!vs.length) return O
  return { x: vs.reduce((a, v) => a + v.x, 0) / vs.length, y: vs.reduce((a, v) => a + v.y, 0) / vs.length }
}

/**
 * A shape together with m ≥ `minM` distinct copies of itself rotated by 2π/m about `about`.
 * Returns the ids of the whole orbit.
 */
export function rotationCopies(f: Features, minM = 3, about: V2 = O): string[] | null {
  const defs = defsOf(f)
  for (const a of defs) {
    const prim = R.primitives.must(a.prim)
    for (let m = minM; m <= 12; m++) {
      const ids = [a.id]
      let ok = true
      for (let j = 1; j < m && ok; j++) {
        const q = prim.transform(a.p, xfRotate((TAU * j) / m, about))
        if (equivalent(f, a, q, a)) { ok = false; break }
        const hit = defs.find(d => !ids.includes(d.id) && equivalent(f, a, q, d))
        if (!hit) ok = false
        else ids.push(hit.id)
      }
      if (ok) return [...new Set(ids)]
    }
  }
  return null
}

/** Two distinct off-center shapes that are mirror images across a line through the ward center. */
export function mirrorPair(f: Features): string[] | null {
  const defs = defsOf(f)
  for (let i = 0; i < defs.length; i++) {
    const a = defs[i]
    const fa = f.byId.get(a.id)!
    const ra = refPoint(fa)
    if (len(ra) < CENTERED) continue
    const prim = R.primitives.must(a.prim)
    for (let j = i + 1; j < defs.length; j++) {
      const b = defs[j]
      const rb = refPoint(f.byId.get(b.id)!)
      if (len(rb) < CENTERED || Math.abs(len(ra) - len(rb)) > f.tol * 2) continue
      const axis = (angleOf(ra) + angleOf(rb)) / 2
      const q = prim.transform(a.p, xfReflect(axis))
      if (equivalent(f, a, q, b) && !equivalent(f, a, q, a)) return [a.id, b.id]
    }
  }
  return null
}

/** A centered figure with at least `minRings` further circles sharing its center (the ward excluded). */
export function concentricSet(f: Features, minRings = 2): string[] | null {
  const bases = [...f.active.flatMap(s => s.geom.center ? [{ id: s.id, c: s.geom.center }] : []),
    ...f.circles.filter(c => c.id !== 'ward')]
  for (const s of bases) {
    const c = s.c
    const rings = f.circles.filter(k => k.id !== 'ward' && k.id !== s.id && dist(k.c, c) <= f.tol)
    const radii: number[] = []
    for (const k of rings) if (!radii.some(r => Math.abs(r - k.r) <= f.tol)) radii.push(k.r)
    if (radii.length >= minRings) return [s.id, ...rings.map(k => k.id)]
  }
  return null
}

/**
 * Circles of equal radius r centered on a circle S of the same radius, evenly spaced in
 * m ≥ `minM` positions (the compass figure behind the Seed of Life).
 */
export function circleOrbit(f: Features, minM = 4): string[] | null {
  const circles = f.circles.filter(c => c.id !== 'ward')
  for (const s of circles) {
    const ring = circles.filter(c => c.id !== s.id && Math.abs(c.r - s.r) <= f.tol && Math.abs(dist(c.c, s.c) - s.r) <= f.tol)
    if (ring.length < minM) continue
    const angs = ring.map(c => angleOf(sub(c.c, s.c)))
    const aTol = Math.max(0.004, f.tol / s.r)
    for (let m = Math.min(12, ring.length); m >= minM; m--) {
      for (let i = 0; i < ring.length; i++) {
        const pick: string[] = []
        for (let k = 0; k < m; k++) {
          const j = angs.findIndex((a, j) => !pick.includes(ring[j].id) && angleNear(a, angs[i] + (TAU * k) / m, TAU, aTol))
          if (j < 0) break
          pick.push(ring[j].id)
        }
        if (pick.length === m) return [s.id, ...pick]
      }
    }
  }
  return null
}

/** Active shapes whose reference point sits away from the ward center. */
export function offCenter(f: Features): FeatureShape[] {
  return f.active.filter(s => len(refPoint(s)) >= CENTERED)
}
