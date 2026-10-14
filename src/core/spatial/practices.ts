import { noticeSpatial } from './exploration'
import Decimal from 'break_eternity.js'
import type { Game } from '../economy/game'
import type { DimensionPractice } from './chapter'
import { WORLD_BIRTH_SECONDS, WORLD_SURPLUS } from './worldBalance'
import { spatialDependencies } from './ops'
import { isSpatial, type SpatialCore } from './types'
import { CONTACT_EPS, cross3, dot3, len3, sub3, unit3 } from './math'
import { geometryDoc } from '../sigil/ops'
import type { SigilDoc } from '../sigil/types'
import { TERNARY_ELEMENTS } from '../sigil/types'

const planeNormal = (core: SpatialCore) => {
  const o = core.vertices[0]
  if (!o) return undefined
  const a = core.vertices.find(p => len3(sub3(p, o)) > CONTACT_EPS)
  const b = a && core.vertices.find(p => len3(cross3(sub3(a, o), sub3(p, o))) > CONTACT_EPS)
  return b ? unit3(cross3(sub3(a!, o), sub3(b, o))) : undefined
}
const earned = (g: Game, id: DimensionPractice) => g.state.dimensionProgress.practices[id] !== undefined
function record(g: Game, id: DimensionPractice) {
  if (earned(g, id)) return
  g.state.dimensionProgress.practices = { ...g.state.dimensionProgress.practices, [id]: g.state.life.playTime }
  g.state.flags['dimension.practice.' + id] = 1
  g.bus.emit('change', undefined)
}

/** This is called after real production only; previews and cached display reads cannot award practices. */
export function settleDimensionProgress(g: Game, seconds: number): void {
  if (!(seconds > 0) || !g.hasResearch('r.dimension.entry')) return
  const w = g.worldAnalysis(), flow = g.peekFlow()
  if(!flow)return
  const local = g.state.blueprint.nodes.flatMap(n=>{
    if(n.type!=='sigil'||!n.design||g.state.spatialWorld.placements.some(p=>p.node===n.id)||!flow.nodes.get(n.id)?.active||!Object.values(flow.nodes.get(n.id)?.out??{}).some(f=>g.flowTotalD(f).gt(0)))return []
    const a=g.peekGeometryAnalysis(n.design),production=g.peekProductionShape(n.design)
    if(!a?.spatial?.complete||production?.economy?.spatialComplete===false)return []
    return [{...a,spatial:{...a.spatial,fusions:(production?.economy?.spatialFusions??[]).map(f=>({...f,value:0}))}}]
  })
  if(w?.complete&&!g.state.dimensionProgress.firstDeployment&&[...w.members.keys()].some(id=>Object.values(flow.nodes.get(id)?.out??{}).some(f=>g.flowTotalD(f).gt(0))))g.state.dimensionProgress.firstDeployment={at:g.state.life.playTime,members:w.active.length,objects:w.analysis.shapesTotal}
  const analyses=w?.complete?[w.analysis,...local]:local
  if(!analyses.length)return
  const producing = new Set([...(w?.members??[])].filter(([id]) => Object.values(flow.nodes.get(id)?.out ?? {}).some(f => g.flowTotalD(f).gt(0))).map(([id]) => id))
  const cores=analyses.flatMap(a=>a.spatial!.cores.filter(c=>c.value>0&&(!c.deployment||producing.has(c.deployment))))
  // New entrants prove the full deployment loop; already-paid later licences may recover old facts.
  const firstCores=g.hasResearch('r.dimension.spheres')||g.hasResearch('r.dimension.solids')?cores:cores.filter(c=>!!c.deployment&&producing.has(c.deployment))
  const normals=firstCores.filter(c=>c.planar).map(planeNormal).filter(n=>n!==undefined)
  if(normals.some((n,i)=>normals.slice(i+1).some(m=>Math.abs(dot3(n,m))<1-CONTACT_EPS))||firstCores.some(c=>c.solid))record(g,'orientation')
  if(analyses.some(a=>a.spatial!.fusions.some(f=>f.route==='geometric'&&f.sources.length===2)))record(g,'binary')
  const inspected=g.state.dimensionProgress.guideDone
  if(g.hasResearch('r.dimension.binary')&&g.rate('fireWind').gt(0)&&g.rate('earthWater').gt(0)&&inspected.includes('routes'))record(g,'supply')
  if(analyses.some(a=>a.spatial!.cores.some(c=>c.value>0&&c.solid)&&a.lines.some(l=>l.active&&['st.space.insphere','st.space.circumsphere'].includes(l.rule))))record(g,'solid')
  if(g.hasResearch('r.dimension.ternary')&&TERNARY_ELEMENTS.filter(e=>g.rate(e).gt(0)).length>=2&&inspected.includes('competition'))record(g,'ternary')
  for(const a of analyses)g.notice(a)
  if(!w?.complete)return
  noticeSpatial(g,w.analysis,w.support.length&&w.nonCoplanar?['support']:[])
  const world = g.state.spatialWorld, core = world.core ? flow.nodes.get(world.core) : undefined
  const key = worldRunKey(g)
  if (world.run.key !== key) world.run = { key, seconds: 0 }
  const valid = g.hasResearch('r.dimension.worldCore') && core?.active && Number(core.info.externalOpen) === 0
    && Number(core.info.ratio) >= 1-1e-9 && new Decimal(core.info.cover ?? 0).gte(1 + WORLD_SURPLUS)
    && w.nonCoplanar && w.crossBenefit
  if (!valid || earned(g, 'world')) return
  world.run.seconds = Math.min(WORLD_BIRTH_SECONDS, world.run.seconds + seconds)
  if (world.run.seconds < WORLD_BIRTH_SECONDS) return
  world.run.finishedAt = g.state.life.playTime
  record(g, 'world'); g.state.flags['dimension.ending'] = 1
  captureWorldEnding(g)
  g.bus.emit('dimension:ending', { at: g.state.life.playTime })
}

