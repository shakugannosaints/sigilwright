import { compoundStarPairs, polygonFacts } from '../../core/geometry/facts'
import { boundaryIndex } from '../../core/geometry/entities'
import { defineNamedSigil } from '../../core/registry'
import { TAU, angleNear, angleOf, dist, nearV, sub } from '../../core/math/vec'
import type { Features } from '../../core/sigil/types'
import { growthChains, petalHits, reuleauxOf } from '../rules/chapter4'

defineNamedSigil({
  id: 'named.seed',
  progress: { primitives: ['circle'] },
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
  progress: { primitives: ['tri', 'circle'] },
  nameKey: 'named.hexagram',
  descKey: 'named.hexagram.desc',
  flavorKey: 'flavor.named.hexagram',
  difficulty: 1,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.25, source: 'named.hexagram' }],
  detect(f: Features) {
    for (const pair of compoundStarPairs(boundaryIndex(f).polygons, 3, f.tol)) {
      const outer = f.circles.find(c => nearV(c.c, pair.center, f.tol) && Math.abs(c.r - pair.radius) <= f.tol)
      const inner = f.circles.find(c => nearV(c.c, pair.center, f.tol) && Math.abs(c.r - pair.radius / 2) <= f.tol)
      if (outer && inner) return [...pair.ids, outer.id, inner.id].filter(id => id !== 'ward')
    }
    return null
  },
})

// Nineteen-circle lattice (available with the initial circle tool).
const lattice = (c0: { x: number; y: number }, r: number, a0: number) => {
  const pts: { x: number; y: number }[] = []
  for (let i = 0; i < 6; i++) {
    const a = a0 + (TAU * i) / 6
    pts.push({ x: c0.x + r * Math.cos(a), y: c0.y + r * Math.sin(a) })
    pts.push({ x: c0.x + 2 * r * Math.cos(a), y: c0.y + 2 * r * Math.sin(a) })
    const b = a + TAU / 12
    pts.push({ x: c0.x + Math.sqrt(3) * r * Math.cos(b), y: c0.y + Math.sqrt(3) * r * Math.sin(b) })
  }
  return pts
}
defineNamedSigil({
  id: 'named.flower',
  // Circles are available from the start; the nineteen-circle construction
  // needs no later drawing tool or research.
  progress: { primitives: ['circle'] },
  nameKey: 'named.flower',
  descKey: 'named.flower.desc',
  flavorKey: 'flavor.named.flower',
  difficulty: 2,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.5, source: 'named.flower' }],
  detect(f: Features) {
    const cs = f.circles.filter(c => c.id !== 'ward')
    if (cs.length < 19) return null
    for (const c0 of cs) {
      const same = cs.filter(c => c.id !== c0.id && Math.abs(c.r - c0.r) <= f.tol)
      for (const first of same.filter(c => Math.abs(dist(c.c, c0.c) - c0.r) <= f.tol)) {
        const want = lattice(c0.c, c0.r, angleOf(sub(first.c, c0.c)))
        const used = new Set<string>([c0.id])
        for (const p of want) {
          const c = same.find(c => !used.has(c.id) && nearV(c.c, p, Math.max(f.tol, 1e-4) * 2))
          if (!c) break
          used.add(c.id)
        }
        if (used.size === 19) return [...used]
      }
    }
    return null
  },
})
// ── Chapter III ──
defineNamedSigil({
  id: 'named.golden',
  progress: { primitives: ['pent', 'star'] },
  nameKey: 'named.golden',
  descKey: 'named.golden.desc',
  flavorKey: 'flavor.named.golden',
  difficulty: 2,
  bonusKey: 'named.bonus.aether',
  bonus: [{ stat: 'aether.mul', op: 'mul', value: 2, source: 'named.golden' }],
  detect(f: Features) {
    const index = boundaryIndex(f)
    const pents = index.polygons.filter(s => s.polygon?.regular?.n === 5)
    const stars = index.stars.filter(s => s.geom.star?.n === 5 && s.geom.star.k === 2)
    const tol = Math.max(0.01, f.tol * 1.5)
    const inner = Math.cos(TAU / 5) / Math.cos(Math.PI / 5)
    for (const o of pents) {
      const po = polygonFacts(o.geom, f.tol)!
      const R = po.circum!.r, rot = po.regular!.rot
      const st = stars.find(s => nearV(s.geom.center!, po.circum!.c, f.tol) && Math.abs(s.geom.radius! - R) <= f.tol && angleNear(angleOf(sub(s.geom.vertices[0], s.geom.center!)), rot, TAU / 5, tol))
      if (!st) continue
      const inn = pents.find(s => { const p = polygonFacts(s.geom, f.tol)!; return s !== o && nearV(p.circum!.c, po.circum!.c, f.tol) && Math.abs(p.circum!.r - R * inner) <= f.tol && angleNear(p.regular!.rot, rot + Math.PI / 5, TAU / 5, tol) })
      if (inn) return [...o.sourceIds, ...st.sourceIds, ...inn.sourceIds]
    }
    return null
  },
})

// ── Chapter IV ──────────────────────────────────────────────────
defineNamedSigil({
  id: 'named.reuleaux',
  progress: { primitives: ['tri', 'arc'] },
  nameKey: 'named.reuleaux',
  descKey: 'named.reuleaux.desc',
  flavorKey: 'flavor.named.reuleaux',
  difficulty: 2,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.5, source: 'named.reuleaux' }],
  detect(f: Features) {
    const r = reuleauxOf(f).find(x => x.core.vertices.length === 3)
    return r ? [...r.core.shapeIds, ...r.arcs] : null
  },
})
defineNamedSigil({
  id: 'named.trefoil',
  progress: { primitives: ['rose', 'tri'] },
  nameKey: 'named.trefoil',
  descKey: 'named.trefoil.desc',
  flavorKey: 'flavor.named.trefoil',
  difficulty: 2,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 1.5, source: 'named.trefoil' }],
  detect(f: Features) {
    for (const rose of f.active.filter(s => s.geom.curve?.kind === 'rose' && s.geom.curve.n === 3)) {
      // Scope the proof to one rose; the economic best-per-core assignment may
      // belong to another rose or include a second complete flower elsewhere.
      const hits = petalHits({ ...f, active: [rose] }).filter(h => h.full && h.core.vertices.length === 3)
      if (hits.length === 3) return [rose.id, ...hits.flatMap(h => h.core.shapeIds)]
    }
    return null
  },
})
defineNamedSigil({
  id: 'named.sequence',
  progress: { primitives: ['spiral', 'tri'] },
  nameKey: 'named.sequence',
  descKey: 'named.sequence.desc',
  flavorKey: 'flavor.named.sequence',
  difficulty: 3,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 2, source: 'named.sequence' }],
  detect(f: Features) {
    const ch = growthChains(f).find(c => c.cores.length >= 5)
    return ch ? [ch.spiral.id, ...ch.cores.flatMap(k => k.shapeIds)] : null
  },
})
