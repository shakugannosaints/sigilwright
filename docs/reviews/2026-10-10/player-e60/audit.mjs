import {dirname,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {createServer} from 'vite'
const out=dirname(fileURLToPath(import.meta.url)),root=resolve(out,'../../../..')
const server=await createServer({root,configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try {
 await server.ssrLoadModule('/src/content/index.ts')
 const {Game,designP}=await server.ssrLoadModule('/src/core/economy/game.ts')
 const {serialize,deserialize}=await server.ssrLoadModule('/src/core/save/save.ts')
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
 const {importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
 const {validN0,N0_STUDIES}=await server.ssrLoadModule('/src/core/ink/progression.ts')
 const zh=JSON.parse(readFileSync(`${root}/src/i18n/zh-CN.json`))
 const bundle=importDesignPackage(readFileSync(`${out}/share.txt`,'utf8').trim())
 const report={source:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),name:bundle.name,scenarios:[]}
 for(const unboundedLevel of [-1,0,1]){
  const g=new Game();g.state.ward=6;g.state.flags.ending=1
  g.state.flags.altar=1;g.state.flags['ability.fusion']=1;g.state.flags['ability.ley']=1
  g.state.life.reforges=1;g.state.life.ascensions=1;g.state.life.unities=1
  g.state.research=R.research.all().filter(r=>!r.disabled&&r.branch!=='ink').map(r=>r.id)
  g.state.researchHistory=[...g.state.research]
  for(const r of R.research.all())if(g.state.research.includes(r.id)&&r.levels)g.state.researchLv[r.id]=r.levels
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  g.state.stars=R.stars.all().map(s=>s.id)
  g.state.techniques=R.techniques.all().map(t=>t.id)
  for(const n of R.named.all())g.state.named[n.id]=1
  for(const n of R.leyNamed.all())g.state.flags[`ley.${n.id}`]=1
  const unlimited=[]
  for(const u of R.upgrades.all()){
   g.state.upgrades[u.id]=unboundedLevel < 0 ? 0 : u.max??unboundedLevel
   if(u.max==null)unlimited.push({id:u.id,name:zh[u.nameKey],level:unboundedLevel})
  }
  g.invalidate()
  assert(N0_STUDIES.every(id=>g.hasResearch(id)))
  // Import before setting the graduation flag, then inspect the exact pre-entry state without emitting another save.
  g.state.flags.ending=0
  const imported=g.importDesignBundle(bundle),id=imported.roots[0]
  g.state.flags.ending=1;g.invalidate()
  const doc=g.state.designs[id].doc
  assert.equal(doc.shapes.find(s=>s.prim==='sub').p.did,Number(id.slice(1)))
  console.log('analyzing',unboundedLevel,id)
  const a=g.analysisFor(id),inspection=g.inspectEconomicDoc(doc,id),economic=g.economicForDesign(id)
  assert(!g.state.inkWorld)
  const summarizeLine = l => ({rule:l.rule,phase:l.phase,name:zh[R.rules.get(l.rule)?.nameKey]??l.rule,state:l.state,active:l.active,count:l.count,value:l.value,mul:l.mul})
  const plain={...a};delete plain.features
  plain.cores=a.cores.map(c=>({id:c.core.id,rule:c.core.rule,kind:c.core.kind,element:c.core.element,base:c.core.base,value:c.value,muls:c.muls}))
  plain.lines=a.lines.map(summarizeLine)
  if(a.ins){plain.ins={...a.ins};delete plain.ins.tokens}
  for(const node of inspection.inspection.nodes)if(node.lines)node.lines=node.lines.map(summarizeLine)
  const featureSummary={active:a.features.active.map(s=>s.id),inactive:a.features.shapes.filter(s=>!s.active).map(s=>({id:s.id,prim:s.prim,reason:s.reason})),cores:a.cores.length}
  const result={unboundedLevel,unlimited,designId:id,ctx:g.ctx(),subDepth:g.economicSubDepth(),transfer:g.subTransfer(),validN0:validN0(g,id,doc),P:designP(a),analysis:plain,featureSummary,economic,inspection:inspection.inspection,
   stats:Object.fromEntries(['output.mul','fire.mul','earth.mul','water.mul','wind.mul','aether.mul','ampT.mul','capacity','ins.slots','ins.cap'].map(k=>[k,g.stats.getD(k).toString()])),
   rules:a.lines.filter(l=>l.active).map(summarizeLine)}
  // One generator only: no amplifiers, no placement lines; shows investment-dependent flow separately.
  g.setBlueprint({nodes:[{id:'audit',type:'sigil',x:0,y:0,design:id}],links:[]});g.setLey({pos:{},lines:[]})
  result.rates=Object.fromEntries(['fire','earth','water','wind','steam','magma','thunder','dust','aether','mana','insight'].map(k=>[k,g.rate(k).toString()]))
  assert(!g.state.inkWorld)
  const restored=new Game(deserialize(serialize(g.state)))
  for(const e of Object.keys(economic.output))assert.equal(restored.economicForDesign(id).output[e].toString(),economic.output[e].toString())
  const saveProbe=new Game(deserialize(serialize(g.state)));saveProbe.saveDesign(id,doc);assert(saveProbe.state.inkWorld)
  const importProbe=new Game(deserialize(serialize(g.state)));importProbe.importDesignBundle(bundle);assert(importProbe.state.inkWorld)
  result.reloadedOutputMatches=true;result.saveEntersN0=true;result.importEntersN0=true
  report.scenarios.push(result)
 }
 writeFileSync(`${out}/result.json`,JSON.stringify(report,null,2)+'\n')
 console.log(JSON.stringify(report.scenarios.map(s=>({profile:s.unboundedLevel,P:s.P,geometricLoad:s.analysis.load,economicLoad:s.inspection.nodes[0].load,capacity:s.analysis.capacity,eta:s.analysis.eta,output:s.economic.output,rates:s.rates,validN0:s.validN0})),null,2))
}finally{await server.close()}