const meanings=new WeakMap<SigilDoc,string>()
function meaning(doc:SigilDoc):string {
  let key=meanings.get(doc);if(key)return key
  const text=JSON.stringify(isSpatial(doc)?geometryDoc(doc):doc,(name,value)=>name==='name'||name==='ink'?undefined:value)
  // Four independent 32-bit lanes keep large saved dependency graphs out of the run receipt.
  const h=[2166136261,2246822519,3266489917,668265263],p=[16777619,2246822519,3266489917,374761393]
  for(let i=0;i<text.length;i++)for(let j=0;j<4;j++)h[j]=Math.imul(h[j]^text.charCodeAt(i),p[j])
  key=text.length+':'+h.map(x=>(x>>>0).toString(16).padStart(8,'0')).join('');meanings.set(doc,key);return key
}
function dependencies(g:Game,doc:SigilDoc):string {
  const seen=new Set<number>(),rows:string[]=[],queue=[doc]
  while(queue.length){const body=queue.pop()!,ids=isSpatial(body)?spatialDependencies(body):body.shapes.filter(s=>s.prim==='sub').map(s=>s.p.did)
    for(const did of ids){if(seen.has(did))continue;seen.add(did);const child=g.state.designs['d'+did]?.doc;rows.push(did+':'+(child?meaning(child):'missing'));if(child)queue.push(child)}
  }return rows.sort().join('|')
}
/** Camera, names, budgets and income upgrades do not change a deployed structure. */
export function worldRunKey(g: Game): string {
  const w = g.state.spatialWorld, bp = g.state.blueprint, related = new Set<string>()
  const visit = (id: string) => { if (related.has(id)) return; related.add(id); for (const l of bp.links) if (l.to === id) visit(l.from) }
  if (w.core) visit(w.core)
  return JSON.stringify([w.revision, w.placements.map(p => {
    const n = bp.nodes.find(n => n.id === p.node), d = n?.design && g.state.designs[n.design]
    return [p, d && [d.id, meaning(d.doc), dependencies(g,d.doc)]]
  }), bp.nodes.filter(n => related.has(n.id)).map(n => [n.id, n.type, n.design, n.cfg]), bp.links.filter(l => related.has(l.to))])
}
function captureWorldEnding(g: Game) {
  if (g.state.worldEnding) return
  const ids = new Set<string>(), queue = g.state.blueprint.nodes.flatMap(n => n.design ? [n.design] : [])
  while (queue.length) {
    const id = queue.pop()!
    if (ids.has(id)) continue
    ids.add(id); const d = g.state.designs[id]
    if (!d) continue
    const children = isSpatial(d.doc) ? spatialDependencies(d.doc) : d.doc.shapes.filter(s => s.prim === 'sub').map(s => s.p.did)
    for (const child of children) queue.push('d' + child)
  }
  g.state.worldEnding = JSON.parse(JSON.stringify({ at: g.state.life.playTime, active:g.worldAnalysis()?.active, layout: g.state.spatialWorld, blueprint: g.state.blueprint,
    designs: Object.fromEntries([...ids].flatMap(id => { const d = g.state.designs[id]; return d ? [[id, { id, name: d.name, doc: d.doc }]] : [] })) }))
}
