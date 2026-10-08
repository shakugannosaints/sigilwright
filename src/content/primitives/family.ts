import { defineConstruct, definePrimitive, defineRule } from '../../core/registry'
import { ELEMENTS, type Core, type RuleHit } from '../../core/sigil/types'
import { isFamilyShape } from '../../core/sigil/family'
import { center, centeredDrag, centeredHandles, transformCentered } from './shapes'
import { dist, len, near, nearV } from '../../core/math/vec'

for (const [id, unlock] of [['sequence', 'r.infinity.input'], ['limit', 'r.infinity.limit']] as const) definePrimitive({
  id, family: 'circle', symbolicGeometry: true, nameKey: `prim.${id}`, icon: 'sub', gesture: 'center', unlock, verb: id,
  params: [{ key: 'cx', kind: 'x' }, { key: 'cy', kind: 'y' }, { key: 'r', kind: 'len', min: .01, max: .95 },
    { key: 'rot', kind: 'angle' }, { key: 'did', kind: 'int', min: 0 }, { key: 'seed', kind: 'int', min: 0 },
    { key: 'anchor', kind: 'int', min: 0 }, { key: 'all', kind: 'int', options: [0, 1] }],
  create: (a, b, o) => ({ cx: a.x, cy: a.y, r: b ? Math.max(.01, dist(a, b)) : o.defaultSize, rot: o.rot ?? 0,
    did: o.variant?.did ?? 0, seed: 0, anchor: 0, all: 0 }),
  geom(p) { const c = center(p); return { family: 'circle', curves: [{ t: 'circle', c, r: p.r }], vertices: [], anchorPoints: [c],
    center: c, radius: p.r, size: p.r, extent: len(c) + p.r, snaps: [{ p: c, kind: 'center' }] } },
  load: () => 1, loadIn: () => 1, weight: () => 1,
  transform: (p, xf) => transformCentered(p, xf, 'r', true),
  same: (a, b, tol) => a.did === b.did && a.seed === b.seed && a.anchor === b.anchor && a.all === b.all &&
    nearV(center(a), center(b), tol) && near(a.r, b.r, tol) && near(a.rot ?? 0, b.rot ?? 0, tol),
  handles: p => centeredHandles(p, 'r', true), drag: (p, h, to, from) => centeredDrag(p, h, to, from, 'r', true), tone: 2,
})

defineConstruct({
  id: 'advance', nameKey: 'construct.advance', icon: 'sub', unlock: 'r.infinity.transfer', group: false,
  accepts: src => src.prim === 'circle' && src.p.inputCenter === 1,
  spawn: (_src, opts) => opts.mapper > 0 ? [{ prim: 'circle', args: { mapper: opts.mapper } }] : [],
  derive(src, args, _prim, doc) {
    const map = doc?.shapes.find(s => s.seq === args.mapper && s.prim === 'circle')
    if (!map) return { prim: 'circle', p: { cx: src.p.cx, cy: src.p.cy, r: src.p.r } }
    return { prim: 'circle', p: { cx: map.p.cx + map.p.r * src.p.cx,
      cy: map.p.cy + map.p.r * src.p.cy, r: map.p.r * src.p.r } }
  },
})

defineRule({
  id: 'core.family', phase: 'core', order: 7, nameKey: 'rule.core.family', descKey: 'rule.core.family.desc',
  icon: 'sub', discovery: 'research', research: 'r.infinity.input',
  evaluate(f, ctx) {
    const hits: RuleHit[] = []
    for (const s of f.active) if (isFamilyShape(s)) {
      const result = ctx.family?.({ shapes: [...f.src.values()], nextSeq: 1 }, f.src.get(s.id)!)
      if (!result || result.problem || result.rank === 0) continue
      for (const element of ELEMENTS) {
        const base = result.output[element] * s.geom.radius! ** 2
        if (!(base > 0)) continue
        const core: Core = { id: `core:family:${s.id}:${element}`, kind: 'sub', rule: 'core.family', element, base,
          shapeIds: [s.id], center: s.geom.center!, vertices: [], edges: [], circumR: s.geom.radius!, sides: 0,
          sub: { did: f.src.get(s.id)!.p.did, sym: 1 }, family: result }
        hits.push({ newCore: core, value: base, highlight: [s.id] })
      }
    }
    return hits
  },
})

defineRule({
  id: 'st.response', phase: 'structure', order: 12, nameKey: 'rule.st.response', descKey: 'rule.st.response.desc',
  icon: 'nest', discovery: 'research', research: 'r.infinity.input',
  evaluate(f, ctx) {
    const inputs = ctx.inputs ?? [], hits: RuleHit[] = []
    for (const core of f.cores) {
      if (core.kind === 'derived' || core.kind === 'sub') continue
      let mul = 1
      for (const input of inputs) if (Math.hypot(core.center.x - input.x, core.center.y - input.y) <= f.tol) {
        mul = Math.max(mul, input.r > 1e-9 && Math.abs(core.circumR - input.r) <= f.tol ? 3 : 1.5)
      }
      if (mul > 1) hits.push({ core: core.id, mul, highlight: core.shapeIds })
    }
    return hits
  },
})

// Each new relation has a bounded, visible reward; cardinalities never multiply production.
for (const [id, research, mul] of [['continuation', 'transfer', 1.25], ['limit', 'limit', 1.5], ['choices', 'solutions', 2]] as const) defineRule({
  id: `st.family.${id}`, phase: 'structure', order: 13, nameKey: `rule.st.family.${id}`, descKey: `rule.st.family.${id}.desc`,
  icon: 'sub', discovery: 'research', research: `r.infinity.${research}`,
  evaluate(f) {
    return f.subCores.filter(c => c.family && (id === 'continuation' ? c.family.feedback : id === 'limit' ? c.family.mode !== 'sequence' : c.family.rank === 2))
      .map(c => ({ core: c.id, mul, highlight: c.shapeIds }))
  },
})
