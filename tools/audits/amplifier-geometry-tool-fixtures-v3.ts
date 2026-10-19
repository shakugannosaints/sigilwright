/** Real editor geometry APIs, used only by the independent experiment runner. */
import '../../src/content/primitives/shapes'
import '../../src/content/primitives/lines'
import '../../src/content/constructs'
import { R } from '../../src/core/registry'
import { addShape, applyConstruct, transformShapes } from '../../src/core/sigil/ops'
import { emptyDoc, type SigilDoc } from '../../src/core/sigil/types'
import { xfRotate, xfTranslate, xfScale } from '../../src/core/sigil/xf'
import { dist, polar, type V2 } from '../../src/core/math/vec'
import { buildAngles, buildSnapIndex, snapPoint, snapMove } from '../../src/ui/studio/snap'

interface Worksheet {
  circles: {x:number;y:number;r:number}[]
  lines: {a:V2;b:V2}[]
  seals: {n:number;k:number;r:number;phase:number;c:V2}[]
  roses: {n:number;r:number;phase:number}[]
  moons: never[]
}
const O={x:0,y:0},TAU=2*Math.PI
function ink(doc:SigilDoc):Worksheet {
  const d:Worksheet={circles:[],lines:[],seals:[],roses:[],moons:[]}
  for(const s of doc.shapes)if(!s.guide)for(const c of R.primitives.must(s.prim).geom(s.p).curves) {
    if(c.t==='circle')d.circles.push({...c.c,r:c.r})
    if(c.t==='seg')d.lines.push({a:c.a,b:c.b})
  }
  return d
}
function join(...ds:Worksheet[]):Worksheet {
  return {circles:ds.flatMap(d=>d.circles),lines:ds.flatMap(d=>d.lines),seals:ds.flatMap(d=>d.seals),roses:ds.flatMap(d=>d.roses),moons:[]}
}
function layer(n:number,k:number,r:number,phase:number) {
  let doc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r}).doc
  const index=buildSnapIndex(doc),angles=buildAngles([{divisions:n,offset:phase*180/Math.PI}])
  const points=[phase,phase+TAU*k/n].map(a=>{
    const p=polar(r,a),cursor={x:p.x+.00007,y:p.y-.00009}
    return snapPoint(cursor,index,{radius:.001,angles,origin:O}).p
  })
  const source=addShape(doc,'segment',{x1:points[0].x,y1:points[0].y,x2:points[1].x,y2:points[1].y})
  doc=applyConstruct(source.doc,source.id,'rotate',{n,px:0,py:0}).doc
  const worksheet=ink(doc)
  worksheet.seals.push({n,k,r,phase:Math.atan2(points[0].y,points[0].x),c:O})
  return {doc,worksheet}
}
function transformed(source:Worksheet,doc:SigilDoc,angle=0,scale=1) {
  const d=ink(doc)
  d.seals=source.seals.map(w=>({...w,r:w.r*scale,phase:w.phase+angle,c:xfRotate(angle).point(w.c)}))
  d.roses=source.roses.map(w=>({...w,r:w.r*scale,phase:w.phase+angle}))
  return d
}
export function editorFixtures() {
  const fixtures:{id:string;source:Worksheet;reference:Worksheet;editorDoc?:SigilDoc;details:Record<string,unknown>}[]=[]
  const root=layer(9,2,.82,.17)
  fixtures.push({id:'angular-snap-and-rotate-copy',source:root.worksheet,reference:root.worksheet,editorDoc:root.doc,details:{api:['snapPoint','buildAngles','applyConstruct(rotate)'],copies:9}})
  let rotated=root.doc
  const ids=rotated.shapes.map(s=>s.id)
  for(let i=0;i<240;i++)rotated=transformShapes(rotated,ids,xfRotate(15*Math.PI/180,O))
  fixtures.push({id:'240-fifteen-degree-rotations',source:transformed(root.worksheet,rotated),reference:root.worksheet,editorDoc:rotated,details:{api:['transformShapes','xfRotate'],steps:240,totalDegrees:3600}})
  const arbitrary=transformShapes(root.doc,ids,xfRotate(.371,O))
  fixtures.push({id:'arbitrary-rotation',source:transformed(root.worksheet,arbitrary,.371),reference:root.worksheet,editorDoc:arbitrary,details:{api:['transformShapes','xfRotate'],angle:.371}})
  let small=transformShapes(root.doc,ids,xfScale(.2,O))
  for(let i=0;i<24;i++)small=transformShapes(small,ids,xfRotate(15*Math.PI/180,O))
  fixtures.push({id:'small-scale-rotation',source:transformed(root.worksheet,small,0,.2),reference:root.worksheet,editorDoc:small,details:{api:['transformShapes','xfScale','xfRotate'],scale:.2}})
  const saved=JSON.parse(JSON.stringify(rotated)) as SigilDoc
  fixtures.push({id:'save-json-roundtrip',source:transformed(root.worksheet,saved),reference:root.worksheet,editorDoc:saved,details:{api:['JSON.stringify','JSON.parse']}})
  const moved=transformShapes(root.doc,ids,xfTranslate({x:.09,y:-.03}))
  const target=buildSnapIndex(emptyDoc()),hit=snapMove([{x:.09,y:-.03}],{x:-.0899,y:.0301},target,.005)
  const restored=transformShapes(moved,ids,xfTranslate(hit.d))
  fixtures.push({id:'selection-move-snap',source:transformed(root.worksheet,restored),reference:root.worksheet,editorDoc:restored,details:{api:['snapMove','transformShapes'],kind:hit.hit?.snap.kind}})
  const chain=[root.worksheet],snapKinds:string[]=[]
  let current=root
  for(let depth=1;depth<4;depth++) {
    const w=current.worksheet.seals[0],idx=buildSnapIndex(current.doc)
    const inner=idx.points.filter(p=>dist(p,O)<w.r-1e-6&&dist(p,O)>.01).sort((a,b)=>dist(b,O)-dist(a,O))[0]
    if(!inner)throw new Error('Real editor index did not expose an internal orbit')
    const hit=snapPoint({x:inner.x+1e-7,y:inner.y-1e-7},idx,{radius:1e-5,angles:[],radial:{center:O,tangent:false}})
    snapKinds.push(hit.kind)
    current=layer(9,2,dist(hit.p,O),Math.atan2(hit.p.y,hit.p.x));chain.push(current.worksheet)
  }
  fixtures.push({id:'four-layer-intersection-snapped-chain',source:join(...chain),reference:join(...chain),details:{api:['buildSnapIndex','snapPoint','applyConstruct(rotate)'],snapKinds}})
  const support=layer(17,8,.82,.17),idx=buildSnapIndex(support.doc),radii:number[]=[],supported=structuredClone(support.worksheet)
  for(const p of idx.points) {
    const r=dist(p,O)
    if(r<.01||r>.82-1e-6||radii.some(v=>Math.abs(v-r)<1e-8))continue
    const hit=snapPoint({x:p.x+1e-8,y:p.y-1e-8},idx,{radius:1e-6,angles:[],radial:{center:O,tangent:false}})
    radii.push(dist(hit.p,O));supported.circles.push({x:0,y:0,r:dist(hit.p,O)})
  }
  fixtures.push({id:'intersection-snapped-support-rings',source:supported,reference:supported,details:{api:['buildSnapIndex','snapPoint'],radii}})
  const n=8,reach=.82,s=Math.sin(Math.PI/n),orbit=reach/(1+s),petal=orbit*s,central=orbit-petal
  let guard=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:central}).doc
  const center=polar(orbit,.17),radial=snapPoint({x:center.x+petal*1.00001,y:center.y},buildSnapIndex(guard),{radius:1e-4,angles:[],radial:{center,tangent:true}})
  if(radial.r===undefined)throw new Error('Tangent snap did not return a radius')
  const seed=addShape(guard,'circle',{cx:center.x,cy:center.y,r:radial.r})
  guard=applyConstruct(seed.doc,seed.id,'rotate',{n,px:0,py:0}).doc
  const rose=ink(guard);rose.roses.push({n,r:reach,phase:.17})
  fixtures.push({id:'tangent-snap-and-rotate-guard',source:rose,reference:rose,editorDoc:guard,details:{api:['snapPoint(tangent)','applyConstruct(rotate)'],kind:radial.kind,radiusError:radial.r-petal}})
  const equal=snapPoint({x:.3+petal*1.00001,y:.1},buildSnapIndex(guard),{radius:1e-4,angles:[],radial:{center:{x:.3,y:.1},tangent:false}})
  if(equal.r===undefined)throw new Error('Equal-radius snap did not return a radius')
  let equalDoc=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:central}).doc
  const equalSeed=addShape(equalDoc,'circle',{cx:center.x,cy:center.y,r:equal.r})
  equalDoc=applyConstruct(equalSeed.doc,equalSeed.id,'rotate',{n,px:0,py:0}).doc
  const equalRose=ink(equalDoc);equalRose.roses.push({n,r:reach,phase:.17})
  fixtures.push({id:'equal-radius-snap',source:equalRose,reference:rose,editorDoc:equalDoc,details:{api:['snapPoint(equal)','applyConstruct(rotate)'],kind:equal.kind,radiusError:equal.r-petal}})
  for(const radius of [.82,.21]) {
    const body=layer(17,8,radius,.17),index=buildSnapIndex(body.doc)
    const candidates=index.points.filter(p=>dist(p,O)>.02&&dist(p,O)<radius-1e-6).sort((a,b)=>dist(a,O)-dist(b,O)),point=candidates[Math.floor(candidates.length/2)],targetRadius=dist(point,O),gap=5e-5
    // The editor explicitly allows 1e-4 approximate tangencies. The returned
    // point is on the finite guide line, slightly outside the guide circle.
    let guides=addShape(emptyDoc(),'circle',{cx:0,cy:0,r:targetRadius},{guide:true}).doc
    guides=addShape(guides,'segment',{x1:-.4,y1:targetRadius+gap,x2:.6,y2:targetRadius+gap},{guide:true}).doc
    const hit=snapPoint({x:1e-7,y:targetRadius+gap},buildSnapIndex(guides),{radius:1e-4,angles:[]})
    if(hit.kind!=='intersection')throw new Error('Approximate-tangency fixture acquired an unexpected target')
    const drawn=addShape(body.doc,'circle',{cx:0,cy:0,r:dist(hit.p,O)}).doc,actual=ink(drawn),reference=structuredClone(body.worksheet)
    actual.seals=body.worksheet.seals;reference.circles.push({x:0,y:0,r:targetRadius})
    fixtures.push({id:`approximate-tangent-support-${radius}`,source:actual,reference,editorDoc:drawn,details:{api:['buildSnapIndex','snapPoint(intersection)','addShape'],approximateToolTarget:true,allowedOutputRelativeError:.002,kind:hit.kind,targetGap:gap,actualRadialError:dist(hit.p,O)-targetRadius}})
  }
  return fixtures
}
