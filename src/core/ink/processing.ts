import { R } from '../registry'
import { analyze, defaultContext } from '../sigil/analyze'
import { type AnalyzeContext, type SigilDoc } from '../sigil/types'
import { outlineContains, REGION_LIMITS, RELATION_KINDS, regionGeometry, regionRotations, type GeometryRelation, type RelationKind, type RegionGeometry } from '../geometry/regions'
import { dist } from '../math/vec'
import { regionColorBonus, relationColor } from './region-color'
import type { InkId } from './types'

export const PROCESSING = { reference: Math.PI * .64,
  speed: { stability: .8, harmony: .8, coordination: 2.5, affinity: .5 },
  yield: { stability: .9, harmony: 1.1, coordination: 4, affinity: .3 },
  phase: .25, harmony: 3 } as const
type Role = 'stability' | 'harmony' | 'coordination'
const ROLES: Role[] = ['stability', 'harmony', 'coordination']
export interface ProcessingAnalysis {
  recipe: InkId; factor: number; yield: number; stage: number; area: number; structure: number; color: number
  eta: number; load: number; capacity: number; geometry: RegionGeometry
  roles: Record<Role, number>
  regions: { id: number; factor: number; yield: number; geometry: number; color: number; roles: Record<Role, number> }[]
  relations: { kind: RelationKind; count: number; score: number; edges: number[] }[]
  warning?: 'limit' | 'empty'; ignoredReferences: number
}
interface Interaction { relation: GeometryRelation; role: Role; sides: number[][]; mass: number; score: number }
const fallback = defaultContext({ capacity: 128, precision: .001, ink: { coverage: .1, power: 1, similar: true, opposite: true, geometry: true, processingStage: 3 } })
const cache = new WeakMap<SigilDoc, WeakMap<AnalyzeContext, Map<InkId, ProcessingAnalysis>>>()
const zeros = (): Record<Role, number> => ({ stability: 0, harmony: 0, coordination: 0 })
const balance = (a: number, b: number) => a + b > 0 ? 4 * a * b / (a + b) ** 2 : 0

/** A physical face supplies its area once to each operation. If several
 * relations use it, they share that area budget instead of multiplying it. */
function allocate(g: RegionGeometry, interactions: Interaction[]): Record<Role, number>[] {
  const sums = g.regions.map(() => ({ value: zeros(), weight: zeros() }))
  for (const x of interactions) for (const ids of x.sides) {
    const area = ids.reduce((n, id) => n + g.regions[id].area, 0)
    if (area <= 1e-10) continue
    for (const id of ids) {
      const w = x.mass / x.sides.length * g.regions[id].area / area
      if (x.role === 'coordination') sums[id].value.coordination = Math.max(sums[id].value.coordination, w * x.score / Math.max(g.regions[id].area, 1e-10))
      else { sums[id].value[x.role] += w * x.score; sums[id].weight[x.role] += w }
    }
  }
  return sums.map((s, id) => Object.fromEntries(ROLES.map(role => [role,
    role === 'coordination' ? s.value[role] : s.value[role] / Math.max(g.regions[id].area, s.weight[role], 1e-10)])) as Record<Role, number>)
}

