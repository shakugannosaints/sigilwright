import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
const out=resolve(process.argv[2]),snapshot=readFileSync(process.argv[3],'utf8');mkdirSync(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:out+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
 const {compareCheckpoint,compareProductionChains}=await server.ssrLoadModule('/tools/simulator/coating-comparison.ts')
 const {playDimensionRoute}=await server.ssrLoadModule('/tools/simulator/dimension-route.ts'),checkpoints=[]
 playDimensionRoute(true,'geometry',{coating:true,onCheckpoint:(chapter,g)=>{const result=compareCheckpoint(chapter,g);if(result)checkpoints.push(result)}})
 const chains=compareProductionChains(snapshot);writeFileSync(out+'/comparisons.json',JSON.stringify({checkpoints,chains},null,2));console.log(JSON.stringify({checkpoints,chains}))
}finally{await server.close()}
