/** Check every prior method/composition sample under the current native rules. */
import{createServer}from'vite'
import{readFileSync,writeFileSync}from'node:fs'
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/library-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const{Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave}=await server.ssrLoadModule('/src/core/save/save.ts'),{analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const g=new Game(importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8'))),rows=[]
  for(const path of ['docs/reviews/2026-10-11/processing-methods/results.json','docs/reviews/2026-10-11/processing-combinations/results.json']){
    const input=JSON.parse(readFileSync(path,'utf8')),samples=input.rows??input.results??[]
    for(const r of samples){if(!r.doc)continue
      const clean={...r.doc,shapes:r.doc.shapes.map(s=>({...s,ink:undefined}))},lengths=clean.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0)
      for(const amount of [0,400]){
        const doc=amount?{...clean,shapes:clean.shapes.map((s,i)=>({...s,ink:lengths[i]?[{from:0,to:Math.min(1,400*g.ctx().ink.coverage/L),amounts:{fire:400*lengths[i]/L}}]:undefined}))}:clean
        const a=analyzeProcessing(doc,'fire',g.ctx());rows.push({id:r.id,path,amount,E:a.factor,Y:a.yield,load:a.load,warning:a.warning,eta:a.eta})
      }
    }
  }
  writeFileSync('F:/temp/codex/ink-extreme/library.json',JSON.stringify({kind:'Current native method-library controls, no funding claim.',rows},null,2)+'\n')
  console.log(JSON.stringify({cases:rows.length,bestYield:rows.toSorted((a,b)=>b.Y-a.Y).slice(0,8),bestSpeed:rows.toSorted((a,b)=>b.E-a.E).slice(0,5)}))
}finally{await server.close()}
