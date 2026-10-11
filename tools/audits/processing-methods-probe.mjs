import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
const out='F:/temp/codex/sigilwright-processing-methods'
mkdirSync(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:out+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-methods.ts'),c=await server.ssrLoadModule('/tools/design/processing-methods-cases.ts')
  const rows=[]
  for(const s of c.methodCases()){
    const doc=c.methodDocument(s),r=m.evaluateMethods(doc,4,s.recipe)
    const row={id:s.id,name:s.name,target:s.target,kind:r.kind,E:r.E,Y:r.Y,baseE:r.baseE,baseY:r.baseY,eta:r.eta,length:r.length,methods:r.ledger.filter(x=>x.score>1e-6).map(({id,score,deltaE,withoutY})=>({id,score,deltaE,withoutY})),proofs:r.proofs,doc}
    rows.push(row);console.log(s.id,r.kind,'E',r.E.toFixed(3),'Y',r.Y.toFixed(3),row.methods.map(x=>x.id+':'+x.score.toFixed(3)).join(' '))
  }
  writeFileSync(out+'/probe.json',JSON.stringify(rows,null,2)+'\n')
}finally{await server.close()}
