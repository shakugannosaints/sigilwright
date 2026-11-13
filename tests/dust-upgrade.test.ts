import {describe,expect,it} from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {deserialize,serialize} from '../src/core/save/save'
import {layeredFlow,zeroFlow} from '../src/core/graph/types'
import {amplifierCapacity} from '../src/content/economy/nodes'
import {circleAmp,fireStack} from '../tools/audits/manual-economy-model'
import {BlueprintPreviewEngine} from '../src/ui/blueprint/blueprintPreviewEngine'
import {fmt} from '../src/core/math/format'
import {blueprintPreviewKey,unpackBlueprintPreview} from '../src/ui/blueprint/blueprintPreview'

const buy=(g:Game)=>{
  const price=g.upgradeCost('u.dust')
  g.state.res.dust=g.state.res.dust.add(price)
  expect(g.buyUpgrade('u.dust')).toBe(true)
  expect(g.state.res.dust.eq(0)).toBe(true)
}
const game=()=>{const g=new Game();g.state.ward=2;g.state.research.push('r.amplifier');g.invalidate();return g}
const close=(a:Decimal,b:Decimal)=>expect(a.div(b).toNumber()).toBeCloseTo(1,11)
const analysis=(g:Game)=>({...g.analyzeDoc(circleAmp(1)),m:3,
  T:100/amplifierCapacity({stats:g.stats,analysis:{kind:'amplifier',T:1}}).toNumber()})

describe('sand current upgrades real amplifier throughput',()=>{
  it.each([10,1000,1e9])('applies the purchased throughput with input %s',input=>{
    const g=game(),a=analysis(g)
    const env=()=>({stats:g.stats,analysis:a,unit:new Decimal(1),inv:1,k:1})
    const solve=()=>R.nodes.must('sigil').solve({id:'amp',type:'sigil',x:0,y:0},{in:{...zeroFlow(),fire:input}},env())
    const before=solve();buy(g);const after=solve()
    close(amplifierCapacity(env()),new Decimal(115))
    close(new Decimal(after.info.T),new Decimal(before.info.T).mul(1.15))
    close(new Decimal(before.out.out.fire),new Decimal(input+Math.min(input,100)*2))
    close(new Decimal(after.out.out.fire),new Decimal(input+Math.min(input,115)*2))
    expect(after.info.m).toBe(before.info.m)
    if(input===1e9){
      expect(new Decimal(after.out.out.fire).gt(before.out.out.fire)).toBe(true)
      expect(fmt(after.out.out.fire)).toBe(fmt(before.out.out.fire))
    }
  })
  it('shares the increased budget across mixed elements and respects exhausted chains',()=>{
    const g=game(),a=analysis(g)
    const input={...zeroFlow(),fire:1000,water:1000}
    const solve=(blocked=false)=>R.nodes.must('sigil').solve({id:'amp',type:'sigil',x:0,y:0},
      {in:blocked?layeredFlow(new Map([[g.stats.get('amp.chain'),input]])):input},
      {stats:g.stats,analysis:a,unit:new Decimal(1),inv:1,k:1})
    const before=solve();buy(g);const after=solve(),blocked=solve(true)
    const total=(r:typeof after)=>new Decimal(r.out.out.fire).add(r.out.out.water)
    close(total(before),new Decimal(2200));close(total(after),new Decimal(2230))
    close(total(blocked),new Decimal(2000))
    close(new Decimal(blocked.info.T),new Decimal(115))
  })
  it('updates warm native production, snapshot preview and reloaded saves after real purchases',()=>{
    const g=game();g.state.upgrades['u.aff.fire']=50;g.state.upgrades['u.slots']=2;g.invalidate()
    const source=g.createDesign('source',fireStack(3)),amp=g.createDesign('amplifier',circleAmp(3))
    g.setBlueprint({nodes:[{id:'source',type:'sigil',design:source,cfg:{combined:1},x:0,y:0},
      {id:'amp',type:'sigil',design:amp,x:1,y:0},{id:'sink',type:'condenser',x:2,y:0}],
    links:[{id:'in',from:'source',fromPort:'out',to:'amp',toPort:'in'},
      {id:'out',from:'amp',fromPort:'out',to:'sink',toPort:'in'}]})
    const measure=(owner:Game)=>({T:amplifierCapacity(owner.nodeEnv(owner.state.blueprint.nodes[1])),mana:owner.rate('mana')})
    const before=measure(g),engine=new BlueprintPreviewEngine(),oldKey=blueprintPreviewKey(g)
    engine.evaluate({seq:1,key:oldKey,snapshot:serialize(g.state)})
    for(let level=1;level<=3;level++){
      buy(g);const current=measure(g),loaded=measure(new Game(deserialize(serialize(g.state))))
      close(current.T,before.T.mul(Decimal.pow(1.15,level)))
      expect(current.mana.gt(before.mana)).toBe(true)
      close(current.T,loaded.T);close(current.mana,loaded.mana)
      const key=blueprintPreviewKey(g);expect(key).not.toBe(oldKey)
      const display=unpackBlueprintPreview(engine.evaluate({seq:level+1,key,snapshot:serialize(g.state)}).preview!)
      close(g.unitD(display.nodes.get('amp')!.info.T),current.T)
    }
  })
})
