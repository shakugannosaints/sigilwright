/** Curved-contour continuation audit; no player state or game rules changed. */
import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
const out=resolve(process.argv.find(arg=>arg.startsWith('--out='))?.slice(6)??'docs/reviews/2026-10-11/processing-curved')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-curved/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const m=await server.ssrLoadModule('/tools/design/processing-curved.ts')
  const {curvedCases}=await server.ssrLoadModule('/tools/design/processing-curved-cases.ts')
  const old=await server.ssrLoadModule('/tools/design/processing-topology.ts')
  const {inkBill,paintInterval}=await server.ssrLoadModule('/src/core/ink/pigment.ts')
  const {exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {inkTotal}=await server.ssrLoadModule('/src/core/ink/types.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const rows=[],checks=[]
  const check=(yes,label)=>{assert.ok(yes,label);checks.push(label)}
  const close=(a,b,label,tol=1e-7)=>check(Math.abs(a-b)<=tol*Math.max(1,Math.abs(a),Math.abs(b)),label)
  const rate=(r,{base=1,one=10,two=10,element=Infinity}={})=>Math.min(base*r.E,2*one*r.Y,2*two*r.Y,Number.isFinite(element)?element*r.E:Infinity)
  for(const s of curvedCases()){
    const doc=m.documentCurved(s),{geometry,outlineData,...a}=m.evaluateCurved(doc,s.stage,s.recipe)
    close(a.ink,s.budget,s.id+': paid pigment budget')
    check(a.workArea<=Math.PI+1e-7&&a.E>=0&&a.Y>=1&&Number.isFinite(a.E)&&Number.isFinite(a.Y),s.id+': bounded physical work and finite E/Y')
    for(const shape of doc.shapes)for(const b of shape.ink??[])assert.ok(shapePaths(shape)[0].total*(b.to-b.from)<=inkTotal(b.amounts)*.1+1e-7)
    rows.push({...s,...a,doc,drawing:drawingFor(m.strokesFor(doc)),rates:{scarce:Math.min(a.E,.5*a.Y),abundant:Math.min(a.E,10*a.Y),imbalanced:rate(a,{one:.1,two:4}),zero:rate(a,{one:0,two:4})}})
    console.log(s.id,'E',a.E.toFixed(3),'Y',a.Y.toFixed(3),'cycles',a.cycles,'couplings',a.couplings)
  }
  const get=id=>rows.find(r=>r.id===id)
  for(const s of old.candidates().filter(x=>['flower-six','phase-aligned','phase-staggered','branch-throughput','steam-roles'].includes(x.id))){
    const doc=old.documentFor(s),stage=s.recipe==='steam'?5:s.stage,a=old.evaluate(doc,stage,s.recipe),b=m.evaluateCurved(doc,stage,s.recipe)
    close(a.E,b.E,s.id+': circle baseline E');close(a.Y,b.Y,s.id+': circle baseline Y')
  }
  const leaf=get('leaf-extended'),doc=leaf.doc
  const reversed=m.evaluateCurved({...doc,shapes:[...doc.shapes].reverse()},4)
  close(leaf.E,reversed.E,'Arc drawing order preserves E');close(leaf.Y,reversed.Y,'Arc drawing order preserves Y')
  const rotated=m.evaluateCurved(m.transformCurved(doc,.137),4)
  close(leaf.E,rotated.E,'Non-grid rotation preserves E',2e-5);close(leaf.Y,rotated.Y,'Non-grid rotation preserves Y',2e-5)
  const duplicate={...doc,shapes:[...doc.shapes,...doc.shapes.filter(s=>s.prim==='arc').map((s,i)=>{const {ink,...plain}=s;return {...plain,id:`duplicate-${i}`,seq:100+i}})]}
  const deduplicated=m.evaluateCurved(duplicate,4)
  close(leaf.E,deduplicated.E,'Duplicate unpainted arc chains cannot mint area');close(leaf.Y,deduplicated.Y,'Duplicate arc chain yield is unchanged')
  // Replace every sampled arc segment by exactly the same segment primitive,
  // conserving both its actual physical pigment and normalized parameter.
  let split=emptyDoc()
  for(const shape of doc.shapes){
    if(shape.prim!=='arc'){split=addShape(split,shape.prim,shape.p).doc;split.shapes.at(-1).ink=shape.ink;continue}
    for(const path of shapePaths(shape)){
      const c=path.curve;assert.equal(c.t,'seg')
      split=addShape(split,'segment',{x1:c.a.x,y1:c.a.y,x2:c.b.x,y2:c.b.y}).doc
      let piece=split.shapes.at(-1)
      for(const b of shape.ink??[]){const lo=Math.max(b.from,path.offset/path.total),hi=Math.min(b.to,(path.offset+path.length)/path.total);if(hi>lo){const fraction=(hi-lo)/(b.to-b.from),amounts=Object.fromEntries(Object.entries(b.amounts).map(([k,v])=>[k,v*fraction]));piece=paintInterval(piece,(lo*path.total-path.offset)/path.length,(hi*path.total-path.offset)/path.length,amounts)}}
      split.shapes[split.shapes.length-1]=piece
    }
  }
  const fragments=m.evaluateCurved(split,4)
  check(fragments.eta===1,'Physical segment equivalence compared below capacity')
  close(leaf.E,fragments.E,'Same strokes as separate segments preserve E',2e-5);close(leaf.Y,fragments.Y,'Same strokes as separate segments preserve Y',2e-5);close(leaf.ink,fragments.ink,'Splitting primitives preserves actual pigment')
  check(get('control-open').kind==='amplifier'&&get('control-open').E===0,'Open arcs have no processing licence')
  check(get('control-plain').kind==='amplifier'&&get('control-plain').E===0,'Concentric annulus is not itself processing')
  const core=addShape(doc,'tri',{cx:0,cy:0,R:.07,rot:.13}).doc
  check(m.evaluateCurved(core,6).kind==='generator','Native core retains generator priority in arc design')
  check(get('leaf-extended').E>get('leaf-thin').E*1.3,'Leaf geometry creates a material upgrade within fixed budget')
  check(get('leaf-extended').E>get('leaf-tangential').E,'Leaf twist matters beyond shape count')
  check(get('color-roles').roles.harmony>get('color-flat').roles.harmony,'Ingredient boundary roles improve actual RGB harmony')
  check(get('color-roles').roles.harmony>get('color-wrong').roles.harmony,'Swapped boundary color roles lose harmony')
  const pointMatch=get('boundary-aligned'),pointWrong=get('boundary-wrong'),averageMatch=m.evaluateCurved(pointMatch.doc,6,'fire','average'),averageWrong=m.evaluateCurved(pointWrong.doc,6,'fire','average')
  close(averageMatch.evidence.links[0].color,averageWrong.evidence.links[0].color,'Legacy average RGB misses a displaced paint pattern')
  check(pointMatch.evidence.links[0].color>pointWrong.evidence.links[0].color*2,'Actual boundary correspondence distinguishes equal color totals')
  close(m.evaluateCurved(pointMatch.doc,5).E,m.evaluateCurved(pointWrong.doc,5).E,'Position counterexample isolates stage-six correspondence')
  const pointReordered=m.evaluateCurved({...pointMatch.doc,shapes:[...pointMatch.doc.shapes].reverse()},6)
  close(pointMatch.E,pointReordered.E,'Colored correspondence preserves drawing order')
  const pointRotated=m.evaluateCurved(m.transformCurved(pointMatch.doc,.137),6)
  close(pointMatch.E,pointRotated.E,'Physical boundary pattern rotation preserves E',2e-5)
  close(pointMatch.evidence.links[0].color,pointRotated.evidence.links[0].color,'Physical boundary pattern rotation preserves correspondence',2e-5)
  const correspondenceFix={legacy:{aligned:averageMatch.evidence.links[0].color,wrong:averageWrong.evidence.links[0].color},pointwise:{aligned:pointMatch.evidence.links[0].color,wrong:pointWrong.evidence.links[0].color},scope:'Finite physical-arclength interval correspondence, not general conformal mapping'}
  check(get('composite-balanced').E>get('composite-small').E&&get('composite-balanced').Y>get('composite-small').Y,'Tiny inner layer does not replace balanced work area')
  const phase=[]
  for(let degree=0;degree<=30;degree++){
    const source=get('phase-leaf-0'),shapes=source.shapes.map((s,i)=>{
      if(i<6||i>=18)return s
      const d=m.rawCurved({shapes:[s]}),t=m.transformCurved(d,degree*Math.PI/180)
      return {prim:t.shapes[0].prim,p:t.shapes[0].p}
    }),s={...source,shapes},r=m.evaluateCurved(m.documentCurved(s),6)
    check(r.cycles===2&&r.couplings===1,`Mixed contour topology at rotation ${degree}`)
    phase.push({degree,E:r.E,Y:r.Y})
  }
  check(phase.every((r,i)=>!i||Math.abs(r.E-phase[i-1].E)<.6&&Math.abs(r.Y-phase[i-1].Y)<.3),'Arc phase sweep has no unexplained large jumps')
  const bills={
    freePreview:inkBill(doc,doc),
    shapeAdjustment:inkBill(doc,m.documentCurved({...leaf,shapes:get('leaf-tangential').shapes})),
    rotation:inkBill(get('phase-leaf-0').doc,get('phase-leaf-30').doc),
    recolor:inkBill(get('color-flat').doc,get('color-roles').doc),
    boundaryCorrection:inkBill(pointWrong.doc,pointMatch.doc),
    erase:inkBill(doc,emptyDoc())
  }
  check(Object.keys(bills.freePreview).length===0,'Identical preview has no native bill')
  close(bills.erase['ink.raw'],leaf.budget,'Deleting paid colored geometry has its actual cleaning bill')
  check(bills.recolor['ink.raw']>0,'Role recoloring includes native raw-ink cleaning cost')
  check(rows.every(r=>r.rates.zero===0),'Missing one ingredient prevents sustained output')
  check(get('family-double').rates.scarce>get('family-circle').rates.scarce&&get('family-circle').rates.abundant>get('family-double').rates.abundant,'Supply still reverses mature family ranking')
  const packages={}
  for(const painted of [false,true]){
    const ds=rows.filter(r=>r.route!=='反例').map((r,i)=>({id:i+1,name:r.name,doc:painted?r.doc:{...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)}}))
    const code=exportDesignPackage({version:1,kind:'folder',name:'加工阵弧域试稿'+(painted?'·染色':'·几何'),roots:ds.map(d=>d.id),designs:ds})
    const back=importDesignPackage(code);check(back.designs.length===ds.length,'Native '+(painted?'painted':'geometry')+' package round trip')
    packages[painted?'painted':'geometry']=code
  }
  const gates=[]
  const mature=get('family-mixed')
  for(let stage=1;stage<=6;stage++){const r=m.evaluateCurved(mature.doc,stage);gates.push({stage,E:r.E,Y:r.Y,roles:r.roles})}
  const probes={
    annuli:[.1,.3,.6,.8,.89].map(inner=>({outer:.9,inner,modulus:Math.log(.9/inner)/(2*Math.PI),radial:Math.log(.9/inner)/(2*Math.PI),angular:2*Math.PI/Math.log(.9/inner),physicalLength:2*Math.PI*(.9+inner),area:Math.PI*(.9**2-inner**2)})),
    directionCoverage:rows.filter(r=>['family-circle','family-leaf','family-mixed','ribbon-balanced'].includes(r.id)).map(r=>({id:r.id,name:r.name,...directionProbe(m,r.doc)})),
    scope:'Annulus values are analytic; direction witnesses cover a finite rectangle inside one convex physical contour, not all unions or continuous Kakeya motion. Neither probe grants E/Y.'
  }
  for(const r of probes.annuli)close(r.radial*r.angular,1,'Analytic radial/angular annulus reciprocity')
  const result={status:'Independent continuation prototype; no game integration or actual economy timeline.',context:{capacity:355,coverage:.1,power:1,deviceBase:1,secondaryIngredientPerOutput:.5,scarceFeed:.5,abundantFeed:10},checks,phase,bills,gates,probes,correspondenceFix,rows}
  mkdirSync(out,{recursive:true})
  writeFileSync(resolve(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  for(const [key,code]of Object.entries(packages))writeFileSync(resolve(out,`designs-${key}.txt`),code+'\n')
  const visible=rows.map(({id,name,route,stage,budget,E,Y,note,load,length,outlines,drawing})=>({id,name,route,stage,budget,E,Y,note,load,length,outlines,drawing}))
  writeFileSync(resolve(out,'gallery.html'),gallery(visible))
  const inline=process.argv.find(arg=>arg.startsWith('--inline='))?.slice(9)
  if(inline)writeFileSync(resolve(inline),readFileSync('tools/design/processing-curved.fragment.html','utf8').replace('/*MODEL_DATA*/null',JSON.stringify(visible).replaceAll('<','\\u003c')))
  console.log('Verified',checks.length,'checks;',rows.length,'designs; bills',JSON.stringify(bills));console.log('Correspondence',JSON.stringify(correspondenceFix));console.log('Gates',JSON.stringify(gates));console.log('Probes',JSON.stringify(probes.directionCoverage.map(({witnesses,...r})=>r)))
}finally{await server.close()}

function drawingFor(strokes){
  // Display coordinates only. Scoring, bills and exported docs keep native
  // doubles; four places are subpixel at the supported gallery widths.
  const fmt=n=>+n.toFixed(4),paths=[],point=(c,t)=>c.t==='circle'?{x:c.c.x+c.r*Math.cos(t*Math.PI*2),y:c.c.y+c.r*Math.sin(t*Math.PI*2)}:{x:c.a.x+(c.b.x-c.a.x)*t,y:c.a.y+(c.b.y-c.a.y)*t}
  const path=(c,lo,hi)=>{const a=point(c,lo),b=point(c,hi),move=`M ${fmt(a.x)} ${fmt(a.y)}`;if(c.t==='circle'&&hi-lo>1-1e-8)return `${move} A ${fmt(c.r)} ${fmt(c.r)} 0 1 1 ${fmt(c.c.x-c.r)} ${fmt(c.c.y)} A ${fmt(c.r)} ${fmt(c.r)} 0 1 1 ${fmt(a.x)} ${fmt(a.y)}`;return move+(c.t==='circle'?` A ${fmt(c.r)} ${fmt(c.r)} 0 ${hi-lo>.5?1:0} 1 ${fmt(b.x)} ${fmt(b.y)}`:` L ${fmt(b.x)} ${fmt(b.y)}`)}
  const groups=new Map()
  for(const s of strokes){for(const b of [{from:0,to:1,rgb:null},...s.ink]){const key=b.rgb?b.rgb.map(Math.round).join(','):'ghost',list=groups.get(key)??[];list.push(path(s.curve,b.from,b.to));groups.set(key,list)}}
  for(const [key,d]of groups)paths.push({d:d.join(' '),rgb:key==='ghost'?null:key.split(',').map(Number)})
  return {paths}
}
function directionProbe(m,doc){
  const {os}=m.domainGeometry(doc),length=.70,width=.04,angles=Array.from({length:24},(_,i)=>i*Math.PI/24),witnesses=[]
  // Circle and convex arc leaves allow an exact rectangle test by vertices;
  // nonconvex contours are excluded, never declared uncovered by this subset.
  const convex=o=>o.circle||o.points.every((p,i,ps)=>{const a=ps[(i+1)%ps.length],b=ps[(i+2)%ps.length];return (a.x-p.x)*(b.y-a.y)-(a.y-p.y)*(b.x-a.x)>=-1e-10})
  const candidates=os.filter(o=>convex(o)&&o.center&&o.sources.length>0&&o.radius<.9)
  for(const angle of angles){
    const u={x:Math.cos(angle),y:Math.sin(angle)},v={x:-u.y,y:u.x}
    const o=candidates.find(o=>[-1,1].every(a=>[-1,1].every(b=>m.contains(o,{x:o.center.x+a*length/2*u.x+b*width/2*v.x,y:o.center.y+a*length/2*u.y+b*width/2*v.y}))))
    if(o)witnesses.push({angle,center:o.center})
  }
  return {length,width,sampledDirections:24,witnessed:witnesses.length,scope:'Sufficient convex-contour witnesses only; unproven union directions remain unknown',witnesses}
}
function gallery(rows){return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>加工阵 · 弧域后段验证</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0e1220;color:#e7decc;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1120px;margin:auto;padding:26px 24px}h1{font-size:25px;font-weight:500;margin:0}h2{font-size:20px;font-weight:500}p{color:#b5ad9b}nav{display:flex;gap:8px;flex-wrap:wrap;margin:18px 0}button{font:inherit;color:inherit;background:#161b2b;border:1px solid #514b3d;border-radius:6px;padding:7px 13px;cursor:pointer}button[aria-pressed=true]{color:#f2ce83;border-color:#a28751;background:#2b2a28}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:22px}.drawing{display:block;width:100%;aspect-ratio:1}.drawing path{fill:none;stroke-width:.009;stroke-linecap:round;stroke-linejoin:round}.drawing .ghost{stroke:#b7a878;opacity:.25;stroke-width:.006}.drawing .ward{fill:none;stroke:#767b91;opacity:.25;stroke-width:.004}.label{color:#e6c788}.metrics{display:flex;gap:16px;flex-wrap:wrap;font-variant-numeric:tabular-nums}.note,.budget{color:#b5ad9b;font-size:14px}.note{margin-top:5px}.table{width:100%;border-collapse:collapse;font-size:14px}.table td,.table th{text-align:left;padding:8px 5px;border-bottom:1px solid #343747}a{color:#e6c788}footer{margin-top:25px}details{margin-top:22px}@media(max-width:600px){main{padding:18px 14px}.grid{grid-template-columns:1fr}.optional{display:none}}</style>
<main><h1>加工阵 · 弧域后段验证</h1><p>使用现有圆弧与线段绘制闭合轮廓，并读取原生面域、物理墨量与 RGB。E／Y 为独立提案值，尚未接入游戏。</p><nav id="routes" aria-label="构筑路线"></nav><h2 id="route-name"></h2><div class="grid" id="drawings"></div><details><summary>全部提案数值</summary><table class="table"><thead><tr><th>阵图</th><th>E</th><th>Y</th><th class="optional">物理长度</th></tr></thead><tbody id="table"></tbody></table></details><footer><a href="designs-geometry.txt">几何分享码</a> · <a href="designs-painted.txt">染色分享码</a> · <a href="results.json">核验数据</a> · <a href="search.json">369 个候选</a></footer></main>
<script>const rows=${JSON.stringify(rows).replaceAll('<','\\u003c')};window.__curvedResults=rows;const groups=[...new Set(rows.map(r=>r.route))],initial=new URLSearchParams(location.search).get('route');let current=groups.includes(initial)?initial:groups[0];
function picture(r){return '<svg class="drawing" role="img" viewBox="-1.04 -1.04 2.08 2.08" aria-label="'+r.name+'"><title>'+r.name+'</title><circle class="ward" r="1"/>'+r.drawing.paths.map(p=>'<path class="'+(p.rgb?'paint':'ghost')+'" '+(p.rgb?'stroke="rgb('+p.rgb.join(',')+')" ':'')+'d="'+p.d+'"/>').join('')+'</svg>'}
function render(){document.getElementById('route-name').textContent=current;document.getElementById('routes').innerHTML=groups.map(s=>'<button type="button" data-route="'+s+'" aria-pressed="'+(s===current)+'">'+s+'</button>').join('');document.getElementById('drawings').innerHTML=rows.filter(r=>r.route===current).map(r=>'<article>'+picture(r)+'<div class="label">'+r.name+'</div><div class="metrics"><span>E '+r.E.toFixed(3)+'</span><span>Y '+r.Y.toFixed(3)+'</span></div><div class="budget">阶段 '+r.stage+' · 总墨量 '+r.budget+' · '+r.outlines+' 个闭合轮廓</div><div class="note">'+r.note+'</div></article>').join('');document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{current=b.dataset.route;render()})}
document.getElementById('table').innerHTML=rows.map(r=>'<tr><td>'+r.name+'</td><td>'+r.E.toFixed(3)+'</td><td>'+r.Y.toFixed(3)+'</td><td class="optional">'+r.length.toFixed(3)+'</td></tr>').join('');render();</script></html>`}
