import Decimal from 'break_eternity.js'
import { analyzeSpatial, type SpatialResolver } from './analyze'
import { emptySpatialDoc, isSpatial, type SpatialCore, type SpatialResult, type V3 } from './types'
import { spatialCapabilities, spatialPermissionIssues, hasSpatialAbility } from './permissions'
import { addSpatial } from './ops'
import { CONTACT_EPS, circleMaxDistance, cross3, dist3, dot3, len3, scale3, sub3, unit3 } from './math'
import { solidGeometry } from './solids'
import { ELEMENTS, type AnalyzeContext, type ElementId, type Params, type SigilAnalysis } from '../sigil/types'
import { settleEconomy, type ProductionShape } from '../sigil/economy'
import type { SpatialWorldLayout, WorldAnalysis, WorldDocuments, WorldSupport } from './worldTypes'
import { spatialPaint } from '../paint/spatial'

const zeroOutput = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])) as Record<ElementId, Decimal>
const shape = (a: SigilAnalysis, output = zeroOutput()): ProductionShape => ({ kind: 'generator', m: 1, T: 0, quality: 0,
  output: Object.fromEntries(ELEMENTS.map(e => [e, output[e].toNumber()])) as Record<ElementId, number>, geometricFour: a.geometricFour,
  economy: { output, geometricFour: new Decimal(a.geometricFour), total: ELEMENTS.reduce((n, e) => n.add(output[e]), new Decimal(0)), spatialComplete: a.spatial?.complete === true } })

export function worldPosePermission(pose: Params, ctx: AnalyzeContext): string | undefined {
  const cap = spatialCapabilities(ctx)
  if (!(pose.scale > 0) || Object.values(pose).some(n => !Number.isFinite(n))) return 'spatial.number.invalid'
  // Deploying a body does not unlock recursive spatial references.
  const doc = addSpatial(emptySpatialDoc(), 'planar', { ...pose, did: 0 })
  return [...spatialPermissionIssues(doc, cap).values()][0]
}

function solidPlanes(c: SpatialCore): { n: V3; h: number }[] {
  return solidGeometry(c.solid!).faces.map(face => {
    const [a, b, d] = face.map(i => c.vertices[i]); let n = unit3(cross3(sub3(b, a), sub3(d, a)))
    if (dot3(n, sub3(a, c.center)) < 0) n = scale3(n, -1)
    return { n, h: dot3(n, a) }
  })
}

/** All active strokes, analytic circles and whole spheres must be contained. */
export function containedBySphere(body: SpatialResult, c: V3, r: number): boolean {
  return body.paths.filter(p => !p.guide).every(p => p.points.every(q => dist3(q, c) <= r + CONTACT_EPS))
    && body.cores.every(k => k.vertices.length ? k.vertices.every(q => dist3(q, c) <= r + CONTACT_EPS) : dist3(k.center,c)+k.radius<=r+CONTACT_EPS)
    && body.spheres.every(s => dist3(s.c, c) + s.r <= r + CONTACT_EPS)
    && (body.circles ?? []).every(circle => circleMaxDistance({ ...circle, c: sub3(circle.c, c) }) <= r + CONTACT_EPS)
}
export function containedBySolid(body: SpatialResult, core: SpatialCore): boolean {
  return solidPlanes(core).every(({ n, h }) => body.paths.filter(p => !p.guide).every(p => p.points.every(q => dot3(n, q) <= h + CONTACT_EPS))
    && body.cores.every(k => k.vertices.length ? k.vertices.every(q => dot3(n, q) <= h + CONTACT_EPS) : dot3(n,k.center)+k.radius<=h+CONTACT_EPS)
    && body.spheres.every(s => dot3(n, s.c) + s.r <= h + CONTACT_EPS)
    && (body.circles ?? []).every(c => dot3(n, c.c) + c.r * Math.sqrt(Math.max(0, 1 - dot3(n, c.n) ** 2)) <= h + CONTACT_EPS))
}
export function nonCoplanar(points: V3[]): boolean {
  const o = points[0], a = o && points.find(p => dist3(p, o) > CONTACT_EPS)
  const b = a && points.find(p => len3(cross3(sub3(a, o), sub3(p, o))) > CONTACT_EPS)
  return !!b && points.some(p => Math.abs(dot3(unit3(cross3(sub3(a!, o), sub3(b, o))), sub3(p, o))) > CONTACT_EPS)
}

