/** Bounded III–VI route and offline fixed-price worksheet.
 * node tools/audits/subarray-route-v5.mjs OUTPUT [--compile] [--extreme]
 *   [--strategy=ordinary|skilled|dense] [--purchases=adaptive|growth|target] [--deadline-ms=300000]
 *   [--start=PAID_WARD3_OR_4_SAVE] [--stop-ward=5] [--funding-step=0.5]
 *   [--progression=required|completion] [--game-root=EXPORTED_SOURCE_TREE]
 *   [--deepening=none|affordable] (explicit current-save optional research policy)
 *   [--designs=fixed|adaptive] [--colors=off|on] [--color-purchases=affordable|staged]
 *   [--post-hours=24] (bounded paid pursuit of post-graduation color goals)
 *   [--capture-funding=r.sub.curve,r.sub.depth3] (save paid states before funding ticks)
 *   [--capture-stage-boundaries] (save the paid state immediately before advancing)
 *   [--amplifier-structures] (paid five-level amplifier campaign audit)
 *   [--structure-study=milestones|open] (open pursues any ready level)
 *   [--training-prices=PARTIAL_TRAINING_REPORT] (compile-only continuation)
 * Default entry is counterfactual. --start retains an actual III or IV checkpoint.
 * Compilation designs fixed bills offline; it is not campaign acceptance.
 * --price-design=baseline uses the required route with --compile only. */
import { simulationLoader } from '../simulator/loader.mjs'
import BaseDecimal from 'break_eternity.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { openSync, closeSync } from 'node:fs'
import { resolve, join } from 'node:path'
const out = resolve(process.argv[2]), compile = process.argv.includes('--compile'), extreme = process.argv.includes('--extreme')
const option = (key, fallback) => process.argv.find(a => a.startsWith(`--${key}=`))?.slice(key.length + 3) ?? fallback
const strategyName = option('strategy', 'legacy'), purchases = option('purchases', 'growth')
const priceDesign = option('price-design', 'historical')
const progression = option('progression', 'completion'), gameRoot = resolve(option('game-root', '.'))
const deepening = option('deepening', 'none')
const designs = option('designs', 'fixed'), colors = option('colors', 'off')
const colorPurchases = option('color-purchases', 'affordable')
const postHours = Number(option('post-hours', 0)), postStop = Symbol('post-graduation time budget reached')
const trainingPrices = option('training-prices','')
const quoteColors = process.argv.includes('--quote-colors')
const probeSeals = process.argv.includes('--probe-seals')
const postElements=process.argv.includes('--post-elements'),quoteElements=process.argv.includes('--quote-elements')
if(quoteElements&&(!postElements||strategyName!=='ordinary'))throw Error('Element quotation requires the ordinary post-element route')
const startFile = option('start', ''), fundingStep = Number(option('funding-step', .5))
const captureFunding=new Set(option('capture-funding','').split(',').filter(Boolean))
const captureStageBoundaries=process.argv.includes('--capture-stage-boundaries')
const amplifierStructures=process.argv.includes('--amplifier-structures')
const structureStudyPolicy=option('structure-study','milestones')
if (!['milestones','open'].includes(structureStudyPolicy)) throw Error('Unknown amplifier study policy')
if([...captureFunding].some(id=>! /^(?:r\.[\w.]+|work\.\d+)$/.test(id))||(captureFunding.size||captureStageBoundaries)&&compile)throw Error('Captures require fixed-price research or commission IDs')
const minInvestmentETA = Number(option('min-investment-eta',designs==='adaptive'?'30':String(fundingStep)))
const stopWard = Number(option('stop-ward', 0)), stageStop = Symbol('chapter checkpoint reached')
const quoteScale = Number(option('quote-scale', 1))
if (!['legacy', 'ordinary', 'skilled', 'dense'].includes(strategyName) || !['adaptive', 'growth', 'target'].includes(purchases)) throw Error('Unknown strategy or purchase policy')
if (!['required', 'completion'].includes(progression)) throw Error('Unknown progression policy')
if (!['none', 'affordable'].includes(deepening)) throw Error('Unknown deepening policy')
if (!['fixed', 'adaptive'].includes(designs) || !['off', 'on'].includes(colors)) throw Error('Unknown drawing policy')
if (!['affordable', 'staged'].includes(colorPurchases)) throw Error('Unknown color purchase policy')
if (!Number.isFinite(postHours) || postHours < 0) throw Error('Invalid post-graduation time budget')
if (!Number.isFinite(minInvestmentETA) || minInvestmentETA < 0) throw Error('Invalid investment lookahead')
if (trainingPrices && !compile) throw Error('Price overrides are forbidden in fixed-price acceptance')
if (quoteColors && (colors!=='on'||colorPurchases!=='staged')) throw Error('Color quotation needs the staged coloring policy')
if (!['historical', 'baseline'].includes(priceDesign)) throw Error('Unknown offline price design')
if (compile && progression !== 'completion' && priceDesign !== 'baseline') throw Error('Historical price compilation requires the completion route')
if (compile && strategyName !== 'ordinary') throw Error('Offline price compilation requires the public ordinary construction policy')
if (!(fundingStep > 0) || !Number.isFinite(fundingStep)) throw Error('Funding step must be finite and positive')
if (!(quoteScale > 0) || !Number.isFinite(quoteScale)) throw Error('Quote scale must be finite and positive')
if (![0, 4, 5, 6].includes(stopWard)) throw Error('Stop ward must be 4, 5 or 6')
mkdirSync(out, { recursive: true })
if (!process.argv.includes('--child')) {
  const fd = openSync(join(out, 'run.log'), 'w'), start = performance.now(), deadline = Number(option('deadline-ms', 300000))
  const child = spawnSync(process.execPath, [import.meta.filename, ...process.argv.slice(2), '--child'], { timeout: deadline, stdio: ['ignore', fd, fd] })
  closeSync(fd)
  const run = { strategyName, purchases, deadline, wallSeconds: (performance.now() - start) / 1000,
    completed: child.status === 0, exit: child.status, signal: child.signal, error: child.error?.message }
  writeFileSync(join(out, 'run.json'), JSON.stringify(run, null, 2) + '\n'); console.log(JSON.stringify(run))
  process.exit(child.status === 0 ? 0 : 1)
}
const server = await simulationLoader({ root:gameRoot, cacheDir:join(out,'.vite'),paintDetails:'summary',planarResearch:!compile })
const Decimal = (await server.ssrLoadModule('break_eternity.js')).default ?? BaseDecimal
const input = startFile || 'docs/reviews/2026-10-04/economy-v3/j-fixed-ii-check/data/v3-j-fixed-ii-check-ward3.txt.gz'
const report = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), input,
  diagnosticDetails:'law summaries; full economic output, quota evidence and contribution counts',
  inputSHA256: createHash('sha256').update(readFileSync(input)).digest('hex'), compile, quoteColors, probeSeals, postElements, quoteElements, prestigeFunding:postElements?'native banked resets with paid recovery':'single target payout', priceDesign, extreme, strategyName, purchases, progression, deepening, designs, colors, colorPurchases, postHours, minInvestmentETA, gameRoot, fundingStep, stopWard, costs: {}, colorCosts:{}, colorQuotes:[], events: [], checkpoints: [],
  boundary: (startFile ? 'Continuation of the complete supplied chapter entry, retaining wallets, ledgers, investments, drawings and history. Fresh-campaign provenance must be verified against its prefix report. ' : 'III entrance counterfactual: preserves paid chapter I–II investments, charts and discoveries from the archived ordinary fixture; clears wallets and old cycle counters, uses v5 chapter multipliers, no v4 grandfather rights. Not a fresh-save campaign. ') +
    'Drawing and decisions are instant. No resource grants. Familiars and supply automation are disabled for the explicit strategy controller. Funding ticks have a recorded minimum duration; raw ETAs are separate. Prices compile offline only in --compile mode; final verification uses fixed BAL values.' }
const sources = execFileSync('git', ['ls-files', 'src/core', 'src/content', 'tools/audits/manual-economy-model.ts', 'tools/simulator/growth-designs.ts', 'tools/simulator/ley_layouts.ts'], { encoding: 'utf8' }).trim().split(/\r?\n/)
sources.push('src/core/paint/star-definitions.ts','src/core/paint/legacy-stars.ts','src/content/economy/amplifier-progression.ts', 'src/content/economy/paint-balance.ts',
  'src/content/economy/planar-prices.ts',
  'tools/simulator/loader.mjs', 'tools/simulator/geometry-cache.ts', 'tools/simulator/fast-cluster.ts',
  'tools/simulator/ley-strategy.ts', 'tools/audits/ley-campaign-purchases.ts')
report.sourceSHA256 = Object.fromEntries([...new Set([...sources, 'src/content/economy/subarray-samples.ts', 'src/core/economy/prestige-ledger.ts', 'tools/audits/subarray-route-v5.mjs'])]
  .concat('tools/audits/post-element-policy.ts', 'src/content/testing/postElementPresets.ts', 'src/content/economy/post-elements.ts', 'src/core/sigil/triconfluence.ts', 'tools/audits/subarray-calibration-policy.ts', 'tools/audits/planar-color-policy.ts','tools/audits/research-price-floors.ts').map(path => [path, createHash('sha256').update(readFileSync(resolve(gameRoot, path))).digest('hex')]))
