import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { spatialBench,linkedSpatialBench } from '../../tests/fixtures/spatialBench'
import type { SigilDoc } from '../../src/core/sigil/types'
import type { PaintBand } from '../../src/core/paint/types'
import { measurePaint } from '../../src/core/paint/geometry'
import { spatialDrawing } from '../../src/core/spatial/drawing'

/** Synthetic fully licensed contexts measure computation only; campaign payments are audited separately. */
export function runCoatingBenchmark(){
 return ([128,512] as const).flatMap(count=>(['mixed','linked'] as const).map(kind=>{
  const refs=count===128?8:32,sample=kind==='mixed'?spatialBench(count,refs):linkedSpatialBench(count,refs)
  const bands:PaintBand[]=Array.from({length:8},(_,i)=>({from:i/8,to:(i+1)/8,color:i%2?'water':'fire',strength:.8}))
  const leaf:SigilDoc={...sample.library[1],shapes:sample.library[1].shapes.map(s=>({...s,paint:bands}))}
  const doc={...sample.doc,spatial:{...sample.doc.spatial,objects:sample.doc.spatial.objects.map(o=>({...o,paint:['circle','solid','segment'].includes(o.kind)?bands:o.kind==='sphere'?[{from:0,to:1,color:'fire' as const,strength:.8}]:undefined}))}}
  const g=new Game();g.state.ward=6;g.state.flags.ending=1;g.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
  for(const r of R.research.all())if(r.levels)g.state.researchLv[r.id]=r.levels
  for(const r of R.rules.all())g.state.rules[r.id]='mastered';g.invalidate()
  const did=g.createDesign('Benchmark leaf',leaf),body={...doc,spatial:{...doc.spatial,objects:doc.spatial.objects.map(o=>o.kind==='planar'?{...o,p:{...o.p,did:Number(did.slice(1))}}:o)}}
  const start=performance.now(),first=g.economicForDoc(body),cold=performance.now()-start
  const warm:number[]=[];for(let i=0;i<3;i++){const draft={...body,spatial:{...body.spatial,objects:body.spatial.objects.map((o,index)=>index===refs&&o.paint?{...o,paint:o.paint.map(b=>({...b,strength:.75+i*.02}))}:o)}};const t=performance.now();g.economicForDoc(draft);warm.push(performance.now()-t)}
  const drawStart=performance.now(),drawing=spatialDrawing(body,id=>g.state.designs[id]?.doc),drawMs=performance.now()-drawStart,quota=measurePaint(body,()=>leaf)
  return {kind,count,refs,expandedObjects:count+refs*leaf.shapes.length,paintBands:body.spatial.objects.reduce((n,o)=>n+(o.paint?.length??0),0)+refs*leaf.shapes.length*bands.length,
   coldMs:cold,warmEditMs:warm,drawingMs:drawMs,displayPoints:drawing.paths.reduce((n,p)=>n+p.points.length,0),complete:first?.paint?.complete??first?.spatialComplete,used:quota.used,budget:first?.paint?.budget,dilution:first?.paint?.dilution}
 }))
}