/** Shared physical geometry, one source allocation and one economic settlement. */
export function analyzeSpatialWorld(layout: SpatialWorldLayout, ctx: AnalyzeContext, docs: WorldDocuments,
  resolver: SpatialResolver, capacity: number, key: string): WorldAnalysis {
  const cap = spatialCapabilities(ctx), nodes = new Map(docs.nodes.map(n => [n.id, n])), issues: WorldAnalysis['issues'] = []
  const parts = new Map<string, { placement: SpatialWorldLayout['placements'][number]; local: SigilAnalysis; placed: SigilAnalysis }>()
  const deployments: NonNullable<SpatialResolver['deployments']> = []
  for (const p of layout.placements) {
    const n = nodes.get(p.node), doc = n?.design && docs.document(n.design)
    if (!n || n.type !== 'sigil' || !isSpatial(doc || undefined)) { issues.push({ key: 'reference', ids: [p.node] }); continue }
    if (!docs.active.has(p.node)) continue
    const permission = worldPosePermission(p.pose, ctx)
    if (permission) issues.push({ key: 'permission', ids: [p.node], detail: permission })
    if (p.role === 'support' && !hasSpatialAbility(cap, 'support')) issues.push({ key: 'permission', ids: [p.node], detail: 'r.dimension.support' })
    const body = doc as import('./types').SpatialSigilDoc
    const local = analyzeSpatial(body, ctx, { ...resolver, deployments: undefined, sourceFactor: undefined, key: resolver.key + ':local:' + (resolver.planarKey?.(Number(n.design!.slice(1))) ?? n.design) })
    const placed = analyzeSpatial(emptySpatialDoc(), ctx, { ...resolver, key: key + ':placed:' + p.node,
      deployments: [{ id: p.node, doc: body, pose: p.pose }] })
    if (!local.spatial?.complete || !placed.spatial?.complete) issues.push({ key: 'incomplete', ids: [p.node] })
    for (const problem of placed.spatial?.issues ?? []) if (['bounds', 'reference', 'budget', 'binding', 'permission'].includes(problem.key)) issues.push(problem)
    parts.set(p.node, { placement: p, local, placed }); deployments.push({ id: p.node, doc: body, pose: p.pose, support: p.role === 'support' })
  }
  if (layout.placements.length > 32) issues.push({ key: 'budget', ids: [] })
  const a = analyzeSpatial(emptySpatialDoc(), { ...ctx, dimension: { ...ctx.dimension!, capacity: Number.MAX_VALUE } }, {
    ...resolver, key, deployments,
    sourceFactor: ids => {
      const owners = [...new Set(ids.map(id => id.split('/')[0]))], data = owners.map(id => parts.get(id))
      if (data.some(p => !p || p.placement.role === 'support')) return 0
      return Math.min(...data.map(p => p!.local.eta)) * data.reduce((v, p) => v * (1 + .1 * Math.log2(Math.max(1, p!.local.spatial?.symmetry ?? 1))), 1) ** (1 / data.length)
    },
  })
  const support: WorldSupport[] = []
  for (const [target, member] of parts) {
    if (member.placement.role === 'support') continue
    let best: WorldSupport | undefined
    for (const [source, frame] of parts) if (frame.placement.role === 'support') {
      for (const sphere of frame.placed.spatial?.spheres ?? []) if (containedBySphere(member.placed.spatial!, sphere.c, sphere.r)) {
        const candidate = { source, target, reduction: .2, ids: [sphere.id] }
        if (!best || candidate.reduction > best.reduction || candidate.reduction === best.reduction && source.localeCompare(best.source) < 0) best = candidate
      }
      if (hasSpatialAbility(cap, 'supportSolid')) for (const core of frame.placed.spatial?.cores ?? []) if (core.solid && containedBySolid(member.placed.spatial!, core)) {
        const dual = frame.placed.spatial?.dualities?.some(p => p.outer === core.id) && ctx.ruleState('st.space.duality') === 'mastered'
        const candidate = { source, target, reduction: dual ? .4 : .3, ids: core.objectIds }
        if (!best || candidate.reduction > best.reduction || candidate.reduction === best.reduction && source.localeCompare(best.source) < 0) best = candidate
      }
    }
    if (best) support.push(best)
  }
  const rawLoad = [...parts.values()].reduce((v, p) => v + p.placed.load, 0)
  const load = [...parts].reduce((v, [id, p]) => v + p.placed.load * (1 - (support.find(s => s.target === id)?.reduction ?? 0)), 0)
  const eta = load <= capacity ? 1 : (capacity / load) ** 2
  const owners = new Set(a.spatial!.cores.filter(c => c.value > 0).map(c => c.deployment))
  if (owners.size < 2 && a.spatial!.symmetry > 1) {
    const gain = 1 + .1 * Math.log2(a.spatial!.symmetry); a.spatial!.symmetry = 1; a.symmetry = { n: 1, mirror: false }
    for (const e of ELEMENTS) a.output[e] /= gain
    a.geometricFour /= gain; a.lines = a.lines.filter(l => l.rule !== 'st.space.symmetry')
  }
  a.load = load; a.capacity = capacity; a.eta = eta
  for (const e of ELEMENTS) a.output[e] *= eta
  a.geometricFour *= eta; a.total = ELEMENTS.reduce((v, e) => v + a.output[e], 0)
  a.spatial!.complete = a.spatial!.complete && issues.length === 0
  const settlementContext:AnalyzeContext={...ctx,paintDocument:resolver.document,paintNodeDocument:id=>{const n=nodes.get(id);return n?.design?docs.document(n.design):undefined}}
  return settleSpatialWorld(layout, {key,complete:a.spatial!.complete,analysis:a,members:new Map(),hub:shape(a),support,load,rawLoad,capacity,eta,crossBenefit:false,
    nonCoplanar:nonCoplanar(a.spatial!.cores.filter(c=>c.value>0).map(c=>c.center)),active:[...parts.keys()],issues:[...issues,...a.spatial!.issues]}, settlementContext, key)
}

