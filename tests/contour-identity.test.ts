import { describe, expect, it } from 'vitest'
import '../src/content'
import { contour, ContourIndex, sameContour } from '../src/core/geometry/contour'
import { R } from '../src/core/registry'
import { anchoredShapes, buildFeatures } from '../src/core/sigil/features'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape, cleanOverlaps } from '../src/core/sigil/ops'
import { emptyDoc, type Curve, type Params } from '../src/core/sigil/types'

const ctx = defaultContext({ wardTier: 6, precision: .001, capacity: 1000 })
const seg = (x1: number,y1: number,x2: number,y2: number): Curve => ({ t:'seg',a:{x:x1,y:y1},b:{x:x2,y:y2} })
const equal = (a: Curve[],b: Curve[],tol=1e-6) => sameContour(contour(a),contour(b),tol)
const tri: Params = {cx:0,cy:0,R:.5,rot:Math.PI/2}
const eq: Params = {ax:0,ay:.5,rot:-Math.PI/2,h:.75,w:Math.sqrt(3)/4}
const eq2: Params = {ax:Math.sqrt(3)/4,ay:-.25,rot:5*Math.PI/6,h:.75,w:Math.sqrt(3)/4}
const doc = (...items: [string,Params][]) => items.reduce((d,[id,p])=>addShape(d,id,p).doc,emptyDoc())

describe('physical contour identity',()=>{
  it('keeps complete identity and the first owner across bucket borders and unbounded ink',()=>{
    const index=new ContourIndex()
    index.add(contour([seg(0,0,1,0)]))
    index.add(contour([seg(.0000005,0,1.0000005,0)]))
    expect(index.find(contour([seg(.0000007,0,1.0000007,0)]))).toBe(0)
    expect(index.find(contour([seg(.00001,0,1.00001,0)]))).toBe(-1)
    expect(index.find(contour([seg(0,0,.4,0),seg(.6,0,1,0)]))).toBe(-1)
    index.add(contour([{t:'ray',o:{x:0,y:0},d:{x:1,y:0}}]))
    expect(index.find(contour([{t:'ray',o:{x:0,y:0},d:{x:2,y:0}}]))).toBe(2)
    expect(index.find(contour([{t:'ray',o:{x:0,y:0},d:{x:-1,y:0}}]))).toBe(-1)
    index.add(contour([seg(1e11,0,1e11+1,0)]))
    expect(index.find(contour([seg(1e11+1,0,1e11,0)]))).toBe(3)
  })

  it('matches exhaustive complete-contour comparisons across coordinate ranges',()=>{
    const index=new ContourIndex(), known:ReturnType<typeof contour>[]=[]
    for(const x of [0,1e-6,1e4,9e9,-9e9,1e11]) for(const shift of [0,.0000005,.000002]) {
      const ink=contour([seg(x+shift,0,x+1+shift,0)]), expected=known.findIndex(old=>sameContour(old,ink,1e-6))
      expect(index.find(ink)).toBe(expected)
      if(expected<0){index.add(ink);known.push(ink)}
    }
    const ray=contour([{t:'ray',o:{x:0,y:0},d:{x:1,y:0}}])
    index.add(ray);known.push(ray)
    for(const ink of [ray,contour([seg(0,0,1,0)]),contour([seg(1e11,0,1e11+1,0)])])
      expect(index.find(ink)).toBe(known.findIndex(old=>sameContour(old,ink,1e-6)))
  })

  it('ignores ordering, reversal, splitting and repeated ink',()=>{
    const a=[seg(0,0,1,0),seg(1,0,1,1)]
    const b=[seg(1,1,1,0),seg(.5,0,0,0),seg(1,0,.5,0),seg(1,0,.5,0)]
    expect(equal(a,b)).toBe(true);expect(equal(b,a)).toBe(true)
  })
  it('does not mistake matching vertices, containment or gaps for a full outline',()=>{
    expect(equal([seg(0,0,1,0)],[seg(0,0,.4,0),seg(.6,0,1,0)])).toBe(false)
    expect(equal([seg(0,0,1,0)],[seg(.2,0,.8,0)])).toBe(false)
    expect(equal([seg(0,0,1,0)],[seg(0,0,.5,.1),seg(.5,.1,1,0)])).toBe(false)
  })
  it('preserves ray origins and direction while allowing subdivisions of the same half-line',()=>{
    const ray:Curve={t:'ray',o:{x:0,y:0},d:{x:1,y:0}}
    const later:Curve={t:'ray',o:{x:.5,y:0},d:{x:7,y:0}}
    expect(equal([ray],[seg(0,0,.5,0),later])).toBe(true)
    expect(equal([ray],[later])).toBe(false)
    expect(equal([ray],[{...ray,d:{x:-1,y:0}}])).toBe(false)
    expect(equal([ray],[{...ray,d:{x:1,y:1e-5}}],.01)).toBe(false)
  })
  it('compares circles geometrically and uses the requested distance tolerance',()=>{
    const c:Curve={t:'circle',c:{x:0,y:0},r:.5}
    expect(equal([c],[{...c}],0)).toBe(true)
    expect(equal([c],[{...c,r:.6}])).toBe(false)
    expect(equal([seg(0,0,1,0)],[seg(0,.0005,1,.0005)],.001)).toBe(true)
    expect(equal([seg(0,0,1,0)],[seg(0,.002,1,.002)],.001)).toBe(false)
    expect(equal([],[])).toBe(false)
  })
  it('handles every registered ordinary primitive without a type-specific equality branch',()=>{
    for(const p of R.primitives.all().filter(p=>!p.nested)) {
      const params=p.create({x:.1,y:.1},{x:.3,y:.2},{defaultSize:.3,rot:.2})
      const ink=p.geom(params).curves
      expect(equal(ink,ink.map(c=>c.t==='seg'?{...c,a:c.b,b:c.a}:c).reverse()),p.id).toBe(true)
    }
  })
})

