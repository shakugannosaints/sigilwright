/** Deterministic N0 recovery/ink economy exercise. One initial graduation cheat,
 * then only real production, purchases, resets, drawing edits and time advances.
 * This exhaustive purchasing policy is not a human playtime benchmark. */
import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {sourceBalancingGraph,balanceSource} from './ink-extreme-policy.mjs'
import {focusedFamilyDoc} from './ink-extreme-family.mjs'

const output = resolve(process.argv[2] ?? 'F:/temp/codex/ink-stage-balance/replay.json')
const recovered = process.argv.includes('--recovered')
const baselinePrices = process.argv.includes('--baseline-prices')
const baselineRevision = 'e415bbf'
const baselineInk = baselinePrices ? execFileSync('git', ['show', baselineRevision+':src/content/economy/ink.ts'], {encoding:'utf8'}) : undefined
const paintAmplifier = true
const simple = process.argv.includes('--simple')
const extremeIndex=process.argv.indexOf('--extreme')
const extreme=extremeIndex>=0
const reinvest=process.argv.includes('--reinvest')
const pacing=process.argv.includes('--pacing')
const extremeInput=extreme?JSON.parse(readFileSync(process.argv[extremeIndex+1],'utf8')):undefined
const executedSources=['src/content/economy/ink.ts','src/core/ink/production.ts','src/core/ink/pigment.ts','src/core/ink/processing.ts','src/core/ink/processing-spatial.ts','src/core/ink/progression.ts','src/core/ink/trials.ts','src/core/economy/types.ts','src/core/economy/game.ts','src/content/testing/productionPresets.ts','tools/audits/ink-stage-replay.mjs','tools/audits/ink-extreme-policy.mjs','tools/audits/ink-extreme-family.mjs','tests/fixtures/processingSpatial.json']
const executedHashes=Object.fromEntries(executedSources.map(path=>[path,createHash('sha256').update(readFileSync(path)).digest('hex')]))
const draws = JSON.parse(readFileSync('tests/fixtures/processingSpatial.json', 'utf8'))
const methods = JSON.parse(readFileSync('docs/reviews/2026-10-11/processing-methods/results.json', 'utf8')).rows
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/ink-stage-replay/'+(baselinePrices?'baseline':'current')+'/vite',
  plugins:baselineInk?[{name:'recorded-ink-price-baseline',enforce:'pre',transform(_code,id){if(id.replaceAll('\\','/').endsWith('/src/content/economy/ink.ts'))return baselineInk}}]:[],
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
const amounts = values => Object.fromEntries(Object.entries(values).map(([id, value]) => [id, value.toString()]))
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { executeTestCode } = await server.ssrLoadModule('/src/content/testing/cheats.ts')
  const { analyzeProcessing } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { queueInk, dyeCost } = await server.ssrLoadModule('/src/core/ink/production.ts')
  const { paintInterval, inkBill } = await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const { shapePaths } = await server.ssrLoadModule('/src/core/ink/paths.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { FUSIONS, emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { compressedInkFeed, INK_FEED_RATE, INK_IDLE_RATE } = await server.ssrLoadModule('/src/core/ink/production.ts')
  const { serialize, deserialize, exportSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const g = new Game(), Decimal = g.state.res.mana.constructor
  assert.equal(executeTestCode(g, 'whosyourdaddy'), true)
  if (recovered) {
    const mature = JSON.parse(readFileSync('docs/reviews/2026-10-10/graduation-unity/results.json', 'utf8')).rows.at(-1)
    g.state.upgrades = { ...mature.beforeUnity.upgrades }
    g.state.life.sealTotal = new Decimal(mature.beforeUnity.lifetimeSeals)
    g.state.run.manaTotal = new Decimal(mature.beforeUnity.runMana)
    g.state.prestige = Object.fromEntries(Object.entries(mature.beforeUnity.prestige).map(([k, v]) => [k, new Decimal(v)]))
    for (const [id, n] of Object.entries(mature.beforeUnity.wallet)) if (!id.startsWith('ink.')) g.state.res[id] = new Decimal(n)
    g.invalidate()
    for (const [id, expected] of Object.entries(mature.finalRates)) assert.ok(g.rate(id).div(expected).sub(1).abs().lt(1e-6))
  }
  const restoredOrdinary = deserialize(serialize(g.state))
  const basics = ['fire', 'earth', 'water', 'wind'], mixed = ['steam', 'magma', 'thunder', 'dust']
  const gift = key => 'd' + g.state.flags[`testing.production.${key}`]
  const roots = [...basics, 'aether'].map(e => gift(`${e}.10`)), amp = gift('amplifier'), leaf = gift('fire.0')
  const families = [...basics, 'aether'].map(e => Array.from({ length: 11 }, (_, depth) => gift(`${e}.${depth}`)))
  const local = { ...emptyDoc(), shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .4, rot: Math.PI / 2 } }], nextSeq: 2 }
  const self = g.createDesign('墨律重开验收', local)
  assert.equal(g.saveDesign(self, { ...local, shapes: [...local.shapes,
    { id: 's2', seq: 2, prim: 'sub', p: { did: Number(self.slice(1)), cx: 0, cy: 0, r: .25, rot: 0 } }], nextSeq: 3 }), true)
  assert.ok(g.state.inkWorld)
  assert.equal(g.state.research.length, 0)
  assert.equal(g.state.res['ink.raw'].toNumber(), 1)
  if (recovered) {
    // Separate constructed recovery checkpoint, never claimed as an unbroken
    // N0 campaign. Ordinary investment/wallet data comes from the actual fifth
    // unity audit. Ink begins with only the one starter point and real supplies.
    for (const field of ['research', 'researchLv', 'upgrades', 'stars', 'starHistory', 'starCosts', 'run', 'life', 'prestige', 'ward'])
      g.state[field] = restoredOrdinary[field]
    for (const [id, n] of Object.entries(restoredOrdinary.res)) if (!id.startsWith('ink.')) g.state.res[id] = n
    for (const [key, n] of Object.entries(restoredOrdinary.flags)) if (!key.startsWith('testing.')) g.state.flags[key] = n
    g.invalidate()
  }
  g.state.familiars = Object.fromEntries(R.familiars.all().map(f => [f.id, false]))
  const source = g.state.blueprint.nodes.find(n => n.type === 'ink-source'), original = g.state.designs[leaf].doc
  const ordinary = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink')
  let seconds = 0, graphKey = '', inkTarget = 0, painted = 0, resetCount = 0, amplifierPainted = false
  const receipts = [], checkpoints = [], paints = [], amplifierPaints = [], resets = [], credits = {}
  const originalGain = g.gain.bind(g)
  g.gain = (id, amount) => { credits[id] = (credits[id] ?? new Decimal(0)).add(amount); originalGain(id, amount) }
  g.bus.on('research:done', ({ id, level }) => {
    if (id.startsWith('r.ink.')) console.log(JSON.stringify({ seconds, id, level }))
  })
  const targets = pacing ? [['processing',1],['extraction',4],['contour',1],['domains',1],['rooms',1],
    ['efficiency',2],['power',4],['production',4],['mixer',1],['coordination',1],['closed',1],
    ['extraction',8],['efficiency',4],['envelope',1],['junctions',1],['weaving',1],
    ['hierarchy',1],['similar',1],['correspondence',1],['opposite',1],
    ['production',6],['power',8],['efficiency',6],['arrays',1],['holeCorrespondence',1],
    ['production',8],['power',10],['extraction',12],['efficiency',8],['multicentre',1],
    ['production',9],['power',12],['efficiency',10],['extraction',14],
    ['production',10],['power',14],['efficiency',12],['extraction',16],['production',12],['power',16]]
    : extreme ? [['processing',1],['extraction',4],['contour',1],['domains',1],['rooms',1],['efficiency',2],['power',4],['production',4],['mixer',1],['coordination',1],['closed',1],
    ['extraction',8],['efficiency',4],['power',8],['production',6],['envelope',1],['junctions',1],['weaving',1],['similar',1],
    ['extraction',12],['power',12],['production',9],['hierarchy',1],['correspondence',1],['opposite',1],['arrays',1],['holeCorrespondence',1],['multicentre',1],
    ['efficiency',12],['extraction',16],['production',12],['power',16]] : [['processing', 1], ['extraction', 2], ['contour', 1], ['domains', 1], ['rooms', 1], ['efficiency', 2], ['power', 2], ['production', 2],
    ['extraction', 4], ['efficiency', 4], ['power', 4], ['production', 4], ['mixer', 1], ['coordination', 1], ['closed', 1],
    ['extraction', 8], ['efficiency', 8], ['power', 8], ['production', 6], ['envelope', 1], ['junctions', 1], ['weaving', 1],
    // New colouring and geometry need not wait for every repeated study to be
    // maxed. Make their funded construction gains part of later fundraising.
    ['similar', 1], ['extraction', 12], ['power', 12], ['production', 9], ['hierarchy', 1],
    ['correspondence', 1], ['opposite', 1], ['arrays', 1], ['holeCorrespondence', 1], ['multicentre', 1],
    ['efficiency', 12], ['extraction', 16], ['production', 12], ['power', 16]]
  const constructions = [], constructionIds = new Map(), candidates = new Map(), decisions = new Map(), familyPaints=[]
  let familyPainted=false
  function paintFamilies(){
    // Reinvest in the retained generator family while intermediate research
    // is still being funded, rather than wait for a late colour unlock.
    if(familyPainted||g.researchLevel('r.ink.power')<(extreme||pacing?4:8))return
    const edits=[],bill={}
    for(const [index,ids]of families.entries())for(const id of ids){
      const before=g.state.designs[id].doc,color=[...basics,'dust'][index]
      const lengths=before.shapes.map(s=>shapePaths(s)[0]?.total??0),length=lengths.reduce((a,b)=>a+b,0),fraction=Math.min(1,25*g.ctx().ink.coverage/length)
      const after=extreme?focusedFamilyDoc(before,25,color,addShape,shapePaths,paintInterval,g.ctx().ink.coverage):{...before,shapes:before.shapes.map((s,i)=>lengths[i]>0?paintInterval(s,0,fraction,{[color]:25*lengths[i]/length}):s)}
      const cost=g.inkEditBill(before,after);for(const [res,n]of Object.entries(cost))bill[res]=(bill[res]??0)+n
      edits.push({id,after,cost})
    }
    // Sequential Decimal deductions can round a precisely funded 11-edit
    // batch just below its final bill. Produce a real tiny surplus first.
    const funded = Object.fromEntries(Object.entries(bill).map(([res,n])=>[res,n+1e-6]))
    for(const [res,n]of Object.entries(funded))request(res,n)
    if(!g.canAfford(funded))return
    const beforeRate=g.rate('mana'),wallet={...g.state.res}
    for(const edit of edits)assert.ok(g.saveDesign(edit.id,edit.after),`Paid family edit failed: ${edit.id}`)
    for(const [res,n]of Object.entries(bill))assert.ok(wallet[res].sub(g.state.res[res]).sub(n).abs().lt(1e-6))
    familyPainted=true;familyPaints.push({seconds,bill,manaBefore:beforeRate.toString(),manaAfter:g.rate('mana').toString()})
    checkpoint('55 original drawings colored with 25 additional ink each')
  }
  function construction() {
    if (!g.hasResearch('r.ink.processing')) return
    if(extreme)return extremeConstruction()
    const ctx=g.ctx(), stage=ctx.ink.processingStage
    const spec = methods.find(r=>r.id==='lens-base')
    const available = simple ? draws.filter(r=>r.id==='circle-start') : [spec, ...draws.filter(r=>['circle-start','circle-roles','旋叶编织-rich','多心镶嵌-scarce','phase-0','phase-0.5'].includes(r.id))]
    const amount = simple ? 0 : stage>=5?400:stage>=3?160:stage>=2?80:0
    for (const color of [...basics, ...mixed]) {
      const node=g.state.blueprint.nodes.find(n=>n.id==='audit-ink-'+color)
      if(!node||!g.hasResearch('r.ink.'+(mixed.includes(color)?'mixer':color)))continue
      const contextKey=g.geometryContextKey()+JSON.stringify(ctx.ink)
      let byColor=decisions.get(contextKey)
      if(!byColor){byColor=new Map();decisions.set(contextKey,byColor)}
      let best=byColor.get(color)
      if(!best)
      for(const r of available) {
        const candidateKey=r.id+':'+color+':'+amount+':'+ctx.ink.coverage
        let doc=candidates.get(candidateKey)
        if(!doc){
          const clean={...r.doc,purpose:'processing',shapes:r.doc.shapes.map(s=>({...s,ink:undefined}))}
          const L=clean.shapes.reduce((n,s)=>n+(shapePaths(s)[0]?.total??0),0), fraction=Math.min(1,amount*ctx.ink.coverage/L)
          doc=amount?{...clean,shapes:clean.shapes.map(s=>{
            const l=shapePaths(s)[0]?.total??0
            return l?paintInterval(s,0,fraction,{[color]:amount*l/L}):s
          })}:clean
          // Once full coverage is available, compare actual spatial color roles
          // too. The retained bill is 120+120+160; native paint saves pay it.
          if(amount===400&&mixed.includes(color)){
            const [one,two]=FUSIONS[color],map={fire:one,water:two,steam:color}
            doc={...r.doc,purpose:'processing',shapes:r.doc.shapes.map(s=>({...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([id,n])=>[map[id]??id,n]))}))}))}
          }
          candidates.set(candidateKey,doc)
        }
        const {kind,factor:E,yield:Y}=analyzeProcessing(doc,color,ctx)
        if(kind!=='processing')continue
        const score=mixed.includes(color)?Math.min(E,Y*6):Math.min(E,Y)
        if(!best||score>best.score)best={r,doc,E,Y,score}
      }
      if(!best)continue
      byColor.set(color,best)
      const key=best.r.id+':'+color+':'+amount+':'+ctx.ink.coverage
      if(constructionIds.has(key)){g.setInkProcessingDesign(node.id,constructionIds.get(key));continue}
      const bill=g.inkEditBill(emptyDoc(),best.doc)
      for(const [res,n]of Object.entries(bill))request(res,n)
      if(!g.canAfford(bill))continue
      const before={...g.state.res},did=g.createDesign('校准·'+best.r.name+'·'+color,best.doc)
      for(const [res,n]of Object.entries(bill))assert.ok(before[res].sub(g.state.res[res]).sub(n).abs().lt(1e-7))
      constructionIds.set(key,did);assert.ok(g.setInkProcessingDesign(node.id,did))
      constructions.push({seconds,color,did,template:best.r.id,amount,E:best.E,Y:best.Y,bill})
    }
  }
  function extremeConstruction(){
    const ctx=g.ctx(),contextKey=g.geometryContextKey()+JSON.stringify(ctx.ink)
    const pending=inkTarget<targets.length&&g.researchReady('r.ink.'+targets[inkTarget][0])?g.researchCost('r.ink.'+targets[inkTarget][0]):{}
    const mixedOrders=Math.max(1,Object.keys(pending).filter(id=>mixed.includes(id.slice(4))&&id.startsWith('ink.')).length)
    let choices=decisions.get(contextKey+':'+mixedOrders);if(!choices){choices=new Map();decisions.set(contextKey+':'+mixedOrders,choices)}
    for(const color of [...basics,...mixed]){
      const node=g.state.blueprint.nodes.find(n=>n.id==='audit-ink-'+color)
      if(!node||!g.hasResearch('r.ink.'+(mixed.includes(color)?'mixer':color)))continue
      const secondary=mixed.includes(color),amount=ctx.ink.processingStage<3?0:ctx.ink.processingStage<5?80:400
      const key=(secondary?'secondary':'basic')+':'+amount
      let best=choices.get(key)
      if(!best){
        const modes=secondary?['uniform',...(ctx.ink.opposite&&ctx.ink.processingStage>=6?['alternating','opposed-layers','geometric-opposed']:[])]:['basic']
        const rawCapacity=g.productionFor().devices.get(source.id)?.capacity.mul(60).toNumber()??1
        const feed=g.productionFor().devices.get(node.id)?.feed??new Decimal(0)
        const baseCapacity=compressedInkFeed(feed).mul(INK_FEED_RATE*g.stats.get('ink.processing.mul')).add(INK_IDLE_RATE).mul(60).toNumber()
        for(const candidate of extremeInput.candidates)for(const dose of amount===400?[0,160,400]:amount?[0,amount]:[0])for(const mode of dose?modes:['basic']){
          const pkey=candidate.id+':'+dose+':'+mode+':'+ctx.ink.coverage
          let doc=candidates.get(pkey)
          if(!doc){
            const clean={...candidate.doc,purpose:'processing'},lengths=clean.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0),fraction=Math.min(1,dose*ctx.ink.coverage/L)
            const outlineColors=new Map()
            if(mode==='geometric-opposed'){
              const foundation=analyzeProcessing(clean,'fire',ctx).foundation,contours=foundation.outlineData,cycles=[...foundation.evidence.cycles].sort((a,b)=>b.extent-a.extent),parent=cycles[0]
              if(parent){
                for(const owner of parent.ids)for(const id of contours[owner].sources)outlineColors.set(id,contours[owner].circle?'fire':'water')
                for(const child of cycles.slice(1))for(const owner of child.ids){
                  const theta=Math.atan2(contours[owner].center.y-child.center.y,contours[owner].center.x-child.center.x)
                  const target=parent.ids.toSorted((a,b)=>Math.abs(Math.atan2(Math.sin(theta-Math.atan2(contours[a].center.y-parent.center.y,contours[a].center.x-parent.center.x)),Math.cos(theta-Math.atan2(contours[a].center.y-parent.center.y,contours[a].center.x-parent.center.x))))-Math.abs(Math.atan2(Math.sin(theta-Math.atan2(contours[b].center.y-parent.center.y,contours[b].center.x-parent.center.x)),Math.cos(theta-Math.atan2(contours[b].center.y-parent.center.y,contours[b].center.x-parent.center.x)))))[0]
                  for(const id of contours[owner].sources)outlineColors.set(id,contours[target].circle?'water':'fire')
                }
              }
            }
            doc=dose?{...clean,shapes:clean.shapes.map((s,i)=>{
              const p=candidate.params,paint=mode==='basic'?'fire':mode==='uniform'||i>=p.n+p.m?'steam':(i+(mode==='opposed-layers'&&i>=p.n?1:0))%2?'water':'fire'
              const actual=mode==='geometric-opposed'?(outlineColors.get(s.id)??'steam'):paint
              return lengths[i]>0?{...s,ink:[{from:0,to:fraction,amounts:{[actual]:dose*lengths[i]/L}}]}:s
            })}:clean
            candidates.set(pkey,doc)
          }
          const a=analyzeProcessing(doc,secondary?'steam':'fire',ctx)
          if(a.warning||a.eta<.999999)continue
          // Actual single-order resource ceiling. Y compounds across the two
          // real processing steps; speed cannot be silently ignored.
          let material=rawCapacity*a.yield
          if(secondary){
            const yields=FUSIONS[color].map(e=>{const d=g.state.blueprint.nodes.find(n=>n.id==='audit-ink-'+e)?.design;return d?analyzeProcessing(g.state.designs[d].doc,e,ctx).yield:1})
            material=rawCapacity/mixedOrders*2*a.yield/(1/yields[0]+1/yields[1])
          }
          const score=Math.min(baseCapacity*a.factor,material)
          if(!best||score>best.score)best={candidate,doc,E:a.factor,Y:a.yield,score,dose,mode,pkey}
        }
        choices.set(key,best)
      }
      if(!best)continue
      const designKey=best.pkey+(best.dose?':'+color:':shared')
      if(constructionIds.has(designKey)){g.setInkProcessingDesign(node.id,constructionIds.get(designKey));continue}
      const map=secondary?{fire:FUSIONS[color][0],water:FUSIONS[color][1],steam:color}:{fire:color,water:color,steam:color}
      const doc={...best.doc,shapes:best.doc.shapes.map(s=>({...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([id,n])=>[map[id]??id,n]))}))}))}
      const bodyKey='body:'+createHash('sha256').update(JSON.stringify(doc)).digest('hex')
      if(constructionIds.has(bodyKey)){const did=constructionIds.get(bodyKey);constructionIds.set(designKey,did);g.setInkProcessingDesign(node.id,did);continue}
      const bill=g.inkEditBill(emptyDoc(),doc)
      for(const [res,n]of Object.entries(bill))request(res,n+1e-6)
      if(!g.canAfford(bill))continue
      const before={...g.state.res},did=g.createDesign('极限校验·'+best.candidate.id+'·'+color,doc)
      for(const [res,n]of Object.entries(bill))assert.ok(before[res].sub(g.state.res[res]).sub(n).abs().lt(1e-6))
      assert.ok(g.setInkProcessingDesign(node.id,did));constructionIds.set(designKey,did)
      constructionIds.set(bodyKey,did)
      const actual=analyzeProcessing(doc,color,ctx)
      constructions.push({seconds,color,did,template:best.candidate.id,params:best.candidate.params,amount:best.dose,mode:best.mode,E:actual.factor,Y:actual.yield,bill})
    }
  }
  function rebuild() {
    const slots = Math.min(20, g.slotsMax()), merge = g.isUnlocked('node', 'merger'), split = g.isUnlocked('node', 'splitter')
    // Deep inherited drawings can be inefficient before bandwidth/economic
    // depth is repurchased. Compare all retained family levels with live rules.
    const selected = recovered ? roots : families.map((ids, index) => [0,1,3,6,10].map(depth=>ids[depth]).reduce((best, id) =>
      new Decimal(g.productionShape(id)?.economy.output[[...basics, 'aether'][index]] ?? 0)
        .gt(g.productionShape(best)?.economy.output[[...basics, 'aether'][index]] ?? 0) ? id : best))
    const key = JSON.stringify([slots, merge, split, g.isUnlocked('node', 'altar'), g.isUnlocked('node', 'fusion'),
      g.hasResearch('r.amplifier'), g.hasResearch('r.ink.foundation'), g.hasResearch('r.ink.mixer'), Math.floor(seconds / 10) % 2 && !split, selected])
    if (key === graphKey) return
    graphKey = key
    const oldNodes = g.state.blueprint.nodes, bp = { nodes: [], links: [] }
    const node = (id, type, design, cfg) => {
      assert.ok(g.isUnlocked('node', type), `Unavailable node: ${type}`)
      const old = oldNodes.find(n => n.id === id)
      // Rebuilding wiring after a lower reset must keep the paid processing
      // drawing until a replacement has actually been funded and installed.
      const held = design ?? (['ink-dyer','ink-mixer'].includes(type) ? old?.design : undefined)
      bp.nodes.push({ id, type, x: 0, y: 0, ...(held ? { design: held } : {}), ...(cfg ? { cfg } : old?.cfg ? { cfg: { ...old.cfg } } : {}) })
      return id
    }
    const wire = (from, to, port = 'out') => bp.links.push({ id: `audit-link-${bp.links.length}`, from, to, fromPort: port, toPort: 'in' })
    bp.nodes.push({ ...source })
    let last
    if (!merge) last = node('audit-gen-0', 'sigil', selected[0], { combined: 1 })
    else {
      last = node('audit-merge', 'merger')
      const n = Math.min(slots, extreme?6:10)
      for (let i = 0; i < n; i++) wire(node(`audit-gen-${i}`, 'sigil', selected[i % selected.length], { combined: 1 }), last)
      if (g.hasResearch('r.amplifier')) for (let i = 0; i < Math.min(16, slots - n); i++) {
        const next = node(`audit-amp-${i}`, 'sigil', amp); wire(last, next); last = next
      }
    }
    if (!split) wire(last, node('audit-sink', g.isUnlocked('node', 'altar') && Math.floor(seconds / 10) % 2 ? 'altar' : 'condenser'))
    else {
      const ends = [node('audit-mana', 'condenser')]
      if (g.isUnlocked('node', 'altar')) ends.push(node('audit-insight', 'altar'))
      if (merge) ends.push(node('audit-stock', 'merger'))
      ends.push(source.id)
      if (g.isUnlocked('node', 'fusion')) for (let i = 0; i < mixed.length; i++) {
        const fusion = node(`audit-fusion-${i}`, 'fusion', undefined, { recipe: i })
        ends.push(fusion)
        if (g.hasResearch('r.ink.mixer')) wire(fusion, node(`audit-ink-${mixed[i]}`, 'ink-mixer', undefined, oldNodes.find(n => n.id === `audit-ink-${mixed[i]}`)?.cfg ?? { color: i + 4, auto: 0 }))
      }
      if (g.hasResearch('r.ink.foundation')) for (let i = 0; i < basics.length; i++)
        ends.push(node(`audit-ink-${basics[i]}`, 'ink-dyer', undefined, oldNodes.find(n => n.id === `audit-ink-${basics[i]}`)?.cfg ?? { color: i, auto: 0 }))
      let seq = 0
      function distribute(from, port, targets) {
        if (targets.length === 1) { wire(from, targets[0], port); return }
        const half = Math.ceil(targets.length / 2), weight = id => id === 'audit-mana' ? 6 : 1
        const router = node(`audit-router-${seq++}`, 'splitter', undefined, { n: 2,
          w1: targets.slice(0, half).reduce((n, id) => n + weight(id), 0), w2: targets.slice(half).reduce((n, id) => n + weight(id), 0) })
        wire(from, router, port)
        distribute(router, 'o1', targets.slice(0, half)); distribute(router, 'o2', targets.slice(half))
      }
      distribute(last, 'out', ends)
    }
    if(extreme&&merge&&split)sourceBalancingGraph(bp,source.id,basics,mixed)
    g.setBlueprint(bp)
    const sigils = bp.nodes.filter(n => n.type === 'sigil')
    // Recreate an ordinary straight ley, using only an unlocked map tool.
    if (g.state.flags['ability.ley']) g.setLey({ pos: Object.fromEntries(sigils.map((n, i) => [n.id,
      { x: -.92 + 1.84 * i / Math.max(1, sigils.length - 1), y: 0 }])), lines: [{ id: 'audit-line', a: { x: -.98, y: 0 }, b: { x: .98, y: 0 } }] })
    assert.ok(g.slotsUsed() <= g.slotsMax())
    if(extreme)balanceSource(g)
    for (const link of bp.links) assert.ok(g.flow.nodes.get(link.from)?.ports.some(p => p.id === link.fromPort && p.dir === 'out'))
  }
  function buyResearch(id) {
    const level = g.researchLevel(id), cost = g.researchReady(id) ? g.researchCost(id) : undefined
    if (!cost || !g.canAfford(cost)) return false
    const before = { ...g.state.res }
    assert.equal(g.research(id), true)
    if (id.startsWith('r.ink.')) {
      for (const [currency, n] of Object.entries(cost)) assert.ok(g.state.res[currency].eq(before[currency].sub(n)), `Payment mismatch: ${currency}`)
      receipts.push({ seconds, id, level: level + 1, cost: amounts(cost), walletBefore: amounts(before),
        rates: amounts(g.produce), rawPerMinute: g.productionFor().devices.get(source.id)?.rate.mul(60).toString() })
    }
    return true
  }
  function request(res, amount) {
    if (!res.startsWith('ink.') || res === 'ink.raw') return
    const color = res.slice(4), device = g.state.blueprint.nodes.find(n => n.id === `audit-ink-${color}`)
    if (!device) return
    const gap = Math.max(0, new Decimal(amount).sub(g.state.res[res]).toNumber())
    if (!(gap > 0)) return
    if (FUSIONS[color]) {
      const materialYield=device.design?analyzeProcessing(g.state.designs[device.design].doc,color,g.ctx()).yield:1
      for(const [res,n]of Object.entries(dyeCost(color,gap,materialYield)))request(res,n)
    }
    const pending = device.cfg?.queued ?? 0
    // Decimal wallet addition may end an exact finite order one ULP short of
    // the next payment. Fund a tiny real extra batch rather than grant credit.
    if (gap > pending + 1e-9 || pending === 0) assert.ok(queueInk(g, device.id, Math.max(1e-8, gap - pending)))
  }
  function checkpoint(label) {
    const row = { label, seconds, ward: g.state.ward, ordinaryResearch: ordinary.filter(r => g.researchMaxed(r.id)).length,
      rates: amounts(g.produce), wallet: amounts(g.state.res), upgrades: { ...g.state.upgrades },
      inkLevels: Object.fromEntries(R.research.all().filter(r => r.branch === 'ink').map(r => [r.id, g.researchLevel(r.id)])),
      generators: g.state.blueprint.nodes.filter(n => n.type === 'sigil' && n.cfg?.combined === 1).map(n => ({ id: n.design, name: g.state.designs[n.design].name })),
      devices: [...g.productionFor().devices].map(([id, d]) => ({ id, feed: d.feed.toString(), capacity: d.capacity.mul(60).toString(), rate: d.rate.mul(60).toString() })) }
    checkpoints.push(row); console.log(JSON.stringify({ label, seconds, ward: row.ward, ordinaryResearch: row.ordinaryResearch,
      mana: row.rates.mana, raw: row.devices.find(d => d.id === source.id)?.capacity }))
  }
  checkpoint(recovered ? 'constructed recovered economy' : 'actual N0 reset')
  for (let turn = 0; turn < 2200; turn++) {
    for (let pass = 0; pass < 6; pass++) {
      let changed = false
      for (const r of ordinary) if (g.researchReady(r.id)) changed = buyResearch(r.id) || changed
      for (const star of R.stars.all()) if (g.starReady(star.id)) changed = g.lightStar(star.id) || changed
      for (const u of R.upgrades.all()) if (g.upgradeReady(u.id)) {
        const room = recovered&&!reinvest ? Math.max(0, (restoredOrdinary.upgrades[u.id] ?? 0) - (g.state.upgrades[u.id] ?? 0)) : Infinity
        let count=Math.min(room,g.upgradeBulk(u.id,'max').k)
        if(reinvest&&count>0){
          const budget=g.state.res[u.currency].mul(.2)
          while(count>0&&g.upgradeBulk(u.id,count).cost.gt(budget))count--
        }
        changed = !!g.buyUpgradeN(u.id,count) || changed
      }
      if (g.canAdvanceWard()) changed = g.advanceWard() || changed
      for (const id of ['foundation', ...basics]) if (g.researchReady(`r.ink.${id}`)) changed = buyResearch(`r.ink.${id}`) || changed
      rebuild()
      if (!changed) break
    }
    construction()
    paintFamilies()
    if(extreme)balanceSource(g)
    while (inkTarget < targets.length && g.researchLevel(`r.ink.${targets[inkTarget][0]}`) >= targets[inkTarget][1]) {
      checkpoint(`completed ${targets[inkTarget].join(':')}`); inkTarget++
    }
    // Three finite edits to one inherited path provide a concrete funded
    // color improvement before collecting the complete late research budget.
    const paintGoal = (painted===0||painted===1&&g.hasResearch('r.ink.processing')||painted===2&&g.hasResearch('r.ink.coordination'))?[1,10,30][painted]:undefined
    if (paintGoal !== undefined && g.hasResearch('r.ink.fire')) {
      const held = [0, 1, 10][painted], add = paintGoal - held
      request('ink.fire', add)
      if (g.state.res['ink.fire'].gte(add)) {
        const beforeDoc = g.state.designs[leaf].doc
        const selected = JSON.parse(readFileSync('docs/reviews/2026-10-10/ink-balance-v2/results.json', 'utf8')).paintCases
          .find(x => x.element === 'fire' && x.ink === 30).bestExistingLeafPath.shapeId
        const s = original.shapes.find(s => s.id === selected)
        const beforeRate = g.rate('mana'), beforeInk = g.state.res['ink.fire'], beforeOutput = new Decimal(g.productionShape(roots[0]).economy.output.fire)
        const fraction = Math.min(1, .1 / shapePaths(s)[0].total), from = (1 - fraction) / 2
        const doc = { ...beforeDoc, shapes: beforeDoc.shapes.map(shape => shape.id === s.id ? paintInterval(shape, from, from + fraction, { fire: add }) : shape) }
        const bill = inkBill(beforeDoc, doc)
        assert.equal(g.saveDesign(leaf, doc), true)
        assert.ok(g.state.res['ink.fire'].eq(beforeInk.sub(bill['ink.fire'])))
        const afterOutput = new Decimal(g.productionShape(roots[0]).economy.output.fire)
        assert.ok(afterOutput.gt(beforeOutput))
        paints.push({ seconds, totalInk: paintGoal, cost: bill, manaBefore: beforeRate.toString(), manaAfter: g.rate('mana').toString(),
          familyFireBefore: beforeOutput.toString(), familyFireAfter: afterOutput.toString(), familyMultiplier: afterOutput.div(beforeOutput).toString() })
        painted++
      }
    } else if (paintAmplifier && !amplifierPainted && g.researchLevel('r.ink.power') >= 4) {
      const beforeDoc = g.state.designs[amp].doc
      const pathLength = s => shapePaths(s)[0]?.total ?? 0
      const totalLength = beforeDoc.shapes.reduce((n, s) => n + pathLength(s), 0)
      const fraction = Math.min(1, 100 * g.ctx().ink.coverage / totalLength)
      const doc = { ...beforeDoc, shapes: beforeDoc.shapes.map(s => pathLength(s) > 0
        ? paintInterval(s, 0, fraction, { fire: 100 * pathLength(s) / totalLength }) : s) }
      const bill = inkBill(beforeDoc, doc)
      request('ink.fire', bill['ink.fire'])
      if (g.canAfford(bill)) {
        const beforeRate = g.rate('mana'), beforeInk = g.state.res['ink.fire']
        const before = g.productionShape(amp)
        assert.equal(g.saveDesign(amp, doc), true)
        assert.ok(g.state.res['ink.fire'].eq(beforeInk.sub(bill['ink.fire'])))
        const after = g.productionShape(amp)
        assert.equal(after.quality, before.quality); assert.equal(after.m, before.m); assert.equal(after.T, before.T)
        amplifierPaints.push({ seconds, cost: bill, manaBefore: beforeRate.toString(), manaAfter: g.rate('mana').toString(),
          gain: after.economy.amplifierInk.gain })
        amplifierPainted = true
      }
    } else if (inkTarget < targets.length) {
      const id = `r.ink.${targets[inkTarget][0]}`
      if (g.researchReady(id)) {
        const cost = g.researchCost(id)
        for (const [res, n] of Object.entries(cost)) request(res, n)
        buyResearch(id)
      }
    }
    if (inkTarget >= targets.length && painted === 3 && familyPainted && (!paintAmplifier || amplifierPainted)) { checkpoint('all ink studies paid'); break }
    // Manual lower resets unlock recovery; later unity is limited to ten-minute
    // boundaries and pays only the actual ledger. No balances are injected.
    const crownRecovery = recovered && g.crownRebuildCost().gt(g.state.res.crown)
      && g.ascendGain().add(g.state.res.crown).gte(g.crownRebuildCost())
    const dustRecovery = recovered && g.stardustRebuildCost().gt(g.state.res.stardust)
      && g.reforgeGain().add(g.state.res.stardust).gte(g.stardustRebuildCost())
    const crownNeeded = recovered && (crownRecovery || inkTarget < targets.length && targets[inkTarget][0] === 'opposite'
      && g.state.res.crown.lt(g.researchCost('r.ink.opposite').crown))
    const sealNeeded=recovered&&inkTarget<targets.length&&g.researchReady(`r.ink.${targets[inkTarget][0]}`)
      &&g.researchCost(`r.ink.${targets[inkTarget][0]}`).seal?.gt(g.state.res.seal)
    if(sealNeeded&&g.canUnify()&&g.unityGain().gte(g.researchCost(`r.ink.${targets[inkTarget][0]}`).seal.sub(g.state.res.seal))){
      const expected=g.unityGain(),before=g.state.res.seal,gain=g.unify()
      assert.ok(gain.eq(expected)&&g.state.res.seal.eq(before.add(gain)))
      resets.push({seconds,layer:'unity',gain:gain.toString()});graphKey=''
    } else if (g.canAscend() && (recovered ? crownNeeded : g.state.life.ascensions === 0 || g.ascendGain().gt(g.state.res.crown.mul(10).max(1)))) {
      const expected = g.ascendGain(), before = g.state.res.crown, gain = g.ascend()
      assert.ok(gain.eq(expected) && g.state.res.crown.eq(before.add(gain)))
      resets.push({ seconds, layer: 'ascend', gain: gain.toString() }); graphKey = ''
    } else if (g.canReforge() && (dustRecovery || g.state.life.reforges === 0 || [
      ...ordinary.filter(r => g.researchReady(r.id)).map(r => g.researchCost(r.id).stardust),
      ...R.stars.all().filter(s => g.starReady(s.id) && g.starCurrency(s.id) === 'stardust').map(s => g.starCost(s.id)),
      inkTarget < targets.length && g.researchReady(`r.ink.${targets[inkTarget][0]}`) ? g.researchCost(`r.ink.${targets[inkTarget][0]}`).stardust : undefined,
    ].some(cost => cost && cost.gt(g.state.res.stardust) && cost.lte(g.reforgeGain())))) {
      const gain = g.reforge(); resets.push({ seconds, layer: 'reforge', gain: gain.toString() }); graphKey = ''
    }
    if (!recovered && seconds > 0 && seconds % 600 === 0 && g.canUnify() && resetCount < 8) {
      const gain = g.unify(); resets.push({ seconds, layer: 'unity', gain: gain.toString() }); resetCount++; graphKey = ''
    }
    rebuild()
    const step = seconds < 600 ? 10 : 60
    g.simulate(step); seconds += step
    if (seconds % 600 === 0) checkpoint('recovery/production checkpoint')
  }
  checkpoint('final')
  const reloaded = new Game(deserialize(serialize(g.state)))
  assert.deepEqual(reloaded.state.researchLv, g.state.researchLv)
  const paidInkEquivalent = receipts.reduce((n, row) => n + Object.entries(row.cost).filter(([id]) => id.startsWith('ink.'))
    .reduce((sum, [, cost]) => sum + new Decimal(cost).toNumber(), 0), 0)
  if (inkTarget >= targets.length) assert.equal(paidInkEquivalent, R.research.all().filter(r=>r.branch==='ink').reduce((n,r)=>n+Array.from({length:r.levels??1},(_,i)=>Object.entries(g.researchCostAt(r.id,i)).filter(([id])=>id.startsWith('ink.')).reduce((s,[,v])=>s+v.toNumber(),0)).reduce((a,b)=>a+b,0),0))
  const result = { setup: recovered ? 'Constructed recovered-economy checkpoint: actual N0 reset and starter ink; ordinary investment levels, wallets and ledgers restored from the recorded fifth unity benchmark. No extra ink. Legal real streams, actual purchases/queues/edits and actual resets. '+(reinvest?'Continue buying ordinary investments with real earned resources beyond the initial checkpoint.':'Ordinary investments only rebuilt to recorded levels.')+' This is separate from the beginning-to-end recovery replay.'
      : 'One whosyourdaddy before the actual N0 reset. No grants after N0. Existing drawings retained; legal graph rebuilt as tools/slots unlock. Greedy actual ordinary purchases, fixed-order ink research, finite ink queues, three paid leaf edits, manual resets and real time advancement.',
    seconds, complete: inkTarget >= targets.length && painted === 3 && familyPainted && (!paintAmplifier || amplifierPainted), paidInkEquivalent,
    priceVersion:baselinePrices?baselineRevision:'working tree',
    cohort: extreme?'native refined geometry, phase alternatives and balanced real feeds':simple?'unpainted six-petal processing':'staged matched-color construction candidates', constructions,
    strategy:{extreme,reinvest,pacing,trialRewards:false,extremeInput:extreme?process.argv[extremeIndex+1]:undefined,inputHash:extreme?createHash('sha256').update(JSON.stringify(extremeInput)).digest('hex'):undefined,targets},
    familyPaints,receipts, checkpoints, paints, amplifierPaints, resets, credits: amounts(credits),
    missingOrdinary: ordinary.filter(r => !g.researchMaxed(r.id)).map(r => r.id),
    wardRequirements: g.wardRequirements(),
    target: targets[inkTarget], finalSaveHash: createHash('sha256').update(serialize(g.state)).digest('hex'),
    sourceHashes: executedHashes,
    limitations: 'A deterministic greedy economy policy, not normal human pacing or a lower bound. The retained cheat preset is unusually efficient. No browser interaction time, full geometric optimization, final library coverage or long-term cleaning budget is measured.' }
  mkdirSync(dirname(output), { recursive: true }); writeFileSync(output.replace(/\.json$/, '-save.txt'), exportSave(g.state)); writeFileSync(output, JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify({ output, complete: result.complete, seconds, target: result.target, paidInkResearchLevels: receipts.length, paints }))
} finally { await server.close() }
