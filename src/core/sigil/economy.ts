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
import type { ConfluenceGroup } from '../spatial/confluence'
import { spatialPaint } from '../paint/spatial'
import type { SpatialFusion } from '../spatial/types'
import { planarPaint } from '../paint/planar'
import { amplifierPaint } from '../paint/amplifier'
import { measurePaint } from '../paint/geometry'
import { correspondingCoverage } from '../paint/profile'
import { appendPaintLines, paintCaps, paintCoefficient, trackPaintQuota, type PaintContext, type PaintResult } from '../paint/types'
import { planarPaintQuota } from '../paint/quota'

/** Separate from numeric geometry and its fixed quality/certification benchmarks. */
export interface SigilEconomy {
  paint?: PaintResult
  /** Actual local fusion contributions, transported with their source provenance. */
  planarConfluences?: { product: ElementId; sources: string[]; domains: string[]; value: string; paintGain?: number }[]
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
  sourceValues:Map<string,{element:ElementId;value:Decimal}>
  placed?:Map<string,Body>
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
  child: (did: number, reference?: string) => (Pick<Body, 'economy'> & { doc?: SigilDoc }) | undefined = () => undefined, paintDoc?: SigilDoc):
  {economy:SigilEconomy;overlap:CoreOverlap;transfers:Map<string,Map<ElementId,Decimal>>;sourceValues:Map<string,{element:ElementId;value:Decimal}>;ink?:CoreInkBonus[]} {
  if (a.spatial) {
    const coating=context.paintSpatial??(paintDoc&&context.paint?spatialPaint(a,context,[{owner:'',doc:paintDoc,pose:{}}],context.paintDocument??(()=>undefined),context.paintDepth):undefined)
    const output=empty(),sources=new Map<string,Decimal>(),sphereGain=1+.1*Math.log2(Math.max(1,a.spatial.symmetry))
    const modules = new Map((a.spatial.planarModules ?? []).map(m => [m.owner, { ...m, detail: coating?.module(m.owner)??context.planarDetails?.(m.did) }]))
    const moduleFor = (id:string) => [...modules.values()].filter(m=>id.startsWith(m.owner+'/')).sort((a,b)=>b.owner.length-a.owner.length)[0]
    const localProducts = new Map<string, Set<ElementId>>([...modules].map(([id,m])=>[id,new Set(m.detail?.planarConfluences?.map(f=>f.product)??[])]))
    let spatialFusions:SigilEconomy['spatialFusions']=[],spatialComplete=a.spatial.complete
    if(a.spatial.complete) {
      for(const c of a.spatial.cores) {
        let value=new Decimal(c.value).mul(a.eta).mul(sphereGain)
        if(c.solid)value=value.mul(context.tune('space.solid.mul',1))
        const module=moduleFor(c.id)
        if(c.planar&&c.planar.geometryValue>0){const source=coating?.sourceValue(c.id)??(module?context.planarSource?.(module.did,c.id.slice(module.owner.length+1)):undefined)
          if(source&&module)value=new Decimal(source.value).mul(module.scale**2*module.factor*a.eta*sphereGain)
          else {const actual=module?.detail?.output[c.element]??context.planarEconomy?.(c.planar.did)?.[c.element];if(actual)value=value.mul(actual).div(c.planar.geometryValue)
          if(coating&&module){const same=a.spatial.cores.filter(k=>k.element===c.element&&moduleFor(k.id)?.owner===module.owner)
            const plain=same.reduce((n,k)=>n+k.value,0),weighted=same.reduce((n,k)=>n+k.value*coating.localSource(k.id),0)
            if(weighted>0)value=value.mul(coating.localSource(c.id)*plain/weighted)}}
        }
        if(coating)value=value.mul(coating.sourceGain(c.id)/coating.localSource(c.id)).mul(c.planar?1:1+coating.referenceGain(c.id))
        sources.set(c.id,value);output[c.element]=output[c.element].add(value)
      }
      for(const module of a.spatial.imports??[]) {const actual=context.planarEconomy?.(module.did);if(actual)for(const e of module.elements){
        if([...modules.values()].some(m=>m.did===module.did&&localProducts.get(m.owner)?.has(e)))continue
        output[e]=output[e].add(actual[e].mul(module.scale**2*a.eta*sphereGain))}}
      const rates=new Map(a.spatial.cores.map(c=>[c.id,(sources.get(c.id)??new Decimal(0)).mul(context.elementIncome?.[c.element]??1)]))
      const keys=new Map(a.spatial.cores.map(c=>[c.id,`${c.element}:${(c.vertices.length?c.vertices:[c.center]).map(pointKey).sort().join(';')}`]))
      const groups:ConfluenceGroup[]=a.spatial.baseOnly?[]:[...(a.spatial.confluences??a.spatial.fusions.map(f=>({...f,sourceSets:f.sources.map(id=>[id]),key:`${f.product}:${f.spheres.join('|')}`})))]
      if(!a.spatial.baseOnly)for(const module of modules.values())for(const f of module.detail?.planarConfluences??[]){
        const ids=f.sources.map(id=>module.owner+'/'+id),sourceSets=ids.map(id=>a.spatial!.cores.filter(c=>c.id===id||c.aliases?.includes(id)).map(c=>c.id))
        if(sourceSets.some(xs=>!xs.length)||new Set(sourceSets.flat()).size!==sourceSets.length)continue
        const value=new Decimal(f.value).mul(module.scale**2*module.factor*a.eta*sphereGain)
        groups.push({route:'planar',product:f.product,spheres:f.domains.map(id=>module.owner+'/'+id),points:[],angle:1,
          sourceSets,key:'planar:'+f.product+':'+ids.map(id=>keys.get(id)??id).sort().join('|'),fixedValue:value.toString()})
      }
      const allocation=allocateConfluences(groups,rates,keys,context.elementIncome,coating?(group,ids)=>coating.fusionGain(group,ids):undefined,coating?(group,id)=>coating.sourceRateMultiplier(group,id):undefined)
      for(const f of allocation.fusions){const group=groups.find(g=>g.product===f.product&&g.spheres.join('|')===f.spheres.join('|')&&g.route===f.route);if(group)coating?.fusionGain(group,f.sources,true)}
      spatialComplete=allocation.complete&&coating?.result.complete!==false
      spatialFusions=allocation.fusions.map(({value:_value,...f})=>f)
      if(spatialComplete)for(const f of allocation.fusions)output[f.product]=output[f.product].add(allocation.amount(f))
      else for(const e of ELEMENTS)output[e]=new Decimal(0)
    }
    if(coating)appendPaintLines(coating.result,[])
    return { economy: {spatialFusions,spatialComplete,...(coating?{paint:coating.result}:{}),output,total:ELEMENTS.reduce((n,e)=>n.add(output[e]),new Decimal(0)),geometricFour:new Decimal(a.geometricFour)},
      overlap:coreOverlap([]),transfers:new Map<string,Map<ElementId,Decimal>>(),sourceValues:new Map<string,{element:ElementId;value:Decimal}>(),ink:undefined as CoreInkBonus[]|undefined }
  }
  const coatingDoc = paintDoc ?? { shapes: [...a.features.src.values()], nextSeq: 1 }
  if(context.paint?.mode==='planar'&&!context.paintRuntime){
    const ctx=context.paint,measure=measurePaint(coatingDoc,undefined,10,3,true)
    const plain=settleEconomy(a,{...context,paint:undefined},transfer,outer,child,paintDoc)
    const session=(used:number,dilution:number)=>planarPaint(a,coatingDoc,ctx,used,dilution,context.elementIncome,plain.sourceValues,measure.regionsComplete!==false)
    const raw=settleEconomy(a,{...context,paintRuntime:session(0,1)},transfer,outer,child,paintDoc)
    if(measure.regionsComplete===false||raw.economy.paint?.regionsComplete===false)
      return {...plain,economy:{...plain.economy,paint:{...raw.economy.paint!,regionsComplete:false}}}
    const quota=planarPaintQuota(raw.economy.paint!),dilution=quota.used>0?Math.min(1,ctx.budget/quota.used):1
    const result=dilution<1?settleEconomy(a,{...context,paintRuntime:session(quota.used,dilution)},transfer,outer,child,paintDoc):raw
    result.economy.paint={...result.economy.paint!,...quota,quotaScores:raw.economy.paint!.quotaScores,dilution,complete:measure.complete&&result.economy.paint!.complete}
    if(!result.economy.paint.complete){result.economy.output=empty();result.economy.total=new Decimal(0)}
    return result
  }
  const measure = context.paint && !context.paintRuntime ? measurePaint(coatingDoc,undefined,10,3,context.paint.mode==='planar'||context.paint.laws.includes('coreRegion')) : undefined
  const coating = context.paintRuntime ?? (context.paint && measure ? planarPaint(a, coatingDoc, context.paint,
    measure.used, measure.regionsComplete===false?0:measure.used > 0 ? Math.min(1, context.paint.budget / measure.used) : 1, context.elementIncome,
    settleEconomy(a,{...context,paint:undefined},transfer,outer,child,paintDoc).sourceValues,measure.regionsComplete!==false) : undefined)
  const dyeContext: AnalyzeContext = coating ? { ...context, paintFusionGain: (sources, domains, e) => coating.fusionGain(sources, domains, e) } : context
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
    const confluences: NonNullable<SigilEconomy['planarConfluences']> = []
    const sourceValues=new Map<string,{element:ElementId;value:Decimal}>()
    const eta = a.load > capacity && a.load > 0 ? (capacity / a.load) ** 2 : 1
    for (const [index, c] of a.cores.entries()) {
      if (c.core.kind === 'sub' && context.localSubLoad) {
        const info = child(c.core.sub!.did, c.core.shapeIds[0])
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
        for (const f of info.economy.planarConfluences ?? []) if (f.product === c.core.element) confluences.push({
          ...f, sources: f.sources.map(source => c.core.shapeIds[0] + '/' + source), domains: f.domains.map(source => c.core.shapeIds[0] + '/' + source),
          value: new Decimal(f.value).mul(scale).mul(factor).mul(taxes.get(c.core.id) ?? 1).toString(),
        })
        const id = c.core.shapeIds[0], channels = transfers.get(id) ?? new Map<ElementId, Decimal>()
        channels.set(c.core.element, (channels.get(c.core.element) ?? new Decimal(0)).add(value)); transfers.set(id, channels)
      } else {
        // Retain the historic geometry-delivery fallback of saves whose sub
        // licence is mastered while its economic research is unavailable.
        const color = context.ink && c.core.kind !== 'sub' ? coreInkMultiplier(samples, c.core, context.ink.power) : 1
        const related = geometry && c.core.kind !== 'sub' ? relevantRelations(geometry, c.core) : []
        const topology = geometry && context.ink && related.length ? regionColorBonus(geometry, c.core.element, context.ink,
          [...new Set(related.flatMap(r => r.edges))], related) : undefined
        const value = new Decimal(c.value * (c.core.kind === 'sub' ? 1 : global) * eta * color * (topology?.multiplier ?? 1))
          .mul(coating?.sourceGain(c.core.id) ?? 1).mul(taxes.get(c.core.id) ?? 1)
        if (color > 1 && value.gt(0)) ink.push({ coreId: c.core.id, index: index + 1, element: c.core.element,
          shapeIds: c.core.shapeIds, kind: 'color', multiplier: color })
        if (topology && topology.multiplier > 1 && value.gt(0)) ink.push({ coreId: c.core.id, index: index + 1, element: c.core.element,
          shapeIds: topology.shapeIds, kind: 'geometry', multiplier: topology.multiplier })
        values.set(c.core.id, value.toNumber())
        if(c.core.kind!=='sub')sourceValues.set(c.core.id,{element:c.core.element,value:value.mul(1+(context.paintRuntime?.inherited?.[c.core.element]??0))})
        output[c.core.element] = output[c.core.element].add(value.mul(1 + (context.paintRuntime?.inherited?.[c.core.element] ?? 0)))
      }
    }
    // The current derive rules operate on local geometric cores only; child
    // derived elements arrive through their full Decimal vector above.
    for (const rule of R.rules.all()) if (rule.phase === 'derive' && (rule.tier ?? 1) <= (context.wardTier ?? 1)
      && context.ruleState(rule.id) === 'mastered') {
      for (const hit of rule.derive?.(a.features, dyeContext, values) ?? [])
        for (const [e, value] of Object.entries(hit.produce ?? {})) {
          const paintGain = coating && hit.sourceIds && hit.domainIds ? coating.fusionGain(hit.sourceIds, hit.domainIds, e as ElementId, true) : 1
          const matching = geometry?.relations.filter(r => r.kind === 'shared' && r.edges.some(i => geometry.edges[i].shapeIds.some(id => hit.highlight.includes(id)))) ?? []
          const harmony = geometry && context.ink && matching.length
            ? regionColorBonus(geometry, e as ElementId, context.ink, [...new Set(matching.flatMap(r => r.edges))], matching).harmony : 0
          const mul = 1 + REGION_COLOR.harmony * (context.ink?.power ?? 0) * harmony
          output[e as ElementId] = output[e as ElementId].add((value ?? 0) * mul * (1 + (context.paintRuntime?.inherited?.[e as ElementId] ?? 0)))
          if (hit.sourceIds && hit.domainIds) confluences.push({ product: e as ElementId, sources: hit.sourceIds, domains: hit.domainIds,
            value: new Decimal(value ?? 0).mul(mul).mul(1 + (context.paintRuntime?.inherited?.[e as ElementId] ?? 0)).toString(), paintGain })
          if (mul > 1) ink.push({ coreId: `derive:${rule.id}:${e}`, index: 0, element: e as ElementId,
            shapeIds: hit.highlight, kind: 'harmonization', multiplier: mul })
        }
    }
    return { output, imported, transfers, ink, confluences,sourceValues }
  }
  const raw = settle(context.capacity), delivered = a.ins ? settle(a.capacity) : raw
  const output = { ...delivered.output }, imported = { ...delivered.imported }
  if (a.ins) for (const house of a.ins.houses) {
    const target = R.houses.get(house.house)?.target
    if (house.applies && target?.kind === 'element') for (const e of target.elements) {
      output[e] = output[e].mul(house.eff)
      for(const source of delivered.sourceValues.values())if(source.element===e)source.value=source.value.mul(house.eff)
      if (inscribed) {
        imported[e] = imported[e].mul(house.eff)
        for (const channels of delivered.transfers.values()) if (channels.has(e)) channels.set(e, channels.get(e)!.mul(house.eff))
      }
      for (const f of delivered.confluences) if (f.product === e && (!f.sources[0].includes('/') || inscribed)) f.value = new Decimal(f.value).mul(house.eff).toString()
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
    ...(coating ? { paint: context.paint ? amplifierPaint(a, coatingDoc, context.paint,
      { ...coating.result, complete: coating.result.complete && measure?.complete !== false }) : coating.result } : {}),
    ...(delivered.confluences.length ? { planarConfluences: delivered.confluences } : {}),
    geometricFour: coating ? new Decimal(a.geometricFour) : ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(raw.output[e]).add(raw.imported[e]), new Decimal(0)) }
  if (economy.paint?.complete === false) { for (const e of ELEMENTS) economy.output[e] = new Decimal(0); economy.total = new Decimal(0) }
  if (economy.paint) appendPaintLines(economy.paint, [])
  return { economy, overlap, transfers: delivered.transfers,sourceValues:delivered.sourceValues, ...(delivered.ink.length ? { ink: delivered.ink } : {}) }
}

