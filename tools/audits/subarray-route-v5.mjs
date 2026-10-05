/** Bounded III–VI route and offline fixed-price worksheet. Not a fresh campaign.
 * node tools/audits/subarray-route-v5.mjs OUTPUT [--compile] [--extreme]
 * Compilation uses one ordinary entry fixture, never the live player's rate. */
import { createServer } from 'vite'
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'
const out = resolve(process.argv[2]), compile = process.argv.includes('--compile'), extreme = process.argv.includes('--extreme')
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const input = 'docs/reviews/2026-10-04/economy-v3/j-fixed-ii-check/data/v3-j-fixed-ii-check-ward3.txt.gz'
const report = { source: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), input,
  inputSHA256: createHash('sha256').update(readFileSync(input)).digest('hex'), compile, extreme, costs: {}, events: [], checkpoints: [],
  boundary: 'III entrance counterfactual: preserves paid chapter I–II investments, charts and discoveries from the archived ordinary fixture; clears wallets and old cycle counters, uses v5 chapter multipliers, no v4 grandfather rights. Not a fresh-save campaign. Drawing is instant. No resource grants. Prices compile offline only in --compile mode; final verification uses fixed BAL values.' }
const sources = execFileSync('git', ['ls-files', 'src/core', 'src/content', 'tools/audits/manual-economy-model.ts', 'tools/simulator/growth-designs.ts', 'tools/simulator/ley_layouts.ts'], { encoding: 'utf8' }).trim().split(/\r?\n/)
report.sourceSHA256 = Object.fromEntries([...new Set([...sources, 'src/content/economy/subarray-samples.ts', 'src/core/economy/prestige-ledger.ts', 'tools/audits/subarray-route-v5.mjs'])]
  .map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]))
