/** Preserve partial/experimental runs without presenting them as acceptance. */
import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs'
import {resolve,dirname,basename} from 'node:path'
import {gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'

const [destination,input]=process.argv.slice(2)
if(!destination || !input)throw new Error('archive-diagnostic.mjs <directory> <run.json>')
const out=resolve(destination),source=resolve(input),root=dirname(source),label=basename(source,'.json')
mkdirSync(`${out}/data`,{recursive:true})
const bytes=readFileSync(source),run=JSON.parse(bytes)
const hash=data=>createHash('sha256').update(data).digest('hex')
writeFileSync(`${out}/data/${label}.json.gz`,gzipSync(bytes,{level:9}))
const checkpoints=readdirSync(root).filter(name=>name.startsWith(`${label}-`)&&name.endsWith('.txt')).map(name=>{
 const save=readFileSync(`${root}/${name}`)
 writeFileSync(`${out}/data/${name}.gz`,gzipSync(save,{level:9}))
 return {file:`data/${name}.gz`,sha256:hash(save),bytes:save.length}
})
const drift=Object.entries(run.sourceHashes??{}).filter(([path,value])=>{try{return hash(readFileSync(path))!==value}catch{return true}}).map(([path])=>path)
const meaningful=(run.valuablePurchases??[]).map(p=>p.t).sort((a,b)=>a-b)
const summary={boundary:'Diagnostic only. Partial, training, resumed and source-drift runs cannot certify the current complete campaign.',
 source:`data/${label}.json.gz`,sha256:hash(bytes),economyVersion:run.economyVersion,cohort:run.cohort,strategy:run.strategy,
 freshSave:run.freshSave,priceDesign:run.priceDesign,priceMap:run.priceMap,tuning:run.tuning,dt:run.dt,
 hours:run.hours,termination:run.termination,ending:run.ending,chapters:run.chapters,sourceDrift:drift,
 operationCounts:run.operationCounts,valuablePurchases:meaningful.length,
 maximumGrowthGapSeconds:Math.max(0,...meaningful.slice(1).map((t,i)=>t-meaningful[i])),
 firstReforge:run.resets?.find(r=>r.method==='reforge'),transitions:run.transitions,
 unities:run.resets?.filter(r=>r.method==='unify').length,checkpoints}
writeFileSync(`${out}/data/${label}-summary.json`,JSON.stringify(summary,null,2))
console.log(JSON.stringify({source:summary.source,hours:run.hours,chapters:run.chapters?.map(c=>c.duration),checkpoints:checkpoints.length,sourceDrift:drift.length}))
