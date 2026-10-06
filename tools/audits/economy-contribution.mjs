/** Read-only attribution of archived reference investments under the current economy.
 * node tools/audits/economy-contribution.mjs [OUTPUT] [--strategy=ordinary|skilled|dense]
 * Does not advance time, purchase, discover, reset, or search new drawings.
 */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const output = resolve(process.argv[2] ?? 'docs/reviews/2026-10-06/economy-contribution')
const selected = process.argv.find(x => x.startsWith('--strategy='))?.split('=')[1]
const checkpoint = process.argv.find(x => x.startsWith('--checkpoint='))?.split('=')[1] ?? 'work6'
const emit = value => { if (!process.argv.includes('--quiet')) console.log(JSON.stringify(value)) }
if (selected && !['ordinary', 'skilled', 'dense'].includes(selected)) throw Error('Unknown reference strategy')
if (!['just-sub', 'chapter3-end', 'first-unity-funding', 'ward5', 'ward6', 'work6'].includes(checkpoint)) throw Error('Unknown checkpoint')
const archive = 'docs/reviews/2026-10-06/amplifier-efficiency-v9/after'
const sha = x => createHash('sha256').update(x).digest('hex')
const read = path => gunzipSync(readFileSync(path)).toString('utf8')
mkdirSync(output, { recursive: true })
const server = await createServer({ root: resolve('.'), configFile: false,
  cacheDir: 'F:/temp/codex/sigilwright-contribution-v10/vite', optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: {
    'break_eternity.js': fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/, 'break_eternity.esm.js'),
    fflate: fileURLToPath(import.meta.resolve('fflate')),
  } }, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })

const groups = ['economy', 'stars', 'amplifiers', 'subarrays', 'fields', 'inscriptions', 'ley']
const full = (1 << groups.length) - 1
const bit = id => 1 << groups.indexOf(id)
const on = (mask, id) => !!(mask & bit(id))
const popcount = n => n.toString(2).replaceAll('0', '').length
const choose = (n, k) => { let v = 1; for (let i = 1; i <= k; i++) v = v * (n - i + 1) / i; return v }
function shapley(values) {
  const n = groups.length, base = values[0], end = values[full], parts = {}
  for (let i = 0; i < n; i++) {
    let phi = 0
    for (let m = 0; m <= full; m++) if (!(m & (1 << i)))
      phi += (values[m | (1 << i)] - values[m]) / (n * choose(n - 1, popcount(m)))
    parts[groups[i]] = { decades: phi, percent: end ? phi / end * 100 : 0 }
  }
  const error = Math.abs(base + Object.values(parts).reduce((v, x) => v + x.decades, 0) - end)
  if (error > 1e-8) throw Error(`Shapley reconstruction differs: ${error}`)
  return { metric: 'log10(1 + rate / (1 resource per second))', baseline: { decades: base, percent: end ? base / end * 100 : 0 },
    parts, totalDecades: end, reconstructionError: error }
}
const toy = Array.from({ length: full + 1 }, (_, m) => 3 + groups.reduce((v, _, i) => v + (m & (1 << i) ? i + 1 : 0), 0))
const test = shapley(toy)
if (Object.values(test.parts).some((x, i) => Math.abs(x.decades - i - 1) > 1e-10)) throw Error('Additive attribution failed')

