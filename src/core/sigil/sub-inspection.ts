import Decimal from 'break_eternity.js'
import type { ReferenceStep } from './reference-program'
import type { AnalysisLine, ElementId, SigilAnalysis } from './types'
import type { CoreOverlap } from './overlap'
import type { CoreInkBonus } from '../ink/types'

export interface NestSummary {
  instances: number; channels: ElementId[]; channelHits: number; shapeIds: string[]; applied: boolean
}
export function nestSummary(a: SigilAnalysis, structure = true): NestSummary {
  const cores = a.cores.filter(c => c.core.kind === 'sub' && c.muls.some(m => m.rule === 'st.nest'))
  const shapeIds = [...new Set(cores.flatMap(c => c.core.shapeIds))]
  return { instances: shapeIds.length, channels: [...new Set(cores.map(c => c.core.element))],
    channelHits: cores.length, shapeIds, applied: structure && cores.length > 0 }
}
export type ReferenceStop = 'depth' | 'unresolved' | 'no-output'
export interface InspectionEdge {
  shapeId: string; did: number; target?: number; stop?: ReferenceStop; transferred: string
  area: number; load: number
}
export interface InspectionLayer {
  lines?: AnalysisLine[]
  design: string; remaining: number; load: number; capacity: number; eta: number; total: string
  kind: SigilAnalysis['kind']; m: number; T: number
  nest: NestSummary
  overlap?: CoreOverlap
  ink?: CoreInkBonus[]
  references: { total: number; effective: number; merged: number; mergedIds: string[]; inactive: number }
  edges: InspectionEdge[]
}
/** Cloneable summaries: one node per resolved body, never per unfolded path. */
export interface SubInspection {
  limit: number; used: number; self: boolean; cyclesAllowed: boolean; nodes: InspectionLayer[]
}
export interface InspectableBody {
  analysis: SigilAnalysis; economy: { total: Decimal }; step: ReferenceStep
  children: Map<number, InspectableBody | undefined>
  transfers: Map<string, Map<ElementId, Decimal>>
  structure: boolean
  overlap?: CoreOverlap
  ink?: CoreInkBonus[]
}

export function inspectSubarray(root: InspectableBody, limit: number, cyclesAllowed: boolean): SubInspection {
  const bodies = [root], indices = new Map<InspectableBody, number>([[root, 0]]), nodes: InspectionLayer[] = []
  let self = false, used = 0
  for (let i = 0; i < bodies.length; i++) {
    const body = bodies[i], a = body.analysis
    const refs = body.step.source.shapes.filter(s => s.prim === 'sub' && !s.guide)
    const active = refs.filter(s => a.features.byId.get(s.id)?.active)
    const mergedIds = refs.filter(s => a.features.byId.get(s.id)?.reason === 'merged').map(s => s.id)
    const edges: InspectionEdge[] = active.map(s => {
      const did = a.features.src.get(s.id)?.p.did ?? s.p.did
      const child = body.children.get(did), transfers = body.transfers.get(s.id)
      const transferred = transfers ? [...transfers.values()].reduce((sum, v) => sum.add(v), new Decimal(0)).toString() : '0'
      const shape = a.features.byId.get(s.id)!
      const area = Math.max(...(a.features.aliases?.get(s.id) ?? [s.id])
        .map(id => (a.features.byId.get(id)!.geom.radius ?? 0) ** 2))
      const edge: InspectionEdge = { shapeId: s.id, did, transferred, area, load: shape.settledLoad ?? shape.load }
      if (!body.step.remaining) edge.stop = 'depth'
      else if (!child) edge.stop = 'unresolved'
      else if (!transfers) edge.stop = 'no-output'
      else {
        let target = indices.get(child)
        if (target === undefined) { target = bodies.length; indices.set(child, target); bodies.push(child) }
        edge.target = target
        if (child.step.id === body.step.id) self = true
      }
      return edge
    })
    used = Math.max(used, limit - body.step.remaining)
    nodes.push({ lines: a.lines.filter(l => l.active && l.phase !== 'core' && l.rule !== 'ld.settle'), design: body.step.id, remaining: body.step.remaining, load: a.load, capacity: a.capacity,
      eta: a.eta, kind: a.kind, m: a.m, T: a.T, total: body.economy.total.toString(), nest: nestSummary(a, body.structure), overlap: body.overlap,
      ...(body.ink ? { ink: body.ink } : {}),
      references: { total: refs.length, effective: edges.filter(e => e.target !== undefined).length,
        merged: mergedIds.length, mergedIds, inactive: refs.length - active.length - mergedIds.length }, edges })
  }
  return { limit, used, self, cyclesAllowed, nodes }
}
