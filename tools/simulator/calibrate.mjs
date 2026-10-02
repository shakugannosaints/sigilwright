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
  const { serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { blueprintMeaning } = await server.ssrLoadModule('/src/core/economy/speedrun.ts')
  const hashes = Object.fromEntries(['src/core', 'src/content', 'tools/simulator'].flatMap(root =>
    readdirSync(root, { recursive: true }).filter(p => /\.(ts|mjs)$/.test(p)).map(p => `${root}/${p.replaceAll('\\', '/')}`))
    .map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
  const strategy = { ...STRATEGIES[cohort], ...(process.env.SIM_RESET_POLICY ? { resetPolicy: process.env.SIM_RESET_POLICY } : {}) }, dt = Number(process.env.SIM_DT ?? 30), maxHours = Number(process.env.SIM_HOURS ?? 320)
  const label = process.env.SIM_LABEL ?? `${cohort}-dt${dt}`
  const started = Date.now(), stages = [], snapshots = [], resets = [], actions = {}, purchases = [], growthPurchases = []
  let lastWard = 0, nextSample = 0
  const pendingRecoveries = [], transitions = [], captures = new Set()
  const operationCounts = { policyDecisions: 0, productionDesignChanges: 0, blueprintChanges: 0, leyChanges: 0, manualPurchaseGroups: 0, automatedLevels: 0 }
  let finalBlueprint = '', finalLey = '', finalDesign = '', purchaseGroup = ''
  const campaignPeak = new Map()
  const recover = g => {
    if (!pendingRecoveries.length) return
    const rate = g.rate('mana')
    for (let i = pendingRecoveries.length - 1; i >= 0; i--) {
      const p = pendingRecoveries[i]
      if (!rate.gte(p.before)) continue
      p.row.recovery = g.state.life.playTime - p.at
      p.row.overlappingCycles = resets.filter(r => r.method === 'unify' && r.t > p.at && r.t <= g.state.life.playTime).length
      p.row.recoveredRate = rate.toString()
      p.row.fixedBuildPermanentGain = 4 ** ((g.state.upgrades['u.law.force'] ?? 0) - p.row.permanentForce)
      p.row.permanentCrownGain = 2 ** ((g.state.upgrades['u.law.crown'] ?? 0) - p.row.permanentCrown)
      pendingRecoveries.splice(i, 1)
    }
  }
  for (const method of ['buyUpgrade', 'research', 'lightStar', 'createDesign', 'saveDesign', 'setBlueprint', 'setLey', 'submitTrial']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      const cost = method === 'research' ? this.researchCost(args[0]) : undefined
      const rate = cost ? this.rate('insight').toString() : undefined
      const researchRates = cost && args[0].startsWith('r.album.') ? Object.fromEntries(Object.keys(cost).map(id => [id, this.rate(id).toString()])) : undefined
      const growth = method === 'buyUpgrade' && args[0].startsWith('u.law.')
      const before = growth ? this.rate('mana') : null
      const oldLevel = method === 'buyUpgrade' ? this.state.upgrades[args[0]] ?? 0 : this.researchLevel(args[0])
      const result = original.apply(this, args)
      if (result !== false) actions[method] = (actions[method] ?? 0) + 1
      if (result === true && ['buyUpgrade', 'research', 'lightStar'].includes(method)) {
        const automated = this.automating
        purchases.push({ t: this.state.life.playTime, method, id: args[0], ward: this.state.ward, cost, rate, researchRates, automated,
          level: method === 'buyUpgrade' ? this.state.upgrades[args[0]] : method === 'research' ? this.researchLevel(args[0]) : undefined })
        if (growth) growthPurchases.push({ t: this.state.life.playTime, cycle: this.state.life.unities, id: args[0], oldLevel,
          level: this.state.upgrades[args[0]], before: before.toString(), after: this.rate('mana').toString(), ratio: this.rate('mana').div(before.max('1e-300')).toString() })
        if (automated && method === 'buyUpgrade') operationCounts.automatedLevels++
        if (!automated) {
          const group = `${this.state.life.playTime}:${method}:${method === 'buyUpgrade' ? R.upgrades.must(args[0]).currency : args[0]}`
          if (group !== purchaseGroup) { operationCounts.manualPurchaseGroups++; purchaseGroup = group }
        }
        recover(this)
      }
      return result
    }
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
      const before = this.rate('mana'), gain = method === 'unify' ? this.unityGain() : method === 'ascend' ? this.ascendGain() : this.reforgeGain()
      if (gain.gt(0) && !captures.has(method)) {
        captures.add(method); writeFileSync(`${out}/${label}-before-${method}.txt`, serialize(this.state))
      }
      const row = { method, t: this.state.life.playTime, ward: this.state.ward, gain: gain.toString(), before: before.toString(), crownRate: this.ascendGain().div(Math.max(1, this.state.run.time)).toString(), permanentForce: this.state.upgrades['u.law.force'] ?? 0, permanentCrown: this.state.upgrades['u.law.crown'] ?? 0, permanentAether: this.state.upgrades['u.law.aether'] ?? 0 }
      const result = original.apply(this, args)
      if (result.gt(0)) {
        row.after = this.rate('mana').toString(); resets.push(row)
        if (method === 'unify') row.cycle = resets.filter(r => r.method === 'unify').length
        if (method === 'unify') pendingRecoveries.push({ row, before, at: row.t })
      }
      return result
    }
  }
  const options = { strategy, expert: cohort !== 'ordinary', evalEvery: strategy.evaluationSeconds, maxHours, dt,
    decideEvery: strategy.decisionSeconds, stopAtEnding: true, goalAware: true,
    builders: cohort === 'ordinary' ? [] : [...EXPERT_BUILDERS, ...(cohort === 'extreme' ? EXTREME_BUILDERS : [])],
    onDecide: (() => {
      const policy = expertPolicy({ allocate: true, amplifierCircles: strategy.amplifierCircles })
      return g => {
        policy(g); operationCounts.policyDecisions++
        const blueprint = blueprintMeaning(g.state.blueprint), ley = JSON.stringify(g.state.ley)
        const design = Object.values(g.state.designs).find(d => d.name === 'sim')
        const identity = design ? JSON.stringify(design.doc) : ''
        if (blueprint !== finalBlueprint) { operationCounts.blueprintChanges++; finalBlueprint = blueprint }
        if (ley !== finalLey) { operationCounts.leyChanges++; finalLey = ley }
        if (identity !== finalDesign) { operationCounts.productionDesignChanges++; finalDesign = identity }
      }
    })(),
    ...(process.env.SIM_START ? { start: readFileSync(process.env.SIM_START, 'utf8') } : {}),
    onTick(g) {
      // Reports compare the same decision boundary in coarse and fine modes.
      if (Math.abs(g.state.life.playTime / strategy.decisionSeconds - Math.round(g.state.life.playTime / strategy.decisionSeconds)) > 1e-7) return
      const peak = campaignPeak.get(g.state.ward)
      if (!peak || g.rate('mana').gt(peak)) campaignPeak.set(g.state.ward, g.rate('mana'))
      recover(g)
      if (g.state.ward !== lastWard) {
        lastWard = g.state.ward
        const row = { ward: lastWard, hours: g.state.life.playTime / 3600, manaRate: g.rate('mana').toString(), aetherRate: g.rate('aether').toString() }
        stages.push(row); writeFileSync(`${out}/${label}-ward${lastWard}.txt`, serialize(g.state))
        console.log(`${label} chapter ${lastWard} ${row.hours.toFixed(3)}h wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
      }
      if (g.state.life.playTime < nextSample) return
      nextSample = g.state.life.playTime + 3600
      const row = { hours: g.state.life.playTime / 3600, ward: g.state.ward, resources: { ...g.state.res }, rates: g.produce,
        life: { ...g.state.life }, growth: Object.fromEntries(Object.entries(g.state.upgrades).filter(([id]) => id.startsWith('u.law.') || id.startsWith('u.crown.'))),
        album: g.state.album.map(e => ({ slot: e.slot, stage: e.stage, P: e.P })), research: [...g.state.research], researchLevels: { ...g.state.researchLv } }
      snapshots.push(row)
      writeFileSync(`${out}/${label}-checkpoint.txt`, serialize(g.state))
      writeFileSync(`${out}/${label}-progress.json`, JSON.stringify({ stages, snapshots, resets, actions, sourceHashes: hashes }))
      console.log(`${label} ${row.hours.toFixed(1)}h w${row.ward} mana/s=${g.rate('mana')} law=${JSON.stringify(row.growth)} album=${row.album.length} wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
    },
  }
  const result = runSim(options), g = result.game
  const chapters = stages.map((s, i) => ({ ...s, duration: (stages[i + 1]?.hours ?? g.state.life.playTime / 3600) - s.hours }))
  const waits = purchases.slice(1).map((p, i) => ({ seconds: p.t - purchases[i].t, after: purchases[i].id, before: p.id })).sort((a, b) => b.seconds - a.seconds)
  const report = { cohort, economyVersion: ECONOMY_VERSION, strategy, dt, maxHours, tuning, freshSave: !process.env.SIM_START,
    hours: g.state.life.playTime / 3600, ending: Boolean(g.state.flags.ending), termination: g.state.flags.ending ? 'graduated' : 'time_budget',
    wallSeconds: (Date.now() - started) / 1000, chapters, transitions, snapshots, resets, actions, operationCounts, purchases, growthPurchases, longestPurchaseWaits: waits.slice(0, 30), events: result.events,
    unavailableMechanisms: R.upgrades.all().filter(u => u.visible(g.state) && !g.state.upgrades[u.id]).map(u => ({ id: u.id, cost: g.upgradeCost(u.id).toString(), currency: u.currency })),
    sourceHashes: hashes, operationModel: 'Instant drawing economic simulation; actions count API decisions and bulk purchases, not measured human seconds.',
    final: { life: g.state.life, resources: g.state.res, upgrades: g.state.upgrades, album: g.state.album, rates: g.produce } }
  writeFileSync(`${out}/${label}.json`, JSON.stringify(report, null, 2))
  writeFileSync(`${out}/${label}-final.txt`, serialize(g.state))
  console.log(`DONE ${label} ending=${report.ending} hours=${report.hours.toFixed(3)} chapters=${chapters.map(c => c.duration.toFixed(2)).join('/')} wall=${report.wallSeconds.toFixed(1)}s`)
} finally { await server.close() }
