import { corePolygonFacts } from '../../core/geometry/facts'
import { boundaryIndex, directPolygons } from '../../core/geometry/entities'
import { defineRule } from '../../core/registry'
import { dist } from '../../core/math/vec'
import { nestFrameRotationOrder } from '../../core/sigil/symmetry-policy'
import type { Core, ElementId, Features, RuleHit } from '../../core/sigil/types'
import { ELEMENTS } from '../../core/sigil/types'
import { BAL } from '../economy/balance'
import { polygonCore } from './cores'
import { compressSubQuality } from '../../core/sigil/sub-contract'
import { subOrbitMembers } from '../../core/sigil/symmetry-geometry'

// Chapter III rules (ward tier III). Every rule is discovered by drawing.
const TIER = 3
const B = BAL.rules

// ── Pentagon core: the fifth element, aether ──
defineRule({
  id: 'core.pent', phase: 'core', order: 5, tier: TIER, nameKey: 'rule.core.pent', descKey: 'rule.core.pent.desc',
  flavorKey: 'flavor.rule.core.pent', icon: 'pent', discovery: 'explore', hintKey: 'hint.rule.core.pent',
  params: ctx => ({ v: ctx.tune('core.pent.v', B.pent.base) }),
  recognize: f => boundaryIndex(f).polygons.filter(e => e.polygon?.regular?.n === 5).map(e => ({ highlight: e.sourceIds })),
  evaluate(f, ctx): RuleHit[] {
    const v = ctx.tune('core.pent.v', B.pent.base)
    return directPolygons(f, p => p.regular?.n === 5).map(s => ({ newCore: polygonCore(s, 'core.pent', 'aether', v), highlight: s.sourceIds, value: v }))
  },
})

// ── Sub-sigil: an embedded generator design contributes its scaled output as sub cores ──
defineRule({
  id: 'core.sub', phase: 'core', order: 6, tier: TIER, nameKey: 'rule.core.sub', descKey: 'rule.core.sub.desc',
  flavorKey: 'flavor.rule.core.sub', icon: 'sub', discovery: 'explore', hintKey: 'hint.rule.core.sub',
  params: ctx => ({ v: ctx.tune('core.sub.eff', B.sub.base), q: BAL.ch3.subReference }),
  evaluate(f, ctx): RuleHit[] {
    const eff = ctx.tune('core.sub.eff', B.sub.base)
    const hits: RuleHit[] = []
    for (const s of f.active) {
      if (s.prim !== 'sub') continue
      const p = f.src.get(s.id)!.p
      const info = ctx.sub?.(p.did)
      if (!info || info.total <= 0) continue
      // Logarithmic above the reference quality; structural rewards settle separately.
      const scale = (p.r * p.r * eff * compressSubQuality(info.total, BAL.ch3.subReference)) / info.total
      const c = s.geom.center!
      for (const e of ELEMENTS as ElementId[]) {
        const v = info.output[e]
        if (!(v > 0)) continue
        const core: Core = {
          id: `core:sub:${s.id}:${e}`, kind: 'sub', rule: 'core.sub', element: e, base: v * scale, shapeIds: [s.id], center: c,
          vertices: [], edges: [], circumR: p.r, sides: 0, sub: { did: p.did, sym: info.sym },
        }
        hits.push({ newCore: core, highlight: [s.id], value: v * scale })
      }
    }
    return hits
  },
})

