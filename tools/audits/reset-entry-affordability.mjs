/** Reprice archived reference checkpoints with current game code; never simulates time.
 * Run from repository root: node tools/audits/reset-entry-affordability.mjs [OUTPUT_DIRECTORY] [--allow-repricing] [--entries=ROUTE_ARCHIVE]
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
const output = process.argv[2] ?? 'docs/reviews/2026-10-06/reset-entry-affordability'
const allowRepricing = process.argv.includes('--allow-repricing')
const routeRoot = process.argv.find(arg=>arg.startsWith('--entries='))?.slice('--entries='.length)
  ?? 'docs/reviews/2026-10-06/chapter4-pacing/data'
mkdirSync(output, { recursive: true })
const server = await createServer({ root:process.cwd(),configFile:false, server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom' })
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
 const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
 const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
 const { albumCommission } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
 const template = new Game(), Decimal = template.state.res.mana.constructor
 const root='docs/reviews/2026-10-06/amplifier-progression-v7/data'
 const load = path => new Game(deserialize(gunzipSync(readFileSync(path)).toString()))
 const sum = xs => xs.reduce((s,n)=>s.add(n),new Decimal(0))
 const hash = bytes => createHash('sha256').update(bytes).digest('hex')
 const prefixHashes = ['ordinary','skilled','dense'].map(name => hash(gunzipSync(readFileSync(`${root}/${name}-prefix.json.gz`))))
 if(new Set(prefixHashes).size!==1)throw Error('Early-route evidence changed: reassess shared-prefix conclusion')
 const sourceComparisons=[]
 const charts=Object.fromEntries(['I','II','III','IV','V','crown'].map(sky=>[sky,{currency:template.starCurrency(R.stars.all().find(s=>(s.sky??'I')===sky).id),count:R.stars.all().filter(s=>(s.sky??'I')===sky).length,total:sum(R.stars.all().filter(s=>(s.sky??'I')===sky).map(s=>s.cost)).toString()}]))
 console.log('CHARTS',JSON.stringify(charts))
 const rows=[]
 for (const [method,sky] of [['reforge','I'],['ascend','crown']]) {
  const g=load(`${root}/ordinary/prefix/before-${method}.txt.gz`)
  const gain=g[method==='reforge'?'reforgeGain':'ascendGain'](), currency=method==='reforge'?'stardust':'crown'
  const row={method,gain:gain.toString(),beforeWallet:g.state.res[currency].toString(),t:g.state.life.playTime,ward:g.state.ward,sky}
  row.payout=g[method]().toString(); row.afterWallet=g.state.res[currency].toString()
  if(row.payout!==row.gain)throw Error(`${method}: preview/payout mismatch`)
  row.remainingCost=sum(R.stars.all().filter(s=>(s.sky??'I')===sky&&!g.state.stars.includes(s.id)).map(s=>g.starCost(s.id))).toString()
  const wallet=g.state.res[currency]
  row.bought=g.lightAll(sky);row.total=charts[sky].count;row.remainingWallet=g.state.res[currency].toString();row.currentlyPurchasableChartCost=wallet.sub(g.state.res[currency]).toString()
  rows.push(row); console.log('RESET',JSON.stringify(row))
 }
 const unities=[], entries=[]
 for(const name of ['ordinary','skilled','dense']){
  const result=JSON.parse(gunzipSync(readFileSync(`${routeRoot}/${name}/result.json.gz`)))
  const differences=Object.entries(result.sourceSHA256).filter(([path,expected])=>{
   const bytes=readFileSync(path)
   return hash(bytes)!==expected&&hash(bytes.toString().replaceAll('\r\n','\n'))!==expected
  }).map(([path])=>path)
  sourceComparisons.push({name,differences})
  // Explicit frozen-state comparison after the chart redesign. Prestige ledgers,
  // resource production, geometry and transfer contracts must still match.
  const repricing = new Set(['src/content/economy/balance.ts','src/content/economy/pricing.ts',
    'src/content/economy/chapter4.ts','src/content/economy/chapter5.ts',
    'src/core/economy/game.ts','src/core/economy/types.ts'])
  if(differences.some(path=>path.startsWith('src/')&&!(allowRepricing&&repricing.has(path))))throw Error(`Archived game rules drifted: ${name}: ${differences}`)
  const e=result.events.find(e=>e.kind==='unity')
  const g=load(`${routeRoot}/${name}/first-unity-funding.txt.gz`)
  const preview=g.unityGain().toString(), payout=g.unify().toString(), wallet=g.state.res.seal
  if(preview!==payout)throw Error('Unity preview/payout mismatch')
  const bought=[]
  let change=true
  while(change){change=false;for(const u of R.upgrades.all().filter(u=>u.group==='rewrite'&&u.max!==undefined)){
   if(g.buyUpgrade(u.id,true)){bought.push(u.id);change=true}
  }}
  const row={name,recorded:e.payout,preview,payout,snapshotTime:g.state.life.playTime,eventTime:e.t,rewritePurchases:bought,spent:wallet.sub(g.state.res.seal).toString(),remaining:g.state.res.seal.toString()}
  unities.push(row);console.log('UNITY',JSON.stringify(row))
  for(const ward of [2,3,4,5,6]){
   const h=ward<4?load(`${root}/${name}/prefix/before-ward${ward}.txt.gz`):load(`${routeRoot}/${name}/${ward===4?'entry':`ward${ward}`}.txt.gz`)
   if(ward<4&&!h.advanceWard())throw Error('Cannot advance archived entry')
   const sky=['','I','II','III','IV','V'][ward]??null
   const entry={name,ward,t:h.state.life.playTime,wallet:Object.fromEntries(['mana','insight','aether','stardust','crown','seal'].map(k=>[k,h.state.res[k].toString()])),reforge:h.reforgeGain().toString(),ascend:h.ascendGain().toString(),unity:h.unityGain().toString(),requirements:h.wardRequirements(),canAdvanceBefore:h.canAdvanceWard()}
   if(sky){entry.sky=sky;entry.chartRemaining=sum(R.stars.all().filter(s=>(s.sky??'I')===sky&&!h.state.stars.includes(s.id)).map(s=>h.starCost(s.id))).toString();entry.chartAlreadyOwned=R.stars.all().filter(s=>(s.sky??'I')===sky&&h.state.stars.includes(s.id)).length;entry.instantStars=h.lightAll(sky);entry.chartCount=charts[sky].count
    const j=new Game(deserialize((await server.ssrLoadModule('/src/core/save/save.ts')).serialize(h.state)))
    entry.immediateReforgePayout=j.reforge().toString();entry.starsAfterImmediateReforge=j.lightAll(sky);entry.ownedAfterImmediateReforge=R.stars.all().filter(s=>(s.sky??'I')===sky&&j.state.stars.includes(s.id)).length
   }
   entry.researchPrices=Object.fromEntries(R.research.all().filter(r=>!r.retired&&r.tier===ward&&!h.hasResearch(r.id)).map(r=>[r.id,Object.fromEntries(Object.entries(h.researchCost(r.id)).map(([k,v])=>[k,v.toString()]))]))
   if(ward===6){const total={};for(let i=0;i<7;i++)for(const [k,v]of Object.entries(albumCommission(h,i,3)))total[k]=(total[k]??new Decimal(0)).add(v);entry.graduationCommissions=Object.fromEntries(Object.entries(total).map(([k,v])=>[k,v.toString()]))}
   const research=[];let pass=true,guard=0
   while(pass&&guard++<100){pass=false;for(const r of R.research.all().filter(r=>!r.retired)){if(h.research(r.id)){research.push(r.id);pass=true}}}
   entry.instantResearch=research;entry.canAdvanceAfter=h.canAdvanceWard();entry.requirementsAfter=h.wardRequirements()
   if(h.state.life.playTime!==entry.t)throw Error('Probe unexpectedly advanced time')
   entries.push(entry);console.log('ENTRY',name,ward,entry.instantStars??'-',entry.instantResearch.length)
  }
 }
 writeFileSync(`${output}/results.json`,JSON.stringify({ source: execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(), allowRepricing, routeRoot, method:'Current Game methods on archived unfunded reference checkpoints; no time advancement or production. Historical unity events may follow funding/recovery after the saved snapshot; both timestamps are reported independently.', prefixHashes, sourceComparisons,charts,resets:rows,unities,entries},null,2))
}finally{await server.close()}
