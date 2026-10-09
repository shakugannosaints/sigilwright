import {createServer} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const out=dirname(fileURLToPath(import.meta.url));const root=resolve(out,'../../..');
const server=await createServer({root,configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'});
try {
await server.ssrLoadModule('/src/content/index.ts');
const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts');const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
const {analyze}=await server.ssrLoadModule('/src/core/sigil/analyze.ts');const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts');const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts');
const {exportDesignPackage,buildDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts');
const g=new Game();g.state.ward=2;g.state.research=['r.square','r.hex','r.segment','r.ray','r.star'];g.state.upgrades={'u.capacity':24};
for(const r of R.rules.all()) if((r.tier??1)<=2)g.state.rules[r.id]='mastered';g.invalidate();const ctx=g.ctx();console.log('CONTEXT',JSON.stringify({capacity:ctx.capacity,precision:ctx.precision,symCap:ctx.symCap,junctionCap:ctx.junctionCap}));
const put=(d,p,args)=>addShape(d,p,args).doc, circle=(d,r,x=0,y=0)=>put(d,'circle',{cx:x,cy:y,r});
function build(hubs,arms,centerR,armR,rays,star,rings){let d=emptyDoc();for(let h=0;h<hubs;h++){const a=Math.PI/2+h*2*Math.PI/hubs,x=hubs===1?0:centerR*Math.cos(a),y=hubs===1?0:centerR*Math.sin(a);for(let i=0;i<arms;i++){const b=a+i*2*Math.PI/arms;d=put(d,'segment',{x1:x,y1:y,x2:x+armR*Math.cos(b),y2:y+armR*Math.sin(b)})}if(armR<.999)d=circle(d,armR,x,y);if(star)d=put(d,'star',{cx:x,cy:y,R:armR,rot:a,n:arms,k:2});}
for(let j=0;j<rings;j++)d=circle(d,(hubs===1?armR:centerR+armR)+(.99-(hubs===1?armR:centerR+armR))*(j+1)/(rings+1));
for(let i=0;i<rays;i++)d=put(d,'ray',{x:0,y:0,a:Math.PI/2+i*2*Math.PI/rays});return d;}
let best;let checked=0;const leaders=[];
function inspect(params){const doc=build(...params),a=analyze(doc,ctx,{namedFilter:()=>false});checked++;if(a.kind!=='generator'||a.output.wind<=0)return;const row={params,wind:a.output.wind,load:a.load,eta:a.eta,shapes:doc.shapes.length};leaders.push(row);if(!best||a.output.wind>best.a.output.wind){best={params,doc,a};console.log('BEST',checked,JSON.stringify(row))}}
if(process.argv.includes('--verify')) {
const previous=JSON.parse(readFileSync(resolve(out,'report.json'),'utf8'));const doc=JSON.parse(readFileSync(resolve(out,'design.json'),'utf8')).doc;
best={params:previous.params,doc,a:analyze(doc,ctx,{namedFilter:()=>false})};checked=previous.checked;leaders.push(...previous.leaders);
} else {
for(const hubs of [1,3,4,6,8,12])for(const arms of [3,4,5,6,7,8,12])for(const variant of [0,1]) {
 const armR=hubs===1?(variant?.7:1):(variant?.16:.22),centerR=hubs===1?0:.6;
 for(const rays of [0,6,12,24,48])for(const rings of [0,2])for(const star of [false,...([5,7,8].includes(arms)?[true]:[])])inspect([hubs,arms,centerR,armR,rays,star,rings]);
}
// Refine the best family at several radii, outer echoes and lead counts.
const seeds=leaders.sort((a,b)=>b.wind-a.wind).slice(0,6);
for(const seed of seeds){const [h,k,c,r,_,s]=seed.params;for(const armR of [r*.8,r,r*1.2])for(const centerR of h===1?[0]:[.4,.5,.6,.7])if(centerR+armR<=1)for(const rays of [6,12,18,24,30,36,48,60])for(const rings of [0,1,3,5])inspect([h,k,centerR,armR,rays,s,rings]);}
}
if(!best.params[5])g.state.research=g.state.research.filter(id=>id!=='r.star');g.invalidate();
const name='八方岚轮';const id=g.createDesign(name,best.doc);const code=exportDesignPackage(buildDesignPackage(g.state,[id],name,'design'));const receiver=new Game();receiver.state.ward=2;receiver.state.research=[...g.state.research];receiver.state.upgrades={...g.state.upgrades};receiver.state.rules={...g.state.rules};receiver.invalidate();const imported=receiver.importDesignBundle(importDesignPackage(code));const a=receiver.analysisFor(imported.roots[0]);assert(a.output.wind>0);assert(Math.abs(a.output.wind-best.a.output.wind)<1e-7);assert.equal(a.shapesActive,best.doc.shapes.length);
assert(best.doc.shapes.every(s=>receiver.isUnlocked('prim',s.prim)));assert(best.doc.shapes.every(s=>!['sub','pent','arc','rose','cycloid','spiral'].includes(s.prim)));
const report={name,conditions:{ward:2,research:g.state.research,upgrades:g.state.upgrades,capacity:ctx.capacity,precision:ctx.precision,symCap:ctx.symCap,junctionCap:ctx.junctionCap,tuning:'base rules, no deepening',rules:'all chapter I-II mastered',inscription:false},checked,params:best.params,wind:a.output.wind,output:a.output,load:a.load,eta:a.eta,shapes:a.shapesActive,symmetry:a.symmetry,cores:a.cores.map(c=>({kind:c.core.kind,element:c.core.element,center:c.core.center,base:c.core.base,value:c.value,muls:c.muls})),rules:a.lines.filter(l=>l.active).map(l=>({id:l.rule,mul:l.mul,count:l.count})),leaders:leaders.sort((a,b)=>b.wind-a.wind).slice(0,12),verification:{importRoundTrip:true,allShapesActive:true,allPrimitivesUnlocked:true},limitation:'Best in bounded radial and multiple-hub search; no global optimality proof; raw geometric output excludes economic multipliers and external amplifier chain.'};
writeFileSync(resolve(out,'design.txt'),code+'\n');writeFileSync(resolve(out,'design.json'),JSON.stringify({name,doc:best.doc},null,2)+'\n');writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2)+'\n');
const {createElement}=await import('react');const {renderToStaticMarkup}=await import('react-dom/server');const {SigilVector}=await server.ssrLoadModule('/src/ui/sigil/render.tsx');const svg=renderToStaticMarkup(createElement(SigilVector,{doc:best.doc,analysis:a,size:1000,stroke:.65,glow:false}));const style='--fire:#e48b62;--earth:#bcc27e;--water:#72a9e4;--wind:#9fd9c8;--aether:#cfc6f2;--gold:#e8c47a;--line:#71829a;--text:#e7e4dc;--dim:#73849b;';
writeFileSync(resolve(out,'preview.svg'),svg.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg" style="'+style+'background:#071326"'));
writeFileSync(resolve(out,'preview.html'),`<!doctype html><meta charset="utf-8"><title>${name}</title><style>body{background:#071326;color:#9fd9c8;text-align:center;font-family:system-ui}svg{max-width:90vw;height:auto;${style}}</style><h1>${name}</h1><p>第二章 · 岚 ${a.output.wind.toFixed(3)}/秒（基础阵图口径） · 负载 ${a.load}/${ctx.capacity} · 效率 ${(a.eta*100).toFixed(1)}%</p>${svg}<p>研究：线段、射线${best.params[5]?'、星形':''}；无子阵、铭文或第三章工具。</p><p><a href="design.txt">阵图分享码</a></p>`);
console.log('RESULT',JSON.stringify({checked,wind:a.output.wind,load:a.load,eta:a.eta,shapes:a.shapesActive,params:best.params,output:a.output,code}));
}finally{await server.close()}
