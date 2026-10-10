import { boundaryIndex, coreBoundary, directPolygons, type BoundaryEntity } from '../../core/geometry/entities'
import { independentSupports, straightContacts, type StraightContact } from '../../core/geometry/straight'
import { defineNamedSigil, defineRule } from '../../core/registry'
import { polar, type V2 } from '../../core/math/vec'
import type { Core, Features, RuleHit } from '../../core/sigil/types'
import { BAL } from '../economy/balance'
import { polygonCore } from './cores'
import { inPolygon } from '../primitives/curves'

// Chapter VI rules (ward tier VI): interlocking triangles. Discovered by drawing.
const TIER = 6
const C6 = () => BAL.ch6

const itris = (f: Features) => boundaryIndex(f).polygons.filter(s => (s.polygon?.axes.length ?? 0) > 0)
/** Membership belongs to a core's own complete outline, including assembled paths. */
const triangleCores = (f: Features) => {
  const index = boundaryIndex(f), result = new Map<string, Core>()
  for (const k of f.cores) {
    const outline = coreBoundary(f, k, index)
    if (outline?.polygon?.axes.length) result.set(outline.id, k)
  }
  return result
}

interface Concurrence { p: V2; contacts: StraightContact[]; ids: string[] }
const concurrenceCache = new WeakMap<Features, { index: ReturnType<typeof boundaryIndex>; points: Features['points']; hits: Concurrence[] }>()

/** Shared edges belong to several outlines, but remain one supporting line. */
function concurrenceHits(f: Features): Concurrence[] {
  const index = boundaryIndex(f), cached = concurrenceCache.get(f)
  if (cached?.index === index && cached.points === f.points) return cached.hits
  const tris = new Map(itris(f).map(s => [s.id, s])), hits: Concurrence[] = []
  for (const j of f.points) {
    const who = [...new Set(j.geometryIds ?? j.ids)].flatMap(id => tris.has(id) ? [tris.get(id)!] : [])
    if (who.length < 3) continue
    const contacts = straightContacts(j.p, who, f.tol)
    if (!independentSupports(contacts, 3)) continue
    hits.push({ p: j.p, contacts, ids: [...new Set(contacts.flatMap(c => c.ids))] })
  }
  concurrenceCache.set(f, { index, points: f.points, hits })
  return hits
}

/** Per triangle: three distinct triangle outlines supply three distinct lines.
 * A restricted group must itself supply the whole incidence witness. */
export function concurrences(f: Features, members?: ReadonlySet<string>): { points: V2[]; per: Map<string, number> } {
  const per = new Map<string, number>()
  const points: V2[] = []
  for (const hit of concurrenceHits(f)) {
    if (members && !independentSupports(hit.contacts.map(c => ({ ids: c.ids.filter(id => members.has(id)) })), 3)) continue
    const who = members ? hit.ids.filter(id => members.has(id)) : hit.ids
    points.push(hit.p)
    for (const id of who) per.set(id, (per.get(id) ?? 0) + 1)
  }
  return { points, per }
}

interface Axis { dir: V2; apex: V2; members: { s: BoundaryEntity; up: boolean }[] }
/** Triangles grouped by a shared axis line; `up` marks orientation relative to the group's first. */
export function axes(f: Features): Axis[] {
  const tol = Math.max(f.tol, 1e-3) * 2
  const out: Axis[] = []
  for (const s of itris(f)) for (const axis of s.polygon!.axes) {
    const dir = polar(1, axis.rot)
    const apex = axis.A
    const g = out.find(a => {
      const cross = a.dir.x * dir.y - a.dir.y * dir.x
      if (Math.abs(cross) > 0.01) return false
      const v = { x: apex.x - a.apex.x, y: apex.y - a.apex.y }
      return Math.abs(v.x * a.dir.y - v.y * a.dir.x) <= tol
    })
    if (g && !g.members.some(m => m.s.id === s.id)) g.members.push({ s, up: g.dir.x * dir.x + g.dir.y * dir.y > 0 })
    else if (!g) out.push({ dir, apex, members: [{ s, up: true }] })
  }
  return out
}

defineRule({
  id: 'core.itri', phase: 'core', order: 7, tier: TIER, nameKey: 'rule.core.itri', descKey: 'rule.core.itri.desc',
  flavorKey: 'flavor.rule.core.itri', icon: 'itri', discovery: 'research', research: 'r.itri',
  params: ctx => ({ v: ctx.tune('core.itri.v', C6().itriBase) }),
  recognize: f => itris(f).map(e => ({ highlight: e.sourceIds })),
  evaluate(f, ctx): RuleHit[] {
    const v = ctx.tune('core.itri.v', C6().itriBase)
    return directPolygons(f, p => p.axes.length > 0).map(s => ({ newCore: polygonCore(s, 'core.itri', 'fire', v), highlight: s.sourceIds, value: v }))
  },
})