// ── Harmony: concentric cores whose radii keep a classical ratio ──
const PHI = (1 + Math.sqrt(5)) / 2
export const HARMONIC_RATIOS = [2, PHI, Math.SQRT2, Math.sqrt(3)]
/** Added by the rewrite «三五和声» (tune.rw.harmony ≥ 1): the fifth and the major sixth. */
export const EXTRA_RATIOS = [1.5, 5 / 3]
// A closed ratio interval absorbs arithmetic roundoff without widening the geometric tolerance.
const isHarmonic = (q: number, tol: number, extra = false) => {
  const tolerance = Math.max(2e-3, tol * 4)
  return (extra ? [...HARMONIC_RATIOS, ...EXTRA_RATIOS] : HARMONIC_RATIOS)
    .some(h => Math.abs(q - h) <= tolerance + 4 * Number.EPSILON * (h + tolerance))
}
const ringCores = (f: Features) => [...f.cores, ...f.subCores].filter(k => k.kind !== 'spokes' && k.circumR > 0)
const harmonyCache = new Map<string, number[][]>()
let harmonyWeight = 0
function harmonicPartners(cores: Core[], tol: number, extra: boolean): number[][] {
  const identities = new Map<Core, number>()
  const key = JSON.stringify([tol, extra, cores.map((k, i) => {
    if (!identities.has(k)) identities.set(k, i)
    return [k.id, k.center, k.circumR, k.shapeIds, identities.get(k)]
  })])
  const cached = harmonyCache.get(key)
  if (cached) return cached
  const distance = Math.max(tol, 1e-6)
  const cells = cores.map(k => [Math.floor(k.center.x / distance), Math.floor(k.center.y / distance)])
  const indexed = cells.every(p => p.every(n => Number.isSafeInteger(n) && Math.abs(n) < Number.MAX_SAFE_INTEGER / 4))
  const buckets = new Map<string, number[]>()
  if (indexed) cells.forEach(([x, y], i) => { const cell = `${x},${y}`, ids = buckets.get(cell) ?? []; ids.push(i); buckets.set(cell, ids) })
  const result = cores.map((k, i) => {
    let candidates: number[]
    if (indexed) {
      const [x, y] = cells[i]; candidates = []
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
        for (const id of buckets.get(`${x + dx},${y + dy}`) ?? []) candidates.push(id)
      candidates.sort((a, b) => a - b)
    } else candidates = cores.map((_, j) => j)
    return candidates.filter(j => cores[j] !== k && dist(cores[j].center, k.center) <= distance &&
      isHarmonic(Math.max(cores[j].circumR, k.circumR) / Math.min(cores[j].circumR, k.circumR), tol, extra))
  })
  harmonyCache.set(key, result); harmonyWeight += key.length + result.reduce((n, ids) => n + ids.length * 8, 0)
  while (harmonyCache.size > 1 && (harmonyCache.size > 512 || harmonyWeight > 8_000_000)) {
    const first = harmonyCache.keys().next().value!, old = harmonyCache.get(first)!
    harmonyWeight -= first.length + old.reduce((n, ids) => n + ids.length * 8, 0); harmonyCache.delete(first)
  }
  return result
}
defineRule({
  id: 'st.harmony', phase: 'structure', order: 10, tier: TIER, nameKey: 'rule.st.harmony', descKey: 'rule.st.harmony.desc',
  flavorKey: 'flavor.rule.st.harmony', icon: 'harmony', discovery: 'explore', hintKey: 'hint.rule.st.harmony',
  params: ctx => ({ v: ctx.tune('st.harmony.per', B.harmony.base), n: BAL.ch3.harmonyCap }),
  evaluate(f, ctx): RuleHit[] {
    const per = ctx.tune('st.harmony.per', B.harmony.base)
    const cores = ringCores(f)
    const extra = ctx.tune('rw.harmony', 0) >= 1
    const paired = harmonicPartners(cores, f.tol, extra)
    const hits: RuleHit[] = []
    for (const [i, k] of cores.entries()) {
      // A referenced shape exports one core per element, but occupies one ring.
      // Apply harmony to every channel while counting that shape as one partner.
      const seenSubs = new Set<string>()
      const partners = paired[i].map(j => cores[j]).filter(o => {
        if (o.kind !== 'sub') return true
        const id = o.shapeIds[0]
        if (seenSubs.has(id)) return false
        seenSubs.add(id)
        return true
      })
      if (partners.length === 0) continue
      const n = Math.min(BAL.ch3.harmonyCap, partners.length)
      hits.push({ core: k.id, mul: 1 + per * n, value: n, highlight: [...k.shapeIds, ...partners.flatMap(o => o.shapeIds)] })
    }
    return hits
  },
})

// ── Pentad: a pentagon crowned by the pentagram on the same vertices ──
defineRule({
  id: 'st.pentad', phase: 'structure', order: 11, tier: TIER, nameKey: 'rule.st.pentad', descKey: 'rule.st.pentad.desc',
  flavorKey: 'flavor.rule.st.pentad', icon: 'pentad', discovery: 'explore', hintKey: 'hint.rule.st.pentad',
  params: ctx => ({ v: ctx.tune('st.pentad.mul', B.pentad.base) }),
  evaluate(f, ctx): RuleHit[] {
    const mul = ctx.tune('st.pentad.mul', B.pentad.base)
    const stars = boundaryIndex(f).stars.filter(s => s.geom.star?.n === 5 && s.geom.star.k === 2)
    if (!stars.length) return []
    const hits: RuleHit[] = []
    for (const k of f.cores) {
      if (corePolygonFacts(k, f.tol)?.regular?.n !== 5) continue
      const st = stars.find(s => k.vertices.every(v => s.geom.vertices.some(w => dist(v, w) <= f.tol)))
      if (st) hits.push({ core: k.id, mul, highlight: [...k.shapeIds, ...st.sourceIds] })
    }
    return hits
  },
})

// ── Nesting: a sub-sigil whose own symmetry matches the parent's ──
defineRule({
  id: 'st.nest', phase: 'structure', order: 12, tier: TIER, nameKey: 'rule.st.nest', descKey: 'rule.st.nest.desc',
  flavorKey: 'flavor.rule.st.nest', icon: 'nest', discovery: 'explore', hintKey: 'hint.rule.st.nest',
  params: ctx => ({ v: ctx.tune('st.nest.mul', B.nest.base) }),
  evaluate(f, ctx): RuleHit[] {
    if (f.subCores.length === 0) return []
    if (!f.cores.some(k => k.kind !== 'sub' && k.kind !== 'derived')) return []
    const n = nestFrameRotationOrder(f)
    if (n < 2) return []
    const mul = ctx.tune('st.nest.mul', B.nest.base)
    const eligible = new Set<string>()
    const refs = [...f.src.values()].filter(s => s.prim === 'sub' && ctx.sub?.(s.p.did)?.sym === n)
    for (const s of refs) {
      if (Math.hypot(s.p.cx, s.p.cy) <= Math.max(f.tol, 1e-6)) { eligible.add(s.id); continue }
      for (const id of subOrbitMembers(s, refs, ctx, n, Math.max(f.tol, 1e-6))) eligible.add(id)
    }
    return f.subCores.filter(k => k.shapeIds.some(id => eligible.has(id))).map(k => ({ core: k.id, mul, value: n, highlight: k.shapeIds }))
  },
})
