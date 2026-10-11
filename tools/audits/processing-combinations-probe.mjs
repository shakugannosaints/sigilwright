import {createServer} from 'vite'
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-combinations/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-curved.ts'),b=await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const spec=(shapes,recipe='fire',paint='flat')=>({id:'probe',name:'probe',route:'probe',stage:6,budget:400,shapes,recipe,paint,note:''})
  if(process.argv.includes('--colored-phase')){
    for(const n of [5,6,8]){
      const original=m.documentCurved(spec(b.nested(8,n,'circle',.65), 'steam','roles')),rows=[]
      for(let degree=0;degree<=90;degree+=3){
        const inner=m.transformCurved({...original,shapes:original.shapes.slice(8,8+n)},degree*Math.PI/180)
        const doc={...original,shapes:[...original.shapes.slice(0,8),...inner.shapes,...original.shapes.slice(8+n)]},r=m.evaluateCurved(doc,6,'steam')
        rows.push({degree,E:r.E,Y:r.Y})
      }
      console.log('Colored phase',n,JSON.stringify({best:[...rows].sort((a,b)=>b.E-a.E).slice(0,3),scarce:[...rows].sort((a,b)=>b.Y-a.Y).slice(0,3),rows}))
    }
  }else{
  const score=(shapes,recipe='fire',paint='flat',bits)=>{
    let doc=m.documentCurved(spec(shapes,recipe,paint));if(bits)doc=b.rolePalette(doc,bits)
    const a=m.evaluateCurved(doc,6,recipe),rot=m.evaluateCurved(m.transformCurved(doc,.137),6,recipe)
    return {E:a.E,Y:a.Y,holes:a.cycles,links:a.couplings,area:a.workArea,rotation:{E:rot.E-a.E,Y:rot.Y-a.Y}}
  }
  for(const size of [.25,.4,.55,.65,.7,.8,.9,.95])console.log('8/8 size',size,JSON.stringify(score(b.nested(8,8,'circle',size))))
  for(const innerN of [4,5,6,8]){
    const rows=[]
    for(let step=0;step<=6;step++){const phase=step*Math.PI/48;rows.push({degree:step*3.75,...score(b.nested(8,innerN,'circle',.7,phase))})}
    console.log('Phase',innerN,JSON.stringify(rows))
  }
  const circle=[...b.fit(b.petals(8,'circle',.76),.95),m.circle(.98)]
  for(const bits of ['00001111','00110011','01010101','01011001'])console.log('Color',bits,JSON.stringify(score(circle,'steam','roles',bits)))
  for(const family of ['woven','alternated']){
    const base=family==='woven'?b.woven(.7,.24,Math.PI/6):b.alternated()
    for(const size of [0,.4,.6,.8]){
      const shapes=size?b.addInterior(base,8,'circle',size):base
      console.log('Mixed',family,size,JSON.stringify(score(shapes)))
    }
  }
  for(const parentN of [6,8])for(const innerN of [0,4,6,8])console.log('Three holes',parentN,innerN,JSON.stringify(score(b.satellites(3,.44,.5,Math.PI/parentN,innerN,parentN))))
  console.log('Single circle steam',JSON.stringify(score(circle,'steam','flat')))
  console.log('Single leaf steam',JSON.stringify(score([...b.fit(b.petals(8,'leaf'),.95),m.circle(.98)],'steam','roles','01010101')))
  }
}finally{await server.close()}
