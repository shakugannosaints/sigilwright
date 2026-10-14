import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'

const out=resolve(process.argv[2]??'F:/temp/codex/dimension-pacing-20261014')
mkdirSync(out,{recursive:true})
const inputs=['src/content/migrations/graduation-v1.json','src/content/economy/dimension.ts',
  'src/content/economy/balance.ts','src/content/economy/project-prices.ts',
  'src/content/economy/progression.ts','src/content/economy/upgrades.ts',
  'src/core/spatial/worldBalance.ts','tools/simulator/dimension-route.ts']
const hashes=Object.fromEntries(inputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const server=await createServer({configFile:false,cacheDir:out+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const {playDimensionRoute}=await server.ssrLoadModule('/tools/simulator/dimension-route.ts')
  const routes=[[false,'geometry'],[true,'geometry'],[true,'rings'],[true,'furnaces']]
  for(const [optimized,route] of routes.filter(([,route])=>!process.argv[3]||route===process.argv[3])) {
    const {report}=playDimensionRoute(optimized,route)
    const name=(optimized?'excellent':'conservative')+'-'+route
    writeFileSync(out+'/'+name+'.txt',report.save)
    delete report.save
    writeFileSync(out+'/'+name+'.json',JSON.stringify(report,null,2))
    console.log(name,JSON.stringify({maximumWait:report.maximumWait,maximumOptionalWait:report.maximumOptionalWait,economicWait:report.economicWait,complete:report.complete}))
  }
  writeFileSync(out+'/inputs.json',JSON.stringify({hashes,constructionTimeIncluded:false,initialWallet:'zero',familiars:false,actualResearchPayments:true},null,2))
} finally { await server.close() }
