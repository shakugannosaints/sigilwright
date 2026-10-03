/** Frozen-state analytic check: no campaign clock, currency grants or strategy imports. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { simulationLoader } from '../simulator/loader.mjs'

const [destination, ...files] = process.argv.slice(2)
if (!destination || !files.length) throw new Error('node tools/audits/v3-state-audit.mjs <output.json> <checkpoint.txt[.gz]> ...')
const server = await simulationLoader()
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const H = await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const { Decimal } = H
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
    let hand
    if (process.env.AUDIT_BUILDS !== '0') {
      const families = H.manualFamilies(g), minimum = Math.max(.01, g.precision())
      for (const ratio of [.5, 1 / Math.sqrt(2), .8]) for (const copies of [1, 2]) {
        const depth = Math.max(1, Math.floor(Math.log(minimum / .94) / Math.log(ratio)) + 1)
        families.push({ name: `手工共圆 ${ratio}/${depth}/${copies}`, doc: H.fireStack(depth, ratio, copies, .94, minimum) })
      }
      for (const id of ['el-aether', Object.values(g.state.designs).find(d => d.name === 'sim')?.id])
        if (id && g.state.designs[id]) families.push({ name: `已保存 ${id}`, doc: g.state.designs[id].doc })
      const evaluated = families.map(f => ({ ...f, a: g.analyzeDoc(f.doc) })).filter(f => f.a.kind === 'generator')
      const ordinary = [...evaluated].sort((a,b) => {
        const x = H.physicalGenerator(g, a.a), y = H.physicalGenerator(g, b.a)
        return Object.entries(y).filter(([id])=>id!=='aether').reduce((s,[,v])=>s.add(v),new Decimal(0))
          .cmp(Object.entries(x).filter(([id])=>id!=='aether').reduce((s,[,v])=>s.add(v),new Decimal(0)))
      }).slice(0, 3)
      const ether = evaluated.filter(f=>H.physicalGenerator(g,f.a).aether.gt(0))
        .sort((a,b)=>H.physicalGenerator(g,b.a).aether.cmp(H.physicalGenerator(g,a.a).aether))[0]
      const amps = H.manualAmps(g).map(f => ({ name: f.name, a: g.analyzeDoc(f.doc), doc: f.doc })).filter(f => f.a.kind === 'amplifier')
        .filter((a,i,all)=>!all.some((b,j)=>j!==i && b.a.m >= a.a.m && b.a.T >= a.a.T && (b.a.m>a.a.m || b.a.T>a.a.T || j<i)))
      const candidates = ordinary.map(source => {
        const plan=H.fastestPlan(g,source.a,ether?.a,amps,cost,true,1), schedule=H.fastestSchedule(g,source.a,ether?.a,amps,cost)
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
        hand={source:best.source.name,ether:ether?.name,mode:sharing?'time-shared':'joint',phases:checked,eta:deliveredETA.toString(),
          speedup:originalETA.isFinite()&&deliveredETA.isFinite()&&originalETA.gt(0)&&deliveredETA.gt(0)?originalETA.div(deliveredETA).toString():null}
      }
    }
    if (originalInvestments !== JSON.stringify(g.state.upgrades) || JSON.stringify(originalCurrencies) !== JSON.stringify(stringify(g.state.res)))
      throw new Error('Analytic design audit modified investment or currency')
    const row = { path, sha256: createHash('sha256').update(plain).digest('hex'), ward: g.state.ward, hours: g.state.life.playTime / 3600,
      goal: research?.id, cost: stringify(cost), rates: stringify(actual), eta: originalETA.toString(), errors, hand }
    rows.push(row); console.log(JSON.stringify({ path, ward: row.ward, hours: row.hours, eta: row.eta, hand, maxError: Math.max(...Object.values(errors)) }))
  }
  const target = resolve(destination); mkdirSync(resolve(target, '..'), { recursive: true })
  writeFileSync(target, JSON.stringify({ economicVersion: 3, method: 'Independent Decimal DAG delivery and fixed-state hand-built families; no time advance or funding. Finite family optimum only.', rows }, null, 2))
} finally { await server.close() }
