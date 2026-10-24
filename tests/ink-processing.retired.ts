import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R, defineNodeType } from '../src/core/registry'
import { zeroFlow, compact } from '../src/core/graph/types'
import { analyzeProcessing, PROCESSING_METHODS } from '../src/core/ink/processing'
import { emptyDoc, type SigilDoc } from '../src/core/sigil/types'
import type { InkId } from '../src/core/ink/types'
import { addShape } from '../src/core/sigil/ops'
import { paintInterval } from '../src/core/ink/pigment'
import { regionGeometry } from '../src/core/geometry/regions'
import { DOMAIN_LIMITS } from '../src/core/geometry/work-domains'
import { regionColorBonus } from '../src/core/ink/region-color'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { settleEconomy } from '../src/core/sigil/economy'
import { queueInk } from '../src/core/ink/production'
import { serialize, deserialize } from '../src/core/save/save'
import { processingExamples } from './fixtures/processingExamples'
import { transformCurved } from '../tools/design/processing-curved'
import { processingPreparations } from '../src/core/ink/production'
import { computeBlueprintPreview } from '../src/ui/blueprint/blueprintPreview'
import { ShellPreviewEngine } from '../src/ui/shell/shellPreview'
import { prepareOnlineCaches, releaseOnlineCaches } from '../src/ui/shell/shellPreviewClient'
interface Reference {id:string;doc:SigilDoc;recipe:InkId;E:number;Y:number;kind:string}
const references=(JSON.parse(readFileSync(new URL('../docs/reviews/2026-10-11/processing-methods/results.json',import.meta.url),'utf8')).rows as Reference[])
  .map(r=>({...r,doc:r.kind==='processing'?{...r.doc,purpose:'processing' as const}:r.doc}))
const drawing=(id:string)=>references.find(r=>r.id===id)!.doc
const ctx=defaultContext({capacity:355,precision:0,symCap:20,junctionCap:20,ink:{coverage:.1,power:1,similar:true,opposite:true,geometry:true,processingStage:6,processingMethods:4}})
const inspect=(doc:SigilDoc)=>regionGeometry(analyze(doc,ctx,{namedFilter:()=>false}).features)
const close=(a:Decimal,b:Decimal)=>expect(a.sub(b).abs().div(b.abs().max(1)).toNumber()).toBeLessThan(1e-8)
defineNodeType({id:'test-processing-feed',nameKey:'node.sigil',descKey:'node.sigil.desc',icon:'sigil',usesSlot:false,unlock:null,
 ports:()=>[{id:'out',dir:'out'}],solve:(node,_input,env)=>({out:{out:{...zeroFlow(),[node.cfg?.steam?'steam':'fire']:compact(Decimal.pow(10,node.cfg?.exponent??273).div(env.unit))}},produce:{},info:{}})})
function setup(){
 const g=new Game();g.state.flags['ink.0']=1;g.state.ward=6
 g.state.inkWorld={version:1,enteredAt:0,sourceId:'d0',sourceDoc:emptyDoc(),usage:{capacity:355,precision:.00001,symCap:20,junctionCap:20,ward:6,subDepth:10}}
 g.state.research=R.research.all().filter(r=>!r.disabled).map(r=>r.id)
 g.state.familiars=Object.fromEntries(R.familiars.all().map(f=>[f.id,false]))
 for(const id of Object.keys(g.state.res))g.state.res[id]=new Decimal(id.startsWith('ink.')?100000:'1e500')
 for(const r of R.rules.all())g.state.rules[r.id]='mastered'
 g.invalidate();return g
}
function device(g:Game,mixer=false){
 const id=g.addNode(mixer?'ink-mixer':'ink-dyer',0,0)!,feed=g.addNode('test-processing-feed',0,0)!
 g.setNodeCfg(id,{color:mixer?4:0,auto:1});g.setNodeCfg(feed,{steam:mixer?1:0})
 expect(g.connect(feed,'out',id,'in')).toBeTruthy();return id
}

