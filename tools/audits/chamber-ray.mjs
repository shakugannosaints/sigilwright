import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {join} from 'node:path'
import {createServer} from 'vite'

const [input,output='F:/temp/codex/sigilwright-chamber-ray-20261018']=process.argv.slice(2)
if(!input)throw new Error('Usage: node tools/audits/chamber-ray.mjs <SWDP1 text file> [output]')
mkdirSync(output,{recursive:true})
const server=await createServer({server:{middlewareMode:true}})
try{
 await server.ssrLoadModule('/src/content/index.ts')
 const {importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
 const {analyze,defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts')
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const bundle=importDesignPackage(readFileSync(input,'utf8').trim()),doc=bundle.designs.find(d=>d.id===bundle.roots[0]).doc
 const rays=doc.shapes.filter(s=>s.prim==='ray'),noRays={...doc,shapes:doc.shapes.filter(s=>s.prim!=='ray')}
 const noRadials={...doc,shapes:doc.shapes.filter(s=>!['ray','segment'].includes(s.prim))}
 const onlyRays={...doc,shapes:doc.shapes.filter(s=>s.prim!=='segment')}
 const count=a=>a.lines.find(l=>l.rule==='st.chamber')?.count??0
 const report={name:bundle.name,shapes:doc.shapes.length,rays:rays.map(s=>({id:s.id,...s.p})),cases:[]}
 const summary=a=>({chambers:count(a),cores:a.cores.length,kinds:Object.fromEntries([...new Set(a.cores.map(k=>k.core.kind))].map(kind=>[kind,a.cores.filter(k=>k.core.kind===kind).length]))})
 // Derived IDs can change with enumeration order; compare the actual oriented boundary and channel.
 const rounded=v=>Math.round(v*1e8)/1e8
 const key=c=>JSON.stringify([c.element,c.vertices.map(v=>[rounded(v.x),rounded(v.y)]).sort((a,b)=>a[0]-b[0]||a[1]-b[1])])
 const hitsFor=(a,ctx)=>R.rules.must('st.chamber').evaluate(a.features,ctx)
 const delta=(before,after,ctx)=>{
  const afterHitKeys=new Set(hitsFor(after,ctx).map(h=>key(after.features.cores.find(c=>c.id===h.core))))
  return hitsFor(before,ctx).flatMap(hit=>{
   const core=before.features.cores.find(c=>c.id===hit.core)
   if(afterHitKeys.has(key(core)))return []
   const match=after.features.cores.find(c=>key(c)===key(core))
   const candidates=before.features.circles.filter(c=>c.id!=='ward'&&core.vertices.every(v=>Math.hypot(v.x-c.c.x,v.y-c.c.y)<=c.r+before.features.tol)
    &&before.features.cores.every(o=>o===core||Math.hypot(o.center.x-c.c.x,o.center.y-c.c.y)>=c.r-before.features.tol))
   return [{core,stillPresent:!!match,roomCandidates:candidates.map(c=>({...c,
    blockers:after.features.cores.filter(o=>o!==match&&Math.hypot(o.center.x-c.c.x,o.center.y-c.c.y)<c.r-after.features.tol)}))}]
  })
 }
 for(const precision of [.12,.08,.03,.024,.02,.01,.005]){
  const ctx=defaultContext({wardTier:6,capacity:10000,precision,symCap:128,junctionCap:10000})
  const full=analyze(doc,ctx),removed=analyze(noRays,ctx)
  const bare=analyze(noRadials,ctx),rayOnly=analyze(onlyRays,ctx)
  const isolated=analyze(doc,{...ctx,ruleState:id=>id==='core.interstice'?'unknown':'mastered'})
  const losses={addingRays:delta(removed,full,ctx),addingRadials:delta(bare,full,ctx),addingOnlyRays:delta(bare,rayOnly,ctx)}
  report.cases.push({precision,full:summary(full),withoutRays:summary(removed),withoutRadials:summary(bare),onlyRays:summary(rayOnly),withoutInterstice:summary(isolated),losses})
  if(precision===.02){
   const singles=rays.map(ray=>{
    const a=analyze({...noRadials,shapes:[...noRadials.shapes,ray]},ctx)
    return {id:ray.id,...summary(a),lost:delta(bare,a,ctx)}
   })
   report.singleRayCases=singles
   const fullHitIds=new Set(hitsFor(full,ctx).map(h=>h.core))
   report.originalChambers=hitsFor(full,ctx).map(h=>({core:h.core,shapeIds:full.features.cores.find(c=>c.id===h.core).shapeIds}))
   report.nonChamberNative=full.features.cores.filter(c=>c.kind==='polygon'&&!fullHitIds.has(c.id)).map(core=>({id:core.id,center:core.center,
    containingRooms:full.features.circles.filter(c=>c.id!=='ward'&&core.vertices.every(v=>Math.hypot(v.x-c.c.x,v.y-c.c.y)<=c.r+full.features.tol))
     .map(c=>({...c,blockerIds:full.features.cores.filter(o=>o!==core&&Math.hypot(o.center.x-c.c.x,o.center.y-c.c.y)<c.r-full.features.tol).map(c=>c.id)}))}))
   const sweep=[]
   const targets=full.features.cores.filter(c=>c.kind==='polygon'&&Math.hypot(c.center.x,c.center.y)>.01)
   for(const target of targets){
    for(const angle of [0,Math.PI/8,Math.PI/4,3*Math.PI/8,Math.atan2(target.center.y,target.center.x)]){
     const back=target.circumR*1.5
     const ray={id:'audit-ray',seq:doc.nextSeq,prim:'ray',p:{x:target.center.x-back*Math.cos(angle),y:target.center.y-back*Math.sin(angle),a:angle}}
     const withRay=analyze({...doc,shapes:[...doc.shapes,ray]},ctx)
     const lost=delta(full,withRay,ctx)
     sweep.push({target:target.id,ray,chambers:count(withRay),lost})
    }
   }
   report.passingRaySweep={cases:sweep.length,min:Math.min(...sweep.map(s=>s.chambers)),max:Math.max(...sweep.map(s=>s.chambers)),losses:sweep.filter(s=>s.lost.length)}
   writeFileSync(join(output,'full-analysis.json'),JSON.stringify({tol:full.features.tol,active:full.features.active.map(s=>({id:s.id,prim:s.prim,geom:{curves:s.geom.curves}}))}))
  }
 }
 writeFileSync(join(output,'report.json'),JSON.stringify(report,null,2))
 console.log(JSON.stringify({name:report.name,shapes:report.shapes,rays:report.rays.length,cases:report.cases.map(c=>({precision:c.precision,chambers:c.full.chambers,withoutRays:c.withoutRays.chambers,withoutRadials:c.withoutRadials.chambers,losses:Object.fromEntries(Object.entries(c.losses).map(([k,v])=>[k,v.length]))})),passingRaySweep:{cases:report.passingRaySweep.cases,min:report.passingRaySweep.min,max:report.passingRaySweep.max,lossCases:report.passingRaySweep.losses.length},output},null,2))
}finally{await server.close()}