const flush = () => writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n')
const emit = row => { report.events.push(row); console.log(JSON.stringify(row)); flush() }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { newState } = await server.ssrLoadModule('/src/core/economy/state.ts')
  const { deserialize, serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { createSubarraySample } = await server.ssrLoadModule('/src/content/economy/subarray-samples.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { affordableCount } = await server.ssrLoadModule('/src/core/economy/cost.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { circleAmp, fireStack } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { manualWorks, independentProduction } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { desarguesLayout } = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const { albumCommission, albumCheck, enshrine, endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const old = deserialize(gunzipSync(readFileSync(input)).toString()), s = newState()
  for (const key of ['upgrades', 'stars', 'starHistory', 'starCosts', 'researchLv', 'techniques']) s[key] = old[key]
  s.ward = 3; s.research = old.research.filter(id => (R.research.get(id)?.tier ?? 1) <= 2); s.researchHistory = [...s.research]
  s.life.ascensions = old.life.ascensions; s.life.reforges = old.life.reforges
  for (const [id, value] of Object.entries(old.rules)) if ((R.rules.get(id)?.tier ?? 1) <= 2) s.rules[id] = value
  for (const [id, value] of Object.entries(old.trials)) if ((R.trials.get(id)?.tier ?? 1) <= 2) s.trials[id] = value
  for (const [id, value] of Object.entries(old.named)) if ((R.named.get(id)?.tier ?? 1) <= 2) s.named[id] = value
  for (const [id, value] of Object.entries(old.flags)) if (id.startsWith('curio.') || id === 'altar') s.flags[id] = value
  for (const f of R.familiars.all()) s.familiars[f.id] = false
  const g = new Game(s), ids = {}, sampleIds = new Set()
  let amp, leyMode = false, restoring = false
  const now = () => g.state.life.playTime
  const summary = () => ({ t: now(), ward: s.ward, depth: g.economicSubDepth(), transfer: g.subTransfer(), follow: g.stats.get('amp.follow'), slots: g.slotsMax(), capacity: g.stats.get('capacity') })
  function save(name, doc) { const id = g.createDesign(name, doc); for (let p = 0; p < 3; p++) g.notice(g.analysisFor(id)); return id }
  function sources() {
    for (const kind of ['fire', 'aether']) {
      const refs = extreme ? (kind === 'fire' ? 96 : 144) : 12
      const made = createSubarraySample(g, kind, refs)
      if (!made.length) throw Error(`Missing sample ${kind}`)
      made.forEach(id => sampleIds.add(id)); ids[kind] = made.at(-1)
    }
    const doc = circleAmp(Math.max(1, Math.floor(g.stats.get('capacity'))))
    const length = Math.min(36, Math.floor(g.stats.get('ins.slots')))
    if (length >= 3) doc.ins = { text: `T${'U'.repeat(length - 2)}W` }
    if (amp) g.saveDesign(amp, doc); else amp = save('审计：满承载放大器', doc)
    g.checkUnlocks()
  }
  function configure(currency, named = false) {
    const nodes = [], links = [], active = [], count = named ? 3 : 1
    const add = (id, type, design) => { nodes.push({ id, type, design, x: nodes.length * 160, y: 0, ...(type === 'sigil' ? { cfg: { combined: 1 } } : {}) }); if (type === 'sigil') active.push(id) }
    const wire = (a, b) => links.push({ id: `l${links.length}`, from: a, fromPort: 'out', to: b, toPort: 'in' })
    for (let i = 0; i < count; i++) add(`s${i}`, 'sigil', ids[currency === 'aether' ? 'aether' : 'fire'])
    let tail = 's0'
    if (count > 1) { add('merge', 'merger'); for (let i = 0; i < count; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
    if (amp) for (let i = count; i < g.slotsMax(); i++) { const next = `amp${i}`; add(next, 'sigil', amp); wire(tail, next); tail = next }
    if (currency === 'mana' || currency === 'insight') { add('sink', currency === 'mana' ? 'condenser' : 'altar'); wire(tail, 'sink') }
    g.setBlueprint({ nodes, links })
    if (named) {
      const layout = desarguesLayout()
      g.setLey({ pos: Object.fromEntries(active.map((id, i) => [id, layout.pts[i % layout.pts.length]])), lines: layout.lines.slice(0, g.stats.get('ley.lines')) })
    } else if (leyMode) g.setLey({ pos: Object.fromEntries(active.map((id, i) => [id, { x: (i % 3 - 1) * .6, y: 0 }])), lines: [{ id: 'line', a: { x: -.6, y: 0 }, b: { x: .6, y: 0 } }] })
    return g.rate(currency)
  }
  function wait(currency, amount, label) {
    const need = new Decimal(amount).sub(s.res[currency]).max(0)
    if (need.eq(0)) return
    const rate = configure(currency), seconds = need.div(rate).toNumber()
    if (!Number.isFinite(seconds) || seconds > 7 * 86400) throw Error(`Funding horizon ${label}/${currency}: ${need.div(rate)}`)
    g.tick(Math.max(.5, seconds * (1 + 1e-10)))
    emit({ kind: 'fund', label, currency, rate, seconds, ...summary() })
  }
  function reset(currency, target) {
    const layer = currency === 'crown' ? 'ascend' : currency === 'seal' ? 'unity' : 'reforge'
    const missing = new Decimal(target).sub(s.res[currency]).max(0)
    if (missing.eq(0)) return
    if (layer !== 'reforge' && !s.stars.includes('s2.gate')) {
      const needed = R.stars.all().filter(st => st.sky === 'II' && !s.stars.includes(st.id))
      reset('stardust', needed.reduce((sum, st) => sum.add(g.starCost(st.id)), new Decimal(0)))
      for (let pass = 0; pass < needed.length; pass++) for (const st of needed) g.lightStar(st.id)
      if (!s.stars.includes('s2.gate')) throw Error('Second chart gate recovery failed')
    }
    const mana = R.prestige.must(layer).amountForGain(s, g.stats, missing, g.crystallizationFactor())
    wait('mana', s.res.mana.add(mana.sub(s.run.manaTotal).max(0)).mul(1 + 1e-10), layer)
    const before = { dust: g.reforgeGain(), crown: g.ascendGain(), seal: g.unityGain() }
    const payout = layer === 'ascend' ? g.ascend() : layer === 'unity' ? g.unify() : g.reforge()
    if (!payout.gt(0)) throw Error(`Blocked ${layer}`)
    emit({ kind: layer, preview: before, payout, ...summary() }); g.checkUnlocks()
    if (layer !== 'reforge' && !restoring && g.state.life.unities > 0) { restore(); invest(); sources() }
  }
  function fund(cost, label) {
    for (const currency of ['seal', 'crown', 'stardust']) if (cost[currency]) reset(currency, cost[currency])
    for (const [currency, amount] of Object.entries(cost)) if (!['seal', 'crown', 'stardust'].includes(currency)) wait(currency, amount, label)
  }
  function price(id, minutes) {
    const r = R.research.must(id)
    if (compile) for (const [currency, amount] of Object.entries(r.cost)) if (!['seal', 'crown'].includes(currency)) {
      const rate = configure(currency), cost = rate.mul(minutes * 60).max(amount === 20 ? 20 : 1)
      const fixed = new Decimal(cost.toPrecision(3))
      r.cost[currency] = fixed; r.costCurves[currency] = { base: fixed, linear: 0 }
    }
    report.costs[id] = Object.fromEntries(Object.entries(g.researchCost(id)).map(([k, n]) => [k, n.toString()]))
  }
  function research(id, minutes = 20) {
    g.checkUnlocks(); if (!g.researchReady(id)) throw Error(`Research not ready ${id}`)
    if (minutes) price(id, minutes)
    fund(g.researchCost(id), id)
    if (!g.research(id)) throw Error(`Research payment failed ${id}`)
    emit({ kind: 'research', id, cost: report.costs[id], ...summary() })
  }
  function invest(restoreOnly = false) {
    const bought = []
    for (const u of R.upgrades.all()) if (g.upgradeReady(u.id) && u.group !== 'rewrite') {
      let count = restoreOnly ? Math.max(0, (s.flags[`rebuild.${u.id}`] ?? 0) - (s.upgrades[u.id] ?? 0)) : Infinity
      // Keep the imminent one-time permanent abilities funded; remaining seals
      // participate in normal permanent growth instead of understating it.
      if (!restoreOnly && u.currency === 'seal') count = affordableCount(l => g.upgradeCost(u.id, l), s.upgrades[u.id] ?? 0, s.res.seal.sub(14).max(0)).k
      const n = g.buyUpgradeN(u.id, count); if (n) bought.push([u.id, n])
    }
    for (let p = 0; p < 3; p++) for (const star of R.stars.all()) if ((!restoreOnly || s.starHistory.includes(star.id)) && g.lightStar(star.id)) bought.push([star.id, 1])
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
        const error = new Decimal(expected).sub(g.rate(id)).abs().div(Decimal.max(expected, g.rate(id), 1)).toNumber()
        errors[currency] = Math.max(errors[currency], error)
        if (error > 1e-9) throw Error(`Delivery mismatch ${currency}/${id}`)
      }
    }
    report.checkpoints.push({ label, ...summary(), rates, errors })
    writeFileSync(join(out, `${label}.txt.gz`), gzipSync(serialize(s))); flush()
  }
  function advance() { const req = g.wardRequirements(); if (!g.advanceWard()) throw Error(`Chapter blocked ${JSON.stringify(req)}`); sources(); checkpoint(`ward${s.ward}`) }
  ids.fire = save('普通炎核', fireStack(3)); configure('insight')
  research('r.pent', 0)
  ids.aether = save('普通玄核', addShape(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: 0 }).doc)
  research('r.sub', 0); sources(); checkpoint('just-sub')
  research('r.sub.bandwidth', 25); sources()
  research('r.ins', 12); sources(); research('r.ins.layout', 10)
  research('r.sub.depth2', 35); sources()
  research('r.ins2', 15); sources(); research('r.ins.free', 15); research('r.ins3', 15); sources(); research('r.symcap3', 15); sources(); checkpoint('chapter3-end')
  reset('crown', 500); invest(); sources(); advance()
  research('r.arc', 5); createSubarraySample(g, 'curve'); g.checkUnlocks(); research('r.sub.curve', 20)
  research('r.sub.follow', 0); sources(); checkpoint('first-unity-funding')
  reset('seal', 2); fund({ seal: 1 }, 'permanent-growth'); if (!g.buyUpgrade('u.law.force')) throw Error('First permanent growth')
  // Recover already learned material recipes through real one-time funding.
  for (let p = 0; p < 5; p++) { wait('mana', g.rate('mana').mul(60).add(s.res.mana), 'rebuild'); invest(); reset('crown', 100); invest(); sources() }
  research('r.sub.depth3', 50); sources(); g.checkUnlocks()
  research('r.ins4', 15); sources()
  for (const id of ['r.rose', 'r.cycloid', 'r.spiral']) { research(id, 15); sources() }
  research('r.sub.cycle', 20); sources(); advance()
  research('r.ley', 12); leyMode = true; research('r.ley2', 15); sources()
  for (const id of ['rw.lines', 'rw.lens']) { fund({ seal: g.upgradeCost(id) }, id); if (!g.buyUpgrade(id)) throw Error(`Upgrade ${id}`) }
  sources(); configure('mana'); g.checkUnlocks(); research('r.sub.flux', 20)
  research('r.sub.full', 60); sources(); research('r.sub.depth5', 35); sources()
  configure('mana', true); g.wardRequirements(); g.checkUnlocks(); advance()
  research('r.itri', 5)
  const works = manualWorks(g).map(w => ({ ...w, did: save(w.name, w.doc) }))
  for (const [slot, work] of works.entries()) {
    const check = albumCheck(g, work.did, slot, 3)
    if (!check?.geometryOk) throw Error(`Work ${slot}: ${JSON.stringify(check?.reqs.filter(r => !r.ok))}`)
    if (compile) {
      const cost = BAL.v5.commissions[slot]
      for (const currency of Object.keys(cost)) cost[currency] = configure(currency).mul((slot < 5 ? 30 : 15) * 60).toPrecision(3)
    }
    report.costs[`work.${slot}`] = albumCommission(g, slot)
    fund(albumCommission(g, slot), `work.${slot}`)
    if (!enshrine(g, work.did, slot, 3)) throw Error(`Commission ${slot}`)
    emit({ kind: 'commission', slot, ...summary() }); sources(); checkpoint(`work${slot}`)
  }
  report.ending = endingReached(s.album); report.elapsed = now(); report.completed = true; flush()
} catch (e) { report.error = String(e?.stack ?? e); flush(); console.error(report.error); process.exitCode = 1 }
finally { await server.close() }
