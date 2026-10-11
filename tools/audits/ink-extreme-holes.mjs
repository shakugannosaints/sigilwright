/** Probe the remaining contour budget with real, separately enclosed holes. */
import{createServer}from'vite'
import{readFileSync,writeFileSync}from'node:fs'
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/holes-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const{Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave}=await server.ssrLoadModule('/src/core/save/save.ts'),{addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts'),{analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const g=new Game(importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8'))),input=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/combined.json','utf8')),rows=[]
  for(const base of input.candidates.filter(c=>c.params.insets))for(const count of [2,3,4])for(const radius of [.18,.25,.32])for(const offset of [.4,.55]){
    const p=base.params;if(base.doc.shapes.length+count*p.n>64||offset+radius>=.96||2*offset*Math.sin(Math.PI/count)<=2*radius)continue
    let doc=base.doc
    for(const parent of base.doc.shapes.slice(p.n+p.m,p.n+p.m+p.n))for(let i=0;i<count;i++){const theta=2*Math.PI*i/count;doc=addShape(doc,'circle',{cx:parent.p.cx+offset*parent.p.r*Math.cos(theta),cy:parent.p.cy+offset*parent.p.r*Math.sin(theta),r:radius*parent.p.r}).doc}
    const a=analyzeProcessing(doc,'fire',g.ctx());if(a.warning||a.eta<.999999)continue
    rows.push({id:'h'+rows.length,name:'nested-circle-holes',params:{...p,holes:count,holeRadius:radius,holeOffset:offset},doc,E:a.factor,Y:a.yield,load:a.load,length:doc.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0)})
  }
  const frontier=rows.filter(a=>!rows.some(b=>b!==a&&b.E>=a.E&&b.Y>=a.Y&&(b.E>a.E||b.Y>a.Y)))
  input.candidates.push(...frontier);input.holeProbe=rows.map(({doc,...r})=>r)
  writeFileSync('F:/temp/codex/ink-extreme/combined.json',JSON.stringify(input,null,2)+'\n')
  writeFileSync('F:/temp/codex/ink-extreme/holes.json',JSON.stringify({count:rows.length,frontier:frontier.map(({doc,...r})=>r),rows:rows.map(({doc,...r})=>r)},null,2)+'\n')
  console.log(JSON.stringify({count:rows.length,frontier:frontier.map(({doc,...r})=>r)}))
}finally{await server.close()}
