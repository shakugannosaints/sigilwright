import fs from 'node:fs';

import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {cpus} from 'node:os';
import {createServer} from 'vite';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const root=process.cwd(),out=process.env.SIGIL_UI_AUDIT_OUT,mode=process.argv[2]??'research';
if(!out)throw new Error('Set SIGIL_UI_AUDIT_OUT to a temporary output directory');
fs.mkdirSync(out,{recursive:true});
const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,String(v)),removeItem:k=>storage.delete(k)};
const server=await createServer({root,configFile:false,cacheDir:out+'/vite',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,ws:false,hmr:false,watch:null},appType:'custom',plugins:[{name:'audit-private-functions',enforce:'pre',transform(code,id){if(id.endsWith('/src/ui/codex/Codex.tsx'))return code+'\nexport {CostTable,ResearchDetail};';if(id.endsWith('/src/ui/ley/LeyMap.tsx'))return code+'\nexport {snap};';if(id.endsWith('/src/ui/guide/Guide.tsx'))return code.replace(/(useStudio|useUI)\(s => s\.([a-zA-Z.]+)\)/g,'$1.getState().$2');}}]});
const rows=[];let counts={};const restorers=[];
function count(obj,key,name=key){const original=obj[key];obj[key]=function(...args){counts[name]=(counts[name]??0)+1;if(key==='analysisFor'&&!this.peekAnalysis(args[0]))counts.analysisMiss=(counts.analysisMiss??0)+1;return original.apply(this,args)};restorers.push(()=>obj[key]=original)}
function run(label,fn,extra={}){counts={};const t=performance.now();const value=fn();rows.push({label,ms:performance.now()-t,counts:{...counts},...extra,...(typeof value==='string'?{htmlBytes:Buffer.byteLength(value)}:{})});return value}
try{
 await server.ssrLoadModule('/src/content/index.ts');
 const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{R}=await server.ssrLoadModule('/src/core/registry/index.ts');
 const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts'),{emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts');
 function setup(n=0,pieces=1){const g=new Game();g.state.ward=6;g.state.research=R.research.all().filter(r=>(r.levels??1)===1).map(r=>r.id);for(const r of R.rules.all())g.state.rules[r.id]='mastered';for(let i=0;i<n;i++){let d=emptyDoc();for(let j=0;j<pieces;j++)d=addShape(d,'circle',{cx:Math.cos(j)*.25,cy:Math.sin(j)*.25,r:.1+i*.0007+j*.004}).doc;g.createDesign('probe '+i,d)}g.invalidate();return g}
 if(mode==='research'){
  const {goalStatus}=await server.ssrLoadModule('/src/core/economy/goals.ts'),{albumCheck}=await server.ssrLoadModule('/src/content/economy/chapter6.ts');
  for(const n of [12,32,64,128]){
   const g=setup(n,12);for(const id of g.state.designOrder)g.analysisFor(id);
   count(g,'analysisFor');count(g,'analyzeDoc');count(g,'goalFunding');for(const p of R.primitives.all())count(p,'geom','primitiveGeom');
   for(let i=0;i<3;i++)run('album-one-warm',()=>albumCheck(g,g.state.designOrder[0],0,3),{n,pieces:12,trial:i+1});
   for(let i=0;i<3;i++)run('album-goal-all-candidates',()=>goalStatus(g,{kind:'album',id:'',slot:0,stage:3}),{n,pieces:12,trial:i+1});
   while(restorers.length)restorers.pop()();
  }
 }else if(mode==='guide'||mode==='cost'){
  const {game}=await server.ssrLoadModule('/src/ui/runtime.ts'),{useUI}=await server.ssrLoadModule('/src/ui/store.ts');
  const g=setup();const {importDesign}=await server.ssrLoadModule('/src/core/save/save.ts');
  const d=importDesign(fs.readFileSync(root+'/tests/fixtures/dense-editor-code.txt','utf8').trim()).doc;
  const did=g.createDesign('dense',d);game.state=g.state;game.invalidate();
  for(const k of ['analyzeDoc','analysisFor','productionShape','rate','curveQuality','bestCurveP'])count(game,k);
  if(mode==='guide'){
   const {useStudio}=await server.ssrLoadModule('/src/ui/studio/studioStore.ts'),{Guide}=await server.ssrLoadModule('/src/ui/guide/Guide.tsx');
   useStudio.setState({doc:d,designId:did,selection:[]});useUI.setState(s=>({view:'codex',settings:{...s.settings,guide:false}}));
   run('guide-disabled-nonstudio-cold-mount',()=>renderToStaticMarkup(createElement(Guide)),{shapes:d.shapes.length,precision:game.ctx().precision});
   run('guide-disabled-nonstudio-warm-mount',()=>renderToStaticMarkup(createElement(Guide)),{shapes:d.shapes.length});
  }else{
   game.state.blueprint.nodes.push({id:'n-audit',type:'sigil',design:did,x:0,y:0,cfg:{}});game.invalidate();
   const {CostTable}=await server.ssrLoadModule('/src/ui/codex/Codex.tsx');
   run('research-cost-table-cold-production',()=>renderToStaticMarkup(createElement(CostTable,{cost:{mana:1000,insight:1000}})),{shapes:d.shapes.length,precision:game.ctx().precision});
   run('research-cost-table-warm-production',()=>renderToStaticMarkup(createElement(CostTable,{cost:{mana:1000,insight:1000}})),{shapes:d.shapes.length});
  }
 }else if(mode==='ley'){
  const {analyzeLey,lineCross}=await server.ssrLoadModule('/src/core/ley/ley.ts'),{snap}=await server.ssrLoadModule('/src/ui/ley/LeyMap.tsx');
  const indexed=process.env.SIGIL_UI_AUDIT_INDEXED==='1';
  const buildIndex=indexed?(await server.ssrLoadModule('/src/ui/ley/snap.ts')).buildLeySnapIndex:undefined;
  const pts=Array.from({length:10},(_,i)=>({id:'n'+i,x:Math.cos(i)*.7,y:Math.sin(i)*.7,gen:true}));
  for(const n of [10,30,100,300,600]){
   const lines=Array.from({length:n},(_,i)=>{const a=i*Math.PI/n,cx=.25*Math.cos(i*2.399963229728653),cy=.25*Math.sin(i*2.399963229728653);return{id:'l'+i,a:{x:cx-Math.cos(a)*.7,y:cy-Math.sin(a)*.7},b:{x:cx+Math.cos(a)*.7,y:cy+Math.sin(a)*.7}}});
   const ctx={tol:.015,maxLines:10,tune:(_k,f)=>f};
   for(let i=0;i<5;i++)run('pure-ley-analyze',()=>analyzeLey(pts,lines,ctx,R.leyRules.all(),R.leyNamed.all()),{lines:n,maxLines:10,points:10,trial:i+1});
   const crosses=[];for(let i=0;i<n;i++)for(let j=i+1;j<n;j++){const p=lineCross(lines[i],lines[j]);if(p&&Math.hypot(p.x,p.y)<=.97)crosses.push(p)}
   const index=buildIndex?run('build-snap-index',()=>buildIndex(lines),{lines:n}):undefined;
   for(let i=0;i<5;i++)run('snap-100-pointer-samples',()=>{for(let j=0;j<100;j++)snap({x:.55*Math.cos(j*.123),y:.55*Math.sin(j*.123)},lines,[],false,index)},{lines:n,pointSamples:100,crossNodes:crosses.length,indexed,trial:i+1});
  }
 }
 const files=['src/ui/guide/Guide.tsx','src/ui/shell/TopBar.tsx','src/ui/codex/Codex.tsx','src/ui/codex/Projects.tsx','src/ui/ley/LeyMap.tsx','src/core/ley/ley.ts','src/core/sigil/sub-contract.ts','src/content/economy/chapter6.ts','src/core/economy/game.ts','src/core/economy/pin.ts'];
 const result={mode,head:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),runtime:{node:process.version,cpu:cpus()[0]?.model},rows,sourceSHA256:Object.fromEntries(files.map(f=>[f,createHash('sha256').update(fs.readFileSync(root+'/'+f)).digest('hex')]))};
 fs.writeFileSync(out+'/'+mode+'.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result.rows,null,2));
}finally{while(restorers.length)restorers.pop()();await server.close()}
