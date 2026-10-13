import { createServer } from 'vite'
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'

const output = resolve(process.env.AUDIT_OUT ?? 'F:/temp/codex/sigilwright-manual-economy')
mkdirSync(output, { recursive: true })
const inputs = resolve(process.env.AUDIT_INPUT ?? 'docs/reviews/2026-10-03/manual-economy-audit/data/checkpoints')
const input = name => `${inputs}/${name}.txt.gz`
const stages = ['ward1', 'before-reforge', 'before-ward2', 'ward2', 'before-ascend', 'before-ward3', 'ward3',
  'before-ward4', 'ward4', 'before-unify', 'before-ward5', 'ward5', 'before-ward6', 'ward6-entry', 'ward6', 'final']
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const H = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { Decimal } = H
  const load = name => { const bytes = readFileSync(input(name)), plain = input(name).endsWith('.gz') ? gunzipSync(bytes) : bytes
    return { g: new Game(deserialize(plain.toString())), sha256: createHash('sha256').update(plain).digest('hex') } }
  const str = r => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v.toString()]))
  const quality = designP
  if (process.env.AUDIT_CHAPTER6) {
    const { g, sha256 } = load('ward6-entry')
    const { albumCheck, enshrine, endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
    const investment = JSON.stringify(g.state.upgrades), resetCounts = [g.state.life.reforges, g.state.life.ascensions, g.state.life.unities]
    const simple = Boolean(process.env.AUDIT_SIMPLE_AMP), variant = simple ? 'simple-32-circle' : 'capacity-253-circle'
    const initialStocks = str(g.state.res)
    const source = H.fireStack(7, 1 / Math.SQRT2, 2), ether = H.roseChambers(12, true), amp = simple
      ? H.circleAmp(32, 24) : H.circleAmp(Math.floor(g.ctx().capacity), 0, 'TUVW '.repeat(12))
    source.ins = { text: 'ABC '.repeat(12) }; ether.ins = { text: 'QRS '.repeat(12) }
    const plan = { main: 1, aether: 1, mainAmps: 0, aetherAmps: g.slotsMax() - 2, share: .9,
      amp: simple ? '32 圆/24 导线，无铭文' : '同心满预算 TUVW' }
    const bp = H.installPlan(g, g.createDesign('手工主阵', source), g.createDesign('手工玄质玫瑰', ether), g.createDesign('手工同心放大器', amp), plan)
    let total = new Decimal(0), purchases = 0, grades = 0, maxError = 0
    const events = [], works = []
    const settle = (cost, id) => {
      const rates = H.independentProduction(g), actual = g.produce
      for (const k of ['mana', 'insight', 'aether']) {
        const error = H.relativeError(new Decimal(actual[k] ?? 0), rates[k] ?? new Decimal(0))
        maxError = Math.max(maxError, error)
        if (error > 1e-8) throw new Error(`Local income mismatch ${id}/${k}`)
      }
      const dt = Object.entries(cost).reduce((s, [k, c]) => s.max(c.sub(g.state.res[k] ?? 0).max(0).div(rates[k] ?? '1e-300')), new Decimal(0))
      // Round towards the affordable side, within 1e-12 relative income; never add currency.
      const elapsed = dt.mul(1 + 1e-12)
      for (const [k, rate] of Object.entries(rates)) g.state.res[k] = (g.state.res[k] ?? new Decimal(0)).add(rate.mul(elapsed))
      total = total.add(elapsed)
      events.push({ id, cost: str(cost), rates: str(rates), elapsed: elapsed.toString(), stock: str(g.state.res) })
      if (!g.canAfford(cost)) throw new Error(`Analytic settlement did not fund ${id}`)
    }
    const buy = id => {
      const cost = g.researchCost(id); settle(cost, id)
      if (!g.research(id)) throw new Error(`Actual research rejects ${id}`)
      purchases++
    }
    buy('r.itri')
    const handWorks = H.manualWorks(g)
    // Discover concurrence with the eight-triangle work, then pay for its geometric deepening.
    for (let i = 0; i < 3; i++) g.notice(g.analyzeDoc(handWorks[5].doc))
    for (const id of ['r.d.concur', 'r.d.coaxis']) while (!g.researchMaxed(id)) buy(id)
    for (const [slot, work] of handWorks.entries()) {
      const did = g.createDesign(`手工作品：${work.name}`, work.doc)
      for (let i = 0; i < 3; i++) g.notice(g.analysisFor(did))
      for (let stage = 1; stage <= 3; stage++) {
        const id = `r.album.${slot}.${stage}`
        while (!g.researchMaxed(id)) buy(id)
        const check = albumCheck(g, did, slot)
        if (!check?.ok || !enshrine(g, did, slot)) throw new Error(`Hand work rejected ${slot}/${stage}: ${JSON.stringify(check)}`)
        grades++
        works.push({ slot, stage, name: work.name, P: check.P, methodShare: check.methodShare, named: check.named, doc: work.doc })
      }
    }
    if (!endingReached(g.state.album) || investment !== JSON.stringify(g.state.upgrades)
      || JSON.stringify(resetCounts) !== JSON.stringify([g.state.life.reforges, g.state.life.ascensions, g.state.life.unities])) throw new Error('Bound changed prior investments or failed graduation')
    const result = { input: input('ward6-entry'), sha256, variant, initialStocks,
      totalInsightCost: events.reduce((s,e)=>s.add(e.cost.insight ?? 0),new Decimal(0)).toString(),
      startHours: g.state.life.playTime / 3600, purchases, grades,
      economicSeconds: total.toString(), decisionClockSeconds: Math.max(total.toNumber(), 0) + (purchases + grades) * 30,
      maxError, graduated: true, priorInvestmentsUnchanged: true, resetCounts, plan, blueprint: bp, works, events,
      dependencies: Object.fromEntries(handWorks.flatMap(w=>w.doc.shapes.filter(s=>s.prim==='sub').map(s=>[`d${s.p.did}`,g.state.designs[`d${s.p.did}`].doc]))),
      sourceDocs: { main: source, aether: ether, amp } }
    writeFileSync(`${output}/chapter6-${simple ? 'simple-' : ''}bound.json`, JSON.stringify(result, null, 2))
    console.log(JSON.stringify({ ...result, blueprint: undefined, works: works.map(({doc,...r})=>r), events: undefined, dependencies: undefined, sourceDocs: undefined }))
  } else {
  const rows = []
  for (const name of stages) {
    const { g, sha256 } = load(name), base = g.produce, manualBase = H.independentProduction(g)
    const errors = Object.fromEntries(['mana', 'insight', 'aether'].map(id => [id, H.relativeError(new Decimal(base[id] ?? 0), manualBase[id] ?? new Decimal(0))]))
    if (Math.max(...Object.values(errors)) > 1e-8) throw new Error(`Baseline disagrees: ${name} ${JSON.stringify(errors)}`)
    const candidates = H.manualFamilies(g).map(c => ({ ...c, a: H.productionAnalysis(g, c.doc) }))
    const score = (c, e) => H.physicalGenerator(g, c.a)[e]
    const aether = candidates.filter(c => c.a.output.aether > 0).sort((a, b) => score(b, 'aether').cmp(score(a, 'aether')))[0]
    const ordinary = candidates.filter(c => c.a.geometricFour > 0).sort((a, b) => {
      const f = c => Object.entries(H.physicalGenerator(g, c.a)).reduce((s, [e, x]) => e === 'aether' ? s : s.add(x), new Decimal(0))
      return f(b).cmp(f(a))
    })[0]
    const amps = H.manualAmps(g).map(c => ({ ...c, a: g.analyzeDoc(c.doc) })).filter(c => c.a.kind === 'amplifier')
    const selected = amps.filter((a, i) => !amps.some((b, j) => j !== i && b.a.m >= a.a.m && b.a.T >= a.a.T
      && (b.a.m > a.a.m || b.a.T > a.a.T || j < i)))
    let goal, cost
    const course = BAL.progression.courses.find(c => c.chapter === g.state.ward)
    const next = R.research.all().find(r => r.id.startsWith(`r.course.${g.state.ward}.`) && !g.researchMaxed(r.id))
    if (next) { goal = next.id; cost = g.researchCost(next.id) }
    else if (course) { goal = `r.course.${course.chapter}.${course.count} Lv ${course.steps} (replacement cost)`
      cost = Object.fromEntries(Object.entries(R.research.must(`r.course.${course.chapter}.${course.count}`).cost).map(([id, v]) => [id, new Decimal(v).mul(Decimal.pow(course.stepGrowth, course.steps - 1)).floor()])) }
    else { goal = 'r.album.6.3 Lv 12 (replacement cost)'; const def = R.research.must('r.album.6.3')
      cost = Object.fromEntries(Object.entries(def.cost).map(([id, v]) => [id, new Decimal(v).mul(Decimal.pow(def.growth, 11)).floor()])) }
    if (name === 'ward1') { goal = 'mana 100'; cost = { mana: new Decimal(100) } }
    if (cost.aether?.gt(0) && !aether) {
      goal = 'r.pent'; cost = g.researchCost('r.pent')
    }
    const chosen = H.fastestPlan(g, ordinary.a, aether?.a, selected, cost, false)
    const before = Math.max(...Object.entries(cost).map(([id, c]) => c.div(new Decimal(base[id] ?? 0).max('1e-300')).toNumber()))
    const mainId = g.createDesign(`手工：${ordinary.name}`, ordinary.doc)
    const etherId = aether && g.createDesign(`手工：${aether.name}`, aether.doc)
    const amp = selected.find(c => c.name === chosen.p.amp), ampId = amp && g.createDesign(`手工：${amp.name}`, amp.doc)
    const bp = H.installPlan(g, mainId, etherId, ampId, chosen.p)
    const actual = g.produce, formula = H.independentProduction(g)
    const chosenErrors = Object.fromEntries(['mana', 'insight', 'aether'].map(id => [id, Math.max(
      H.relativeError(new Decimal(actual[id] ?? 0), formula[id] ?? new Decimal(0)),
      H.relativeError(new Decimal(actual[id] ?? 0), chosen.rates[id]))]))
    if (Math.max(...Object.values(chosenErrors)) > 1e-8) throw new Error(`Plan disagrees: ${name} ${JSON.stringify(chosenErrors)}`)
    const illegal = bp.nodes.filter(n => !g.isUnlocked('node', n.type))
    if (illegal.length || g.activeSigilNodes().size !== g.slotsMax() || bp.links.length !== g.state.blueprint.links.length
      || bp.links.some(l => !g.canConnect(l.from, l.fromPort, l.to, l.toPort))) throw new Error(`Illegal ${name}: ${JSON.stringify(illegal)}`)
    const gains = Object.fromEntries(['mana', 'insight', 'aether'].map(id => [id, new Decimal(base[id] ?? 0).gt(0) ? (formula[id] ?? new Decimal(0)).div(base[id]).toString() : null]))
    const resetSpeedups = { reforge: gains.mana && new Decimal(gains.mana).sqrt().toString(), ascend: gains.mana && new Decimal(gains.mana).pow(.25).toString(),
      unityFixedIntervals: gains.mana && new Decimal(gains.mana).pow(.25 * .75).toString() }
    const row = { name, hours: g.state.life.playTime / 3600, ward: g.state.ward, sha256, input: input(name),
      slots: g.slotsMax(), capacity: g.ctx().capacity, errors, chosenErrors, goal, cost: str(cost),
      base: str(base), manual: str(formula), baselineSeconds: before, manualSeconds: chosen.seconds,
      speedup: before / chosen.seconds, plan: chosen.p, gains, resetSpeedups, chain: H.planChain(g, ordinary.a, aether?.a, amp?.a, chosen.p),
      designs: { main: ordinary.name, aether: aether?.name, amp: amp?.name },
      geometry: { main: { P: quality(ordinary.a), output: ordinary.a.output, load: ordinary.a.load },
        aether: aether && { P: quality(aether.a), output: aether.a.output, load: aether.a.load },
        amp: amp && { m: amp.a.m, T: amp.a.T, load: amp.a.load } },
      sourceDocs: { main: ordinary.doc, aether: aether?.doc, amp: amp?.doc }, blueprint: bp }
    const ley = H.installManualLey(g)
    if (ley) {
      const rates = H.independentProduction(g), error = Math.max(...['mana', 'insight', 'aether'].map(id =>
        H.relativeError(new Decimal(g.produce[id] ?? 0), rates[id] ?? new Decimal(0))))
      if (error > 1e-8) throw new Error(`Ley income mismatch ${name}`)
      row.withLey = { rates: str(rates), seconds: Math.max(...Object.entries(cost).map(([id,c])=>c.div(rates[id] ?? '1e-300').toNumber())),
        error, mean: ley.mean, named: ley.named, uniqueSites: ley.model.points.length, activeLines: ley.model.active.length,
        blueprint: g.state.blueprint, layout: g.state.ley, chain: H.planChain(g, ordinary.a, aether?.a, amp?.a, chosen.p, ley.mean) }
    }
    rows.push(row)
    writeFileSync(`${output}/phases.json`, JSON.stringify(rows, null, 2))
    console.log(JSON.stringify({ name, hours: row.hours, goal, base: row.base, manual: row.manual, seconds: [before, chosen.seconds], speedup: row.speedup, plan: chosen.p, designs: row.designs, geometry: row.geometry }))
  }
  }
} finally { await server.close() }
