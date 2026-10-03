import {describe,expect,it} from 'vitest'
import '../src/content'
import {R} from '../src/core/registry'
import {analyze,defaultContext} from '../src/core/sigil/analyze'
import {detectCurioUncached} from '../src/content/named/curios'
import {symmetryGeometry,symmetryGeometryUncached} from '../src/core/sigil/symmetry-geometry'
import {addShape} from '../src/core/sigil/ops'
import {emptyDoc} from '../src/core/sigil/types'
import {subInfoFromAnalysis} from '../src/core/sigil/sub-contract'
import {starglowFactsUncached} from '../src/content/rules/structure'
import {fireStack} from '../tools/simulator/growth-designs'

const ctx=defaultContext({wardTier:6,capacity:2000,precision:.005,symCap:40})
describe('bounded pure geometric detection caches',()=>{
  it('keeps the original enclosure, tie order and current starglow research coefficient',()=>{
    const rule=R.rules.must('st.starglow')
    for(const copies of [1,2,4]){
      const f=analyze(fireStack(5,.5,copies),ctx).features
      const compare=(per:number)=>{
        const current={...ctx,tune:(k:string,d:number)=>k==='st.starglow.per'?per:d}
        const expected=starglowFactsUncached(f).map(s=>({core:f.cores[s.core].id,mul:1+per*s.n,value:s.n,
          highlight:[...f.cores[s.core].shapeIds,...s.ids]}))
        expect(rule.evaluate(f,current)).toEqual(expected)
      }
      compare(.12);compare(1.7);f.tol=.15;compare(.7)
      if(f.cores[0]){f.cores[0].vertices[0]={x:.95,y:.85};compare(.7)}
    }
  })
  it('matches cold curio detectors on every atlas sample and economic context',()=>{
    const curios=R.named.all().filter(n=>n.minor)
    for(const sample of R.named.all().filter(n=>n.sample)) {
      const doc=sample.sample!(),f=analyze(doc,ctx).features
      expect(f.detectionKeys).toBeUndefined()
      for(const detector of curios) {
        const expected=detectCurioUncached(detector.id,f)
        expect(detector.detect(f),`${sample.id}/${detector.id}`).toEqual(expected)
        const warm=detector.detect(f)
        if(warm?.length)warm.reverse()
        expect(detector.detect(f)).toEqual(expected)
      }
      const changed=analyze(doc,{...ctx,capacity:25,symCap:12,tune:(_k,f)=>f*1.1}).features
      for(const detector of curios)expect(detector.detect(changed)).toEqual(detectCurioUncached(detector.id,changed))
    }
  },30000)
  it('reads changed parameters, geometry and tolerance rather than feature object identity',()=>{
    const n=R.named.must('named.c.sun'),doc=n.sample!(),f=analyze(doc,ctx).features
    expect(n.detect(f)).toEqual(detectCurioUncached(n.id,f))
    f.src.get(f.active[0].id)!.p.a+=.3
    expect(n.detect(f)).toEqual(detectCurioUncached(n.id,f))
    f.tol=.15
    expect(n.detect(f)).toEqual(detectCurioUncached(n.id,f))
  })
  it('matches recursive cold symmetry and observes mutations inside a resolved child',()=>{
    const doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.8,rot:0}).doc
    const child=subInfoFromAnalysis(analyze(doc,ctx))!
    const outer=addShape(doc,'sub',{cx:0,cy:0,r:.3,rot:.371,did:1}).doc
    const resolver={sub:()=>child}
    const compare=()=>{
      const cold=symmetryGeometryUncached(outer.shapes,resolver),warm=symmetryGeometry(outer.shapes,resolver)
      expect({order:warm.order,axis:warm.axis}).toEqual({order:cold.order,axis:cold.axis})
    }
    compare();compare()
    child.geometry!.shapes[0].p.cx=.15;compare()
    child.geometry!.order=1;compare()
    const missing={sub:()=>null}
    expect(symmetryGeometry(outer.shapes,missing).order).toBe(symmetryGeometryUncached(outer.shapes,missing).order)
    for(const n of R.named.all().filter(n=>n.sample)){
      const shapes=n.sample!().shapes,cold=symmetryGeometryUncached(shapes),warm=symmetryGeometry(shapes)
      expect({order:warm.order,axis:warm.axis},n.id).toEqual({order:cold.order,axis:cold.axis})
    }
  },30000)
})
