/** Frozen-state attribution for the first two chapters, without changing balance.
 * node tools/audits/early-economy-v6.mjs PREFIX_DIRECTORY OUTPUT_DIRECTORY */
import { createServer } from 'vite'
import Decimal from 'break_eternity.js'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { gzipSync, gunzipSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'

const [input, output] = process.argv.slice(2).map(p => resolve(p))
if (!input || !output) throw Error('Expected prefix directory and output directory')
const raw = readFileSync(`${input}/current.json`), run = JSON.parse(raw)
assert.equal(run.freshSave, true)
assert.equal(run.termination, 'stage_stop')
assert.equal(run.tuning, null)
assert.equal(run.priceMap, null)
assert.equal(run.priceDesign, false)
for (const [file, hash] of Object.entries(run.sourceHashes))
  assert.equal(createHash('sha256').update(readFileSync(file)).digest('hex'), hash, `Source drift: ${file}`)
const previousPath = 'docs/reviews/2026-10-05/subarray-curve-v6/data/ordinary-prefix.json.gz'
const previous = JSON.parse(gunzipSync(readFileSync(previousPath)))
const server = await createServer({ configFile: false,
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { curveCost, sumCosts } = await server.ssrLoadModule('/src/core/economy/cost.ts')
  const checkpoints = [], checkpointFiles = []
  for (const name of ['before-ward2', 'ward2-restored-entry', 'ward2-middle', 'ward2-late', 'before-ward3']) {
    const bytes = readFileSync(`${input}/current-${name}.txt`), saved = bytes.toString('utf8')
    checkpointFiles.push([name, bytes])
    const g = new Game(deserialize(saved))
    const rates = game => Object.fromEntries(['mana', 'insight'].map(id => [id, game.rate(id)]))
    const current = rates(g), effects = {}
    const compare = (id, change) => {
      const probe = new Game(deserialize(saved)); change(probe); probe.invalidate()
      const alternative = rates(probe)
      effects[id] = { alternative, ratio: Object.fromEntries(Object.keys(current).map(k =>
        [k, alternative[k].gt(0) ? current[k].div(alternative[k]) : null])) }
    }
    compare('amplifiersBypassed', probe => {
      const env = probe.nodeEnv.bind(probe)
      probe.nodeEnv = n => { const e = env(n)
        if (e.analysis?.kind === 'amplifier') e.analysis = { ...e.analysis, m: 1 }
        return e }
    })
    for (const [label, excluded] of [
      ['crownProductionRemoved', ['u.crown.force']],
      ['trialRewardsRemoved', R.trials.all().map(t => t.id)],
      ['forgeProductionRemoved', ['f.fire', 'milestone.f.fire']],
    ]) compare(label, probe => {
      const mods = probe.modifiers.bind(probe)
      probe.modifiers = () => mods().filter(m => !excluded.includes(m.source))
    })
    const amps = []
    for (const n of g.state.blueprint.nodes.filter(n => n.design)) {
      const a = g.productionShape(n.design), f = g.flow.nodes.get(n.id)
      if (a.kind !== 'amplifier' || !f?.active) continue
      const total = streams => Object.values(streams).reduce((sum, flow) => sum.add(g.flowTotalD(flow)), new Decimal(0))
      const incoming = total(f.input), outgoing = total(f.out)
      const capacity = g.stats.getD('ampT.mul').mul(g.stats.getD('output.mul')).mul(a.T)
      // No follow transport exists before chapter IV. Independently check each
      // actual chain link against the scalar ordinary-resource equation.
      assert.equal(g.stats.get('amp.follow'), 0)
      const predicted = incoming.add(incoming.min(capacity).mul(a.m - 1))
      assert(predicted.sub(outgoing).abs().div(outgoing.max(1)).lt('1e-10'))
      amps.push({ id: n.id, name: g.state.designs[n.design].name, m: a.m, capacity,
        incoming, outgoing, effectiveMultiplier: outgoing.div(incoming.max('1e-300')) })
    }
    checkpoints.push({ name, seconds: g.state.life.playTime, ward: g.state.ward, rates: current,
      capacity: g.stats.get('capacity'), slots: g.slotsMax(), amps, effects,
      wardRequirements: g.wardRequirements(), bestGeneratorP: g.bestDesignP('generator'),
      upgrades: g.state.upgrades, researchLevels: g.state.researchLv,
      multipliers: Object.fromEntries(['output.mul', 'ampT.mul', 'insight.mul', 'condense.mul', 'stardust.mul', 'crown.mul']
        .map(stat => [stat, g.stats.result(stat)])) })
  }
  const courses = Array.from({ length: 8 }, (_, i) => {
    const id = `r.course.2.${i + 1}`, p = run.purchases.filter(p => p.method === 'research' && p.id === id)
    const cashSeconds = p.map(p => new Decimal(p.cost.insight).div(p.rate).toNumber())
    const def = R.research.must(id), totalCost = sumCosts(l => curveCost(def.costCurves.insight, l), 0, def.levels)
    return { id, levels: p.length, first: p[0].t, last: p.at(-1).t, totalCost,
      minimumCashSeconds: Math.min(...cashSeconds), maximumCashSeconds: Math.max(...cashSeconds),
      firstPrice: p[0].cost.insight, lastPrice: p.at(-1).cost.insight, firstRate: p[0].rate, lastRate: p.at(-1).rate }
  })
  const ward2Bytes = readFileSync(`${input}/current-ward2.txt`)
  const ward2 = deserialize(ward2Bytes.toString('utf8'))
  checkpointFiles.push(['ward2', ward2Bytes])
  const entry = deserialize(checkpointFiles.find(([name]) => name === 'ward2-restored-entry')[1].toString('utf8'))
  const allSecondChartCost = R.stars.all().filter(s => s.sky === 'II').reduce((sum, s) => sum.add(s.cost), new Decimal(0))
  const crown = R.upgrades.must('u.crown.force')
  const summary = { commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    previousPath, previous: { hours: previous.hours, transitions: previous.transitions, resets: previous.resets },
    current: { hours: run.hours, wallSeconds: run.wallSeconds, transitions: run.transitions,
      resets: run.resets, operationCounts: run.operationCounts }, courses, checkpoints,
    earlyRewards: { interval: [ward2.life.playTime, entry.life.playTime],
      stardustGained: entry.life.stardustTotal.sub(ward2.life.stardustTotal),
      intervalResetCount: run.resets.filter(r => r.t > ward2.life.playTime && r.t <= entry.life.playTime).length,
      allSecondChartCost, firstFiveCrownForceCost: sumCosts(l => curveCost(crown.costCurve, l), 0, 5) },
    scope: 'Fresh ordinary-labelled expert controller stopped at ward III. Frozen ablations preserve the exact paid state and routing; these rate ratios are not whole-chapter speed ratios. No game parameters or player saves are changed.' }
  mkdirSync(output, { recursive: true })
  writeFileSync(`${output}/metrics.json`, JSON.stringify(summary, null, 2) + '\n')
  writeFileSync(`${output}/current.json.gz`, gzipSync(raw))
  for (const [name, bytes] of checkpointFiles) writeFileSync(`${output}/${name}.txt.gz`, gzipSync(bytes))
  console.log(JSON.stringify({ courses, checkpoints: checkpoints.map(({ name, seconds, rates, capacity, slots, amps, effects }) =>
    ({ name, seconds, rates, capacity, slots, amplifier: amps[0], count: amps.length, effects })) }, null, 2))
} finally { await server.close() }
