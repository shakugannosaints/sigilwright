import {createServer} from 'vite'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const out=resolve(process.argv[2]??'F:/temp/codex/coating-benchmark-20261015');mkdirSync(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:out+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{const {runCoatingBenchmark}=await server.ssrLoadModule('/tools/simulator/coating-benchmark.ts');const rows=runCoatingBenchmark();writeFileSync(out+'/analysis.json',JSON.stringify({scope:'Local Node CPU; mesh preparation only, not frame rates or physical phone validation',rows},null,2));console.log(JSON.stringify(rows))}finally{await server.close()}
