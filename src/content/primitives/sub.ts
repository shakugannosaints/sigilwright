import { definePrimitive } from '../../core/registry'
import { angleNear, TAU, dist, len, near, nearV } from '../../core/math/vec'
import type { ShapeGeom } from '../../core/sigil/types'
import { BAL } from '../economy/balance'
import { center, centeredDrag, centeredHandles, transformCentered } from './shapes'

/**
 * Sub-sigil: a saved generator design embedded as a scaled copy. Its ring is a real circle
 * (it takes part in every circle relation); its cores join the parent as sub cores.
 * Params: centre, ring radius r, rotation, and the design number `did` (design id `d<did>`).
 */
export const subSigil = definePrimitive({
  id: 'sub',
  family: 'circle',
  nameKey: 'prim.sub',
  icon: 'sub',
  hotkey: 'N',
  gesture: 'center',
  unlock: 'r.sub',
  verb: 'sub',
  params: [
    { key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'r', kind: 'len', min: 0.01, max: 0.95 }, { key: 'rot', kind: 'angle' },
    { key: 'did', kind: 'int' },
  ],
  create: (a, b, o) => ({
    cx: a.x, cy: a.y, r: b ? Math.max(0.01, dist(a, b)) : o.defaultSize, rot: o.rot ?? 0, did: o.variant?.did ?? 0,
  }),
  geom(p): ShapeGeom {
    const c = center(p)
    return {
      family: 'circle', curves: [{ t: 'circle', c, r: p.r }], vertices: [], anchorPoints: [c], center: c, radius: p.r,
      size: p.r, extent: len(c) + p.r, snaps: [{ p: c, kind: 'center' }],
    }
  },
  load: () => 1.0,
  loadIn(p, ctx) {
    const info = ctx.sub?.(p.did)
    return 1.0 + (info ? (info.expandedLoad ?? info.load) * BAL.ch3.subLoad : 0)
  },
  nested: p => ({ did: p.did, c: center(p), r: p.r, rot: p.rot }),
  weight: () => 1.0,
  transform: (p, xf) => transformCentered(p, xf, 'r', true),
  // Raw reference equality retains content and full-turn orientation. Identity periods
  // are normalised by canonicalSubDoc before feature extraction, not by this comparator.
  same: (a, b, tol) => a.did === b.did && nearV(center(a), center(b), tol) && near(a.r, b.r, tol) && angleNear(a.rot ?? 0, b.rot ?? 0, TAU, tol),
  handles: p => centeredHandles(p, 'r', true),
  drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'r', true),
  tone: 2,
})