/** A bounded reference program. Each path spends its own edge budget; memoized
 * bodies preserve all parallel instances without expanding a tree of copies. */
export class EconomicSigils {
  private program: ReferenceProgram<Body>
  private inspections = new WeakMap<Body, SubInspection>()
  private documents: ReferenceDocuments
  private colored = new WeakMap<Body, Map<string, Body>>()
  constructor(docs: ReferenceDocuments, private ctx: AnalyzeContext,
    readonly depth: number, private cycles: boolean, private transfer: SubTransfer = { reference: 100, power: 1 }) {
    this.documents = docs
    this.program = new ReferenceProgram(docs, depth, cycles, (doc, child, children, outer, step) => this.build(doc, child, children, outer, step))
  }
  updateDocuments(docs: ReferenceDocuments): void { this.documents = docs; this.program.updateDocuments(docs) }
  evaluate(id: string, draft?: SigilDoc): Body | undefined {
    const body = this.program.evaluate(id, draft)
    if (!body || !this.ctx.paint) return body
    const lookup = (did: number) => `d${did}` === id && draft ? draft : this.documents[`d${did}`]?.doc
    const measure = measurePaint(body.doc, lookup, this.depth,3,this.ctx.paint.mode==='planar')
    if (measure.complete && measure.used === 0) return this.uncoloredBody(body)
    if(measure.regionsComplete===false){
      const plain=this.uncoloredBody(body)
      return {...plain,economy:{...plain.economy,paint:{...plain.economy.paint!,regionsComplete:false}}}
    }
    if(this.ctx.paint.mode==='planar'){
      const raw=this.paintBody(body,1,0,{})
      if(raw.economy.paint?.regionsComplete===false){
        const plain=this.uncoloredBody(body)
        return {...plain,economy:{...plain.economy,paint:{...plain.economy.paint!,regionsComplete:false}}}
      }
      const quota=planarPaintQuota(raw.economy.paint!),dilution=quota.used>0?Math.min(1,this.ctx.paint.budget/quota.used):1
      const painted=dilution<1?this.paintBody(body,dilution,quota.used,{}):raw
      return {...painted,economy:{...painted.economy,...(!measure.complete?{output:empty(),total:new Decimal(0)}:{}),
        paint:{...painted.economy.paint!,...quota,quotaScores:raw.economy.paint!.quotaScores,dilution,complete:measure.complete&&painted.economy.paint!.complete}}}
    }
    const dilution = measure.used > 0 ? Math.min(1, this.ctx.paint.budget / measure.used) : 1
    const painted = this.paintBody(body, dilution, measure.used, {})
    if (measure.complete) return painted
    return { ...painted, economy: { ...painted.economy, output: empty(), total: new Decimal(0),
      paint: { ...painted.economy.paint!, complete: false } } }
  }
  evaluateUnpainted(id: string, draft?: SigilDoc): Body | undefined { return this.program.evaluate(id, draft) }
  sourceValue(id:string,source:string,budget?:{dilution:number;used:number;inherited?:Partial<Record<ElementId,number>>;spatial?:boolean}):{element:ElementId;value:string}|undefined {
    const body=budget?this.evaluateInPaintBudget(id,budget.dilution,budget.used,budget.inherited,budget.spatial):this.evaluateUnpainted(id)
    const read=(body:Body,path:string):{element:ElementId;value:Decimal}|undefined=>{
      const local=body.sourceValues.get(path);if(local)return local
      const ref=body.doc.shapes.find(s=>s.prim==='sub'&&path.startsWith(s.id+'/')),child=ref&&(body.placed?.get(ref.id)??body.children.get(ref.p.did))
      if(!ref||!child)return
      const value=read(child,path.slice(ref.id.length+1));if(!value)return
      const total=child.economy.output[value.element],transmitted=body.transfers.get(ref.id)?.get(value.element)??new Decimal(0)
      return {element:value.element,value:total.gt(0)?value.value.mul(transmitted).div(total):new Decimal(0)}
    }
    const value=body&&read(body,source)
    return value&&{element:value.element,value:value.value.toString()}
  }
  evaluateInPaintBudget(id: string, dilution: number, used: number, inherited: Partial<Record<ElementId, number>> = {}, spatial=false): Body | undefined {
    const body = this.program.evaluate(id)
    const ctx=spatial?this.ctx.spatialCoating:this.ctx.paint
    return body && ctx ? used === 0 ? this.uncoloredBody(body,ctx) : this.paintBody(body, dilution, used, inherited,ctx) : body
  }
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
    const settled = settleEconomy(a, { ...context, paint: undefined }, this.transfer, outer, child, doc)
    const signature = contentKey(doc, did => child(did)?.identity ?? `missing:${did}`,
      did => child(did)?.analysis.features.geometry?.order ?? 1)
    const identity = this.program.intern(signature)
    a.features.ctx = resolvedContext(context, children)
    return { doc, analysis: a, ...settled, identity, step, children, structure: this.transfer.coupling !== 'source' }
  }
  private uncoloredBody(body:Body,ctx=this.ctx.paint!):Body {
    const key='empty:'+(ctx.mode??'spatial')
    const rows=this.colored.get(body)??new Map<string,Body>(),old=rows.get(key);if(old)return old
    const result:Body={...body,economy:{...body.economy,paint:{version:1,complete:true,used:0,budget:ctx.budget,dilution:1,lines:[],source:{},fusion:{}}}}
    rows.set(key,result);this.colored.set(body,rows);return result
  }
  private paintBody(body: Body, dilution: number, used: number, inherited: Partial<Record<ElementId, number>>, ctx:PaintContext=this.ctx.paint!): Body {
    const key = JSON.stringify([ctx.mode??'spatial',dilution, used, inherited]), rows = this.colored.get(body) ?? new Map<string, Body>(), old = rows.get(key)
    if (old) return old
    const coating = planarPaint(body.analysis, body.doc, ctx, used, dilution, this.ctx.elementIncome,body.sourceValues)
    const placed = new Map<string, Body>(), children = new Map<number, Body | undefined>()
    for (const core of body.analysis.cores) if (core.core.kind === 'sub') {
      const id = core.core.shapeIds[0], s = body.doc.shapes.find(s => s.id === id), child = body.children.get(core.core.sub!.did)
      // One reference can contribute several element cores. Settle and expose
      // its complete color evidence once, independently of channel count.
      if (!s || !child || placed.has(id)) continue
      const next = { ...inherited }
      for (const e of ctx.colors) {
        if(ctx.mode==='planar'&&!child.economy.output[e].gt(0))continue
        const score = (correspondingCoverage(s.paint, child.doc.paint?.bands, e, s.p.rot ?? 0, s.p.w===-1) * dilution) ** 2
        const gain = ctx.laws.includes('reference') ? Math.min(paintCaps(ctx)[2], paintCoefficient(ctx, 'reference') * score) : 0
        if (score > 0) {
          const line={ law: 'reference' as const, score, gain, active: ctx.laws.includes('reference'), ids: [id], element: e }
          coating.result.lines.push(line);trackPaintQuota(coating.result,[line])
        }
        next[e] = Math.max(next[e] ?? 0, gain)
      }
      const result = this.paintBody(child, dilution, used, next,ctx)
      placed.set(id, result); if (!children.has(s.p.did)) children.set(s.p.did, result)
      const childLines = result.economy.paint?.lines ?? []
      appendPaintLines(coating.result, childLines.map(l => ({ ...l, ids: [id, ...l.ids.map(x => id + '/' + x)] })), result.economy.paint?.linesTruncated)
      if(coating.result.quotaScores)for(const [law,score]of Object.entries(result.economy.paint?.quotaScores??{})){
        const key=law as keyof typeof coating.result.quotaScores
        coating.result.quotaScores[key]=Math.max(coating.result.quotaScores[key]??0,score!)
      }
      for (const [source, gain] of Object.entries(result.economy.paint?.source ?? {})) coating.result.source[id + '/' + source] = gain
      for (const [fusion, gain] of Object.entries(result.economy.paint?.fusion ?? {})) coating.result.fusion[id + '/' + fusion] = gain
      for(const [source,scores]of Object.entries(result.economy.paint?.scores??{}))coating.result.scores![id+'/'+source]=scores
      coating.result.complete &&= result.economy.paint?.complete !== false
      if(result.economy.paint?.regionsComplete===false)coating.result.regionsComplete=false
    }
    const child = (did: number, reference?: string) => reference ? placed.get(reference) : children.get(did)
    const context: AnalyzeContext = { ...this.ctx, paint:ctx, paintRuntime: { ...coating, inherited }, localSubLoad: true,
      subLoad: did => body.children.get(did)?.analysis.load ?? 0 }
    const settled = settleEconomy(body.analysis, context, this.transfer, body.step.remaining === this.depth, child, body.doc)
    settled.economy.geometricFour = body.economy.geometricFour
    const result = { ...body, ...settled, children,placed }
    rows.set(key, result); this.colored.set(body, rows)
    return result
  }
}
