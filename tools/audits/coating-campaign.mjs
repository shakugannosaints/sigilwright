import {createServer} from 'vite'
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'

const out=resolve(process.argv[2]??'F:/temp/codex/coating-pacing-20261015')
mkdirSync(out,{recursive:true})
const inputs=['src/content/migrations/graduation-v1.json','src/content/economy/dimension.ts',
  'src/content/economy/balance.ts','src/content/economy/project-prices.ts',
  'src/content/economy/progression.ts','src/content/economy/upgrades.ts',
  'src/core/spatial/worldBalance.ts','tools/simulator/dimension-route.ts','tools/simulator/coating-controller.ts','src/content/economy/coating.ts',
  'src/core/paint/types.ts','src/core/paint/amplifier.ts','src/core/paint/planar.ts','src/core/paint/spatial.ts','src/core/sigil/economy.ts','src/content/economy/nodes.ts','src/core/economy/game.ts']
const hashes=Object.fromEntries(inputs.map(p=>[p,createHash('sha256').update(readFileSync(p)).digest('hex')]))
const server=await createServer({configFile:false,cacheDir:out+'/vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  const {playDimensionRoute}=await server.ssrLoadModule('/tools/simulator/dimension-route.ts')
  const {compareGrowthMilestone}=await server.ssrLoadModule('/tools/simulator/coating-comparison.ts')
  // Weak constructions are compared at equal-investment checkpoints; do not
  // advance an unchanged controller through a deliberately prohibitive bill.
  const routes=[[true,'geometry'],[true,'rings'],[true,'furnaces']]
  for(const [optimized,route] of routes.filter(([optimized])=>!process.argv.includes('--excellent')||optimized).filter(([,route])=>!process.argv[3]||route===process.argv[3]||process.argv[3].startsWith('--'))) {
    const comparisons=[]
    const {report}=playDimensionRoute(optimized,route,{coating:process.argv.includes('--coating'),optional:optimized&&process.argv.includes('--optional'),
      onMilestone:(name,g)=>{console.log(route,name);if(process.argv.includes('--compare')&&optimized&&['binary','solid-sources','ternary','compound'].includes(name))comparisons.push(compareGrowthMilestone(name,g))}})
    const name=(optimized?'excellent':'conservative')+'-'+route
    writeFileSync(out+'/'+name+'.txt',report.save)
    delete report.save
    writeFileSync(out+'/'+name+'.json',JSON.stringify(report,null,2))
    if(comparisons.length)writeFileSync(out+'/'+name+'-comparisons.json',JSON.stringify(comparisons,null,2))
    console.log(name,JSON.stringify({maximumWait:report.maximumWait,maximumOptionalWait:report.maximumOptionalWait,economicWait:report.economicWait,complete:report.complete}))
  }
  writeFileSync(out+'/inputs.json',JSON.stringify({hashes,constructionTimeIncluded:false,initialWallet:'zero',familiars:false,actualResearchPayments:true},null,2))
} finally { await server.close() }