defineRule({
  id: 'st.concur', phase: 'structure', order: 20, tier: TIER, nameKey: 'rule.st.concur', descKey: 'rule.st.concur.desc',
  flavorKey: 'flavor.rule.st.concur', icon: 'concur', discovery: 'explore', hintKey: 'hint.rule.st.concur',
  params: ctx => ({ v: ctx.tune('st.concur.per', C6().concur) * 100 }),
  evaluate(f, ctx): RuleHit[] {
    const per = ctx.tune('st.concur.per', C6().concur)
    const { points, per: n } = concurrences(f)
    if (points.length === 0) return []
    const hits: RuleHit[] = []
    for (const [id, k] of triangleCores(f)) {
      const c = n.get(id) ?? 0
      if (c > 0) hits.push({ core: k.id, mul: 1 + per * c, count: c, value: 1 + per * c, highlight: k.shapeIds, points })
    }
    return hits
  },
})

defineRule({
  id: 'st.coaxis', phase: 'structure', order: 21, tier: TIER, nameKey: 'rule.st.coaxis', descKey: 'rule.st.coaxis.desc',
  flavorKey: 'flavor.rule.st.coaxis', icon: 'yantra', discovery: 'explore', hintKey: 'hint.rule.st.coaxis',
  params: ctx => ({ v: ctx.tune('st.coaxis.per', C6().coaxis) * 100 }),
  evaluate(f, ctx): RuleHit[] {
    const per = ctx.tune('st.coaxis.per', C6().coaxis)
    // Axis membership identifies the triangle geometry. Only its own polygon
    // core receives this relation; derived cores must not inherit their sources.
    const cores = triangleCores(f)
    const best = new Map<string, RuleHit>()
    for (const a of axes(f)) {
      const u = a.members.filter(m => m.up).length
      const pairs = Math.min(u, a.members.length - u)
      if (pairs < 1) continue
      const m = 1 + per * pairs
      const highlight = a.members.flatMap(member => member.s.sourceIds)
      for (const member of a.members) {
        const k = cores.get(member.s.id)
        if (k && (best.get(k.id)?.mul ?? 0) < m)
          best.set(k.id, { core: k.id, mul: m, count: pairs, value: m, highlight })
      }
    }
    return [...best.values()]
  },
})

/** Bindu: a nested sub-sigil enclosed by several triangles draws on every concurrence of the figure. */
defineRule({
  id: 'st.bindu', phase: 'structure', order: 22, tier: TIER, nameKey: 'rule.st.bindu', descKey: 'rule.st.bindu.desc',
  flavorKey: 'flavor.rule.st.bindu', icon: 'sub', discovery: 'explore', hintKey: 'hint.rule.st.bindu',
  params: ctx => ({ v: ctx.tune('st.bindu.per', C6().bindu.per) * 100, n: C6().bindu.enclose }),
  evaluate(f, ctx): RuleHit[] {
    if (f.subCores.length === 0) return []
    const per = ctx.tune('st.bindu.per', C6().bindu.per)
    const pts = concurrences(f).points.length
    if (pts === 0) return []
    const tris = itris(f)
    const hits: RuleHit[] = []
    for (const k of f.subCores) {
      const around = tris.filter(s => inPolygon(k.center, s.geom.vertices))
      if (around.length < C6().bindu.enclose) continue
      const m = 1 + per * pts
      hits.push({ core: k.id, mul: m, count: pts, value: m, highlight: [...k.shapeIds, ...around.flatMap(s => s.sourceIds)] })
    }
    return hits
  },
})

/** Sri Yantra: nine triangles on one axis (four one way, five the other) with many triple points. */
export function yantraOf(f: Features): string[] | null {
  const need = C6().yantra
  const a = axes(f).find(x => {
    const u = x.members.filter(m => m.up).length
    const d = x.members.length - u
    return Math.min(u, d) >= 4 && Math.max(u, d) >= 5 &&
      concurrences(f, new Set(x.members.map(m => m.s.id))).points.length >= need.points
  })
  if (!a) return null
  return [...new Set(a.members.flatMap(m => m.s.sourceIds))]
}

defineNamedSigil({
  id: 'named.yantra',
  progress: { primitives: ['itri'] },
  nameKey: 'named.yantra',
  descKey: 'named.yantra.desc',
  flavorKey: 'flavor.named.yantra',
  difficulty: 5,
  bonusKey: 'named.bonus.global',
  bonus: [{ stat: 'output.mul', op: 'mul', value: 3, source: 'named.yantra' }],
  detect: yantraOf,
})
