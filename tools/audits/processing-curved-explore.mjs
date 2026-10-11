/** Bounded exploration of existing-tool curved contours, proposal model only. */
import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const out=resolve('docs/reviews/2026-10-11/processing-curved')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-curved/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const old=await server.ssrLoadModule('/tools/design/processing-topology.ts')
  const rows=[]
  for(const s of old.candidates().filter(x=>['flower-six','phase-aligned','phase-staggered','branch-throughput','steam-roles'].includes(x.id))){
    const doc=old.documentFor(s),stage=s.recipe==='steam'?5:s.stage,a=old.evaluate(doc,stage,s.recipe),b=m.evaluateCurved(doc,stage,s.recipe)
    console.log('Baseline',s.id,JSON.stringify({old:[a.E,a.Y,a.cycles,a.couplings],curved:[b.E,b.Y,b.cycles,b.couplings]}))
  }
  let i=0
  for(const n of [4,6,8])for(const d of [.42,.52,.62])for(const length of [.55,.75,.95])for(const bulge of [.16,.24,.32])for(const twist of [0,Math.PI/4,Math.PI/2]){
    const s={id:`leaf-${i++}`,name:'弧叶候选',route:'弧叶',stage:6,budget:400,shapes:[...m.leafRing(n,d,length,bulge,twist),m.circle(.98)],note:'有界扫描'}
    const doc=m.documentCurved(s),{geometry,outlineData,evidence,...a}=m.evaluateCurved(doc,6)
    rows.push({id:s.id,n,d,chordLength:length,bulge,twist,family:'leaf',...a});if(i%30===0)console.log('Scanned',i)
  }
  for(const n of [4,6,8])for(const radius of [.40,.55,.70])for(const width of [.12,.20,.28])for(const ratio of [1.15,1.40]){
    const sweep=Math.PI*2/n*ratio,s={id:`ribbon-${i++}`,name:'弧带候选',route:'弧带',stage:6,budget:400,shapes:[...m.ribbonRing(n,radius,width,sweep),m.circle(.98)],note:'有界扫描'}
    const doc=m.documentCurved(s),{geometry,outlineData,evidence,...a}=m.evaluateCurved(doc,6)
    rows.push({id:s.id,n,radius,width,ratio,family:'ribbon',...a});if(i%30===0)console.log('Scanned',i)
  }
  for(const n of [6,8])for(const radius of [.45,.60,.72])for(const width of [.16,.24,.32])for(const ratio of [1.3,1.7])for(const offset of [-.12,.12]){
    const s={id:`crescent-${i++}`,name:'新月带候选',route:'弧带',stage:6,budget:400,shapes:[...m.crescentRing(n,radius,width,Math.PI*2/n*ratio,offset),m.circle(.98)],note:'有界扫描'}
    const doc=m.documentCurved(s),{geometry,outlineData,evidence,...a}=m.evaluateCurved(doc,6)
    rows.push({id:s.id,n,radius,width,ratio,offset,family:'crescent',...a});if(i%30===0)console.log('Scanned',i)
  }
  const pick=family=>({throughput:rows.filter(r=>r.family===family&&r.cycles>0).sort((a,b)=>b.E-a.E).slice(0,8),scarce:rows.filter(r=>r.family===family&&r.cycles>0).sort((a,b)=>Math.min(b.E,.5*b.Y)-Math.min(a.E,.5*a.Y)).slice(0,8)})
  mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'search.json'),JSON.stringify({status:'Bounded proposal search, not a global optimum',candidates:rows.length,leaf:pick('leaf'),ribbon:pick('ribbon'),crescent:pick('crescent'),rows},null,2)+'\n')
  const brief=family=>Object.fromEntries(Object.entries(pick(family)).map(([k,rs])=>[k,rs.slice(0,3).map(({roles,...r})=>r)]))
  console.log(JSON.stringify({candidates:rows.length,leaf:brief('leaf'),ribbon:brief('ribbon'),crescent:brief('crescent')},null,2))
}finally{await server.close()}
