import fs from 'node:fs/promises';
import {spawn} from 'node:child_process';
import {createServer} from 'vite';
import {wasmBridge} from './bridge.mjs';
const temp=process.argv[2]||'F:/temp/codex/sigilwright-wasm-bench',mode=process.argv[3],name=process.argv[4];
if(!mode||mode==='repair'){
 const records=mode==='repair'?JSON.parse(await fs.readFile(`${temp}/full-results.json`,'utf8')).filter(r=>r.mode==='js'):[];
 for(let i=0;i<3;i++)for(const name of ['dense755','yantra934'])for(const mode of (process.argv[3]==='repair'?['wasm']:i%2?['wasm','js']:['js','wasm'])){
  console.log('Cold full analysis',i+1,name,mode);
  const stdout=await new Promise((resolve,reject)=>{
   const child=spawn(process.execPath,[import.meta.filename,temp,mode,name],{cwd:process.cwd()});let data='',err='';
   child.stdout.on('data',chunk=>data+=chunk);child.stderr.on('data',chunk=>err+=chunk);child.on('error',reject);child.on('exit',code=>code===0?resolve(data):reject(new Error(err+data)));
  });
  const line=stdout.split('\n').find(s=>s.startsWith('RESULT '));if(!line)throw new Error(stdout);
  records.push({trial:i+1,...JSON.parse(line.slice(7))});await fs.writeFile(`${temp}/full-results.json`,JSON.stringify(records,null,2));console.log(line);
 }
}else{
 const samples=JSON.parse(await fs.readFile(`${temp}/samples.json`,'utf8'));const s=samples.find(s=>s.name===name);
 const server=await createServer({root:process.env.SIGIL_BENCH_SNAPSHOT||process.cwd(),configFile:process.env.SIGIL_BENCH_SNAPSHOT?false:undefined,optimizeDeps:{noDiscovery:true},server:{middlewareMode:true}});
 try{
  await server.ssrLoadModule('/src/content/index.ts');
  const {analyze,defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts');
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
  const {evaluateWithWasm}=await server.ssrLoadModule('/tools/audits/wasm-bench/interstice.generated.ts');
  let initMs=0;
  if(mode==='wasm'){
   const bytes=await fs.readFile(`${temp}/kernel.wasm`),t=performance.now();const {instance}=await WebAssembly.instantiate(bytes);const w=wasmBridge(instance);initMs=performance.now()-t;
   R.rules.must('core.interstice').evaluate=(f,ctx)=>evaluateWithWasm(f,ctx,(...args)=>w.solve(...args));
  }
  const ctx=defaultContext({wardTier:6,capacity:1e9,precision:.02,symCap:32,junctionCap:40});
  const t=performance.now(),a=analyze(s.doc,ctx),ms=performance.now()-t;
  const summary={total:a.total,output:a.output,active:a.shapesActive,load:a.load,named:a.named.map(n=>n.id),cores:a.cores.map(c=>({id:c.core.id,shapeIds:c.core.shapeIds,element:c.core.element,base:c.core.base,value:c.value,center:c.core.center,circumR:c.core.circumR})),lines:a.lines.map(l=>({rule:l.rule,count:l.count,mul:l.mul,highlight:l.highlight}))};
  await fs.writeFile(`${temp}/canonical-${name}-${mode}-${Date.now()}.json`,JSON.stringify(summary));
  console.log('RESULT '+JSON.stringify({name,mode,ms,initMs,total:a.total,output:a.output,active:a.shapesActive,coreCount:a.cores.length,expectedTotal:s.baseline.total,relativeError:Math.abs(a.total-s.baseline.total)/Math.max(1,Math.abs(s.baseline.total))}));
 }finally{await server.close()}
}
