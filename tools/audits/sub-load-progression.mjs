/** Fixed paid-state sensitivity, not a campaign or price acceptance.
 * node tools/audits/sub-load-progression.mjs OUTPUT.json [--quick] [--area]
 * Only this isolated process changes the primitive registry; game sources stay unchanged.
 */
import { simulationLoader } from '../simulator/loader.mjs'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {dirname} from 'node:path'
import {execFileSync} from 'node:child_process'
const output=process.argv[2]
if(!output)throw Error('Output required')
const quick=process.argv.includes('--quick')
const area=process.argv.includes('--area')
const server=await simulationLoader()
const result={kind:'fixed-paid-state-sub-load-proposal',proposal:area?'area-scaled-local-inheritance':'withdrawn-paid-load-upgrade',revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
  scope:'Archived v11 paid states, re-evaluated on current source. Same designs, wallets, research, blueprint and investments. No purchases, resets or funding ticks. Ratios are frozen configurations, not completion times or a re-optimized strategy. No live save touched.',rows:[],limited:[],grades:[],entryQuotes:[]}
result.sourceSHA256=Object.fromEntries(execFileSync('git',['ls-files','src/core','src/content','tools/simulator/loader.mjs','tools/simulator/fast-cluster.ts','tools/simulator/geometry-cache.ts'],{encoding:'utf8'}).trim().split(/\r?\n/).concat('tools/audits/sub-load-progression.mjs').map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
 const {importSave,deserialize,serialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const {EconomicSigils}=await server.ssrLoadModule('/src/core/sigil/economy.ts')
 const primitive=R.primitives.must('sub'),originalLoad=primitive.loadIn
 let probe={mode:'settled',rho:0}
 const inheritedLoad=(p,child)=>probe.rho*(probe.mode==='expanded'?child.expandedLoad??child.load:child.load)*(probe.mode==='settled-area'?p.r**2:1)
 primitive.loadIn=(p,ctx)=>{
   if(!ctx.localSubLoad)return originalLoad(p,ctx)
   const child=ctx.sub?.(p.did)
   return 1+(child?inheritedLoad(p,child):0)
 }
 const fractions=area?[0,.08,.1,.15,.25,1]:quick?[0,1,.25,.1]:[0,1,.7,.5,.35,.25,.18,.12,.08,.05]
 for(const cohort of (quick?['ordinary','dense']:['ordinary','skilled','dense']))for(const stage of (quick?['just-sub','ward5','work6']:['just-sub','chapter3-end','ward4','first-unity-funding','ward5','ward6','work6'])) {
   const input=`docs/reviews/2026-10-06/economy-v11-campaign/${cohort}/${stage}.txt.gz`,bytes=readFileSync(input)
   const raw=gunzipSync(bytes).toString(),g=new Game(raw.trim().startsWith('{')?deserialize(raw):importSave(raw)),before=serialize(g.state),ctx=g.ctx()
   const ids=[...new Set(g.state.blueprint.nodes.filter(n=>n.type==='sigil').map(n=>n.design).filter(Boolean))]
   probe={mode:'settled',rho:0}
   const shapes=new Map(ids.map(id=>[id,g.productionShape(id)])),baseline={...g.produce},baseProduction=g.productionShape.bind(g)
   const snapshot={cohort,stage,input,inputSHA256:createHash('sha256').update(bytes).digest('hex'),ward:g.state.ward,
     capacity:g.stats.get('capacity'),depth:g.economicSubDepth(),transfer:g.subTransfer(),baseline:Object.fromEntries(Object.entries(baseline).map(([k,v])=>[k,v.toString()])),cases:[]}
   for(const mode of (area?['settled-area']:['settled','expanded']))for(const rho of fractions) {
     if(mode==='expanded'&&rho===0)continue
     probe={mode,rho}
     const engine=new EconomicSigils(g.state.designs,ctx,g.economicSubDepth(),g.stats.get('sub.cycles')>=1,g.subTransfer()),bodies=new Map()
     g.productionShape=id=>{
       const shape=shapes.get(id)??baseProduction(id)
       if(!shape)return
       if(!bodies.has(id))bodies.set(id,engine.evaluate(id))
       const body=bodies.get(id)
       return body?{...shape,kind:body.analysis.kind,m:body.analysis.m,T:body.analysis.T,economy:body.economy}:shape
     }
     g.invalidate('flow')
     const produce={...g.produce},details=ids.map(id=>{
       const body=bodies.get(id),a=body?.analysis
       return {id,name:g.state.designs[id]?.name,kind:a?.kind,load:a?.load,capacity:a?.capacity,eta:a?.eta,expanded:a?.expandedLoad,
         total:body?.economy.total.toString(),refs:a?.features.active.filter(s=>s.prim==='sub').length}
     })
     const ratio=Object.fromEntries(Object.entries(baseline).filter(([,n])=>n.gt(0)).map(([k,n])=>[k,(produce[k]??n.mul(0)).div(n).toString()]))
     if(rho===0&&Object.values(ratio).some(n=>Math.abs(Number(n)-1)>1e-12))throw Error('Baseline parity failed')
     if(Object.values(produce).some(n=>!n.isFinite()||n.lt(0)))throw Error('Invalid production')
     snapshot.cases.push({mode,rho,produce:Object.fromEntries(Object.entries(produce).map(([k,v])=>[k,v.toString()])),ratio,details})
   }
   g.productionShape=baseProduction;primitive.loadIn=originalLoad
   // Same paid state and facilities, substitute only the best currently owned
   // non-sub generator for the aether supply. This is a production control,
   // not the player's reported no-sub speedrun or a fresh optimized campaign.
   const direct=g.state.designOrder.filter(id=>!g.state.designs[id].doc.shapes.some(s=>!s.guide&&s.prim==='sub'))
     .filter(id=>g.documentAvailable(g.state.designs[id].doc)).map(id=>({id,shape:g.productionShape(id)}))
     .filter(row=>row.shape?.kind==='generator'&&row.shape.economy?.output.aether.gt(0))
     .sort((a,b)=>b.shape.economy.output.aether.cmp(a.shape.economy.output.aether))
   if(direct.length) {
     const previous=g.state.blueprint,chosen=direct[0]
     try {
       g.state.blueprint={...previous,nodes:previous.nodes.map(n=>n.type==='sigil'&&n.design&&shapes.get(n.design)?.kind==='generator'?{...n,design:chosen.id}:n)}
       g.invalidate('flow')
       const produce={...g.produce}
       snapshot.noSubAether={design:chosen.id,name:g.state.designs[chosen.id].name,candidates:direct.length,
         output:chosen.shape.economy.output.aether.toString(),production:Object.fromEntries(Object.entries(produce).map(([k,v])=>[k,v.toString()])),
         aetherRatio:baseline.aether?.gt(0)?(produce.aether??baseline.aether.mul(0)).div(baseline.aether).toString():null}
     } finally {g.state.blueprint=previous;g.invalidate('flow')}
   }
   if(serialize(g.state)!==before)throw Error(`State mutated ${input}`)
   primitive.loadIn=(p,context)=>{
     if(!context.localSubLoad)return originalLoad(p,context)
     const child=context.sub?.(p.did)
     return 1+(child?inheritedLoad(p,child):0)
   }
   result.rows.push(snapshot)
   if(cohort==='ordinary'&&!area) {
     const schedule={'just-sub':6,'chapter3-end':11,'ward4':11,'first-unity-funding':13,'ward5':14,'ward6':16,'work6':16}
     const level=schedule[stage],rho=Math.max(.08,.85**level)
     for(const maxRefs of [1,3,6,12]) {
       const docs=Object.fromEntries(Object.entries(g.state.designs).map(([id,d])=>{
         let count=0
         return [id,{doc:{...d.doc,shapes:d.doc.shapes.filter(s=>s.prim!=='sub'||s.guide||++count<=maxRefs)}}]
       }))
       probe={mode:'settled',rho}
       const engine=new EconomicSigils(docs,ctx,g.economicSubDepth(),g.stats.get('sub.cycles')>=1,g.subTransfer())
       // The latest flame and aether families in the paid checkpoint; compare
       // element output directly, independently of the saved one-currency supply.
       const roots=[...g.state.designOrder].reverse().filter(id=>/炎核\s*\d+\s*层|玄质\s*\d+\s*层/.test(g.state.designs[id]?.name??''))
       const selected=[roots.find(id=>g.state.designs[id].name.includes('炎核')),roots.find(id=>g.state.designs[id].name.includes('玄质'))].filter(Boolean)
       const rows=selected.map(id=>{
         const body=engine.evaluate(id),a=body.analysis
         return {id,name:g.state.designs[id].name,load:a.load,capacity:a.capacity,eta:a.eta,total:body.economy.total.toString(),
           output:Object.fromEntries(Object.entries(body.economy.output).map(([k,v])=>[k,v.toString()]))}
       })
       result.limited.push({cohort,stage,level,rho,maxRefs,rows})
     }
     const roots=[...g.state.designOrder].reverse().filter(id=>/炎核\s*\d+\s*层|玄质\s*\d+\s*层/.test(g.state.designs[id]?.name??''))
     const selected=[roots.find(id=>g.state.designs[id].name.includes('炎核')),roots.find(id=>g.state.designs[id].name.includes('玄质'))].filter(Boolean)
     for(let n=0;n<=16;n++) {
       const rho=Math.max(.08,.85**n)
       probe={mode:'settled',rho}
       const engine=new EconomicSigils(g.state.designs,ctx,g.economicSubDepth(),g.stats.get('sub.cycles')>=1,g.subTransfer())
       const rows=selected.map(id=>{
         const body=engine.evaluate(id),a=body.analysis
         return {id,load:a.load,capacity:a.capacity,eta:a.eta,total:body.economy.total.toString()}
       })
       result.grades.push({cohort,stage,depth:g.economicSubDepth(),level:n,rho,rows})
       if(stage==='just-sub'&&n<6) {
         const cost=[1e15,2e15,4e15,8e15,1.6e16,3.2e16][n],choices=[]
         for(const maxRefs of [1,3,6,12]) {
           const docs=Object.fromEntries(Object.entries(g.state.designs).map(([id,d])=>{
             let count=0
             return [id,{doc:{...d.doc,shapes:d.doc.shapes.filter(s=>s.prim!=='sub'||s.guide||++count<=maxRefs)}}]
           }))
           const engine=new EconomicSigils(docs,ctx,g.economicSubDepth(),g.stats.get('sub.cycles')>=1,g.subTransfer())
           g.productionShape=id=>{
             const shape=shapes.get(id)??baseProduction(id),body=engine.evaluate(id)
             return body&&shape?{...shape,kind:body.analysis.kind,m:body.analysis.m,T:body.analysis.T,economy:body.economy}:shape
           }
           g.invalidate('flow')
           const rate=g.produce.aether
           choices.push({maxRefs,rate:rate?.toString(),seconds:rate?.gt(0)?rate.recip().mul(cost).toNumber():null})
         }
         g.productionShape=baseProduction;g.invalidate('flow')
         result.entryQuotes.push({level:n+1,cost:String(cost),rhoBefore:rho,choices})
       }
     }
     probe={mode:'settled',rho}
     // Keep paid investment fixed while changing only the edge budget. This
     // exposes vertical amplification that a load-discount upgrade cannot cap.
     const docs=Object.fromEntries(Object.entries(g.state.designs).map(([id,d])=>{
       let count=0
       return [id,{doc:{...d.doc,shapes:d.doc.shapes.filter(s=>s.prim!=='sub'||s.guide||++count<=1)}}]
     }))
     const root=[...g.state.designOrder].reverse().find(id=>/玄质\s*\d+\s*层/.test(g.state.designs[id]?.name??''))
     if(root&&stage==='work6') {
       snapshot.singleReferenceDepth=[]
       for(const depth of [0,1,2,4,6,10]) {
         const engine=new EconomicSigils(docs,ctx,depth,g.stats.get('sub.cycles')>=1,g.subTransfer()),body=engine.evaluate(root)
         snapshot.singleReferenceDepth.push({depth,load:body.analysis.load,eta:body.analysis.eta,total:body.economy.total.toString(),eff:ctx.tune('core.sub.eff',1)})
       }
     }
   }
   if(serialize(g.state)!==before)throw Error(`State mutated after supplementary probes ${input}`)
   mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n')
   console.log(JSON.stringify({cohort,stage,capacity:snapshot.capacity,depth:snapshot.depth,cases:snapshot.cases.length}))
 }
 primitive.loadIn=originalLoad
} finally {await server.close()}
