import {createServer} from 'vite';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import Decimal from 'break_eternity.js';

const destination=resolve('docs/reviews/2026-10-11/processing-spatial');
if(process.argv.includes('--render-only')){
  renderReport(JSON.parse(readFileSync(resolve(destination,'results.json'),'utf8')));
  console.log('Regenerated gallery from verified results.');
  process.exit(0);
}
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/sigilwright-spatial/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'});
try{
  await server.ssrLoadModule('/src/content/index.ts');
  const m=await server.ssrLoadModule('/tools/design/processing-spatial.ts');
  const c=await server.ssrLoadModule('/tools/design/processing-spatial-cases.ts');
  const curved=await server.ssrLoadModule('/tools/design/processing-curved.ts');
  const pigment=await server.ssrLoadModule('/src/core/ink/pigment.ts');
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts');
  const {exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts');
  const {compressedInkFeed,INK_FEED_RATE,INK_IDLE_RATE}=await server.ssrLoadModule('/src/core/ink/production.ts');
  const checks=[],close=(a,b,name,tol=2e-5)=>{assert.ok(Math.abs(a-b)<=tol*Math.max(1,Math.abs(b)),`${name}: ${a} != ${b}`);checks.push(name)};
  const check=(ok,name)=>{assert.ok(ok,name);checks.push(name)};
  // Actual corresponding element flow and the runtime compression function.
  // Each of two ingredient streams is specified independently, with no stock.
  const C=compressedInkFeed(new Decimal('1e273')).mul(INK_FEED_RATE*4).add(INK_IDLE_RATE).toNumber();
  const scenarios=[{id:'scarce',name:'基础墨紧张',F:.35*C},{id:'balanced',name:'平衡供料',F:1.2*C},{id:'rich',name:'基础墨充足',F:16*C}];
  const analyses=new WeakMap(),evaluate=doc=>{const hit=analyses.get(doc);if(hit)return hit;const r=m.evaluateSpatial(doc);analyses.set(doc,r);return r};
  const slim=r=>({E:r.E,Y:r.Y,kind:r.kind,load:r.load,eta:r.eta,length:r.length,runtime:r.runtime,phaseOff:r.phaseOff,sameOff:r.sameOff,oppositeOff:r.oppositeOff,
    ledger:r.ledger,proofs:r.proofs.map(p=>({...p,edges:undefined})),
    methods:r.raw.ledger.filter(x=>x.score>1e-5).map(x=>({id:x.id,name:x.name,score:x.score})),
    roles:r.raw.base.roles,cycles:r.raw.base.evidence.cycles.length,couplings:r.raw.base.evidence.links.length,
    rates:scenarios.map(s=>({id:s.id,rate:Math.min(C*r.E,2*s.F*r.Y),bottleneck:C*r.E<=2*s.F*r.Y?'capacity':'ingredients',ingredient:Math.min(C*r.E,2*s.F*r.Y)/2/r.Y}))});
  const rows=[];
  for(const spec of c.spatialCases()){
    const doc=c.spatialDocument(spec),r=evaluate(doc);
    rows.push({...spec,shapes:undefined,...slim(r),doc});
  }
  console.log('INITIAL',JSON.stringify(rows.map(r=>({id:r.id,E:+r.E.toFixed(3),Y:+r.Y.toFixed(3),load:r.load,laws:r.ledger.filter(l=>l.score>.005).map(l=>l.id),same:r.E-r.sameOff.E,opposite:r.Y-r.oppositeOff.Y}))));
  if(process.argv.includes('--probe'))process.exitCode=0;
  else{
    const search=[],candidates=[];
    const add=(family,parameters,shapes)=>candidates.push({family,parameters,shapes});
    for(const n of [6,8,10])for(const ratio of [.63,.7,.72,.77])for(const inner of [.45,.65,.82])add('圆花炼域',{n,ratio,inner},c.circleRoute(n,ratio,inner));
    for(const n of [6,8])for(const bulge of [.18,.24,.3])for(const degree of [30,45,60])for(const inner of [false,true])add('旋叶编织',{n,bulge,degree,inner},c.leafRoute(n,bulge,degree,true,inner));
    for(const count of [3,4])for(const scale of [.36,.42,.48])for(const offset of [.38,.48,.56])add('多心镶嵌',{count,scale,offset},c.compoundRoute(count,scale,offset));
    for(const count of [3,4,6])for(const scale of [.4,.48])for(const offset of [.35,.46,.55])add('孔缘承接',{count,scale,offset},c.relayRoute(count,scale,offset));
    const paints=[{mode:'uniform'},{mode:'roles'},{mode:'bands',phase:.125,innerPhase:0},{mode:'focused',phase:0,innerPhase:.5,focus:3}];
    for(let i=0;i<candidates.length;i++){
      const candidate=candidates[i];
      for(const paint of paints){
        const spec={id:'candidate-'+search.length,name:'固定条件候选',route:candidate.family,note:'有界几何与配色候选。',shapes:candidate.shapes,paint};
        let doc,r;
        try{doc=c.spatialDocument(spec);r=evaluate(doc)}catch(error){search.push({id:spec.id,family:candidate.family,parameters:candidate.parameters,paint,rejected:String(error)});continue}
        const s={...spec,shapes:undefined,family:candidate.family,parameters:candidate.parameters,...slim(r)};
        search.push(s);
        if(r.kind==='processing')s.doc=doc;
      }
      if(i%20===0)console.log('SEARCH',i+1,'/',candidates.length);
    }
    for(const family of ['圆花炼域','旋叶编织','多心镶嵌','孔缘承接']){
      const pool=search.filter(s=>s.family===family&&s.kind==='processing');
      for(const objective of ['balanced','scarce','rich']){
        const best=pool.sort((a,b)=>b.rates.find(r=>r.id===objective).rate-a.rates.find(r=>r.id===objective).rate)[0];
        if(!best||rows.some(r=>r.searchId===best.id))continue;
        rows.push({...best,id:family+'-'+objective,searchId:best.id,name:{balanced:'平衡供料候选',scarce:'节墨候选',rich:'高速候选'}[objective],route:family,step:rows.filter(r=>r.route===family&&!r.control).length+1,note:constructionNote(family,best.parameters,best.paint)});
      }
    }
    // One exact geometry and bill, actual pigment moved without repainting.
    const phaseSpec={shapes:c.circleRoute(6,.63,.65,0,false,false),paint:{mode:'bands',phase:0,productShare:.2}},phaseDoc=c.spatialDocument(phaseSpec);
    const pr=evaluate(phaseDoc),innerIds=new Set(pr.raw.base.evidence.links.flatMap(l=>pr.raw.base.evidence.cycles[l.child].ids.flatMap(i=>pr.raw.base.outlineData[i].sources)));
    check(innerIds.size>0,'phase control has a proved contained inner cycle');
    const shifts=[0,.25,.5];
    for(const shift of shifts){
      const doc=shiftPaint(phaseDoc,innerIds,shift,pigment.paintInterval),r=evaluate(doc);
      rows.push({id:'phase-'+shift,name:{0:'内外同相',.25:'移动四分之一圈',.5:'配方反相'}[shift],route:'相位对照',paint:phaseSpec.paint,note:'仅移动内层实际墨迹，几何、墨量与每段浓度保持不变。',...slim(r),doc});
    }
    const full=[{from:0,to:1,q:1,amounts:{fire:1}}],blue=[{from:0,to:1,q:1,amounts:{water:1}}];
    close(m.compareProfiles(full,full,'steam').same,1,'same pure ingredient correspondence');
    close(m.compareProfiles(full,full,'steam').opposite,0,'same correspondence does not get opposition');
    close(m.compareProfiles(full,blue,'steam').opposite,1,'two correct pure ingredients form opposition');
    close(m.compareProfiles(full,blue,'fire').opposite,0,'single ingredient recipe cannot claim arbitrary opposition');
    close(m.compareProfiles([{...full[0],q:0}],blue,'steam').opposite,0,'unpainted side has no free opposition');
    close(m.compareProfiles([{...full[0],to:.01}],blue,'steam').opposite,.01,'tiny colour mark receives only tiny physical support');
    const split=[{...full[0],to:.4},{...full[0],from:.4}];
    close(m.compareProfiles(split,blue,'steam').opposite,1,'subdivision cannot multiply phase evidence');
    const phaseRows=rows.filter(r=>r.route==='相位对照');
    const coatingDistribution=doc=>{
      const out={};
      for(const shape of doc.shapes){const total=shapePaths(shape)[0].total;
        for(const band of shape.ink){const length=(band.to-band.from)*total,mass=Object.values(band.amounts).reduce((s,n)=>s+n,0);
          for(const [color,amount] of Object.entries(band.amounts)){const item=out[color]??{length:0,densityMoment:0};item.length+=length*amount/mass;item.densityMoment+=length*(mass/length)**2*amount/mass;out[color]=item}
        }
      }
      return out;
    };
    const originalDistribution=coatingDistribution(phaseRows[0].doc);
    for(const row of phaseRows){
      const distribution=coatingDistribution(row.doc);
      check(JSON.stringify(row.doc.shapes.map(({ink,...s})=>s))===JSON.stringify(phaseRows[0].doc.shapes.map(({ink,...s})=>s)),row.id+' unchanged phase-control geometry');
      for(const color of Object.keys(c.PIGMENT_BUDGET)){close(distribution[color].length,originalDistribution[color].length,row.id+' unchanged dyed length '+color);close(distribution[color].densityMoment,originalDistribution[color].densityMoment,row.id+' unchanged coating density '+color)}
      close(row.oppositeOff.E,row.E,row.id+' opposition changes material yield without a second speed bonus');
    }
    const phaseBase=phaseRows[0],duplicated={...phaseBase.doc,shapes:[...phaseBase.doc.shapes,...phaseBase.doc.shapes.map(({ink,...s},i)=>({...s,id:'unpainted-copy-'+i,seq:1000+i}))]},duplicateScore=evaluate(duplicated);
    close(duplicateScore.E,phaseBase.E,'duplicate unpainted outlines do not mint speed');close(duplicateScore.Y,phaseBase.Y,'duplicate unpainted outlines do not mint yield');
    const miniature=evaluate(curved.transformCurved(phaseBase.doc,0,.25));check(miniature.E<phaseBase.E*.2,'shrinking the whole design cannot earn full-sized throughput');
    const empty=c.spatialDocument({shapes:[curved.circle(.95),curved.circle(.7),curved.circle(.4)],paint:{mode:'uniform'}}),emptyScore=evaluate(empty);
    check(emptyScore.kind==='amplifier'&&emptyScore.E===0&&emptyScore.Y===1,'nested circles alone cannot claim processing bonuses');
    for(const row of rows){
      check(row.kind==='processing',row.id+' remains a native processing design');
      check(Number.isFinite(row.E)&&row.E>=0&&Number.isFinite(row.Y)&&row.Y>=1,row.id+' finite positive results');
      const bill=pigment.inkBill({...row.doc,shapes:row.doc.shapes.map(({ink,...s})=>s)},row.doc),totals=pigment.pigmentTotals(row.doc);
      for(const [id,amount] of Object.entries(c.PIGMENT_BUDGET)){close(totals[id],amount,row.id+' retained '+id);close(bill['ink.'+id]??bill[id]??0,amount,row.id+' real billed '+id)}
      for(const shape of row.doc.shapes){check(pigment.validInkBands(shape.ink),row.id+' valid paint '+shape.id);const length=shapePaths(shape)[0].total;
        for(const band of shape.ink){const amount=Object.values(band.amounts).reduce((s,n)=>s+n,0);check((band.to-band.from)*length<=m.SPATIAL_CONTEXT.ink.coverage*amount+1e-8,row.id+' paid physical coverage')}
      }
      const reversed=m.evaluateSpatial({...row.doc,shapes:[...row.doc.shapes].reverse()});close(reversed.E,row.E,row.id+' creation order E');close(reversed.Y,row.Y,row.id+' creation order Y');
      const rotated=m.evaluateSpatial(curved.transformCurved(row.doc,.137));close(rotated.E,row.E,row.id+' whole drawing rotation E');close(rotated.Y,row.Y,row.id+' whole drawing rotation Y');
      for(const proof of row.proofs){check(proof.quality>=0&&proof.quality<=1&&proof.same>=0&&proof.opposite>=0&&proof.same+proof.opposite<=1+1e-5,row.id+' bounded spatial proof')}
      row.bill=bill;row.pigments=totals;row.drawing=drawingFor(curved.strokesFor(row.doc));
      const analysis=evaluate(row.doc),geometry=analysis.raw.base.geometry;
      row.highlights=Object.fromEntries(m.SPATIAL_LAWS.map(l=>[l.id,drawingFor([...new Set(analysis.proofs.filter(p=>p.law===l.id).flatMap(p=>p.edges))].map(id=>({curve:geometry.edges[id].curve,from:geometry.edges[id].from,to:geometry.edges[id].to,ink:[]})))]));
      row.package=exportDesignPackage({version:1,kind:'folder',name:row.name,roots:[1],designs:[{id:1,name:row.name,doc:row.doc}]});
      const imported=importDesignPackage(row.package),again=m.evaluateSpatial(imported.designs[0].doc);close(again.E,row.E,row.id+' native package E');close(again.Y,row.Y,row.id+' native package Y');
    }
    const dominated=(a,b)=>b.E>=a.E-1e-7&&b.Y>=a.Y-1e-7&&(b.E>a.E+1e-7||b.Y>a.Y+1e-7);
    const pool=[...search.filter(s=>s.kind==='processing'),...rows.filter(r=>!r.control&&r.route!=='相位对照')],allFrontier=pool.filter(a=>!pool.some(b=>dominated(a,b))).map(({id,family,route,E,Y,parameters,paint})=>({id,family:family??route,E,Y,parameters,paint}));
    const frontier=[...new Map(allFrontier.map(r=>[r.family+':'+r.E.toFixed(5)+':'+r.Y.toFixed(5),r])).values()];
    const searchSummary=search.map(({id,family,parameters,paint,kind,E,Y,load,eta,length,runtime,phaseOff,sameOff,oppositeOff,ledger,rates,rejected})=>({id,family,parameters,paint,kind,E,Y,load,eta,length,runtime,phaseOff,sameOff,oppositeOff,ledger,rates,rejected}));
    const payload={context:{capacity:m.SPATIAL_CONTEXT.capacity,precision:m.SPATIAL_CONTEXT.precision,power:m.SPATIAL_CONTEXT.ink.power,coverage:m.SPATIAL_CONTEXT.ink.coverage,budget:c.PIGMENT_BUDGET,recipe:'steam',elementFeed:'1e273',efficiency:4,C,scenarios},laws:m.SPATIAL_LAWS,frontier,checks:checks.length,candidateCount:search.length,search:searchSummary,rows};
    mkdirSync(destination,{recursive:true});writeFileSync(resolve(destination,'results.json'),JSON.stringify(payload)+'\n');
    renderReport(payload);
    console.log('VERIFIED',checks.length,'checks;',rows.length,'drawings;',search.length,'controlled candidates');
    console.log('FRONTIER',JSON.stringify(frontier));
    console.log('FINALS',JSON.stringify(rows.filter(r=>r.searchId).map(r=>({id:r.id,E:r.E,Y:r.Y,rates:r.rates}))));
  }
}finally{await server.close()}

function shiftPaint(doc,ids,shift,paint){
  return {...doc,shapes:doc.shapes.map(s=>{
    if(!ids.has(s.id)||!shift)return s;
    let target={...s,ink:undefined};
    for(const b of s.ink){const span=b.to-b.from,from=(b.from+shift)%1,to=from+span;
      if(to<=1)target=paint(target,from,to,b.amounts);
      else{const ratio=(1-from)/span,scale=f=>Object.fromEntries(Object.entries(b.amounts).map(([id,n])=>[id,n*f]));target=paint(target,from,1,scale(ratio));target=paint(target,0,to-1,scale(1-ratio))}
    }
    return target;
  })};
}
function renderReport(payload){
  const visible={...payload,search:undefined,rows:payload.rows.map(({doc,local,...r})=>r)};
  writeFileSync(resolve(destination,'gallery.html'),readFileSync('tools/design/processing-spatial.gallery.html','utf8').replace('/*MODEL_DATA*/null',JSON.stringify(visible).replaceAll('<','\\u003c')));
}
function constructionNote(family,p,paint){
 const geometry=family==='圆花炼域'?p.n+' 瓣；花瓣半径／中心距 '+p.ratio+'；内层占孔缘余量 '+p.inner:
  family==='旋叶编织'?p.n+' 组圆叶；弧叶拱高 '+p.bulge+'；倾角 '+p.degree+'°；'+(p.inner?'孔内保留六瓣内层':'单层编织'):
  p.count+' 座工作单元；尺度 '+p.scale+'；离阵心 '+p.offset+' 单位';
 const colour={uniform:'三色等浓混铺',roles:'外露基础色、共有调和色',bands:'标记弧长色带，起点转动 '+(paint.phase??0)*360+'°',focused:'基础色带对置，重新分配浓淡'}[paint.mode];
 return geometry+'。'+colour+'；每色墨量保持相同。';
}
function drawingFor(strokes){
  const fmt=n=>+n.toFixed(5),groups=new Map(),point=(c,t)=>c.t==='circle'?{x:c.c.x+c.r*Math.cos(t*Math.PI*2),y:c.c.y+c.r*Math.sin(t*Math.PI*2)}:{x:c.a.x+(c.b.x-c.a.x)*t,y:c.a.y+(c.b.y-c.a.y)*t};
  for(const s of strokes)for(const b of [{from:s.from??0,to:s.to??1,rgb:null},...s.ink]){
    const key=b.rgb?b.rgb.map(Math.round).join(','):'ghost',g=groups.get(key)??{d:'',last:null},a=point(s.curve,b.from),z=point(s.curve,b.to),token=fmt(a.x)+' '+fmt(a.y),end=fmt(z.x)+' '+fmt(z.y),move=g.last===token?'':' M '+token,c=s.curve;
    if(c.t==='circle'&&b.to-b.from>1-1e-8)g.d+=move+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+fmt(c.c.x-c.r)+' '+fmt(c.c.y)+' A '+fmt(c.r)+' '+fmt(c.r)+' 0 1 1 '+end;
    else g.d+=move+(c.t==='circle'?' A '+fmt(c.r)+' '+fmt(c.r)+' 0 '+(b.to-b.from>.5?1:0)+' 1 '+end:' L '+end);
    g.last=end;groups.set(key,g);
  }
  return {paths:[...groups].map(([key,g])=>({d:g.d.trim(),rgb:key==='ghost'?null:key.split(',').map(Number)}))};
}
