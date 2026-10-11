/** Reproducible shortlist: multi-start geometry plus the current Pareto
 * frontier of the complete pre-existing method/composition catalogue. */
import{readFileSync,writeFileSync}from'node:fs'
const seed=process.argv.includes('--seed')
const finalists=process.argv.includes('--finalists')
const out=process.argv.slice(2).find(arg=>!arg.startsWith('--'))??`F:/temp/codex/ink-extreme/${seed?'combined':finalists?'finalists':'candidates'}.json`
const broad=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/search.json','utf8')),refined=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/refined.json','utf8'))
if(finalists){
  const input=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/candidates.json','utf8'))
  // Every actual winner in the wide native replay, plus the refined twelve-
  // petal alternative. Keep the original 27-document catalogue separately.
  const ids=new Set(['r398','r340','x506','x509','h4','lib-mixed-balanced','lib-cluster-8','x103'])
  const candidates=input.candidates.filter(r=>ids.has(r.id))
  if(candidates.length!==8)throw Error('Incomplete finalist catalogue')
  writeFileSync(out,JSON.stringify({...input,candidates,shortlist:{kind:'Seven winners from the wide native replay plus the refined twelve-petal control.',parentCount:input.candidates.length}},null,2)+'\n')
  console.log(JSON.stringify({out,candidates:candidates.length,finalists:true}))
  process.exit(0)
}
if(seed){
  const groups=new Map()
  for(const row of refined.candidates){const key=JSON.stringify([row.params.n,row.params.m,row.params.cuts,row.params.insets]);if(!groups.has(key)||row.Y>groups.get(key).Y)groups.set(key,row)}
  const candidates=[...groups.values(),...['x91','x506','x509'].map(id=>{const row=broad.candidates.find(r=>r.id===id);if(!row)throw new Error(`Missing seed candidate ${id}`);return row})]
  writeFileSync(out,JSON.stringify({...refined,candidates,searchSources:{broadGeometry:broad.testedGeometry,broadPaint:broad.testedPaint,refinedGeometry:refined.testedGeometry,refinedPaint:refined.testedPaint}},null,2)+'\n')
  console.log(JSON.stringify({out,candidates:candidates.length,seed:true}))
  process.exit(0)
}
const holes=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/combined.json','utf8')),library=JSON.parse(readFileSync('F:/temp/codex/ink-extreme/library.json','utf8'))
const frontier=xs=>xs.filter(a=>!xs.some(b=>b!==a&&b.E>=a.E&&b.Y>=a.Y&&(b.E>a.E||b.Y>a.Y)))
const candidates=[],add=r=>{if(!candidates.some(x=>x.id===r.id))candidates.push(r)}
for(const r of holes.candidates)add(r)
for(const amount of [0,400])for(const r of frontier(library.rows.filter(r=>r.amount===amount&&!r.warning&&r.eta>=.999999))){
  const sample=JSON.parse(readFileSync(r.path,'utf8')).rows.find(s=>s.id===r.id)
  add({id:'lib-'+r.id,name:sample.name,params:{library:r.id},E:r.E,Y:r.Y,load:r.load,doc:{...sample.doc,shapes:sample.doc.shapes.map(s=>({...s,ink:undefined}))}})
}
// Preserve widely separated early speed/material alternatives, rather than
// filling the runtime shortlist with near-identical rounded coordinates.
for(const e of [1.15,1.6,2.05,2.5]){const row=broad.earlyFrontier.filter(r=>r.earlyE>=e).sort((a,b)=>b.earlyY-a.earlyY)[0];if(row){const r=broad.candidates.find(r=>r.id===row.id);if(r)add(r)}}
const result={...holes,candidates,searchSources:{broadGeometry:broad.testedGeometry,broadPaint:broad.testedPaint,refinedGeometry:refined.testedGeometry,refinedPaint:refined.testedPaint,holeGeometry:holes.holeProbe.length,libraryCases:library.rows.length}}
writeFileSync(out,JSON.stringify(result,null,2)+'\n');console.log(JSON.stringify({out,candidates:candidates.length,library:candidates.filter(r=>r.params.library).map(({doc,...r})=>r)}))
