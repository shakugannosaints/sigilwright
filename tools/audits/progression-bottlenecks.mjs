/** Static bottleneck refresh; no purchases, ticks, discovery, or new drawing search.
 * node tools/audits/progression-bottlenecks.mjs OUTPUT [--queue-probe=ACTUAL_SAVE]
 * Historical funding events remain historical. Migrated paid checkpoints only
 * establish whether their delivery and fixed bills changed in current source.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const output = resolve(process.argv[2])
const queueProbe = process.argv.find(arg => arg.startsWith('--queue-probe='))?.slice('--queue-probe='.length)
mkdirSync(output, { recursive: true })
const archive = 'docs/reviews/2026-10-06/amplifier-efficiency-v9/after'
const previous = 'docs/reviews/2026-10-06/economy-contribution'
const read = path => JSON.parse(gunzipSync(readFileSync(path)).toString('utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const server = await createServer({ root: resolve('.'), configFile: false,
  cacheDir: 'F:/temp/codex/sigilwright-current-bottlenecks-20261006/vite',
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: {
    'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
    fflate: fileURLToPath(import.meta.resolve('fflate')),
  } }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })

try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const { default: Decimal } = await server.ssrLoadModule('break_eternity.js')
  const { independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const files = execFileSync('git', ['ls-files', 'src/core', 'src/content'], { encoding: 'utf8' }).trim().split(/\r?\n/)
  const report = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    economyVersion: ECONOMY_VERSION,
    sourceSHA256: Object.fromEntries(files.map(path => [path, sha(readFileSync(path))])),
    boundary: 'Current official solver, migrated paid v9 states, actual archived drawings. No fresh III-VI campaign. Old funding durations are not replaced by checkpoint rate ratios. No wallet changes or discovery; only isolated blueprint allocation is changed.',
    checks: { checkpoints: 0, configurations: 0, maxIndependentRelativeError: 0, walletsAndClockUnchanged: true },
    routes: [] }
  const relative = (actual, expected) => actual.div(new Decimal(String(expected))).sub(1).abs().toNumber()
  for (const strategy of ['ordinary', 'skilled', 'dense']) {
    const route = read(join(archive, strategy, 'result.json.gz'))
    const row = { strategy, historicalEconomyVersion: route.economyVersion, chapters: [], checkpoints: [] }
    for (const ward of [3, 4, 5, 6]) {
      const funds = route.events.filter(e => e.kind === 'fund' && e.ward === ward && e.label !== 'restore')
      const seconds = Object.fromEntries([...new Set(funds.map(e => e.currency))]
        .map(currency => [currency, funds.filter(e => e.currency === currency).reduce((sum, e) => sum + e.advanced, 0)]))
      const total = Object.values(seconds).reduce((a, b) => a + b, 0)
      const byLabel = new Map()
      for (const fund of funds) {
        const key = `${fund.label}/${fund.currency}`
        const old = byLabel.get(key)
        if (!old || old.seconds < fund.seconds) byLabel.set(key, fund)
      }
      const longest = [...byLabel.values()].sort((a, b) => b.seconds - a.seconds).slice(0, 4).map(f => {
        const research = R.research.get(f.label)
        const cost = research?.cost ?? (/^work\.\d$/.test(f.label) ? BAL.v9.commissions[Number(f.label.slice(5))] : undefined)
        return { id: f.label, nameKey: research?.nameKey, currency: f.currency, historicalSeconds: f.seconds,
          historicalRate: f.rate, currentFixedCost: cost?.[f.currency]?.toString(),
          historicalFixedCost: route.costs[f.label]?.[f.currency] }
      })
      row.chapters.push({ ward, historicalFundingSeconds: seconds,
        historicalFundingPercent: Object.fromEntries(Object.entries(seconds).map(([currency, time]) => [currency, time / total * 100])),
        longest })
    }
    for (const checkpoint of ['just-sub', 'chapter3-end', 'first-unity-funding', 'ward5', 'ward6', 'work6']) {
      const prior = read(join(previous, checkpoint === 'work6' ? '' : checkpoint, `${strategy}.json.gz`))
      const input = join(archive, strategy, `${checkpoint}.txt.gz`), bytes = readFileSync(input)
      const g = new Game(deserialize(gunzipSync(bytes).toString('utf8'))), s = g.state
      const guard = JSON.stringify({ res: s.res, life: s.life, research: s.research, researchLv: s.researchLv, flags: s.flags })
      // Game.ley normally settles first discoveries; keep this audit pure.
      g.ley = () => g._ley ??= analyzeLey(g.leyPoints(), s.ley.lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
      const rates = {}, comparison = {}, validation = {}
      for (const currency of ['mana', 'insight', 'aether']) {
        const count = prior.configurations[currency].generators, nodes = [], links = [], active = []
        const add = (id, type, design) => { nodes.push({ id, type, design, x: nodes.length * 160, y: 0,
          ...(type === 'sigil' ? { cfg: { combined: 1 } } : {}) }); if (type === 'sigil') active.push(id) }
        const wire = (from, to) => links.push({ id: `l${links.length}`, from, fromPort: 'out', to, toPort: 'in' })
        for (let i = 0; i < count; i++) add(`s${i}`, 'sigil', prior.sources[currency === 'aether' ? 'aether' : 'fire'])
        let tail = 's0'
        if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
        const amps = Math.min(g.slotsMax() - count, Math.floor(g.stats.get('amp.chain')))
        for (let i = 0; i < amps; i++) { const next = `amp${i}`; add(next, 'sigil', prior.amplifier); wire(tail, next); tail = next }
        if (currency !== 'aether') { add('sink', currency === 'mana' ? 'condenser' : 'altar'); wire(tail, 'sink') }
        s.blueprint = { nodes, links }
        s.ley = { pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])),
          lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] }
        g.invalidate('stats')
        const rate = g.rate(currency)
        if (rate.isNan() || !rate.isFinite() || !rate.gt(0)) throw Error(`Invalid rate ${strategy}/${checkpoint}/${currency}`)
        rates[currency] = rate.toString()
        comparison[currency] = rate.div(new Decimal(prior.currentRates[currency])).toString()
        const independent = independentProduction(g)[currency]
        validation[currency] = relative(rate, independent)
        if (validation[currency] > 1e-9) throw Error('Independent delivery differs')
        report.checks.maxIndependentRelativeError = Math.max(report.checks.maxIndependentRelativeError, validation[currency])
        report.checks.configurations++
      }
      if (guard !== JSON.stringify({ res: s.res, life: s.life, research: s.research, researchLv: s.researchLv, flags: s.flags })) throw Error('Audit mutated acquired state')
      // Exercise serialization without using it as a claim about new-save pacing.
      const again = deserialize(serialize(s))
      if (again.life.playTime !== s.life.playTime) throw Error('Save clock differs')
      row.checkpoints.push({ checkpoint, input, inputSHA256: sha(bytes), historicalPlayTime: s.life.playTime,
        currentRates: rates, factorAgainstPreviousStaticAudit: comparison, independentRelativeErrors: validation })
      report.checks.checkpoints++
      console.log(JSON.stringify({ strategy, checkpoint, factors: comparison }))
    }
    report.routes.push(row)
  }
  if (queueProbe) {
    const bytes = readFileSync(queueProbe), g = new Game(deserialize(gunzipSync(bytes).toString('utf8'))), s = g.state
    g.ley = () => g._ley ??= analyzeLey(g.leyPoints(), s.ley.lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
    const target = 'r.ins2', candidate = 'r.d.sub', cost = g.researchCost(candidate), plan = g.researchBulk(candidate)
    s.automation.queue = []; s.automation.target = ''; s.pin = undefined
    const withoutQueue = g.canAutomatePurchase(cost, candidate), before = g.rate('aether')
    s.automation.queue = [{ kind: 'research', id: target }]
    const withQueue = g.canAutomatePurchase(cost, candidate), wallet = Object.fromEntries(Object.entries(s.res).map(([id, value]) => [id, value.toString()]))
    const purchased = g.researchN(candidate, plan.levels), after = g.rate('aether')
    report.automationProbe = { input: resolve(queueProbe), inputSHA256: sha(bytes), target, candidate,
      targetReady: g.researchReady(target), targetCost: g.researchCost(target), candidateBatchCost: plan.cost,
      availableWallet: wallet, automaticAllowedWithoutQueue: withoutQueue, automaticAllowedWithQueue: withQueue,
      manuallyPurchasedLevels: purchased, aetherBefore: before.toString(), aetherAfter: after.toString(),
      deliveryFactor: after.div(before).toString(), boundary: 'Actual earned checkpoint. Queue changes and manual payment occur only in an isolated copy; no time or grants. This is one reproduced research-protection case, not an automated-flow campaign.' }
    if (!withoutQueue || withQueue || !purchased || after.lte(before)) throw Error('Research protection probe did not reproduce')
    console.log(JSON.stringify(report.automationProbe))
  }
  writeFileSync(join(output, 'static.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(JSON.stringify(report.checks))
} finally { await server.close() }