report.controllerSHA256 = createHash('sha256').update(readFileSync(import.meta.filename)).digest('hex')
let lastFlush = 0
const flush = (force = false) => {
  if (!force && Date.now() - lastFlush < 1000) return
  writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n'); lastFlush = Date.now()
}
const emit = row => { report.events.push(row); console.log(JSON.stringify(row)); flush() }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { newState, ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { createSubarraySample } = await server.ssrLoadModule('/src/content/economy/subarray-samples.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { affordableCount } = await server.ssrLoadModule('/src/core/economy/cost.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc, BASE_ELEMENTS, FUSED_ELEMENTS, FUSIONS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { circleAmp, fireStack } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { manualWorks, independentProduction, physicalGenerator, recipeFlow } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { leyStrategyCandidates, leyStrategyContextKey, selectLeyStrategy } = await server.ssrLoadModule('/tools/simulator/ley-strategy.ts')
  const { LEY_STUDIES, LEY_STARS, LEY_DEEPENING, LEY_REWRITE, leyPurchaseTargets, leyPurchaseLevel,
    leyPurchaseCost, leyPurchaseReady, leyPurchaseDecision, observeLeyPurchases } = await server.ssrLoadModule('/tools/audits/ley-campaign-purchases.ts')
  const { albumCommission, albumCheck, enshrine, endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { PLANAR_PRICES } = await server.ssrLoadModule('/src/content/economy/planar-prices.ts')
  const { FUSION_RECIPES, SECONDARY_FUSIONS }=await server.ssrLoadModule('/src/core/elements.ts')
  const { POST_ELEMENTS }=await server.ssrLoadModule('/src/content/economy/post-elements.ts')
  const { PostElementSamples }=await server.ssrLoadModule('/tools/audits/post-element-policy.ts')
  const commissions = PLANAR_PRICES.commissions
  if (trainingPrices) {
    const bytes=readFileSync(trainingPrices), previous=JSON.parse(bytes)
    report.trainingPrices={ path:resolve(trainingPrices),sha256:createHash('sha256').update(bytes).digest('hex') }
    Object.assign(report.costs,previous.costs)
    Object.assign(report.colorCosts,previous.colorCosts??{})
    report.colorQuotes.push(...previous.colorQuotes??[])
    for(const [id,cost] of Object.entries(previous.colorCosts??{}))if(R.stars.has(id))R.stars.must(id).cost=cost
    for (const [id,cost] of Object.entries(previous.costs)) {
      if (id.startsWith('work.')) Object.assign(commissions[Number(id.slice(5))],cost)
      else if (R.research.has(id)) { const r=R.research.must(id);r.cost=cost;r.costCurves=Object.fromEntries(Object.entries(cost).map(([currency,base])=>[currency,{base,linear:0}])) }
    }
  }
  report.prestigeRules = BAL.v5.prestige
  const { SUBARRAY_STRATEGIES, investmentCompletionSeconds, calibrationRelativeError, calibrationPrestigeLayer, calibrationInvestmentScore } = await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const { colorCalibrationDoc, colorOrbit, optimizedColorSample, REFERENCE_BUDGETS } = await server.ssrLoadModule('/tools/audits/planar-color-policy.ts')
  const {researchPriceFloors}=await server.ssrLoadModule('/tools/audits/research-price-floors.ts')
  const {campaignAmplifiers,STRUCTURE_RESEARCH}=await server.ssrLoadModule('/tools/audits/amplifier-campaign-policy.ts')
  report.amplifierStructures=amplifierStructures
  report.structureStudyPolicy=structureStudyPolicy
  report.structureStudy={ observations:[], purchases:[], milestones:[] }
  report.leyStudy={ policy:'Geometry and chart unlocks: frozen current-funding ETA <= 600 seconds. Strength: earned cash and selected spellcraft use, chapter/commission caps. Completion funds chart prerequisites.',
    observations:[], purchases:[], selections:[], usage:{} }
  report.sourceSHA256['tools/audits/amplifier-campaign-policy.ts']=createHash('sha256').update(readFileSync(resolve(gameRoot,'tools/audits/amplifier-campaign-policy.ts'))).digest('hex')
  const strategy = SUBARRAY_STRATEGIES[strategyName]
  report.strategy = strategy ?? { legacy: true, extreme }
  const bytes = readFileSync(input), old = deserialize((input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString()), s = startFile ? old : newState()
  if (!startFile) {
    for (const key of ['upgrades', 'stars', 'starHistory', 'starCosts', 'researchLv', 'techniques']) s[key] = old[key]
    s.ward = 3; s.research = old.research.filter(id => (R.research.get(id)?.tier ?? 1) <= 2); s.researchHistory = [...s.research]
    s.life.ascensions = old.life.ascensions; s.life.reforges = old.life.reforges
    for (const [id, value] of Object.entries(old.rules)) if ((R.rules.get(id)?.tier ?? 1) <= 2) s.rules[id] = value
    for (const [id, value] of Object.entries(old.trials)) if ((R.trials.get(id)?.tier ?? 1) <= 2) s.trials[id] = value
    for (const [id, value] of Object.entries(old.named)) if ((R.named.get(id)?.tier ?? 1) <= 2) s.named[id] = value
    for (const [id, value] of Object.entries(old.flags)) if (id.startsWith('curio.') || id === 'altar') s.flags[id] = value
  }
  if (![3,4,5,6].includes(s.ward) || s.economyVersion !== ECONOMY_VERSION) throw Error('Expected a current chapter III–VI entry')
  if (stopWard && stopWard <= s.ward) throw Error('Stop ward must follow the supplied entry')
  report.economyVersion = ECONOMY_VERSION
  report.entryWard = s.ward
  report.startTime = s.life.playTime
  report.entry = { resources: { ...s.res }, prestige: { ...s.prestige }, life: { ...s.life }, upgrades: { ...s.upgrades }, research: [...s.research] }
  writeFileSync(join(out, 'entry.txt.gz'), gzipSync(serialize(s)))
  for (const f of R.familiars.all()) s.familiars[f.id] = false
  s.automation.supply = false
  const g = new Game(s), ids = {}, sampleIds = new Set()
  let leyPurchaseLabel='other-native-purchase'
  observeLeyPurchases(g, receipt => {
    const row={...receipt,label:leyPurchaseLabel}
    report.leyStudy.purchases.push(row);emit(row)
  })
  const colorQuotes = new Set()
  g.bus.on('star:lit', ({ id }) => {
    if (id.startsWith('s.paint')) emit({ kind:'paint-purchase', id, currency:g.starCurrency(id), cost:s.starCosts[id], t:s.life.playTime, ward:s.ward })
  })
  // Real fresh entries contain paid investments in every element and fusion.
  // Reuse their saved drawings to restore these currencies after upper resets.
  const baseIds = {}
  const baseValues=Object.fromEntries(BASE_ELEMENTS.map(e=>[e,new Decimal(0)]))
  for (const id of s.designOrder) {
    if (s.designs[id].doc.shapes.some(sh=>sh.prim==='sub') || g.analysisFor(id)?.kind!=='generator') continue
    const shape=g.productionShape(id)
    for (const element of BASE_ELEMENTS) {
      const value=new Decimal(shape?.economy?.output[element]??shape?.output[element]??0)
      if (value.gt(baseValues[element])) { baseValues[element]=value;baseIds[element]=id }
    }
  }
  const originalMaterials={...baseIds}, coloredMaterials=new Set()
  const drawingTrees=new Map(), drawingBodies=new Map(), postRoots=new Map()
  const tree=(key,build)=>{
    if(!drawingTrees.has(key)){
      const made=build();drawingTrees.set(key,made)
      for(const id of made)drawingBodies.set(id,s.designs[id].doc)
    }
    return drawingTrees.get(key)
  }
  const updateDrawing=(id,doc)=>{
    if(JSON.stringify(s.designs[id].doc)!==JSON.stringify(doc))g.saveDesign(id,doc)
  }
  let amp, ampOptions=[], leyMode = g.hasResearch('r.ley'), restoring = false, selectedPlan, ampKey = '', preparing = false, sourceKey = '', fundingColors = false, until = Infinity, optimizingPost = postElements && !!s.flags.ending, colorQuote
  const postSamples=new PostElementSamples(g,strategyName!=='ordinary',data=>emit({kind:'post-element-candidate',...data})),postIds={},postFusion={},postRecipe={}
  let selectingPost=false
  const legacyPaint=()=>{
    const paint=g.ctx().paint
    return paint&&{...paint,colors:paint.colors.filter(e=>!POST_ELEMENTS.includes(e))}
  }
  const legacyTunes=()=>g.modifiers().filter(m=>m.stat.startsWith('tune.')&&!m.stat.startsWith('tune.elements.'))
  const now = () => g.state.life.playTime
  const summary = () => ({ t: now(), ward: s.ward, depth: g.economicSubDepth(), amplifierDepth: g.stats.get('amp.chain'),
    amplifierEfficiency: R.stats.has('amp.efficiency') ? g.stats.get('amp.efficiency') : 1,
    amplifierFullDepth: R.stats.has('amp.fullDepth') ? g.stats.get('amp.fullDepth') : g.stats.get('amp.chain'),
    transfer: g.subTransfer(), follow: g.stats.get('amp.follow'), slots: g.slotsMax(), capacity: g.stats.get('capacity') })
  function save(name, doc) { const id = g.createDesign(name, doc); for (let p = 0; p < 3; p++) g.notice(g.analysisFor(id)); return id }
  function affordableDeepening() {
    if (deepening !== 'affordable') return
    for (const r of R.research.all()) if (r.id !== LEY_DEEPENING && r.branch === 'deepen' && (r.tier ?? 1) >= 2 && g.researchReady(r.id)) {
      const plan = g.researchBulk(r.id)
      if (!plan.levels) continue
      const level = g.researchLevel(r.id), bought = g.researchN(r.id, plan.levels)
      if (bought !== plan.levels) throw Error(`Deepening preview differs ${r.id}`)
      emit({ kind: 'deepening', id: r.id, level, levels: bought, cost: plan.cost, ...summary() })
    }
  }
  function amplifier() {
    const capacity = Math.max(1, Math.floor(g.stats.get('capacity'))), length = Math.min(36, Math.floor(g.stats.get('ins.slots')))
    const key = JSON.stringify([capacity, length, colors === 'on' && legacyPaint(),
      amplifierStructures && [g.ctx().precision,g.ctx().symCap,g.ctx().junctionCap,legacyTunes(),s.ward,g.hasResearch('r.ray')]])
    if (amp && key === ampKey) return
    let doc = circleAmp(capacity)
    if (length >= 3) doc.ins = { text: `T${'U'.repeat(length - 2)}W` }
    if (colors === 'on') doc = colorCalibrationDoc(g, doc, 'fire', true)
    if (!amplifierStructures) {
      if (amp) g.saveDesign(amp, doc); else amp = save('审计：满承载放大器', doc)
    } else {
      const candidates=[doc,...campaignAmplifiers(g,strategyName!=='ordinary').map(d=>colors==='on'?colorCalibrationDoc(g,d,'fire',true):d)]
      const analyses=candidates.map(doc=>({doc,a:g.analyzeDoc(doc)})).filter(c=>c.a.kind==='amplifier')
      const frontier=analyses.filter((a,i)=>!analyses.some((b,j)=>i!==j&&b.a.m>=a.a.m&&b.a.T>=a.a.T&&(b.a.m>a.a.m||b.a.T>a.a.T||j<i)))
      ampOptions=frontier.map((c,i)=>{
        const id=ampOptions[i]??save(`审计：结构增幅候选 ${i+1}`,c.doc)
        updateDrawing(id,c.doc);return id
      })
      amp=ampOptions[0]
    }
    ampKey = key
  }
  function sources() {
    affordableDeepening()
    if (colors==='on') for(const element of ['earth','water','wind']) {
      if (!originalMaterials[element] || coloredMaterials.has(element) || !g.ctx().paint?.colors.includes(element)) continue
      const raw=s.designs[originalMaterials[element]].doc,doc=colorCalibrationDoc(g,raw,element)
      baseIds[element]=save('配色材料源 · '+element,doc);coloredMaterials.add(element)
    }
    // Entry research now has a real bill: support resets can occur before the
    // first subarray is learned. Restore the purchased non-nested sources.
    if (!g.hasResearch('r.sub')) { amplifier(); g.checkUnlocks(); return }
    // Post-graduation drawings are reconsidered at construction milestones.
    // A reset's temporary stats do not justify redrawing every tested family.
    const postKey=optimizingPost&&JSON.stringify([g.economicSubDepth(),g.stats.get('ins.slots'),g.subTransfer(),
      legacyTunes(),colors==='on'&&legacyPaint()])
    if(postKey&&postRoots.has(postKey)){
      Object.assign(ids,postRoots.get(postKey));amplifier();g.checkUnlocks();return
    }
    const key = JSON.stringify([g.economicSubDepth(), g.stats.get('ins.slots'), g.stats.get('sub.cycles'),
      g.subTransfer(), g.ctx().precision, g.ctx().capacity, Object.fromEntries(Object.entries(g.state.rules).filter(([id])=>id!=='dv.triconfluence')),
      legacyTunes(), colors === 'on' && legacyPaint(), optimizingPost])
    if (strategy && key === sourceKey) { amplifier(); g.checkUnlocks(); return }
    amplifier()
    for (const kind of ['fire', 'aether']) {
      const budget = designs === 'adaptive' && strategy ? optimizingPost ? [4,8,12] : REFERENCE_BUDGETS[strategyName]
        : [strategy?.references[kind] ?? (extreme ? (kind === 'fire' ? 96 : 144) : 12)]
      let selected
      for (const refs of budget) {
        const made = tree(JSON.stringify(['ordinary',kind,refs,g.economicSubDepth(),g.stats.get('ins.slots')]),()=>createSubarraySample(g, kind, refs))
        if (!made.length) throw Error(`Missing sample ${kind}`)
        if (colors === 'on') {
          const leaf = made[0], orbit = colorOrbit(g, kind, strategyName === 'ordinary' ? 4 : 8)
          const painted = colorCalibrationDoc(g, drawingBodies.get(leaf), kind)
          const alternative = orbit && { ...orbit, ins: painted.ins }
          updateDrawing(leaf, alternative && g.economicForDoc(alternative).output[kind].gt(g.economicForDoc(painted).output[kind]) ? alternative : painted)
          for (const id of made.slice(1)) updateDrawing(id, colorCalibrationDoc(g, drawingBodies.get(id), kind))
        }
        made.forEach(id => sampleIds.add(id))
        const roots=designs==='adaptive'?made:[made.at(-1)]
        for(const root of roots){
          const value=g.productionShape(root).economy.output[kind]
          if (!selected || value.gt(selected.value)) selected={made,refs,value,root}
        }
      }
      if (optimizingPost && colors==='on' && strategyName!=='ordinary') {
        const delivered=root=>{ids[kind]=root;return configure(kind==='fire'?'mana':'aether')}
        let delivery=delivered(selected.root)
        for (const refs of strategyName==='dense'?[1,2,4]:[2,4]) for (const radius of [.4,.6]) {
          const made=tree(JSON.stringify(['optimized',kind,refs,radius,g.economicSubDepth(),g.stats.get('ins.slots')]),()=>optimizedColorSample(g,kind,refs,radius))
          for(const id of made)updateDrawing(id,colorCalibrationDoc(g,drawingBodies.get(id),kind))
          made.forEach(id=>sampleIds.add(id))
          for(const root of made){
            const value=g.productionShape(root).economy.output[kind]
            const rate=delivered(root)
            if (rate.gt(delivery)) {delivery=rate;selected={made,refs,value,radius,root}}
          }
        }
      }
      const { made, refs } = selected
      ids[kind] = selected.root
      if (strategy?.compareCycles && g.stats.get('sub.cycles') > 0) {
        // Reuse an ordinary frame at two saved IDs and close A -> B -> A.
        // This is a player edit with the currently purchased finite depth.
        const a = save(`回环对照 ${kind} A`, s.designs[made[1]].doc)
        const b = save(`回环对照 ${kind} B`, { ...s.designs[made[1]].doc, shapes: s.designs[made[1]].doc.shapes.map(sh => sh.prim === 'sub' ? { ...sh, p: { ...sh.p, did: +a.slice(1) } } : sh) })
        g.saveDesign(a, { ...s.designs[a].doc, shapes: s.designs[a].doc.shapes.map(sh => sh.prim === 'sub' ? { ...sh, p: { ...sh.p, did: +b.slice(1) } } : sh) })
        const chain = g.productionShape(ids[kind]).economy.output[kind], cycle = g.productionShape(a).economy.output[kind]
        let useCycle=cycle.gt(chain)
        if(optimizingPost){
          const original=ids[kind],currency=kind==='fire'?'mana':'aether',before=configure(currency)
          ids[kind]=a;useCycle=configure(currency).gt(before);ids[kind]=original
        }
        emit({ kind: 'topology-choice', element: kind, chain, cycle, selected: useCycle ? 'cycle' : 'chain', ...summary() })
        if (useCycle) ids[kind] = a
      }
      if (designs === 'adaptive') emit({ kind: 'reference-choice', element: kind, references: refs, budget,
        radius:selected.radius??.95,selectedDepth:made.indexOf(ids[kind]), output: g.productionShape(ids[kind]).economy.output[kind], ...summary() })
    }
    affordableDeepening()
    amplifier()
    sourceKey = key
    if(postKey)postRoots.set(postKey,{...ids})
    if (strategy) emit({ kind: 'drawing-change', sources: { ...ids }, references: strategy.references,
      output: Object.fromEntries(['fire', 'aether'].map(e => [e, g.productionShape(ids[e]).economy.output[e]])), ...summary() })
    g.checkUnlocks()
    const opened = R.stars.all().filter(st => st.id.startsWith('s.paint') && !colorQuotes.has(st.id)
      && s.ward >= (st.tier ?? 1) && (st.requiresResearch ?? []).every(id => g.hasResearch(id))
      && (!st.requiresFlag || s.flags[st.requiresFlag]))
    if (opened.length) {
      configure('mana')
      const forecast = Object.fromEntries(['reforge', 'ascend', 'unity'].map(layer => [layer,
        R.prestige.must(layer).gain({ ...s, run:{ ...s.run, manaTotal:s.run.manaTotal.add(g.rate('mana').mul(1800)) } }, g.stats, g.crystallizationFactor())]))
      for (const st of opened) {
        colorQuotes.add(st.id)
        emit({ kind:'paint-budget', id:st.id, forecast30m:forecast,
          wallet:{ stardust:s.res.stardust,crown:s.res.crown,seal:s.res.seal }, ...summary() })
      }
    }
  }
  function efficiency(grade) {
    for (let n = 1; n <= grade; n++) if (R.research.has(`r.amp.eff.${n}`) && !g.hasResearch(`r.amp.eff.${n}`)) research(`r.amp.eff.${n}`, compile && priceDesign === 'baseline' ? 5 : 0)
  }
  function fixedConfiguration(currency, named = false, count = named ? 3 : 1, native = true) {
    const nodes = [], links = [], active = []
    const add = (id, type, design) => { nodes.push({ id, type, design, x: nodes.length * 160, y: 0, ...(type === 'sigil' ? { cfg: { combined: 1 } } : {}) }); if (type === 'sigil') active.push(id) }
    const wire = (a, b) => links.push({ id: `l${links.length}`, from: a, fromPort: 'out', to: b, toPort: 'in' })
    const pair = FUSIONS[currency]
    const source = element => postIds[element] ?? (element === 'fire' ? ids.fire : element === 'aether' ? ids.aether : baseIds[element])
    for (let i = 0; i < count; i++) {
      const element = pair ? pair[i % 2] : ['mana', 'insight'].includes(currency) ? 'fire' : currency
      const design = source(element)
      if (!design) throw Error(`No saved source for ${element}`)
      add(`s${i}`, 'sigil', design)
    }
    let tail = 's0'
    if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
    if (amp) for (let i = count; i < Math.min(g.slotsMax(), count + Math.floor(g.stats.get('amp.chain'))); i++) { const next = `amp${i}`; add(next, 'sigil', amp); wire(tail, next); tail = next }
    if(postFusion[currency]){
      const entry=FUSION_RECIPES[postRecipe[currency]]
      const secondary=entry.ingredients.find(x=>SECONDARY_FUSIONS[x.element])
      if(secondary){add('fusion-primer','fusion');nodes.at(-1).cfg={recipe:FUSION_RECIPES.findIndex(r=>r.product===secondary.element)};wire(tail,'fusion-primer');tail='fusion-primer'}
      add('fusion','fusion');nodes.at(-1).cfg={recipe:postRecipe[currency]};wire(tail,'fusion')
    }
    else if (pair) { add('fusion', 'fusion'); nodes.at(-1).cfg = { recipe: FUSED_ELEMENTS.indexOf(currency) }; wire(tail, 'fusion') }
    if (currency === 'mana' || currency === 'insight') { add('sink', currency === 'mana' ? 'condenser' : 'altar'); wire(tail, 'sink') }
    g.setBlueprint({ nodes, links })
    leyMode=g.leyOpen()
    if (leyMode) {
      // A deterministic starting layout makes cached count decisions independent
      // of whichever currency or candidate was evaluated immediately before them.
      g.setLey({pos:Object.fromEntries(active.map((id,i)=>[id,{x:(i%3-1)*.6,y:0}])),
        lines:g.stats.get('ley.lines')>=1?[{id:'line',a:{x:-.6,y:0},b:{x:.6,y:0}}]:[]})
      const evaluate=game=>independentProduction(game)[currency]??new Decimal(0)
      if (native) {
        const selection=selectLeyStrategy(g,currency,{evaluate,requireNamed:named?'desargues':undefined})
        const {candidate,rate,baselineRate,candidatesCount,nativeEvaluations}=selection
        const chosen={id:candidate.id,families:candidate.families,spellcraftRelations:candidate.spellcraftRelations,
          lines:candidate.layout.lines.length,budget:g.stats.get('ley.lines'),rate:rate.toString(),baselineRate:baselineRate.toString(),candidatesCount,nativeEvaluations}
        selectedPlan={...selectedPlan,ley:chosen}
        return rate
      }
      let best,rate=new Decimal(-1)
      for (const candidate of leyStrategyCandidates(g)) {
        g.setLey(candidate.layout)
        const value=evaluate(g)
        if(value.gt(rate)){best=candidate;rate=value}
      }
      if(!best)throw Error('No legal ley strategy')
      g.setLey(best.layout)
      return rate
    }
    return native ? g.rate(currency) : independentProduction(g)[currency]??new Decimal(0)
  }
  let planStats, planCounts = new Map()
  report.configurationSearch={ searches:0,hits:0,maxDecisionError:0 }
  function configure(currency, named = false, retry = 0) {
    if(postElements&&POST_ELEMENTS.includes(currency)&&!postIds[currency]&&!selectingPost){
      selectingPost=true
      try{
        let choice=postSamples.select(currency,root=>{postIds[currency]=root;postFusion[currency]=false;return configure(currency,named,retry)})
        const synthesis=postSamples.select(currency,root=>{
          postIds[currency]=root;postFusion[currency]=true
          const input=physicalGenerator(g,g.productionShape(root));let bestIndex=-1,bestOutput=new Decimal(-1)
          for(const [index,entry]of FUSION_RECIPES.entries())if(entry.product===currency){
            const secondary=entry.ingredients.find(x=>SECONDARY_FUSIONS[x.element])
            const flow=secondary?recipeFlow(g,input,FUSION_RECIPES.find(r=>r.product===secondary.element)):input
            const value=recipeFlow(g,flow,entry)[currency]
            if(value.gt(bestOutput)){bestOutput=value;bestIndex=index}
          }
          postRecipe[currency]=bestIndex
          return configure(currency,named,retry)
        },true)
        synthesis.recipe=postRecipe[currency]
        emit({kind:'post-element-route-comparison',element:currency,direct:choice,synthesis,...summary()})
        if(synthesis.rate.gt(choice.rate))choice=synthesis
        postIds[currency]=choice.root;postFusion[currency]=choice.synthesis;if(choice.synthesis)postRecipe[currency]=choice.recipe
        emit({kind:'post-element-drawing',element:currency,...choice,...summary()})
      }finally{selectingPost=false}
    }
    if (!strategy || named || !amp) { selectedPlan = { currency, generators: named ? 3 : 1 }; return fixedConfiguration(currency, named) }
    const stats=g.stats
    if (planStats!==stats) { planStats=stats;planCounts=new Map() }
    const signature=JSON.stringify([currency,g.leyOpen(),leyStrategyContextKey(g),
      [...new Set([...Object.values(ids),...Object.values(baseIds),...Object.values(postIds)])].map(id=>[id,g.savedAnalysisKey(id)]),
      postIds[currency],postFusion[currency],postRecipe[currency],
      (amplifierStructures?ampOptions:[amp]).map(id=>[id,g.savedAnalysisKey(id)])])
    const install=choice=>{
      const {count,id}=choice
      amp=id
      selectedPlan = { currency,generators:count,amplifiers:Math.min(g.slotsMax()-count,Math.floor(g.stats.get('amp.chain'))) }
      return fixedConfiguration(currency,false,count)
    }
    if (planCounts.has(signature)) { report.configurationSearch.hits++;return install(planCounts.get(signature)) }
    report.configurationSearch.searches++
    let best = { count: 1, id:amp, rate: new Decimal(-1) }
    for (const id of amplifierStructures?ampOptions:[amp]) for (let count = FUSIONS[currency] ? 2 : 1; count <= g.slotsMax(); count++) {
      amp=id
      const rate = fixedConfiguration(currency, false, count, false)
      if (rate.gt(best.rate)) best = { count, id, rate }
    }
    const actual=install(best)
    if (g.stats!==stats && retry<2) return configure(currency,named,retry+1)
    const error=calibrationRelativeError(best.rate,actual)
    report.configurationSearch.maxDecisionError=Math.max(report.configurationSearch.maxDecisionError,error)
    if (error>1e-9) throw Error(`Independent configuration prediction ${currency}: ${error}`)
    if (g.stats===stats) planCounts.set(signature,best)
    return actual
  }
  // The initial calibration can pace studies by five public milestones.
  // Acceptance uses "open": any ready level taking <= ten minutes is pursued,
  // with no chapter/level gating. Record deferred quotes and actual paid waits.
  let studyingStructure=false, structureTarget=1
  function studyStructures(label) {
    if (!amplifierStructures || studyingStructure || restoring || preparing) return
    studyingStructure=true
    try {
      const milestone={'r.sub.depth2':2,'r.sub.depth3':3,'r.sub.depth5':4,'r.amp.16':5}[label]
      if (milestone) structureTarget=Math.max(structureTarget,milestone)
      amplifier()
      const rates=Object.fromEntries(['mana','insight',...(ids.aether?['aether']:[])].map(c=>[c,configure(c)]))
      if (milestone || label==='opening' || label==='graduation') {
        const row={label,target:structureTarget,rates:{...rates},wallet:{...s.res},...summary()}
        report.structureStudy.milestones.push(row)
        writeFileSync(join(out,`structure-${structureTarget}-${label}.txt.gz`),gzipSync(serialize(s)))
      }
      for (const id of STRUCTURE_RESEARCH) for (let pass=0;pass<5;pass++) {
        const level=g.researchLevel(id)
        if (level>=(structureStudyPolicy==='open'?5:structureTarget) || !g.researchReady(id)) break
        const cost=g.researchCost(id),currency=Object.keys(cost)[0],rate=rates[currency]
        const eta=rate?.gt(0)?cost[currency].sub(s.res[currency]).max(0).div(rate).toNumber():Infinity
        const row={label,id,level:level+1,cost,currency,rate:rate??'0',wallet:s.res[currency],
          fromZero:rate?.gt(0)?cost[currency].div(rate).toString():null,
          eta:Number.isFinite(eta)?eta:null,...summary()}
        report.structureStudy.observations.push(row)
        if (!g.canAfford(cost) && eta>600) break
        const started=now()
        fund(cost,`${id}.${level+1}`)
        const before={...s.res}
        if (!g.research(id)) throw Error(`Structure research payment ${id}/${level+1}`)
        const paid={...row,started,seconds:now()-started,paidAt:now(),before,after:{...s.res}}
        report.structureStudy.purchases.push(paid);emit({kind:'amplifier-study',...paid})
        ampKey='';amplifier()
        for(const c of Object.keys(rates))rates[c]=configure(c)
      }
    } finally {studyingStructure=false}
  }
  let studyingLey=false
  function studyLey(label, completion=false) {
    if (studyingLey || restoring || preparing || !g.leyOpen()) return
    studyingLey=true
    const priorLabel=leyPurchaseLabel
    leyPurchaseLabel=label
    try {
      for (const target of leyPurchaseTargets(g,completion)) {
        if (!leyPurchaseReady(g,target)) continue
        const level=leyPurchaseLevel(g,target),cost=leyPurchaseCost(g,target)
        // Each quote uses the actual currency being raised, including the real
        // prestige ledger. Recovery, investments and the minimum funding tick
        // remain in the recorded elapsed time rather than this frozen estimate.
        let seconds=0
        for(const [currency,amount] of Object.entries(cost)) {
          const missing=amount.sub(s.res[currency]).max(0)
          if(missing.eq(0))continue
          const layer=calibrationPrestigeLayer(currency),rate=configure(layer?'mana':currency)
          const need=layer?R.prestige.must(layer).amountForGain(s,g.stats,missing,g.crystallizationFactor()).sub(s.run.manaTotal).max(0):missing
          seconds+=rate.gt(0)?need.div(rate).toNumber():Infinity
        }
        configure('mana')
        const used=(selectedPlan?.ley?.spellcraftRelations??0)>0
        const decision=leyPurchaseDecision(g,target,seconds,used)
        const observation={label,id:target.id,level:level+1,target:target.target,cost,
          eta:Number.isFinite(seconds)?seconds:null,used,selection:selectedPlan?.ley,...decision,...summary()}
        report.leyStudy.observations.push(observation)
        if(!decision.buy)continue
        const started=now()
        if(target.kind==='research') {
          if(!g.canAfford(cost))fund(cost,target.id)
          if(!g.research(target.id))throw Error(`Ley research payment ${target.id}`)
        } else {
          const currency=Object.keys(cost)[0]
          if(!g.canAfford(cost))reset(currency,cost[currency],target.id)
          if(leyPurchaseLevel(g,target)<=level && !(target.kind==='star'?g.lightStar(target.id):g.buyUpgrade(target.id)))
            throw Error(`Ley investment payment ${target.id}`)
        }
        emit({kind:'ley-investment',id:target.id,level:leyPurchaseLevel(g,target),label,reason:decision.reason,
          started,seconds:now()-started,...summary()})
        // Stats, drawing revisions, unlocked strokes and restored charts can all
        // change the best blueprint count and layout. Rebuild from this state.
        ampKey='';sourceKey='';planStats=undefined;planCounts.clear();sources()
        configure('mana')
      }
    } finally {leyPurchaseLabel=priorLabel;studyingLey=false}
  }
  function wait(currency, requested, label) {
    // Prestige multipliers and paid ledgers can change during support buying.
    // Recompute their material demand instead of waiting for a stale Mana bill.
    const demand=()=>new Decimal(typeof requested==='function'?requested():requested)
    if (strategy && purchases !== 'target' && !restoring && !preparing && amp) prepare(currency, demand, label)
    const amount=demand()
    const need = new Decimal(amount).sub(s.res[currency]).max(0)
    if (need.eq(0)) return
    const rate = configure(currency)
    if (!rate.gt(0)) throw Error(`Missing delivery ${label}/${currency}`)
    const seconds = need.div(rate).toNumber()
    if (!Number.isFinite(until) && (!Number.isFinite(seconds) || seconds > 7 * 86400)) throw Error(`Funding horizon ${label}/${currency}: ${need.div(rate)}`)
    const advanced = Math.max(fundingStep, seconds * (1 + 1e-10))
    if(captureFunding.has(label)&&!report.events.some(e=>e.kind==='funding-entry'&&e.label===label)){
      const file=join(out,'funding-'+label+'.txt.gz'),bytes=gzipSync(serialize(s))
      writeFileSync(file,bytes)
      emit({kind:'funding-entry',label,file,sha256:createHash('sha256').update(bytes).digest('hex'),currency,rate,seconds,...summary()})
    }
    if (now()+advanced > until) {
      if (until > now()) g.tick(until-now())
      report.post.stars=s.stars.filter(id=>id.startsWith('s.paint'))
      report.post.wallet={ ...s.res };report.post.lastFunding={ label,currency,rate,seconds }
      report.post.availableSeals=s.res.seal.add(g.unityGain()).toString()
      report.post.budgetRates=Object.fromEntries([...new Set(['mana','insight','aether',currency])].map(id=>[id,g.rate(id).toString()]))
      writeFileSync(join(out,'post-budget.txt.gz'),gzipSync(serialize(s)))
      writeFileSync(join(out,'post-budget.txt.gz'),gzipSync(serialize(s)))
      throw postStop
    }
    g.tick(advanced)
    for(const family of selectedPlan?.ley?.families??[]) {
      const usage=report.leyStudy.usage[family]??={ticks:0,seconds:0,currencies:[],first:now()-advanced}
      usage.ticks++;usage.seconds+=advanced;usage.last=now()
      if(!usage.currencies.includes(currency))usage.currencies.push(currency)
    }
    emit({ kind: 'fund', label, currency, rate, seconds, advanced, configuration: selectedPlan, ...summary() })
  }
  function prepare(currency, demand, label) {
    preparing = true
    try {
      for (let pass = 0; pass < 1000; pass++) {
        amplifier()
        const rate = configure(currency)
        const requested=demand()
        const amount=Number.isFinite(until)?requested.min(s.res[currency].add(rate.mul(Math.max(0,until-now())))):requested
        const base = amount.sub(s.res[currency]).max(0).div(rate).toNumber()
        if (!(base > Math.max(fundingStep,minInvestmentETA)) || !Number.isFinite(base)) return
        const payRates = { [currency]: rate }
        for (const c of ['mana', 'insight', 'aether']) if (c !== currency && (c !== 'aether' || ids.aether)) payRates[c] = configure(c)
        configure(currency)
        const activeElements=new Set(),sourceIds=new Set(s.blueprint.nodes.filter(n=>n.type==='sigil').map(n=>n.design))
        let mayReallocate=false
        for(const id of sourceIds){const shape=id&&g.productionShape(id);if(!shape||shape.kind!=='generator')continue
          for(const e of BASE_ELEMENTS.concat(FUSED_ELEMENTS))if(new Decimal(shape.economy?.output[e]??shape.output[e]).gt(0))activeElements.add(e)
          mayReallocate ||= !!shape.economy?.planarConfluences?.length
        }
        for(const node of s.blueprint.nodes)if(node.type==='fusion')activeElements.add(FUSED_ELEMENTS[node.cfg?.recipe??0])
        const unrelated=stat=>['stardust.mul','crown.mul','seal.mul'].includes(stat)
          || stat==='insight.mul'&&currency!=='insight' || stat==='condense.mul'&&currency!=='mana'
          || !mayReallocate && BASE_ELEMENTS.concat(FUSED_ELEMENTS).some(e=>stat===e+'.mul'&&!activeElements.has(e))
        let best
        const consider = (candidate, improved, funding, recovery = 0) => {
          const score = calibrationInvestmentScore(rate, improved, funding, recovery, fundingStep)
          if (score > 0 && (!best || score > best.score)) best = { ...candidate, score }
        }
        // Useful paid investments across currencies; no prestige grants or copied
        // future geometry. Each forecast retains the current real configuration.
        for (const u of R.upgrades.all()) {
          const material = !calibrationPrestigeLayer(u.currency)
          if (u.currency === 'aether' && !ids.aether) continue
          if ((!material && purchases !== 'adaptive') || !g.upgradeReady(u.id) || g.upgradeMaxed(u.id) || ['rw.lines', 'rw.lens', LEY_REWRITE].includes(u.id)) continue
          const modifiers=u.mods?.((s.upgrades[u.id]??0)+1)??[]
          if(modifiers.length&&modifiers.every(m=>unrelated(m.stat)))continue
          const improved = g.investmentRates(u.id)[currency] ?? new Decimal(0)
          if (improved.lte(rate)) continue
          if (material && payRates[u.currency] === undefined) { payRates[u.currency] = configure(u.currency); configure(currency) }
          const price = g.upgradeCost(u.id), payRate = payRates[u.currency]
          if (material && price.sub(s.res[u.currency]).max(0).div(payRate).gte(base)) continue
          if (!material) {
            const layer = calibrationPrestigeLayer(u.currency)
            if (layer === 'unity' && !s.life.unities) continue
            const reserve = u.currency === 'seal' ? sealReserve() : new Decimal(0), target = price.add(reserve)
            if (target.lte(s.res[u.currency])) {
              const eta = investmentCompletionSeconds(currency, amount, s.res, u.currency, price, new Decimal(1), improved)
              if (eta < base * .99) consider({ id: u.id, currency: u.currency, price, eta }, improved, 0)
              continue
            }
            // Include the already paid ledger and protect material stock that
            // this layer clears. Predict only one known upgrade, conservatively
            // allowing recovery time; all actual funding/restoration is replayed.
            if (layer === 'ascend' && !s.starHistory.includes('s2.gate') || layer === 'unity' && !g.unityDesignOk()) continue
            const mana = R.prestige.must(layer).amountForGain(s, g.stats, target.sub(s.res[u.currency]), g.crystallizationFactor())
            const funding = mana.sub(s.run.manaTotal).max(0).div(payRates.mana).toNumber()
            if (funding >= base * .2) continue
            const clear = R.resources.must(currency).resetOn
            const erased = clear === 'reforge' || layer !== 'reforge' && clear === 'ascend' || layer === 'unity' && clear === 'unity'
            const remaining = amount.sub(erased ? 0 : s.res[currency]).max(0)
            const eta = funding + Math.min(30, base * .05) + remaining.div(improved).toNumber()
            if (eta < base * .9) consider({ id: u.id, currency: u.currency, price: target, eta, layer }, improved, funding, Math.min(30, base * .05))
            continue
          }
          const eta = investmentCompletionSeconds(currency, amount, s.res, u.currency, price, payRate, improved)
          if (eta < base * .99) consider({ id: u.id, currency: u.currency, price, eta }, improved, price.sub(s.res[u.currency]).max(0).div(payRate).toNumber())
        }
        if (!best) return
        const beforeLevel = s.upgrades[best.id] ?? 0
        if (best.layer) { reset(best.currency, best.price, best.id); amplifier() }
        else if (['stardust', 'crown', 'seal'].includes(best.currency)) { /* Existing earned stock. */ }
        else wait(best.currency, best.price, `investment:${best.id}`)
        if ((s.upgrades[best.id] ?? 0) <= beforeLevel && !g.buyUpgrade(best.id)) throw Error(`Investment failed ${best.id}`)
        emit({ kind: 'support-investment', goal: label, id: best.id, previousETA: base, projectedETA: best.eta, ...summary() })
      }
      throw Error(`Investment decision budget exceeded for ${label}`)
    } finally { preparing = false }
  }
  function reset(currency, target, purchase) {
    const layer = calibrationPrestigeLayer(currency)
    if (!layer) throw Error(`Material funding cannot use a prestige reset: ${currency}`)
    const missing = new Decimal(target).sub(s.res[currency]).max(0)
    if (missing.eq(0)) return
    if (layer !== 'reforge' && !s.stars.includes('s2.gate')) {
      const needed = R.stars.all().filter(st => st.sky === 'II' && !s.stars.includes(st.id))
      reset('stardust', needed.reduce((sum, st) => sum.add(g.starCost(st.id)), new Decimal(0)))
      for (let pass = 0; pass < needed.length; pass++) for (const st of needed) g.lightStar(st.id)
      if (!s.stars.includes('s2.gate')) throw Error('Second chart gate recovery failed')
    }
    wait('mana', () => {
      const need=new Decimal(target).sub(s.res[currency]).max(0)
      const mana=R.prestige.must(layer).amountForGain(s,g.stats,need,g.crystallizationFactor())
      return s.res.mana.add(mana.sub(s.run.manaTotal).max(0)).mul(1+1e-10)
    }, layer)
    if (layer !== 'reforge' && !restoring) {
      // An upper reset clears the stardust wallet. Buy useful new stars with
      // already earned lower production first; their effects survive ascension.
      // Each purchase is paid through the real reforge/restore path. Never
      // extend this to paid recovery stars or to unfunded future purchases.
      const sky = ['I', 'II', 'III', 'IV', 'V'][s.ward - 1]
      for (let pass = 0; pass < R.stars.all().length; pass++) {
        const next = R.stars.all().filter(st => st.sky === sky && !LEY_STARS.includes(st.id) && !s.starHistory.includes(st.id) && g.starReady(st.id)
          && g.starCost(st.id).lte(s.res.stardust.add(g.reforgeGain())))
          .sort((a, b) => g.starCost(a.id).cmp(g.starCost(b.id)))[0]
        if (!next) break
        if (g.starCost(next.id).lte(s.res.stardust)) {
          if (!g.lightStar(next.id)) throw Error(`Chart cash purchase failed ${next.id}`)
          emit({ kind: 'chart-before-reset', id: next.id, layer, ...summary() })
        } else {
          const started = now()
          reset('stardust', g.starCost(next.id), next.id)
          emit({ kind: 'chart-before-reset', id: next.id, layer, seconds: now() - started, ...summary() })
        }
      }
    }
    // Reading delivery may settle a newly discovered curio. Capture the payout
    // only after that read, exactly as the player's refreshed preview does.
    const rateBefore = g.rate('mana'), resetTime = now(), recovery = !restoring
    const before = { dust: g.reforgeGain(), crown: g.ascendGain(), seal: g.unityGain() }
    const ledger = { ...s.prestige }, wallet = { ...s.res }, runMana = s.run.manaTotal
    const crownUnlocked = s.stars.includes('s2.gate')
    const multipliers = Object.fromEntries(['stardust.mul', 'crown.mul', 'seal.mul'].map(id => [id, g.stats.getD(id)]))
    const factor = g.crystallizationFactor()
    const resetSave = serialize(s)
    const payout = layer === 'ascend' ? g.ascend() : layer === 'unity' ? g.unify() : g.reforge()
    if (!payout.gt(0)) throw Error(`Blocked ${layer}`)
    if (!payout.eq(before[currency === 'stardust' ? 'dust' : currency === 'crown' ? 'crown' : 'seal'])) {
      writeFileSync(join(out, 'reset-mismatch.txt.gz'), gzipSync(resetSave))
      const expected = before[currency === 'stardust' ? 'dust' : currency === 'crown' ? 'crown' : 'seal']
      throw Error(`Preview mismatch ${layer}: actual ${payout} [${payout.sign},${payout.layer},${payout.mag}], expected ${expected} [${expected.sign},${expected.layer},${expected.mag}]`)
    }
    emit({ kind: layer, preview: before, payout, ledger, wallet, runMana, multipliers, factor, crownUnlocked, ...summary() }); g.checkUnlocks()
    if (!restoring && (g.state.life.unities > 0 || strategy)) {
      restore()
      if (purchase && !(R.stars.has(purchase) ? g.lightStar(purchase) : g.buyUpgrade(purchase))) throw Error(`Reserved reset investment could not be paid: ${purchase}`)
      invest(); sources()
    }
    if (strategy && recovery) {
      const rateAfter = configure('mana')
      emit({ kind: 'reset-recovery', layer, resetTime, seconds: now() - resetTime, rateBefore, rateAfter,
        ratio: rateAfter.div(rateBefore), restored: g.recoveryInvestmentsReady(), ...summary() })
    }
  }
  function bankSeals(target,label){
    const wanted=new Decimal(target),started=now(),before=s.res.seal
    // Bank an already familiar post-graduation bill. Very small resets can
    // destroy enough paid production power to make a one-step ETA misleading.
    // Each tranche actually pays out and rebuys the native recovery path.
    const chunk=g.starCost('s.paintSeal.source5')
    for(let pass=0;s.res.seal.lt(wanted);pass++){
      if(pass>=128)throw Error('Banked reset decision budget '+label)
      const need=wanted.sub(s.res.seal),rate=configure('mana'),factor=g.crystallizationFactor(),layer=R.prestige.must('unity')
      const candidates=[Decimal.max(chunk,need),chunk]
      let tranche=candidates[0],bestScore=Infinity
      for(const amount of candidates){
        const mana=layer.amountForGain(s,g.stats,amount,factor)
        const seconds=mana.sub(s.run.manaTotal).max(0).div(rate).toNumber()
        const score=need.div(amount).ceil().toNumber()*(Math.max(fundingStep,seconds)+10)
        if(score<bestScore){bestScore=score;tranche=amount}
      }
      const prior=s.res.seal
      reset('seal',prior.add(tranche))
      if(s.res.seal.lte(prior))throw Error('No native reset payout '+label)
      emit({kind:'banked-seals',label,pass,payout:s.res.seal.sub(prior),target:wanted,wallet:s.res.seal,...summary()})
    }
    emit({kind:'banked-funding',label,currency:'seal',cost:wanted,startingWallet:before,seconds:now()-started,...summary()})
  }
  function fund(cost, label) {
    for (const currency of ['seal', 'crown', 'stardust']) if (cost[currency]) {if(postElements&&optimizingPost&&currency==='seal')bankSeals(cost[currency],label);else reset(currency,cost[currency])}
    for (const [currency, amount] of Object.entries(cost)) if (!['seal', 'crown', 'stardust'].includes(currency)) wait(currency, amount, label)
  }
  function quoteColor(id, minutes) {
    const star=R.stars.must(id),currency=g.starCurrency(id),layer=calibrationPrestigeLayer(currency),started=now(),span=minutes*60
    const floor=star.requires.filter(parent=>g.starCurrency(parent)===currency).reduce((v,parent)=>v.max(g.starCost(parent)),new Decimal(1))
    let passes=0
    try {
      do {
        const remaining=Math.max(1,span-(now()-started)),rate=configure('mana')
        const forecast=R.prestige.must(layer).gain({ ...s,run:{...s.run,manaTotal:s.run.manaTotal.add(rate.mul(remaining))} },g.stats,g.crystallizationFactor())
        const cost=s.res[currency].add(forecast).max(floor).max(s.res[currency].mul(1.001)).toPrecision(6)
        star.cost=cost;colorQuote={ id,currency,cost:new Decimal(cost) }
        for(let p=0;p<100&&s.res[currency].lt(cost);p++)reset(currency,cost)
        if(s.res[currency].lt(cost))throw Error(`Unfunded color quote ${id}`)
        passes++
      } while(now()-started<span*.95&&passes<32)
      if(now()-started<span*.95)throw Error(`Color quotation did not converge ${id}`)
      if(!g.lightStar(id))throw Error(`Quoted color payment ${id}`)
      invest()
      report.colorCosts[id]=g.starCost(id).toPrecision(6)
      const row={id,currency,cost:report.colorCosts[id],target:span,seconds:now()-started,passes,t:now()}
      report.colorQuotes.push(row);emit({kind:'color-quote',...row})
    }finally{colorQuote=undefined}
    sources()
  }
  function payColor(id) {
    const currency=g.starCurrency(id),cost=g.starCost(id),previous=colorQuote
    colorQuote={id,currency,cost}
    try{
      for(let pass=0;pass<8&&!s.stars.includes(id);pass++){
        if(postElements&&optimizingPost&&currency==='seal')bankSeals(cost,id);else reset(currency,cost.mul(pass?1.000001:1))
        if(g.lightStar(id))break
      }
      if(!s.stars.includes(id)){
        writeFileSync(join(out,'failed-color.txt.gz'),gzipSync(serialize(s)))
        throw Error(`Color payment ${id}: ${JSON.stringify({cost,wallet:s.res[currency],ready:g.starReady(id)})}`)
      }
      invest()
    }finally{colorQuote=previous}
    sources()
  }
  function learnColors() {
    if (colors !== 'on' || colorPurchases !== 'staged' || fundingColors) return
    fundingColors = true
    try {
      for (let pass = 0; pass < R.stars.all().length; pass++) {
        const next = R.stars.all().filter(st => st.id.startsWith('s.paint') && st.requiresFlag!=='ending' && g.starReady(st.id))
          .sort((a,b) => (a.tier ?? 1) - (b.tier ?? 1))[0]
        if (!next) break
        const started = now(), currency = g.starCurrency(next.id), cost = g.starCost(next.id)
        if(quoteColors){quoteColor(next.id,next.id.endsWith('.entry')?2:/\.(earth|water|wind|steam|magma|thunder|dust)$/.test(next.id)?2:next.tier===4?3:next.tier===5?5:8);continue}
        payColor(next.id)
        emit({ kind:'color-goal', id:next.id, cost, seconds:now()-started, ...summary() })
      }
    } finally { fundingColors = false }
  }
  function price(id, minutes) {
    const r = R.research.must(id)
    if (compile) for (const [currency, amount] of Object.entries(r.cost)) if (!['seal', 'crown', 'stardust'].includes(currency)) {
      const rate = configure(currency), cost = rate.mul(minutes * quoteScale * 60).max(amount === 20 ? 20 : 1)
      const fixed = new Decimal(cost.toPrecision(3))
      r.cost[currency] = fixed; r.costCurves[currency] = { base: fixed, linear: 0 }
    }
    if(compile)researchPriceFloors()
    report.costs[id] = Object.fromEntries(Object.entries(g.researchCost(id)).map(([k, n]) => [k, n.toString()]))
  }
  function sealReserve() {
    if (s.ward < 5) return new Decimal(0)
    return ['rw.lines', 'rw.lens'].filter(id => !(s.upgrades[id] > 0)).reduce((v, id) => v.add(g.upgradeCost(id)), new Decimal(0))
  }
  function research(id, minutes = 20) {
    if (s.research.includes(id)) return
    g.checkUnlocks(); if (!g.researchReady(id)) throw Error(`Research not ready ${id}`)
    if (minutes) price(id, minutes)
    const started = now()
    fund(g.researchCost(id), id)
    if (compile && minutes) {
      // An offline quotation, not an in-game timer: extend the fixed bill after
      // observing real support purchases. A later run must replay this final
      // table from scratch, with this branch disabled.
      const goal = minutes * quoteScale * 60, r = R.research.must(id)
      for (let pass = 0; pass < 12 && now() - started < goal * .95; pass++) {
        const currency = Object.keys(r.cost).find(c => !['seal', 'crown', 'stardust'].includes(c))
        if (!currency) break
        const cost = s.res[currency].add(configure(currency).mul(goal - (now() - started)))
        r.cost[currency] = cost.toPrecision(6); r.costCurves[currency] = { base: r.cost[currency], linear: 0 }
        researchPriceFloors()
        fund(g.researchCost(id), id)
      }
      report.costs[id] = Object.fromEntries(Object.entries(g.researchCost(id)).map(([k, n]) => [k, n.toString()]))
      emit({ kind: 'offline-quote', id, target: goal, elapsed: now() - started, ...summary() })
    }
    const fixedBefore = Object.fromEntries(['fire', 'aether'].map(e => [e, g.productionShape(ids[e])?.economy?.output[e] ?? new Decimal(0)]))
    if (!g.research(id)) throw Error(`Research payment failed ${id}`)
    const fixedAfter = Object.fromEntries(['fire', 'aether'].map(e => [e, g.productionShape(ids[e])?.economy?.output[e] ?? new Decimal(0)]))
    emit({ kind: 'research', id, cost: report.costs[id], fixedBefore, fixedAfter, ...summary() })
    sources(); learnColors(); studyStructures(id); studyLey(id)
  }
  function invest(restoreOnly = false) {
    const bought = []
    for (const u of R.upgrades.all()) if (g.upgradeReady(u.id) && u.group !== 'rewrite') {
      let count = restoreOnly ? Math.max(0, (s.flags[`rebuild.${u.id}`] ?? 0) - (s.upgrades[u.id] ?? 0)) : Infinity
      // Keep the imminent one-time permanent abilities funded; remaining seals
      // participate in normal permanent growth instead of understating it.
      if (!restoreOnly && (u.currency === 'seal'||colorQuote?.currency===u.currency)) {
        // Below the saving goal, partial funds can buy productive stepping
        // stones, including prestige-yield laws. Protect the actual bill once
        // it is affordable; reserving it while unfunded suppresses that growth.
        const colorReserve=colorQuote?.currency===u.currency&&!s.stars.includes(colorQuote.id)&&s.res[u.currency].gte(colorQuote.cost)?colorQuote.cost:0
        const reserve=(u.currency==='seal'?sealReserve():new Decimal(0)).add(colorReserve)
        count=affordableCount(l=>g.upgradeCost(u.id,l),s.upgrades[u.id]??0,s.res[u.currency].sub(reserve).max(0)).k
      }
      const n = g.buyUpgradeN(u.id, count); if (n) bought.push([u.id, n])
    }
    for (let p = 0; p < 3; p++) for (const star of R.stars.all()) if ((!restoreOnly || s.starHistory.includes(star.id))
      && (!LEY_STARS.includes(star.id)||s.starHistory.includes(star.id))
      && ((!quoteColors&&colorPurchases!=='staged')||!star.id.startsWith('s.paint')||s.starHistory.includes(star.id))
      && (!probeSeals||!['s.paintSeal.quota5','s.paintSeal.source6','s.paintSeal.fusion3','s.paintSeal.boundary2','s.paintSeal.reference4','s.paintSeal.ampCapacity8','s.paintSeal.ampFollow3','s.paintSeal.symmetry3'].includes(star.id)||s.starHistory.includes(star.id))
      && (!colorQuote||g.starCurrency(star.id)!==colorQuote.currency||s.starHistory.includes(star.id)||s.res[colorQuote.currency].sub(g.starCost(star.id)).gte(colorQuote.cost))
      && g.lightStar(star.id)) bought.push([star.id, 1])
    if (!restoreOnly) affordableDeepening()
    if (bought.length) emit({ kind: 'invest', bought, ...summary() })
  }
  function restore() {
    restoring = true
    try {
      for (let pass = 0; pass < 100; pass++) {
        invest(true)
        if (g.recoveryInvestmentsReady()) return
        if (g.crownRebuildCost().gt(s.res.crown) && g.canAscend() && g.ascendGain().add(s.res.crown).gte(g.crownRebuildCost())) { reset('crown', g.crownRebuildCost()); continue }
        if (g.stardustRebuildCost().gt(s.res.stardust) && g.canReforge() && g.reforgeGain().add(s.res.stardust).gte(g.stardustRebuildCost())) { reset('stardust', g.stardustRebuildCost()); continue }
        const cost = g.recoveryFundingCost()
        if (!Object.keys(cost).length) throw Error('Recovery has no fundable next step')
        fund(cost, 'restore')
      }
      throw Error('Recovery event budget exceeded')
    } finally { restoring = false }
  }
  function checkpoint(label) {
    const rates = {}, errors = {}
    for (const currency of ['mana', 'insight', 'aether']) {
      rates[currency] = configure(currency).toString()
      const independent = independentProduction(g)
      errors[currency] = 0
      for (const [id, expected] of Object.entries(independent)) {
        const error = calibrationRelativeError(new Decimal(expected), g.rate(id))
        errors[currency] = Math.max(errors[currency], error)
        if (error > 1e-9) throw Error(`Delivery mismatch ${currency}/${id}`)
      }
    }
    configure('mana')
    const forecast = Object.fromEntries(['reforge', 'ascend', 'unity'].map(layer => [layer,
      R.prestige.must(layer).gain({ ...s, run: { ...s.run, manaTotal: s.run.manaTotal.add(g.rate('mana').mul(1800)) } }, g.stats, g.crystallizationFactor())]))
    const ley={...selectedPlan?.ley,points:g.leyPoints().map(p=>({...p,mul:g.ley().mul[p.id]??1})),
      levels:Object.fromEntries([...LEY_STUDIES,LEY_DEEPENING].map(id=>[id,g.researchLevel(id)])),
      stars:LEY_STARS.filter(id=>s.stars.includes(id)),rewrite:s.upgrades[LEY_REWRITE]??0}
    report.leyStudy.selections.push({label,...summary(),...ley})
    report.checkpoints.push({ label, ...summary(), rates, errors, ley, forecast30m: forecast,
      nextPermanent:Object.fromEntries(['u.law.force','u.law.crown','u.law.aether','u.crown.force'].map(id=>[id,{level:s.upgrades[id]??0,cost:g.upgradeCost(id)}])),
      coloring: g.ctx().paint, stars: s.stars.filter(id => id.startsWith('s.paint')), wallet: { stardust:s.res.stardust, crown:s.res.crown, seal:s.res.seal } })
    writeFileSync(join(out, `${label}.txt.gz`), gzipSync(serialize(s))); flush(true)
  }
  function advance() {
    // New charts have their own fixed first-purchase budget. Actively fund an
    // unfinished chart instead of assuming a previous chapter buys it outright.
    const sky = ['I', 'II', 'III', 'IV', 'V'][s.ward - 1]
    if(s.ward===5&&progression==='completion')studyLey('completion-chart',true)
    for (const star of R.stars.all().filter(st => progression === 'completion' && st.sky === sky)) if (!s.stars.includes(star.id)) {
      if (!g.starReady(star.id)) throw Error(`Chart prerequisite ${star.id}`)
      reset(g.starCurrency(star.id), g.starCost(star.id), star.id)
      if (!s.stars.includes(star.id) && !g.lightStar(star.id)) throw Error(`Chart payment ${star.id}`)
    }
    const req = g.wardRequirements()
    if(captureStageBoundaries) {
      const file=join(out,`before-ward${s.ward+1}.txt.gz`),bytes=gzipSync(serialize(s))
      writeFileSync(file,bytes)
      emit({kind:'stage-boundary',file,sha256:createHash('sha256').update(bytes).digest('hex'),...summary()})
    }
    if (!g.advanceWard()) throw Error(`Chapter blocked ${JSON.stringify(req)}`)
    emit({ kind: 'chapter-entry', resources: { ...s.res }, ready: R.research.all().filter(r => !r.retired && g.researchReady(r.id))
      .map(r => ({ id: r.id, cost: g.researchCost(r.id), affordable: g.canAfford(g.researchCost(r.id)) })), ...summary() })
    sources(); studyLey(`ward${s.ward}`); checkpoint(`ward${s.ward}`)
    learnColors()
    if (s.ward === stopWard) {
      report.termination = 'stage_stop'; report.completed = false
      report.elapsed = now() - report.startTime; report.totalPlayTime = now()
      flush(true); throw stageStop
    }
  }
  ids.fire = startFile && baseIds.fire || save('普通炎核', fireStack(3))
  // The campaign stops just after the transition, which can also have ascended.
  // Resume the already paid restoration before pricing new III research. All
  // comparison policies restore the same rights through actual production.
  if (startFile) {
    amplifier(); const started = now(); restore()
    emit({ kind: 'opening-recovery', seconds: now() - started, restored: g.recoveryInvestmentsReady(), ...summary() })
  }
  if (amplifierStructures) {
    structureTarget=s.ward>=6?4:s.ward>=5?3:s.ward>=4?2:1
    studyStructures('opening')
  }
  studyLey('opening')
  efficiency(1)
  if (s.ward === 3) {
    configure('insight')
    research('r.pent', 0)
    ids.aether = save('普通玄核', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
    research('r.sub', 0); sources(); checkpoint('just-sub')
    research('r.amp.5', 0)
    research('r.sub.structure', 30); sources(); research('r.amp.6', 20); efficiency(2)
    if (strategy?.inscriptionFirst) { research('r.ins', 12); sources(); research('r.ins.layout', 10) }
    research('r.sub.bandwidth', 25); sources()
    if (!strategy?.inscriptionFirst) { research('r.ins', 12); sources(); research('r.ins.layout', 10) }
    research('r.sub.depth2', 35); sources()
    if (progression === 'completion') {
      research('r.ins2', 15); sources(); research('r.ins.free', 15); research('r.ins3', 15); sources(); research('r.symcap3', 15); sources()
    }
    checkpoint('chapter3-end')
    reset('crown', 500); invest(); sources(); advance()
  } else { sources(); checkpoint(`ward${s.ward}`) }
  if (s.ward===4 && progression === 'required') {
    // These drafting tools are useful support, not conditions for leaving III.
    // Buy after the chapter jump rather than forcing the old completion bill.
    for (const id of ['r.ins2', 'r.ins.free', 'r.ins3', 'r.symcap3']) { research(id, compile && priceDesign === 'baseline' ? 6 : 0); sources() }
  }
  if (s.ward===4) {
  research('r.arc', 5); createSubarraySample(g, 'curve'); g.checkUnlocks(); research('r.sub.curve', 20); research('r.amp.7', 20)
  sources(); checkpoint('first-unity-funding')
  if (!strategy || !(s.upgrades['u.law.force'] > 0)) {
    reset('seal', g.upgradeCost('u.law.force'))
    fund({ seal: g.upgradeCost('u.law.force') }, 'permanent-growth')
    if (!(s.upgrades['u.law.force'] > 0) && !g.buyUpgrade('u.law.force')) throw Error('First permanent growth')
  }
  research('r.sub.follow', 30); sources()
  // Recover already learned material recipes through real one-time funding.
  if (!strategy) for (let p = 0; p < 5; p++) { wait('mana', g.rate('mana').mul(60).add(s.res.mana), 'rebuild'); invest(); reset('crown', 100); invest(); sources() }
  research('r.sub.resonance', 45); sources(); research('r.amp.8', 20); efficiency(3)
  research('r.sub.depth3', 50); sources(); g.checkUnlocks()
  research('r.ins4', 15); sources()
  for (const id of ['r.rose', 'r.cycloid', 'r.spiral']) { research(id, 15); sources() }
  research('r.sub.cycle', 20); sources(); advance()
  }
  if (s.ward===5) {
  research('r.ley', 12); leyMode = true; research('r.amp.9', 20); research('r.ley2', 15); sources(); research('r.amp.10', 20); efficiency(4)
  for (const id of ['rw.lines', 'rw.lens']) { fund({ seal: g.upgradeCost(id) }, id); if (!g.buyUpgrade(id)) throw Error(`Upgrade ${id}`) }
  sources(); configure('mana'); g.checkUnlocks(); research('r.sub.inscription', 45); sources(); research('r.sub.flux', 20); research('r.amp.11', 20)
  research('r.sub.follow2', 45); sources()
  research('r.sub.full', 60); sources(); research('r.amp.12', 20); research('r.sub.depth5', 35); sources()
  configure('mana', true); g.wardRequirements(); g.checkUnlocks(); advance()
  }
  research('r.itri', 5); research('r.amp.13', 20)
  const works = manualWorks(g).map(w => ({ ...w, did: save(w.name, w.doc) }))
  for (const [slot, work] of works.entries()) {
    if (!s.flags[`album.${slot}.3`]) {
    const check = albumCheck(g, work.did, slot, 3)
    if (!check?.geometryOk) throw Error(`Work ${slot}: ${JSON.stringify(check?.reqs.filter(r => !r.ok))}`)
    if (compile) {
      const cost = commissions[slot]
      for (const currency of Object.keys(cost)) cost[currency] = configure(currency).mul(60 * 60 * quoteScale).toPrecision(6)
    }
    const started = now()
    fund(albumCommission(g, slot), `work.${slot}`)
    if (compile) for (let pass = 0; pass < 12 && now() - started < 3600 * quoteScale * .95; pass++) {
      const cost = commissions[slot], currency = Object.keys(cost)[0]
      cost[currency] = s.res[currency].add(configure(currency).mul(3600 * quoteScale - (now() - started))).toPrecision(6)
      fund(albumCommission(g, slot), `work.${slot}`)
    }
    const cost=albumCommission(g, slot),before=Object.fromEntries(Object.keys(cost).map(c=>[c,s.res[c]]))
    report.costs[`work.${slot}`] = cost
    if (!enshrine(g, work.did, slot, 3)) throw Error(`Commission ${slot}`)
    const after=Object.fromEntries(Object.keys(cost).map(c=>[c,s.res[c]]))
    emit({ kind: 'commission', id:`work.${slot}`,slot,cost,before,after, ...summary() }); sources(); learnColors(); studyStructures(`work.${slot}`); studyLey(`work.${slot}`); checkpoint(`work${slot}`)
    }
    if (slot === 1) { research('r.sub.follow3', 60); sources(); research('r.amp.14', 20); efficiency(5) }
    if (slot === 3) research('r.amp.15', 20)
    if (slot === 5) { research('r.sub.follow4', 60); sources(); research('r.amp.16', 20) }
  }
  studyStructures('graduation'); studyLey('graduation'); checkpoint('graduated')
  report.leyStudy.final={levels:Object.fromEntries([...LEY_STUDIES,LEY_DEEPENING].map(id=>[id,g.researchLevel(id)])),
    stars:LEY_STARS.filter(id=>s.stars.includes(id)),history:LEY_STARS.filter(id=>s.starHistory.includes(id)),rewrite:s.upgrades[LEY_REWRITE]??0}
  report.structureStudy.finalLevels=Object.fromEntries(STRUCTURE_RESEARCH.map(id=>[id,g.researchLevel(id)]))
  report.ending = endingReached(s.album); report.elapsed = now() - report.startTime; report.totalPlayTime = now(); report.completed = true
  report.final = JSON.parse(JSON.stringify({ album:s.album,resources:s.res,prestige:s.prestige,upgrades:s.upgrades,life:s.life }))
  flush(true)
  if (postHours) {
    if (compile&&!quoteColors) throw Error('Post-graduation acceptance requires fixed prices')
    report.post={ start:now(),budgetHours:postHours,goals:[] };until=now()+postHours*3600
    optimizingPost=true;sources();checkpoint('post-entry')
    for (const id of ['s.paintSeal.aether','s.paintSeal.quota4','s.paintSeal.source5','s.paintSeal.ampCapacity7']) {
      report.post.target=id
      const started=now(),cost=g.starCost(id),currency=g.starCurrency(id)
      if(quoteColors){quoteColor(id,id.endsWith('aether')?15:id.endsWith('quota4')?30:60);checkpoint(id.split('.').at(-1));continue}
      if (!s.stars.includes(id)) {
        if (!g.starReady(id)) throw Error(`Post-graduation prerequisite ${id}`)
        payColor(id)
      }
      report.post.goals.push({ id,cost,seconds:now()-started,t:now() })
      checkpoint(id.split('.').at(-1))
    }
    if(postElements){
      report.post.elementGoals=[];report.post.elementPrices={};report.post.elementColorPrices={}
      const refreshPost=()=>{for(const e of Object.keys(postIds))delete postIds[e];sourceKey='';sources()}
      const studyPost=(id,minutes)=>{
        report.post.target=id
        if(g.hasResearch(id))return
        if(!g.researchReady(id))throw Error('Post-element prerequisite '+id)
        const started=now(),r=R.research.must(id)
        const hard=['r.elements.sample.fireWaterWind','r.elements.sample.earthWaterWind'].includes(id)
        const training=quoteElements&&!hard,span=minutes*60
        const quoteBill=()=>{
          const bill={}
          for(const currency of Object.keys(g.researchCost(id))){
            const remaining=Math.max(1,span-(now()-started)),layer=calibrationPrestigeLayer(currency)
            if(layer){
              const rate=configure('mana')
              const gain=R.prestige.must(layer).gain({...s,run:{...s.run,manaTotal:s.run.manaTotal.add(rate.mul(remaining))}},g.stats,g.crystallizationFactor())
              bill[currency]=s.res[currency].add(gain).max(1).toPrecision(3)
            }else bill[currency]=s.res[currency].add(configure(currency).mul(remaining)).max(1).toPrecision(3)
            const floor=r.requires.reduce((v,parent)=>v.max(R.research.must(parent).cost[currency]??0),new Decimal(0))
            bill[currency]=new Decimal(bill[currency]).max(floor).toPrecision(3)
          }
          r.cost=bill
        }
        if(quoteElements&&hard)r.cost={...r.cost,[Object.keys(r.cost)[0]]:'1e1000'}
        if(training)quoteBill()
        let cost
        for(let pass=0;pass<32;pass++){
          cost=g.researchCost(id)
          const previousQuote=colorQuote
          if(cost.seal)colorQuote={id,currency:'seal',cost:cost.seal}
          try{fund(cost,id)}finally{colorQuote=previousQuote}
          if(!training||now()-started>=span*.95)break
          quoteBill()
          if(pass===31)throw Error('Element quotation did not converge '+id)
        }
        if(!g.research(id))throw Error('Post-element payment '+id)
        report.post.elementPrices[id]=Object.fromEntries(Object.entries(cost).map(([e,v])=>[e,v.toString()]))
        const row={id,cost,seconds:now()-started,t:now()};report.post.elementGoals.push(row);emit({kind:'post-element-study',...row})
        refreshPost()
      }
      studyPost('r.elements.fireWind',30)
      for(const [i,e]of POST_ELEMENTS.entries()){
        if(i===2)studyPost('r.elements.threefold',45)
        if(i>0)studyPost('r.elements.'+e,[30,45,60,90,120,180][i])
        studyPost('r.elements.sample.'+e,[30,45,60,90,120,180][i])
        const id='s.paintSeal.'+e,started=now();report.post.target=id
        if(!g.starReady(id)&&!s.stars.includes(id))throw Error('Post-element color prerequisite '+id)
        if(!s.stars.includes(id)){if(quoteElements)quoteColor(id,[15,30,45,60,90,180][i]);else payColor(id)}
        report.post.elementColorPrices[id]=g.starCost(id).toString()
        const row={id,cost:g.starCost(id),seconds:now()-started,t:now()};report.post.elementGoals.push(row);emit({kind:'post-element-color',...row});refreshPost()
        checkpoint('element-'+e)
      }
      for(const id of ['s.paintSeal.quota5','s.paintSeal.source6','s.paintSeal.fusion3','s.paintSeal.boundary2','s.paintSeal.reference4','s.paintSeal.ampCapacity8','s.paintSeal.ampFollow3','s.paintSeal.symmetry3'])if(!s.stars.includes(id)){
        report.post.target=id;const started=now(),cost=g.starCost(id);payColor(id)
        report.post.goals.push({id,cost,seconds:now()-started,t:now()})
      }
    }
    if(quoteColors||probeSeals){report.post.target='seal-growth-probe';reset('seal',new Decimal('1e1000'));throw Error('Remote growth probe unexpectedly reached its bill')}
    report.post.completed=true;report.post.elapsed=now()-report.post.start
    report.post.stars=s.stars.filter(id=>id.startsWith('s.paint'));checkpoint('post-final');flush(true)
  }
} catch (e) {
  if (e === postStop) {
    report.post.completed=false;report.post.elapsed=postHours*3600
    report.post.finalTime=report.post.start+postHours*3600
    report.termination='post_budget';flush(true)
  } else if (e !== stageStop) { report.error = String(e?.stack ?? e); flush(true); console.error(report.error); process.exitCode = 1 }
}
finally { await server.close() }
