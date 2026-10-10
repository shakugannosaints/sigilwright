import { createServer } from 'vite'
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
const out = resolve('docs/reviews/2026-10-11/processing-routes')
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile:false, cacheDir:'F:/temp/codex/sigilwright-processing-routes/search-vite', server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { defaultContext } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { analyzeProcessing } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { orbit, ring, radialCoat, wheel, starSeal, bilateral } = await server.ssrLoadModule('/tests/fixtures/processingShowcase.ts')
  const { coat, route } = await server.ssrLoadModule('/tests/fixtures/processingExamples.ts')
  const ctx=defaultContext({capacity:355,precision:0,symCap:20,junctionCap:20,ink:{coverage:.1,power:1,similar:true,opposite:true,geometry:true,processingStage:3}})
  const results=[]
  const check=(family,params,doc,recipe='fire')=>{
    const a=analyzeProcessing(doc,recipe,ctx)
    results.push({family,params,recipe,speed:a.factor,yield:a.yield,roles:a.roles,load:a.load,shapeCount:doc.shapes.length})
  }
  for(const inner of [.4,.55,.64,.68,.75,.85]) check('rings',{inner},coat(ring(ring(emptyDoc(),.96),inner),220))
  for(const n of [3,4,6,8]) for(const distance of [.36,.44,.52,.6]) for(const relative of [.7,1]) {
    const radius=Math.min(.959-distance,distance*relative)
    check('flower',{n,distance,radius},radialCoat(orbit(n,distance,radius),n,220))
  }
  for(const n of [2,4,6,8]) for(const radius of [0,.4,.62,.76]) check('wheel',{n,radius},wheel(n,radius?[radius]:[],220),'steam')
  for(const R of [.6,.72,.84]) for(const inner of [0,.2,.35]) check('star',{R,inner},radialCoat(starSeal(R,inner),6,220))
  for(const R of [.6,.72,.84]) for(const inner of [0,.2,.35]) {
    let doc=starSeal(R,inner,.88)
    for(let i=0;i<6;i++) {const a=Math.PI/2+i*Math.PI/3; doc=route(doc,[[R*Math.cos(a),R*Math.sin(a)],[.88*Math.cos(a),.88*Math.sin(a)]])}
    check('star-closed',{R,inner},radialCoat(doc,6,220))
  }
  for(const n of [3,4,6,8]) for(const distance of [.44,.52,.6]) check('flower-tangent',{n,distance,radius:.96-distance},radialCoat(orbit(n,distance,.96-distance),n,220))
  for(const n of [4,6]) for(const center of [0,.16,.3,.44]) {
    const doc=orbit(n,.44,.44,center)
    check('central-flower',{n,center},radialCoat(doc,n,220))
    check('bilateral',{n,center},bilateral(doc,220),'steam')
  }
  writeFileSync(resolve(out,'search.json'),JSON.stringify({context:ctx.ink,limitation:'Bounded parameter search; fixed 220 pigment and capacity 355. Not global optimality or a full playthrough.',results},null,2)+'\n')
  for(const family of [...new Set(results.map(r=>r.family))]) console.log(family,JSON.stringify(results.filter(r=>r.family===family).sort((a,b)=>b.yield-a.yield).slice(0,3)))
}finally{await server.close()}
