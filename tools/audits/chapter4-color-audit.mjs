/** Diagnose Chapter IV paint application at frozen, legitimately paid checkpoints. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {gunzipSync,gzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {fileURLToPath} from 'node:url'
import {createServer} from 'vite'
import assert from 'node:assert/strict'

const out=resolve(process.argv[2]??'F:/temp/codex/sigilwright-chapter4-color-methods-20261017')
mkdirSync(out,{recursive:true})
const directory=resolve('docs/reviews/2026-10-17/color-geometry-comparison/data/checkpoints')
const prepared=JSON.parse(readFileSync(join(directory,'prepared.json'),'utf8'))
// Formal verification uses the shipped modules, without simulation transforms
// or shortened geometry / paint diagnostics.
const server=await createServer({root:process.cwd(),configFile:false,cacheDir:join(out,'.vite'),
  optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{
    'break_eternity.js':fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/,'break_eternity.esm.js'),
    fflate:fileURLToPath(import.meta.resolve('fflate')),
  }},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,serialize,exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {buildDesignPackage,exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const {clearPhysicalColor,pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {editPaint}=await server.ssrLoadModule('/src/core/paint/edit.ts')
  const {paintCoefficient}=await server.ssrLoadModule('/src/core/paint/types.ts')
  const {assertPaintEdit}=await server.ssrLoadModule('/src/core/paint/progression.ts')
  const {shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts')
  const {paintFaces,fillArea,regionFill}=await server.ssrLoadModule('/src/core/paint/areas.ts')
  const {inConvexPolygon}=await server.ssrLoadModule('/src/core/math/vec.ts')
  const {distToCurve}=await server.ssrLoadModule('/src/core/geometry/intersect.ts')
  const {EconomicSigils,settleEconomy}=await server.ssrLoadModule('/src/core/sigil/economy.ts')
  const {independentProduction,physicalGenerator}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {addShape}=await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const {emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {BAL}=await server.ssrLoadModule('/src/content/economy/balance.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const sha=x=>createHash('sha256').update(x).digest('hex')
  const relative=(a,b)=>new Decimal(a).div(b).sub(1).abs().toNumber()
  const paintSummary=p=>p&&({complete:p.complete,regionsComplete:p.regionsComplete,used:p.used,budget:p.budget,dilution:p.dilution,quotaScores:p.quotaScores,
    sourceCount:Object.keys(p.source).length,sourceMin:Object.keys(p.source).length?Math.min(...Object.values(p.source)):1,sourceMax:Math.max(1,...Object.values(p.source)),
    evidence:Object.values(p.lines.reduce((all,line)=>{
      const key=line.law+':'+line.element,entry=all[key]??{law:line.law,element:line.element,count:0,maxScore:0,maxGain:0}
      entry.count++;entry.maxScore=Math.max(entry.maxScore,line.score);entry.maxGain=Math.max(entry.maxGain,line.gain);all[key]=entry;return all
    },{}))})
  let maxIndependentError=0
  const paid=g=>sha(JSON.stringify({res:g.state.res,ward:g.state.ward,research:g.state.research,researchHistory:g.state.researchHistory,
    researchLv:g.state.researchLv,stars:g.state.stars,starHistory:g.state.starHistory,starCosts:g.state.starCosts,
    upgrades:g.state.upgrades,rules:g.state.rules,flags:g.state.flags,techniques:g.state.techniques,album:g.state.album,life:g.state.life,modifiers:g.modifiers()}))
  const result=[]
  for(const label of ['first-unity-funding','ward5']){
    const checkpoint=prepared.checkpoints.find(c=>c.label===label)
    const original=deserialize(gunzipSync(readFileSync(join(directory,label+'.txt.gz'))).toString())
    let g=new Game(deserialize(serialize(original))),state=g.state
    const install=currency=>{
      const proof=checkpoint.pairedProofs[currency]
      g.setBlueprint({nodes:proof.blueprint.nodes.map(n=>({...n,design:n.design?proof.designIds[n.design]:undefined})),links:structuredClone(proof.blueprint.links)})
      g.setLey(structuredClone(proof.blueprint.ley))
    }
    install('insight')
    const ids=new Set(),visit=id=>{if(ids.has(id))return;ids.add(id);for(const s of g.state.designs[id].doc.shapes)if(s.prim==='sub')visit('d'+s.p.did)}
    for(const n of g.state.blueprint.nodes)if(n.design)visit(n.design)
    const ctx=g.ctx().paint,rows=[],originalDocs=new Map([...ids].map(id=>[id,state.designs[id].doc]))
    const context=g.ctx(),transfer=g.subTransfer(),depth=g.economicSubDepth()
    assert(!g.hasResearch('r.ley'));assert(!ctx.colors.includes('aether'))
    assert(ctx.laws.every(l=>['core','coreRegion'].includes(l)))
    assert(transfer.power>=0&&transfer.power<=1)
    assert([...originalDocs.values()].every(d=>d.shapes.every(s=>!s.ink?.length)),'Legacy pigment must not enter the paint counterpart')
    const frozen=paid(g),geometry=pairedBlueprintProof(g).hash
    for(const id of ids){
      const d=g.state.designs[id],a=g.analysisFor(id),shape=g.productionShape(id),paint=shape.economy.paint
      rows.push({id,name:d.name,shapes:d.doc.shapes.length,areaFills:d.doc.areaPaint?.fills.length??0,
        cores:a.cores.reduce((o,c)=>({...o,[c.core.element]:(o[c.core.element]??0)+1}),{}),
        output:shape.economy.output,paint:paintSummary(paint),
        colors:[...new Set(d.doc.shapes.flatMap(s=>s.paint?.map(p=>p.color)??[]))]})
    }
    const source=state.blueprint.nodes.find(n=>n.id.startsWith('s')&&n.type==='sigil').design
    const sourceIds=new Set([...ids].filter(id=>g.productionShape(id).kind==='generator'))
    const leaf=[...sourceIds].find(id=>!state.designs[id].doc.shapes.some(s=>s.prim==='sub'))
    const analyses=new Map([...sourceIds].map(id=>[id,g.analysisFor(id)]))
    function outline(doc,cores,color,strength=1){
      assertPaintEdit(ctx,'section',color)
      const paths=doc.shapes.flatMap(shapePaths)
      for(const c of cores)for(const [a,b]of c.core.edges)for(const p of paths){
        if(p.curve.t!=='seg'||distToCurve(a,p.curve)>1e-7||distToCurve(b,p.curve)>1e-7)continue
        const d={x:p.curve.b.x-p.curve.a.x,y:p.curve.b.y-p.curve.a.y},den=d.x*d.x+d.y*d.y
        const t=v=>((v.x-p.curve.a.x)*d.x+(v.y-p.curve.a.y)*d.y)/den
        const x=(p.offset+Math.min(t(a),t(b))*p.length)/p.total,y=(p.offset+Math.max(t(a),t(b))*p.length)/p.total
        if(y-x>1e-10)doc=editPaint(doc,[p.shape.id],ctx,{color,strength,from:Math.max(0,x),to:Math.min(1,y)})
      }
      return doc
    }
    function fill(doc,a,mode){
      const faces=paintFaces(doc);assert(!faces.warning)
      for(const face of faces.regions){
        if(doc.shapes.some(s=>s.prim==='sub'&&Math.hypot(face.probe.x-s.p.cx,face.probe.y-s.p.cy)<s.p.r-1e-8))continue
        const cores=a.cores.filter(c=>c.core.kind!=='sub'&&ctx.colors.includes(c.core.element)&&inConvexPolygon(face.probe,c.core.vertices,0))
        const chosen=mode==='water-first'?cores.find(c=>c.core.element==='water')??cores[0]:cores.find(c=>c.core.element==='fire')??cores[0]
        if(!chosen)continue
        assertPaintEdit(ctx,'fill',chosen.core.element)
        doc=fillArea(doc,regionFill(faces,face),chosen.core.element)
      }
      return doc
    }
    const candidates=[{name:'none',make:()=>new Map([...originalDocs].map(([id,d])=>[id,clearPhysicalColor(d)]))},
      {name:'original',make:()=>new Map(originalDocs)},
      ...['leaf','frames','root'].map(part=>({name:part+'-only',make:()=>new Map([...originalDocs].map(([id,d])=>[id,
        (part==='leaf'?id===leaf:part==='root'?id===source:sourceIds.has(id)&&id!==leaf)?d:clearPhysicalColor(d)]))})),
      {name:'core-shapes-only',make:()=>new Map([...originalDocs].map(([id,d])=>{
        let doc=clearPhysicalColor(d)
        if(sourceIds.has(id))doc=editPaint(doc,[...new Set(analyses.get(id).cores.filter(c=>c.core.element==='fire'&&c.core.kind!=='sub').flatMap(c=>c.core.shapeIds))],ctx,{color:'fire'})
        return [id,doc]
      }))}]
    if(ctx.colors.includes('water')&&ctx.tools.includes('section'))for(const strength of [.25,.5,.75,1])candidates.push({
      name:'water-edges-'+strength,make:()=>new Map([...originalDocs].map(([id,d])=>[id,sourceIds.has(id)
        ?outline(d,analyses.get(id).cores.filter(c=>c.core.element==='water'&&c.core.kind!=='sub'),'water',strength):d]))})
    if(ctx.tools.includes('fill'))for(const mode of ['fire-first','water-first'])for(const strokes of [false,true])candidates.push({
      name:'fill-'+mode+(strokes?'-with-strokes':''),make:()=>new Map([...originalDocs].map(([id,d])=>[id,
        sourceIds.has(id)?fill(strokes?d:clearPhysicalColor(d),analyses.get(id),mode):clearPhysicalColor(d)]))})
    const variantRows=[],snapshots={}
    for(const candidate of candidates){
      const documents=candidate.make()
      g=new Game(deserialize(serialize(original)));state=g.state
      for(const [id,doc]of documents)state.designs[id].doc=doc
      g.invalidate();install('insight');assert.equal(pairedBlueprintProof(g).hash,geometry)
      const rates={},independent={},sourceOutput={...g.economicForDesign(source).output}
      for(const currency of ['mana','insight','aether']){
        install(currency);rates[currency]=g.rate(currency).toString();independent[currency]=independentProduction(g)[currency].toString()
        const error=relative(rates[currency],independent[currency]);maxIndependentError=Math.max(maxIndependentError,error);assert(error<1e-9)
      }
      install('insight');const economy=g.economicForDesign(source),p=economy.paint
      assert(p.complete);assert(p.regionsComplete!==false);assert.equal(paid(g),frozen)
      const diagnostics=[...sourceIds].map(id=>({id,output:g.economicForDesign(id).output,
        paint:paintSummary(g.economicForDesign(id).paint)}))
      variantRows.push({name:candidate.name,rates,independent,sourceOutput,quota:{used:p.used,dilution:p.dilution,scores:p.quotaScores},documents:diagnostics})
      snapshots[candidate.name]=serialize(state)
      console.log(JSON.stringify({label,variant:candidate.name,rates}))
    }
    // Relax only the physical coloring conflict: every eligible local core may
    // simultaneously attain the best legal core/coreRegion coefficient. No new
    // law, color, level, reference bonus or amplifier throughput is permitted.
    // This perfect-score relaxation is never exported as a playable painting.
    const coefficient=Math.max(...ctx.laws.map(l=>paintCoefficient(ctx,l)))
    g=new Game(deserialize(serialize(original)));state=g.state
    for(const [id,doc]of originalDocs)state.designs[id].doc=clearPhysicalColor(doc)
    g.invalidate()
    const engine=new EconomicSigils(state.designs,{...context,paint:undefined},depth,g.stats.get('sub.cycles')>=1,transfer)
    const memo=new WeakMap()
    const ceiling=body=>{
      if(memo.has(body))return memo.get(body)
      const children=new Map([...body.children].map(([did,b])=>[did,b?ceiling(b):undefined]))
      const cores=new Map(body.analysis.cores.map(c=>[c.core.id,c.core]))
      const coating={sourceGain:id=>ctx.colors.includes(cores.get(id)?.element)?1+coefficient:1,fusionGain:()=>1,
        result:{version:1,complete:true,used:8,budget:ctx.budget,dilution:1,lines:[],source:{},fusion:{}}}
      const settled=settleEconomy(body.analysis,{...context,paint:undefined,paintRuntime:coating,localSubLoad:true,
        subLoad:did=>body.children.get(did)?.analysis.load??0},transfer,body.step.remaining===depth,did=>children.get(did),body.doc)
      settled.economy.geometricFour=body.economy.geometricFour
      const value={...body,...settled,children};memo.set(body,value);return value
    }
    const upperShapes=new Map()
    for(const id of sourceIds){
      const plain=engine.evaluateUnpainted(id),native=g.economicForDesign(id)
      for(const e of Object.keys(native.output))assert(relative(native.output[e].add(1),plain.economy.output[e].add(1))<1e-9,'Dry reference DAG mismatch')
      const bound=ceiling(plain)
      upperShapes.set(id,{...g.productionShape(id),economy:bound.economy})
    }
    const upperGame=new Proxy(g,{get(target,key){if(key==='productionShape')return id=>upperShapes.get(id)??target.productionShape(id)
      const value=Reflect.get(target,key,target);return typeof value==='function'?value.bind(target):value}})
    const upperRates={}
    for(const currency of ['mana','insight','aether']){install(currency);upperRates[currency]=independentProduction(upperGame)[currency].toString()}
    // A perfect score is not necessarily the largest weighted delivery: the
    // shared transfer compression can reduce another channel's share. Enclose
    // every channel independently, allowing incompatible extrema. F(S)/S is
    // decreasing, while x*F(x+c)/(x+c) is increasing in x for the current
    // concave transfer function. This deliberately loose bound is safe even
    // when no physical coloring can attain all its channel maxima together.
    const {transferSub}=await server.ssrLoadModule('/src/core/sigil/economy.ts')
    const boundMemo=new WeakMap()
    const envelope=body=>{
      if(boundMemo.has(body))return boundMemo.get(body)
      const local=settleEconomy(body.analysis,{...context,paint:undefined,localSubLoad:true,
        subLoad:did=>body.children.get(did)?.analysis.load??0},transfer,body.step.remaining===depth,()=>undefined,body.doc).economy
      assert(!local.planarConfluences?.length,'This bound requires no local fusion candidates')
      const lo={...local.output},hi=Object.fromEntries(Object.entries(local.output).map(([e,x])=>[e,x.mul(ctx.colors.includes(e)?1+coefficient:1)]))
      const reconstructed={...local.output}
      for(const shape of body.doc.shapes)if(shape.prim==='sub'){
        const child=body.children.get(shape.p.did),delivered=body.transfers.get(shape.id)
        if(!child||!delivered)continue
        const range=envelope(child),base=child.economy.total
        const scale=base.gt(0)?transferSub(base,transfer).div(base):new Decimal(0)
        for(const [e,native]of delivered){
          reconstructed[e]=reconstructed[e].add(native)
          if(!native.gt(0))continue
          const lowerTotal=Object.entries(range.lo).reduce((n,[k,x])=>n.add(k===e?range.hi[e]:x),new Decimal(0))
          const upperTotal=Object.entries(range.hi).reduce((n,[k,x])=>n.add(k===e?range.lo[e]:x),new Decimal(0))
          const k=native.div(child.economy.output[e]).div(scale)
          hi[e]=hi[e].add(range.hi[e].mul(transferSub(lowerTotal,transfer).div(lowerTotal)).mul(k))
          lo[e]=lo[e].add(range.lo[e].mul(transferSub(upperTotal,transfer).div(upperTotal)).mul(k))
        }
      }
      for(const e of Object.keys(lo))assert(relative(reconstructed[e].add(1),body.economy.output[e].add(1))<1e-9,'Local/import reconstruction mismatch')
      const value={lo,hi};boundMemo.set(body,value);return value
    }
    const range=envelope(engine.evaluateUnpainted(source))
    const staticDelivery=(currency,range)=>{
      install(currency)
      const generators=state.blueprint.nodes.filter(n=>n.type==='sigil'&&!n.id.startsWith('amp'))
      const amplifiers=state.blueprint.nodes.filter(n=>n.id.startsWith('amp'))
      assert(generators.every(n=>n.design===source),'Expected a single matched source family')
      assert(amplifiers.length<=g.stats.get('amp.chain'))
      const physical=output=>physicalGenerator(g,{...g.productionShape(source),economy:{...g.economicForDesign(source),output}})
      let low=Object.fromEntries(Object.entries(physical(range.lo)).map(([e,x])=>[e,x.mul(generators.length)]))
      let high=Object.fromEntries(Object.entries(physical(range.hi)).map(([e,x])=>[e,x.mul(generators.length)]))
      for(const [index,node]of amplifiers.entries()){
        const amp=g.productionShape(node.design),K=g.stats.getD('output.mul').mul(g.stats.getD('ampT.mul')).mul(amp.T)
        const retained=Math.pow(g.stats.get('amp.efficiency'),Math.max(0,index+1-g.stats.get('amp.fullDepth'))),follow=g.stats.get('amp.follow')
        const endpoint=(e,x,total)=>{
          const used=follow>0?x.min(K.add(x.mul(follow))):x.mul(K.div(total).min(1))
          return x.gt(0)?x.mul(new Decimal(1).add(used.div(x).mul(amp.m-1)).pow(retained)):new Decimal(0)
        }
        const nextLow={},nextHigh={}
        for(const e of Object.keys(low)){
          const lowerTotal=Object.entries(low).reduce((n,[k,x])=>n.add(k===e?high[e]:x),new Decimal(0))
          const upperTotal=Object.entries(high).reduce((n,[k,x])=>n.add(k===e?low[e]:x),new Decimal(0))
          nextHigh[e]=endpoint(e,high[e],lowerTotal);nextLow[e]=endpoint(e,low[e],upperTotal)
        }
        low=nextLow;high=nextHigh
      }
      const finish=flow=>currency==='mana'?Object.entries(flow).reduce((n,[e,x])=>n.add(x.mul(R.resources.must(e).condense??1)),new Decimal(0)).mul(g.stats.getD('condense.mul'))
        :Object.values(flow).reduce((n,x)=>n.add(x),new Decimal(0)).mul(BAL.altar.ratio*(1+BAL.altar.perKind*(Object.values(flow).filter(x=>x.gt('1e-9')).length-1))).mul(g.stats.getD('insight.mul'))
      return {lo:finish(low),hi:finish(high)}
    }
    const safeUpperRates={},safeUpperFactors={}
    for(const currency of ['mana','insight']){
      safeUpperRates[currency]=staticDelivery(currency,range).hi.toString()
      // The same independent propagation must reproduce the native dry graph
      // when the interval collapses to its exact source vector.
      const exact=g.economicForDesign(source).output,dryCheck=staticDelivery(currency,{lo:exact,hi:exact}).hi
      const error=relative(dryCheck,g.rate(currency));maxIndependentError=Math.max(maxIndependentError,error);assert(error<1e-9)
    }
    const dry=variantRows.find(v=>v.name==='none'),old=variantRows.find(v=>v.name==='original')
    for(const e of Object.keys(safeUpperRates))safeUpperFactors[e]=new Decimal(safeUpperRates[e]).div(dry.rates[e]).toNumber()
    for(const row of variantRows){row.factor=Object.fromEntries(Object.keys(row.rates).map(e=>[e,new Decimal(row.rates[e]).div(dry.rates[e]).toNumber()]))
      for(const e of ['mana','insight'])assert(new Decimal(row.rates[e]).lte(new Decimal(safeUpperRates[e]).mul(1+1e-9)),'Physical paint exceeded interval ceiling')}
    assert(relative(old.rates.insight,checkpoint.rates.insight)<1e-9,'Historical paired baseline changed')
    const upperFactors=Object.fromEntries(Object.keys(upperRates).map(e=>[e,new Decimal(upperRates[e]).div(dry.rates[e]).toNumber()]))
    const best=variantRows.reduce((a,b)=>new Decimal(a.rates.insight).gte(b.rates.insight)?a:b)
    const isolated=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.5,rot:Math.PI/2}).doc
    const simplePlain=g.economicForDoc(isolated),simplePainted=g.economicForDoc(editPaint(isolated,[isolated.shapes[0].id],ctx,{color:'fire'}))
    const plainRoot=engine.evaluateUnpainted(source)
    function layerRows(body){return {id:body.step.id,remaining:body.step.remaining,plain:body.economy.output,
      perfect:ceiling(body).economy.output,factor:Object.fromEntries(Object.entries(body.economy.output).filter(([,n])=>n.gt(0)).map(([e,n])=>[e,ceiling(body).economy.output[e].div(n).toNumber()])),
      children:[...body.children.values()].filter(Boolean).map(layerRows)}}
    const row={label,ctx,coefficient,geometrySHA256:geometry,paidStateSHA256:frozen,reference:rows,
      variants:variantRows,perfectScoreRates:upperRates,perfectScoreFactors:upperFactors,safeUpperRates,safeUpperFactors,best:best.name,
      perfectAdditionalPercent:new Decimal(upperRates.insight).div(best.rates.insight).sub(1).mul(100).toNumber(),
      layers:layerRows(plainRoot),simpleFireFactor:simplePainted.output.fire.div(simplePlain.output.fire).toNumber()}
    result.push(row)
    writeFileSync(join(out,label+'-best.txt.gz'),gzipSync(snapshots[best.name]))
    const winningState=deserialize(snapshots[best.name]),winning=new Game(winningState)
    const roundtrip=new Game(importSave(exportSave(winningState)))
    assert.equal(pairedBlueprintProof(roundtrip).hash,geometry)
    assert(relative(roundtrip.rate('insight'),best.rates.insight)<1e-9)
    const code=exportDesignPackage(buildDesignPackage(winningState,[source],'第四章配色对照 · '+label,'design'))
    const imported=winning.importDesignBundle(importDesignPackage(code))
    assert(relative(winning.economicForDesign(imported.roots[0]).total,winning.economicForDesign(source).total)<1e-9)
    writeFileSync(join(out,label+'-source.txt'),code+'\n')
  }
  const report={boundary:'Frozen geometry and paid rights. Physical candidates use authorized edits only. Perfect-score relaxation removes physical color conflicts but is not an executable coloring or a rigorous optimum for weighted delivery. A separate interval envelope encloses all channel choices and gives a conservative delivery ceiling. Graph delivery of physical cases is independently checked.',
    inputs:result.map(r=>({label:r.label,SHA256:sha(readFileSync(join(directory,r.label+'.txt.gz')))})),
    validation:{physicalVariants:result.reduce((n,r)=>n+r.variants.length,0),nativeIndependentDeliveries:result.reduce((n,r)=>n+r.variants.length*3,0),
      saveRoundtrips:result.length,designPackageRoundtrips:result.length,unmodifiedNativeModules:true},
    maxIndependentError,checkpoints:result}
  writeFileSync(join(out,'results.json'),JSON.stringify(report,null,2)+'\n')
  console.log(JSON.stringify({complete:true,maxIndependentError,summary:result.map(r=>({label:r.label,best:r.best,perfectScoreFactors:r.perfectScoreFactors,safeUpperFactors:r.safeUpperFactors}))}))
}finally{await server.close()}
