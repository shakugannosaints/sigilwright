import { R } from '../../core/registry'
import { runCommand, splitCommands } from '../../core/commands/parse'
import { tryEvaluate } from '../../core/math/expr'
import { ELEMENTS, emptyDoc, type SigilDoc } from '../../core/sigil/types'
import { PAINT_LAWS, type PaintContext } from '../../core/paint/types'
import { binduY } from '../../content/testing/yantra'
import { lineCross,type LeyPoint,type LeyLine,type LeyVec } from '../../core/ley/ley'
import { strokePoints } from '../../core/ley/geometry'

export interface ReferenceExample {
  id:string; dimension:2; rules:string[]; script:string; note:string
  counter?:string; dependency?:string; setup?:string
  named?:string;ley?:{points:LeyPoint[];lines:LeyLine[]};leyRules?:string[];leyNamed?:string
}
export const EXAMPLE_PAINT:PaintContext={version:1,grade:1,budget:8,colors:[...ELEMENTS],laws:[...PAINT_LAWS],levels:{}}
const n=(v:number)=>String(Number(v.toPrecision(14)))
/** Ordinary console syntax, shared by the sample drawing and the copyable instructions. */
export function drawingCommands(doc:SigilDoc):string {
  return doc.shapes.map(s=>{
    const def=R.primitives.must(s.prim)
    return (s.prim==='segment'?'line':def.verb)+' '+Object.entries(s.p).map(([key,value])=>{
      const spec=def.params.find(p=>p.key===key)
      return `${key.toLowerCase()}=${n(spec?.kind==='angle'?value*180/Math.PI:value)}`
    }).join(' ')
  }).join('\n')
}
const examples:ReferenceExample[]=[]
const add=(id:string,rules:string[],script:string,options:Partial<ReferenceExample>={})=>examples.push({id,rules,script,dimension:2,note:'wiki.example.'+id,...options})
const tri='tri r=0.5 rot=90'
const child='tri r=0.6 rot=90'
add('paint-region',[], 'circle x=-0.25 r=0.5\ncircle x=0.25 r=0.5\nfill x=-0.5 y=0 color=fire\nfill x=0 y=0 color=water\nfill x=0.5 y=0 color=wind', {note:'wiki.painting.example'})
const threefold='circle x=0 y=0.38/sqrt(3) r=0.38\ncircle x=-0.19 y=-0.19/sqrt(3) r=0.38\ncircle x=0.19 y=-0.19/sqrt(3) r=0.38\ntri x=0 y=0.703/sqrt(3) r=0.075 rot=90\nsquare x=-0.3515 y=-0.3515/sqrt(3) r=0.075 rot=210\nhex x=0.3515 y=-0.3515/sqrt(3) r=0.075 rot=330'
add('threefold',['dv.triconfluence'],threefold,{counter:threefold.replace('circle x=0 y=0.38/sqrt(3)','circle x=0 y=0.46/sqrt(3)')})
add('paint-threefold',[],threefold+'\nfill x=0 y=0 color=fireEarthWater range=confluence width=0.2')
const fusion='circle x=-0.25 r=0.5\ncircle x=0.25 r=0.5\ntri x=-0.45 r=0.12 rot=90\nsquare x=0.45 r=0.12 rot=45'
add('triangle',['core.tri'],tri)
add('square',['core.square'],'square r=0.5 rot=45')
add('hexagon',['core.hex'],'hex r=0.5 rot=90')
add('pentagon',['core.pent'],'pent r=0.5 rot=90')
add('spokes',['core.spokes'],[0,120,240].map(a=>`line x1=0 y1=0 x2=${n(.5*Math.cos(a*Math.PI/180))} y2=${n(.5*Math.sin(a*Math.PI/180))}`).join('\n'),{counter:'line x1=0 y1=0 x2=0.5 y2=0\nline x1=0 y1=0 x2=0 y2=0.5\nline x1=0 y1=0 x2=-0.5 y2=0'})
add('circum',['st.circum'],tri+'\ncircle r=0.5',{counter:tri+'\ncircle r=0.42'})
add('incircle',['st.incircle'],tri+'\ncircle r=0.25',{counter:tri+'\ncircle r=0.3'})
add('echo',['st.echo'],'tri x=0.2 r=0.2\ncircle x=0.2 r=0.4',{counter:'tri x=0.2 r=0.2\ncircle x=0.35 r=0.4'})
add('vesica',['st.vesica'],'circle x=-0.25 r=0.5\ncircle x=0.25 r=0.5\ntri r=0.12',{counter:'circle x=-0.3 r=0.5\ncircle x=0.3 r=0.5\ntri r=0.12'})
add('starglow',['st.starglow'],'star n=5 k=2 r=0.8 rot=90\ntri r=0.12 rot=90',{counter:'star n=5 k=2 r=0.8 rot=90\ntri x=0.65 r=0.12 rot=90'})
add('interstice',['core.interstice'],'tri r=0.7 rot=90\ntri r=0.7 rot=-90')
add('chamber',['st.chamber'],tri+'\ncircle r=0.5',{counter:tri+'\ncircle r=0.5\ntri r=0.4 rot=-90'})
add('chain',['st.chain'],tri+'\ncircle r=0.5\nhex r=0.5/cos(30) rot=0')
add('concord',['gl.concord'],tri+'\ncircle r=0.5\ncircle r=0.25\nhex r=0.5/cos(30) rot=0')
add('fusion',['dv.confluence'],fusion,{counter:fusion.replace('x=0.25 r=0.5','x=0.3 r=0.5')})
add('harmony',['st.harmony'],'tri r=0.6 rot=90\ntri r=0.6/phi rot=-90',{counter:'tri r=0.6 rot=90\ntri r=0.6/1.3 rot=-90'})
add('pentad',['st.pentad'],'pent r=0.6 rot=90\nstar n=5 k=2 r=0.6 rot=90',{counter:'pent r=0.6 rot=90\nstar n=5 k=2 r=0.6 rot=126'})
add('sub',['core.sub'],'sub did=1 r=0.5 rot=0',{dependency:child})
add('nest',['st.nest'],'tri r=0.8 rot=90\nsub did=1 r=0.3 rot=0',{dependency:child})
add('rotation',['gl.rotation'],tri,{counter:tri+'\nline x1=0.1 y1=0.12 x2=0.48 y2=0.18'})
add('mirror',['gl.mirror'],tri,{counter:tri+'\nline x1=0.1 y1=0.12 x2=0.48 y2=0.18'})
add('junction',['gl.junction'],tri+'\ncircle r=0.5\nline x1=0 y1=0.5 x2=0 y2=0.8')
add('lead',['gl.lead'],tri+'\nray x=0 y=0 a=0')
const ampWheel = (d:number,r:number,ports=false,phase=0) => Array.from({length:6},(_,i)=>{
  const a=(i*60+phase)*Math.PI/180
  return `circle x=${n(d*Math.cos(a))} y=${n(d*Math.sin(a))} r=${n(r)}`+
    (ports?`\nray x=${n((d+r)*Math.cos(a))} y=${n((d+r)*Math.sin(a))} a=${i*60+phase}`:'')
}).join('\n')
const ampTangent=ampWheel(.55,.275),ampPetals=ampWheel(.5,.35),ampOutlets=ampWheel(.55,.275,true)
add('amp-wheel',['amp.wheel','amp.tangent'],ampTangent,{note:'rs.amp.tangent.desc',counter:ampTangent.split('\n').slice(1).join('\n')})
add('amp-petals',['amp.petals'],ampPetals,{note:'rs.amp.petals.desc',counter:ampTangent})
add('amp-align',['amp.align'],ampWheel(.28,.098)+'\n'+ampWheel(.66,.231,false,30),{
  note:'rs.amp.align.desc',counter:ampWheel(.28,.098)+'\n'+ampWheel(.66,.231,false,22.5),
})
add('amp-outlets',['amp.outlets'],ampOutlets,{note:'rs.amp.outlets.desc',counter:ampOutlets.split('\n').slice(0,-1).join('\n')})
add('anchor',['ld.anchor'],'tri r=1 rot=90',{counter:'tri r=0.8 rot=90'})
add('settle',['ld.settle'],tri,{setup:'wiki.example.loadSetup'})
add('stream',['st.stream'],'tri r=0.2\narc x1=-0.5 y1=0 x2=0.5 y2=0 h=0.5\narc x1=0.5 y1=0 x2=-0.5 y2=0 h=0.5')
add('width',['st.width'],'',{setup:undefined})
add('petal',['st.petal'],'rose r=0.8 n=3 rot=90\ntri x=0 y=0.5 r=0.07 rot=90')
add('lock',['st.lock'],'tri r=0.6 rot=90\ncycloid r=0.6 n=3 rot=90',{counter:'tri r=0.6 rot=90\ncycloid r=0.6 n=3 rot=150'})
const growth=['spiral r=0.7 q=8 w=1 rot=0']
for(let j=0;j<3;j++){const a=4*Math.PI-j*Math.PI/2,r=.7/((1+Math.sqrt(5))/2)**j;growth.push(`tri x=${n(r*Math.cos(a))} y=${n(r*Math.sin(a))} r=${n(.12/((1+Math.sqrt(5))/2)**j)} rot=90`)}
add('growth',['st.growth'],growth.join('\n'))
const concur='itri x=0 y=0.6 rot=-90 h=1.2 w=0.6\nitri x=0 y=-0.6 rot=90 h=1.2 w=0.6\nitri x=0 y=0.45 rot=-90 h=0.45 w=0.3'
add('isosceles',['core.itri'],'itri x=0 y=0.4 rot=-90 h=0.8 w=0.3')
add('coaxis',['st.coaxis'],concur.split('\n').slice(0,2).join('\n'))
add('concur',['st.concur'],concur,{counter:concur.replace('h=0.45','h=0.5')})
add('bindu',['st.bindu'],'',{dependency:child})
for(const [id,text]of [['word','ABC'],['period','ABABAB'],['mirror','ABBA'],['close','ABCABC']])add('ins-'+id,['ins.'+id],tri+'\nins text='+text)
add('paint-core',['paint.core'],tri+'\npaint #1 color=fire',{counter:tri+'\npaint #1 color=water'})
add('paint-coreRegion',['paint.coreRegion'],tri+'\nfill x=0 y=0 color=fire',{counter:tri+'\nfill x=0 y=0 color=water'})
add('paint-core-choice',[],tri+'\npaint #1 color=fire\nfill x=0 y=0 color=fire')
add('paint-decoration',[],'tri r=0.3 rot=90\npaint #1 color=fire\ncircle r=0.8\npaint #2 color=water\nfill x=0.9 y=0 color=water')
add('paint-fusionRegion',['paint.fusionRegion'],fusion+'\nfill x=0 y=0 color=magma',{counter:fusion+'\nfill x=0 y=0 color=steam'})
add('paint-fusion-band',[],fusion+'\nfill x=0 y=0 color=magma range=confluence width=0.2',{
  counter:fusion+'\nfill x=0 y=0 color=steam range=confluence width=0.2',
})
const boundaryRegions=fusion+'\nfill x=-0.65 y=0 color=fire\nfill x=0.65 y=0 color=earth\nfill x=0 y=0 color=magma'
add('paint-boundary',['paint.boundary'],boundaryRegions+'\npaint #1 color=earth from=0 to=1/6\npaint #1 color=earth from=5/6 to=1\npaint #2 color=fire from=1/3 to=2/3',
  {counter:boundaryRegions+'\npaint #1 color=water\npaint #2 color=wind'})
