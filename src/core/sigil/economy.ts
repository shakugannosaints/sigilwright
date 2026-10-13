import Decimal from 'break_eternity.js'
import { R } from '../registry'
import { analyze } from './analyze'
import { subInfoFromAnalysis, contentKey } from './sub-contract'
import { ReferenceProgram, resolvedContext, type ReferenceDocuments, type ReferenceStep } from './reference-program'
import { inspectSubarray, type SubInspection } from './sub-inspection'
import { coreOverlap, OVERLAP_FREE, OVERLAP_RETAIN, type CoreOverlap } from './overlap'
import { ELEMENTS, type AnalyzeContext, type ElementId, type SigilAnalysis, type SigilDoc, type SubInfo } from './types'
import { amplifierInkBonus, coreInkMultiplier, pigmentSamples, subInkMultiplier } from '../ink/pigment'
import type { AmplifierInkBonus, CoreInkBonus } from '../ink/types'
import { regionGeometry } from '../geometry/regions'
import { regionColorBonus, relevantRelations, REGION_COLOR } from '../ink/region-color'
import { allocateConfluences } from '../spatial/confluence'
import { pointKey } from '../spatial/math'
import type { SpatialFusion } from '../spatial/types'

/** Separate from numeric geometry and its fixed quality/certification benchmarks. */
export interface SigilEconomy {
  spatialFusions?:Omit<SpatialFusion,'value'>[]
  spatialComplete?:boolean
  amplifierInk?: AmplifierInkBonus
  output: Record<ElementId, Decimal>
  geometricFour: Decimal
  total: Decimal
}
export type ProductionShape = Pick<SigilAnalysis, 'kind' | 'output' | 'geometricFour' | 'm' | 'T'> & {
  quality: number
  economy?: SigilEconomy
}
interface Body {
  doc: SigilDoc
  analysis: SigilAnalysis; economy: SigilEconomy; identity: string; step: ReferenceStep
  overlap: CoreOverlap
  ink?: CoreInkBonus[]
  children: Map<number, Body | undefined>; transfers: Map<string, Map<ElementId, Decimal>>; structure: boolean
}
const empty = () => Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])) as SigilEconomy['output']

/** Source transport, local structure, outer field, outer inscription. The legacy
 * mode retains the already-earned per-layer field/inscription of older saves. */
export type SubCoupling = 'source' | 'structure' | 'field' | 'inscription' | 'legacy'
export interface SubTransfer { reference: number; power: number; coupling?: SubCoupling }
/** Continuous at Q with derivative 1; p=0 is the historic logarithm and p=1
 * is exact transfer. Apply to the whole vector once, preserving its shares. */
export function transferSub(total: Decimal, { reference, power }: SubTransfer): Decimal {
  const q = new Decimal(reference)
  if (total.lte(q) || power >= 1) return total
  const ratio = total.div(q)
  return q.mul(power <= 0 ? ratio.ln().add(1) : ratio.pow(power).sub(1).div(power).add(1)).min(total)
}

/** Actual delivery from already-solved local geometry. Taxes apply before
 * fusion, inscription and transport; quality/certification remain untouched. */
