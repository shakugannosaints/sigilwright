import { R } from '../registry'
import { EPS, dist, len, type V2 } from '../math/vec'
import { clusterPoints, distToCurve, intersect } from '../geometry/intersect'
import type { AnalyzeContext, CircleF, Curve, FeatureShape, Features, ShapeDef, SigilDoc } from './types'

export const WARD: CircleF = { id: 'ward', c: { x: 0, y: 0 }, r: 1 }
export const WARD_CURVE: Curve = { t: 'circle', c: WARD.c, r: 1 }

/**
 * `tol` is the relation tolerance in ward units. The strict pass uses EPS; the resonance
 * pass rebuilds the same features with a wider tolerance to find near-misses.
 */
export function buildFeatures(doc: SigilDoc, ctx: Pick<AnalyzeContext, 'precision'> & Partial<AnalyzeContext>, tol = EPS): Features {
  const shapes: FeatureShape[] = []
  const active: FeatureShape[] = []
  for (const s of doc.shapes) {
    const def = R.primitives.get(s.prim)
    if (!def) continue
    const geom = def.geom(s.p)
    const fs: FeatureShape = { id: s.id, seq: s.seq, prim: s.prim, family: geom.family, geom, load: def.loadIn && ctx.ruleState ? def.loadIn(s.p, ctx as AnalyzeContext) : def.load(s.p), weight: def.weight(s.p), active: true }
    if (s.guide) { fs.active = false; fs.reason = 'guide' }
    else if (geom.extent > 1 + EPS * 2) { fs.active = false; fs.reason = 'outside' }
    else if (geom.size < ctx.precision - 1e-9) { fs.active = false; fs.reason = 'precision' }
    else {
      const dup = active.find(a => a.prim === s.prim && def.same(doc.shapes.find(x => x.id === a.id)!.p, s.p, Math.max(EPS, tol)))
      if (dup || (geom.family === 'circle' && geom.center && len(geom.center) <= EPS && Math.abs((geom.radius ?? 0) - 1) <= EPS)) {
        fs.active = false
        fs.reason = 'merged'
      }
    }
    shapes.push(fs)
    if (fs.active) active.push(fs)
  }
  const circles: CircleF[] = [WARD]
  for (const a of active) if (a.family === 'circle' && a.geom.center && a.geom.radius) circles.push({ id: a.id, c: a.geom.center, r: a.geom.radius })

  // Junction points: intersections between curves of different shapes (the ward included).
  const bodies: { id: string; curves: Curve[] }[] = [{ id: WARD.id, curves: [WARD_CURVE] }, ...active.map(a => ({ id: a.id, curves: a.geom.curves }))]
  const raw: { p: V2; tag: string }[] = []
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      for (const ca of bodies[i].curves) {
        for (const cb of bodies[j].curves) {
          for (const p of intersect(ca, cb, tol)) {
            // Rays extend beyond the ward; junctions count inside the ward only.
            if (len(p) > 1 + EPS * 2) continue
            raw.push({ p, tag: bodies[i].id }, { p, tag: bodies[j].id })
          }
        }
      }
    }
  }
  const points = clusterPoints(raw, tol === EPS ? EPS * 2 : tol)
    .map(c => ({ p: c.p, ids: [...new Set(c.tags)] }))
    .filter(c => c.ids.length >= 2)

  const byId = new Map<string, FeatureShape>()
  for (const s of shapes) byId.set(s.id, s)
  const src = new Map<string, ShapeDef>()
  for (const s of doc.shapes) if (byId.get(s.id)?.active) src.set(s.id, s)
  return { ward: WARD, shapes, active, circles, points, cores: [], subCores: [], byId, src, tol, applied: new Set() }
}

/** Whether a point lies on any curve of the given shapes (the ward included). */
export function onAnyCurve(p: V2, f: Features, exceptId: string): boolean {
  if (Math.abs(dist(p, WARD.c) - 1) <= f.tol) return true
  for (const a of f.active) {
    if (a.id === exceptId) continue
    for (const c of a.geom.curves) if (distToCurve(p, c) <= f.tol) return true
  }
  return false
}
