import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R,defineResearch } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { serialize,deserialize } from '../src/core/save/save'
import { goalStatus } from '../src/core/economy/goals'
import { cleanSupplyPlans } from '../src/core/economy/supply'

const goal='test.supply-goal'
defineResearch({id:goal,nameKey:goal,descKey:goal,branch:'system',tier:3,col:0,row:0,icon:'research',cost:{},requires:[],unlocks:{},mods:[]})
function setup() {
  const g=new Game();g.state.ward=3;g.state.flags.altar=1
  g.state.research=['r.pent','r.splitter','r.amplifier','r.sub']
  g.state.rules=Object.fromEntries(R.rules.all().map(r=>[r.id,'mastered']))
  for (const f of R.familiars.all()) g.state.familiars[f.id]=false
  g.state.familiars['fam.queue']=true;g.invalidate()
  const main=g.createDesign('main',addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.8,rot:0}).doc)
  const ether=g.createDesign('ether',addShape(emptyDoc(),'pent',{cx:0,cy:0,R:.8,rot:0}).doc)
  const plan=(design:string,to:string,port:string)=>({nodes:[{id:'g',type:'sigil',design,x:0,y:0},{id:'c',type:to,x:1,y:0}],
    links:[{id:'l',from:'g',fromPort:port,to:'c',toPort:'in'}]})
  g.setBlueprint(plan(main,'altar','fire'));expect(g.saveSupplyPlan('insight','洞见')).toBe(true)
  g.setBlueprint(plan(ether,'condenser','aether'));expect(g.saveSupplyPlan('aether','玄质')).toBe(true)
  g.setBlueprint(g.state.supplyPlans.insight.blueprint)
  const i=g.supplyRates(g.state.supplyPlans.insight).insight,a=g.supplyRates(g.state.supplyPlans.aether).aether
  expect(i.gt(0)).toBe(true);expect(a.gt(0)).toBe(true)
  R.research.must(goal).cost={insight:i.mul(10),aether:a.mul(10)}
  g.enqueueGoal({kind:'research',id:goal});return g
}
describe('goal-directed supply configurations',()=>{
  it('uses a plan by its real delivery and restores paid mana investment before pure aether funding',()=>{
    const g=setup(),main=g.state.supplyPlans.insight.blueprint.nodes[0].design!
    g.state.research.push('r.fusion');g.state.familiars['fam.workshop']=true;g.state.life.reforges=1
    const paid=3;g.state.flags['rebuild.u.condense']=paid;g.invalidate()
    const bp={nodes:[{id:'g',type:'sigil',design:main,x:0,y:0},{id:'c',type:'condenser',x:1,y:0}],
      links:[{id:'l',from:'g',fromPort:'fire',to:'c',toPort:'in'}]}
    // The saved label is insight; its actual legal delivery is mana.
    g.setBlueprint(bp);expect(g.saveSupplyPlan('insight','恢复生产')).toBe(true)
    g.setBlueprint(g.state.supplyPlans.aether.blueprint)
    R.research.must(goal).cost={aether:g.rate('aether').mul(1000)}
    expect(g.rate('mana').eq(0)).toBe(true)
    expect(g.supplyGoalCost(g.researchCost(goal)).mana.gt(0)).toBe(true)
    g.setAutomation({supply:true});g.tick(100)
    expect(g.state.upgrades['u.condense']).toBeGreaterThanOrEqual(paid)
    expect(g.recoveryInvestmentsReady()).toBe(true)
    expect(g.state.res.aether.gt(0)).toBe(true)
    expect(g.hasResearch(goal)).toBe(false)
  })
  it('leaves manual production unchanged until explicitly enabled',()=>{
    const g=setup(),rate=g.rate('insight'),before=serialize(g.state)
    expect(g.state.automation.supply).toBe(false)
    g.goalFunding(g.researchCost(goal));g.supplyRates(g.state.supplyPlans.aether)
    expect(serialize(g.state)).toBe(before)
    expect(g.rate('insight').eq(rate)).toBe(true)
    g.tick(20);expect(g.hasResearch(goal)).toBe(false);expect(g.state.res.aether.eq(0)).toBe(true)
  })
  it('shares one full chain in time and uses the same online/offline clock',()=>{
    const g=setup();g.setAutomation({supply:true})
    const expected=goalStatus(g,g.activeGoal()!).eta.toNumber()
    expect(expected).toBeGreaterThan(10);expect(expected).toBeLessThanOrEqual(20)
    expect(goalStatus(g,g.activeGoal()!).missing).toEqual([])
    const coarse=new Game(deserialize(serialize(g.state))),fine=new Game(deserialize(serialize(g.state)))
    const a:number[]=[],b:number[]=[]
    coarse.bus.on('research:done',()=>a.push(coarse.state.life.playTime));fine.bus.on('research:done',()=>b.push(fine.state.life.playTime))
    coarse.tick(21);for(let i=0;i<42;i++)fine.tick(.5)
    expect(coarse.hasResearch(goal)).toBe(true);expect(fine.hasResearch(goal)).toBe(true)
    expect(coarse.state.res.insight.eq(fine.state.res.insight)).toBe(true)
    expect(coarse.state.res.aether.sub(fine.state.res.aether).abs().div(coarse.state.res.aether.max(1)).lt(1e-12)).toBe(true)
    expect(a).toEqual(b)
    expect(coarse.state.upgrades).toEqual(fine.state.upgrades)
  })
  it('suspends a deleted source and cleans damaged optional configurations',()=>{
    const g=setup(),p=g.state.supplyPlans.aether
    expect(cleanSupplyPlans({aether:p,bad:p})).toEqual({aether:p})
    expect(cleanSupplyPlans({aether:{...p,blueprint:{nodes:[null],links:[]}}})).toEqual({})
    expect(cleanSupplyPlans({aether:{...p,blueprint:{nodes:p.blueprint.nodes,links:[...p.blueprint.links,{id:'cycle',from:'c',to:'g',fromPort:'out',toPort:'in'}]}}})).toEqual({})
    g.deleteDesign(p.blueprint.nodes[0].design!)
    expect(g.supplyPlanValid(p)).toBe(false)
    g.setAutomation({supply:true})
    expect(goalStatus(g,g.activeGoal()!).missing).toContain('aether')
  })
  it('invalidates cached validity and delivery when a referenced drawing changes',()=>{
    const g=setup(),plan=g.state.supplyPlans.insight,id=plan.blueprint.nodes[0].design!
    const initial=g.supplyRates(plan).insight
    expect(g.supplyRates(plan)).toBe(g.supplyRates(plan))
    const changed=addShape(addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.8,rot:0}).doc,'tri',{cx:0,cy:0,R:.8,rot:Math.PI/3}).doc
    g.saveDesign(id,changed)
    expect(g.supplyRates(plan).insight.eq(initial)).toBe(false)
    g.saveDesign(id,addShape(emptyDoc(),'rose',{cx:0,cy:0,R:.8,rot:0,n:5}).doc)
    expect(g.supplyPlanValid(plan)).toBe(false)
  })
  it('keeps a faster simultaneous configuration and skips rejected half-second switches',()=>{
    const g=setup(),i=g.state.supplyPlans.insight.blueprint,a=g.state.supplyPlans.aether.blueprint
    g.state.upgrades['u.slots']=1;g.invalidate()
    g.setBlueprint({nodes:[...i.nodes,...a.nodes.map(n=>({...n,id:`a-${n.id}`}))],
      links:[...i.links,...a.links.map(l=>({...l,id:`a-${l.id}`,from:`a-${l.from}`,to:`a-${l.to}`}))]})
    const current=JSON.stringify(g.state.blueprint);g.setAutomation({supply:true})
    expect(goalStatus(g,g.activeGoal()!).eta.toNumber()).toBeCloseTo(10,8)
    let pulses=0;const act=g.runFamiliars.bind(g);g.runFamiliars=()=>{pulses++;act()}
    g.tick(9);expect(pulses).toBe(0);expect(JSON.stringify(g.state.blueprint)).toBe(current)
    g.tick(1);expect(g.hasResearch(goal)).toBe(true);expect(pulses).toBeLessThanOrEqual(2)
  })
  it('keeps enormous funding horizons in Decimal instead of reporting missing income',()=>{
    const g=setup();g.setAutomation({supply:true})
    R.research.must(goal).cost={insight:'1e1000000',aether:'1e1000000'}
    const status=goalStatus(g,g.activeGoal()!)
    expect(status.eta.isFinite()).toBe(true);expect(status.eta.gt('1e999990')).toBe(true)
    expect(status.missing).toEqual([]);expect(status.seconds).toBe(Infinity)
  })
  it('finishes a thousand huge-number goals in one accelerated year without capping funds',()=>{
    const g=setup(),id='test.supply-long'
    g.state.upgrades['u.insight']=20_000_000;g.invalidate()
    const insight=g.supplyRates(g.state.supplyPlans.insight).insight,aether=g.supplyRates(g.state.supplyPlans.aether).aether
    expect(insight.gt('1e100000')).toBe(true)
    defineResearch({id,nameKey:id,descKey:id,branch:'system',tier:3,col:0,row:0,icon:'research',
      cost:{insight:insight.mul(3),aether:aether.mul(4)},levels:1000,requires:[],unlocks:{},mods:[]})
    g.setAutomation({queue:[{kind:'research',id}],supply:true})
    g.tick(365*86400)
    expect(g.researchLevel(id)).toBe(1000);expect(g.state.automation.queue).toEqual([])
    expect(g.state.life.playTime).toBe(365*86400)
    expect(Object.values(g.state.res).every(n=>n.isFinite()&&!n.isNan())).toBe(true)
    const saved=serialize(g.state),restored=serialize(deserialize(saved))
    expect(serialize(deserialize(restored))).toBe(restored)
    expect(new Game(deserialize(saved)).rate('insight').eq(g.rate('insight'))).toBe(true)
  },30_000)
})
