/** Legal, event-driven continuation from an ordinary chapter III entry checkpoint.
 * Drawing/search time is excluded. No balances, purchases, rules or chapters are granted.
 * node tools/audits/subarray-extreme-v4.mjs OUTPUT_DIRECTORY [--opening-only]
 */
import Decimal from 'break_eternity.js'
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { resolve, join } from 'node:path'

const out = resolve(process.argv[2] ?? 'F:/temp/codex/sigilwright-sub-extreme-20261005')
mkdirSync(out, { recursive: true })
const input = 'docs/reviews/2026-10-04/economy-v3/j-fixed-ii-check/data/v3-j-fixed-ii-check-ward3.txt.gz'
const branchLimit = Number(process.argv.find(a => a.startsWith('--branch-limit='))?.split('=')[1] ?? 192)
const sha = b => createHash('sha256').update(b).digest('hex')
const server = await createServer({ configFile: false, server: { middlewareMode: true, ws: false, hmr: false, watch: null }, appType: 'custom' })
const report = { kind: 'legal-extreme-continuation', at: new Date().toISOString(),
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  input, inputSHA256: sha(readFileSync(input)), branchLimit, searches: [], events: [], checkpoints: [],
  boundary: 'Resumed ordinary chapter III entry, not a fresh-save campaign or global optimum. Every purchase/reset/ward/recognition uses Game methods; time advances at fixed production between decisions. Drawing time excluded. Each funding action has a minimum 0.5 s decision quantum. No new trial rewards are farmed.' }
