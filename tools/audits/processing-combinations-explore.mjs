/** Frozen-rule search: different petal counts, compound holes and mixed strokes. */
import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const out=resolve('docs/reviews/2026-10-11/processing-combinations')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-combinations/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const b=await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const paletteOnly=process.argv.includes('--palette-only')
  const phaseOnly=process.argv.includes('--phase-only')
  const rows=paletteOnly||phaseOnly?JSON.parse(readFileSync(resolve(out,'search.json'),'utf8')).rows.filter(r=>phaseOnly?r.family!=='colored-phase':!r.family.startsWith('palette')):[]
  function evaluate(family,parameters,shapes,recipe='fire',palette){
    if(phaseOnly)return
    if(paletteOnly&&!family.startsWith('palette'))return
    if(b.extent(shapes)>1+1e-7)return
    const spec={id:family+'-'+rows.length,name:family,route:family,stage:6,budget:400,shapes,recipe,paint:recipe==='steam'?'roles':'flat',note:'Bounded frozen-rule comparison'}
    let doc=m.documentCurved(spec);if(palette)doc=b.rolePalette(doc,palette)
    const {geometry,outlineData,evidence,...r}=m.evaluateCurved(doc,6,recipe)
    rows.push({family,parameters,recipe,...r,rates:{scarce:Math.min(r.E,.5*r.Y),abundant:Math.min(r.E,10*r.Y)},cyclesEvidence:evidence.cycles.map(c=>({center:c.center,strength:c.strength,clearance:c.clearance})),links:evidence.links})
    if(rows.length%12===0)console.log('Scanned',rows.length,'latest',family,'E',r.E.toFixed(3),'Y',r.Y.toFixed(3))
  }
  for(const outerN of [6,8])for(const innerN of [4,5,6,8])for(const form of ['circle','leaf'])for(const phase of [0,Math.PI/outerN])
    evaluate('unequal',{outerN,innerN,form,size:.7,phase},b.nested(outerN,innerN,form,.7,phase))
  for(const innerN of [4,5,8])for(const size of [.35,.55,.85,.95])
    evaluate('size',{outerN:6,innerN,form:'circle',size,phase:Math.PI/6},b.nested(6,innerN,'circle',size,Math.PI/6))
  for(const count of [3,4,6])for(const scale of [.24,.34,.44])for(const offset of [.38,.5,.6])
    evaluate('satellites',{count,scale,offset},b.satellites(count,scale,offset))
  for(const count of [3,4])for(const scale of [.34,.44])for(const innerN of [4,6])
    evaluate('compound-satellites',{count,scale,offset:.5,innerN},b.satellites(count,scale,.5,Math.PI/6,innerN))
  for(const midRatio of [.6,.7,.84])for(const thirdN of [4,6])for(const size of [.35,.7])
    evaluate('triple',{midRatio,thirdN,size},b.tripled(midRatio,thirdN,size))
  for(const radius of [.28,.38,.46])for(const length of [.65,.85,.95])for(const bulge of [.24,.32])
    evaluate('alternated',{radius,length,bulge},b.alternated(radius,length,bulge))
  for(const length of [.55,.7,.85])for(const bulge of [.16,.24,.32])for(const phase of [0,Math.PI/6])
    evaluate('woven',{length,bulge,phase},b.woven(length,bulge,phase))
  for(const outerN of [8,10,12,16])for(const outerRatio of [.4,.52,.64])for(const innerN of [6,8])for(const size of [.5,.7])
    evaluate('large-orbit',{outerN,outerRatio,innerN,size},b.nested(outerN,innerN,'circle',size,0,innerN===6?.7:.6,outerRatio))
  for(const outerRatio of [.36,.46,.56])for(const innerN of [4,8])for(const third of [false,true]){
    const layers=[{n:12,ratio:outerRatio},{n:8,ratio:.55,size:.65},...(third?[{n:innerN,ratio:.8,size:.65}]:[])]
    evaluate('large-triple',{outerRatio,innerN,third},b.layered(layers))
  }
  const circle=[...b.fit(b.petals(8,'circle',.76),.95),m.circle(.98)]
  for(let mask=0;mask<128;mask++){
    const bits='0'+mask.toString(2).padStart(7,'0')
    if([...bits].filter(x=>x==='1').length===4)evaluate('palette-circle',{bits},circle,'steam',bits)
  }
  const leaf=[...b.fit(b.petals(8,'leaf'),.95),m.circle(.98)]
  for(let mask=0;mask<128;mask++){
    const bits='0'+mask.toString(2).padStart(7,'0')
    if([...bits].filter(x=>x==='1').length===4)evaluate('palette-leaf',{bits},leaf,'steam',bits)
  }
  if(!paletteOnly)for(const innerN of [5,6,8]){
    const initial=m.documentCurved({id:'marked',name:'marked',route:'marked',note:'',stage:6,budget:400,shapes:b.nested(8,innerN,'circle',.65),recipe:'steam',paint:'roles'})
    for(let step=0;step<=120;step++){
      const degree=step*.75,inside=m.transformCurved({...initial,shapes:initial.shapes.slice(8,8+innerN)},degree*Math.PI/180)
      const doc={...initial,shapes:[...initial.shapes.slice(0,8),...inside.shapes,...initial.shapes.slice(8+innerN)]},{geometry,outlineData,evidence,...r}=m.evaluateCurved(doc,6,'steam')
      rows.push({family:'colored-phase',parameters:{innerN,size:.65,degree},recipe:'steam',...r,rates:{scarce:Math.min(r.E,.5*r.Y),abundant:Math.min(r.E,10*r.Y)},links:evidence.links})
    }
    console.log('Scanned colored phase',innerN,rows.length)
  }
  const families=[...new Set(rows.map(r=>r.family))],fronts={}
  for(const family of families){
    const candidates=rows.filter(r=>r.family===family)
    fronts[family]={throughput:[...candidates].sort((a,b)=>b.E-a.E).slice(0,5),scarce:[...candidates].sort((a,b)=>b.rates.scarce-a.rates.scarce).slice(0,5)}
    console.log('Family',family,JSON.stringify({throughput:fronts[family].throughput.slice(0,2).map(({cyclesEvidence,links,roles,...r})=>r),scarce:fronts[family].scarce.slice(0,2).map(({cyclesEvidence,links,roles,...r})=>r)}))
  }
  mkdirSync(out,{recursive:true})
  writeFileSync(resolve(out,'search.json'),JSON.stringify({status:'Frozen proposal, bounded candidates only; no gameplay changes or global optimum claim.',budget:400,capacity:355,candidates:rows.length,fronts,rows},null,2)+'\n')
  console.log('Finished',rows.length)
}finally{await server.close()}
