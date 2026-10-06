import { createServer } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { Session } from 'node:inspector';
import { serialize } from 'node:v8';
import { cpus } from 'node:os';
const root = process.cwd();
const out = process.env.SIGIL_AUDIT_OUT;
const samplePath = process.env.SIGIL_AUDIT_SAMPLES;
if (!out || !samplePath) throw new Error('Set SIGIL_AUDIT_OUT and SIGIL_AUDIT_SAMPLES; run from the repository root.');
fs.mkdirSync(out, {recursive:true});
const name = process.argv[2] ?? 'dense755', tag = process.argv[3] ?? '1';
const profiling = process.argv.includes('--profile');
const sample = JSON.parse(fs.readFileSync(samplePath,'utf8')).find(s=>s.name===name);
const server = await createServer({root,configFile:false,cacheDir:path.join(out,'vite-cache'),optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,ws:false,hmr:false,watch:null},appType:'custom'});
const sha = s => createHash('sha256').update(s).digest('hex');
try {
  await server.ssrLoadModule('/src/content/index.ts');
  const {analyze,defaultContext} = await server.ssrLoadModule('/src/core/sigil/analyze.ts');
  const {packPreview,unpackPreview} = await server.ssrLoadModule('/src/ui/studio/preview.ts');
  const {R} = await server.ssrLoadModule('/src/core/registry/index.ts');
  const rules = {}, named = {};
  if(profiling) for(const [reg,field,target] of [[R.rules,'evaluate',rules],[R.named,'detect',named]]) for(const def of reg.all()) {
    const fn=def[field]; def[field]=(...args)=>{const t=performance.now();try{return fn(...args)}finally{target[def.id]=(target[def.id]??0)+performance.now()-t}};
  }
  const session=new Session(); const post=(method,params={})=>new Promise((ok,no)=>session.post(method,params,(e,r)=>e?no(e):ok(r)));
  if(profiling){session.connect();await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start')}
  const ctx=defaultContext({wardTier:6,capacity:1e9,precision:.02,symCap:32,junctionCap:40});
  let t=performance.now();const a=analyze(sample.doc,ctx);const coldMs=performance.now()-t;
  const coldRules={...rules}, coldNamed={...named};
  let cpu;
  if(profiling){cpu=(await post('Profiler.stop')).profile;session.disconnect();fs.writeFileSync(path.join(out,`${name}-${tag}.cpuprofile`),JSON.stringify(cpu))}
  const warmMs=[];
  for(let i=0;i<3;i++){t=performance.now();analyze(sample.doc,ctx);warmMs.push(performance.now()-t)}
  const transport=[];
  for(let i=0;i<5;i++){
    t=performance.now();const packed=packPreview(i,a);const packMs=performance.now()-t;
    const bytes=serialize(packed).length;
    t=performance.now();const cloned=structuredClone(packed,{transfer:[packed.points.xy.buffer,packed.points.offsets.buffer,packed.points.ids.buffer]});const cloneMs=performance.now()-t;
    t=performance.now();unpackPreview(cloned);const unpackMs=performance.now()-t;
    transport.push({packMs,cloneMs,unpackMs,v8Bytes:bytes});
  }
  const canonical={total:a.total,output:a.output,active:a.shapesActive,load:a.load,named:a.named,cores:a.cores,lines:a.lines};
  const result={head:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),name,tag,profiling,shapes:sample.doc.shapes.length,active:a.shapesActive,points:a.features.points.length,cores:a.cores.length,
    docSHA256:sha(JSON.stringify(sample.doc)),canonicalSHA256:sha(JSON.stringify(canonical)),total:a.total,coldMs,warmMs,transport,rules:coldRules,named:coldNamed,
    warmRules: Object.fromEntries(Object.entries(rules).map(([k,v])=>[k,(v-(coldRules[k]??0))/3])),
    warmNamed: Object.fromEntries(Object.entries(named).map(([k,v])=>[k,(v-(coldNamed[k]??0))/3])),
    runtime:{node:process.version,cpu:cpus()[0]?.model},memory:process.memoryUsage(),
    sourceSHA256:Object.fromEntries(['src/core/sigil/features.ts','src/core/sigil/analyze.ts','src/core/sigil/symmetry.ts','src/core/sigil/symmetry-geometry.ts','src/content/rules/chapter2.ts','src/ui/studio/preview.ts'].map(p=>[p,sha(fs.readFileSync(path.join(root,p)))]))};
  if(cpu){const map=new Map(cpu.nodes.map(n=>[n.id,n]));const counts=new Map();for(const id of cpu.samples??[]){const f=map.get(id).callFrame;const key=`${f.functionName} ${f.url.split('/').at(-1)}:${f.lineNumber+1}`;counts.set(key,(counts.get(key)??0)+1)}result.top=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,25)}
  fs.writeFileSync(path.join(out,`${name}-${tag}.json`),JSON.stringify(result,null,2));
  console.log(JSON.stringify({name,tag,profiling,coldMs,warmMs,points:result.points,cores:result.cores,canonicalSHA256:result.canonicalSHA256,top:result.top}));
} finally {await server.close()}