export function settleEconomy(a: SigilAnalysis, context: AnalyzeContext,
  transfer: SubTransfer = { reference: 100, power: 1 }, outer = true,
  child: (did: number) => (Pick<Body, 'economy'> & { doc?: SigilDoc }) | undefined = () => undefined, paintDoc?: SigilDoc) {
  if (a.spatial) {
    const output=empty(),sources=new Map<string,Decimal>(),sphereGain=1+.1*Math.log2(Math.max(1,a.spatial.symmetry))
    let spatialFusions:SigilEconomy['spatialFusions']=[],spatialComplete=a.spatial.complete
    if(a.spatial.complete) {
      for(const c of a.spatial.cores) {
        let value=new Decimal(c.value).mul(a.eta).mul(sphereGain)
        if(c.planar&&c.planar.geometryValue>0){const actual=context.planarEconomy?.(c.planar.did)?.[c.element];if(actual)value=value.mul(actual).div(c.planar.geometryValue)}
        sources.set(c.id,value);output[c.element]=output[c.element].add(value)
      }
      for(const module of a.spatial.imports??[]) {const actual=context.planarEconomy?.(module.did);if(actual)for(const e of module.elements)output[e]=output[e].add(actual[e].mul(module.scale**2*a.eta*sphereGain))}
      const rates=new Map(a.spatial.cores.map(c=>[c.id,(sources.get(c.id)??new Decimal(0)).mul(context.elementIncome?.[c.element]??1)]))
      const keys=new Map(a.spatial.cores.map(c=>[c.id,`${c.element}:${(c.vertices.length?c.vertices:[c.center]).map(pointKey).sort().join(';')}`]))
      const groups=a.spatial.confluences??a.spatial.fusions.map(f=>({...f,sourceSets:f.sources.map(id=>[id]),key:`${f.product}:${f.spheres.join('|')}`}))
      const allocation=allocateConfluences(groups,rates,keys,context.elementIncome)
      spatialComplete=allocation.complete
      spatialFusions=allocation.fusions.map(({value:_value,...f})=>f)
      if(spatialComplete)for(const f of allocation.fusions)output[f.product]=output[f.product].add(allocation.amount(f))
      else for(const e of ELEMENTS)output[e]=new Decimal(0)
    }
    return { economy: {spatialFusions,spatialComplete,output,total:ELEMENTS.reduce((n,e)=>n.add(output[e]),new Decimal(0)),geometricFour:new Decimal(a.geometricFour)},
      overlap:coreOverlap([]),transfers:new Map<string,Map<ElementId,Decimal>>(),ink:undefined as CoreInkBonus[]|undefined }
  }
  const localIds = context.ink ? new Set(a.features.active.flatMap(s => a.features.aliases?.get(s.id) ?? [s.id])) : undefined
  const doc: SigilDoc = { shapes: localIds ? (paintDoc?.shapes ?? [...(a.features.paint ?? a.features.src).values()]).filter(s => localIds.has(s.id)) : [], nextSeq: 1 }
  const samples = context.ink && a.kind === 'generator' ? pigmentSamples(doc) : []
  const geometry = context.ink?.geometry && doc.shapes.some(s => s.ink?.length) ? regionGeometry(a.features, paintDoc) : undefined
  const overlap = coreOverlap(a.cores.map(c => c.core))
  const taxes = new Map(overlap.cores.flatMap(c => {
    const tax = Decimal.pow(OVERLAP_RETAIN, Math.max(0, c.count - OVERLAP_FREE))
    return c.coreIds.map(id => [id, tax] as const)
  }))
  const global = a.factors?.global ?? 1
  const coupling = transfer.coupling ?? 'legacy'
  const field = coupling === 'legacy' || outer && (coupling === 'field' || coupling === 'inscription')
  const inscribed = coupling === 'legacy' || outer && coupling === 'inscription'
  const settle = (capacity: number) => {
    const output = empty(), imported = empty(), values = new Map<string, number>()
    const transfers = new Map<string, Map<ElementId, Decimal>>()
    const ink: CoreInkBonus[] = []
    const eta = a.load > capacity && a.load > 0 ? (capacity / a.load) ** 2 : 1
    for (const [index, c] of a.cores.entries()) {
      if (c.core.kind === 'sub' && context.localSubLoad) {
        const info = child(c.core.sub!.did)
        if (!info) continue
        const structure = coupling === 'source' ? 1 : c.muls.reduce((v, m) => v * m.mul, 1)
        const shape = a.features.src.get(c.core.shapeIds[0]), phase = shape?.p.inkPhase ?? 0
        const relation = context.ink && info.doc && (phase ? context.ink.opposite : context.ink.similar)
          ? subInkMultiplier(doc, info.doc, c.core.center, c.core.circumR, phase, context.ink.power) : 1
        const factor = c.core.circumR ** 2 * context.tune('core.sub.eff', 1) * structure * (field ? global : 1) * eta * relation
        const scale = info.economy.total.gt(0) ? transferSub(info.economy.total, transfer).div(info.economy.total) : new Decimal(0)
        const value = info.economy.output[c.core.element].mul(scale).mul(factor).mul(taxes.get(c.core.id) ?? 1)
        if (relation > 1 && value.gt(0)) ink.push({ coreId: c.core.id, index: index + 1, element: c.core.element,
          shapeIds: c.core.shapeIds, kind: phase ? 'opposite' : 'similar', multiplier: relation })
        imported[c.core.element] = imported[c.core.element].add(value)
        const id = c.core.shapeIds[0], channels = transfers.get(id) ?? new Map<ElementId, Decimal>()
        channels.set(c.core.element, (channels.get(c.core.element) ?? new Decimal(0)).add(value)); transfers.set(id, channels)
      } else {
        // Retain the historic geometry-delivery fallback of saves whose sub
        // licence is mastered while its economic research is unavailable.
        const color = context.ink && c.core.kind !== 'sub' ? coreInkMultiplier(samples, c.core, context.ink.power) : 1
        const related = geometry && c.core.kind !== 'sub' ? relevantRelations(geometry, c.core) : []
        const topology = geometry && context.ink && related.length ? regionColorBonus(geometry, c.core.element, context.ink,
          [...new Set(related.flatMap(r => r.edges))], related) : undefined
        const value = new Decimal(c.value * (c.core.kind === 'sub' ? 1 : global) * eta * color * (topology?.multiplier ?? 1)).mul(taxes.get(c.core.id) ?? 1)
        if (color > 1 && value.gt(0)) ink.push({ coreId: c.core.id, index: index + 1, element: c.core.element,
          shapeIds: c.core.shapeIds, kind: 'color', multiplier: color })
        if (topology && topology.multiplier > 1 && value.gt(0)) ink.push({ coreId: c.core.id, index: index + 1, element: c.core.element,
          shapeIds: topology.shapeIds, kind: 'geometry', multiplier: topology.multiplier })
        values.set(c.core.id, value.toNumber())
        output[c.core.element] = output[c.core.element].add(value)
      }
    }
    // The current derive rules operate on local geometric cores only; child
    // derived elements arrive through their full Decimal vector above.
    for (const rule of R.rules.all()) if (rule.phase === 'derive' && (rule.tier ?? 1) <= (context.wardTier ?? 1)
      && context.ruleState(rule.id) === 'mastered') {
      for (const hit of rule.derive?.(a.features, context, values) ?? [])
        for (const [e, value] of Object.entries(hit.produce ?? {})) {
          const matching = geometry?.relations.filter(r => r.kind === 'shared' && r.edges.some(i => geometry.edges[i].shapeIds.some(id => hit.highlight.includes(id)))) ?? []
          const harmony = geometry && context.ink && matching.length
            ? regionColorBonus(geometry, e as ElementId, context.ink, [...new Set(matching.flatMap(r => r.edges))], matching).harmony : 0
          const mul = 1 + REGION_COLOR.harmony * (context.ink?.power ?? 0) * harmony
          output[e as ElementId] = output[e as ElementId].add((value ?? 0) * mul)
          if (mul > 1) ink.push({ coreId: `derive:${rule.id}:${e}`, index: 0, element: e as ElementId,
            shapeIds: hit.highlight, kind: 'harmonization', multiplier: mul })
        }
    }
    return { output, imported, transfers, ink }
  }
  const raw = settle(context.capacity), delivered = a.ins ? settle(a.capacity) : raw
  const output = { ...delivered.output }, imported = { ...delivered.imported }
  if (a.ins) for (const house of a.ins.houses) {
    const target = R.houses.get(house.house)?.target
    if (house.applies && target?.kind === 'element') for (const e of target.elements) {
      output[e] = output[e].mul(house.eff)
      if (inscribed) {
        imported[e] = imported[e].mul(house.eff)
        for (const channels of delivered.transfers.values()) if (channels.has(e)) channels.set(e, channels.get(e)!.mul(house.eff))
      }
    }
  }
  for (const e of ELEMENTS) output[e] = output[e].add(imported[e])
  let amplifierInk = context.ink ? amplifierInkBonus(doc, a, context.ink.power) : undefined
  if (geometry && context.ink && a.kind === 'amplifier' && geometry.relations.length && a.m > 1) {
    const gains = ELEMENTS.map(e => regionColorBonus(geometry, e, context.ink!))
    if (gains.some(g => g.multiplier > 1)) {
      amplifierInk ??= { gain: Object.fromEntries(ELEMENTS.map(e => [e, 1])) as AmplifierInkBonus['gain'],
        dose: Object.fromEntries(ELEMENTS.map(e => [e, 0])) as AmplifierInkBonus['dose'], shapeIds: [] }
      ELEMENTS.forEach((e, i) => { amplifierInk!.gain[e] *= gains[i].multiplier })
      amplifierInk.shapeIds = [...new Set([...amplifierInk.shapeIds, ...gains.flatMap(g => g.shapeIds)])]
    }
  }
  const economy: SigilEconomy = { ...(amplifierInk ? { amplifierInk } : {}), output, total: ELEMENTS.reduce((v, e) => v.add(output[e]), new Decimal(0)),
    geometricFour: ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(raw.output[e]).add(raw.imported[e]), new Decimal(0)) }
  return { economy, overlap, transfers: delivered.transfers, ...(delivered.ink.length ? { ink: delivered.ink } : {}) }
}

