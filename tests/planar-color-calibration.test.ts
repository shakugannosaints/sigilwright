import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { StatSheet } from '../src/core/stats/stats'
import { ELEMENTS, emptyDoc, type ElementId } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import { zeroFlow, layeredFlow, flowDepths } from '../src/core/graph/types'
import { amplify, type DFlow } from '../tools/audits/manual-economy-model'
import { colorCalibrationDoc, colorOrbit } from '../tools/audits/planar-color-policy'

describe('planar calibration has the same rights and physical throughput as the player', () => {
  it('never invents a palette or a tool while drawing calibration sources', () => {
    const g = new Game(), doc = addShape(emptyDoc(), 'tri', { cx:0, cy:0, R:.3, rot:0 }).doc
    expect(colorCalibrationDoc(g, doc, 'fire')).toBe(doc)
    expect(colorOrbit(g, 'fire', 4)).toBeUndefined()
    g.state.research.push('r.coating.entry'); g.invalidate()
    expect(colorCalibrationDoc(g, doc, 'aether')).toBe(doc)
    const painted = colorCalibrationDoc(g, doc, 'fire')
    expect(painted.shapes[0].paint?.[0].color).toBe('fire')
    expect(g.economicForDoc(painted)!.output.fire.gt(g.economicForDoc(doc)!.output.fire)).toBe(true)
    expect(g.state.research).toEqual(['r.coating.entry'])
    g.state.research.push('r.coating.law.symmetry', 'r.coating.tool.section'); g.invalidate()
    const orbit = colorOrbit(g, 'fire', 4)!
    expect(g.economicForDoc(orbit)!.paint!.lines.some(l => l.law === 'symmetry' && l.active && l.gain > 0)).toBe(true)
  })
  it('can paint a late-campaign amplifier without charging distinct circles as coincident stroke work',()=>{
    const g=new Game();g.state.research.push('r.coating.entry');g.invalidate()
    let doc=emptyDoc()
    for(let i=0;i<400;i++)doc=addShape(doc,'circle',{cx:0,cy:0,r:.1+.8*i/400}).doc
    const painted=colorCalibrationDoc(g,doc,'fire',true)
    expect(painted.shapes.every(s=>s.paint?.[0].color==='fire')).toBe(true)
    const coincident={...doc,shapes:doc.shapes.map(s=>({...s,p:{...s.p,r:.2}}))}
    expect(()=>colorCalibrationDoc(g,coincident,'fire',true)).toThrow('paint.budget')
  })

  it.each([0, .001, .25])('independently verifies the shared colored throughput with legacy follow %s', follow => {
    const stats = new StatSheet(new Map(R.stats.all().map(s => [s.id,s])), [
      { stat:'amp.follow', op:'set', value:follow, source:'fixture' },
      { stat:'amp.chain', op:'set', value:4, source:'fixture' },
      { stat:'amp.fullDepth', op:'set', value:1, source:'fixture' },
      { stat:'amp.efficiency', op:'set', value:.6, source:'fixture' },
    ])
    for (const m of [3, 1e9]) for (const magnitude of [1e-6, 1e20]) for (const ley of [1,1.8]) {
      const g = { stats } as Game, a = { kind:'amplifier' as const, m, T:10,
        economy:{ paint:{ version:1 as const, complete:true, used:16, budget:48, dilution:1, lines:[],source:{},fusion:{},amplifier:{ capacity:14, follow:1.3 } } } }
      const input = Object.fromEntries(ELEMENTS.map((e,i) => [e,new Decimal(magnitude).mul(i+1)])) as Record<ElementId,Decimal>
      let expected:DFlow = input, actual = layeredFlow(new Map([[0,input]]))
      for (let stage=0;stage<6;stage++) {
        expected = amplify(g, expected, a, ley).flow
        actual = R.nodes.must('sigil').solve({ id:'a',type:'sigil',x:0,y:0 }, { in:actual },
          { stats, analysis:{ ...a,m:a.m*ley } as never, unit:new Decimal(1), aetherUnit:new Decimal(1), inv:1,k:1 }).out.out
        for (const e of ELEMENTS) expect(new Decimal(actual[e]).div(expected[e]).toNumber()).toBeCloseTo(1,10)
      }
      expect([...flowDepths(actual).keys()]).toEqual([4])
      expect(new Decimal(actual.fire).gt(zeroFlow().fire)).toBe(true)
    }
  })
})