describe('shared overlap and anchor contracts',()=>{
  it('merges equivalent isosceles representations in analysis and cleanup',()=>{
    const d=doc(['itri',eq],['itri',eq2]), f=buildFeatures(d,ctx)
    expect(f.active).toHaveLength(1);expect(anchoredShapes(f)).toHaveLength(0)
    expect(cleanOverlaps(d).doc.shapes).toHaveLength(1)
    expect(analyze(d,ctx).symmetry.n).toBe(3)
  })
  it('retains editing identities and settles identical ink as one physical entity',()=>{
    const f=buildFeatures(doc(['tri',tri],['itri',eq]),ctx)
    expect(f.active).toHaveLength(1);expect(f.shapes.map(s=>s.prim)).toEqual(['tri','itri'])
    expect(f.aliases?.get('s1')).toEqual(['s1','s2']);expect(anchoredShapes(f)).toHaveLength(0)
    expect(anchoredShapes({...f,active:[...f.active].reverse()})).toHaveLength(0)
    // Wide near-miss searches must exclude the same exact contour too.
    expect(anchoredShapes({...f,tol:.05})).toHaveLength(0)
  })
  it('allows genuine external support once for a coincident boundary',()=>{
    const d=doc(['tri',tri],['itri',eq],['circle',{cx:0,cy:0,r:.5}])
    expect(anchoredShapes(buildFeatures(d,ctx)).map(s=>s.prim)).toEqual(['tri'])
  })
  it('rejects coincident support but keeps ward contacts and independent support from several shapes',()=>{
    const d=doc(['segment',{x1:-.5,y1:0,x2:.5,y2:0}],['segment',{x1:-.2,y1:0,x2:.2,y2:0}])
    expect(anchoredShapes(buildFeatures(d,ctx))).toHaveLength(0)
    const multi=doc(['segment',{x1:-.5,y1:0,x2:.5,y2:0}],
      ['circle',{cx:-.5,cy:.2,r:.2}],['circle',{cx:.5,cy:.2,r:.2}])
    expect(anchoredShapes(buildFeatures(multi,ctx)).map(s=>s.id)).toContain('s1')
    const ward=doc(['segment',{x1:-1,y1:0,x2:1,y2:0}])
    expect(anchoredShapes(buildFeatures(ward,ctx))).toHaveLength(1)
  })
  it('preserves child identities when reference rings alone coincide',()=>{
    const a={did:1,cx:0,cy:0,r:.5,rot:0},b={...a,did:2}
    expect(R.primitives.must('sub').same(a,b,.001)).toBe(false)
    expect(cleanOverlaps(doc(['sub',a],['sub',b])).doc.shapes).toHaveLength(2)
  })
  it('invalidates anchor cache facts after geometry edits',()=>{
    const f=buildFeatures(doc(['tri',tri],['itri',eq]),ctx)
    expect(anchoredShapes(f)).toHaveLength(0)
    const other=f.shapes[1]
    const changed={...f,active:[f.active[0],{...other,active:true,geom:{...other.geom,
      curves:[...other.geom.curves,seg(0,.5,0,-.5)]}}]}
    expect(anchoredShapes(changed).map(s=>s.id)).not.toContain('s1')
    changed.active[1].geom.curves = [{t:'circle',c:{x:0,y:0},r:.5}]
    expect(anchoredShapes(changed).map(s=>s.id)).toContain('s1')
  })
  it('applies one discount per eligible shape and retains intersection load',()=>{
    const d=doc(['tri',tri],['itri',eq]), a=analyze(d,ctx)
    expect(a.lines.find(l=>l.rule==='ld.anchor')).toBeUndefined()
    expect(a.load).toBeCloseTo(1.2+a.features.points.length*.05,3)
  })
})
