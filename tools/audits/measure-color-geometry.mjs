/** Same paid state and physical geometry; only color application changes.
 * node tools/audits/measure-color-geometry.mjs PREPARED_JSON OUTPUT */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {dirname,join,resolve} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {simulationLoader} from '../simulator/loader.mjs'

const input=resolve(process.argv[2]),out=resolve(process.argv[3]),report=JSON.parse(readFileSync(input,'utf8'))
mkdirSync(out,{recursive:true})
const server=await simulationLoader({paintDetails:'summary',cacheDir:join(out,'.vite')})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,serialize}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {clearPhysicalColor,pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
  const load=label=>deserialize(gunzipSync(readFileSync(join(dirname(input),label+'.txt.gz'))).toString())
  function identify(state,proof){
    if(proof.designIds){
      for(const id of Object.values(proof.designIds))assert(state.designs[id],'Missing benchmark source ID')
      return new Map(Object.entries(proof.designIds))
    }
    const needed=new Set(proof.blueprint.nodes.flatMap(n=>n.design?[n.design]:[])),found=new Map()
    for(const id of Object.keys(state.designs)){
      const hash=pairedBlueprintProof({state:{designs:state.designs,blueprint:{nodes:[{id:'one',type:'sigil',design:id,x:0,y:0}],links:[]},ley:{pos:{},lines:[]}}}).blueprint.nodes[0].design
      if(needed.has(hash))found.set(hash,id)
      if(found.size===needed.size)break
    }
    assert.equal(found.size,needed.size,'Saved checkpoint must contain every benchmark drawing')
    return found
  }
  function install(g,state,proof,importing=false){
    const ids=identify(state,proof),mapped=new Map()
    const copy=id=>{
      if(mapped.has(id))return mapped.get(id)
      const result=g.createDesign('Previous matched geometry',{shapes:[],nextSeq:1});mapped.set(id,result)
      const doc=structuredClone(state.designs[id].doc)
      for(const shape of doc.shapes)if(shape.prim==='sub')shape.p.did=Number(copy('d'+shape.p.did).slice(1))
      g.saveDesign(result,clearPhysicalColor(doc));return result
    }
    g.setBlueprint({nodes:proof.blueprint.nodes.map(n=>({...n,design:n.design?(importing?copy(ids.get(n.design)):ids.get(n.design)):undefined})),links:structuredClone(proof.blueprint.links)})
    g.setLey(structuredClone(proof.blueprint.ley))
  }
  const rows=[],labels=report.checkpoints.map(c=>c.label)
  let previous
  for(const label of labels){
    const checkpoint=report.checkpoints.find(c=>c.label===label);if(!checkpoint)continue
    const state=load(label),text=serialize(state)
    for(const currency of ['mana','insight','aether']){
      const proof=checkpoint.pairedProofs[currency],results={},variantHashes={},numericStates={}
      for(const variant of ['none','source','amplifier','both']){
        const s=deserialize(text),g=new Game(s);install(g,s,proof)
        const ampIds=new Set(s.blueprint.nodes.filter(n=>n.id.startsWith('amp')).map(n=>n.design))
        for(const d of Object.values(s.designs))if(variant==='none'||variant==='source'&&ampIds.has(d.id)||variant==='amplifier'&&!ampIds.has(d.id))d.doc=clearPhysicalColor(d.doc)
        g.invalidate()
        const actual=g.rate(currency),expected=independentProduction(g)[currency]??new Decimal(0)
        assert(calibrationRelativeError(actual,expected)<=1e-9,'Native/independent production '+label+'/'+currency+'/'+variant)
        assert(actual.gt(0),'Benchmark must deliver a positive '+currency+' rate')
        results[variant]=actual.toString();variantHashes[variant]=pairedBlueprintProof(g).hash
        numericStates[variant]=sha(JSON.stringify(g.modifiers()))
      }
      assert.equal(new Set(Object.values(variantHashes)).size,1,'Color changed geometry')
      assert.equal(variantHashes.none,proof.hash,'Recovered geometry differs from the benchmark')
      assert.equal(new Set(Object.values(numericStates)).size,1,'Color changed the paid numeric state')
      assert(calibrationRelativeError(new Decimal(results.both),new Decimal(checkpoint.rates[currency]))<=1e-9,'Checkpoint delivery changed')
      const dry=new Decimal(results.none),paint=new Decimal(results.both),factor=dry.gt(0)?paint.div(dry):new Decimal(1)
      let oldGeometry,geometryFactor,oldResearchAndGeometry,learningFactor
      if(previous){
        const s=deserialize(text),g=new Game(s)
        for(const d of Object.values(s.designs))d.doc=clearPhysicalColor(d.doc)
        install(g,previous.state,previous.checkpoint.pairedProofs[currency],true)
        g.invalidate();oldGeometry=g.rate(currency)
        if(oldGeometry.gt(0))geometryFactor=dry.div(oldGeometry)
        assert.equal(sha(JSON.stringify(g.modifiers())),numericStates.none,'Old geometry changed numeric investments')
        const before=deserialize(text),old=previous.state
        const coating=id=>id.startsWith('r.coating.')
        before.research=[...old.research.filter(id=>!coating(id)),...before.research.filter(coating)]
        before.researchHistory=[...old.researchHistory.filter(id=>!coating(id)),...before.researchHistory.filter(coating)]
        before.researchLv={...Object.fromEntries(Object.entries(old.researchLv).filter(([id])=>!coating(id))),...Object.fromEntries(Object.entries(before.researchLv).filter(([id])=>coating(id)))}
        before.rules={...old.rules,...Object.fromEntries(Object.entries(before.rules).filter(([id])=>id.startsWith('paint.')))}
        before.techniques=structuredClone(old.techniques);before.ward=old.ward;before.album=structuredClone(old.album)
        for(const key of Object.keys(before.flags))if(key.startsWith('ability.')||key.startsWith('album.'))delete before.flags[key]
        for(const [key,value]of Object.entries(old.flags))if(key.startsWith('ability.')||key.startsWith('album.'))before.flags[key]=value
        for(const d of Object.values(before.designs))d.doc=clearPhysicalColor(d.doc)
        const earlier=new Game(before);install(earlier,old,previous.checkpoint.pairedProofs[currency],true)
        earlier.invalidate();oldResearchAndGeometry=earlier.rate(currency)
        if(oldResearchAndGeometry.gt(0))learningFactor=dry.div(oldResearchAndGeometry)
        assert.deepEqual(earlier.state.upgrades,state.upgrades,'Research comparison changed ordinary investment')
        assert.deepEqual(earlier.state.stars,state.stars,'Research comparison changed ordinary stars')
      }
      const row={label,currency,atHours:checkpoint.t/3600,coloring:checkpoint.coloring,
        geometrySHA256:variantHashes.none,paidStateSHA256:numericStates.none,rates:results,
        colorFactor:factor.toString(),colorIncrementPercent:factor.sub(1).mul(100).toString(),
        sameWorkDryMinutes:60,sameWorkPaintMinutes:new Decimal(60).div(factor).toString(),
        ...(oldGeometry?{oldGeometryRate:oldGeometry.toString(),geometryFactor:geometryFactor?.toString(),geometryIncrementPercent:geometryFactor?.sub(1).mul(100).toString()}:{}),
        ...(oldResearchAndGeometry?{oldResearchAndGeometryRate:oldResearchAndGeometry.toString(),learningAndDrawingFactor:learningFactor?.toString()}:{}),
      }
      rows.push(row);console.log(JSON.stringify({label,currency,C:row.colorFactor,G:row.geometryFactor}))
    }
    previous={state,checkpoint}
    writeFileSync(join(out,'measurements.json'),JSON.stringify({input,inputSHA256:sha(readFileSync(input)),
      boundary:'Four counterfactual color applications share the exact paid state and geometry. Equal-work times are normalized production times, excluding purchases, reinvestment and resets. Previous geometry is replayed under current permissions and investments. The separate previous-research counterfactual also restores earlier non-color research, rules, techniques, ward and album, while retaining current ordinary upgrades and stars; it is an attribution model, not a playable campaign timeline.',rows},null,2)+'\n')
  }
}finally{await server.close()}
