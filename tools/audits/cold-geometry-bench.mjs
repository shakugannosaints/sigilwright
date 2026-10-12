/** Instrumentation is injected only into this isolated SSR module graph. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createServer } from 'vite'
import { Session } from 'node:inspector/promises'
const [input,output]=process.argv.slice(2)
assert.ok(input&&output,'Usage: <save> <output>')
const hash=s=>createHash('sha256').update(s).digest('hex')
const source=fs.readFileSync(input,'utf8'),rows=[],stack=[],documents=new WeakMap()
const regions=[]
globalThis.__sigilRegion=({signature,...e})=>regions.push({...e,key:hash(signature),ids:stack.at(-1)?.ids})
let ids=new Map()
globalThis.__sigilAnalyze=(doc,ctx,opts,work)=>{
  let body=documents.get(doc);if(!body){body=hash(JSON.stringify(doc));documents.set(doc,body)}
  const row={body,ids:ids.get(body)??[],shapes:doc.shapes.length,
    context:{capacity:ctx.capacity,precision:ctx.precision,ward:ctx.wardTier,symCap:ctx.symCap,junctionCap:ctx.junctionCap,
      localSubLoad:!!ctx.localSubLoad,ins:ctx.ins,subEff:ctx.tune('core.sub.eff',1)},
    caller:new Error().stack.split('\n').slice(3,7).map(s=>s.trim()),rules:{},featuresMs:0,childrenMs:0}
  const start=performance.now();stack.push(row)
  try{return work()}finally{stack.pop();row.ms=performance.now()-start;row.selfMs=row.ms-row.childrenMs;if(stack.length)stack.at(-1).childrenMs+=row.ms;rows.push(row)}
}
globalThis.__sigilFeatures=work=>{const start=performance.now(),row=stack.at(-1),children=row?.childrenMs??0;try{return work()}finally{if(row)row.featuresMs+=performance.now()-start-(row.childrenMs-children)}}
const server=await createServer({server:{middlewareMode:true},plugins:[{name:'cold-analysis-trace',enforce:'pre',transform(code,id){
  if(id.replaceAll('\\','/').endsWith('/core/geometry/regions.ts'))return code
    .replace('const previous = physicalCache.get(signature)',"const previous = physicalCache.get(signature); globalThis.__sigilRegion({hit:!!previous,signature,entries:physicalCache.size,retained:physicalBytes})")
    .replace('if (bytes <= PHYSICAL_CACHE_BYTES)',"globalThis.__sigilRegion({bytes,signature}); if (bytes <= PHYSICAL_CACHE_BYTES)")
  if(!id.replaceAll('\\','/').endsWith('/core/sigil/analyze.ts'))return
  const line="return measurePerformance('solve', () => analyzeMeasured(doc, ctx, opts))"
  assert.ok(code.includes(line))
  return code.replace(line,"return globalThis.__sigilAnalyze(doc, ctx, opts, () => measurePerformance('solve', () => analyzeMeasured(doc, ctx, opts)))")
    .replace('const f = buildFeatures(canonicalSubDoc(doc, ctx), ctx, opts.tol)','const f = globalThis.__sigilFeatures(() => buildFeatures(canonicalSubDoc(doc, ctx), ctx, opts.tol))')
}}]})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const g=new Game(importSave(source))
  for(const [id,d]of Object.entries(g.state.designs)){const key=hash(JSON.stringify(d.doc));ids.set(key,[...(ids.get(key)??[]),id])}
  for(const rule of R.rules.all())for(const name of ['evaluate','recognize'])if(rule[name]){
    const original=rule[name];rule[name]=(...args)=>{const start=performance.now(),row=stack.at(-1);try{return original(...args)}finally{
      if(row){const key=rule.id+':'+name,value=row.rules[key]??{calls:0,ms:0};value.calls++;value.ms+=performance.now()-start;row.rules[key]=value}
    }}
  }
  for(const f of R.familiars.all())g.setFamiliarEnabled(f.id,false)
  g.setAutomation({supply:false,queue:[],target:''})
  const session=new Session();session.connect();await session.post('Profiler.enable');await session.post('Profiler.start')
  const start=performance.now(),rates=Object.fromEntries(Object.entries(g.produce).map(([id,n])=>[id,n.toString()])),ratesMs=performance.now()-start
  const payoutAt=performance.now(),payout=g.reforgeGain().toString(),payoutMs=performance.now()-payoutAt
  const result={inputSha256:hash(source),ratesMs,payoutMs,rates,payout,rows,regions}
  const {profile}=await session.post('Profiler.stop');session.disconnect()
  fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  fs.writeFileSync(output+'.cpuprofile',JSON.stringify(profile))
  console.log(JSON.stringify({ratesMs,payoutMs,analyses:rows.length,slowest:rows.toSorted((a,b)=>b.selfMs-a.selfMs).slice(0,8).map(r=>({...r,rules:Object.entries(r.rules).toSorted((a,b)=>b[1].ms-a[1].ms).slice(0,5)}))}))
}finally{delete globalThis.__sigilAnalyze;delete globalThis.__sigilFeatures;delete globalThis.__sigilRegion;await server.close()}
