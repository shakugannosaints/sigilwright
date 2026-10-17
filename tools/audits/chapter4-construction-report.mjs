/** Recheck selected drawings with unmodified native modules and package them.
 * node tools/audits/chapter4-construction-report.mjs OUTPUT CACHE SEARCH_DIR... */
import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync,readdirSync} from 'node:fs'
import {resolve,join,relative} from 'node:path'
import {fileURLToPath} from 'node:url'
import {gzipSync,gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {execFileSync} from 'node:child_process'
import {zipSync,strToU8} from 'fflate'
import assert from 'node:assert/strict'

const [destination,cache,...inputs]=process.argv.slice(2),out=resolve(destination)
mkdirSync(out,{recursive:true})
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const store=(name,bytes)=>writeFileSync(join(out,name),bytes)
const write=(name,value)=>store(name,JSON.stringify(value,null,2)+'\n')
// No simulation transforms, geometry accelerators or shortened paint details.
const server=await createServer({root:process.cwd(),configFile:false,cacheDir:resolve(cache),
  optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{
    'break_eternity.js':fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/,'break_eternity.esm.js'),
    fflate:fileURLToPath(import.meta.resolve('fflate')),
  }},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {Game}=await server.ssrLoadModule('/src/core/economy/game.ts')
  const {deserialize,serialize,exportSave,importSave}=await server.ssrLoadModule('/src/core/save/save.ts')
  const {buildDesignPackage,exportDesignPackage,importDesignPackage}=await server.ssrLoadModule('/src/core/save/designPackage.ts')
  const {pairedBlueprintProof}=await server.ssrLoadModule('/tools/audits/color-geometry-pair.ts')
  const {independentProduction}=await server.ssrLoadModule('/tools/audits/manual-economy-model.ts')
  const {calibrationRelativeError}=await server.ssrLoadModule('/tools/audits/subarray-calibration-policy.ts')
  const Decimal=(await server.ssrLoadModule('break_eternity.js')).default
  const frozen=g=>{
    const s=g.state
    return JSON.stringify({res:s.res,research:s.research,researchHistory:s.researchHistory,researchLv:s.researchLv,
      researchDiscoveries:s.researchDiscoveries,researchDiscoveryDocs:s.researchDiscoveryDocs,
      rules:s.rules,techniques:s.techniques,upgrades:s.upgrades,stars:s.stars,starHistory:s.starHistory,starCosts:s.starCosts,
      flags:s.flags,album:s.album,trials:s.trials,named:s.named,ward:s.ward,
      prestige:s.prestige,life:{...s.life,designsSaved:undefined},modifiers:g.modifiers()})
  }
  const summary=[],archive={}
  let maxRelativeError=0
  const check=(a,b)=>{
    const error=calibrationRelativeError(new Decimal(a),new Decimal(b));maxRelativeError=Math.max(error,maxRelativeError)
    assert(error<=1e-9,'Native full-detail result differs from search');return error
  }
  for(const path of inputs){
    const dir=resolve(path),r=JSON.parse(readFileSync(join(dir,'result.json'),'utf8')),label=r.target==='r.sub.depth3'?'depth3':'curve'
    const entryBytes=readFileSync(r.input);assert.equal(sha(entryBytes),r.inputSHA256)
    const inputText=(r.input.endsWith('.gz')?gunzipSync(entryBytes):entryBytes).toString()
    const g=new Game(deserialize(inputText)),before=frozen(g),inputLey=structuredClone(g.state.ley)
    assert.equal(g.state.ward,4);assert(!g.hasResearch(r.target));assert(!g.hasResearch('r.sub.depth3'))
    assert(!g.hasResearch('r.ley'));assert(!g.hasResearch('r.sub.full'));assert(g.researchReady(r.target))
    check(g.rate('aether'),r.baselineRate)
    const pool=deserialize(gunzipSync(readFileSync(join(dir,'both.txt.gz'))).toString())
    const packageDrawings=(roots,role)=>{
      const bundle=buildDesignPackage(pool,roots,'第四章 · 玄生产与增幅',roots.length===1?'design':'folder')
      const stage=label==='depth3'?'三层共振前':'曲线耦合前'
      for(const d of bundle.designs){
        const rootIndex=bundle.roots.indexOf(d.id)
        d.name=rootIndex>=0?stage+' · '+(role==='amplifier'||role==='both'&&rootIndex===1?'锚定增幅阵':'玄生产阵')
          :d.doc.shapes.some(s=>s.prim==='sub')?'玄子阵 · 中层框架':'玄子阵 · 黄金内核'
      }
      return bundle
    }
    const bundle=packageDrawings([r.bestSource.id,r.bestAmp.id],'both')
    const code=exportDesignPackage(bundle),imported=g.importDesignBundle(importDesignPackage(code))
    assert.equal(imported.count,bundle.designs.length);assert.equal(frozen(g),before,'Drawing import changed paid progression')
    const codes=[['drawings',code],['source',exportDesignPackage(packageDrawings([r.bestSource.id],'source'))],
      ['amplifier',exportDesignPackage(packageDrawings([r.bestAmp.id],'amplifier'))]]
    for(const [name,text]of codes){store(label+'-'+name+'.txt',text+'\n');archive[label+'-'+name+'.txt']=strToU8(text+'\n')}
    const old=r.comparisons.find(c=>c.name==='baseline'),rows=[]
    for(const c of r.comparisons){
      const source=c.name==='source-only'||c.name==='both'?imported.roots[0]:old.source
      const amp=c.name==='amplifier-only'||c.name==='both'?imported.roots[1]:old.amp
      const nodes=[],links=[]
      for(let i=0;i<c.generators;i++)nodes.push({id:'s'+i,type:'sigil',design:source,x:i*150,y:0,cfg:{combined:1}})
      let tail='s0'
      if(c.generators>1){nodes.push({id:'merge',type:'merger',x:150*c.generators,y:0});for(let i=0;i<c.generators;i++)links.push({id:'slink'+i,from:'s'+i,fromPort:'out',to:'merge',toPort:'in'});tail='merge'}
      for(let i=0;i<c.amplifiers;i++){const id='amp'+i;nodes.push({id,type:'sigil',design:amp,x:150*(c.generators+i+1),y:0});links.push({id:'alink'+i,from:tail,fromPort:'out',to:id,toPort:'in'});tail=id}
      g.setBlueprint({nodes,links});g.setLey(inputLey)
      const rate=g.rate('aether'),error=check(rate,c.rate);check(rate,independentProduction(g).aether)
      assert.equal(frozen(g),before,'Native solve changed paid progression')
      const proof=pairedBlueprintProof(g)
      // Position is a presentation detail: the native report uses a readable
      // layout, while design identity and actual delivery must stay identical.
      const stripPosition=bp=>JSON.parse(JSON.stringify({...bp,nodes:bp.nodes.map(({x:_x,y:_y,...n})=>n)}))
      assert.deepEqual(stripPosition(proof.blueprint),stripPosition(c.proof.blueprint),'Imported reference program changed')
      const row={name:c.name,rate:rate.toString(),seconds:new Decimal(r.bill).sub(r.stock).max(0).div(rate).toNumber(),generators:c.generators,amplifiers:c.amplifiers,relativeError:error}
      rows.push(row)
      if(c.name==='baseline'||c.name==='both'){
        const text=exportSave(g.state)+'\n',round=new Game(importSave(text.trim()))
        check(round.rate('aether'),rate);assert.equal(pairedBlueprintProof(round).hash,proof.hash)
        const name=label+'-'+c.name+'-inspection.txt';store(name,text);archive[name]=strToU8(text)
      }
    }
    assert.equal(frozen(g),before)
    const seconds=rows.find(c=>c.name==='both').seconds,started=g.state.life.playTime
    g.tick(seconds*(1+1e-9));assert(g.research(r.target),'Native full-detail payment must succeed')
    const nativePayment={seconds:g.state.life.playTime-started,purchased:g.hasResearch(r.target),resourceAfter:g.state.res.aether.toString(),depthAfter:g.economicSubDepth()}
    store(label+'-entry.txt.gz',entryBytes)
    store(label+'-search.json.gz',gzipSync(readFileSync(join(dir,'result.json'))))
    store(label+'-paid.txt.gz',gzipSync(serialize(g.state)))
    summary.push({label,target:r.target,inputSHA256:r.inputSHA256,bill:r.bill,stock:r.stock,constraints:r.constraints,
      search:r.search,bestSource:r.bestSource,bestAmp:r.bestAmp,drawings:bundle.designs.map(d=>({id:d.id,name:d.name,shapes:d.doc.shapes.length})),
      comparisons:rows,nativePayment,verification:'Cold native Vite modules with no simulation transforms, full paint details, independent delivery, native package import and SW1 round trips.'})
    console.log(JSON.stringify({label,cases:rows.map(c=>({name:c.name,minutes:c.seconds/60})),nativePayment}))
  }
  write('summary.json',{priceDecision:{changed:false,target:'r.sub.depth3',cost:'3.72e30',reason:'Current Chapter IV constructions remove the long funding wait without a price cut.'},maxRelativeError,stages:summary})
  archive['README.txt']=strToU8('curve：曲线耦合前；depth3：三层共振前。\n*-drawings.txt 为 SWDP1 阵图包，可导入图库，包含生产阵、引用及增幅阵；source/amplifier 为单独阵图包。\n*-inspection.txt 为完整 SW1 检查存档，请使用空槽。baseline 使用原构图，both 使用优化构图；普通投资、研究与钱包相同。\n三层共振：4 个供给阵汇流后串联 8 个增幅阵。曲线耦合：6 个供给阵汇流后串联 6 个增幅阵。均不使用地脉。\n保存的优化检查档仍未支付目标研究，可以实际等待筹资再研究。\n')
  store('inspection-and-drawings.zip',zipSync(archive,{level:9}))
  const sourceFiles=[...['src/core','src/content','tools/simulator'].flatMap(root=>readdirSync(root,{recursive:true}).filter(f=>/\.(ts|mjs)$/.test(f)).map(f=>join(root,f))),
    ...['subarray-route-v5.mjs','chapter4-construction-search.mjs','chapter4-construction-report.mjs','manual-economy-model.ts','color-geometry-pair.ts','subarray-calibration-policy.ts'].map(f=>join('tools/audits',f))]
  const hashes=files=>Object.fromEntries(files.map(f=>[relative(process.cwd(),f).replaceAll('\\','/'),sha(readFileSync(f))]))
  write('manifest.json',{baseCommit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),productionChanged:false,
    sources:hashes(sourceFiles),data:hashes(readdirSync(out).filter(f=>f!=='manifest.json').map(f=>join(out,f)))})
}finally{await server.close()}
