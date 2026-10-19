import {createServer} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {evaluateV3 as evaluateCore,bestAt,INPUTS,profileOut} from './amplifier-geometry-study-v3.mjs'
import {empty,addStar,addRose,addCircle,dist} from './amplifier-geometry-study.mjs'

function idealDrawing(source,profile) {
  const d=empty()
  for(const w of source.seals)addStar(d,w.n,w.k,w.r,w.phase,w.c)
  for(const w of source.roses)addRose(d,w.n,w.r,w.phase)
  const e=evaluateCore(d,undefined,{profile}),extent=e.base.extent
  for(const c of source.circles)if(!d.circles.some(b=>dist(c,b)<1e-8&&Math.abs(c.r-b.r)<1e-8)) {
    const candidates=e.units.filter(u=>u.type==='star').flatMap(u=>u.orbits.map(o=>({...u.w.c,r:o.r}))).map(o=>({x:o.x*extent,y:o.y*extent,r:o.r*extent}))
    candidates.sort((a,b)=>Math.abs(a.r-c.r)-Math.abs(b.r-c.r))
    addCircle(d,candidates[0]&&Math.abs(candidates[0].r-c.r)<1e-7?candidates[0]:c)
  }
  return d
}

export async function checkTools({profile='v3'}={}) {
  const OUT=profileOut(profile),evaluateV3=d=>evaluateCore(d,undefined,{profile})
  const server=await createServer({configFile:false,server:{middlewareMode:true},appType:'custom'})
  try {
    const {editorFixtures}=await server.ssrLoadModule('/tools/audits/amplifier-geometry-tool-fixtures-v3.ts')
    const rows=editorFixtures(),results=[];let checks=0
    for(const row of rows) {
      const e=evaluateV3(row.source),ref=evaluateV3(idealDrawing(row.reference,profile))
      assert.equal(e.units.length,row.source.seals.length+row.source.roses.length,`${row.id}: motif lost`)
      assert(e.units.every(u=>u.quality===1),`${row.id}: real editor geometry lost precision credit`)
      checks+=2
      const inputResults=INPUTS.map(I=>{const v=bestAt(e,I),expected=bestAt(ref,I).output,relativeError=Math.abs(v.output-expected)/Math.max(1,expected)
        assert(relativeError<(row.details.allowedOutputRelativeError??2e-5),`${row.id}: economics drift ${relativeError}`);checks++
        return {input:I,output:v.output,relativeError}
      })
      const rawResidual=Math.max(0,...e.units.map(u=>u.error)),span=Math.max(0,...e.groups.map(g=>g.H))
      if(row.id.includes('chain')) {
        assert(span>.4,'Real snapped chain did not establish recursive correspondence')
        assert(e.edges.length>=3&&e.edges.every(edge=>edge.quality===1),'Real snapped relations lost full credit')
        checks+=2
      }
      if(row.id.includes('support-rings')){assert(e.groups.some(g=>g.contributions.some(c=>c.supportedOrbits===c.internalOrbits)),'Real snapped support rings lost credit');checks++}
      const maxSupport=Math.max(...e.groups.flatMap(g=>g.contributions.map(c=>c.supportedOrbits)))
      if(row.details.approximateToolTarget){assert(maxSupport>.98&&maxSupport<1,'Approximate tangency must retain approximate support, not silently become exact');checks++}
      results.push({...row,metrics:{units:e.units.length,maxNormalizedResidual:rawResidual,minMotifQuality:Math.min(...e.units.map(u=>u.quality)),maxSupportedOrbits:maxSupport,span,load:e.cost.L,inputResults}})
    }
    const files=['src/core/sigil/ops.ts','src/core/sigil/xf.ts','src/core/geometry/intersect.ts','src/core/geometry/contour.ts','src/core/math/vec.ts','src/core/registry/index.ts','src/content/constructs/index.ts','src/content/primitives/shapes.ts','src/content/primitives/lines.ts','src/ui/studio/snap.ts','tools/audits/amplifier-geometry-tool-fixtures-v3.ts']
    const result={scope:'Pure real editor geometry APIs; no browser gesture, production recognition, economy, or save migration acceptance',
      sourceHashes:Object.fromEntries(files.map(p=>[p,createHash('sha256').update(readFileSync(p,'utf8').replace(/\r\n/g,'\n')).digest('hex')])),
      checks,passed:true,fixtures:results}
    writeFileSync(`${OUT}/tool-checks.json`,JSON.stringify(result)+'\n')
    console.log(JSON.stringify({passed:true,checks:result.checks,fixtures:results.map(r=>({id:r.id,...r.metrics,inputResults:undefined}))},null,2))
    return result
  } finally {await server.close()}
}
if(process.argv[1]?.endsWith('amplifier-geometry-tool-check-v3.mjs'))await checkTools({profile:process.argv.includes('--guard-scale')?'v3-1':'v3'})