const emit = row => { report.events.push(row); console.log(JSON.stringify(row)); flush() }
function flush() { writeFileSync(join(out, 'result.json'), JSON.stringify(report, null, 2) + '\n') }
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize, serialize, exportSave } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { EconomicSigils } = await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc, ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { fireStack, goldenStack, roseChambers, circleAmp } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const { manualWorks, independentProduction, physicalGenerator } = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { desarguesLayout } = await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const { albumCheck, enshrine, endingReached } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
  const g = new Game(deserialize(gunzipSync(readFileSync(input)).toString('utf8')))
  const start = g.state.life.playTime
  // The historical simulator noticed some drawings and entered open chapter III
  // trials on its chapter-boundary decision. A conservative ordinary entrance
  // does not pre-own those rewards. Remove them only in this diagnostic copy.
  const removedTrials = Object.keys(g.state.trials).filter(id => (R.trials.get(id)?.tier ?? 1) >= 3)
  const removedNamed = Object.keys(g.state.named).filter(id => (R.named.get(id)?.tier ?? 1) >= 3)
  for (const id of removedTrials) delete g.state.trials[id]
  for (const id of removedNamed) delete g.state.named[id]
  g.invalidate()
  report.startNormalization = { removedTrials, removedNamed, currencyAdded: false, paidInvestmentsChanged: false }
  for (const f of R.familiars.all()) g.setFamiliarEnabled(f.id, false)
  g.setAutomation({ supply: false, queue: [] })
  const now = () => g.state.life.playTime - start
  const summary = () => ({ t: now(), ward: g.state.ward, depth: g.economicSubDepth(), slots: g.slotsMax(),
    capacity: g.stats.get('capacity'), output: g.stats.getD('output.mul'), aether: g.stats.getD('aether.mul'),
    insSlots: g.stats.get('ins.slots'), embedding: g.ctx().tune('core.sub.eff', 1), res: { ...g.state.res } })
  const checkpoint = name => {
    const filename = `${name}.txt.gz`, buf = gzipSync(exportSave(g.state))
    writeFileSync(join(out, filename), buf)
    report.checkpoints.push({ name, filename, sha256: sha(buf), ...summary(), research: [...g.state.research],
      upgrades: { ...g.state.upgrades }, stars: [...g.state.stars], rules: { ...g.state.rules } })
    flush()
  }
  const put = (d, prim, p) => addShape(d, prim, p).doc
  const valid = d => d.shapes.every(s => s.guide || g.isUnlocked('prim', s.prim))
  const learn = d => { for (let i = 0; i < 3; i++) g.notice(g.analyzeDoc(d)) }
  const keep = (name, doc) => { if (!valid(doc)) throw Error(`Locked drawing in ${name}`); learn(doc); return g.createDesign(name, doc) }
  const econ = (doc, depth = g.economicSubDepth(), self = 'd-1') => {
    if (g.stats.get('sub.full') >= 1) return new EconomicSigils({ ...g.state.designs, [self]: { doc } }, g.ctx(), depth, g.stats.get('sub.cycles') >= 1).evaluate(self)
    const a = analyze(doc, g.ctx(), { namedFilter: () => false })
    return { analysis: a, economy: { output: Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(a.output[e])])), geometricFour: new Decimal(a.geometricFour) } }
  }
  const ins = (target, n = g.stats.get('ins.slots')) => n >= 3 ? ({ fire: 'A', aether: 'Q', amp: 'T' }[target]
    + ({ fire: 'B', aether: 'R', amp: 'U' }[target]).repeat(n - 2) + ({ fire: 'C', aether: 'S', amp: 'W' }[target])) : ''
  const withIns = (doc, target) => ({ ...doc, ...(ins(target) ? { ins: { text: ins(target) } } : {}) })
  const lead = (doc, n) => { for (let i = 0; i < n; i++) doc = put(doc, 'ray', { x: 0, y: 0, a: Math.PI / 2 + 2 * Math.PI * i / n }); return doc }
  let sources = {}, amp = '', currentSearch = null

  function wrapper(element, child, p) {
    const sym = p.sym ?? (element === 'fire' ? 6 : 5)
    let d = emptyDoc()
    // A genuine local frame gives matching nesting and up to three harmonic partners.
    for (let k = 0; k < Math.max(1, sym / (element === 'fire' ? 3 : 5)); k++)
      d = put(d, element === 'fire' ? 'tri' : 'pent', { cx: 0, cy: 0, R: (p.radius ?? .95) / 2, rot: Math.PI / 2 + 2 * Math.PI * k / sym })
    d = put(d, 'circle', { cx: 0, cy: 0, r: (p.radius ?? .95) / 2 })
    for (let ring = 0; ring < p.rings; ring++) for (let i = 0; i < p.copies; i++) {
      d = put(d, 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0,
        r: (p.radius ?? .95) * p.ratio ** ring, rot: 2 * Math.PI * i / (sym * p.copies) })
    }
    return withIns(lead(d, p.leads), element)
  }
  function searchSources(tag, intensive = true) {
    const wall = performance.now(), rows = {}, count = { leaf: 0, wrapper: 0, amp: 0 }
    for (const element of ['fire', ...(g.hasResearch('r.pent') ? ['aether'] : [])]) {
      let best
      for (const depth of [1, 3, 5]) for (const ratio of [.5, 1 / ((1 + Math.sqrt(5)) / 2)]) {
        const doc = withIns(element === 'fire' ? lead(fireStack(depth, ratio, 2), 12) : goldenStack(depth, ratio, true, 10), element)
        if (!valid(doc)) continue
        learn(doc)
        const a = econ(doc, 0), score = a.economy.output[element]; count.leaf++
        if (!best || score.gt(best.score)) best = { doc, score, params: { family: element === 'fire' ? 'fireStack' : 'goldenStack', depth, ratio } }
      }
      if (!best) throw Error(`No source for ${element}`)
      let id = keep(`极限审计 ${tag} ${element} 基底`, best.doc)
      const levels = [{ id, ...best, doc: undefined }]
      if (g.hasResearch('r.sub')) for (let depth = 1; depth <= g.economicSubDepth(); depth++) {
        let winner
        // The same parameter family is re-evaluated at every real depth; a branch
        // spends only one local reference, while the child's full load stays in its body.
        const sym = Math.max(element === 'fire' ? 3 : 5, econ(g.state.designs[id].doc, depth - 1).analysis.symmetry.n)
        const previous = currentSearch?.sources[element]?.[1]?.params
        const options = depth > 1 && !intensive ? [levels.at(-1).params] : previous && !intensive
          ? [...new Set([Math.max(1, Math.floor(previous.copies / 2)), previous.copies, Math.min(branchLimit, previous.copies * 2)])].map(copies => ({ ...previous, copies, sym }))
          : [1, 4, 12, 24, 48, 96, 192].filter(n => n <= branchLimit).flatMap(copies => [1, 2].flatMap(rings => [0, sym, 2 * sym].map(leads => ({ copies, rings, ratio: .5, leads, sym }))))
        for (const p of options) {
          const doc = wrapper(element, id, p), b = econ(doc, depth)
          count.wrapper++
          const score = b.economy.output[element]
          if (!winner || score.gt(winner.score)) winner = { doc, score, params: p, load: b.analysis.load,
            eta: b.analysis.eta, activeSub: b.analysis.features.active.filter(s => s.prim === 'sub').length,
            global: b.analysis.factors.global, economicBodyReferenceQuality: designP(b.analysis), symmetry: b.analysis.symmetry,
            structures: [...new Set(b.analysis.cores.filter(c => c.core.kind === 'sub').flatMap(c => c.muls.map(m => `${m.rule}:${m.mul}`)))] }
        }
        if (depth === 1 && !previous && branchLimit > 12) {
          const around = winner.params
          for (const copies of [...new Set([.75, 1, 1.25, 1.5, 2].map(f => Math.min(branchLimit, Math.max(1, Math.round(around.copies * f)))))])
            for (const leads of [sym, 2 * sym, 3 * sym, 4 * sym, 6 * sym]) for (const radius of [.95, 1]) {
              const p = { ...around, copies, leads, radius }, doc = wrapper(element, id, p), b = econ(doc, depth)
              count.wrapper++
              const score = b.economy.output[element]
              if (score.gt(winner.score)) winner = { doc, score, params: p }
            }
        }
        id = keep(`极限审计 ${tag} ${element} 深度${depth}`, winner.doc)
        // Discovery can increase a new rule's actual effect. Record settled output.
        const settled = econ(winner.doc, depth)
        Object.assign(winner, { score: settled.economy.output[element], load: settled.analysis.load, eta: settled.analysis.eta,
          activeSub: settled.analysis.features.active.filter(s => s.prim === 'sub').length, global: settled.analysis.factors.global,
          economicBodyReferenceQuality: designP(settled.analysis), geometricP: designP(g.analysisFor(id)), symmetry: settled.analysis.symmetry,
          structures: [...new Set(settled.analysis.cores.filter(c => c.core.kind === 'sub').flatMap(c => c.muls.map(m => `${m.rule}:${m.mul}`)))] })
        levels.push({ id, ...winner, doc: undefined })
      }
      sources[element] = id; rows[element] = levels
      console.log(JSON.stringify({ searched: tag, element, depth: g.economicSubDepth(), economic: levels.at(-1).score }))
    }
    let bestAmp
    const cap = g.stats.get('capacity')
    for (const n of [...new Set([8, 24, 48, Math.floor(cap / 2), Math.floor(cap), Math.floor(cap * 1.5), Math.floor(cap * 2)])])
      for (const leads of [0, 12, 24]) {
        const doc = circleAmp(n, leads, ins('amp')); learn(doc)
        const a = analyze(doc, g.ctx(), { namedFilter: () => false }); count.amp++
        if (!bestAmp || a.m > bestAmp.m) bestAmp = { doc, m: a.m, T: a.T, n, leads, eta: a.eta, load: a.load }
      }
    amp = keep(`极限审计 ${tag} 增幅`, bestAmp.doc)
    currentSearch = { tag, ...summary(), count, wallSeconds: (performance.now() - wall) / 1000, sources: rows,
      amplifier: { id: amp, ...bestAmp, doc: undefined }, pureRates: {} }
    for (const currency of ['mana', 'insight', ...(sources.aether ? ['aether'] : [])]) {
      configure(currency); currentSearch.pureRates[currency] = g.rate(currency)
      verifyDelivery(tag)
    }
    currentSearch.controls = componentControls()
    report.searches.push(currentSearch); flush()
    console.log(JSON.stringify({ search: tag, depth: g.economicSubDepth(), candidates: count, rates: currentSearch.pureRates, wallSeconds: currentSearch.wallSeconds }))
  }

  function componentControls() {
    // Counterfactual formula evaluation only. Never used to fund the live run.
    const result = {}
    const amplifier = g.productionShape(amp), K = g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(amplifier.T)
    for (const element of ['fire', 'aether']) {
      const root = g.productionShape(sources[element]), leaf = g.productionShape(currentSearch.sources[element][0].id)
      const rate = (shape, follow) => {
        let vector = physicalGenerator(g, shape)
        for (let i = 1; i < g.slotsMax(); i++) {
          if (follow) vector = Object.fromEntries(ELEMENTS.map(e => [e, vector[e].add(vector[e].min(K.add(vector[e].mul(follow))).mul(amplifier.m - 1))]))
          else {
            const sum = ELEMENTS.reduce((v, e) => v.add(vector[e]), new Decimal(0))
            const gain = sum.gt(0) ? K.div(sum).min(1).mul(amplifier.m - 1).add(1) : new Decimal(1)
            vector = Object.fromEntries(ELEMENTS.map(e => [e, vector[e].mul(gain)]))
          }
        }
        return vector[element]
      }
      const full = rate(root, .25), compressed = rate({ ...root, economy: undefined }, .25)
      result[element] = { fullFollow: full, fullFixed: rate(root, 0), compressedFollow: compressed,
        compressedFixed: rate({ ...root, economy: undefined }, 0), nonNestedFollow: rate(leaf, .25),
        sourceEconomic: root.economy.output[element], sourceCompressed: root.output[element],
        sourceFullOverCompressed: root.economy.output[element].div(root.output[element]),
        deliveredFullOverCompressed: full.div(compressed), ampGain: amplifier.m, baseThroughput: K,
        amplifiers: g.slotsMax() - 1, boundary: 'Identical paid state and drawings; no ley. Values are delivered elemental flow before the sink, not currency income.' }
    }
    return result
  }

  function configure(currency, generators = 1, layout) {
    const source = currency === 'aether' ? sources.aether : sources.fire
    if (!source || !amp) throw Error(`Missing design for ${currency}`)
    const nodes = [], links = [], active = []
    const node = (id, type, design) => { nodes.push({ id, type, design, x: nodes.length * 180, y: 0, ...(type === 'sigil' ? { cfg: { combined: 1 } } : {}) }); if (type === 'sigil') active.push(id) }
    const wire = (from, to, fromPort = 'out', toPort = 'in') => links.push({ id: `l${links.length}`, from, to, fromPort, toPort })
    for (let i = 0; i < generators; i++) node(`s${i}`, 'sigil', source)
    let tail = 's0'
    if (generators > 1) { node('merge', 'merger'); for (let i = 0; i < generators; i++) wire(`s${i}`, 'merge'); tail = 'merge' }
    for (let i = 0; i < g.slotsMax() - generators; i++) { const id = `a${i}`; node(id, 'sigil', amp); wire(tail, id); tail = id }
    if (currency === 'mana' || currency === 'insight') { node('sink', currency === 'mana' ? 'condenser' : 'altar'); wire(tail, 'sink') }
    g.setBlueprint({ nodes, links })
    if (active.length > g.slotsMax()) throw Error('Over-budget facilities')
    if (layout) g.setLey({ pos: Object.fromEntries(active.map((id, i) => [id, layout.pts[i % layout.pts.length]])), lines: layout.lines.slice(0, Math.floor(g.stats.get('ley.lines'))) })
    else if (g.leyOpen()) {
      const pts = [{ x: -.6, y: 0 }, { x: 0, y: 0 }, { x: .6, y: 0 }]
      g.setLey({ pos: Object.fromEntries(active.map((id, i) => [id, pts[i % 3]])), lines: [{ id: 'audit-line', a: pts[0], b: pts[2] }] })
    }
    return g.rate(currency)
  }
  function verifyDelivery(tag) {
    const rates = g.produce, independent = independentProduction(g)
    for (const [id, expected] of Object.entries(independent)) {
      const actual = rates[id] ?? new Decimal(0)
      if (expected.sub(actual).abs().div(expected.abs().max(actual.abs()).max('1e-300')).gt(1e-9)) throw Error(`${tag}: delivery mismatch ${id}`)
    }
  }
  function waitFor(cost, label) {
    for (const [currency, amount] of Object.entries(cost)) {
      const need = new Decimal(amount).sub(g.state.res[currency] ?? 0).max(0)
      if (need.eq(0)) continue
      if (!['mana', 'insight', 'aether'].includes(currency)) throw Error(`Unfunded reset/material currency ${currency} for ${label}`)
      const rate = configure(currency)
      const exact = need.div(rate), seconds = exact.toNumber()
      if (!(seconds >= 0) || !Number.isFinite(seconds) || seconds > 7 * 86400) throw Error(`Funding horizon exceeded ${label}/${currency}: ${exact}`)
      verifyDelivery(label)
      const dt = Math.max(.5, seconds * (1 + 1e-10))
      g.tick(dt)
      emit({ kind: 'fund', label, currency, need, rate, exactSeconds: exact, chargedSeconds: dt, t: now(), ward: g.state.ward })
    }
    if (!g.canAfford(cost)) throw Error(`Funding failed ${label}`)
  }
  function buyResearch(id) {
    if (g.hasResearch(id)) return
    if (!g.researchReady(id)) throw Error(`Not ready ${id}`)
    const cost = g.researchCost(id); waitFor(cost, id)
    if (!g.research(id)) throw Error(`Purchase failed ${id}`)
    emit({ kind: 'research', id, cost, ...summary() })
  }
  function spendAvailable({ restore = false } = {}) {
    const bought = []
    for (let pass = 0; pass < 2; pass++) for (const u of R.upgrades.all()) {
      if (!g.upgradeReady(u.id) || u.visible && !u.visible(g.state)) continue
      const target = restore ? Math.max(0, (g.state.flags[`rebuild.${u.id}`] ?? 0) - (g.state.upgrades[u.id] ?? 0)) : 10000
      const n = g.buyUpgradeN(u.id, target)
      if (n) bought.push([u.id, n, g.state.upgrades[u.id]])
    }
    for (let pass = 0; pass < 3; pass++) for (const s of R.stars.all()) if (g.lightStar(s.id)) bought.push([s.id, 1])
    if (bought.length) emit({ kind: 'invest', restore, bought, ...summary() })
  }
  function pulse(currency = 'mana', seconds = .5, restore = false) {
    configure(currency); g.tick(seconds); spendAvailable({ restore })
  }
  function advance() {
    const req = g.wardRequirements()
    if (!g.advanceWard()) throw Error(`Ward blocked: ${JSON.stringify(req)}`)
    emit({ kind: 'chapter', ...summary() }); checkpoint(`ward${g.state.ward}-entry`)
  }

  checkpoint('ordinary-ward3-entry')
  // The fixture includes hundreds of old search candidates. Removing these in
  // this diagnostic copy grants nothing; avoids repeatedly certifying unused drafts.
  for (const id of [...g.state.designOrder]) g.deleteDesign(id)
  // The starting unlock uses a small ordinary drawing, without an optimized
  // amplifier chain or artificial aether surplus left over from a search.
  const simpleFire = keep('普通起点 炎核', fireStack(1))
  g.setBlueprint({ nodes: [{ id: 'normal', type: 'sigil', design: simpleFire, x: 0, y: 0, cfg: { combined: 1 } },
    { id: 'normal-altar', type: 'altar', x: 200, y: 0 }], links: [{ id: 'normal-link', from: 'normal', fromPort: 'out', to: 'normal-altar', toPort: 'in' }] })
  g.tick(.5)
  if (!g.research('r.pent')) throw Error('Ordinary pentagon unlock unaffordable')
  const simplePent = keep('普通起点 玄核', put(emptyDoc(), 'pent', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2 }))
  g.setBlueprint({ nodes: [{ id: 'normal', type: 'sigil', design: simplePent, x: 0, y: 0, cfg: { combined: 1 } }], links: [] })
  const secondsToSub = new Decimal(20).sub(g.state.res.aether).max(0).div(g.rate('aether')).toNumber()
  g.tick(Math.max(.5, secondsToSub * (1 + 1e-10)))
  if (!g.research('r.sub')) throw Error('Ordinary sub unlock unaffordable')
  report.ordinaryUnlockSeconds = now()
  emit({ kind: 'ordinary-unlock', ...summary() })
  checkpoint('just-unlocked-sub')
  searchSources('just-sub', false)
  checkpoint('just-sub-optimized')
  if (!process.argv.includes('--opening-only')) {
    buyResearch('r.ins'); buyResearch('r.ins.layout')
    for (let i = 0; i < 2; i++) { pulse('mana', .5, true); pulse('aether'); }
    searchSources('depth1-invested', false)
    for (const id of ['r.sub.depth2', 'r.sub.depth3']) {
      buyResearch(id)
      for (const optional of ['r.ins2', 'r.symcap3', 'r.ins3', 'r.ins.free']) if (g.researchReady(optional)) buyResearch(optional)
      pulse('mana'); pulse('aether')
      searchSources(id, false); checkpoint(id.replaceAll('.', '-'))
    }
    advance()
    buyResearch('r.arc'); buyResearch('r.ins4')
    // Curve mastery and unity permission must be earned by a real local construction.
    let curve = put(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 })
    curve = put(curve, 'circle', { cx: 0, cy: 0, r: .7 })
    curve = put(curve, 'arc', { x1: -.9, y1: 0, x2: .9, y2: 0, h: .9 })
    curve = put(curve, 'arc', { x1: .9, y1: 0, x2: -.9, y2: 0, h: .9 })
    keep('极限审计 曲线试作', curve)
    emit({ kind: 'curve-certificate', quality: g.curveQuality(curve), ...summary() })
    searchSources('ward4-arc', false)
    buyResearch('r.sub.cycle'); searchSources('depth4-cycle', false)
    if (!g.canUnify()) {
      buyResearch('r.rose'); keep('极限审计 真实曲线玫瑰', roseChambers(12))
    }
    if (!g.canUnify()) throw Error(`Unity blocked: curve ${g.bestCurveP?.()} gain ${g.unityGain()}`)
    emit({ kind: 'unity', t: now(), ward: g.state.ward, gain: g.unify() })
    spendAvailable()
    for (let i = 0; i < 3; i++) { pulse('mana', .5, true); pulse('aether') }
    searchSources('after-unity', false)
    buyResearch('r.sub.depth5')
    for (const id of ['r.rose', 'r.cycloid', 'r.spiral']) buyResearch(id)
    pulse('mana'); pulse('aether'); searchSources('depth5', false); checkpoint('ward4-complete'); advance()
    buyResearch('r.ley'); buyResearch('r.ley2'); spendAvailable()
    searchSources('ward5-ley', false)
    buyResearch('r.sub.depth6'); searchSources('depth6', false)
    configure('mana'); g.checkUnlocks()
    const layout = desarguesLayout()
    if (g.slotsMax() < 10 || g.stats.get('ley.lines') < layout.lines.length) {
      configure('mana'); g.tick(.5)
      if (g.canReforge()) { const gain = g.reforge(); emit({ kind: 'reforge', gain, t: now(), ward: g.state.ward }); spendAvailable() }
      if (g.slotsMax() < 10 || g.stats.get('ley.lines') < layout.lines.length) throw Error('Desargues real facility/line budget missing')
    }
    configure('mana', 3, layout); g.checkUnlocks()
    if (!g.ley().named.includes('desargues')) throw Error('Real Desargues configuration unrecognized')
    g.canAdvanceWard(); checkpoint('ward5-completed-ley')
    advance(); buyResearch('r.itri')
    for (const [slot, work] of manualWorks(g).entries()) {
      const id = keep(work.name, work.doc), check = albumCheck(g, id, slot)
      if (!check?.ok || !enshrine(g, id, slot)) throw Error(`Work blocked ${slot}: ${JSON.stringify(check)}`)
      emit({ kind: 'work', slot, id, check, ...summary() })
    }
    report.ending = endingReached(g.state.album)
    checkpoint('ending-before-extra-design-search')
    searchSources('graduated-depth10', false); checkpoint('final')
  }
  report.completed = true
  report.elapsedSeconds = now()
  report.final = summary()
  report.rulesHash = sha(JSON.stringify(report.checkpoints.map(c => ({ name: c.name, research: c.research, rules: c.rules }))))
  flush()
} catch (error) {
  report.error = String(error?.stack ?? error); flush(); console.error(report.error); process.exitCode = 1
} finally { await server.close() }
