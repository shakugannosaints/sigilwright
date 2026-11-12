/** All finite upgrades maxed; unbounded upgrades fixed to one earned profile. */
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'
import { endgameProfile } from './amplifier-endgame-profile.mjs'

const root=process.cwd(),out=resolve(process.argv[2]??'docs/reviews/2026-11-12/amplifier-exclusivity/full-upgrade.json')
const server=await createServer({root,configFile:false,cacheDir:'F:/temp/codex/amplifier-maxed-20261112/vite',
  optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const {game,context,summary}=await endgameProfile(server,root)
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {analyze}=await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const {settleEconomy}=await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const {zeroFlow,layeredFlow}=await server.ssrLoadModule('/src/core/graph/types.ts')
  for(const id of ['wheel','petals','tangent','align','outlets'])assert.equal(context.tune(`amp.${id}.strength`,1),1)
  const archive=JSON.parse(readFileSync(resolve(root,'docs/reviews/2026-10-20/amplifier-endgame/search.json'),'utf8'))
  const geometry=JSON.parse(readFileSync(resolve(root,'docs/reviews/2026-11-12/amplifier-exclusivity/geometry.json'),'utf8'))
  const D=game.state.res.mana.constructor,units=game.flowUnit(),scale=game.stats.getD('output.mul').mul(game.stats.getD('ampT.mul'))
  const env={stats:game.stats,k:game.stats.get('k'),...units},node={id:'maxed-audit',type:'sigil',x:0,y:0},type=R.nodes.must('sigil')
  const solve=doc=>{
    const a=analyze(doc,context,{namedFilter:()=>false})
    return {...a,economy:settleEconomy(a,context,undefined,true,undefined,doc).economy}
  }
  let nodeChecks=0,maxArchivedRelativeError=0
  function deliver(a,raw,depth){
    const input=new D(raw),flow=layeredFlow(new Map([[depth,{...zeroFlow(),fire:input.div(units.unit)}]]))
    const r=type.solve(node,{in:flow},{...env,analysis:a}),output=units.unit.mul(r.out.out.fire)
    const ratio=output.div(input).toNumber()
    assert.ok(Number.isFinite(ratio)&&ratio>=1,'amplifier must return a finite non-decreasing output ratio')
    nodeChecks++
    return {output:output.toString(),ratio,added:output.sub(input).toString()}
  }
  const candidates=archive.finalists.map(c=>({id:c.id,family:c.p.family,parameters:c.p,analysis:solve(c.doc),reference:c.runtime}))
  assert.ok(candidates.every(c=>c.analysis.kind==='amplifier'&&c.analysis.load<=context.capacity+1e-9))
  const families=['stack','tangent','petals','layers'],positions={}
  for(const objective of archive.objectives){
    const input=archive.profile.inputs[objective]
    const rows=candidates.map(c=>{
      const native=deliver(c.analysis,input.raw,input.depth)
      maxArchivedRelativeError=Math.max(maxArchivedRelativeError,Math.abs(new D(native.output).div(c.reference[objective].output).toNumber()-1))
      return {id:c.id,family:c.family,load:c.analysis.load,m:c.analysis.m,T:c.analysis.T,...native}
    })
    const best=Object.fromEntries(families.map(f=>[f,rows.filter(c=>c.family===f).sort((a,b)=>b.ratio-a.ratio)[0]]))
    for(const row of Object.values(best)){
      row.totalRelativeToOld=row.ratio/best.stack.ratio
      row.addedRelativeToOld=(row.ratio-1)/(best.stack.ratio-1)
    }
    positions[objective]={input,best}
  }
  assert.ok(maxArchivedRelativeError<1e-9)
  const sameGeometry=[]
  for(const id of ['frames','junction-one','junction-two','central-paint','tangent','all-five']){
    const a=solve(geometry.cases.find(c=>c.id===id).doc)
    sameGeometry.push({case:id,load:a.load,m:a.m,T:a.T,paint:a.economy.paint?.amplifier,
      outputs:Object.fromEntries(archive.objectives.map(o=>[o,deliver(a,archive.profile.inputs[o].raw,archive.profile.inputs[o].depth)]))})
  }
  const flowSweep=[]
  for(const input of [1e-8,1,100,1000,1e4,3e4,1e5,1e6,1e8,1e10]){
    const rows=candidates.map(c=>({id:c.id,family:c.family,parameters:c.parameters,...deliver(c.analysis,scale.mul(input),0)}))
    const best=Object.fromEntries(families.map(f=>[f,rows.filter(c=>c.family===f).sort((a,b)=>b.ratio-a.ratio)[0]]))
    flowSweep.push({normalizedInput:input,rawInput:scale.mul(input).toString(),depth:0,best})
  }
  const fingerprints=Object.fromEntries(['tools/audits/amplifier-maxed-comparison.mjs','src/core/sigil/amplifier-structure.ts','src/core/sigil/analyze.ts','src/core/sigil/economy.ts','src/content/economy/nodes.ts'].map(file=>[file,createHash('sha256').update(readFileSync(resolve(root,file))).digest('hex')]))
  const report={baselineCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),scope:'All current finite research, visible bounded upgrades and paint stars at their registered caps. Unbounded upgrades held at the same earned post-graduation levels. Best known archived candidates, not a global optimum.',profile:summary,positions,sameGeometry,flowSweep,nodeChecks,maxArchivedRelativeError,fingerprints}
  mkdirSync(resolve(out,'..'),{recursive:true});writeFileSync(out,JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({out,nodeChecks,maxArchivedRelativeError,positions:Object.fromEntries(Object.entries(positions).map(([key,v])=>[key,v.best])),flowSweep:flowSweep.map(r=>({input:r.normalizedInput,winner:r.best.layers.id,old:r.best.stack.ratio,tangent:r.best.tangent.ratio,petals:r.best.petals.ratio,layers:r.best.layers.ratio}))},null,2))
}finally{await server.close()}
