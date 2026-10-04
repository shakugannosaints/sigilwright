/** Reproducible economy-v3 campaign audit. All progress uses player Game APIs. */
import Decimal from 'break_eternity.js'
import { simulationLoader } from './loader.mjs'
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { readPriceProfile, subdividePrices } from './price-profile.mjs'
import { drawingConfigurationKey } from './pacing-workload.mjs'

const cohort = process.argv[2] ?? 'skilled'
if (!['ordinary', 'skilled', 'extreme'].includes(cohort)) throw new Error('cohort: ordinary | skilled | extreme')
const out = resolve(process.env.SIM_OUT ?? 'F:/temp/codex/sigilwright-v3')
mkdirSync(out, { recursive: true })
const server = await simulationLoader()
try {
  // Capture inputs before training writes any output. The recorded checksum
  // describes the exact bytes used, including when an output shares its path.
  const inputTexts = {}, inputFiles = {}
  for (const key of ['SIM_START', 'SIM_PRICE_MAP', 'SIM_TUNING']) if (process.env[key]) {
    const path = resolve(process.env[key]), bytes = readFileSync(path)
    inputTexts[key] = bytes.toString('utf8')
    inputFiles[key] = { path, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
  }
  // Optional explicit candidate prices for segmented tuning. Final acceptance runs
  // omit this flag and use the committed balance table with an unfunded new save.
  const tuning = process.env.SIM_TUNING ? JSON.parse(inputTexts.SIM_TUNING) : null
  if (tuning) {
    const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
    const merge = (target, patch) => { for (const [key, value] of Object.entries(patch)) {
      if (value && typeof value === 'object' && !Array.isArray(value)) merge(target[key], value)
      else target[key] = value
    } }
    merge(BAL, tuning)
  }
  const { runSim } = await server.ssrLoadModule('/tools/simulator/sim.ts')
  const { STRATEGIES } = await server.ssrLoadModule('/tools/simulator/strategy.ts')
  const { EXPERT_BUILDERS, expertPolicy } = await server.ssrLoadModule('/tools/simulator/expert-policy.ts')
  const { EXTREME_BUILDERS } = await server.ssrLoadModule('/tools/simulator/extreme-designs.ts')
  const { GROWTH_BUILDERS, budgetGrowthSearch } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { subSearch } = await server.ssrLoadModule('/tools/simulator/sub-search.ts')
  const { growthPolicy, nextGrowthResearch } = await server.ssrLoadModule('/tools/simulator/growth-search.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { productionConfiguration, productionBenchmark } = await server.ssrLoadModule('/tools/simulator/benchmark.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { sumCosts } = await server.ssrLoadModule('/src/core/economy/cost.ts')
  const { projectProgress } = await server.ssrLoadModule('/src/content/economy/projects.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { PACING_TARGET } = await server.ssrLoadModule('/tools/simulator/pacing-target.ts')
  const { geometryCacheReport } = await server.ssrLoadModule('/tools/simulator/geometry-cache.ts')
  const priceProfile = [...BAL.progression.courses.map(c => c.steps), BAL.ch6.album.researchLevels]
  const inputPriceProfile = readPriceProfile(process.env.SIM_PRICE_STEPS, priceProfile)
  const designPrices = process.env.SIM_PRICE_DESIGN === '1'
  const priceSpan = Number(process.env.SIM_PRICE_SPAN ?? 1)
  if (!Number.isFinite(priceSpan) || priceSpan <= 0) throw new Error('SIM_PRICE_SPAN must be finite and positive')
  const priceSamples = Object.fromEntries(Object.entries(process.env.SIM_PRICE_MAP ? JSON.parse(inputTexts.SIM_PRICE_MAP) : {})
    .map(([id, rows]) => [id, subdividePrices(id, rows, inputPriceProfile, priceProfile)]))
  if (designPrices && process.env.SIM_PRICE_MAP)
    writeFileSync(`${out}/${process.env.SIM_LABEL ?? `${cohort}-dt${process.env.SIM_DT ?? 30}`}-price-map.json`, JSON.stringify(priceSamples, null, 2))
  const researchCost = Game.prototype.researchCost
  Game.prototype.researchCost = function(id) {
    const row = priceSamples[id]?.[this.researchLevel(id)]
    return row ? Object.fromEntries(Object.entries(row).map(([c, v]) => [c, new Decimal(v)])) : researchCost.call(this, id)
  }
  // Before a diagnostic bill exists, it must not reserve the old fallback bill
  // and block the paid foundation needed to measure it. Fixed-price campaigns
  // never enter this branch, and retain the ordinary goal protection contract.
  const awaitingQuote = g => {
    const goal = g.activeGoal()
    return designPrices && goal?.kind === 'research' && /^r\.(course|album)\./.test(goal.id)
      && !priceSamples[goal.id]?.[g.researchLevel(goal.id)]
      && !String(process.env.SIM_PRICE_SKIP ?? '').split(',').includes(String(g.state.ward))
  }
  const automaticCost = Game.prototype.automaticCost, protectReset = Game.prototype.automationProtected
  Game.prototype.automaticCost = function(cost, id) {
    const u = R.upgrades.get(id)
    if (awaitingQuote(this) && u?.rebuildGrowth && (this.state.upgrades[id] ?? 0) < (this.state.flags[`rebuild.${id}`] ?? 0)) return { ...cost }
    return automaticCost.call(this, cost, id)
  }
  Game.prototype.automationProtected = function(layer) {
    if (awaitingQuote(this) && !this.recoveryInvestmentsReady()) return false
    return protectReset.call(this, layer)
  }
  const { blueprintMeaning } = await server.ssrLoadModule('/src/core/economy/speedrun.ts')
  const hashes = Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
    readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p) && p !== 'report.mjs').map(p => `${root}/${p.replaceAll('\\', '/')}`))
    .map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
  if (process.env.SIM_AUTOMATIC_UNITY && !['0', '1'].includes(process.env.SIM_AUTOMATIC_UNITY)) throw Error('SIM_AUTOMATIC_UNITY must be 0 or 1')
  const strategy = { ...STRATEGIES[cohort], ...(process.env.SIM_RESET_POLICY ? { resetPolicy: process.env.SIM_RESET_POLICY } : {}),
    ...(process.env.SIM_AUTOMATIC_UNITY ? { automaticUnity: process.env.SIM_AUTOMATIC_UNITY === '1' } : {}) }, dt = Number(process.env.SIM_DT ?? 30), maxHours = Number(process.env.SIM_HOURS ?? 320)
  const label = process.env.SIM_LABEL ?? `${cohort}-dt${dt}`
  // Every internal level is frozen before purchase, including automation actions
  // between policy decisions. Missing delivery of a banked secondary currency
  // retains its original fixed demand instead of skipping the whole price row.
  const quotePrice = (g, id) => {
    if (!designPrices || !/^r\.(course|album)\./.test(id) || !g.researchReady(id)
      || String(process.env.SIM_PRICE_SKIP ?? '').split(',').includes(String(g.state.ward))) return
    if (!g.recoveryInvestmentsReady()) return
    // A parallel branch can remain untouched while the selected one earns
    // several production rewards. Freeze its bill when it becomes the actual
    // funding goal, rather than at its first visibility using outdated income.
    const selected = g.activeGoal()
    if (selected?.kind === 'research' && selected.id !== id) return
    const level = g.researchLevel(id), samples = priceSamples[id] ??= []
    if (samples[level]) return
    const original = researchCost.call(g, id)
    const span = PACING_TARGET.growthSeconds[g.state.ward - 1] * priceSpan
    // Measure independent peaks with one physical chain shared in time, then
    // allocate the target interval across currencies. This is offline training;
    // never award resources, investments or drawings to the campaign.
    // Own economic tables and design wrappers. Geometry is immutable during
    // this configuration-only probe; copying full editing history is needless.
    const probe = new Game({ ...g.economicSnapshot(), ...productionConfiguration(g) })
    probe.pricingProbe = true
    probe.state.automation.supply=false
    // Funding stock is irrelevant to sustainable delivery. Removing it only
    // inside this isolated probe also prevents a tiny Decimal addition to a
    // huge bank balance from rounding to zero and hiding a required currency.
    probe.state.res = Object.fromEntries(Object.keys(probe.state.res).map(currency => [currency, new Decimal(0)]))
    const inherited = new Set(g.state.designOrder)
    const probeAnalysis = probe.analysisFor.bind(probe)
    probe.analysisFor = did => inherited.has(did) ? g.analysisFor(did) : probeAnalysis(did)
    const probeShape = probe.productionShape.bind(probe)
    probe.productionShape = did => inherited.has(did) && probe.savedAnalysisKey(did) === g.savedAnalysisKey(did) ? g.productionShape(did) : probeShape(did)
    probe.analyzeDoc = doc => g.analyzeDoc(doc)
    let demand = {}
    const configureProbe = growthPolicy(strategy, () => demand)
    const peaks = {}
    for (const currency of Object.keys(original)) {
      demand = { [currency]: probe.state.res[currency].add(Decimal.max(original[currency], 1)) }
      configureProbe(probe); peaks[currency] = probe.rate(currency)
    }
    if (Object.values(peaks).some(rate => !rate.gt(0))) return
    const bill = {}
    for (const [currency, amount] of Object.entries(original)) {
      const previous = samples[level - 1]?.[currency] ?? 0
      bill[currency] = peaks[currency].mul(span / Object.keys(original).length).max(new Decimal(previous).mul(1.001)).max(1).floor().toString()
    }
    samples[level] = bill
    writeFileSync(`${out}/${label}-price-map.json`, JSON.stringify(priceSamples, null, 2))
  }
  const started = Date.now(), stages = [], snapshots = [], resets = [], actions = {}, purchases = [], growthPurchases = [], configurations = [], capabilities = []
  let lastWard = 0, nextSample = 0
  const pendingRecoveries = [], transitions = [], captures = new Set(), frozenStates = []
  const operationCounts = { policyDecisions: 0, productionDesignChanges: 0, blueprintChanges: 0, leyChanges: 0, manualPurchaseGroups: 0, automatedLevels: 0, automaticSupplyChanges: 0 }
  let automaticConfiguration=false, manualConfiguration=false
  let finalBlueprint = '', finalLey = '', finalDesign = '', finalDrawings = '', finalActiveDrawings = '', finalAlbum = '', purchaseGroup = ''
  const drawingKeys = new Map()
  const campaignPeak = new Map()
  const highestLevels = new Map(), valuablePurchases = []
  let lastManaBuild
  const rememberManaBuild=g=>{
    if(!g.rate('mana').gt(0))return
    lastManaBuild={serial:g.state.life.unities,t:g.state.life.playTime,configuration:productionConfiguration(g)}
  }
  const performanceTimers = {}
  let lastTrace = performance.now()
  if (process.env.SIM_TRACE) for (const method of ['tick', 'runFamiliars', 'analyzeDoc', 'analysisFor', 'productionShape', 'submitTrial', 'modifiers',
    'upgradeBulk', 'stardustRebuildCost', 'crownRebuildCost', 'recoveryInvestmentsReady', 'checkUnlocks', 'nextPrestigeTime', 'nextForgeRecoveryTime', 'automationWake', 'observeReforgePeak']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      if (this.pricingProbe) return original.apply(this, args)
      if (performance.now() - lastTrace > 5000) { lastTrace = performance.now(); console.log(`ENTER ${method} ${this.state.life.playTime}s`) }
      const t = performance.now(), result = original.apply(this, args), elapsed = performance.now() - t
      const sample = performanceTimers[method] ??= { calls: 0, milliseconds: 0, maximum: 0 }
      sample.calls++; sample.milliseconds += elapsed; sample.maximum = Math.max(sample.maximum, elapsed)
      if (method === 'tick' && elapsed > 1000) console.log(`TRACE ${label} ${this.state.life.playTime / 3600}h resets=${resets.length} buys=${actions.buyUpgrade} ${JSON.stringify(performanceTimers)}`)
      return result
    }
  }
  const digest = value => createHash('sha256').update(value).digest('hex')
  const crownPotential = (g, rate) => R.prestige.must('ascend').gain({ ...g.state,
    run: { ...g.state.run, manaTotal: rate.mul(60) } }, g.stats, g.crownCurveFactor()).div(60)
  const recover = (g, fixed = false) => {
    if (!pendingRecoveries.length) return
    const rate = g.rate('mana')
    for (let i = pendingRecoveries.length - 1; i >= 0; i--) {
      const p = pendingRecoveries[i]
      if (p.row.recovery === undefined && rate.gte(p.before)) {
        p.row.recovery = g.state.life.playTime - p.at
        p.row.overlappingCycles = resets.filter(r => r.method === 'unify' && r.t > p.at && r.t <= g.state.life.playTime).length
        p.row.recoveredRate = rate.toString()
        p.row.fixedBuildPermanentGain = Decimal.pow(4, (g.state.upgrades['u.law.force'] ?? 0) - p.row.permanentForce).toString()
        p.row.permanentCrownGain = Decimal.pow(2, (g.state.upgrades['u.law.crown'] ?? 0) - p.row.permanentCrown).toString()
      }
      if (fixed && p.row.fixedRecovery === undefined) {
        const restored = Object.entries(p.upgrades).every(([id, level]) => (g.state.upgrades[id] ?? 0) >= level)
          && p.stars.every(id => g.state.stars.includes(id))
        if (!restored) {
          if (g.state.life.playTime - p.at > 300) p.row.recoveryBlock = {
            at: g.state.life.playTime, upgrades: Object.entries(p.upgrades).filter(([id, level]) => (g.state.upgrades[id] ?? 0) < level).map(([id]) => id),
            stars: p.stars.filter(id => !g.state.stars.includes(id)) }
          continue
        }
        // Observe earned economic state on the actual pre-reset drawings and routing.
        // No resource, upgrade or saved player state is awarded by this measurement.
        const ref = p.reference
        ref.state = { ...g.state, life: { ...g.state.life }, flags: { ...g.state.flags },
          designs: p.designs, designOrder: p.designOrder, blueprint: p.blueprint, ley: p.ley,
          // Compare the same restored investment. Additional freshly purchased
          // lower-layer levels remain in the actual-rate measurement above.
          upgrades: { ...g.state.upgrades, ...p.upgrades,
            ...Object.fromEntries(Object.entries(g.state.upgrades).filter(([id]) => R.upgrades.must(id).resetOn === 'never' || ['law', 'rewrite'].includes(R.upgrades.must(id).group))) } }
        ref.invalidate('stats')
        const fixedRate = ref.rate('mana')
        if (g.state.life.playTime - p.at > 300 && fixedRate.lt(p.before)) p.row.recoveryBlock = { at: g.state.life.playTime, ratio: fixedRate.div(p.before).toString() }
        if (fixedRate.gte(p.before)) {
          p.row.fixedRecovery = g.state.life.playTime - p.at
          p.row.fixedRecoveredRate = fixedRate.toString()
          p.row.fixedCrownRate = crownPotential(ref, fixedRate).toString()
          p.row.fixedOverlappingCycles = resets.filter(r => r.method === 'unify' && r.t > p.at && r.t <= g.state.life.playTime).length
        }
      }
      if (p.row.recovery !== undefined && p.row.fixedRecovery !== undefined) pendingRecoveries.splice(i, 1)
    }
  }
  for (const method of ['buyUpgrade', 'buyUpgradeN', 'research', 'lightStar', 'createDesign', 'saveDesign', 'setBlueprint', 'setLey', 'submitTrial']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      if (this.pricingProbe) return original.apply(this, args)
      if (method === 'research') {
        quotePrice(this, args[0])
        if (designPrices && /^r\.(course|album)\./.test(args[0])
          && !String(process.env.SIM_PRICE_SKIP ?? '').split(',').includes(String(this.state.ward))
          && !priceSamples[args[0]]?.[this.researchLevel(args[0])]) return false
      }
      const isUpgrade = method === 'buyUpgrade' || method === 'buyUpgradeN'
      const upgrade = isUpgrade ? R.upgrades.get(args[0]) : null
      let cost = method === 'research' ? this.researchCost(args[0]) : upgrade ? { [upgrade.currency]: this.upgradeCost(args[0]) }
        : method === 'lightStar' ? { [this.starCurrency(args[0])]: this.starCost(args[0]) } : undefined
      const rate = method === 'research' ? this.rate('insight').toString() : undefined
      const researchRates = method === 'research' ? Object.fromEntries(Object.keys(cost).map(id => [id, this.rate(id).toString()])) : undefined
      const stocks = cost && Object.fromEntries(Object.keys(cost).map(id => [id, this.state.res[id].toString()]))
      const growth = isUpgrade && args[0].startsWith('u.law.')
      const before = growth ? this.rate('mana') : null
      const oldLevel = isUpgrade ? this.state.upgrades[args[0]] ?? 0 : this.researchLevel(args[0])
      const previousConfiguration=method==='setBlueprint'?blueprintMeaning(this.state.blueprint):method==='setLey'?JSON.stringify(this.state.ley):undefined
      // Automatic supply can enter and leave a real mana phase between two
      // policy decisions. Retain that actual build for same-build reset audits.
      if (previousConfiguration !== undefined) rememberManaBuild(this)
      const result = original.apply(this, args)
      if (previousConfiguration !== undefined) rememberManaBuild(this)
      if(previousConfiguration!==undefined && previousConfiguration!==(method==='setBlueprint'?blueprintMeaning(this.state.blueprint):JSON.stringify(this.state.ley))){
        if(this.automating){automaticConfiguration=true;operationCounts.automaticSupplyChanges++}else manualConfiguration=true
      }
      if (result !== false && result !== 0) actions[method] = (actions[method] ?? 0) + 1
      if ((result === true || method === 'buyUpgradeN' && result > 0) && (isUpgrade || ['research', 'lightStar'].includes(method))) {
        if (method === 'buyUpgradeN') cost = { [upgrade.currency]: sumCosts(l => this.upgradeCost(args[0], l), oldLevel, result) }
        const automated = this.automating
        purchases.push({ t: this.state.life.playTime, method, id: args[0], ward: this.state.ward, cost, stocks, rate, researchRates, automated,
          unitySerial: this.state.life.unities,
          level: isUpgrade ? this.state.upgrades[args[0]] : method === 'research' ? this.researchLevel(args[0]) : undefined,
          levels: isUpgrade ? this.state.upgrades[args[0]] - oldLevel : undefined })
        const level = isUpgrade ? this.state.upgrades[args[0]] : this.researchLevel(args[0])
        const high = highestLevels.get(args[0]) ?? 0
        const meaningful = !isUpgrade || level > high && (
          ['law', 'crown'].includes(upgrade.group) || ['u.slots', 'a.depth', 'f.cap', 'a.cap', 'u.capacity2'].includes(args[0])
          || ['u.condense', 'u.insight', 'f.fire', 'u.ink2', 'u.steam', 'u.magma', 'u.thunder', 'u.dust'].includes(args[0])
          || args[0].startsWith('u.aff.') || args[0] === 'u.ink' && Math.floor(level / 10) > Math.floor(high / 10))
        if (meaningful) valuablePurchases.push(purchases.at(-1))
        const research = method === 'research' ? R.research.get(args[0]) : null
        const budgetGain = research?.modsAt && ['capacity', 'junctionCap', 'sub.depth', 'symCap'].some(stat => {
          const value = n => research.modsAt(n).filter(m => m.stat === stat && m.op === 'add').reduce((s, m) => s + Number(m.value), 0)
          return value(level) > value(oldLevel)
        })
        const newAbility = method === 'research' && (['drafting', 'deepen', 'form'].includes(research.branch) || Object.keys(research.unlocks ?? {}).length > 0 || budgetGain)
          || isUpgrade && level > high && ['u.capacity', 'u.capacity2', 'u.slots', 'a.depth', 'f.cap', 'a.cap', 'a.eff'].includes(args[0])
        if (newAbility) capabilities.push({ t: this.state.life.playTime, ward: this.state.ward, id: args[0], level, kind: 'learned' })
        highestLevels.set(args[0], Math.max(high, level))
        if (growth) growthPurchases.push({ t: this.state.life.playTime, cycle: this.state.life.unities, id: args[0], oldLevel,
          level: this.state.upgrades[args[0]], before: before.toString(), after: this.rate('mana').toString(), ratio: this.rate('mana').div(before.max('1e-300')).toString() })
        if (automated && isUpgrade) operationCounts.automatedLevels += level - oldLevel
        if (!automated) {
          const group = `${this.state.life.playTime}:${isUpgrade ? 'upgrade' : method}:${isUpgrade ? R.upgrades.must(args[0]).currency : args[0]}`
          if (group !== purchaseGroup) { operationCounts.manualPurchaseGroups++; purchaseGroup = group }
        }
      }
      return result
    }
  }
  const runFamiliars = Game.prototype.runFamiliars
  Game.prototype.runFamiliars = function (...args) {
    const result = runFamiliars.apply(this, args)
    // A familiar pulse is atomic from the player's point of view. Measuring
    // after every individual level forced full graph solves during each bulk
    // rebuild, and could record a transient rather than delivered production.
    recover(this, this.recoveryInvestmentsReady())
    return result
  }
  const advance = Game.prototype.advanceWard
  Game.prototype.advanceWard = function (...args) {
    const ward = this.state.ward, before = this.rate('mana')
    const prior = this.canAdvanceWard() ? serialize(this.state) : null
    const previous=!before.gt(0)&&lastManaBuild?.serial===this.state.life.unities?lastManaBuild:undefined
    const reference=prior?productionBenchmark(this,previous?.configuration):null
    const referenceBefore=reference?.rate('mana')
    const result = advance.apply(this, args)
    if (this.state.ward > ward) {
      reference.state={...this.economicSnapshot(),...productionConfiguration(reference)}
      reference.invalidate('stats')
      const restoredAfter=reference.rate('mana'),previousPeak=campaignPeak.get(ward)??referenceBefore
      writeFileSync(`${out}/${label}-before-ward${this.state.ward}.txt`, prior)
      transitions.push({ from: ward, to: this.state.ward, t: this.state.life.playTime,
        before: before.toString(), after: this.rate('mana').toString(), referenceBefore:referenceBefore.toString(),
        restoredAfter:restoredAfter.toString(), referenceMode:previous?'last-mana-configuration':'current-configuration',
        sameBuildRatio:referenceBefore.gt(0)?restoredAfter.div(referenceBefore).toString():null,
        previousPeakRatio:previousPeak.gt(0)?restoredAfter.div(previousPeak).toString():null })
    }
    return result
  }
  for (const method of ['reforge', 'ascend', 'unify']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      if (method === 'unify') recover(this, true)
      const before = this.rate('mana'), gain = method === 'unify' ? this.unityGain() : method === 'ascend' ? this.ascendGain() : this.reforgeGain()
      if (gain.gt(0) && !captures.has(method)) {
        captures.add(method); writeFileSync(`${out}/${label}-before-${method}.txt`, serialize(this.state))
      }
      const row = { method, automated: this.automating, t: this.state.life.playTime, ward: this.state.ward, gain: gain.toString(), before: before.toString(), crownRate: this.ascendGain().div(Math.max(1, this.state.run.time)).toString(), permanentForce: this.state.upgrades['u.law.force'] ?? 0, permanentCrown: this.state.upgrades['u.law.crown'] ?? 0, permanentAether: this.state.upgrades['u.law.aether'] ?? 0, target: method === 'unify' ? this.prestigeTarget('unity') : this.prestigeTarget('ascend'),
        ...(method === 'unify' ? { beforeCrownRate: crownPotential(this, before).toString(),
          requiredGrowthCost: this.prestigeTargetCost('unity').toString(), growthFunded: gain.add(this.state.res.seal).gte(this.prestigeTargetCost('unity')) } : {}) }
      // A snapshot must own its mutable economic tables: the live reset clears
      // upgrades in place. A zero-mana aether phase uses a previously delivered
      // mana configuration from this cycle; its instant rate stays in row.before.
      const previous=!before.gt(0)&&lastManaBuild?.serial===this.state.life.unities?lastManaBuild:undefined
      const reference=method==='unify'&&gain.gt(0)?productionBenchmark(this,previous?.configuration):null
      if (reference) {
        // Hold geometric evaluation fixed as well as the drawings. A newly
        // purchased precision/rewrite option may alter the old pattern's rule
        // matches; that is separate from its permanent economic growth.
        row.referenceBefore=reference.rate('mana').toString()
        row.referenceMode=previous?'last-mana-configuration':'current-configuration'
        row.referenceTime=previous?.t??row.t
        row.beforeCrownRate=crownPotential(reference,reference.rate('mana')).toString()
      }
      const paidUpgrades=reference?{...reference.state.upgrades}:undefined,paidStars=reference?[...reference.state.stars]:undefined
      const result = original.apply(this, args)
      if (result.gt(0)) {
        row.after = this.rate('mana').toString(); resets.push(row)
        if (method === 'unify') { row.cycle = resets.filter(r => r.method === 'unify').length; row.unitySerial = this.state.life.unities }
        if (reference) pendingRecoveries.push({ row, before:new Decimal(row.referenceBefore), at: row.t, reference, designs: reference.state.designs,
          designOrder: reference.state.designOrder, blueprint: reference.state.blueprint, ley: reference.state.ley,
          upgrades:paidUpgrades, stars:paidStars })
      }
      return result
    }
  }
  const ordinaryBuilders = EXPERT_BUILDERS.filter(b => ['BASIC-H2', 'BASIC-H3', 'BASIC-H4', 'BASIC-P2', 'BASIC-P3', 'BASIC-P4',
    'MIX6', 'MIX12', 'CURVE-petals-3-0', 'CURVE-petals-6-12'].includes(b.id))
  const options = { strategy, expert: true, evalEvery: strategy.evaluationSeconds, maxHours, dt,
    decideEvery: strategy.decisionSeconds, stopAtEnding: true, goalAware: true,
    stopAtWard: Number(process.env.SIM_STOP_WARD) || undefined,
    builders: [...(cohort === 'ordinary' ? ordinaryBuilders : [...EXPERT_BUILDERS, ...(cohort === 'extreme' ? EXTREME_BUILDERS : [])]),
      ...GROWTH_BUILDERS.filter(b => cohort !== 'ordinary' || !b.id.startsWith('GROW-H-7') && !b.id.startsWith('GROW-H-5') && !b.id.startsWith('GROW-P-7'))],
    onConfigure: strategy.growthSearch ? (() => {
      const configure = growthPolicy(strategy)
      return g => { try {
        configure(g)
        // Offline price design only. These runs are never acceptance evidence:
        // freeze the current state once, then export a fixed bill for a fresh rerun.
        if (designPrices && g.recoveryInvestmentsReady()) {
          const goal = nextGrowthResearch(g)
          if (goal) quotePrice(g, goal.id)
          configure(g)
        }
      } catch (error) { writeFileSync(`${out}/${label}-failure.txt`, serialize(g.state)); throw error } }
    })() : undefined,
    search: process.env.SIM_GENERATIVE === '0' ? undefined : (() => {
      const budget = budgetGrowthSearch(), nested = subSearch({ clones: false, feedback: true })
      return g => [...budget(g), ...nested(g)]
    })(),
    onDecide: (() => {
      const policy = expertPolicy({ allocate: true, amplifierCircles: strategy.amplifierCircles })
      return g => {
        if (!strategy.growthSearch) policy(g)
        operationCounts.policyDecisions++
        const blueprint = blueprintMeaning(g.state.blueprint), ley = JSON.stringify(g.state.ley)
        const design = Object.values(g.state.designs).find(d => d.name === 'sim')
        const identity = design ? JSON.stringify(design.doc) : ''
        const album = JSON.stringify(g.state.album.map(e => [e.slot, e.stage]))
        if (album !== finalAlbum) {
          if (g.state.album.length) capabilities.push({ t: g.state.life.playTime, ward: g.state.ward, kind: 'certified-work', album: JSON.parse(album) })
          finalAlbum = album
        }
        const drawings = drawingConfigurationKey(g, digest, drawingKeys)
        const activeDrawings = drawingConfigurationKey(g, digest, drawingKeys, false)
        const changed = blueprint !== finalBlueprint || ley !== finalLey || identity !== finalDesign || drawings !== finalDrawings || activeDrawings !== finalActiveDrawings
        const automated=automaticConfiguration&&!manualConfiguration&&identity===finalDesign&&drawings===finalDrawings
        if (blueprint !== finalBlueprint) { if(!automated)operationCounts.blueprintChanges++; finalBlueprint = blueprint }
        if (ley !== finalLey) { if(!automated)operationCounts.leyChanges++; finalLey = ley }
        if (identity !== finalDesign) { operationCounts.productionDesignChanges++; finalDesign = identity }
        finalDrawings = drawings
        finalActiveDrawings = activeDrawings
        if (changed) configurations.push({ t: g.state.life.playTime, ward: g.state.ward, automated, design: digest(identity), drawingConfiguration: drawings, activeDrawingConfiguration: activeDrawings, blueprint: digest(blueprint), ley: digest(ley),
          aetherSlots: g.state.blueprint.nodes.filter(n => n.design === 'el-aether').length,
          mainAmplifiers: g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-main-amp')).length,
          aetherAmplifiers: g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-aether-amp')).length,
          leySites: g.leyOpen() ? g.ley().model.points.length : 0, leyMultiplier: g.leyOpen() ? g.ley().mean : 1 })
        automaticConfiguration=false;manualConfiguration=false
        rememberManaBuild(g)
      }
    })(),
    ...(process.env.SIM_START ? { start: inputTexts.SIM_START } : {}),
    onTick(g) {
      // Reports compare the same decision boundary in coarse and fine modes.
      if (Math.abs(g.state.life.playTime / strategy.decisionSeconds - Math.round(g.state.life.playTime / strategy.decisionSeconds)) > 1e-7) return
      const peak = campaignPeak.get(g.state.ward)
      if (!peak || g.rate('mana').gt(peak)) campaignPeak.set(g.state.ward, g.rate('mana'))
      recover(g, true)
      const chapterProjects = R.projects.all().filter(p => p.chapter === g.state.ward)
      const fraction = chapterProjects.reduce((sum, p) => sum + projectProgress(g, p).fraction, 0) / chapterProjects.length
      // An entry can coincide with a real reset valley. Keep that raw entry,
      // and separately preserve the first actually restored state for analytic
      // funding checks. Never manufacture its resources or paid investments.
      const restoredEntryKey = `${g.state.ward}:restored-entry`
      if (!captures.has(restoredEntryKey) && g.recoveryInvestmentsReady()) {
        captures.add(restoredEntryKey)
        const file = `${label}-ward${g.state.ward}-restored-entry.txt`
        writeFileSync(`${out}/${file}`, serialize(g.state))
        frozenStates.push({ file, ward: g.state.ward, phase: 'restored-entry', fraction, hours: g.state.life.playTime / 3600 })
      }
      for (const [phase, limit] of [['middle', .45], ['late', .85]]) {
        const key = `${g.state.ward}:${phase}`
        if (fraction >= limit && !captures.has(key) && g.recoveryInvestmentsReady()) {
          captures.add(key)
          const file = `${label}-ward${g.state.ward}-${phase}.txt`
          writeFileSync(`${out}/${file}`, serialize(g.state))
          frozenStates.push({ file, ward: g.state.ward, phase, fraction, hours: g.state.life.playTime / 3600 })
        }
      }
      const enteredChapter = g.state.ward !== lastWard
      if (enteredChapter) {
        lastWard = g.state.ward
        const row = { ward: lastWard, hours: g.state.life.playTime / 3600, manaRate: g.rate('mana').toString(), aetherRate: g.rate('aether').toString() }
        stages.push(row); writeFileSync(`${out}/${label}-ward${lastWard}.txt`, serialize(g.state))
        console.log(`${label} chapter ${lastWard} ${row.hours.toFixed(3)}h wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
      }
      if (g.state.life.playTime < nextSample && !enteredChapter) return
      if (g.state.life.playTime >= nextSample) nextSample = g.state.life.playTime + 3600
      const row = { hours: g.state.life.playTime / 3600, ward: g.state.ward, resources: { ...g.state.res }, rates: g.produce,
        eventState: digest(JSON.stringify({ upgrades: Object.entries(g.state.upgrades).sort(), stars: [...g.state.stars].sort(),
          research: [...g.state.research].sort(), researchLevels: Object.entries(g.state.researchLv).sort(),
          resets: [g.state.life.reforges, g.state.life.ascensions, g.state.life.unities], automation: g.state.automation,
          familiars: g.state.familiars, blueprint: blueprintMeaning(g.state.blueprint), ley: g.state.ley })),
        life: { ...g.state.life }, growth: Object.fromEntries(Object.entries(g.state.upgrades).filter(([id]) => id.startsWith('u.law.') || id.startsWith('u.crown.'))),
        album: g.state.album.map(e => ({ slot: e.slot, stage: e.stage, P: e.P })), research: [...g.state.research], researchLevels: { ...g.state.researchLv } }
      snapshots.push(row)
      writeFileSync(`${out}/${label}-checkpoint.txt`, serialize(g.state))
      writeFileSync(`${out}/${label}-progress.json`, JSON.stringify({ cohort, economyVersion: ECONOMY_VERSION, freshSave: !process.env.SIM_START, inputFiles, geometryCache: geometryCacheReport(), dt, maxHours, priceDesign: designPrices, stages, transitions, snapshots, resets, actions, purchases, valuablePurchases, capabilities, configurations, growthPurchases, frozenStates, operationCounts, priceProfile, inputPriceProfile, pacingTarget: PACING_TARGET, performanceTimers, sourceHashes: hashes }))
      console.log(`${label} ${row.hours.toFixed(1)}h w${row.ward} mana/s=${g.rate('mana')} law=${JSON.stringify(row.growth)} album=${row.album.length} wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
    },
  }
  if (process.env.SIM_TRACE) console.log(`START ${label}`)
  const result = runSim(options), g = result.game
  const chapters = stages.map((s, i) => ({ ...s, duration: (stages[i + 1]?.hours ?? g.state.life.playTime / 3600) - s.hours }))
  const waits = purchases.slice(1).map((p, i) => ({ seconds: p.t - purchases[i].t, after: purchases[i].id, before: p.id })).sort((a, b) => b.seconds - a.seconds)
  const report = { cohort, economyVersion: ECONOMY_VERSION, strategy, dt, maxHours, tuning, priceDesign: designPrices, inputFiles, geometryCache: geometryCacheReport(),
    priceMap: process.env.SIM_PRICE_MAP ?? null, generativeSearch: process.env.SIM_GENERATIVE !== '0', freshSave: !process.env.SIM_START,
    hours: g.state.life.playTime / 3600, ending: Boolean(g.state.flags.ending), termination: g.state.flags.ending ? 'graduated' : options.stopAtWard && g.state.ward >= options.stopAtWard ? 'stage_stop' : 'time_budget',
    wallSeconds: (Date.now() - started) / 1000, chapters, transitions, snapshots, resets, actions, operationCounts, purchases, valuablePurchases, growthPurchases, configurations, capabilities, frozenStates,
    constructionSet: g.state.designOrder.map(id => ({ id, name: g.state.designs[id].name, doc: g.state.designs[id].doc })), longestPurchaseWaits: waits.slice(0, 30), events: result.events,
    unavailableMechanisms: R.upgrades.all().filter(u => u.visible(g.state) && !purchases.some(p => p.id === u.id)).map(u => ({ id: u.id, cost: g.upgradeCost(u.id).toString(), currency: u.currency })),
    sourceHashes: hashes, priceProfile, inputPriceProfile, pacingTarget: PACING_TARGET, priceSpan, performanceTimers, operationModel: 'Instant drawing economic simulation; actions count API decisions and bulk purchases, not measured human seconds.',
    final: { life: g.state.life, resources: g.state.res, upgrades: g.state.upgrades, album: g.state.album, rates: g.produce,
      research: g.state.research, researchLevels: g.state.researchLv, flags: g.state.flags } }
  writeFileSync(`${out}/${label}.json`, JSON.stringify(report, null, 2))
  writeFileSync(`${out}/${label}-final.txt`, serialize(g.state))
  console.log(`DONE ${label} ending=${report.ending} hours=${report.hours.toFixed(3)} chapters=${chapters.map(c => c.duration.toFixed(2)).join('/')} wall=${report.wallSeconds.toFixed(1)}s`)
} finally { await server.close() }