add('paint-boundary-band',[],fusion+'\nfill x=-0.65 y=0 color=fire\nfill x=0.65 y=0 color=earth\nfill x=0 y=0 color=magma range=confluence width=0.2\npaint #1 color=earth from=0 to=1/6\npaint #1 color=earth from=5/6 to=1\npaint #2 color=fire from=1/3 to=2/3')
add('paint-symmetry',['paint.symmetry'],'circle x=-0.35 r=0.25\ntri x=-0.35 r=0.13 rot=90\ncircle x=0.35 r=0.25\ntri x=0.35 r=0.13 rot=270\npaint #1 color=fire\npaint #2 color=fire\npaint #3 color=fire\npaint #4 color=fire')
const colorOrbit=['circle r=0.8',...Array.from({length:4},(_,i)=>{
  const a=i*Math.PI/2,x=n(.48*Math.cos(a)),y=n(.48*Math.sin(a))
  return `circle x=${x} y=${y} r=0.16\ntri x=${x} y=${y} r=0.13 rot=${i*90}\npaint #${2+i*2} color=fire\npaint #${3+i*2} color=fire`
})].join('\n')
add('paint-symmetry-orbit',[],colorOrbit,{counter:colorOrbit+'\npaint #8 color=water'})
const projectionHalf=Math.atan2(.13*Math.sin(2*Math.PI/3),.48+.13*Math.cos(2*Math.PI/3))/(Math.PI*2)
const ringArcs=Array.from({length:4},(_,i)=>{
  const lo=((i/4-projectionHalf)%1+1)%1,hi=lo+2*projectionHalf
  return (hi<=1?[[lo,hi]]:[[lo,1],[0,hi-1]]).map(([from,to])=>`paint #1 color=fire from=${n(from)} to=${n(to)}`).join('\n')
}).join('\n')
add('paint-ring',[],colorOrbit+'\n'+ringArcs,{counter:colorOrbit+'\npaint #1 color=fire'})
const ringFillDividers=Array.from({length:4},(_,i)=>[-1,1].map(sign=>{
  const a=(i/4+sign*projectionHalf)*Math.PI*2
  return `line x1=0 y1=0 x2=${n(.8*Math.cos(a))} y2=${n(.8*Math.sin(a))}`
}).join('\n')).join('\n')
const ringFillBuckets=Array.from({length:4},(_,i)=>`fill x=${n(.76*Math.cos(i*Math.PI/2))} y=${n(.76*Math.sin(i*Math.PI/2))} color=fire`).join('\n')
add('paint-ring-fill',[],colorOrbit+'\ncircle r=0.72\n'+ringFillDividers+'\n'+ringFillBuckets+'\nrm #11 #12 #13 #14 #15 #16 #17 #18')
const pattern='circle x=-0.35 r=0.25\ntri x=-0.35 r=0.13 rot=90\ncircle x=0.35 r=0.25\ntri x=0.35 r=0.13 rot=270\npaint #2 color=fire\npaint #4 color=fire\nfill x=-0.55 y=0 color=water\nfill x=0.55 y=0 color=water'
add('paint-pattern',[],pattern,{counter:pattern+'\nfill x=0.55 y=0 color=earth'})
add('paint-reference',['paint.reference'],'sub did=1 r=0.5 rot=0\npaint #1 color=fire',{dependency:child+'\npaint boundary color=fire'})
add('paint-ampCapacity',['paint.ampCapacity'],'circle r=0.2\ncircle r=0.4\npaint #1 color=fire\npaint #2 color=fire',{counter:'circle r=0.2\ncircle r=0.4\npaint #1 color=fire'})
add('paint-ampFollow',['paint.ampFollow'],'circle r=0.2\ncircle r=0.4\npaint #1 color=fire\npaint #2 color=water',{counter:'circle r=0.2\ncircle r=0.4\npaint #1 color=fire\npaint #2 color=fire'})
add('paint-amplifier',['paint.ampCapacity','paint.ampFollow'],'circle r=0.2\ncircle r=0.4\ncircle r=0.6\npaint #1 color=fire\npaint #2 color=fire\npaint #3 color=water')
// Construction-only relations also have a reference, independent of production eligibility.
add('overlap',[],tri+'\n'+tri)
add('amplifier',[],'circle r=0.4\ncircle r=0.7')
function leyExample(id:string,points:LeyVec[],pairs:[number,number][],leyRules:string[]=[],leyNamed?:string){
  const ps=points.map((p,i)=>({...p,id:String(i+1),gen:true})),lines=pairs.map(([a,b],i)=>({id:'l'+i,a:ps[a],b:ps[b]}))
  const script=[...ps.map(p=>`circle x=${n(p.x)} y=${n(p.y)} r=0.018`),...lines.map(l=>{const [a,b]=strokePoints(l);return `line x1=${n(a.x)} y1=${n(a.y)} x2=${n(b.x)} y2=${n(b.y)}`})].join('\n')
  add(id,[],script,{ley:{points:ps,lines},leyRules,leyNamed,setup:'wiki.example.leySetup'})
}
leyExample('ley-line',[{x:-.5,y:0},{x:0,y:0},{x:.5,y:0}],[[0,2]],['ley.line'])
leyExample('ley-cross',[{x:-.5,y:0},{x:0,y:0},{x:.5,y:0},{x:0,y:-.5},{x:0,y:.5}],[[0,2],[3,4]],['ley.cross'])
leyExample('ley-ratio',[{x:-.6,y:0},{x:-.2,y:0},{x:.6,y:0}],[[0,2]],['ley.ratio'])
const through=(a:LeyVec,b:LeyVec):LeyLine=>({id:'',a,b}),cross=(a:LeyVec,b:LeyVec,c:LeyVec,d:LeyVec)=>lineCross(through(a,b),through(c,d))!
const quad=[0,50,100,150].map(degrees=>{
  const a=degrees*Math.PI/180,p={x:.2*Math.cos(a),y:.2*Math.sin(a)}
  return through(p,{x:p.x-Math.sin(a),y:p.y+Math.cos(a)})
})
const qp:LeyVec[]=[],qi:number[][]=[[],[],[],[]]
for(let i=0;i<4;i++)for(let j=i+1;j<4;j++){const p=lineCross(quad[i],quad[j])!;qi[i].push(qp.length);qi[j].push(qp.length);qp.push(p)}
leyExample('ley-quad',qp,qi.map(ids=>[ids[0],ids.at(-1)!]),[],'quad')
const grid=[-.5,0,.5].flatMap(x=>[-.5,0,.5].map(y=>({x,y})))
leyExample('ley-grid',grid,[[0,2],[3,5],[6,8],[0,6],[1,7],[2,8],[0,8],[2,6]],[],'grid')
const A=[{x:-.6,y:-.45},{x:-.1,y:-.5},{x:.5,y:-.56}],B=[{x:-.5,y:.5},{x:.05,y:.45},{x:.6,y:.4}]
const pp=[...A,...B,cross(A[1],B[2],A[2],B[1]),cross(A[0],B[2],A[2],B[0]),cross(A[0],B[1],A[1],B[0])]
leyExample('ley-pappus',pp,[[0,2],[3,5],[0,4],[1,3],[0,5],[2,3],[1,5],[2,4],[6,8]],[],'pappus')
// Unequal signed perspectives spread the ten witnesses across the ward and
// keep their occupancy discs separate, while preserving every incidence.
const O={x:-.4,y:0},D=[{x:-.35,y:.55},{x:.35,y:.7},{x:0,y:-.3}]
const D2=D.map((p,i)=>({x:O.x+(p.x-O.x)*[-1.4,.5,2.15][i],y:O.y+(p.y-O.y)*[-1.4,.5,2.15][i]}))
const dp=[O,...D,...D2,cross(D[0],D[1],D2[0],D2[1]),cross(D[1],D[2],D2[1],D2[2]),cross(D[2],D[0],D2[2],D2[0])],ds=.86/Math.max(...dp.map(p=>Math.hypot(p.x,p.y)))
leyExample('ley-desargues',dp.map(p=>({x:p.x*ds,y:p.y*ds})),[[0,1],[0,2],[0,3],[1,2],[4,5],[2,3],[5,6],[3,1],[6,4],[7,8]],[],'desargues')
leyExample('ley-trio',[{x:-.5,y:-.4},{x:.5,y:-.4},{x:0,y:.5},{x:0,y:-.4},{x:.25,y:.05},{x:-.25,y:.05}],[[0,1],[1,2],[2,0]],[],'c.ltrio')
const hp=[{x:0,y:0},...Array.from({length:10},(_,i)=>({x:.7*Math.cos(i*Math.PI/5),y:.7*Math.sin(i*Math.PI/5)}))]
leyExample('ley-hub',hp,Array.from({length:5},(_,i)=>[i+1,i+6] as [number,number]),[],'c.lhub')

