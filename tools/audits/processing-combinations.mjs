/** Native drawings, paid edits and finite construction-depth checks. */
import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const out=resolve('docs/reviews/2026-10-11/processing-combinations')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-combinations/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-curved.ts'),b=await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const {combinationCases}=await server.ssrLoadModule('/tools/design/processing-combinations-cases.ts')
  const {inkBill,pigmentTotals,validInkBands}=await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const {inkTotal}=await server.ssrLoadModule('/src/core/ink/types.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const rows=[],checks=[],close=(a,b,label,tolerance=1e-7)=>check(Math.abs(a-b)<=tolerance*Math.max(1,Math.abs(a),Math.abs(b)),label)
  function check(value,label){assert.ok(value,label);checks.push(label)}
  function documentFor(c){
    let doc=m.documentCurved(c)
    doc={...doc,shapes:doc.shapes.map((s,i)=>{
      let id='body-'+i
      if(i===doc.shapes.length-1)id='envelope'
      else if(c.cluster){const q=c.cluster,per=q.parent+q.inner+Number(q.inner>0),g=Math.floor(i/per),j=i%per;id='cluster-'+g+'-'+(j<q.parent?'parent-'+j:j<q.parent+q.inner?'child-'+(j-q.parent):'envelope')}
      return {...s,id}
    })}
    if(c.palette)doc=b.rolePalette(doc,c.palette)
    if(c.inkRotation){const q=c.inkRotation,transformed=m.transformCurved({...doc,shapes:doc.shapes.slice(q.from,q.to)},q.degree*Math.PI/180);doc={...doc,shapes:[...doc.shapes.slice(0,q.from),...transformed.shapes,...doc.shapes.slice(q.to)]}}
    return doc
  }
  for(const c of combinationCases()){
    const doc=documentFor(c),r=m.evaluateCurved(doc,6,c.recipe)
    close(r.ink,400,c.id+': exact retained pigment')
    check(r.kind==='processing'&&r.E>0&&r.Y>=1&&r.eta===1&&r.workArea<=Math.PI+1e-7,c.id+': native bounded processing below capacity')
    check(doc.shapes.every(s=>!s.ink||validInkBands(s.ink)),c.id+': valid native paint bands')
    check(doc.shapes.every(s=>(s.ink??[]).every(p=>shapePaths(s)[0].total*(p.to-p.from)<=.1*inkTotal(p.amounts)+1e-7)),c.id+': paid length coverage')
    const reverse=m.evaluateCurved({...doc,shapes:[...doc.shapes].reverse()},6,c.recipe),rotated=m.evaluateCurved(m.transformCurved(doc,.137),6,c.recipe)
    close(r.E,reverse.E,c.id+': drawing order E');close(r.Y,reverse.Y,c.id+': drawing order Y')
    close(r.E,rotated.E,c.id+': physical rotation E',2e-5);close(r.Y,rotated.Y,c.id+': physical rotation Y',2e-5)
    rows.push({id:c.id,name:c.name,route:c.route,note:c.note,recipe:c.recipe,palette:c.palette,budget:400,stage:6,E:r.E,Y:r.Y,load:r.load,length:r.length,workArea:r.workArea,cycles:r.cycles,couplings:r.couplings,roles:r.roles,evidence:r.evidence,doc,pigments:pigmentTotals(doc),drawing:drawingFor(m.strokesFor(doc))})
    console.log(c.id,'E',r.E.toFixed(3),'Y',r.Y.toFixed(3),'holes',r.cycles,'links',r.couplings)
  }
  const get=id=>rows.find(r=>r.id===id)
  for(const r of rows){const group=rows.filter(x=>x.route===r.route),i=group.indexOf(r);r.prior=i?group[i-1].id:null;r.bill=i?inkBill(group[i-1].doc,r.doc):inkBill({...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)},r.doc)}
  const validImprovements=[['eight-full','eight-balanced'],['mixed-small','mixed-balanced'],['woven-start','woven-inner']]
  for(const [from,to]of validImprovements){check(get(to).E>get(from).E&&get(to).Y>get(from).Y,from+' → '+to+': geometry improves both dimensions')}
  check(get('eight-balanced').E>get('eight-stagger').E&&get('eight-balanced').Y<get('eight-stagger').Y,'Rotation has a real speed/yield tradeoff')
  check(Math.min(get('eight-stagger').E,.5*get('eight-stagger').Y)>Math.min(get('eight-balanced').E,.5*get('eight-balanced').Y),'Scarce material favors staggered geometry')
  check(Math.min(get('eight-balanced').E,10*get('eight-balanced').Y)>Math.min(get('eight-stagger').E,10*get('eight-stagger').Y),'Abundant material favors aligned geometry')
  for(const ink of ['fire','water','steam'])close(get('colors-block').pigments[ink],get('colors-alternate').pigments[ink],'Palette keeps '+ink+' totals')
  check(get('colors-alternate').E>get('colors-block').E,'Physical palette positions improve harmony')
  check(get('colors-leaf').E<get('colors-alternate').E&&get('colors-leaf').Y>get('colors-alternate').Y,'Same-recipe circle and leaf families have a tradeoff')
  check(get('odd-1').E>get('odd-0').E&&get('odd-1').Y>get('odd-0').Y,'Actual coloring restores a small nondivisor phase choice')
  for(const ink of ['fire','water','steam'])close(get('odd-0').pigments[ink],get('odd-1').pigments[ink],'Colored phase keeps '+ink+' totals')
  check(get('mapped-2').Y>get('mapped-1').Y,'Pigment correspondence shifts the geometric yield optimum')
  const legacy=get('colors-pairs'),before=m.evaluateCurved(legacy.doc,6,'steam','boundary',true),beforeRot=m.evaluateCurved(m.transformCurved(legacy.doc,.137),6,'steam','boundary',true)
  check(Math.abs(before.E-beforeRot.E)>.1,'Legacy geometric ties expose an orientation-dependent color score')
  const tieFix={legacy:{E:before.E,rotated:beforeRot.E},corrected:{E:legacy.E,rotated:m.evaluateCurved(m.transformCurved(legacy.doc,.137),6,'steam').E},scope:'Only equivalent geometry tie selection changes; no multiplier retuning.'}
  const phase=[]
  for(const n of [4,5,6,8])for(let step=0;step<=12;step++){
    const angle=step*Math.PI/96,doc=m.documentCurved({id:'phase',name:'phase',route:'phase',note:'',shapes:b.nested(8,n,'circle',.7,angle),stage:6,budget:400}),r=m.evaluateCurved(doc)
    check(r.cycles===2&&r.couplings===1,'Phase sweep topology n='+n+' step='+step)
    phase.push({n,degree:step*1.875,E:r.E,Y:r.Y})
  }
  for(const n of [5,6]){const values=phase.filter(r=>r.n===n);check(Math.max(...values.map(r=>r.E))-Math.min(...values.map(r=>r.E))<1e-6,'Uniform nondivisor phase cancellation n='+n)}
  const crowded=get('woven-inner'),duplicate={...crowded.doc,shapes:[...crowded.doc.shapes,...crowded.doc.shapes.map(({ink,...s},i)=>({...s,id:'duplicate-'+i,seq:1000+i}))]},d=m.evaluateCurved(duplicate)
  close(crowded.E,d.E,'Repeated full compound geometry does not mint work');close(crowded.Y,d.Y,'Repeated full compound geometry does not mint yield')
  const gates=[]
  for(let stage=1;stage<=6;stage++){const r=m.evaluateCurved(get('eight-balanced').doc,stage);gates.push({stage,E:r.E,Y:r.Y})}
  const packages={}
  for(const painted of [false,true]){
    const designs=rows.map((r,i)=>({id:i+1,name:r.name,doc:painted?r.doc:{...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)}}))
    const code=exportDesignPackage({version:1,kind:'folder',name:'加工阵组合续验'+(painted?'·染色':'·几何'),roots:designs.map(d=>d.id),designs})
    const imported=importDesignPackage(code);check(imported.designs.length===designs.length,'Native '+(painted?'painted':'geometry')+' package roundtrip')
    if(painted)for(let i=0;i<designs.length;i++){const r=m.evaluateCurved(imported.designs[i].doc,6,rows[i].recipe);close(r.E,rows[i].E,rows[i].id+': imported E');close(r.Y,rows[i].Y,rows[i].id+': imported Y')}
    packages[painted?'painted':'geometry']=code
  }
  const scan=JSON.parse(readFileSync(resolve(out,'search.json'),'utf8'))
  const pool=[...scan.rows.map(r=>({...r,id:r.family+':'+JSON.stringify(r.parameters),recipe:r.recipe??(r.family.startsWith('palette')?'steam':'fire')})),...rows]
  const dominates=(a,b)=>a.E>=b.E-1e-6&&a.Y>=b.Y-1e-6&&(a.E>b.E+1e-6||a.Y>b.Y+1e-6)
  const pareto={}
  for(const recipe of ['fire','steam']){
    const candidates=pool.filter(r=>r.recipe===recipe&&r.kind!=='amplifier')
    pareto[recipe]=candidates.filter(r=>!candidates.some(s=>dominates(s,r))).map(({id,family,E,Y})=>({id,family,E,Y}))
  }
  const representative=['eight-balanced','eight-stagger','mixed-balanced','woven-inner','cluster-8','deep-eight'].map(id=>{const r=get(id);return {id,E:r.E,Y:r.Y,dominatedBy:pool.filter(s=>s.recipe===r.recipe&&dominates(s,r)).sort((a,b)=>b.E-a.E).slice(0,3).map(s=>({id:s.id,E:s.E,Y:s.Y}))}})
  const regress=JSON.parse(readFileSync('F:/temp/codex/sigilwright-processing-combinations/curved-regression/results.json','utf8'))
  const result={status:'Independent proposal validation; not integrated with game, wiki or player saves.',context:{budget:400,capacity:355,coverage:.1,power:1,feed:'F is effective equivalent-product input; min(C0 E, F Y), no elemental cap simulated.'},checks,regressionChecks:regress.checks.length,tieFix,phase,gates,pareto,representative,rows}
  mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  for(const [key,code]of Object.entries(packages))writeFileSync(resolve(out,'designs-'+key+'.txt'),code+'\n')
  const visible=rows.map(({id,name,route,note,recipe,budget,E,Y,load,length,cycles,couplings,bill,drawing})=>({id,name,route,note,recipe,budget,E,Y,load,length,cycles,couplings,bill,drawing}))
  writeFileSync(resolve(out,'gallery.html'),readFileSync('tools/design/processing-combinations.gallery.html','utf8').replace('/*MODEL_DATA*/null',JSON.stringify(visible).replaceAll('<','\\u003c')))
  const inline=process.argv.find(arg=>arg.startsWith('--inline='))?.slice(9)
  if(inline)writeFileSync(resolve(inline),readFileSync('tools/design/processing-combinations.fragment.html','utf8').replace('/*MODEL_DATA*/null',JSON.stringify(visible).replaceAll('<','\\u003c')))
  console.log('Verified',checks.length,'checks;',rows.length,'drawings; regression',regress.checks.length);console.log('Tie fix',JSON.stringify(tieFix));console.log('Pareto',JSON.stringify(pareto));console.log('Representatives',JSON.stringify(representative))
}finally{await server.close()}