describe('formal topology and geometric methods',()=>{
 it('reuses processing in investment and supply forecasts while changed contexts still solve natively',()=>{
  const g=setup(),n=device(g),id=g.createDesign('forecast',drawing('combo-rooms'));g.setInkProcessingDesign(n,id)
  g.state.inkWorld!.usage.capacity=g.stats.get('capacity');g.invalidate()
  g.productionFor()
  const before=serialize(g.state),cached=g.peekProcessingShape(id,'fire')!
  const original=Game.prototype.processingShape,cold:string[]=[]
  const solve=vi.spyOn(Game.prototype,'processingShape').mockImplementation(function(this:Game,design,recipe){
   if(!this.peekProcessingShape(design,recipe))cold.push(design)
   return original.call(this,design,recipe)
  })
  try {
   const forecast=g.investmentRates('u.ink')
   expect(cold).toEqual([])
   expect(g.saveSupplyPlan('fire','same ink',g.state.blueprint,g.state.ley)).toBe(true)
   g.supplyRates(g.state.supplyPlans.fire)
   expect(cold).toEqual([])
   expect(g.peekProcessingShape(id,'fire')).toBe(cached)
   // A capability change must not accept a result computed at another capacity.
   const state=g.economicSnapshot();state.upgrades['u.capacity']=(state.upgrades['u.capacity']??0)+1
   const native=new Game(state).produce
   cold.length=0
   const changed=g.investmentRates('u.capacity')
   expect(cold).toContain(id)
   for(const [res,rate] of Object.entries(native))expect(changed[res].eq(rate),res).toBe(true)
   solve.mockRestore()
   const expected=g.economicSnapshot();expected.upgrades['u.ink']=(expected.upgrades['u.ink']??0)+1
   for(const [res,rate] of Object.entries(new Game(expected).produce))expect(forecast[res].eq(rate),res).toBe(true)
   // Ignore the explicitly saved supply plan; forecasts themselves cannot mutate wallets or levels.
   delete g.state.supplyPlans.fire
   expect(serialize(g.state)).toBe(before)
  } finally {solve.mockRestore()}
 })
 it('reuses scalar processing across equivalent contexts and rejects changed recipe, research and bodies',()=>{
  const g=setup(),id=g.createDesign('cache',drawing('combo-rooms')),first=g.processingShape(id,'fire')!
  g.invalidate();expect(g.processingShape(id,'fire')).toBe(first)
  expect(g.peekProcessingShape(id,'water')).toBeUndefined()
  const rows=g.processingCacheEntries(),copy=new Game(deserialize(serialize(g.state)))
  copy.reuseAnalysisCaches(g);expect(copy.peekProcessingShape(id,'fire')).toEqual(first)
  const changed=new Game(deserialize(serialize(g.state)))
  changed.state.designs[id].doc=drawing('search-105');changed.invalidate()
  expect(changed.rememberProcessingCache(rows[0])).toBe(false)
  g.state.research=g.state.research.filter(id=>id!=='r.ink.multicentre');g.invalidate()
  expect(g.peekProcessingShape(id,'fire')).toBeUndefined()
  expect(g.rememberProcessingCache(rows[0])).toBe(false)
  const next=g.processingShape(id,'fire')!
  const native=analyzeProcessing(g.state.designs[id].doc,'fire',g.ctx())
  expect(next.factor).toBe(native.factor);expect(next.yield).toBe(native.yield)
 })
 it('skips inactive settlement solves while background inspection preserves actual device multipliers',()=>{
  const g=setup(),n=device(g),id=g.createDesign('idle',drawing('combo-rooms'));g.setInkProcessingDesign(n,id)
  g.setNodeCfg(n,{auto:0,queued:0})
  const solve=vi.spyOn(g,'processingShape')
  expect(g.productionFor().devices.get(n)!.limitedBy).toBe('idle');expect(solve).not.toHaveBeenCalled()
  const display=computeBlueprintPreview(g).devices![n],native=analyzeProcessing(g.state.designs[id].doc,'fire',g.ctx())
  expect(display.processingFactor).toBe(native.factor);expect(display.processingYield).toBe(native.yield)
  solve.mockClear();g.setNodeCfg(n,{auto:1});g.state.blueprint.links=[];g.invalidate('flow')
  expect(g.productionFor().devices.get(n)!.limitedBy).toBe('element');expect(solve).not.toHaveBeenCalled()
  g.state.research=g.state.research.filter(id=>id!=='r.ink.fire');g.invalidate()
  expect(g.productionFor().devices.get(n)!.limitedBy).toBe('locked');expect(solve).not.toHaveBeenCalled()
 })
 it('imports scalars without mutating a save and keeps native online/offline ink outcomes',()=>{
  const g=setup(),n=device(g),id=g.createDesign('active',drawing('combo-rooms'));g.setInkProcessingDesign(n,id)
  const state=serialize(g.state),cached=new Game(deserialize(state)),cold=new Game(deserialize(state))
  const before=serialize(cached.state)
  g.productionFor();for(const row of g.processingCacheEntries())expect(cached.rememberProcessingCache(row)).toBe(true)
  expect(serialize(cached.state)).toBe(before)
  const snapshot=cached.peekProcessingShape(id,'fire')
  for(let i=0;i<10;i++)cached.tick(.1);cold.tick(1)
  expect(cached.peekProcessingShape(id,'fire')).toBe(snapshot)
  for(const res of ['ink.raw','ink.fire','fire'])close(cached.state.res[res],cold.state.res[res])
  expect(cached.state.run.time).toBeCloseTo(cold.state.run.time,10)
  const invalid={...g.processingCacheEntries()[0],yield:NaN};expect(cached.rememberProcessingCache(invalid)).toBe(false)
 })
 it('bounds preparation and cache without waiting for evicted devices',()=>{
  const g=setup()
  for(let i=0;i<70;i++){
   const id=g.createDesign(`device-${i}`,drawing('lens-base'))
   g.state.blueprint.nodes.push({id:`cache-${i}`,type:'ink-dyer',design:id,x:0,y:0,cfg:{auto:1,color:0}})
  }
  const rows=processingPreparations(g);expect(rows).toHaveLength(64)
  g.bestCurveP() // This boundary case isolates the processing-cache limit.
  vi.stubGlobal('Worker',class {constructor(){throw new Error('oversized gate must remain usable')}})
  try {expect(prepareOnlineCaches(g)).toBe(true)} finally {vi.unstubAllGlobals()}
  for(const {id,recipe} of rows)g.processingShape(id,recipe)
  expect(g.processingCacheEntries()).toHaveLength(64)
  expect(rows.every(({id,recipe})=>!!g.peekProcessingShape(id,recipe))).toBe(true)
 })
 it('waits for background processing even without sigil nodes or current element feed',()=>{
  vi.useFakeTimers()
  let worker:{onmessage?:(e:{data:unknown})=>void;postMessage:ReturnType<typeof vi.fn>}
  // eslint-disable-next-line @typescript-eslint/no-this-alias -- Expose the constructed Worker for test event injection.
  class FakeWorker { onmessage?:(e:{data:unknown})=>void;postMessage=vi.fn();terminate=vi.fn();constructor(){worker=this} }
  vi.stubGlobal('Worker',FakeWorker)
  const g=setup(),n=device(g),id=g.createDesign('warm',drawing('combo-rooms'));g.setInkProcessingDesign(n,id)
  g.state.blueprint.links=[];g.invalidate()
  const before=serialize(g.state),live=vi.spyOn(g,'processingShape').mockImplementation(()=>{throw new Error('live processing solve')})
  try {
   expect(prepareOnlineCaches(g)).toBe(false);vi.advanceTimersByTime(40)
   const request=worker!.postMessage.mock.calls[0][0],response=new ShellPreviewEngine(Game).evaluate(request)
   worker!.onmessage?.({data:response})
   expect(prepareOnlineCaches(g)).toBe(true)
   expect(g.peekProcessingShape(id,'fire')).toBeDefined();expect(live).not.toHaveBeenCalled()
   expect(serialize(g.state)).toBe(before)
  } finally {releaseOnlineCaches(g);live.mockRestore();vi.useRealTimers();vi.unstubAllGlobals()}
 })
 it('reproduces every fully researched proposal using actual native primitives and pigment',()=>{
  for(const row of references){const a=analyzeProcessing(row.doc,row.recipe,ctx)
   expect(a.kind,row.id).toBe(row.kind);expect(a.factor,row.id).toBeCloseTo(row.E,7);expect(a.yield,row.id).toBeCloseTo(row.Y,7)
  }
 },15000)
 it('supplies independently effective evidence for every method and additive speed contributions',()=>{
  for(const method of PROCESSING_METHODS){const hits=references.map(r=>analyzeProcessing(r.doc,r.recipe,ctx)).filter(a=>a.methods.some(m=>m.id===method.id&&m.deltaE>1e-7))
   expect(hits.length,method.id).toBeGreaterThan(0)
  }
  const a=analyzeProcessing(drawing('combo-rooms'),'fire',ctx)
  expect(a.methods.reduce((n,m)=>n+m.deltaE,0)+a.regions.reduce((n,r)=>n+(a.foundation.evidence.faces.find(f=>f.id===r.id)?.E??0),0)).toBeGreaterThan(0)
  expect(a.methods.filter(m=>m.deltaE>0).length).toBeGreaterThan(2)
  for(const m of a.methods.filter(m=>m.deltaE>0)){expect(m.withoutE).toBeCloseTo(a.factor-m.deltaE,9);expect(Number.isFinite(m.withoutY)).toBe(true)}
 })
 it('retains selected purpose before effects unlock, gives cores priority and requires working regions',()=>{
  const noResearch={...ctx,ink:undefined};expect(analyze(drawing('lens-base'),noResearch).kind).toBe('processing')
  expect(analyzeProcessing(drawing('lens-base'),'fire',noResearch).warning).toBe('locked')
  for(const d of [processingExamples().unpainted,processingExamples().winding,processingExamples().mixer]){
   expect(analyze(d,noResearch).kind).toBe('amplifier');expect(analyzeProcessing(d,'fire',ctx).factor).toBe(0)
  }
  expect(analyze(drawing('partition-core'),ctx).kind).toBe('generator');expect(analyzeProcessing(drawing('partition-core'),'fire',ctx).factor).toBe(0)
 })
 it('opens foundation and local methods by actual research, preserving the previous paid route',()=>{
  const g=setup(),d=drawing('combo-rooms'),ids=['domains','coordination','contour','closed','junctions','envelope','hierarchy','arrays','correspondence']
  g.state.research=g.state.research.filter(id=>!ids.includes(id.slice(6)));g.invalidate()
  let a=analyzeProcessing(d,'fire',g.ctx());expect(a.stage).toBe(1);expect(a.methodStage).toBe(0);expect(a.methods.every(m=>m.deltaE===0)).toBe(true)
  for(const id of ['domains','coordination','contour','closed','junctions','envelope','hierarchy','arrays','correspondence']){
   expect(g.research('r.ink.'+id),id).toBe(true);a=analyzeProcessing(d,'fire',g.ctx())
   expect(a.factor).toBeGreaterThan(0);expect(a.methods.filter(m=>m.stage>a.methodStage).every(m=>m.deltaE===0)).toBe(true)
  }
  expect(a.stage).toBe(6);expect(a.methodStage).toBe(4)
  const restored=new Game(deserialize(serialize(g.state)));expect(analyzeProcessing(d,'fire',restored.ctx()).factor).toBeCloseTo(a.factor,9)
 })
 it('preserves order, whole-art rotation, duplicate paid pigment and real area during partition',()=>{
  const d=drawing('combo-rooms'),a=analyzeProcessing(d,'fire',ctx)
  const reversed=analyzeProcessing({...d,shapes:[...d.shapes].reverse()},'fire',ctx),rotated=analyzeProcessing(transformCurved(d,.173),'fire',ctx)
  expect(reversed.factor).toBeCloseTo(a.factor,7);expect(rotated.factor).toBeCloseTo(a.factor,6);expect(rotated.yield).toBeCloseTo(a.yield,6)
  const half={...d,shapes:d.shapes.map(s=>({...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([k,n])=>[k,n!/2]))}))}))}
  const twice={...half,shapes:[...half.shapes,...half.shapes.map((s,i)=>({...s,id:'copy'+i,seq:i+100}))]}
  const duplicate=analyzeProcessing(twice,'fire',ctx);expect(duplicate.factor).toBeCloseTo(a.factor,7);expect(duplicate.yield).toBeCloseTo(a.yield,7)
  expect(a.area).toBeCloseTo(analyzeProcessing(drawing('combo-insets'),'fire',ctx).area,7)
 })
 it('uses finite unpainted work, actual RGB and research power; attenuates both speed and extra yield under load',()=>{
  const d=drawing('lens-base'),painted=analyzeProcessing(d,'fire',ctx),bare=analyzeProcessing({...d,shapes:d.shapes.map(s=>({...s,ink:undefined}))},'fire',ctx)
  expect(bare.factor).toBeGreaterThan(0);expect(painted.factor).toBeGreaterThan(bare.factor)
  const loaded=analyzeProcessing(d,'fire',{...ctx,capacity:.1});expect(loaded.factor).toBeLessThan(bare.factor);expect(loaded.yield-1).toBeLessThan(painted.yield-1)
  const powerful=analyzeProcessing(d,'fire',{...ctx,ink:{...ctx.ink!,power:3}});expect(powerful.factor).toBeGreaterThan(painted.factor)
  const tiny=analyzeProcessing(transformCurved(d,0,.01),'fire',ctx);expect(tiny.factor).toBeLessThan(painted.factor*.01)
  const faded=analyzeProcessing(d,'fire',{...ctx,precision:.8});expect(faded.factor).toBe(0)
 })
 it('retains different mature speed and material routes under actual maximum color research',()=>{
  const g=setup();g.state.researchLv['r.ink.power']=R.research.get('r.ink.power')!.levels!;g.invalidate()
  const spiral=analyzeProcessing(drawing('search-105'),'fire',g.ctx()),flower=analyzeProcessing(drawing('old-double-eight'),'fire',g.ctx())
  expect(spiral.factor).toBeGreaterThan(flower.factor);expect(flower.yield).toBeGreaterThan(spiral.yield)
  expect(spiral.methods.find(m=>m.id==='spiral')!.deltaE).toBeGreaterThan(0)
 })
 it('excludes guides and private references, and reports calculation limits without partial payouts',()=>{
  const d=drawing('lens-base'),a=analyzeProcessing(d,'fire',ctx)
  expect(analyzeProcessing({...d,shapes:d.shapes.map(s=>({...s,guide:true}))},'fire',ctx).factor).toBe(0)
  const ref=addShape(d,'sub',{cx:0,cy:0,r:.1,did:1,rot:0}).doc
  const b=analyzeProcessing(ref,'fire',ctx);expect(b.ignoredReferences).toBe(1);expect(b.factor).toBeCloseTo(a.factor,9)
  let large=emptyDoc();for(let i=0;i<=DOMAIN_LIMITS.outlines;i++)large=addShape(large,'circle',{cx:0,cy:0,r:.1+.8*i/DOMAIN_LIMITS.outlines}).doc
  const limited=analyzeProcessing(large,'fire',ctx);expect(limited.warning).toBe('limit');expect(limited.factor).toBe(0)
 })
})
describe('live processing economy and save contract',()=>{
 it('places only geometrically qualified drawings in apparatus and pays coating once',()=>{
  const g=setup(),d=drawing('lens-base'),before=g.state.res['ink.fire'],id=g.createDesign('双圆',d),n=device(g)
  expect(g.state.res['ink.fire'].lt(before)).toBe(true)
  const stock=g.state.res['ink.fire'];analyzeProcessing(d,'fire',g.ctx());close(g.state.res['ink.fire'],stock)
  expect(g.designNodeType(id)).toBe('ink-dyer');expect(g.addNode('sigil',0,0,id)).toBeNull()
  const builtin=g.productionFor().devices.get(n)!.capacity;expect(g.setInkProcessingDesign(n,id)).toBe(true)
  const a=analyzeProcessing(d,'fire',g.ctx());close(g.productionFor().devices.get(n)!.capacity,builtin.mul(a.factor))
  const amp=g.createDesign('单环',processingExamples().unpainted);expect(g.setInkProcessingDesign(n,amp)).toBe(false)
  const restored=new Game(deserialize(serialize(g.state)));expect(restored.state.blueprint.nodes.find(x=>x.id===n)!.design).toBe(id);close(restored.rate('ink.fire'),g.rate('ink.fire'))
  expect(g.setInkProcessingDesign(n)).toBe(true);close(g.productionFor().devices.get(n)!.capacity,builtin)
 })
 it('gates assignment, suspends unresolved or changed drawings and restores built-in processing after deletion',()=>{
  const g=setup(),d=g.createDesign('双圆',drawing('lens-base')),n=device(g),baseline=g.rate('ink.fire')
  g.state.research=g.state.research.filter(id=>id!=='r.ink.processing');g.invalidate();expect(g.setInkProcessingDesign(n,d)).toBe(false)
  g.state.research.push('r.ink.processing');g.invalidate();expect(g.setInkProcessingDesign(n,d)).toBe(true)
  g.state.designs[d].unresolved=true;g.invalidate();expect(g.productionFor().devices.get(n)!.limitedBy).toBe('processing');expect(g.rate('ink.fire').eq(0)).toBe(true)
  delete g.state.designs[d].unresolved;g.state.designs[d].doc=processingExamples().unpainted;g.state.designs[d].rev++;g.invalidate()
  expect(g.productionFor().devices.get(n)!.processing?.warning).toBe('kind');expect(g.rate('ink.fire').eq(0)).toBe(true)
  expect(g.deleteDesign(d)).toBe(true);expect(g.state.blueprint.nodes.find(x=>x.id===n)!.design).toBeUndefined();close(g.rate('ink.fire'),baseline)
 })
 it('retains per-design material yield when actual raw ink is scarce',()=>{
  const g=setup(),a=device(g),b=device(g);g.setInkProcessingDesign(a,g.createDesign('花印',drawing('combo-rooms')));g.setInkProcessingDesign(b,g.createDesign('旋叶',drawing('search-105')))
  g.state.res['ink.raw']=new Decimal(.03);const p=g.productionFor(60),x=p.devices.get(a)!,y=p.devices.get(b)!
  close(x.rate.div(x.processingYield!).add(y.rate.div(y.processingYield!)).mul(60),new Decimal(.03))
  expect(x.processingYield).not.toBeCloseTo(y.processingYield!,5)
  expect(x.rate.gt(0)&&y.rate.gt(0)).toBe(true)
 })
 it('preserves compression when one feed is split across identical drawings',()=>{
  const a=setup(),b=setup(),d=drawing('combo-rooms'),da=a.createDesign('印',d),db=b.createDesign('印',d),one=device(a);a.setInkProcessingDesign(one,da)
  const split=b.addNode('splitter',0,0)!,feed=b.addNode('test-processing-feed',0,0)!;b.connect(feed,'out',split,'in')
  for(const port of ['o1','o2']){const n=b.addNode('ink-dyer',0,0)!;b.setNodeCfg(n,{auto:1,color:0});b.setInkProcessingDesign(n,db);b.connect(split,port,n,'in')}
  close(a.rate('ink.fire'),b.rate('ink.fire'));a.simulate(60);b.simulate(60);close(a.state.res['ink.fire'],b.state.res['ink.fire'])
 })
 it('matches online and offline finite mixed-ink orders and tiny element inputs',()=>{
  const g=setup(),n=device(g,true),d=g.createDesign('调和印',drawing('combo-palette'));g.setInkProcessingDesign(n,d);expect(queueInk(g,n,2)).toBe(true)
  g.state.res['ink.fire']=new Decimal(1);g.state.res['ink.water']=new Decimal(1);g.state.res['ink.steam']=new Decimal(0)
  const online=new Game(deserialize(serialize(g.state))),offline=new Game(deserialize(serialize(g.state)))
  for(let i=0;i<1000;i++)online.simulate(1);offline.simulate(1000)
  for(const res of ['ink.fire','ink.water','ink.steam','steam'])close(online.state.res[res],offline.state.res[res])
  expect(offline.state.res['ink.steam'].toNumber()).toBeCloseTo(2,8);expect(offline.state.blueprint.nodes.find(x=>x.id===n)!.cfg!.queued).toBe(0)
  const small=setup(),sn=device(small),feed=small.state.blueprint.nodes.find(x=>x.type==='test-processing-feed')!;small.setNodeCfg(feed.id,{exponent:-12});small.setInkProcessingDesign(sn,small.createDesign('印',drawing('lens-base')))
  expect(small.rate('ink.fire').lte('1e-12')).toBe(true);expect(small.rate('fire').gte(0)).toBe(true)
 })
})

