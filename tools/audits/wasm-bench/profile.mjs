import fs from 'node:fs/promises';
import {createServer} from 'vite';
import inspector from 'node:inspector';
const temp=process.argv[2]||'F:/temp/codex/sigilwright-wasm-bench';
const server=await createServer({root:process.cwd(),server:{middlewareMode:true}});
try{
 await server.ssrLoadModule('/src/content/index.ts');
 const {analyze,defaultContext}=await server.ssrLoadModule('/src/core/sigil/analyze.ts');
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
 const samples=JSON.parse(await fs.readFile(`${temp}/samples.json`,'utf8'));
 const profile={rules:{},named:{}};
 for(const[k,reg,field]of [['rules',R.rules,'evaluate'],['named',R.named,'detect']])for(const def of reg.all()){
  const fn=def[field];def[field]=(...args)=>{const t=performance.now();try{return fn(...args)}finally{profile[k][def.id]=(profile[k][def.id]||0)+performance.now()-t}};
 }
 const session=new inspector.Session();session.connect();
 const post=(method,params={})=>new Promise((resolve,reject)=>session.post(method,params,(err,result)=>err?reject(err):resolve(result)));
 await post('Profiler.enable');await post('Profiler.setSamplingInterval',{interval:1000});await post('Profiler.start');
 const t=performance.now();analyze(samples.at(-1).doc,defaultContext({wardTier:6,capacity:1e9,precision:.02,symCap:32,junctionCap:40}));profile.totalMs=performance.now()-t;
 const {profile:cpu}=await post('Profiler.stop');session.disconnect();
 const top=cpu.nodes.filter(n=>n.hitCount).sort((a,b)=>b.hitCount-a.hitCount).slice(0,20).map(n=>({name:n.callFrame.functionName,url:n.callFrame.url,hits:n.hitCount}));
 await fs.writeFile(`${temp}/profile.json`,JSON.stringify({...profile,top},null,2));await fs.writeFile(`${temp}/cold.cpuprofile`,JSON.stringify(cpu));
 console.log(JSON.stringify({...profile,top},null,2));
}finally{await server.close()}
