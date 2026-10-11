/** Proposed mechanics audit, deliberately separate from real game settlement. */
import { createServer } from 'vite'
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const out=resolve(process.argv.slice(2).find(arg=>!arg.startsWith('--'))??'docs/reviews/2026-10-11/processing-topology')
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-processing-topology/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {candidates,documentFor,evaluate,orbit,rim}=await server.ssrLoadModule('/tools/design/processing-topology.ts')
  const {analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts')
  const {exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {inkTotal}=await server.ssrLoadModule('/src/core/ink/types.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const rows=[],checks=[]
  const close=(a,b,label)=>{assert.ok(Math.abs(a-b)<=1e-7*Math.max(1,Math.abs(a),Math.abs(b)),label);checks.push(label)}
  for(const s of candidates()){
    const doc=documentFor(s),a=evaluate(doc,s.stage,s.recipe),{geometry,...metrics}=a
    for(const shape of doc.shapes)for(const b of shape.ink??[]){
      assert.ok(shapePaths(shape)[0].total*(b.to-b.from)<=inkTotal(b.amounts)*.1+1e-7,`${s.id}: actual pigment coverage`)
    }
    close(a.ink,s.budget,`${s.id}: fixed pigment budget`)
    assert.ok(Number.isFinite(a.E)&&Number.isFinite(a.Y)&&a.E>=0&&a.Y>=1&&a.workArea<=Math.PI+1e-7,s.id)
    const current=analyzeProcessing(doc,s.recipe),nativeCurrent={E:current.factor,Y:current.yield,kind:a.nativeKind}
    rows.push({...s,...metrics,doc,nativeCurrent,rates:{scarce:Math.min(a.E,.5*a.Y),abundant:Math.min(a.E,10*a.Y)}})
    console.log(s.id,'E',a.E.toFixed(3),'Y',a.Y.toFixed(3),'cycles',a.cycles,'couplings',a.couplings)
  }
  const get=id=>rows.find(r=>r.id===id)
  assert.equal(get('control-amplifier').kind,'amplifier')
  assert.equal(get('control-tangent').kind,'amplifier')
  assert.equal(get('cluster-triple').pairs,3);assert.equal(get('cluster-hole').pairs,3)
  assert.equal(get('cluster-triple').cycles,0);assert.equal(get('cluster-hole').cycles,1)
  checks.push('Identical K3 pair graph distinguished by a real hole')
  const base=get('flower-six'),reordered={...base.doc,shapes:[...base.doc.shapes].reverse()},reverse=evaluate(reordered,3,'fire')
  close(base.E,reverse.E,'Drawing order preserves proposed E');close(base.Y,reverse.Y,'Drawing order preserves proposed Y')
  // Test geometry rotation using a uniformly painted sketch, avoiding wrapped
  // intervals. Scoring never depends on a screen-space left/right axis.
  const rotateSpec={...base,circles:base.circles.map(c=>({x:-c.y,y:c.x,r:c.r}))},turned=evaluate(documentFor(rotateSpec),3,'fire')
  close(base.E,turned.E,'Quarter turn preserves E');close(base.Y,turned.Y,'Quarter turn preserves Y')
  const duplicated={...base.doc,shapes:[...base.doc.shapes,...base.doc.shapes.map((s,i)=>{const {ink,...plain}=s;return {...plain,id:`duplicate-${i}`,seq:100+i}})]}
  close(base.E,evaluate(duplicated,3,'fire').E,'Coincident unpainted contours do not manufacture working area')
  const generator=addShape(addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.9}).doc,'tri',{cx:0,cy:0,R:.6,rot:0}).doc
  assert.equal(evaluate(generator,5,'fire').kind,'generator');checks.push('Native element core keeps generator priority')
  const expanded={...base,circles:base.circles.map(c=>({...c,r:c.r*.98}))}
  const perturbed=evaluate(documentFor(expanded),3,'fire')
  assert.ok(Math.abs(perturbed.E/base.E-1)<.15);checks.push('Small radius perturbation changes efficiency continuously')
  const phased=get('phase-aligned'),reference=evaluate(phased.doc,5,'fire'),angles=[]
  for(let degree=0;degree<=30;degree++){
    const angle=degree*Math.PI/180,spec={...phased,circles:[...phased.circles.slice(0,6),...orbit(6,.075,.063,angle),rim(.98)]},doc=documentFor(spec),plain=evaluate(doc,5,'fire'),advanced=evaluate(doc,6,'fire')
    assert.equal(advanced.cycles,2);assert.equal(advanced.couplings,1)
    assert.ok(Math.abs(plain.E/reference.E-1)<1e-6&&Math.abs(plain.Y/reference.Y-1)<1e-6,`Orientation ${degree} must not alter topology`)
    angles.push({degree,E:advanced.E,Y:advanced.Y})
  }
  assert.ok(angles.every((r,i)=>i===0||r.E<=angles[i-1].E+1e-5&&r.Y>=angles[i-1].Y-1e-5))
  checks.push('31-step rotation sweep keeps topology and exposes a continuous speed/yield tradeoff')
  assert.ok(get('branch-throughput').rates.abundant>get('branch-economy').rates.abundant)
  assert.ok(get('branch-throughput').rates.scarce<get('branch-economy').rates.scarce)
  checks.push('Scarce and abundant feed reverse the two mature families')
  const shares=painted=>exportDesignPackage({version:1,kind:'folder',name:painted?'加工阵拓扑设计试稿·染色':'加工阵拓扑设计试稿·几何',roots:rows.filter(r=>r.route!=='反例').map((_,i)=>i+1),designs:rows.filter(r=>r.route!=='反例').map((r,i)=>({id:i+1,name:r.name,doc:painted?r.doc:{...r.doc,shapes:r.doc.shapes.map(({ink,...s})=>s)}}))})
  mkdirSync(out,{recursive:true})
  for(const painted of [true,false]){
    const code=shares(painted);assert.equal(importDesignPackage(code).designs.length,rows.filter(r=>r.route!=='反例').length)
    writeFileSync(resolve(out,painted?'designs-painted.txt':'designs-geometry.txt'),code+'\n')
  }
  checks.push('Native design packages round trip; no proposed efficiencies embedded')
  const result={status:'Proposal only; native physical faces, paint, load and core detection. New E/Y formulas are not used by the game.',context:{capacity:355,coverage:.1,referenceArea:.8,power:1,scarceFeed:.5,abundantFeed:10,deviceBaseCapacity:1},checks,angles,rows}
  writeFileSync(resolve(out,'results.json'),JSON.stringify(result,null,2)+'\n')
  writeFileSync(resolve(out,'gallery.html'),gallery(result))
  const inline=process.argv.find(arg=>arg.startsWith('--inline='))?.slice('--inline='.length)
  if(inline){
    const visible=rows.map(({route,name,note,E,Y,budget,circles,colors})=>({route,name,note,E,Y,budget,circles,colors}))
    const source=readFileSync('tools/design/processing-topology.fragment.html','utf8')
    writeFileSync(resolve(inline),source.replace('/*MODEL_DATA*/null',JSON.stringify(visible).replaceAll('<','\\u003c')))
  }
  console.log('Verified',checks.length,'checks;',rows.length,'designs')
}finally{await server.close()}