describe('shared native geometry and pigment for generators and amplifiers',()=>{
  it('recognizes real closed tangency and rotational groups without graph-cycle inventions', () => {
    const docs = processingExamples(), closed = inspect(docs.closed)
    expect(closed.relations.filter(r => r.kind === 'tangent' && r.closed)).toHaveLength(1)
    expect(closed.regions).toHaveLength(4)
    const gap = { ...docs.closed, shapes: docs.closed.shapes.map(s => ({ ...s, p: { ...s.p, r: s.p.r * .999 } })) }
    expect(inspect(gap).relations.some(r => r.kind === 'tangent')).toBe(false)
    const crossed = { ...docs.closed, shapes: docs.closed.shapes.map(s => ({ ...s, p: { ...s.p, r: s.p.r * 1.01 } })) }
    expect(inspect(crossed).relations.some(r => r.kind === 'tangent')).toBe(false)
    expect(inspect(docs.parallel).relations.some(r => r.kind === 'rotation' && r.outlines.length === 6)).toBe(true)
    expect(inspect(docs.parallel).relations.some(r => r.kind === 'opposition')).toBe(true)
    let internal = addShape(emptyDoc(), 'circle', {cx:0,cy:0,r:.7}).doc
    internal = addShape(internal,'circle',{cx:-.4,cy:0,r:.3}).doc
    const contact = inspect(internal).relations.find(r => r.kind === 'tangent')!.contact!
    expect(contact.x).toBeCloseTo(-.7,10)
    expect(contact.y).toBeCloseTo(0,10)
  })

  it('shares new geometry and RGB color rules with generators and amplifiers behind one study', () => {
    const docs = processingExamples(), before = { ...ctx, ink: { ...ctx.ink!, geometry: false } }
    const gen = analyze(docs.generator, ctx), previousGen = analyze(docs.generator, before)
    expect(gen.cores.length).toBe(previousGen.cores.length); expect(gen.total).toBeGreaterThan(previousGen.total)
    const amp = analyze(docs.winding, ctx), previousAmp = analyze(docs.winding, before)
    expect(amp.kind).toBe('amplifier'); expect(amp.m).toBeGreaterThan(previousAmp.m)
    expect(gen.lines.some(l => l.rule === 'st.region.enclosure' && l.active)).toBe(true)
    expect(amp.lines.some(l => l.rule === 'st.region.annulus' && l.ampMul! > 1)).toBe(true)
    const actualGen = settleEconomy(gen, ctx).economy
    expect(actualGen.total.gt(gen.total)).toBe(true)
    const actualAmp = settleEconomy(amp, ctx).economy
    expect(actualAmp.amplifierInk!.gain.fire).toBeGreaterThan(actualAmp.amplifierInk!.gain.water)
    expect(Object.values(actualAmp.output).every(v => v.eq(0))).toBe(true)
  })

  it('checks internal ink as part of correspondence and accepts a proved reflection axis', () => {
    const base = processingExamples().parallel, petals = base.shapes.slice(2)
    let decorated = base
    for (const p of petals) decorated = addShape(decorated, 'circle', { cx: p.p.cx, cy: p.p.cy, r: .075 }).doc
    const ids = new Set(petals.map(p => p.id)), group = (d: SigilDoc) => inspect(d).relations.some(r => r.kind === 'rotation' && r.outlines.length === 6 && r.outlines.every(id => ids.has(id)))
    expect(group(decorated)).toBe(true)
    expect(group({ ...decorated, shapes: decorated.shapes.slice(0, -1) })).toBe(false)
    let mirrored = addShape(emptyDoc(), 'circle', { cx: -.35, cy: .2, r: .2 }).doc
    mirrored = addShape(mirrored, 'circle', { cx: .35, cy: .2, r: .2 }).doc
    expect(inspect(mirrored).relations.find(r => r.kind === 'opposition')?.mapping?.mirror).toBe(true)
  })

  it('matches correspondence across spatial cells while keeping physical center tolerance', () => {
    for (const center of [{ x: 4.1e-6, y: -4.1e-6 }, { x: -4.1e-6, y: 4.1e-6 }]) {
      const drawing = (offset: number) => {
        let d = addShape(emptyDoc(), 'circle', { cx: center.x, cy: center.y, r: .7 }).doc
        d = addShape(d, 'circle', { cx: center.x - .35, cy: center.y, r: .08 }).doc
        return addShape(d, 'circle', { cx: center.x + .35 + offset, cy: center.y, r: .08 }).doc
      }
      const pairAtCenter = (offset: number) => inspect(drawing(offset)).relations.some(r =>
        r.kind === 'opposition' && !r.mapping?.mirror &&
        Math.abs(r.mapping!.center.x - center.x) < 1e-10 && Math.abs(r.mapping!.center.y - center.y) < 1e-10)
      expect(pairAtCenter(1.5e-6)).toBe(true)
      expect(pairAtCenter(2.5e-6)).toBe(false)
    }
  })

  it('preserves colored rotation profiles under drawing order and limits lower-order coloring', () => {
    const doc = processingExamples().parallel
    const stripes = { ...doc, shapes: doc.shapes.map((s, i) => i < 2 ? s : paintInterval({ ...s, ink: undefined }, 0, 1, { [i % 2 ? 'water' : 'fire']: 30 })) }
    const reordered = { ...stripes, shapes: [...stripes.shapes].reverse() }
    expect(inspect(stripes).relations.some(r => r.kind === 'annulus')).toBe(false)
    expect(analyze(stripes, ctx).symmetry.n).toBe(6)
    expect(analyzeProcessing(reordered, 'fire', ctx).factor).toBeCloseTo(analyzeProcessing(stripes, 'fire', ctx).factor, 8)
    expect(regionColorBonus(inspect(reordered), 'fire', ctx.ink!).phase).toBeCloseTo(regionColorBonus(inspect(stripes), 'fire', ctx.ink!).phase, 8)
    const same = { ...stripes, shapes: stripes.shapes.map((s,i) => i < 2 ? s : paintInterval({ ...s, ink: undefined },0,1,{fire:30})) }
    const rotationPhase = (d: SigilDoc) => { const g = inspect(d); return regionColorBonus(g,'fire',ctx.ink!,[],g.relations.filter(r => r.kind === 'rotation')).phase }
    expect(rotationPhase(stripes)).toBeLessThan(rotationPhase(same))
    const newIds = { ...reordered, shapes: reordered.shapes.map((s,i) => ({ ...s, id: `redrawn${i}`, seq: i })) }
    expect(analyzeProcessing(newIds,'fire',ctx).factor).toBeCloseTo(analyzeProcessing(stripes,'fire',ctx).factor,8)
  })

  it('keeps spatial coloring, weak-side limits and actual common-edge mixing', () => {
    const docs = processingExamples(), g = inspect(docs.mixer)
    expect(regionColorBonus(g, 'steam', ctx.ink!).harmony).toBeGreaterThan(regionColorBonus(inspect(docs.separate), 'steam', ctx.ink!).harmony)
    const ring = docs.winding
    const uniform = { ...ring, shapes: ring.shapes.map(s => paintInterval({ ...s, ink: undefined }, 0, 1, { fire: 25, water: 25 })) }
    const stripes = { ...ring, shapes: ring.shapes.map((s, i) => paintInterval(paintInterval({ ...s, ink: undefined }, 0, .5, { [i ? 'water' : 'fire']: 25 }), .5, 1, { [i ? 'fire' : 'water']: 25 })) }
    expect(regionColorBonus(inspect(uniform), 'steam', ctx.ink!).phase).toBeGreaterThan(regionColorBonus(inspect(stripes), 'steam', ctx.ink!).phase)
    expect(analyze(stripes, ctx).symmetry.n).toBe(analyze(uniform, ctx).symmetry.n)
  })

})
