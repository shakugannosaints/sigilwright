import { defineNamedSigil } from '../../core/registry'
import { TAU, angleNear, angleOf, dist, nearV, sub } from '../../core/math/vec'
import type { Features } from '../../core/sigil/types'

defineNamedSigil({
  id: 'named.seed',
  nameKey: 'named.seed',
  descKey: 'named.seed.desc',
  flavorKey: 'flavor.named.seed',
  difficulty: 1,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.25, source: 'named.seed' }],
  detect(f: Features) {
    const cs = f.circles
    for (const c0 of cs) {
      const ring = cs.filter(c => c.id !== c0.id && Math.abs(c.r - c0.r) <= f.tol && Math.abs(dist(c.c, c0.c) - c0.r) <= f.tol)
      if (ring.length < 6) continue
      const angs = ring.map(c => angleOf(sub(c.c, c0.c)))
      // Look for six petals spaced by 60°.
      for (const a0 of angs) {
        const pick = Array.from({ length: 6 }, (_, i) => ring.find((_c, j) => angleNear(angs[j], a0 + (TAU * i) / 6, TAU, Math.max(0.01, f.tol * 1.5))))
        if (pick.every(Boolean)) return [c0.id, ...pick.map(c => c!.id)].filter(id => id !== 'ward')
      }
    }
    return null
  },
})

defineNamedSigil({
  id: 'named.hexagram',
  nameKey: 'named.hexagram',
  descKey: 'named.hexagram.desc',
  flavorKey: 'flavor.named.hexagram',
  difficulty: 1,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.25, source: 'named.hexagram' }],
  detect(f: Features) {
    const tris = f.active.filter(s => s.prim === 'tri')
    for (let i = 0; i < tris.length; i++)
      for (let j = i + 1; j < tris.length; j++) {
        const a = tris[i].geom, b = tris[j].geom
        if (!nearV(a.center!, b.center!, f.tol) || Math.abs(a.radius! - b.radius!) > f.tol) continue
        const ra = f.src.get(tris[i].id)!.p.rot
        const rb = f.src.get(tris[j].id)!.p.rot
        if (!angleNear(ra + Math.PI / 3, rb, TAU / 3, Math.max(0.01, f.tol * 1.5))) continue
        const outer = f.circles.find(c => nearV(c.c, a.center!, f.tol) && Math.abs(c.r - a.radius!) <= f.tol)
        const inner = f.circles.find(c => nearV(c.c, a.center!, f.tol) && Math.abs(c.r - a.radius! / 2) <= f.tol)
        if (outer && inner) return [tris[i].id, tris[j].id, outer.id, inner.id].filter(id => id !== 'ward')
      }
    return null
  },
})
