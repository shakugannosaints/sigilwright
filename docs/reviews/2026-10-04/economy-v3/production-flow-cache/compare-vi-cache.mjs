import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
const [beforeFile,afterFile,output]=process.argv.slice(2)
if(!beforeFile||!afterFile||!output)throw Error('compare-vi-cache.mjs <before> <after> <output>')
const hash=b=>createHash('sha256').update(b).digest('hex'), aBytes=readFileSync(beforeFile),bBytes=readFileSync(afterFile)
const a=JSON.parse(aBytes),b=JSON.parse(bBytes),same=(x,y)=>JSON.stringify(x)===JSON.stringify(y)
const fields=['hours','ending','termination','chapters','transitions','snapshots','purchases','valuablePurchases','growthPurchases','resets','capabilities','events','constructionSet','final','operationCounts','actions','configurations','unavailableMechanisms']
const parameters=['strategy','cohort','dt','maxHours','priceDesign','generativeSearch','priceProfile','inputPriceProfile','inputFiles','pacingTarget']
const diffs=Object.fromEntries(fields.map(k=>[k,same(a[k],b[k])])),params=Object.fromEntries(parameters.map(k=>[k,same(a[k],b[k])]))
const differences=[]
function inspect(x,y,path){if(same(x,y))return;if(x&&y&&typeof x==='object'&&typeof y==='object'){for(const k of new Set([...Object.keys(x),...Object.keys(y)]))inspect(x[k],y[k],`${path}.${k}`)}else if(differences.length<40)differences.push({path,before:x,after:y})}
for(const k of fields)if(!diffs[k])inspect(a[k],b[k],k)
function profile(file){const dir=file.slice(0,file.lastIndexOf('/')),name=readdirSync(dir).find(n=>n.endsWith('.cpuprofile'));if(!name)return null;const bytes=readFileSync(`${dir}/${name}`),p=JSON.parse(bytes),nodes=new Map(p.nodes.map(n=>[n.id,n])),sums=new Map();for(let i=0;i<p.samples.length;i++){const f=nodes.get(p.samples[i]).callFrame,key=`${f.functionName} ${f.url}`;sums.set(key,(sums.get(key)||0)+(p.timeDeltas[i]||0)/1e6)}return{file:name,sha256:hash(bytes),topSelfSeconds:[...sums].sort((a,b)=>b[1]-a[1]).slice(0,20)}}
const proof={boundary:'Unfunded actual VI-entry 60-game-second regression using the same partial observed price input. Later unmeasured prices fall back to the current candidate table. This is neither a fresh campaign nor a controlled performance comparison; concurrent workloads vary.',
before:{file:beforeFile,sha256:hash(aBytes),wallSeconds:a.wallSeconds,timers:a.performanceTimers,profile:profile(beforeFile)},after:{file:afterFile,sha256:hash(bBytes),wallSeconds:b.wallSeconds,timers:b.performanceTimers,profile:profile(afterFile)},
sourceChanges:[...new Set([...Object.keys(a.sourceHashes),...Object.keys(b.sourceHashes)])].filter(p=>a.sourceHashes[p]!==b.sourceHashes[p]),parameters:params,comparisons:diffs,differences,
operations:{purchases:b.purchases.length,resets:b.resets.length,constructionCandidates:b.constructionSet.length,events:b.events.length}}
writeFileSync(output,JSON.stringify(proof,null,2)+'\n')
console.log(JSON.stringify({sourceChanges:proof.sourceChanges,parameters:params,comparisons:diffs,differences,wall:[a.wallSeconds,b.wallSeconds],operations:proof.operations}))
if(Object.values(params).some(v=>!v)||Object.values(diffs).some(v=>!v))process.exitCode=1
