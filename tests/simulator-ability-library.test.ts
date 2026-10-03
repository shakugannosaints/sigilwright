import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { compactAbilityLibrary,keepAbilityDesign,keepProductionDesign } from '../tools/simulator/ability-library'
import { fireStack,roseChambers } from '../tools/simulator/growth-designs'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { plainGeneratorQuality } from '../tools/simulator/plain-kind-cache'

describe('simulator fixed-benchmark gallery',()=>{
  it('reuses zero generator quality across capacity changes, then rechecks edited geometry',()=>{
    const g=new Game(),quality=plainGeneratorQuality(),id=g.createDesign('amp',addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.7}).doc)
    expect(quality(g,id)).toBe(0)
    let calls=0;const analyze=g.analysisFor.bind(g);g.analysisFor=did=>{calls++;return analyze(did)}
    g.state.upgrades['u.capacity']=3;g.invalidate()
    expect(quality(g,id)).toBe(0);expect(calls).toBe(0)
    g.saveDesign(id,fireStack(2));expect(quality(g,id)).toBe(g.designQuality(id));expect(quality(g,id)).toBeGreaterThan(0)
  })
  it('reuses identical production candidates while preserving different inscriptions',()=>{
    const g=new Game(),library=compactAbilityLibrary(g),doc=fireStack(3)
    const id=keepProductionDesign(g,library,{...doc,ins:{text:'ABC'}})
    expect(keepProductionDesign(g,library,JSON.parse(JSON.stringify({...doc,ins:{text:'ABC'}})))).toBe(id)
    expect(keepProductionDesign(g,library,{...doc,ins:{text:'XYZ'}})).not.toBe(id)
    expect(g.state.designOrder).toHaveLength(2)
  })
  it('shares identical geometry without changing production candidates',()=>{
    const g=new Game(),library=compactAbilityLibrary(g),doc=roseChambers(3)
    const id=keepAbilityDesign(g,library,'audit curve ability plain',doc)
    expect(keepAbilityDesign(g,library,'audit curve ability ABC',{...doc,ins:{text:'ABC'}})).toBe(id)
    expect(keepAbilityDesign(g,library,'audit nesting ability XYZ',{...doc,ins:{text:'XYZ'}})).toBe(id)
    expect(g.state.designOrder).toEqual([id])
    expect(g.state.designs[id].doc.ins).toBeUndefined()
  })
  it('retains referenced, supplied and collected IDs, real delivery, fixed quality and investments',()=>{
    const g=new Game();g.state.ward=4;g.state.research=['r.rose','r.ins','r.sub']
    g.state.rules=Object.fromEntries(R.rules.all().map(r=>[r.id,'mastered']));g.invalidate()
    const doc=roseChambers(3),plain=g.createDesign('audit curve ability plain',doc)
    const referenced=g.createDesign('audit curve ability reference',{...doc,ins:{text:'ABC'}})
    const supplied=g.createDesign('audit curve ability supplied',{...doc,ins:{text:'XYZ'}})
    const unused=g.createDesign('audit curve ability duplicate',{...doc,ins:{text:'QRS'}})
    const child=addShape(emptyDoc(),'sub',{did:Number(referenced.slice(1)),cx:0,cy:0,r:.8,rot:0}).doc
    g.createDesign('actual child',child)
    const main=g.createDesign('actual main',fireStack(2))
    g.setBlueprint({nodes:[{id:'g',type:'sigil',design:main,x:0,y:0},{id:'c',type:'condenser',x:1,y:0}],
      links:[{id:'l',from:'g',fromPort:'fire',to:'c',toPort:'in'}]})
    g.state.supplyPlans.insight={name:'held',blueprint:{nodes:[{id:'g',type:'sigil',design:supplied,x:0,y:0}],links:[]},ley:g.state.ley}
    const before=g.rate('mana'),quality=g.bestCurveP(),investment=JSON.stringify(g.state.upgrades),funds=JSON.stringify(g.state.res)
    compactAbilityLibrary(g)
    expect(g.state.designs[unused]).toBeUndefined();expect(g.state.designs[plain]).toBeUndefined()
    expect(g.state.designs[referenced]).toBeDefined();expect(g.state.designs[supplied]).toBeDefined()
    expect(g.rate('mana').eq(before)).toBe(true);expect(g.bestCurveP()).toBe(quality)
    expect(JSON.stringify(g.state.upgrades)).toBe(investment);expect(JSON.stringify(g.state.res)).toBe(funds)
  })
})