/** Income changes reuse physical relationships and only rerun source allocation and settlement. */
export function settleSpatialWorld(layout:SpatialWorldLayout,geometry:WorldAnalysis,ctx:AnalyzeContext,key:string):WorldAnalysis {
  const a:SigilAnalysis={...geometry.analysis,spatial:{...geometry.analysis.spatial!}}
  const deployments=layout.placements.filter(p=>geometry.active.includes(p.node)).flatMap(p=>{const doc=ctx.paintNodeDocument?.(p.node);return doc?[{owner:p.node,doc,pose:p.pose}]:[]})
  const coating=spatialPaint(a,ctx,deployments,ctx.paintDocument??(()=>undefined),ctx.paintDepth)
  const economicContext:AnalyzeContext=coating?{...ctx,paintSpatial:coating}:ctx
  const members = new Map<string, ProductionShape>(), base = zeroOutput()
  for (const p of layout.placements) {
    const body: SigilAnalysis = { ...a, spatial: { ...a.spatial!, cores: a.spatial!.cores.filter(c => c.deployment === p.node),
      imports: a.spatial!.imports?.filter(m => m.owner === p.node), planarModules:a.spatial!.planarModules?.filter(m=>m.owner.startsWith(p.node+'/')), baseOnly:true, confluences: [], fusions: [] } }
    const output = p.role === 'support' ? zeroOutput() : settleEconomy(body, economicContext).economy.output
    for (const e of ELEMENTS) base[e] = base[e].add(output[e])
    members.set(p.node, shape(a, output))
  }
  const total = settleEconomy(a, economicContext).economy
  const fused = Object.fromEntries(ELEMENTS.map(e => [e, total.output[e].sub(base[e]).max(0)])) as Record<ElementId, Decimal>
  const hub = shape(a, fused)
  if(total.paint)hub.economy!.paint=total.paint
  const fusions = total.spatialFusions ?? []
  const crossBenefit = geometry.support.some(s => s.reduction > 0)
    || fusions.some(f => new Set(f.spheres.map(id => id.split('/')[0])).size > 1)
    || a.spatial!.dualities?.some(p => new Set(p.ids.map(id => id.split('/')[0])).size > 1) === true
    || a.spatial!.symmetry > 1 && new Set(a.spatial!.cores.filter(c=>c.value>0).map(c=>c.deployment)).size > 1
  a.spatial!.fusions = fusions.map(f => ({ ...f, value: 0 }))
  return { key, complete: a.spatial!.complete && total.spatialComplete !== false, analysis: a, members, hub, support: geometry.support,
    load: geometry.load, rawLoad: geometry.rawLoad, capacity: geometry.capacity, eta: geometry.eta, crossBenefit, nonCoplanar: geometry.nonCoplanar,
    active: geometry.active, issues: geometry.issues }
}
