/** Fixed paid end state, explicit ordinary/optimized geometry and four color variants. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {simulationLoader} from '../simulator/loader.mjs'
const out=resolve(process.argv[2]),input=resolve('docs/reviews/2026-10-17/post-elements-calibration/data/post-final.txt.gz')
mkdirSync(out,{recursive:true})
const server=await simulationLoader({paintDetails:'summary',cacheDir:join(out,'.vite')})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,serialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {clearPhysicalColor,pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {colorStudyFamily,paintStudyFamily}=await server.ssrLoadModule('/tools/audits/post-element-color-study.ts')
  const {colorCalibrationDoc}=await server.ssrLoadModule('/tools/audits/planar-color-policy.ts')
  const {POST_ELEMENTS}=await server.ssrLoadModule('/src/content/economy/post-elements.ts')
  const {FUSION_RECIPES,SECONDARY_FUSIONS}=await server.ssrLoadModule('/src/core/elements.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const routes=JSON.parse(gunzipSync(readFileSync('docs/reviews/2026-10-17/post-elements-calibration/data/optimized.json.gz')).toString())
  const fixedRecipes=Object.fromEntries(routes.events.filter(e=>e.kind==='post-element-route-comparison').map(e=>[e.element,e.synthesis.recipe]))
  const initial=deserialize(gunzipSync(readFileSync(input)).toString()),amp=initial.blueprint.nodes.find(n=>n.id.startsWith('amp')).design
  const rows=[]
  for(const element of POST_ELEMENTS)for(const synthesis of [false,true]){
    const results={},hashes={},stats={}
    for(const optimized of [false,true])for(const variant of ['none','source','amplifier','both','withoutOwnColor']){
      const state=deserialize(serialize(initial))
      for(const d of Object.values(state.designs))d.doc=clearPhysicalColor(d.doc)
      const g=new Game(state),family=colorStudyFamily(g,element,optimized,synthesis)
      if(['source','both','withoutOwnColor'].includes(variant))paintStudyFamily(g,family,element)
      if(['amplifier','both','withoutOwnColor'].includes(variant))g.saveDesign(amp,colorCalibrationDoc(g,state.designs[amp].doc,'fire',true))
      if(variant==='withoutOwnColor')for(const d of Object.values(state.designs)){
        d.doc={...d.doc,paint:d.doc.paint?{...d.doc.paint,bands:d.doc.paint.bands.filter(b=>b.color!==element)}:undefined,
          areaPaint:d.doc.areaPaint?{...d.doc.areaPaint,fills:d.doc.areaPaint.fills.filter(f=>f.color!==element)}:undefined,
          shapes:d.doc.shapes.map(s=>({...s,paint:s.paint?.filter(b=>b.color!==element)}))}
      }
      const nodes=[],links=[]
      const add=(id,type,design,cfg)=>nodes.push({id,type,design,cfg,x:nodes.length*160,y:0})
      const wire=(from,to)=>links.push({id:'l'+links.length,from,fromPort:'out',to,toPort:'in'})
      for(let i=0;i<7;i++)add('s'+i,'sigil',family.root,{combined:1})
      add('merge','merger');for(let i=0;i<7;i++)wire('s'+i,'merge')
      let tail='merge'
      for(let i=0;i<13;i++){add('amp'+i,'sigil',amp);wire(tail,'amp'+i);tail='amp'+i}
      if(synthesis){
        const entry=FUSION_RECIPES[fixedRecipes[element]],secondary=entry.ingredients.find(x=>SECONDARY_FUSIONS[x.element])
        if(secondary){add('primer','fusion',undefined,{recipe:FUSION_RECIPES.findIndex(r=>r.product===secondary.element)});wire(tail,'primer');tail='primer'}
        add('factory','fusion',undefined,{recipe:fixedRecipes[element]});wire(tail,'factory')
      }
      g.setBlueprint({nodes,links})
      g.setLey({pos:Object.fromEntries(nodes.filter(n=>n.type==='sigil').map((n,i)=>[n.id,{x:(i%3-1)*.6,y:0}])),
        lines:[{id:'line',a:{x:-.6,y:0},b:{x:.6,y:0}}]})
      const rate=g.rate(element),independent=independentProduction(g)[element]
      assert(rate.gt(0),'Legal fixed geometry must produce '+element)
      assert(calibrationRelativeError(rate,independent)<=1e-9,'Post element independent delivery '+element)
      const key=(optimized?'optimized':'ordinary')+':'+variant
      results[key]=rate.toString();hashes[key]=pairedBlueprintProof(g).hash;stats[key]=JSON.stringify(g.modifiers())
    }
    assert.equal(new Set(Object.values(stats)).size,1,'Paid stats differ across post-element variants')
    for(const kind of ['ordinary','optimized'])assert.equal(new Set(Object.entries(hashes).filter(([k])=>k.startsWith(kind+':')).map(([,v])=>v)).size,1,'Color changed post geometry')
    const factor=(a,b)=>new Decimal(results[a]).div(results[b]).toString()
    const row={element,path:synthesis?'factory':'direct',recipe:synthesis?fixedRecipes[element]:undefined,
      colorFactorOrdinary:factor('ordinary:both','ordinary:none'),colorFactorOptimized:factor('optimized:both','optimized:none'),
      geometryFactorDry:factor('optimized:none','ordinary:none'),geometryFactorPainted:factor('optimized:both','ordinary:both'),
      ownColorFactor:factor('optimized:both','optimized:withoutOwnColor'),rates:results,geometrySHA256:hashes}
    rows.push(row);console.log(JSON.stringify({element,path:row.path,C:row.colorFactorOptimized,G:row.geometryFactorDry,own:row.ownColorFactor}))
    writeFileSync(join(out,'post-measurements.json'),JSON.stringify({input,inputSHA256:createHash('sha256').update(readFileSync(input)).digest('hex'),
      boundary:'All variants retain the same legitimately paid final investments and rights. The ordinary family has 4 references, radius .95, depth 4; optimized has 8 references, radius .4, depth 10. Both use the recorded 7-source/13-amplifier allocation and the same paid ley line. No resources or rights are granted. Times are fixed-production times.',rows},null,2)+'\n')
  }
}finally{await server.close()}
