// Rebuild M0 fixtures from the pinned web implementation, never player storage.
import { createServer } from 'vite';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const root=resolve(fileURLToPath(new URL('../..',import.meta.url)));
const native=resolve(root,'native');
const baseline=JSON.parse(readFileSync(resolve(native,'baseline.json'),'utf8'));
const pin=baseline.sourceCommit;
if(execFileSync('git',['diff',pin,'--','src'],{cwd:root,encoding:'utf8'}).trim())throw new Error('Web source differs from pinned baseline; preserve the oracle before updating its reference.');
const sha=data=>createHash('sha256').update(data).digest('hex');
const fixtures=[];
function output(name,data){const file=resolve(native,'fixtures',name);mkdirSync(dirname(file),{recursive:true});const bytes=typeof data==='string'?data+'\n':JSON.stringify(data,null,2)+'\n';writeFileSync(file,bytes);fixtures.push({path:relative(native,file).replaceAll('\\','/'),sha256:sha(bytes),bytes:Buffer.byteLength(bytes)});}
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false,watch:null}});
try{
  await server.ssrLoadModule('/src/content/index.ts');
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts');
  const {exportSave,exportDesign,pack}=await server.ssrLoadModule('/src/core/save/save.ts');
  const tri={shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.72,rot:Math.PI/2}}],nextSeq:2};
  const flower={shapes:[{id:'s1',seq:1,prim:'circle',p:{cx:0,cy:0,r:.86}},...Array.from({length:6},(_,i)=>({id:`s${i+2}`,seq:i+2,prim:'circle',p:{cx:Math.cos(i*Math.PI/3)*.33,cy:Math.sin(i*Math.PI/3)*.33,r:.33}})),{id:'s8',seq:8,prim:'star',p:{cx:0,cy:0,R:.78,rot:Math.PI/2,n:7,k:2}}],nextSeq:9};
  const sub={shapes:Array.from({length:6},(_,i)=>({id:`s${i+1}`,seq:i+1,prim:'sub',p:{cx:.52*Math.cos(i*Math.PI/3),cy:.52*Math.sin(i*Math.PI/3),r:.34,rot:i*Math.PI/3,did:1}})),nextSeq:7};
  output('flower.json',flower);output('triangle.swd',exportDesign('炎核基线',tri));
  output('nested.swdp',pack('SWDP1.',JSON.stringify({version:1,name:'六重子阵',kind:'design',roots:[2],designs:[{id:1,name:'叶阵',doc:flower},{id:2,name:'六重子阵',doc:sub}]})));
  const g=new Game();g.state.created=0;g.state.lastSeen=0;g.state.run.start=0;
  g.createDesign('炎核基线',tri);g.createDesign('花环基线',flower);
  output('fresh-save.sw1',exportSave(g.state));
  const samples=[];
  for(let i=0;i<20;i++){const game=new Game();const start=performance.now();const a=game.analyzeDoc(tri);samples.push({ms:performance.now()-start,output:a.output,geometricFour:a.geometricFour,P:a.P});}
  const times=samples.map(x=>x.ms).sort((a,b)=>a-b);
  output('web-reference.json',{sourceCommit:execFileSync('git',['rev-parse',pin],{cwd:root,encoding:'utf8'}).trim(),node:process.version,registryCounts:Object.fromEntries(Object.entries(R).map(([k,v])=>[k,v.all().length])),triangleAnalysis:{scope:'Cold Game instances in one warmed Vite module realm; geometry/rules only; not process cold start or frame performance',samples,p50Ms:times[9],p95Ms:times[18]},featureCoverage:{nativeCampaign:false,nativeGeometry:true}});
  const tracked=execFileSync('git',['ls-tree','-r','--name-only',pin,'--','src'],{cwd:root,encoding:'utf8'}).trim().split('\n');
  baseline.sourceCommit=execFileSync('git',['rev-parse',pin],{cwd:root,encoding:'utf8'}).trim();
  baseline.webSourceSha256=sha(tracked.map(path=>path+'\0'+sha(readFileSync(resolve(root,path)))).join('\n'));
  baseline.fixtures=fixtures;
  writeFileSync(resolve(native,'baseline.json'),JSON.stringify(baseline,null,2)+'\n');
  console.log(`Captured ${fixtures.length} M0 fixture files from ${baseline.sourceCommit}`);
}finally{await server.close();}