/** A bounded reference program. Each path spends its own edge budget; memoized
 * bodies preserve all parallel instances without expanding a tree of copies. */
export class EconomicSigils {
  private program: ReferenceProgram<Body>
  private inspections = new WeakMap<Body, SubInspection>()
  constructor(docs: ReferenceDocuments, private ctx: AnalyzeContext,
    readonly depth: number, private cycles: boolean, private transfer: SubTransfer = { reference: 100, power: 1 }) {
    this.program = new ReferenceProgram(docs, depth, cycles, (doc, child, children, outer, step) => this.build(doc, child, children, outer, step))
  }
  updateDocuments(docs: ReferenceDocuments): void { this.program.updateDocuments(docs) }
  evaluate(id: string, draft?: SigilDoc): Body | undefined { return this.program.evaluate(id, draft) }
  inspect(id: string, draft?: SigilDoc): { economy: SigilEconomy; inspection: SubInspection } | undefined {
    const body = this.evaluate(id, draft)
    if (!body) return
    let inspection = this.inspections.get(body)
    if (!inspection) { inspection = inspectSubarray(body, this.depth, this.cycles); this.inspections.set(body, inspection) }
    return { economy: body.economy, inspection }
  }
  private build(doc: SigilDoc, child: (did: number) => Body | undefined, children: Map<number, Body | undefined>, outer: boolean, step: ReferenceStep): Body {
    const sub = (did: number): SubInfo | null => {
      const body = child(did)
      return body ? subInfoFromAnalysis(body.analysis) : null
    }
    const context: AnalyzeContext = { ...this.ctx, localSubLoad: true, sub,
      subLoad: did => child(did)?.analysis.load ?? 0,
      subIdentity: did => child(did)?.identity ?? `missing:${did}`,
      subSymmetry: did => child(did)?.analysis.features.geometry?.order ?? 1 }
    const a = analyze(doc, context, { namedFilter: () => false })
    const settled = settleEconomy(a, context, this.transfer, outer, child, doc)
    const signature = contentKey(doc, did => child(did)?.identity ?? `missing:${did}`,
      did => child(did)?.analysis.features.geometry?.order ?? 1)
    const identity = this.program.intern(signature)
    a.features.ctx = resolvedContext(context, children)
    return { doc, analysis: a, ...settled, identity, step, children, structure: this.transfer.coupling !== 'source' }
  }
}
