/** Native bounded construction search. Never substitutes the historical design
 * worksheet for current geometry, colour or production settlement. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve, dirname } from 'node:path'
import assert from 'node:assert/strict'
const output=resolve(process.argv[2]??'F:/temp/codex/ink-extreme/search.json')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/search-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const {analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts')
  const {circle,rawCurved,leafRing}=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const {flower,radialCuts,lens,holeLens}=await server.ssrLoadModule('/tools/design/processing-methods-cases.ts')
  const {orbit,fit,move}=await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {inkBill}=await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const mkCtx=(stage,methods,spatial,power=3.4,coverage=.4)=>defaultContext({capacity:355,precision:0,symCap:30,junctionCap:77,wardTier:6,ink:{coverage,power,similar:true,opposite:true,geometry:true,processingStage:stage,processingMethods:methods,processingSpatial:spatial}})
  const early=mkCtx(1,0,0,1,.1),late=mkCtx(6,4,4),rows=[],seen=new Set(),documents=new Map()
  function check(name,params,shapes){
    const k=JSON.stringify(shapes);if(seen.has(k))return;seen.add(k)
    const doc=rawCurved({shapes}),a=analyzeProcessing(doc,'fire',late),b=analyzeProcessing(doc,'fire',early)
    if(a.warning||a.eta<.999999)return
    const id='x'+rows.length;documents.set(id,doc)
    rows.push({id,name,params,E:a.factor,Y:a.yield,earlyE:b.factor,earlyY:b.yield,load:a.load,length:doc.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0),outlines:a.foundation.outlines,methods:a.methods.filter(x=>x.score>.03).map(x=>[x.id,x.score]),laws:a.spatial.map(x=>[x.id,x.score])})
    if(rows.length%50===0)console.log(JSON.stringify({geometry:rows.length,bestYield:Math.max(...rows.map(x=>x.Y)),bestSpeed:Math.max(...rows.map(x=>x.E))}))
  }
  for(const n of [3,4,5,6,7,8,9,10,12,14])for(const t of [.06,.16,.28,.4,.55,.7,.85]){
    const ratio=Math.sin(Math.PI/n)+(1-Math.sin(Math.PI/n))*t
    for(const inner of [0,.45,.7,.9]){
      const body=flower(n,ratio,.95),available=(.95/(1+ratio))*(1-ratio)
      const shapes=inner?[...body.slice(0,-1),...fit(orbit(6,1,.67),available*inner),body.at(-1)]:body
      check('circle',{n,ratio,inner},shapes)
    }
  }
  for(const n of [3,4,6,8,10,12])for(const ratio of [.35,.5,.65,.8,.92,1,1.12])check('solid-flower',{n,ratio},flower(n,ratio,.95))
  for(const holes of [0,3,4,6,8])for(const r of [.035,.065,.095,.12])for(const d of [.16,.23,.3])check('lens-holes',{holes,r,d},[...(holes?holeLens(holes,r,d):lens()),circle(.98)])
  for(const n of [4,6,8,10])for(const bulge of [.16,.25,.34])for(const twist of [25,40,55,70])for(const length of [.65,.8,.95]){
    const shapes=fit([...orbit(n,.55,.3),...leafRing(n,.53,length,bulge,twist*Math.PI/180,Math.PI/n)],.95)
    check('woven',{n,bulge,twist,length},[...shapes,circle(.95)])
  }
  // Retain existing authored constructions as independent controls.
  for(const r of JSON.parse(readFileSync('tests/fixtures/processingSpatial.json','utf8'))){
    const doc={...r.doc,shapes:r.doc.shapes.map(s=>({...s,ink:undefined}))},id='x'+rows.length,a=analyzeProcessing(doc,'fire',late),b=analyzeProcessing(doc,'fire',early)
    if(a.warning||a.eta<.999999)continue;documents.set(id,doc);rows.push({id,name:r.id,params:{control:true},E:a.factor,Y:a.yield,earlyE:b.factor,earlyY:b.yield,load:a.load,length:doc.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0),methods:a.methods.filter(x=>x.score>.03).map(x=>[x.id,x.score]),laws:a.spatial.map(x=>[x.id,x.score])})
  }
  const frontier=(xs,keyE='E',keyY='Y')=>xs.filter(a=>!xs.some(b=>b!==a&&b[keyE]>=a[keyE]&&b[keyY]>=a[keyY]&&(b[keyE]>a[keyE]||b[keyY]>a[keyY]))).sort((a,b)=>b[keyY]-a[keyY])
  const selected=new Set([...frontier(rows),...frontier(rows,'earlyE','earlyY'),...rows.filter(r=>r.params.control),...rows.toSorted((a,b)=>b.Y-a.Y).slice(0,10)].map(r=>r.id))
  const paint=(doc,amount,coverage,mode)=>{
    const lengths=doc.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0),fraction=Math.min(1,amount*coverage/L)
    return {...doc,shapes:doc.shapes.map((s,i)=>{
      const one=mode==='basic'?'fire':mode==='uniform'?'steam':s.prim==='circle'?'fire':'water'
      // Alternate both circle rings and noncircular rings when requested.
      const color=mode==='alternating'?(s.prim==='circle'&&Math.hypot(s.p.cx,s.p.cy)<1e-8?'steam':i%2?'water':'fire'):one
      return lengths[i]>0?{...s,ink:[{from:0,to:fraction,amounts:{[color]:amount*lengths[i]/L}}]}:s
    })}
  }
  const coloured=[]
  for(const id of selected)for(const amount of [0,40,80,160,400])for(const mode of amount?['basic','uniform','alternating','families']:['basic']){
    const doc=amount?paint(documents.get(id),amount,.4,mode):documents.get(id),recipe=mode==='basic'?'fire':'steam',a=analyzeProcessing(doc,recipe,late)
    const bill=inkBill(emptyDoc(),doc),total=Object.values(bill).reduce((a,b)=>a+b,0)
    assert.ok(Math.abs(total-amount)<1e-7)
    coloured.push({id,name:rows.find(r=>r.id===id).name,amount,mode,recipe,E:a.factor,Y:a.yield,load:a.load,bill,doc})
  }
  // Refine promising circle radii and nested sizes with several starting points.
  const circleSeeds=rows.filter(r=>r.name==='circle').toSorted((a,b)=>b.Y-a.Y).slice(0,6)
  for(const seed of circleSeeds){let best=seed
    for(const step of [.035,.012,.004])for(let pass=0;pass<2;pass++){
      const p=best.params,start=rows.length
      for(const dr of [-step,0,step])for(const di of [-step*4,0,step*4]){
        const ratio=p.ratio+dr,inner=p.inner+di;if(ratio<=Math.sin(Math.PI/p.n)||ratio>=1||inner<=0||inner>=1)continue
        const body=flower(p.n,ratio,.95),available=.95*(1-ratio)/(1+ratio)
        check('circle-refined',{n:p.n,ratio,inner},[...body.slice(0,-1),...fit(orbit(6,1,.67),available*inner),body.at(-1)])
      }
      best=rows.slice(start).reduce((b,r)=>r.Y>b.Y?r:b,best)
    }
    selected.add(best.id)
    for(const amount of [40,80,160,400])for(const mode of ['basic','uniform','alternating']){
      const doc=paint(documents.get(best.id),amount,.4,mode),recipe=mode==='basic'?'fire':'steam',a=analyzeProcessing(doc,recipe,late)
      coloured.push({id:best.id,name:best.name,amount,mode,recipe,E:a.factor,Y:a.yield,load:a.load,bill:inkBill(emptyDoc(),doc),doc})
    }
  }
  const compact=coloured.map(({doc,...r})=>r),candidates=[...selected].map(id=>({...rows.find(r=>r.id===id),doc:documents.get(id)}))
  const result={rules:'Current native analyzeProcessing; capacity 355, no overload; no price or gameplay changes.',contexts:{early:early.ink,late:late.ink},testedGeometry:rows.length,testedPaint:coloured.length,geometry:rows,frontier:frontier(rows),earlyFrontier:frontier(rows,'earlyE','earlyY'),paint:compact,candidates,
    sourceHashes:Object.fromEntries(['src/core/ink/processing.ts','src/core/ink/processing-foundation.ts','src/core/ink/processing-methods.ts','src/core/ink/processing-spatial.ts','src/content/economy/ink.ts','tools/audits/ink-extreme-search.mjs'].map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))}
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({output,geometry:rows.length,paint:coloured.length,frontier:result.frontier.map(({doc,...r})=>r),bestBasic:frontier(compact.filter(r=>r.recipe==='fire')).slice(0,8),bestSecondary:frontier(compact.filter(r=>r.recipe==='steam')).slice(0,8)}))
}finally{await server.close()}
