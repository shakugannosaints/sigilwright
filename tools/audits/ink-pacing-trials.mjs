/** Native fixed-trial examples: equal budgets, capacity and supply; no stock or research grants. */
import { createServer } from 'vite'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import assert from 'node:assert/strict'

const output=resolve(process.argv[2]??'F:/temp/codex/ink-pacing-v4/trials.json')
const pool=JSON.parse(readFileSync('docs/reviews/2026-10-12/ink-stage-extreme/finalists.json','utf8')).candidates
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-pacing-v4/trials-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {processingTrialContext,checkProcessingTrial}=await server.ssrLoadModule('/src/core/ink/trials.ts')
  const {analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const rows=[]
  for(const def of R.trials.all().filter(t=>t.processing))for(const candidate of pool) {
    const ctx=processingTrialContext(def),clean={...candidate.doc,purpose:'processing',shapes:candidate.doc.shapes.map(s=>({...s,ink:undefined}))}
    const lengths=clean.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((n,x)=>n+x,0)
    const amount=def.processing.pigmentBudget,fraction=Math.min(1,amount*ctx.ink.coverage/L)
    const contours=analyzeProcessing(clean,'steam',ctx).foundation.outlineData
    const cycles=analyzeProcessing(clean,'steam',ctx).foundation.evidence.cycles.toSorted((a,b)=>b.extent-a.extent)
    const parent=cycles[0],roles=new Map()
    if(parent) {
      for(const owner of parent.ids)for(const id of contours[owner].sources)roles.set(id,contours[owner].circle?'fire':'water')
      for(const child of cycles.slice(1))for(const owner of child.ids) {
        const theta=Math.atan2(contours[owner].center.y-child.center.y,contours[owner].center.x-child.center.x)
        const distance=i=>Math.abs(Math.atan2(Math.sin(theta-Math.atan2(contours[i].center.y-parent.center.y,contours[i].center.x-parent.center.x)),Math.cos(theta-Math.atan2(contours[i].center.y-parent.center.y,contours[i].center.x-parent.center.x))))
        const target=parent.ids.toSorted((a,b)=>distance(a)-distance(b))[0]
        for(const id of contours[owner].sources)roles.set(id,contours[target].circle?'water':'fire')
      }
    }
    for(const mode of ['unpainted','uniform','alternating','geometric-opposed','four-colors']) {
      const doc=mode==='unpainted'?clean:{...clean,shapes:clean.shapes.map((s,i)=> {
        const color=mode==='uniform'?'steam':mode==='four-colors'?['steam','magma','thunder','dust'][i%4]
          :mode==='geometric-opposed'?roles.get(s.id)??'steam':i%2?'water':'fire'
        return lengths[i]>0?{...s,ink:[{from:0,to:fraction,amounts:{[color]:amount*lengths[i]/L}}]}:s
      })}
      const result=checkProcessingTrial(doc,def)
      if(result.issues.length)continue
      assert.ok(result.used<=amount+1e-8)
      const details=def.processing.recipes.map(recipe=>{const a=analyzeProcessing(doc,recipe,ctx);return{recipe,E:a.factor,Y:a.yield,load:a.load,phase:a.phase}})
      rows.push({trial:def.id,template:candidate.id,mode,score:result.score,used:result.used,rows:result.rows,details,doc})
    }
  }
  const winners=R.trials.all().filter(t=>t.processing).map(def=> {
    const ranked=rows.filter(r=>r.trial===def.id).toSorted((a,b)=>b.score-a.score)
    assert.ok(ranked.length>1)
    const best=ranked[0],uniform=rows.find(r=>r.trial===def.id&&r.template===best.template&&r.mode==='uniform')
    return {trial:def.id,conditions:def.processing,capacity:def.capacity,best:{template:best.template,mode:best.mode,score:best.score},
      sameGeometryUniform:uniform?{score:uniform.score,ratio:best.score/uniform.score}:undefined}
  })
  mkdirSync(dirname(output),{recursive:true})
  writeFileSync(output,JSON.stringify({scope:'Finite native examples at fixed trial budgets; not a global optimum or economy replay.',winners,rows},null,2)+'\n')
  console.log(JSON.stringify({output,count:rows.length,winners}))
}finally{await server.close()}