try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { default: Decimal } = await server.ssrLoadModule('break_eternity.js')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { EconomicSigils } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { analyzeLey } = await server.ssrLoadModule('/src/core/ley/ley.ts')
  const { modValue } = await server.ssrLoadModule('/src/core/stats/stats.ts')
  const { independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { ECONOMY_VERSION } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const asD = x => new Decimal(x ?? 0)
  const str = record => Object.fromEntries(Object.entries(record).map(([k, v]) => [k, v.toString()]))
  const error = (a, b) => asD(a).sub(b).abs().div(Decimal.max(asD(a).abs(), asD(b).abs(), '1e-300')).toNumber()
  const stars = new Set(R.stars.all().map(x => x.id))
  const economicStats = new Set(['output.mul', 'aether.mul', 'condense.mul', 'insight.mul', 'fusion.mul',
    'ampT.mul', 'k', 'ins.cap', 'ins.a', 'ins.p', 'ins.capRatio', 'stardust.mul', 'crown.mul', 'seal.mul',
    ...ELEMENTS.map(e => `${e}.mul`)])
  const variableMod = m => economicStats.has(m.stat) || m.stat.startsWith('tune.')
  const sourceGroup = source => {
    if (stars.has(source)) return 'stars'
    if (source.startsWith('ward.')) return 'chapter'
    if (source.startsWith('album')) return 'works'
    if (source === 'milestone.unity') return 'unityMilestone'
    if (R.upgrades.has(source)) {
      const group = R.upgrades.get(source).group
      return group === 'crown' ? 'crownInvestments' : group === 'law' || group === 'rewrite' ? 'sealInvestments' : 'ordinaryInvestments'
    }
    if (source.startsWith('milestone.u.') || source.startsWith('milestone.f.')) return 'ordinaryInvestments'
    if (R.trials.has(source)) return 'trials'
    if (R.named.has(source)) return 'named'
    if (R.research.has(source) || source === 'workshop.progression') return 'research'
    return 'other'
  }
  function ledger(mods, stats) {
    const statNames = ['output.mul', 'fire.mul', 'condense.mul', 'insight.mul', 'aether.mul', 'ampT.mul',
      'stardust.mul', 'crown.mul', 'seal.mul']
    return Object.fromEntries(statNames.map(id => {
      const sources = {}, nonMultiplicative = []
      let running = new Decimal(R.stats.get(id)?.base ?? 1)
      const order = { set: 0, add: 1, mul: 2, pow: 3 }
      for (const m of mods.filter(m => m.stat === id).sort((a, b) => order[a.op] - order[b.op])) {
        const amount = modValue(m)
        if (m.op === 'pow') throw Error(`Power modifier requires another attribution convention: ${id}`)
        const after = m.op === 'set' ? amount : m.op === 'add' ? running.add(amount) : running.mul(amount)
        if (!running.gt(0) || !after.gt(0)) throw Error(`Cannot allocate nonpositive multiplier: ${id}`)
        const value = after.div(running)
        if (m.op !== 'mul') nonMultiplicative.push({ ...m, value: String(m.value), equivalentFactor: value.toString() })
        running = after
        const group = sourceGroup(m.source), entry = sources[group] ?? { factor: new Decimal(1), decades: 0, receipts: [] }
        entry.factor = entry.factor.mul(value); entry.decades += value.log10().toNumber()
        entry.receipts.push({ source: m.source, op: m.op, factor: value.toString(), decades: value.log10().toNumber() }); sources[group] = entry
      }
      const direct = Object.fromEntries(Object.entries(sources).map(([k, v]) => [k, { ...v, factor: v.factor.toString() }]))
      const product = Object.values(sources).reduce((v, s) => v.mul(s.factor), new Decimal(R.stats.get(id)?.base ?? 1))
      if (error(product, stats.getD(id)) > 1e-10) throw Error(`Stat product differs: ${id}`)
      return [id, { value: stats.getD(id).toString(), decades: stats.getD(id).log10().toNumber(), sources: direct, nonMultiplicative }]
    }))
  }
  function historical(route) {
    const delivered = {}, time = {}, chapter = {}, funds = route.events.filter(e => e.kind === 'fund')
    for (const f of funds) {
      delivered[f.currency] = (delivered[f.currency] ?? new Decimal(0)).add(asD(f.rate).mul(f.advanced))
      time[f.currency] = (time[f.currency] ?? 0) + f.advanced
      chapter[f.ward] = (chapter[f.ward] ?? 0) + f.advanced
    }
    const duration = Object.values(time).reduce((a, b) => a + b, 0)
    if (Math.abs(duration - route.elapsed) > 1e-6) throw Error('Funding clock differs from elapsed time')
    const prefix = JSON.parse(read(join(archive, route.strategyName, 'prefix.json.gz')))
    const manaCheck = asD(delivered.mana).add(prefix.final.life.manaTotal)
    const lifetime = route.final.life
    return { economyVersion: route.economyVersion, source: route.source, totalHours: route.totalPlayTime / 3600,
      continuationSeconds: duration, currencyFundingSeconds: time,
      currencyFundingPercent: Object.fromEntries(Object.entries(time).map(([k, v]) => [k, v / duration * 100])), chapterFundingSeconds: chapter,
      lifetime: { mana: lifetime.manaTotal, stardust: lifetime.stardustTotal, crown: lifetime.crownTotal, seal: lifetime.sealTotal },
      targetedDeliveredIIItoVI: str(delivered), manaLedgerRelativeError: error(manaCheck, lifetime.manaTotal),
      resets: { reforge: lifetime.reforges, ascend: lifetime.ascensions, unity: lifetime.unities },
      note: 'Historical v9 full trajectory; targeted delivery integrates only the recorded primary currency. Insight/aether have no lifetime ledger. No allocation of historical coins to terminal marginal rates.' }
  }
  function combineLedger(book, weights) {
    const sources = {}, receipts = []
    for (const [stat, weight] of Object.entries(weights)) {
      for (const [group, part] of Object.entries(book[stat].sources)) {
        sources[group] = (sources[group] ?? 0) + part.decades * weight
        receipts.push(...part.receipts.map(r => ({ ...r, stat, weight, weightedDecades: r.decades * weight })))
      }
    }
    const total = Object.entries(weights).reduce((v, [stat, w]) => v + book[stat].decades * w, 0)
    return { weights, totalDecades: total, factor: Decimal.pow(10, total).toString(),
      sources: Object.fromEntries(Object.entries(sources).map(([k, decades]) => [k, { decades,
        factor: Decimal.pow(10, decades).toString(), percent: decades / total * 100 }])), receipts }
  }
  const report = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), economyVersion: ECONOMY_VERSION, checkpoint,
    groups, boundary: 'Archived paid investments and actual used drawings, migrated then evaluated under current source. Abilities, mastery, precision, slots and drawing budgets stay fixed. No fresh campaign replay; no new drawings. Terminal currency configurations reuse the route controller and search only generator/amplifier allocation.',
    method: 'Exact 128-coalition Shapley of log10(1+rate). Subarray removal substitutes a reachable atomic source, or a depth-zero local fallback if no acyclic leaf exists. Stars/economy masks remove economic/tuning effects, preserving ability budgets. Field mask disables global-phase geometric rules. Inscription mask strips all rings in the reference program. Ley mask removes both generator boost and amplifier lens.',
    checks: { additiveToy: true }, routes: [] }
  for (const strategy of selected ? [selected] : ['ordinary', 'skilled', 'dense']) {
    const start = performance.now(), path = join(archive, strategy, `${checkpoint}.txt.gz`), text = read(path),
      trajectoryPath = join(archive, strategy, 'result.json.gz'), trajectoryText = read(trajectoryPath),
      prefixPath = join(archive, strategy, 'prefix.json.gz'), trajectory = JSON.parse(trajectoryText)
    const g = new Game(deserialize(text)), s = g.state, frozenMods = g.modifiers(), economicLedger = ledger(frozenMods, g.stats)
    const resourceGuard = JSON.stringify(str(s.res)), lifeGuard = JSON.stringify(s.life)
    const sourceIds = trajectory.events.filter(e => e.kind === 'drawing-change' && e.t <= s.life.playTime
      && Object.values(e.sources).every(id => id in s.designs)).at(-1)?.sources
    if (!sourceIds) throw Error('Missing actually selected production sources')
    const amp = s.blueprint.nodes.find(n => n.type === 'sigil' && n.design && g.productionShape(n.design)?.kind === 'amplifier')?.design
    if (!amp) throw Error('Missing actually installed amplifier')
    const docs = s.designs, stripped = Object.fromEntries(Object.entries(docs).map(([id, d]) => [id, { ...d, doc: { ...d.doc, ins: undefined } }]))
    let mask = full, cutImports = false
    const engines = new Map(), geometryMask = bit('economy') | bit('stars') | bit('fields') | bit('inscriptions')
    const originalNodeEnv = g.nodeEnv.bind(g)
    g.modifiers = () => frozenMods.filter(m => !variableMod(m) || on(mask, stars.has(m.source) ? 'stars' : 'economy'))
    const engine = () => {
      const key = mask & geometryMask
      if (!engines.has(key)) {
        const ctx = { ...g.ctx() }, ruleState = ctx.ruleState
        if (!on(mask, 'fields')) ctx.ruleState = id => R.rules.get(id)?.phase === 'global' ? 'unknown' : ruleState(id)
        engines.set(key, { ctx, engine: new EconomicSigils(on(mask, 'inscriptions') ? docs : stripped, ctx,
          g.economicSubDepth(), g.stats.get('sub.cycles') >= 1, g.subTransfer()) })
      }
      return engines.get(key)
    }
    const leafIds = {}
    for (const [kind, root] of Object.entries(sourceIds)) {
      const reachable = [], seen = new Set(), visit = id => {
        if (seen.has(id) || !docs[id]) return
        seen.add(id)
        const children = [...new Set(docs[id].doc.shapes.filter(x => !x.guide && x.prim === 'sub').map(x => `d${x.p.did}`))]
        if (!children.length) reachable.push(id)
        children.forEach(visit)
      }
      visit(root)
      const { engine: e, ctx } = engine(), atomic = reachable.map(id => ({ id, value: e.evaluate(id)?.economy.output[kind] ?? new Decimal(0) }))
        .sort((a, b) => b.value.cmp(a.value))
      if (atomic[0]) leafIds[root] = atomic[0].id
      else {
        const id = `${root}-local`, doc = { ...docs[root].doc, shapes: docs[root].doc.shapes.map(x => x.prim === 'sub'
          ? { ...x, prim: 'circle', p: { cx: x.p.cx, cy: x.p.cy, r: x.p.r }, bind: undefined } : x) }
        docs[id] = { ...docs[root], doc }; stripped[id] = { ...docs[id], doc: { ...doc, ins: undefined } }
        leafIds[root] = id
        if (!new EconomicSigils(docs, ctx, 0, false).evaluate(id)) throw Error('Missing local fallback')
      }
    }
    function localEconomy(a, ctx) {
      const settle = capacity => {
        const output = Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(0)])), values = new Map(),
          eta = a.load > capacity && a.load > 0 ? (capacity / a.load) ** 2 : 1
        for (const c of a.cores) if (c.core.kind !== 'sub') {
          const value = c.value * (a.factors?.global ?? 1) * eta
          values.set(c.core.id, value); output[c.core.element] = output[c.core.element].add(value)
        }
        for (const r of R.rules.all()) if (r.phase === 'derive' && (r.tier ?? 1) <= s.ward && ctx.ruleState(r.id) === 'mastered')
          for (const hit of r.derive?.(a.features, ctx, values) ?? []) for (const [e, v] of Object.entries(hit.produce ?? {})) output[e] = output[e].add(v ?? 0)
        return output
      }
      const raw = settle(ctx.capacity), output = a.ins ? settle(a.capacity) : raw
      if (a.ins) for (const h of a.ins.houses) {
        const target = R.houses.get(h.house)?.target
        if (h.applies && target?.kind === 'element') for (const e of target.elements) output[e] = output[e].mul(h.eff)
      }
      return { output, total: ELEMENTS.reduce((v, e) => v.add(output[e]), new Decimal(0)),
        geometricFour: ELEMENTS.filter(e => e !== 'aether').reduce((v, e) => v.add(raw[e]), new Decimal(0)) }
    }
    const localCache = new Map()
    const shape = id => {
      const actual = !on(mask, 'subarrays') && leafIds[id] ? leafIds[id] : id
      const { engine: e, ctx } = engine(), body = e.evaluate(actual)
      if (!body) return
      let economy = body.economy
      if (cutImports && id in leafIds) {
        const key = `${mask & geometryMask}:${actual}`
        if (!localCache.has(key)) localCache.set(key, localEconomy(body.analysis, ctx))
        economy = localCache.get(key)
      }
      return { ...body.analysis, quality: 0, economy }
    }
    // Ley evaluation is pure here; Game.ley() normally also grants discovery rewards.
    g.ley = () => {
      if (!g._ley) g._ley = analyzeLey(g.leyPoints(), s.ley.lines, g.leyCtx(), R.leyRules.all(), R.leyNamed.all())
      const ley = g._ley
      return on(mask, 'ley') ? ley : { ...ley, mean: 1, mul: Object.fromEntries(Object.keys(ley.mul).map(id => [id, 1])) }
    }
    // Check the economic program against the standard, unmodified generator evaluation first.
    const originalShape = g.productionShape.bind(g)
    for (const id of [...Object.values(sourceIds), amp, ...Object.values(leafIds)]) {
      const actual = originalShape(id), derived = shape(id)
      if (!actual || !derived || actual.kind !== derived.kind) throw Error(`Geometry kind differs: ${id}`)
      for (const e of ELEMENTS) if (error(actual.economy?.output[e] ?? actual.output[e], derived.economy.output[e]) > 1e-10) throw Error(`Economic program differs: ${id}/${e}`)
      if (error(actual.m, derived.m) > 1e-10 || error(actual.T, derived.T) > 1e-10) throw Error(`Amplifier geometry differs: ${id}`)
    }
    g.productionShape = shape
    g.nodeEnv = node => {
      const env = originalNodeEnv(node)
      if (!on(mask, 'amplifiers') && env.analysis?.kind === 'amplifier') env.analysis = { ...env.analysis, m: 1, T: 0 }
      return env
    }
    const slots = g.slotsMax(), configurations = {}, rateMemo = new Map()
    function configure(currency, count, amps = true) {
      const nodes = [], links = [], active = []
      const add = (id, type, design) => { nodes.push({ id, type, design, x: nodes.length * 160, y: 0,
        ...(type === 'sigil' ? { cfg: { combined: 1 } } : {}) }); if (type === 'sigil') active.push(id) }
      const wire = (a, b) => links.push({ id: `l${links.length}`, from: a, fromPort: 'out', to: b, toPort: 'in' })
      for (let i = 0; i < count; i++) add(`s${i}`, 'sigil', sourceIds[currency === 'aether' ? 'aether' : 'fire'])
      let tail = 's0'
      if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
      const ampCount = amps ? Math.min(slots - count, Math.floor(g.stats.get('amp.chain'))) : 0
      for (let i = count; i < count + ampCount; i++) { const next = `amp${i}`; add(next, 'sigil', amp); wire(tail, next); tail = next }
      if (currency !== 'aether') { add('sink', currency === 'mana' ? 'condenser' : 'altar'); wire(tail, 'sink') }
      s.blueprint = { nodes, links }
      s.ley = { pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])),
        lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] }
      g.invalidate('stats')
      return { generators: count, amplifiers: ampCount }
    }
    function rate(currency, count, withAmps = true) {
      const key = `${mask}:${currency}:${count}:${withAmps}:${cutImports}`
      if (!rateMemo.has(key)) { configure(currency, count, withAmps); rateMemo.set(key, g.rate(currency)) }
      return rateMemo.get(key)
    }
    function best(currency, withAmps = true) {
      let winner = { generators: 1, rate: new Decimal(-1) }
      for (let count = 1; count <= slots; count++) { const r = rate(currency, count, withAmps); if (r.gt(winner.rate)) winner = { generators: count, rate: r } }
      return { ...winner, amplifiers: withAmps ? Math.min(slots - winner.generators, Math.floor(g.stats.get('amp.chain'))) : 0 }
    }
    for (const currency of ['mana', 'insight', 'aether']) configurations[currency] = best(currency)
    const currentRates = {}, coalitions = {}, validation = {}, margins = {}, sourceVectors = {}
    for (const currency of ['mana', 'insight', 'aether']) {
      const plan = configurations[currency]
      configure(currency, plan.generators)
      const check = independentProduction(g)[currency] ?? new Decimal(0)
      if (error(check, plan.rate) > 1e-8) throw Error(`Independent delivery differs: ${strategy}/${currency}`)
      validation[currency] = error(check, plan.rate)
      const values = [], rates = []
      for (let m = 0; m <= full; m++) {
        mask = m
        const r = rate(currency, plan.generators)
        if (r.isNan() || !r.isFinite() || r.lt(0)) throw Error(`Invalid delivery: ${strategy}/${currency}/${mask}`)
        rates[m] = r.toString(); values[m] = r.add(1).log10().toNumber()
      }
      mask = full
      currentRates[currency] = plan.rate.toString()
      const marginal = Object.fromEntries(groups.map(id => {
        const without = asD(rates[full ^ bit(id)]), ratio = plan.rate.div(without)
        return [id, { withoutRate: without.toString(), factor: ratio.toString(), decades: ratio.log10().toNumber(),
          remainingPercent: without.div(plan.rate).mul(100).toString(), lossPercent: new Decimal(1).sub(without.div(plan.rate)).mul(100).toString() }]
      }))
      const without = best(currency, false), root = sourceIds[currency === 'aether' ? 'aether' : 'fire'], body = engine().engine.evaluate(root),
        local = localEconomy(body.analysis, engine().ctx)
      const channels = Object.fromEntries(ELEMENTS.filter(e => body.economy.output[e].gt(0)).map(e => [e, {
        all: body.economy.output[e].toString(), local: local.output[e].toString(),
        imported: body.economy.output[e].sub(local.output[e]).toString(), localPercent: local.output[e].div(body.economy.output[e]).mul(100).toString(),
        importedPercent: body.economy.output[e].sub(local.output[e]).div(body.economy.output[e]).mul(100).toString(),
      }]))
      if (Object.values(channels).some(x => asD(x.imported).lt(0))) throw Error('Local/imported decomposition negative')
      cutImports = true
      const localOnly = rate(currency, plan.generators)
      cutImports = false
      margins[currency] = { ...marginal,
        amplifierOpportunityCost: { withoutRate: without.rate.toString(), generators: without.generators, amplifiers: 0,
          factor: plan.rate.div(without.rate).toString(), decades: plan.rate.div(without.rate).log10().toNumber() },
        cutImportedEnergy: { withoutRate: localOnly.toString(), factor: plan.rate.div(localOnly).toString(),
          remainingPercent: localOnly.div(plan.rate).mul(100).toString() } }
      sourceVectors[currency] = { root, atomic: leafIds[root], channels }
      coalitions[currency] = { attribution: shapley(values), rates }
      emit({ strategy, currency, plan: { generators: plan.generators, amplifiers: plan.amplifiers }, rate: plan.rate.toString(),
        shares: { basic: coalitions[currency].attribution.baseline.percent, ...Object.fromEntries(Object.entries(coalitions[currency].attribution.parts).map(([id, v]) => [id, v.percent])) },
        netAmp: margins[currency].amplifierOpportunityCost.factor })
    }
    if (JSON.stringify(str(s.res)) !== resourceGuard || JSON.stringify(s.life) !== lifeGuard) throw Error('Static audit changed resources or clock')
    mask = full
    configure('mana', configurations.mana.generators)
    const resetFactor = g.crystallizationFactor(), resetLedger = combineLedger(economicLedger,
      { 'stardust.mul': 1, 'crown.mul': 2, 'seal.mul': 8 / 3 })
    const currencyLedger = {
      mana: combineLedger(economicLedger, { 'output.mul': 1, 'fire.mul': 1, 'condense.mul': 1 }),
      insight: combineLedger(economicLedger, { 'output.mul': 1, 'fire.mul': 1, 'insight.mul': 1 }),
      aether: combineLedger(economicLedger, { 'aether.mul': 1 }),
    }
    resetLedger.geometricFactor = resetFactor
    resetLedger.geometricDecades = Math.log10(resetFactor)
    resetLedger.withGeometryFactor = asD(resetLedger.factor).mul(resetFactor).toString()
    if (JSON.stringify(str(s.res)) !== resourceGuard || JSON.stringify(s.life) !== lifeGuard) throw Error('Reset ledger calculation changed source resources or clock')
    const row = { strategy, checkpoint, checkpointHours: s.life.playTime / 3600,
      input: { path, sha256: sha(text), rawEconomyVersion: JSON.parse(text).economyVersion,
        trajectoryPath, trajectorySHA256: sha(trajectoryText), prefixPath, prefixSHA256: sha(read(prefixPath)) },
      resourcesAndClockUnchanged: true, slots, capacity: g.stats.get('capacity'), sources: sourceIds, amplifier: amp,
      configurations: Object.fromEntries(Object.entries(configurations).map(([k, v]) => [k, { ...v, rate: v.rate.toString() }])),
      currentRates, currentStatLedger: economicLedger, directCurrencyLedger: currencyLedger, resetLedger,
      marginal: margins, sourceVectors, coalitions, independentErrors: validation,
      historical: historical(trajectory), wallSeconds: (performance.now() - start) / 1000 }
    report.routes.push(row)
    writeFileSync(join(output, `${strategy}.json.gz`), gzipSync(JSON.stringify(row, null, 2) + '\n'))
    emit({ strategy, complete: true, wallSeconds: row.wallSeconds })
  }
  const paths = execFileSync('git', ['ls-files', 'src/core', 'src/content', 'tools/audits/manual-economy-model.ts'], { encoding: 'utf8' }).trim().split(/\r?\n/)
  paths.push('tools/audits/economy-contribution.mjs')
  report.sourceSHA256 = Object.fromEntries(paths.map(p => [p, sha(readFileSync(p))]))
  writeFileSync(join(output, 'result.json.gz'), gzipSync(JSON.stringify(report, null, 2) + '\n'))
} finally { await server.close() }