let ready=false
export function referenceExamples():readonly ReferenceExample[]{
  if(!ready){
    const lazy=(example:ReferenceExample,create:()=>string)=>{let script:string|undefined;Object.defineProperty(example,'script',{get:()=>script??=create(),enumerable:true})}
    lazy(examples.find(e=>e.id==='width')!,()=>drawingCommands(R.named.must('named.reuleaux').sample!()))
    lazy(examples.find(e=>e.id==='bindu')!,()=>{
      const original=R.named.must('named.yantra').sample!(),y=binduY()
      const shapes=original.shapes.filter(s=>{const b=s.p.ay+Math.sin(s.p.rot)*s.p.h;return y>Math.min(b,s.p.ay)&&y<Math.max(b,s.p.ay)}).slice(0,5)
      return drawingCommands({...original,shapes})+`\nsub did=1 r=0.06 y=${n(y)} rot=0`
    })
    for(const named of R.named.all())if(named.sample){add('named-'+named.id,[],'',{note:'wiki.example.named',named:named.id,dependency:named.progress.primitives.includes('sub')?child:undefined});lazy(examples.at(-1)!,()=>drawingCommands(named.sample!()))}
    ready=true
  }
  return examples
}
export const exampleForRule=(id:string)=>referenceExamples().find(e=>e.rules.includes(id))
export const exampleForTool=(_key:string):string|undefined=>undefined
const docs=new Map<string,{doc:SigilDoc;dependency?:SigilDoc}>()
export function exampleDrawing(example:ReferenceExample,counter=false):{doc:SigilDoc;dependency?:SigilDoc}{
  const key=example.id+(counter?':counter':'');const cached=docs.get(key);if(cached)return cached
  const build=(script:string)=>{
    let doc=emptyDoc(),selection:string[]=[]
    for(const source of splitCommands(script)){
      const result=runCommand(source,{doc,selection,unlocked:()=>true,num:tryEvaluate,canEmbed:()=>true,paint:EXAMPLE_PAINT,inscription:true})
      if(!result.ok||result.action)throw new Error('Invalid WIKI example '+example.id+': '+source)
      doc=result.doc??doc;selection=result.select??selection
    }
    return doc
  }
  const dependency=example.dependency?build(example.dependency):undefined
  const result={doc:build(counter?example.counter!:example.script),dependency}
  docs.set(key,result);return result
}
