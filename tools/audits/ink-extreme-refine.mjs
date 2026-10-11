/** Multi-start native refinement of closed circle compositions and paid phase
 * arrangements. All scores use the current game's recovered context. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import assert from 'node:assert/strict'
const output=resolve(process.argv[2]??'F:/temp/codex/ink-extreme/refined.json')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/refine-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts')
  const {circle,rawCurved}=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const {orbit,fit}=await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const {radialCuts}=await server.ssrLoadModule('/tools/design/processing-methods-cases.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {inkBill}=await server.ssrLoadModule('/src/core/ink/pigment.ts'),{emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const g=new Game(importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8'))),ctx=g.ctx(),rows=[],docs=new Map(),seen=new Map()
  function build(p){
    const outer=fit(orbit(p.n,1,p.ratio),.95),clearance=.95*(1-p.ratio)/(1+p.ratio)
    const inner=fit(orbit(p.m,1,p.innerRatio,p.phase*Math.PI/p.n),clearance*p.size)
    const insets=p.insets?outer.map((a,i)=>{const b=outer[(i+1)%p.n],d=Math.hypot(a.p.cx-b.p.cx,a.p.cy-b.p.cy);return circle(a.p.r-d/2,(a.p.cx+b.p.cx)/2,(a.p.cy+b.p.cy)/2)}).filter(s=>s.p.r>.003):[]
    let shapes=[...outer,...inner,...insets,circle(.95)]
    if(p.cuts)shapes=radialCuts(shapes,p.n,.95,0,p.cuts===2)
    return rawCurved({shapes})
  }
  function check(p){const key=JSON.stringify(p);if(seen.has(key))return seen.get(key)
    const doc=build(p),a=analyzeProcessing(doc,'fire',ctx)
    if(a.warning||a.eta<.999999)return undefined
    const row={id:'r'+rows.length,name:'nested-circle-refined',params:p,E:a.factor,Y:a.yield,load:a.load,length:doc.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0)}
    rows.push(row);docs.set(row.id,doc);seen.set(key,row)
    if(rows.length%100===0)console.log(JSON.stringify({refinedGeometry:rows.length,bestY:Math.max(...rows.map(r=>r.Y))}))
    return row
  }
  for(const n of [4,6,8,10,12])for(const m of [n,6,8])for(const size of [.45,.6,.75,.9])for(const innerRatio of [.55,.7,.85])for(const insets of [false,true])for(const cuts of [0,1]){
    check({n,m,ratio:Math.sin(Math.PI/n)+(1-Math.sin(Math.PI/n))*.55,innerRatio,size,phase:0,insets,cuts})
  }
  const starts=rows.toSorted((a,b)=>b.Y-a.Y).filter((r,i,x)=>!x.slice(0,i).some(t=>t.params.n===r.params.n&&t.params.insets===r.params.insets)).slice(0,6),refinement=[]
  for(const seed of starts){let best=seed,history=[{Y:best.Y,params:best.params}]
    for(const step of [.07,.025,.008,.003])for(let repeat=0;repeat<2;repeat++){
      const previous=best
      for(const field of ['ratio','innerRatio','size'])for(const delta of [-step,step]){
        const p={...best.params,[field]:best.params[field]+delta}
        if(p.ratio<=Math.sin(Math.PI/p.n)||p.ratio>=.97||p.innerRatio<=Math.sin(Math.PI/p.m)||p.innerRatio>=.97||p.size<.25||p.size>.95)continue
        const candidate=check(p);if(candidate&&candidate.E>12&&candidate.Y>best.Y)best=candidate
      }
      history.push({step,Y:best.Y,params:best.params});if(best===previous)break
    }
    refinement.push({seed:seed.id,best:best.id,history})
  }
  const chosen=new Set([...rows.toSorted((a,b)=>b.Y-a.Y).slice(0,12),...refinement.map(r=>rows.find(x=>x.id===r.best))].map(r=>r.id)),painted=[]
  for(const id of chosen){const clean=docs.get(id),params=rows.find(r=>r.id===id).params,lengths=clean.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0)
    for(const amount of [0,40,80,160,400])for(const mode of amount?['basic','uniform','alternating','opposed-layers']:['basic']){
      const fraction=Math.min(1,amount*ctx.ink.coverage/L),recipe=mode==='basic'?'fire':'steam'
      const doc=amount?{...clean,shapes:clean.shapes.map((s,i)=>{const color=mode==='basic'?'fire':mode==='uniform'||i>=params.n+params.m?'steam':(i+(mode==='opposed-layers'&&i>=params.n?1:0))%2?'water':'fire';return {...s,ink:[{from:0,to:fraction,amounts:{[color]:amount*lengths[i]/L}}]}})}:clean
      const a=analyzeProcessing(doc,recipe,ctx),bill=inkBill(emptyDoc(),doc);assert.ok(Math.abs(Object.values(bill).reduce((a,b)=>a+b,0)-amount)<1e-6)
      painted.push({id,amount,mode,recipe,E:a.factor,Y:a.yield,bill,doc})
    }
  }
  const candidates=[...chosen].map(id=>({...rows.find(r=>r.id===id),doc:docs.get(id)})),frontier=painted.filter(a=>!painted.some(b=>b!==a&&b.recipe===a.recipe&&b.E>=a.E&&b.Y>=a.Y&&(b.E>a.E||b.Y>a.Y)))
  mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify({testedGeometry:rows.length,testedPaint:painted.length,geometry:rows,refinement,candidates,painted:painted.map(({doc,...r})=>r),frontier:frontier.map(({doc,...r})=>r)},null,2)+'\n')
  console.log(JSON.stringify({output,geometry:rows.length,paint:painted.length,best:rows.toSorted((a,b)=>b.Y-a.Y).slice(0,3),frontier:frontier.map(({doc,...r})=>r)}))
}finally{await server.close()}
