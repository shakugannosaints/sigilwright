/** Reproducible native method proofs, edits, ablations and bounded search. */
import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const out=resolve('docs/reviews/2026-10-11/processing-methods'),temp='F:/temp/codex/sigilwright-processing-methods'
if(process.argv.includes('--render-only')){renderReport(JSON.parse(readFileSync(resolve(out,'results.json'),'utf8')));process.exit(0)}
mkdirSync(temp,{recursive:true})
const server=await createServer({configFile:false,cacheDir:temp+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-methods.ts'),c=await server.ssrLoadModule('/tools/design/processing-methods-cases.ts')
  await server.ssrLoadModule('/tools/design/processing-combinations.ts')
  const curved=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const {inkBill,pigmentTotals,validInkBands}=await server.ssrLoadModule('/src/core/ink/pigment.ts'),{inkTotal}=await server.ssrLoadModule('/src/core/ink/types.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const checks=[],rows=[],search=[]
  const check=(value,label)=>{assert.ok(value,label);checks.push(label)}
  const close=(a,b,label,tol=1e-7)=>check(Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),label+': '+a+' / '+b)
  const cases=c.methodCases(),score=(doc,recipe='fire')=>m.evaluateMethods(doc,4,recipe)
  const slim=(r)=>({kind:r.kind,E:r.E,Y:r.Y,baseE:r.baseE,baseY:r.baseY,load:r.load,eta:r.eta,length:r.length,workArea:r.workArea,ink:r.ink,ledger:r.ledger,proofs:r.proofs,faces:r.faces})
  for(const s of cases){
    const doc=c.methodDocument(s),r=score(doc,s.recipe)
    close(r.ink,400,s.id+' retained pigment')
    check(Number.isFinite(r.E)&&Number.isFinite(r.Y)&&r.Y>=1&&r.eta===1,s.id+' finite and below capacity')
    check(r.kind===(s.id==='partition-core'?'generator':'processing'),s.id+' actual native type priority')
    check(doc.shapes.every(s=>!s.ink||validInkBands(s.ink)),s.id+' valid native bands')
    check(doc.shapes.every(s=>(s.ink??[]).every(p=>shapePaths(s)[0].total*(p.to-p.from)<=.1*inkTotal(p.amounts)+1e-7)),s.id+' actual paid length')
    close(r.workArea,r.base.workArea,s.id+' separators preserve a single work budget')
    close(r.faces.reduce((a,f)=>a+f.baseE,0),r.base.E,s.id+' allocated closed-domain throughput')
    for(const p of r.proofs)check(p.score>=0&&p.score<=1&&p.faces.every(id=>r.faces[id].weight>0),s.id+' physical working proof '+p.method)
    if(s.target){const a=r.ledger.find(x=>x.id===s.target);check(a&&a.score>1e-4&&a.deltaE>0&&Math.abs(r.Y-a.withoutY)>1e-5,s.id+' independently useful '+s.target)}
    const reverse=score({...doc,shapes:[...doc.shapes].reverse()},s.recipe),rotated=score(curved.transformCurved(doc,.137),s.recipe)
    close(r.E,reverse.E,s.id+' order E');close(r.Y,reverse.Y,s.id+' order Y')
    close(r.E,rotated.E,s.id+' rotation E',2e-5);close(r.Y,rotated.Y,s.id+' rotation Y',2e-5)
    for(const a of r.ledger){close(a.score,rotated.ledger.find(x=>x.id===a.id).score,s.id+' rotated method '+a.id,2e-5)}
    const highlights=m.METHODS.map(method=>drawingFor(unique(r.proofs.filter(p=>p.method===method.id).flatMap(p=>p.edges)).map(i=>({curve:r.geometry.edges[i].curve,from:r.geometry.edges[i].from,to:r.geometry.edges[i].to,ink:[]}))))
    rows.push({...s,shapes:undefined,...slim(r),doc,pigments:pigmentTotals(doc),drawing:drawingFor(curved.strokesFor(doc)),highlights})
    console.log(s.id,'E',r.E.toFixed(3),'Y',r.Y.toFixed(3),'methods',r.ledger.filter(x=>x.score>.005).map(x=>x.name).join('、'))
  }
  const get=id=>rows.find(r=>r.id===id),has=(id,method)=>get(id).ledger.find(x=>x.id===method).score
  for(const method of m.METHODS)check(rows.some(r=>r.kind==='processing'&&r.ledger.find(x=>x.id===method.id).deltaE>1e-5),'independent positive example '+method.id)
  close(has('lens-near','incircle'),0,'near circle is not an incircle')
  close(has('circum-loose','circum'),0,'loose enclosing rim is not a circumcircle')
  close(has('partition-dangling','partition'),0,'dangling arcs cannot partition work')
  close(has('tangent-open','closed-tangent'),0,'open contact chain cannot claim closed tangency')
  close(has('scaled-no-guide','scaled'),0,'scale progression needs a physical guide')
  close(has('spiral-radial','spiral'),0,'radial axes are not a spiral')
  close(get('spiral-counter').E,get('smooth-round').E,'both handednesses work equally')
  check(has('holes-four','multi-hole')>has('holes-scattered','multi-hole'),'regular holes improve their own method')
  check(has('point-equal','equiangular')>has('point-uneven','equiangular'),'regular angles improve their own method')
  for(const [from,to]of [['lens-near','lens-incircle'],['annulus-off','annulus-balanced'],['holes-scattered','holes-four'],['scaled-no-guide','scaled-guided'],['combo-frame','combo-insets'],['combo-insets','combo-rooms']]){
    check(get(to).E>get(from).E&&get(to).Y>get(from).Y,from+' → '+to+' actual useful construction')
  }
  check(get('combo-palette').E>get('combo-rooms').E&&get('combo-palette').Y>get('combo-rooms').Y,'native second-order color cooperation works')
  check(get('combo-palette').pigments.fire>0&&get('combo-palette').pigments.water>0&&get('combo-palette').pigments.steam>0,'actual distinct pigment bands, not a preset score')
  // Independent ablations agree with actual re-evaluation and gradual research.
  const ablations=[],gates=[]
  for(const id of ['lens-relay','combo-rooms','scaled-guided','leaf-rooms','holes-four']){
    const row=get(id),r=score(row.doc,row.recipe)
    for(const a of r.ledger.filter(a=>a.deltaE>1e-6)){
      const off=m.evaluateMethods(row.doc,4,row.recipe,[a.id]);close(off.E,a.withoutE,id+' ablated E '+a.id);close(off.Y,a.withoutY,id+' ablated Y '+a.id)
      ablations.push({id,method:a.id,E:r.E,Y:r.Y,withoutE:off.E,withoutY:off.Y})
    }
    for(let stage=0;stage<=4;stage++){
      const q=m.evaluateMethods(row.doc,stage,row.recipe);check(q.ledger.filter(a=>a.stage>stage).every(a=>a.score===0),id+' staged methods '+stage);gates.push({id,stage,E:q.E,Y:q.Y})
    }
  }
  for(const id of ['combo-rooms','lens-relay','scaled-guided']){
    const r=get(id),dup={...r.doc,shapes:[...r.doc.shapes,...r.doc.shapes.map(({ink,...s},i)=>({...s,id:'duplicate-'+i,seq:1000+i}))]},q=score(dup,r.recipe)
    close(r.E,q.E,id+' duplicate work E');close(r.Y,q.Y,id+' duplicate work Y')
  }
  const guided=get('scaled-guided'),unpainted={...guided.doc,shapes:guided.doc.shapes.map(({ink,...s})=>s)},original=score(unpainted)
  const skewShapes=c.axisLeaves().map(s=>s.prim==='arc'&&s.p.h<0?{...s,p:{...s.p,h:s.p.h*.65}}:s)
  const skew=score(c.methodDocument({id:'skew',shapes:skewShapes,recipe:'fire'}))
  check(skew.kind==='processing','asymmetric leaves still form actual processing work')
  close(skew.ledger.find(m=>m.id==='coaxial').score,0,'matching direction and spacing alone do not prove a common reflection axis')
  const split={...unpainted,shapes:unpainted.shapes.flatMap(s=>s.prim==='segment'?Array.from({length:4},(_,i)=>({...s,id:s.id+'-piece-'+i,seq:100+i,p:{x1:s.p.x1+(s.p.x2-s.p.x1)*i/4,y1:s.p.y1+(s.p.y2-s.p.y1)*i/4,x2:s.p.x1+(s.p.x2-s.p.x1)*(i+1)/4,y2:s.p.y1+(s.p.y2-s.p.y1)*(i+1)/4}})):[s])},splitResult=score(split)
  close(original.E,splitResult.E,'splitting the same guide preserves E');close(original.Y,splitResult.Y,'splitting the same guide preserves Y')
  for(const a of original.ledger)close(a.score,splitResult.ledger.find(x=>x.id===a.id).score,'splitting preserves method '+a.id)
  const low=score(curved.transformCurved(get('combo-insets').doc,0,.03))
  check(Number.isFinite(low.E)&&low.E<get('combo-insets').E,'tiny full geometry cannot mint work area')
  const neutral=score(c.methodDocument({id:'neutral',shapes:[curved.circle(.9),curved.circle(.6),curved.circle(.3)],recipe:'fire'}))
  check(neutral.kind==='amplifier'&&neutral.E===0,'neutral nested circles alone cannot become processing')
  // Bounded geometry optimization: fixed coefficients, paid pigment and size.
  for(const n of [4,5,6,8,10])for(const ratio of [.56,.67,.76])for(const form of ['plain','insets','cut','compound']){
    let shapes=c.flower(n,ratio,.95);if(form==='insets'||form==='compound')shapes=c.insetWorkCircles(shapes,n)
    if(form==='cut'||form==='compound')shapes=c.radialCuts(shapes,n,.95)
    addSearch('circle',{n,ratio,form},shapes)
  }
  for(const n of [5,6,8,10])for(const bulge of [.22,.3,.38])for(const degree of [30,45,60])for(const cut of [false,true])addSearch('leaf',{n,bulge,degree,cut},c.spiralFlower(n,bulge,degree*Math.PI/180,cut))
  for(const bulge of [.12,.2,.28])addSearch('axes',{bulge},c.crossedAxes(bulge))
  for(const n of [3,4,6])for(const ratio of [.65,.76,.85])addSearch('scaled',{n,ratio},c.scaledNecklace(n,ratio))
  function addSearch(family,parameters,shapes){
    const spec={id:'search-'+search.length,name:family+' '+JSON.stringify(parameters),route:'优化候选',recipe:'fire',shapes,note:'固定系数的有界几何候选。'},doc=c.methodDocument(spec),r=score(doc)
    search.push({id:spec.id,family,parameters,kind:r.kind,E:r.E,Y:r.Y,load:r.load,length:r.length,methods:r.ledger.filter(x=>x.score>.005).map(x=>x.id),shapes})
  }
  const dominates=(a,b)=>a.E>=b.E-1e-7&&a.Y>=b.Y-1e-7&&(a.E>b.E+1e-7||a.Y>b.Y+1e-7)
  const pool=[...search.filter(s=>s.kind==='processing'),...rows.filter(r=>r.kind==='processing'&&r.recipe==='fire')],pareto=pool.filter(r=>!pool.some(s=>dominates(s,r))).map(({id,family,E,Y})=>({id,family,E,Y}))
  const fastestLeaf=search.filter(r=>r.family==='leaf'&&r.kind==='processing').sort((a,b)=>b.E-a.E)[0]?.id
  const picks=unique([...['circle','leaf'].map(family=>search.filter(r=>r.family===family&&r.kind==='processing').sort((a,b)=>Math.min(b.E,4*b.Y)-Math.min(a.E,4*a.Y))[0]?.id),fastestLeaf,...['axes','scaled'].map(family=>search.filter(r=>r.family===family&&r.kind==='processing').sort((a,b)=>Math.min(b.E,4*b.Y)-Math.min(a.E,4*a.Y))[0]?.id)].filter(Boolean))
  for(const id of picks){
    const s=search.find(x=>x.id===id),spec={id:s.id,name:id===fastestLeaf?'旋叶高供料稿':{circle:'优化复合圆花',leaf:'优化复合旋叶',axes:'优化三轴叶印',scaled:'优化缩比环列'}[s.family],route:'优化候选',recipe:'fire',note:JSON.stringify(s.parameters),shapes:s.shapes},doc=c.methodDocument(spec),r=score(doc)
    rows.push({...spec,shapes:undefined,...slim(r),doc,pigments:pigmentTotals(doc),drawing:drawingFor(curved.strokesFor(doc)),highlights:m.METHODS.map(method=>drawingFor(unique(r.proofs.filter(p=>p.method===method.id).flatMap(p=>p.edges)).map(i=>({curve:r.geometry.edges[i].curve,from:r.geometry.edges[i].from,to:r.geometry.edges[i].to,ink:[]}))))})
  }
  const packages={}
  for(const painted of [false,true]){
    const designs=rows.map((r,i)=>({id:i+1,name:r.name,doc:painted?r.doc:{...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)}}))
    const code=exportDesignPackage({version:1,kind:'folder',name:'加工阵多阵律试验'+(painted?'·染色':'·几何'),roots:designs.map(d=>d.id),designs}),decoded=importDesignPackage(code)
    check(decoded.designs.length===designs.length,'native '+(painted?'painted':'geometry')+' package')
    if(painted)for(let i=0;i<rows.length;i++){const r=score(decoded.designs[i].doc,rows[i].recipe);close(r.E,rows[i].E,rows[i].id+' imported E');close(r.Y,rows[i].Y,rows[i].id+' imported Y')}
    packages[painted?'painted':'geometry']=code
  }
  for(const r of rows){const group=rows.filter(x=>x.route===r.route),i=['复杂组合','横向比较','优化候选'].includes(r.route)?0:group.indexOf(r);r.prior=i?group[i-1].id:null;r.bill=inkBill(i?group[i-1].doc:{...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)},r.doc)}
  const result={status:'Independent method-library proposal; no runtime, wiki or economy integration.',context:{budget:400,capacity:355,coverage:.1,power:1,feed:'min(C0 E, F Y); effective equivalent-product feed only; pigment production costs not normalized'},methods:m.METHODS,checks,ablations,gates,pareto,search:search.map(({shapes,...r})=>r),rows}
  mkdirSync(out,{recursive:true});writeFileSync(resolve(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  writeFileSync(resolve(out,'search.json'),JSON.stringify({pareto,rows:result.search},null,2)+'\n')
  for(const [name,code] of Object.entries(packages))writeFileSync(resolve(out,'designs-'+name+'.txt'),code+'\n')
  renderReport(result)
  console.log('Verified',checks.length,'checks;',rows.length,'drawings;',search.length,'bounded candidates');console.log('Pareto',JSON.stringify(pareto))
}finally{await server.close()}

function unique(xs){return [...new Set(xs)]}
function renderReport(result){
  const methods=result.methods,visible={methods,rows:result.rows.map(({id,name,route,note,recipe,kind,E,Y,load,length,ledger,faces,bill,prior,drawing,highlights})=>({id,name,route,note,recipe,kind,E,Y,load,length,ledger,bill,prior,drawing,highlights,work:faces.map(f=>({e:f.baseE,y:f.baseY,s:f.methods.map(x=>[methods.findIndex(m=>m.id===x.id),x.score])}))}))}
  const data=JSON.stringify(visible).replaceAll('<','\\u003c')
  writeFileSync(resolve(out,'gallery.html'),readFileSync('tools/design/processing-methods.gallery.html','utf8').replace('/*MODEL_DATA*/null',data))
  const inline=process.argv.find(a=>a.startsWith('--inline='))?.slice(9)
  if(inline){const fragment=readFileSync('tools/design/processing-methods.fragment.html','utf8').replace('/*MODEL_DATA*/null',data);assert.ok(Buffer.byteLength(fragment,'utf8')<1_000_000,'inline fragment below 1 MB');writeFileSync(resolve(inline),fragment)}
}
function drawingFor(strokes){
  const fmt=n=>+n.toFixed(4),groups=new Map(),point=(c,t)=>c.t==='circle'?{x:c.c.x+c.r*Math.cos(t*Math.PI*2),y:c.c.y+c.r*Math.sin(t*Math.PI*2)}:{x:c.a.x+(c.b.x-c.a.x)*t,y:c.a.y+(c.b.y-c.a.y)*t}
  for(const s of strokes)for(const b of [{from:s.from??0,to:s.to??1,rgb:null},...s.ink]){
    const key=b.rgb?b.rgb.map(Math.round).join(','):'ghost',g=groups.get(key)??{d:'',last:null},a=point(s.curve,b.from),z=point(s.curve,b.to),token=fmt(a.x)+' '+fmt(a.y),end=fmt(z.x)+' '+fmt(z.y),move=g.last===token?'':' M '+token,c=s.curve
    if(c.t==='circle'&&b.to-b.from>1-1e-8)g.d+=move+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+fmt(c.c.x-c.r)+' '+fmt(c.c.y)+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+end
    else g.d+=move+(c.t==='circle'?' A '+fmt(c.r)+' '+fmt(c.r)+' 0 '+(b.to-b.from>.5?1:0)+' 1 '+end:' L '+end)
    g.last=end;groups.set(key,g)
  }
  return {paths:[...groups].map(([key,g])=>({d:g.d.trim(),rgb:key==='ghost'?null:key.split(',').map(Number)}))}
}