function drawingFor(strokes){
  const fmt=n=>+n.toFixed(4),groups=new Map(),point=(c,t)=>c.t==='circle'?{x:c.c.x+c.r*Math.cos(t*Math.PI*2),y:c.c.y+c.r*Math.sin(t*Math.PI*2)}:{x:c.a.x+(c.b.x-c.a.x)*t,y:c.a.y+(c.b.y-c.a.y)*t}
  for(const s of strokes)for(const b of [{from:0,to:1,rgb:null},...s.ink]){
    const key=b.rgb?b.rgb.map(Math.round).join(','):'ghost',g=groups.get(key)??{d:'',last:null},a=point(s.curve,b.from),z=point(s.curve,b.to),token=fmt(a.x)+' '+fmt(a.y),end=fmt(z.x)+' '+fmt(z.y)
    const move=g.last===token?'':' M '+token,c=s.curve
    if(c.t==='circle'&&b.to-b.from>1-1e-8)g.d+=move+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+fmt(c.c.x-c.r)+' '+fmt(c.c.y)+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+end
    else g.d+=move+(c.t==='circle'?' A '+fmt(c.r)+' '+fmt(c.r)+' 0 '+(b.to-b.from>.5?1:0)+' 1 '+end:' L '+end)
    g.last=end;groups.set(key,g)
  }
  return {paths:[...groups].map(([key,g])=>({d:g.d.trim(),rgb:key==='ghost'?null:key.split(',').map(Number)}))}
}