function gallery(result){
  const data=JSON.stringify(result).replaceAll('<','\\u003c')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>加工阵 · 拓扑研究试稿</title>
<style>*{box-sizing:border-box}body{margin:0;background:#0e1220;color:#e7decc;font:16px/1.6 system-ui,"Microsoft YaHei",sans-serif}main{max-width:1120px;margin:auto;padding:30px 24px}h1{font-size:26px;font-weight:500;margin:0 0 8px}h2{font-size:21px;font-weight:500}p{color:#b5ad9b}nav{display:flex;gap:8px;flex-wrap:wrap;margin:20px 0}button{font:inherit;border:1px solid #514b3d;border-radius:6px;background:#161b2b;color:inherit;padding:7px 15px;cursor:pointer}button[aria-pressed=true]{color:#f2ce83;background:#2b2a28;border-color:#a28751}.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(270px,1fr));gap:24px}.drawing{display:block;width:100%;aspect-ratio:1}.label{color:#e6c788;margin-top:8px}.metrics{font-variant-numeric:tabular-nums;display:flex;gap:15px;flex-wrap:wrap}.note{font-size:14px;min-height:3em;color:#b5ad9b}.funds{font-size:14px;color:#b5ad9b}.table{width:100%;border-collapse:collapse;font-size:14px}.table td,.table th{text-align:left;padding:8px 6px;border-bottom:1px solid #343747}details{margin-top:20px}a{color:#e6c788}header{max-width:850px}footer{color:#b5ad9b;margin-top:30px}svg .body{stroke-width:.009;fill:none;stroke-linecap:round}svg .ghost{stroke:#b7a878;opacity:.28;stroke-width:.007;fill:none}svg .ward{stroke:#767b91;opacity:.25;stroke-width:.004;fill:none}svg .highlight{fill:#e4b56c;opacity:.12;stroke:none}svg text{fill:#d5cbb5;font-size:.1px}@media(max-width:600px){main{padding:18px 14px}.grid{grid-template-columns:1fr}h1{font-size:22px}.table td,.table th{padding:7px 3px}.optional{display:none}}</style>
<main><header><h1>加工阵 · 拓扑研究试稿</h1><p>先交织，再调和、环列、包络与复合。原生法阵几何；E、Y 为独立设计模型的计算结果，尚未写入游戏。</p></header>
<nav aria-label="构筑路线" id="routes"></nav><h2 id="route-name"></h2><div class="grid" id="drawings"></div>
<details><summary>全部数值与比较条件</summary><p>同一路线固定总墨量、色力与承载上限。产量使用单位基速 1 点／分钟；紧缺供料为 0.5、充足供料为 10 点／分钟。彩墨账单是总墨资源量，未折算为原墨或游玩耗时。</p><table class="table"><thead><tr><th>阵图</th><th>E</th><th>Y</th><th>紧缺产量</th><th class="optional">充足产量</th></tr></thead><tbody id="all-metrics"></tbody></table></details>
<footer>染色原稿和几何原稿均可导入当前阵图库；当前游戏将使用原有阵律结算。<a href="designs-geometry.txt">几何分享码</a> · <a href="designs-painted.txt">染色分享码</a> · <a href="results.json">完整结果</a></footer></main>
<script>const result=${data};window.__topologyResults=result;const routes=[...new Set(result.rows.map(x=>x.route))],initial=new URLSearchParams(location.search).get('route');let current=routes.includes(initial)?initial:routes[0];const f=n=>n.toFixed(3);
function drawing(r){let paths='<circle class="ward" r="1"/>';for(let i=0;i<r.circles.length;i++){const c=r.circles[i];paths+='<circle class="ghost" cx="'+c.x+'" cy="'+c.y+'" r="'+c.r+'"/>';for(const b of r.colors[i]){const lo=b.from*Math.PI*2,hi=b.to*Math.PI*2,x1=c.x+c.r*Math.cos(lo),y1=c.y+c.r*Math.sin(lo),x2=c.x+c.r*Math.cos(hi),y2=c.y+c.r*Math.sin(hi),color='rgb('+b.rgb.map(Math.round).join(',')+')';if(b.to-b.from>1-1e-8)paths+='<circle class="body" stroke="'+color+'" cx="'+c.x+'" cy="'+c.y+'" r="'+c.r+'"/>';else paths+='<path class="body" stroke="'+color+'" d="M '+x1+' '+y1+' A '+c.r+' '+c.r+' 0 '+(hi-lo>Math.PI?1:0)+' 1 '+x2+' '+y2+'"/>';}}return '<svg class="drawing" viewBox="-1.04 -1.04 2.08 2.08" role="img" aria-label="'+r.name+'"><title>'+r.name+'</title>'+paths+'</svg>'}
function render(){document.getElementById('route-name').textContent=current;document.getElementById('routes').innerHTML=routes.map(s=>'<button type="button" aria-pressed="'+(s===current)+'" data-route="'+s+'">'+s+'</button>').join('');document.getElementById('drawings').innerHTML=result.rows.filter(r=>r.route===current).map(r=>'<article>'+drawing(r)+'<div class="label">'+r.name+'</div><div class="metrics"><span>E '+f(r.E)+'</span><span>Y '+f(r.Y)+'</span></div><div class="funds">研究阶段 '+r.stage+' · 总墨量 '+r.budget+' · '+r.circles.length+' 个圆</div><div class="note">'+r.note+'</div></article>').join('');document.querySelectorAll('[data-route]').forEach(b=>b.onclick=()=>{current=b.dataset.route;render()});}
document.getElementById('all-metrics').innerHTML=result.rows.map(r=>'<tr><td>'+r.name+'</td><td>'+f(r.E)+'</td><td>'+f(r.Y)+'</td><td>'+f(r.rates.scarce)+'</td><td class="optional">'+f(r.rates.abundant)+'</td></tr>').join('');render();</script></html>`
}
