import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-topology/search',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {documentFor,evaluate,orbit,rim}=await server.ssrLoadModule('/tools/design/processing-topology.ts')
  const rows=[]
  function run(circles,parameters){
    const s={circles,budget:400,stage:5,recipe:'fire',paint:'flat'},a=evaluate(documentFor(s),5,'fire')
    rows.push({...parameters,E:a.E,Y:a.Y,scarce:Math.min(a.E,.5*a.Y),abundant:Math.min(a.E,10*a.Y),cycles:a.cycles,couplings:a.couplings,roles:a.roles})
  }
  for(const n of [3,4,5,6,8])for(const ratio of [.52,.60,.68,.76,.84,.92]){
    const d=.93/(1+ratio),r=d*ratio;run([...orbit(n,d,r),rim()],{family:'single',n,d,r})
  }
  for(const r of [.29,.32,.35,.38])for(const d2 of [.075,.095,.115,.135,.155])for(const ratio2 of [.60,.72,.84]){
    const d=.95-r,r2=d2*ratio2
    run([...orbit(6,d,r),...orbit(6,d2,r2,Math.PI/6),rim(.98)],{family:'double',n:6,d,r,d2,r2})
  }
  const pareto=rows.filter(a=>!rows.some(b=>b.E>=a.E&&b.Y>=a.Y&&(b.E>a.E||b.Y>a.Y)))
  writeFileSync('docs/reviews/2026-10-11/processing-topology/search.json',JSON.stringify({status:'Bounded parameter scan of the proposed circle-only model, not global optimality.',count:rows.length,pareto,rows},null,2)+'\n')
  console.log(JSON.stringify({count:rows.length,pareto,bestScarce:rows.toSorted((a,b)=>b.scarce-a.scarce).slice(0,3),bestAbundant:rows.toSorted((a,b)=>b.abundant-a.abundant).slice(0,3)},null,2))
}finally{await server.close()}
