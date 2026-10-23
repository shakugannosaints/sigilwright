/** node tools/audits/verify-growth-campaign.mjs CAMPAIGN_DIRECTORY [OUTPUT]
 * Reopens both completed paid routes through untransformed production modules. */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve, join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
import { verifyCampaignDebit } from './campaign-evidence.mjs'
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
if (!process.argv[2]) throw Error('Supply a directory containing ordinary and skilled campaigns')
const base = resolve(process.argv[2]), out = resolve(process.argv[3] ?? join(base, 'native-verification'))
mkdirSync(out, { recursive: true })
const auditVersion = 3
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const verifierSHA256 = sha(Buffer.concat([readFileSync(fileURLToPath(import.meta.url)), readFileSync(join(root,'tools/audits/campaign-evidence.mjs'))]))
const result = { checkedAt:new Date().toISOString(), mode:'read-only native checkpoint validation; no tick, purchase, save or campaign replay', runs:[], errors:[] }
const output = join(out,'verification.json')
const persist = () => writeFileSync(output, JSON.stringify(result,null,2)+'\n')
async function readJson(file) {
  for (let attempt=0;attempt<5;attempt++) {
    try { const bytes=await readFile(file);return { value:JSON.parse(bytes),sha256:sha(bytes) } }
    catch(error) { if(attempt===4)throw error;await new Promise(r=>setTimeout(r,200)) }
  }
}
// Use the unmodified production source. No simulator transform plugins.
const server = await createServer({ root, configFile:false, cacheDir:join(out,'.vite'), optimizeDeps:{noDiscovery:true,include:[]},
  resolve:{ alias:{ 'break_eternity.js':join(root,'node_modules/break_eternity.js/dist/break_eternity.esm.js') } },
  server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize,serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { endingReached,GRADUATION_TASKS } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const { PLANAR_PRICES } = await server.ssrLoadModule('/src/content/economy/planar-prices.ts')
  const structureIds=['wheel','petals','tangent','align','outlets'].map(id=>'r.amp.'+id)
  const leyResearchIds=['r.ley.tangent','r.ley.orbit','r.ley.junction','r.d.ley.spellcraft']
  const leyStarIds=['tangent','orbit','junction'].map(id=>'s5.spellcraft.'+id)
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const Decimal = (await server.ssrLoadModule('break_eternity.js')).default
  const D = value=>new Decimal(value)
  const checkedFiles = new Map()
  for (const cohort of ['ordinary','skilled']) {
    const prefixPath=join(base,cohort,'prefix',cohort+'.json'),routePath=join(base,cohort,'route/result.json')
    const prefixRead=await readJson(prefixPath),routeRead=await readJson(routePath),p=prefixRead.value,r=routeRead.value
    const row={cohort,prefixReportSha256:prefixRead.sha256,routeReportSha256:routeRead.sha256,
      reported:{completed:!!r.completed,ending:!!r.ending,lastEvent:r.events?.at(-1)?.kind,ward:r.events?.at(-1)?.ward,time:r.events?.at(-1)?.t},checks:[],failures:[],snapshots:[]}
    result.runs.push(row)
    const check=(ok,label,detail)=>{row.checks.push({label,ok:!!ok,...(detail===undefined?{}:{detail})});if(!ok)row.failures.push({label,detail})}
    check(r.completed === true && r.ending === true, 'complete graduated campaign')
    check(p.freshSave===true&&!p.priceDesign&&!p.tuning&&!p.priceMap&&!Object.keys(p.inputFiles??{}).length&&p.termination==='stage_stop','untuned fresh prefix')
    check(r.compile===false&&!r.quoteColors&&!r.quoteElements&&!r.trainingPrices,'fixed-price continuation')
    const union=new Set([...Object.keys(p.sourceHashes??{}),...Object.keys(r.sourceSHA256??{})]),drift=[],sharedMismatches=[]
    for(const path of union) {
      if(!checkedFiles.has(path))checkedFiles.set(path,existsSync(resolve(root,path))?sha(readFileSync(resolve(root,path))):null)
      const current=checkedFiles.get(path)
      for(const [owner,hashes]of [['prefix',p.sourceHashes],['route',r.sourceSHA256]])if(hashes?.[path]&&hashes[path]!==current)drift.push({owner,path,expected:hashes[path],current})
      if(p.sourceHashes?.[path]&&r.sourceSHA256?.[path]&&p.sourceHashes[path]!==r.sourceSHA256[path])sharedMismatches.push(path)
    }
    row.sourceHashes={unionCount:union.size,prefixCount:Object.keys(p.sourceHashes).length,routeCount:Object.keys(r.sourceSHA256).length,drift,sharedMismatches}
    check(union.size>0&&drift.length===0&&sharedMismatches.length===0,'all recorded source hashes match current files',row.sourceHashes)
    check(r.controllerSHA256===sha(readFileSync(join(root,'tools/audits/subarray-route-v5.mjs'))),'executed route controller hash matches')
    const entryPath=join(base,cohort,'prefix',cohort+'-final.txt'),entryBytes=readFileSync(entryPath),rawEntry=JSON.parse(entryBytes)
    check(r.inputSHA256===sha(entryBytes)&&resolve(root,r.input)===resolve(entryPath),'route input is this prefix final bytes',{sha256:sha(entryBytes),reported:r.inputSHA256})
    check(Math.abs(p.hours*3600-r.startTime)<1e-8&&rawEntry.life.playTime===r.startTime,'prefix/route time continuity')
    const handed=JSON.parse(gunzipSync(readFileSync(join(base,cohort,'route/entry.txt.gz'))))
    const differences=Array.from(new Set([...Object.keys(rawEntry),...Object.keys(handed)])).filter(key=>JSON.stringify(rawEntry[key])!==JSON.stringify(handed[key]))
    check(differences.length===0,'lossless complete entry handoff',differences)
    const receipts=r.structureStudy?.purchases??[],receiptErrors=[]
    let maxReceiptError=0,receiptCurrencies=0
    const structureCharges=[]
    for(const receipt of receipts) {
      try {
        const charges=verifyCampaignDebit(receipt)
        receiptCurrencies+=charges.length
        for(const charge of charges)maxReceiptError=Math.max(maxReceiptError,charge.relativeError)
        structureCharges.push({id:receipt.id,level:receipt.level,charges})
      } catch(error) { receiptErrors.push({id:receipt.id,level:receipt.level,error:String(error)}) }
    }
    row.receipts={purchases:receipts.length,currencies:receiptCurrencies,maxRelativeError:maxReceiptError,charges:structureCharges,errors:receiptErrors}
    check(receiptErrors.length===0,'route research charges equal recorded cost',row.receipts)
    const prefixUnderfunded=p.purchases.filter(receipt=>receipt.stocks&&receipt.cost&&Object.entries(receipt.cost).some(([currency,cost])=>D(receipt.stocks[currency]).lt(cost))).map(receipt=>({id:receipt.id,level:receipt.level,t:receipt.t}))
    check(prefixUnderfunded.length===0,'prefix purchases had sufficient recorded funds',prefixUnderfunded)
    row.structureReceiptLevels=Object.fromEntries(structureIds.map(id=>[id,[...p.purchases.filter(v=>v.id===id).map(v=>v.level),...receipts.filter(v=>v.id===id).map(v=>v.level)]]))
    if(r.completed) for(const id of structureIds)check(JSON.stringify(row.structureReceiptLevels[id])===JSON.stringify([1,2,3,4,5]),'complete five paid levels '+id,row.structureReceiptLevels[id])
    row.leyPurchases=[]
    check(Array.isArray(r.leyStudy?.purchases) && r.leyStudy.purchases.length > 0, 'paid ley progression recorded')
    for (const payment of r.leyStudy?.purchases ?? []) {
      try {
        const charges=verifyCampaignDebit(payment)
        check(payment.success===true && payment.level===payment.previousLevel+1, 'ley purchase advances one paid level '+payment.id)
        row.leyPurchases.push({ id:payment.id, kind:payment.kind, level:payment.level, restoration:payment.restoration, charges })
      } catch(error) { check(false, 'ley purchase wallet arithmetic '+payment.id, String(error)) }
    }
    const commissions=r.events.filter(e=>e.kind==='commission')
    row.commissions={events:commissions.map(e=>({slot:e.slot,t:e.t})),billChecks:[],charges:[]}
    check(new Set(commissions.map(e=>e.slot)).size===commissions.length,'commission events have unique slots')
    for(const event of commissions) {
      const cost=r.costs['work.'+event.slot],native=PLANAR_PRICES.commissions[event.slot]
      const ok=cost&&native&&JSON.stringify(Object.keys(cost).sort())===JSON.stringify(Object.keys(native).sort())&&Object.entries(cost).every(([c,n])=>D(n).eq(native[c]))
      row.commissions.billChecks.push({slot:event.slot,ok:!!ok,cost,native})
      check(ok,'commission recorded bill matches native fixed price '+event.slot)
      try {
        const charges = verifyCampaignDebit(event)
        check(Object.entries(cost ?? {}).every(([currency, amount])=>D(event.cost[currency]).eq(amount)), 'commission payment bill '+event.slot)
        row.commissions.charges.push({ slot:event.slot, charges })
        check(true, 'native commission wallet arithmetic '+event.slot, charges)
      } catch (error) { check(false, 'native commission wallet arithmetic '+event.slot, String(error)) }
    }
    const sourceFingerprint=sha(JSON.stringify([...checkedFiles].sort(([a],[b])=>a.localeCompare(b))))
    for(const name of ['entry','ward4','ward5','ward6',...Array.from({length:7},(_,i)=>'work'+i),'graduated']) {
      const file=join(base,cohort,'route',name+'.txt.gz')
      if(!existsSync(file)) { check(false, 'required campaign snapshot exists '+name); continue }
      const bytes=readFileSync(file),snapshotSha=sha(bytes),cachedFile=join(out,cohort+'-'+name+'.json')
      if(existsSync(cachedFile)) {
        const cached=JSON.parse(readFileSync(cachedFile))
        if(cached.sha256===snapshotSha&&cached.auditVersion===auditVersion&&cached.sourceFingerprint===sourceFingerprint
          &&cached.routeReportSha256===routeRead.sha256&&cached.verifierSHA256===verifierSHA256&&cached.failures.length===0) {row.snapshots.push({...cached,reused:true});continue}
      }
      const start=performance.now(),text=gunzipSync(bytes).toString(),raw=JSON.parse(text),g=new Game(deserialize(text)),s=g.state,bp=s.blueprint
      const snapshot={auditVersion,sourceFingerprint,routeReportSha256:routeRead.sha256,verifierSHA256,
        name,file,sha256:snapshotSha,ward:s.ward,time:s.life.playTime,failures:[],checks:0}
      const verify=(ok,label,detail)=>{snapshot.checks++;if(!ok)snapshot.failures.push({label,detail})}
      const beforeQuery=serialize(s)
      verify(s.economyVersion===ECONOMY_VERSION,'current economy version',s.economyVersion)
      const nodes=new Map(bp.nodes.map(n=>[n.id,n])),designs=s.designs
      verify(nodes.size===bp.nodes.length,'unique blueprint node ids')
      verify(new Set(bp.links.map(l=>l.id)).size===bp.links.length,'unique link ids')
      const slots=g.slotsMax(),used=g.slotsUsed(),active=g.activeSigilNodes()
      snapshot.occupancy={slots,enabledClaims:used,active:active.size}
      verify(active.size<=slots,'active occupancy within slots',snapshot.occupancy)
      // Preserve a genuine reset valley in evidence; dormant over-budget cards can exist legally.
      snapshot.dormantOverBudget=Math.max(0,used-active.size)
      for(const node of bp.nodes) {
        verify(R.nodes.has(node.type)&&g.isUnlocked('node',node.type),'facility unlocked',{node:node.id,type:node.type})
        if(node.design)verify(!!designs[node.design],'node design exists',{node:node.id,design:node.design})
        if(node.type==='sigil')verify(!!node.design&&!!designs[node.design],'sigil design reference',{node:node.id,design:node.design})
      }
      const locked=[],missingRefs=[]
      for(const [id,design]of Object.entries(designs))for(const shape of design.doc.shapes) {
        if(!shape.guide&&!g.isUnlocked('prim',shape.prim))locked.push({design:id,shape:shape.id,prim:shape.prim})
        if(shape.prim==='sub'&&!designs['d'+shape.p.did])missingRefs.push({design:id,shape:shape.id,target:'d'+shape.p.did})
      }
      verify(locked.length===0,'all physical library primitives unlocked',locked)
      verify(missingRefs.length===0,'all subarray references exist',missingRefs)
      snapshot.library={designs:Object.keys(designs).length,lockedPrimitives:locked,missingReferences:missingRefs}
      const outputs=new Set(),incoming=new Map([...nodes.keys()].map(id=>[id,0]))
      for(const link of bp.links) {
        const present=nodes.has(link.from)&&nodes.has(link.to)
        verify(present,'link endpoint nodes exist',link)
        const output=link.from+'\0'+link.fromPort
        verify(!outputs.has(output),'one link per output port',link);outputs.add(output)
        if(present) {verify(g.canConnect(link.from,link.fromPort,link.to,link.toPort),'native connection ports and acyclicity',link);incoming.set(link.to,incoming.get(link.to)+1)}
      }
      const ready=[...incoming].filter(([,n])=>!n).map(([id])=>id);let reached=0
      for(let i=0;i<ready.length;i++) {reached++;for(const link of bp.links.filter(l=>l.from===ready[i]))if(incoming.has(link.to)){incoming.set(link.to,incoming.get(link.to)-1);if(incoming.get(link.to)===0)ready.push(link.to)}}
      verify(reached===nodes.size,'blueprint is an acyclic graph',{reached,nodes:nodes.size})
      const lines=s.ley?.lines??[],lineBudget=Math.floor(g.stats.get('ley.lines'))
      snapshot.ley={open:g.leyOpen(),lines:lines.length,budget:lineBudget}
      verify(lines.length<=lineBudget,'ley line budget',snapshot.ley)
      verify(!lines.length||g.leyOpen(),'ley facility unlocked',snapshot.ley)
      verify(new Set(lines.map(l=>l.id)).size===lines.length,'unique ley line ids')
      const nativeMana=g.rate('mana'),nativeLey=g.ley(),points=g.leyPoints()
      verify(nativeMana.isFinite()&&nativeMana.gte(0),'finite native saved-configuration mana rate')
      verify(points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)&&Math.hypot(p.x,p.y)<=1+1e-9), 'legal native ley point coordinates')
      const checkpoint=r.checkpoints.find(c=>c.label===name)
      if(checkpoint) {
        const expected=D(checkpoint.rates.mana),error=nativeMana.sub(expected).abs().div(nativeMana.max(expected).max(1)).toNumber()
        snapshot.nativeMana={actual:nativeMana.toString(),expected:expected.toString(),relativeError:error}
        verify(Number.isFinite(error)&&error<1e-8,'untransformed native mana matches saved configuration',snapshot.nativeMana)
        const reported=new Map((checkpoint.ley?.points??[]).map(p=>[p.id,p]))
        verify(reported.size===points.length,'all physical ley points recorded')
        for(const point of points) {
          const expected=reported.get(point.id),actual=nativeLey.mul[point.id]??1
          verify(expected&&Math.abs(expected.x-point.x)<1e-10&&Math.abs(expected.y-point.y)<1e-10&&expected.gen===point.gen
            &&Math.abs(expected.mul-actual)<1e-8*Math.max(1,actual),'untransformed native ley point '+point.id,{actual,expected})
        }
      }
      snapshot.ending={native:endingReached(s.album),flag:!!s.flags.ending,stage3Slots:GRADUATION_TASKS.map((_,slot)=>s.album.some(a=>a.slot===slot&&(a.stage??3)>=3)),flags:Array.from({length:21},(_,i)=>!!s.flags[`album.${Math.floor(i/3)}.${i%3+1}`])}
      if(name.startsWith('work')) {
        const slot=Number(name.slice(4)),certificates=s.album.filter(a=>a.slot<=slot)
        verify(certificates.length===slot+1&&Array.from({length:slot+1},(_,i)=>certificates.some(a=>a.slot===i&&a.stage===3)).every(Boolean),'all submitted stage3 work certificates through '+slot)
        verify(Array.from({length:(slot+1)*3},(_,i)=>!!s.flags[`album.${Math.floor(i/3)}.${i%3+1}`]).every(Boolean),'all earned work flags through '+slot)
        snapshot.commissionEvents=certificates.map(a=>({slot:a.slot,at:a.at,matched:commissions.some(e=>e.slot===a.slot&&Math.abs(e.t-a.at)<1e-8)}))
        verify(snapshot.commissionEvents.every(e=>e.matched),'work certificate timestamps match recorded native submission events',snapshot.commissionEvents)
      }
      if(name==='graduated') {
        verify(s.ward===6,'graduated ward is VI',s.ward)
        verify(s.album.length===7&&snapshot.ending.stage3Slots.every(Boolean),'seven stage3 assignments',s.album.map(a=>({slot:a.slot,stage:a.stage})))
        verify(snapshot.ending.flags.every(Boolean),'all 21 assignment flags')
        verify(snapshot.ending.native&&snapshot.ending.flag,'native ending and ending flag')
        const yantra=s.album.find(a=>a.slot===6)
        const nativeNames=yantra?g.analyzeDoc(yantra.doc).named.map(n=>n.id):[]
        snapshot.yantra={stored:!!yantra?.named.includes('named.yantra'),native:nativeNames.includes('named.yantra'),nativeNames}
        verify(snapshot.yantra.stored&&snapshot.yantra.native,'Sri Yantra certified and recognized again from saved geometry',snapshot.yantra)
        snapshot.structureLevels=Object.fromEntries(structureIds.map(id=>[id,g.researchLevel(id)]))
        verify(Object.values(snapshot.structureLevels).every(level=>level===5),'all five structure research branches at level five',snapshot.structureLevels)
        snapshot.leyProgression={levels:Object.fromEntries(leyResearchIds.map(id=>[id,g.researchLevel(id)])),
          stars:leyStarIds.filter(id=>s.stars.includes(id)),history:leyStarIds.filter(id=>s.starHistory.includes(id)),rewrite:s.upgrades['rw.spellcraft']??0}
        verify(JSON.stringify(snapshot.leyProgression.levels)===JSON.stringify(r.leyStudy?.final?.levels), 'ley research summary matches native save', snapshot.leyProgression)
        verify(leyResearchIds.slice(0,3).every(id=>g.researchLevel(id)===1), 'all three ley methods paid')
        verify(g.researchLevel('r.d.ley.spellcraft')>0 && snapshot.leyProgression.rewrite>0, 'ley deepening and rewrite paid')
        verify(snapshot.leyProgression.history.length===3, 'all three ley stars purchased')
        for(const id of [...leyResearchIds,'rw.spellcraft']) {
          const level=id==='rw.spellcraft'?snapshot.leyProgression.rewrite:g.researchLevel(id)
          const paid=(r.leyStudy?.purchases??[]).filter(p=>p.id===id).map(p=>p.level)
          verify(JSON.stringify(paid)===JSON.stringify(Array.from({length:level},(_,i)=>i+1)), 'every final ley level has one paid receipt '+id,paid)
        }
        for(const id of leyStarIds) verify((r.leyStudy?.purchases??[]).filter(p=>p.id===id&&!p.restoration).length===1,
          'one first-purchase receipt per ley star '+id)
        verify(r.completed===true&&r.ending===true&&Math.abs(r.totalPlayTime-s.life.playTime)<1e-8,'final report matches actual graduated state',{reported:r.totalPlayTime,actual:s.life.playTime})
        verify(commissions.length===7,'all seven native commission events recorded',commissions.length)
        const reloaded=new Game(deserialize(serialize(s)))
        verify(endingReached(reloaded.state.album)&&!!reloaded.state.flags.ending,'ending survives native serialize/deserialize')
      }
      const afterQuery=serialize(s)
      snapshot.queryStateChanged=beforeQuery!==afterQuery
      verify(!snapshot.queryStateChanged, 'validation queries preserve the save')
      if(snapshot.queryStateChanged) {
        const before=JSON.parse(beforeQuery),after=JSON.parse(afterQuery)
        snapshot.changedTopLevel=Object.keys(after).filter(k=>JSON.stringify(before[k])!==JSON.stringify(after[k]))
      }
      snapshot.rawEnding=!!raw.flags.ending
      snapshot.elapsedSeconds=(performance.now()-start)/1000
      writeFileSync(cachedFile,JSON.stringify(snapshot,null,2)+'\n');row.snapshots.push(snapshot);persist()
      console.log(JSON.stringify({cohort,snapshot:name,checks:snapshot.checks,failures:snapshot.failures.length,occupancy:snapshot.occupancy,ley:snapshot.ley,seconds:snapshot.elapsedSeconds}))
    }
    row.passed=row.failures.length===0&&row.snapshots.every(s=>s.failures.length===0)
    persist()
  }
} catch(error) {result.errors.push(String(error.stack??error));process.exitCode=1}
finally {await server.close();result.finishedAt=new Date().toISOString();persist()}
result.passed=result.errors.length===0&&result.runs.every(r=>r.passed)
persist()
writeFileSync(join(out, 'summary.json'), JSON.stringify({ passed:result.passed,
  snapshots:result.runs.reduce((n,r)=>n+r.snapshots.length,0),
  snapshotChecks:result.runs.reduce((n,r)=>n+r.snapshots.reduce((sum,s)=>sum+s.checks,0),0),
  runs:result.runs.map(r=>({cohort:r.cohort,passed:r.passed,sourceFiles:r.sourceHashes?.unionCount,
    structureReceipts:r.structureReceiptLevels,commissionCharges:r.commissions?.charges,
    graduated:r.snapshots.find(s=>s.name==='graduated')})), evidence:'verification.json' }, null, 2)+'\n')
console.log(JSON.stringify({output,passed:result.passed,runs:result.runs.map(r=>({cohort:r.cohort,sourceFiles:r.sourceHashes?.unionCount,receipts:r.receipts?.purchases,snapshots:r.snapshots.length,failures:r.failures.length}))}))
if(!result.passed)process.exitCode=1
