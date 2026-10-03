/** Reproducible economy-v2 campaign audit. All progress uses player Game APIs. */
import { createServer } from 'vite'
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const cohort = process.argv[2] ?? 'skilled'
if (!['ordinary', 'skilled', 'extreme'].includes(cohort)) throw new Error('cohort: ordinary | skilled | extreme')
const out = resolve(process.env.SIM_OUT ?? 'F:/temp/codex/sigilwright-economy-v2')
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom',
  plugins: [{ name: 'exact-cluster-index', transform(code, id) {
    if (id.replaceAll('\\', '/').endsWith('/src/content/rules/chapter2.ts')) return code.replace('export function findInterstices(', 'function findIntersticesOriginal(') +
      '\nimport { memoizedInterstices } from "../../../tools/simulator/geometry-cache"\nexport function findInterstices(f, sides) { return memoizedInterstices(f, sides, findIntersticesOriginal) }\n'
    if (!id.replaceAll('\\', '/').endsWith('/src/core/geometry/intersect.ts')) return
    return code.replace(/export function clusterPoints(?:<T>)?\(/, 'export function clusterPointsOriginal(') +
      '\nexport { clusterPointsFast as clusterPoints } from "../../../tools/simulator/fast-cluster"\n'
  } }],
})
try {
  // Optional explicit candidate prices for segmented tuning. Final acceptance runs
  // omit this flag and use the committed balance table with an unfunded new save.
  const tuning = process.env.SIM_TUNING ? JSON.parse(readFileSync(process.env.SIM_TUNING, 'utf8')) : null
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
  const { GROWTH_BUILDERS } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { growthPolicy } = await server.ssrLoadModule('/tools/simulator/growth-search.ts')
  const { serialize, deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { blueprintMeaning } = await server.ssrLoadModule('/src/core/economy/speedrun.ts')
  const hashes = Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
    readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p) && p !== 'report.mjs').map(p => `${root}/${p.replaceAll('\\', '/')}`))
    .map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
  const strategy = { ...STRATEGIES[cohort], ...(process.env.SIM_RESET_POLICY ? { resetPolicy: process.env.SIM_RESET_POLICY } : {}) }, dt = Number(process.env.SIM_DT ?? 30), maxHours = Number(process.env.SIM_HOURS ?? 320)
  const label = process.env.SIM_LABEL ?? `${cohort}-dt${dt}`
  const started = Date.now(), stages = [], snapshots = [], resets = [], actions = {}, purchases = [], growthPurchases = [], configurations = [], capabilities = []
  let lastWard = 0, nextSample = 0
  const pendingRecoveries = [], transitions = [], captures = new Set()
  const operationCounts = { policyDecisions: 0, productionDesignChanges: 0, blueprintChanges: 0, leyChanges: 0, manualPurchaseGroups: 0, automatedLevels: 0 }
  let finalBlueprint = '', finalLey = '', finalDesign = '', finalAlbum = '', purchaseGroup = ''
  const campaignPeak = new Map()
  const highestLevels = new Map(), valuablePurchases = []
  const performanceTimers = {}
  let lastTrace = performance.now()
  if (process.env.SIM_TRACE) for (const method of ['tick', 'runFamiliars', 'analyzeDoc', 'analysisFor', 'submitTrial', 'modifiers',
    'upgradeBulk', 'stardustRebuildCost', 'crownRebuildCost', 'recoveryInvestmentsReady', 'checkUnlocks', 'nextPrestigeTime', 'nextForgeRecoveryTime', 'automationWake', 'observeReforgePeak']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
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
        p.row.fixedBuildPermanentGain = 4 ** ((g.state.upgrades['u.law.force'] ?? 0) - p.row.permanentForce)
        p.row.permanentCrownGain = 2 ** ((g.state.upgrades['u.law.crown'] ?? 0) - p.row.permanentCrown)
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
  for (const method of ['buyUpgrade', 'research', 'lightStar', 'createDesign', 'saveDesign', 'setBlueprint', 'setLey', 'submitTrial']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      const upgrade = method === 'buyUpgrade' ? R.upgrades.get(args[0]) : null
      const cost = method === 'research' ? this.researchCost(args[0]) : upgrade ? { [upgrade.currency]: this.upgradeCost(args[0]) }
        : method === 'lightStar' ? { [this.starCurrency(args[0])]: this.starCost(args[0]) } : undefined
      const rate = method === 'research' ? this.rate('insight').toString() : undefined
      const researchRates = method === 'research' ? Object.fromEntries(Object.keys(cost).map(id => [id, this.rate(id).toString()])) : undefined
      const growth = method === 'buyUpgrade' && args[0].startsWith('u.law.')
      const before = growth ? this.rate('mana') : null
      const oldLevel = method === 'buyUpgrade' ? this.state.upgrades[args[0]] ?? 0 : this.researchLevel(args[0])
      const result = original.apply(this, args)
      if (result !== false) actions[method] = (actions[method] ?? 0) + 1
      if (result === true && ['buyUpgrade', 'research', 'lightStar'].includes(method)) {
        const automated = this.automating
        purchases.push({ t: this.state.life.playTime, method, id: args[0], ward: this.state.ward, cost, rate, researchRates, automated,
          unitySerial: this.state.life.unities,
          level: method === 'buyUpgrade' ? this.state.upgrades[args[0]] : method === 'research' ? this.researchLevel(args[0]) : undefined })
        const level = method === 'buyUpgrade' ? this.state.upgrades[args[0]] : this.researchLevel(args[0])
        const high = highestLevels.get(args[0]) ?? 0
        const meaningful = method !== 'buyUpgrade' || level > high && (
          ['law', 'crown'].includes(upgrade.group) || ['u.slots', 'a.depth', 'f.cap', 'a.cap', 'u.capacity2'].includes(args[0])
          || ['u.condense', 'u.insight', 'f.fire', 'u.ink2', 'u.steam', 'u.magma', 'u.thunder', 'u.dust'].includes(args[0])
          || args[0].startsWith('u.aff.') || args[0] === 'u.ink' && level % 10 === 0)
        if (meaningful) valuablePurchases.push(purchases.at(-1))
        const research = method === 'research' ? R.research.get(args[0]) : null
        const newAbility = method === 'research' && (['drafting', 'deepen', 'form'].includes(research.branch) || Object.keys(research.unlocks ?? {}).length > 0)
          || method === 'research' && /^r\.course\.[2345]\./.test(args[0]) && level % (research.levels / (args[0].startsWith('r.course.5.') ? 8 : 2)) === 0
          || method === 'research' && args[0].startsWith('r.album.') && level % (research.levels / 2) === 0
          || method === 'buyUpgrade' && level > high && ['u.capacity', 'u.capacity2', 'u.slots', 'a.depth', 'f.cap', 'a.cap', 'a.eff'].includes(args[0])
        if (newAbility) capabilities.push({ t: this.state.life.playTime, ward: this.state.ward, id: args[0], level, kind: 'learned' })
        highestLevels.set(args[0], Math.max(high, level))
        if (growth) growthPurchases.push({ t: this.state.life.playTime, cycle: this.state.life.unities, id: args[0], oldLevel,
          level: this.state.upgrades[args[0]], before: before.toString(), after: this.rate('mana').toString(), ratio: this.rate('mana').div(before.max('1e-300')).toString() })
        if (automated && method === 'buyUpgrade') operationCounts.automatedLevels++
        if (!automated) {
          const group = `${this.state.life.playTime}:${method}:${method === 'buyUpgrade' ? R.upgrades.must(args[0]).currency : args[0]}`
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
    const result = advance.apply(this, args)
    if (this.state.ward > ward) {
      writeFileSync(`${out}/${label}-before-ward${this.state.ward}.txt`, prior)
      transitions.push({ from: ward, to: this.state.ward, t: this.state.life.playTime,
        before: before.toString(), after: this.rate('mana').toString(), sameBuildRatio: this.rate('mana').div(before).toString(),
        previousPeakRatio: this.rate('mana').div(campaignPeak.get(ward) ?? before).toString() })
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
      const row = { method, t: this.state.life.playTime, ward: this.state.ward, gain: gain.toString(), before: before.toString(), crownRate: this.ascendGain().div(Math.max(1, this.state.run.time)).toString(), permanentForce: this.state.upgrades['u.law.force'] ?? 0, permanentCrown: this.state.upgrades['u.law.crown'] ?? 0, permanentAether: this.state.upgrades['u.law.aether'] ?? 0, target: method === 'unify' ? this.prestigeTarget('unity') : this.prestigeTarget('ascend'),
        ...(method === 'unify' ? { beforeCrownRate: crownPotential(this, before).toString(),
          requiredGrowthCost: this.prestigeTargetCost('unity').toString(), growthFunded: gain.add(this.state.res.seal).gte(this.prestigeTargetCost('unity')) } : {}) }
      const reference = method === 'unify' && gain.gt(0) ? new Game({ ...this.state,
        life: { ...this.state.life }, flags: { ...this.state.flags },
        designs: { ...this.state.designs }, designOrder: [...this.state.designOrder],
        blueprint: structuredClone(this.state.blueprint), ley: structuredClone(this.state.ley) }) : null
      if (reference) {
        // Hold geometric evaluation fixed as well as the drawings. A newly
        // purchased precision/rewrite option may alter the old pattern's rule
        // matches; that is separate from its permanent economic growth.
        const analysis = new Map([...new Set(reference.state.blueprint.nodes.map(n => n.design).filter(Boolean))]
          .map(id => [id, this.analysisFor(id)]))
        reference.analysisFor = id => analysis.get(id) ?? null
        const curveQuality = this.bestCurveP()
        reference.bestCurveP = () => curveQuality
      }
      const result = original.apply(this, args)
      if (result.gt(0)) {
        row.after = this.rate('mana').toString(); resets.push(row)
        if (method === 'unify') { row.cycle = resets.filter(r => r.method === 'unify').length; row.unitySerial = this.state.life.unities }
        if (reference) pendingRecoveries.push({ row, before, at: row.t, reference, designs: reference.state.designs,
          designOrder: reference.state.designOrder, blueprint: reference.state.blueprint, ley: reference.state.ley,
          upgrades: { ...reference.state.upgrades }, stars: [...reference.state.stars] })
      }
      return result
    }
  }
  const ordinaryBuilders = EXPERT_BUILDERS.filter(b => ['BASIC-H2', 'BASIC-H3', 'BASIC-H4', 'BASIC-P2', 'BASIC-P3', 'BASIC-P4',
    'MIX6', 'MIX12', 'CURVE-petals-3-0', 'CURVE-petals-6-12'].includes(b.id))
  const options = { strategy, expert: true, evalEvery: strategy.evaluationSeconds, maxHours, dt,
    decideEvery: strategy.decisionSeconds, stopAtEnding: true, goalAware: true,
    builders: [...(cohort === 'ordinary' ? ordinaryBuilders : [...EXPERT_BUILDERS, ...(cohort === 'extreme' ? EXTREME_BUILDERS : [])]),
      ...GROWTH_BUILDERS.filter(b => cohort !== 'ordinary' || !b.id.startsWith('GROW-H-7') && !b.id.startsWith('GROW-H-5') && !b.id.startsWith('GROW-P-7'))],
    onConfigure: strategy.growthSearch ? growthPolicy(strategy) : undefined,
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
        const changed = blueprint !== finalBlueprint || ley !== finalLey || identity !== finalDesign
        if (blueprint !== finalBlueprint) { operationCounts.blueprintChanges++; finalBlueprint = blueprint }
        if (ley !== finalLey) { operationCounts.leyChanges++; finalLey = ley }
        if (identity !== finalDesign) { operationCounts.productionDesignChanges++; finalDesign = identity }
        if (changed) configurations.push({ t: g.state.life.playTime, ward: g.state.ward, design: digest(identity), blueprint: digest(blueprint), ley: digest(ley),
          aetherSlots: g.state.blueprint.nodes.filter(n => n.design === 'el-aether').length,
          mainAmplifiers: g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-main-amp')).length,
          aetherAmplifiers: g.state.blueprint.nodes.filter(n => n.id.startsWith('growth-aether-amp')).length,
          leySites: g.leyOpen() ? g.ley().model.points.length : 0, leyMultiplier: g.leyOpen() ? g.ley().mean : 1 })
      }
    })(),
    ...(process.env.SIM_START ? { start: readFileSync(process.env.SIM_START, 'utf8') } : {}),
    onTick(g) {
      // Reports compare the same decision boundary in coarse and fine modes.
      if (Math.abs(g.state.life.playTime / strategy.decisionSeconds - Math.round(g.state.life.playTime / strategy.decisionSeconds)) > 1e-7) return
      const peak = campaignPeak.get(g.state.ward)
      if (!peak || g.rate('mana').gt(peak)) campaignPeak.set(g.state.ward, g.rate('mana'))
      recover(g, true)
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
      writeFileSync(`${out}/${label}-progress.json`, JSON.stringify({ stages, transitions, snapshots, resets, actions, sourceHashes: hashes }))
      console.log(`${label} ${row.hours.toFixed(1)}h w${row.ward} mana/s=${g.rate('mana')} law=${JSON.stringify(row.growth)} album=${row.album.length} wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
    },
  }
  if (process.env.SIM_TRACE) console.log(`START ${label}`)
  const result = runSim(options), g = result.game
  const chapters = stages.map((s, i) => ({ ...s, duration: (stages[i + 1]?.hours ?? g.state.life.playTime / 3600) - s.hours }))
  const waits = purchases.slice(1).map((p, i) => ({ seconds: p.t - purchases[i].t, after: purchases[i].id, before: p.id })).sort((a, b) => b.seconds - a.seconds)
  const report = { cohort, economyVersion: ECONOMY_VERSION, strategy, dt, maxHours, tuning, freshSave: !process.env.SIM_START,
    hours: g.state.life.playTime / 3600, ending: Boolean(g.state.flags.ending), termination: g.state.flags.ending ? 'graduated' : 'time_budget',
    wallSeconds: (Date.now() - started) / 1000, chapters, transitions, snapshots, resets, actions, operationCounts, purchases, valuablePurchases, growthPurchases, configurations, capabilities,
    constructionSet: g.state.designOrder.map(id => ({ id, name: g.state.designs[id].name, doc: g.state.designs[id].doc })), longestPurchaseWaits: waits.slice(0, 30), events: result.events,
    unavailableMechanisms: R.upgrades.all().filter(u => u.visible(g.state) && !purchases.some(p => p.id === u.id)).map(u => ({ id: u.id, cost: g.upgradeCost(u.id).toString(), currency: u.currency })),
    sourceHashes: hashes, performanceTimers, operationModel: 'Instant drawing economic simulation; actions count API decisions and bulk purchases, not measured human seconds.',
    final: { life: g.state.life, resources: g.state.res, upgrades: g.state.upgrades, album: g.state.album, rates: g.produce } }
  writeFileSync(`${out}/${label}.json`, JSON.stringify(report, null, 2))
  writeFileSync(`${out}/${label}-final.txt`, serialize(g.state))
  console.log(`DONE ${label} ending=${report.ending} hours=${report.hours.toFixed(3)} chapters=${chapters.map(c => c.duration.toFixed(2)).join('/')} wall=${report.wallSeconds.toFixed(1)}s`)
} finally { await server.close() }