export function analyzeProcessing(doc: SigilDoc, recipe: InkId, ctx: AnalyzeContext = fallback): ProcessingAnalysis {
  let byContext = cache.get(doc); if (!byContext) { byContext = new WeakMap(); cache.set(doc, byContext) }
  let byRecipe = byContext.get(ctx); if (!byRecipe) { byRecipe = new Map(); byContext.set(ctx, byRecipe) }
  const hit = byRecipe.get(recipe); if (hit) return hit
  const local = { ...doc, shapes: doc.shapes.filter(s => s.prim !== 'sub' && !R.primitives.get(s.prim)?.nested) }
  const a = analyze(local, ctx, { namedFilter: () => false }), g = regionGeometry(a.features)
  const stage = ctx.ink?.processingStage ?? 3, power = ctx.ink?.power ?? 1, interactions: Interaction[] = []
  const areaOf = (ids: number[]) => ids.reduce((n, id) => n + g.regions[id].area, 0)
  const within = new Map(g.outlines.map(o => [o.id, g.regions.filter(r => outlineContains(o, r.probe)).map(r => r.id)]))
  // Ring width is accounted for by material balance. Other thin fragments use
  // their physical perimeter and consequently contribute little.
  const form = g.regions.map(r => {
    const ring = r.holes.length === 1 && g.relations.some(x => x.kind === 'annulus' && x.regions.includes(r.id))
    const perimeter = ring ? r.outerEdges.reduce((n, i) => n + g.edges[i].length, 0) : r.perimeter
    return Math.sqrt(Math.min(1, 4 * Math.PI * (r.area + (ring ? r.holeArea : 0)) / Math.max(perimeter ** 2, 1e-10)))
  })
  const formOf = (ids: number[]) => areaOf(ids) > 0 ? ids.reduce((n, id) => n + g.regions[id].area * form[id], 0) / areaOf(ids) : 0
  const paired = (r: GeometryRelation, role: Role, sides: [number[], number[]], strength: number) => {
    const aa = areaOf(sides[0]), ab = areaOf(sides[1])
    if (Math.min(aa, ab) <= 1e-10) return
    const color = ctx.ink ? relationColor(g, recipe, ctx.ink, r) : { phase: 0, harmony: 0 }
    interactions.push({ relation: r, role, sides, mass: 2 * Math.min(aa, ab),
      score: balance(aa, ab) * Math.sqrt(formOf(sides[0]) * formOf(sides[1])) * strength
        * (1 + power * (PROCESSING.phase * color.phase + (role === 'harmony' ? PROCESSING.harmony * color.harmony : 0))) })
  }
  const enclosed = new Set<string>()
  // Ring/enclosure are two facts about the same inner/outer operation.
  for (const r of [...g.relations].sort((a,b) => Number(b.kind === 'annulus') - Number(a.kind === 'annulus'))) {
    if (r.kind === 'annulus' || r.kind === 'enclosure') {
      const key = r.outlines.join(':'); if (enclosed.has(key)) continue; enclosed.add(key)
      const [outer, inner] = r.outlines.map(id => g.outlines.find(o => o.id === id)!)
      const inside = within.get(inner.id) ?? [], outside = (within.get(outer.id) ?? []).filter(id => !inside.includes(id))
      const centered = 1 / (1 + 8 * (dist(inner.geom.center!, outer.geom.center!) / Math.max(outer.geom.size, 1e-10)) ** 2)
      paired(r, 'stability', [inside, outside], centered)
    } else if (stage >= 2 && r.kind === 'shared') {
      paired(r, 'harmony', [[r.regions[0]], [r.regions[1]]], Math.min(1, r.strength))
    } else if (stage >= 2 && r.kind === 'opposition') {
      const [aa, ab] = r.outlines.map(id => within.get(id) ?? [])
      paired(r, 'harmony', [aa.filter(id => !ab.includes(id)), ab.filter(id => !aa.includes(id))], 1)
    }
  }
  const localRoles = allocate(g, interactions)
  const rotations = stage >= 3 ? regionRotations(g) : { relations: [], limited: false }
  if (stage >= 3) for (const r of [...rotations.relations, ...g.relations.filter(r => r.kind === 'tangent' && r.closed)]) {
    if (r.kind === 'rotation') {
      const ids = r.regions, area = areaOf(ids), nominal = r.area
      if (!area || !nominal) continue
      const work = ids.reduce((n, id) => n + g.regions[id].area * form[id]
        * (.25 + .75 * Math.min(1, (localRoles[id].stability + localRoles[id].harmony) / 2)), 0) / area
      const phase = ctx.ink ? relationColor(g, recipe, ctx.ink, r).phase : 0
      interactions.push({ relation: r, role: 'coordination', sides: [ids], mass: area,
        score: r.strength * area / nominal * work * (1 + PROCESSING.phase * power * phase) })
    } else if (r.kind === 'tangent' && r.closed) {
      const center = r.regions, outer = [...new Set(r.outlines.flatMap(id => within.get(id) ?? []))].filter(id => !center.includes(id))
      paired(r, 'coordination', [center, outer], r.strength)
    }
  }
  // Circular units also have a continuous spatial balance: moving one unit
  // gradually changes angular/radial balance rather than disabling every
  // exact face correspondence. This grants no core or native-rule permission.
  let spatialLimited = false
  if (stage >= 3 && !g.warning && !rotations.limited) {
    const circles=g.outlines.filter(o=>o.geom.family==='circle'), centers=[{x:0,y:0},...g.outlines.map(o=>o.geom.center!).filter(Boolean)]
    const seen=new Set<string>()
    let comparisons = 0
    spatial: for (const center of centers) {
      const groups=new Map<string, typeof circles>()
      for (const o of circles) {
        if (++comparisons > REGION_LIMITS.intersections * 8) { spatialLimited = true; break spatial }
        if (dist(o.geom.center!,center)<=1e-7) continue
        const k=String(Math.round(o.geom.radius!*1e7)); groups.set(k,[...(groups.get(k)??[]),o])
      }
      for (const group of groups.values()) {
        const n=group.length; if(n<3||n>12) continue
        const key=group.map(o=>o.id).sort().join(':')+':'+center.x+':'+center.y; if(seen.has(key)) continue; seen.add(key)
        const ordered=group.map(o=>({o,angle:Math.atan2(o.geom.center!.y-center.y,o.geom.center!.x-center.x),radius:dist(o.geom.center!,center)})).sort((a,b)=>a.angle-b.angle)
        const radius=ordered.reduce((s,x)=>s+x.radius,0)/n, step=2*Math.PI/n
        const variance=ordered.reduce((s,x,i)=>s+((ordered[(i+1)%n].angle-x.angle+2*Math.PI)%(2*Math.PI)/step-1)**2+((x.radius-radius)/radius)**2,0)/n
        const ids=[...new Set(group.flatMap(o=>within.get(o.id)??[]))], area=areaOf(ids)
        const nominal=group.reduce((s,o)=>s+areaOf(within.get(o.id)??[]),0)
        if(!area||!nominal) continue
        comparisons += n * g.edges.length + group.reduce((s,o) => s + (within.get(o.id)?.length ?? 0), 0)
        if (comparisons > REGION_LIMITS.intersections * 8) { spatialLimited = true; break spatial }
        const orbit=ordered.map(({o})=>g.edges.flatMap((e,i)=>e.outlines.includes(o.id)?[i]:[])), edges=[...new Set(orbit.flat())]
        const relation:GeometryRelation={kind:'rotation',strength:(1-1/n)*Math.exp(-6*variance),area,outlines:group.map(o=>o.id),regions:ids,edges,
          sides:[orbit[0],orbit[1]],orbit,mapping:{center,angle:step}}
        const work=ids.reduce((s,id)=>s+g.regions[id].area*form[id]*(.25+.75*Math.min(1,(localRoles[id].stability+localRoles[id].harmony)/2)),0)/area
        const phase=ctx.ink?relationColor(g,recipe,ctx.ink,relation).phase:0
        interactions.push({relation,role:'coordination',sides:[ids],mass:area,score:relation.strength*area/nominal*work*(1+PROCESSING.phase*power*phase)})
      }
    }
  }
  const allocated = allocate(g, interactions)
  const regions = g.regions.map(r => {
    const roles = allocated[r.id], affinity = ctx.ink ? regionColorBonus(g, recipe, ctx.ink, r.edges, []).affinity : 0
    const structure = (.65 + .35 * form[r.id]) * (1 + ROLES.reduce((n, role) => n + PROCESSING.speed[role] * roles[role], 0))
    const color = 1 + PROCESSING.speed.affinity * power * affinity
    const gain = ROLES.reduce((n, role) => n + PROCESSING.yield[role] * roles[role], 0)
      + PROCESSING.yield.affinity * power * affinity * (.25 + .75 * Math.min(1, roles.stability + roles.harmony))
    return { id: r.id, roles, geometry: structure, color, yield: 1 + gain * a.eta,
      factor: r.area / PROCESSING.reference * structure * color * a.eta }
  })
  const area = g.area, geometric = regions.reduce((n, r) => n + g.regions[r.id].area * r.geometry, 0)
  const limited = g.warning || rotations.limited || spatialLimited
  const factor = limited ? 0 : regions.reduce((n, r) => n + r.factor, 0)
  const material = regions.reduce((n, r) => n + r.factor / r.yield, 0)
  const result: ProcessingAnalysis = { recipe, factor, yield: factor > 0 && material > 0 ? factor / material : 1, stage, area,
    structure: area > 0 ? geometric / area : 1,
    color: geometric > 0 ? regions.reduce((n, r) => n + g.regions[r.id].area * r.geometry * r.color, 0) / geometric : 1,
    roles: Object.fromEntries(ROLES.map(role => [role, area > 0 ? regions.reduce((n, r) => n + g.regions[r.id].area * r.roles[role], 0) / area : 0])) as Record<Role, number>,
    eta: a.eta, load: a.load, capacity: a.capacity, geometry: g, regions,
    relations: RELATION_KINDS.flatMap(kind => {
      const rs = interactions.filter(x => x.relation.kind === kind), mass = rs.reduce((n,x) => n + x.mass, 0)
      return rs.length ? [{ kind, count: rs.length, score: rs.reduce((n,x) => n + x.mass * x.score, 0) / mass,
        edges: [...new Set(rs.flatMap(x => x.relation.edges))] }] : []
    }), ...(limited ? { warning: 'limit' as const } : area <= 1e-10 ? { warning: 'empty' as const } : {}),
    ignoredReferences: doc.shapes.length - local.shapes.length }
  byRecipe.set(recipe, result); return result
}
