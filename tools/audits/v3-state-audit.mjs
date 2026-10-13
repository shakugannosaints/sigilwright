/** Frozen-state analytic check: no campaign clock, currency grants or strategy imports. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const [destination, ...files] = process.argv.slice(2)
if (!destination || !files.length) throw new Error('node tools/audits/v3-state-audit.mjs <output.json> <checkpoint.txt[.gz]> ...')
const sourceHashes = Object.fromEntries(['src/core', 'src/content'].flatMap(root =>
  readdirSync(root, { recursive: true }).filter(p => p.endsWith('.ts')).map(p => `${root}/${p.replaceAll('\\', '/')}`))
  .concat(['tools/audits/manual-economy-model.ts', 'tools/audits/v3-state-audit.mjs'])
  .map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]))
const server = await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const H = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { Decimal } = H
  const priceMapPath = process.env.AUDIT_PRICE_MAP
  const priceMapBytes = priceMapPath ? readFileSync(priceMapPath) : null
  const prices = priceMapBytes ? JSON.parse(priceMapBytes.toString('utf8')) : null
  if (prices) {
    const original = Game.prototype.researchCost
    Game.prototype.researchCost = function(id) {
      if (!/^r\.(course|album)\./.test(id)) return original.call(this, id)
      const row = prices[id]?.[this.researchLevel(id)]
      if (!row) throw new Error(`No observed diagnostic price ${id}:${this.researchLevel(id)}`)
      return Object.fromEntries(Object.entries(row).map(([currency, value]) => [currency, new Decimal(value)]))
    }
  }
  const stringify = values => Object.fromEntries(Object.entries(values).map(([id, v]) => [id, v.toString()]))
  const eta = (g, cost, rates) => Object.entries(cost).reduce((wait, [id, value]) => {
    const missing = value.sub(g.state.res[id] ?? 0).max(0), rate = rates[id] ?? new Decimal(0)
    return missing.gt(0) ? wait.max(rate.gt(0) ? missing.div(rate) : Infinity) : wait
  }, new Decimal(0))
  const rows = []
  for (const path of files) {
    const bytes = readFileSync(path), plain = path.endsWith('.gz') ? gunzipSync(bytes) : bytes
    const g = new Game(deserialize(plain.toString('utf8')))
    const originalInvestments = JSON.stringify(g.state.upgrades), originalCurrencies = stringify(g.state.res)
    const independent = H.independentProduction(g), actual = g.produce
    const errors = Object.fromEntries(Object.keys(actual).map(id => [id, H.relativeError(new Decimal(actual[id]), independent[id] ?? new Decimal(0))]))
    if (Math.max(0, ...Object.values(errors)) > 1e-8) throw new Error(`Independent delivery mismatch: ${path}`)
    const active = g.activeGoal()
    const selected=active?.kind==='research'?active.id:g.state.automation.target||g.state.pin
    const ready=R.research.all().filter(r=>['system','form'].includes(r.branch)&&g.researchReady(r.id))
    const engineering=ready.filter(r=>r.id.startsWith(`r.course.${g.state.ward}.`)||r.id.startsWith('r.album.'))
      .sort((a,b)=>a.id.localeCompare(b.id,undefined,{numeric:true}))
    const research=selected&&g.researchReady(selected)?R.research.get(selected):engineering[0]
      ??ready.filter(r=>!g.canAfford(g.researchCost(r.id))).sort((a,b)=>eta(g,g.researchCost(a.id),independent).cmp(eta(g,g.researchCost(b.id),independent)))[0]
    const cost = research ? g.researchCost(research.id) : { mana: g.upgradeCost('u.condense') }
    const originalETA = eta(g, cost, independent), coreETA = g.affordability(cost).eta
    if (!originalETA.eq(coreETA) && H.relativeError(originalETA, coreETA) > 1e-8) throw new Error(`Independent funding mismatch: ${path}`)
    const foundationRestored = g.recoveryInvestmentsReady()
    const supply = g.state.automation.supply && g.hasGrant('automation.queue') ? Object.entries(g.state.supplyPlans ?? {})
      .filter(([,p]) => g.supplyPlanValid(p)).map(([currency,p]) => {
        const state = g.economicSnapshot(); state.blueprint = p.blueprint; state.ley = p.ley
        const probe = new Game(state), rates = H.independentProduction(probe), actualRates = g.supplyRates(p)
        const error = Math.max(0, ...Object.keys(actualRates).map(id => H.relativeError(actualRates[id], rates[id] ?? new Decimal(0))))
        if (error > 1e-8) throw new Error(`Independent supply delivery mismatch: ${path}/${currency}`)
        return { currency, rates, error }
      }) : []
    const needs = Object.entries(cost).map(([id,n]) => ({id,n:n.sub(g.state.res[id]??0).max(0)})).filter(x => x.n.gt(0))
    const peaks = Object.fromEntries(needs.map(({id}) => [id,supply.reduce((r,p) => r.max(p.rates[id]??0),new Decimal(0))]))
    const candidates = supply.flatMap(p => needs.flatMap(focus => {
      const rate = p.rates[focus.id] ?? new Decimal(0)
      if (!rate.gt(0) || needs.some(({id}) => !peaks[id].gt(0))) return []
      const phase = focus.n.div(rate)
      const remaining = needs.reduce((wait,{id,n}) => wait.add(n.sub((p.rates[id]??new Decimal(0)).mul(phase)).max(0).div(peaks[id])),new Decimal(0))
      return [phase.add(remaining).min(eta(g,cost,p.rates))]
    }))
    const fundingETA = candidates.reduce((wait,n) => wait.min(n),originalETA), coreFundingETA = g.goalFunding(cost).eta
    if (!fundingETA.eq(coreFundingETA) && H.relativeError(fundingETA,coreFundingETA) > 1e-6)
      throw new Error(`Independent scheduled funding mismatch: ${path}`)
    let hand
    if (process.env.AUDIT_BUILDS !== '0') {
      const families = H.manualFamilies(g), minimum = Math.max(.01, g.precision())
      for (const ratio of [.5, 1 / Math.sqrt(2), .8]) for (const copies of [1, 2]) {
        const depth = Math.max(1, Math.floor(Math.log(minimum / .94) / Math.log(ratio)) + 1)
        families.push({ name: `手工共圆 ${ratio}/${depth}/${copies}`, doc: H.fireStack(depth, ratio, copies, .94, minimum) })
      }
      // A supply phase can currently show only aether. Include every actually
      // saved production phase, rather than mistaking that temporary source for
      // the campaign's best ordinary source.
      const saved = new Set(['el-aether', ...Object.values(g.state.designs).filter(d => d.name === 'sim').map(d => d.id),
        ...[g.state.blueprint, ...Object.values(g.state.supplyPlans ?? {}).map(p => p.blueprint)]
          .flatMap(bp => bp.nodes.filter(n => n.design).map(n => n.design))])
      for (const id of saved)
        if (id && g.state.designs[id]) families.push({ name: `已保存 ${id}`, doc: g.state.designs[id].doc })
      const evaluated = families.map(f => ({ ...f, a: H.productionAnalysis(g, f.doc, [...saved].find(id => g.state.designs[id]?.doc === f.doc)) })).filter(f => f.a.kind === 'generator')
      const ordinary = [...evaluated].sort((a,b) => {
        const x = H.physicalGenerator(g, a.a), y = H.physicalGenerator(g, b.a)
        return Object.entries(y).filter(([id])=>id!=='aether').reduce((s,[,v])=>s.add(v),new Decimal(0))
          .cmp(Object.entries(x).filter(([id])=>id!=='aether').reduce((s,[,v])=>s.add(v),new Decimal(0)))
      }).slice(0, 3)
      const ether = evaluated.filter(f=>H.physicalGenerator(g,f.a).aether.gt(0))
        .sort((a,b)=>H.physicalGenerator(g,b.a).aether.cmp(H.physicalGenerator(g,a.a).aether))[0]
      const amps = [...H.manualAmps(g), ...[...saved].filter(id => g.state.designs[id]).map(id => ({ name: `已保存放大器 ${id}`, doc: g.state.designs[id].doc }))]
        .map(f => ({ name: f.name, a: g.analyzeDoc(f.doc), doc: f.doc })).filter(f => f.a.kind === 'amplifier')
        .filter((a,i,all)=>!all.some((b,j)=>j!==i && b.a.m >= a.a.m && b.a.T >= a.a.T && (b.a.m>a.a.m || b.a.T>a.a.T || j<i)))
      // Rank source/chain allocations with the same concentrated ley used in
      // the materialized check, including its amplifier benefit after the lens.
      // Applying ley only after selection can choose the wrong chain length.
      let manualLey = 1
      if (g.leyOpen() && ordinary.length) {
        const state = g.economicSnapshot()
        // Economic forecasts share read-only drawings; this probe adds a virtual
        // drawing, so its dictionary and order must belong to the probe.
        state.designs = { ...state.designs }; state.designOrder = [...state.designOrder]
        const probe = new Game(state), id = probe.createDesign('手工地脉倍率核验', ordinary[0].doc)
        H.installPlan(probe, id, undefined, undefined, { main: 1, aether: 0, mainAmps: 0, aetherAmps: 0, share: 0, amp: 'none' })
        manualLey = H.installManualLey(probe)?.mul.maingen0 ?? 1
      }
      const candidates = ordinary.map(source => {
        const plan=H.fastestPlan(g,source.a,ether?.a,amps,cost,true,1,manualLey), schedule=H.fastestSchedule(g,source.a,ether?.a,amps,cost,manualLey)
        return {source,plan,schedule,eta:schedule?.eta.lt(plan.eta)?schedule.eta:plan.eta}
      }).filter(row=>row.plan).sort((a,b)=>a.eta.cmp(b.eta))
      const best = candidates[0]
      if (best) {
        const main=g.createDesign('手工核验主源',best.source.doc), ae=ether?g.createDesign('手工核验玄质源',ether.doc):undefined
        const sharing=best.schedule?.eta.lt(best.plan.eta)
        const phases=sharing?best.schedule.phases:[{currency:'joint',plan:best.plan.p}]
        const checked=phases.map(phase=>{
          const amp=amps.find(a=>a.name===phase.plan.amp)
          H.installPlan(g,main,ae,amp?g.createDesign('手工核验放大器',amp.doc):undefined,phase.plan)
          if(g.leyOpen())H.installManualLey(g)
          const delivered=H.independentProduction(g)
          const deliveryError=Math.max(...Object.keys(g.produce).map(id=>H.relativeError(g.rate(id),delivered[id]??new Decimal(0))))
          if(deliveryError>1e-8)throw new Error(`Manual blueprint mismatch: ${path}`)
          return {currency:phase.currency,plan:phase.plan,rates:stringify(delivered),deliveryError,seconds:phase.seconds?.toString()}
        })
        const remaining=Object.fromEntries(Object.entries(cost).map(([id,c])=>[id,c.sub(g.state.res[id]??0).max(0)]))
        let deliveredETA=new Decimal(0)
        for(const phase of checked){
          const rate=new Decimal(phase.rates[phase.currency]??0)
          const seconds=sharing?(remaining[phase.currency].eq(0)?new Decimal(0):rate.gt(0)?remaining[phase.currency].div(rate):new Decimal(Infinity))
            :eta(g,cost,Object.fromEntries(Object.entries(phase.rates).map(([id,v])=>[id,new Decimal(v)])))
          if(!seconds.isFinite()){deliveredETA=seconds;break}
          for(const id of Object.keys(remaining))remaining[id]=remaining[id].sub(new Decimal(phase.rates[id]??0).mul(seconds)).max(0)
          phase.seconds=seconds.toString();deliveredETA=deliveredETA.add(seconds)
        }
        hand={source:best.source.name,ether:ether?.name,leyMultiplier:manualLey,mode:sharing?'time-shared':'joint',phases:checked,eta:deliveredETA.toString(),
          speedup:originalETA.isFinite()&&deliveredETA.isFinite()&&originalETA.gt(0)&&deliveredETA.gt(0)?originalETA.div(deliveredETA).toString():null,
          fundingSpeedup:fundingETA.isFinite()&&deliveredETA.isFinite()&&fundingETA.gt(0)&&deliveredETA.gt(0)?fundingETA.div(deliveredETA).toString():null}
      }
    }
    if (originalInvestments !== JSON.stringify(g.state.upgrades) || JSON.stringify(originalCurrencies) !== JSON.stringify(stringify(g.state.res)))
      throw new Error('Analytic design audit modified investment or currency')
    const row = { path, sha256: createHash('sha256').update(plain).digest('hex'), ward: g.state.ward, hours: g.state.life.playTime / 3600,
      goal: research?.id, cost: stringify(cost), rates: stringify(actual), eta: originalETA.toString(),
      fundingETA: fundingETA.toString(), foundationRestored,
      supply: supply.map(p => ({currency:p.currency,rates:stringify(p.rates),error:p.error})), errors, hand }
    rows.push(row); console.log(JSON.stringify({ path, ward: row.ward, hours: row.hours, eta: row.eta, fundingETA: row.fundingETA, hand, maxError: Math.max(...Object.values(errors)) }))
  }
  const target = resolve(destination); mkdirSync(resolve(target, '..'), { recursive: true })
  writeFileSync(target, JSON.stringify({ economicVersion: 3, method: 'Independent Decimal DAG delivery and fixed-state hand-built families; no time advance or funding. Finite family optimum only.',
    sourceHashes,
    pricing: priceMapPath ? { kind: 'offline-training-diagnostic', path: priceMapPath,
      sha256: createHash('sha256').update(priceMapBytes).digest('hex') } : { kind: 'fixed-balance-table' }, rows }, null, 2))
} finally { await server.close() }
