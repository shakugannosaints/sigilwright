/** Build/check the standalone design artifact; never writes src/ or player saves. */
import {createServer} from 'vite'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
import {proposal,stages,stageOrder,branches,charts,notes} from '../../docs/design/color-starfields-v2/proposal.mjs'

const root=process.cwd(),out=resolve('docs/design/color-starfields-v2')
const cache=resolve(process.argv[2]??'F:/temp/codex/sigilwright-color-starfields-plan-20261018/vite')
mkdirSync(cache,{recursive:true})
const server=await createServer({root,configFile:false,cacheDir:cache,optimizeDeps:{noDiscovery:true,include:[]},resolve:{alias:{
  'break_eternity.js':fileURLToPath(import.meta.resolve('break_eternity.js')).replace(/break_eternity\.js$/,'break_eternity.esm.js'),
  fflate:fileURLToPath(import.meta.resolve('fflate')),
}},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts')
  const {PAINT_STARS}=await server.ssrLoadModule('/src/core/paint/stars.ts')
  const {PAINT_BALANCE}=await server.ssrLoadModule('/src/content/economy/paint-balance.ts')
  const {PAINT_COEFFICIENTS,PLANAR_PAINT_COEFFICIENTS}=await server.ssrLoadModule('/src/core/paint/types.ts')
  const zh=JSON.parse(readFileSync(join(root,'src/i18n/zh-CN.json'),'utf8'))
  const ids=new Map(proposal.map(n=>[n.id,n])),seen=new Set(),visiting=new Set()
  assert.equal(ids.size,proposal.length)
  const visit=id=>{
    assert(ids.has(id),'Missing draft dependency '+id)
    assert(!visiting.has(id),'Cyclic draft dependency '+id)
    if(seen.has(id))return
    visiting.add(id)
    const n=ids.get(id)
    for(const parent of n.requires){
      assert(stageOrder.indexOf(ids.get(parent)?.stage)<=stageOrder.indexOf(n.stage),'Later-stage parent '+id)
      visit(parent)
    }
    visiting.delete(id);seen.add(id)
  }
  for(const n of proposal){
    visit(n.id)
    assert(charts[n.chart]&&branches[n.branch]&&stages[n.stage])
    for(const r of n.research)assert(R.research.has(r),'Unknown research '+r)
    assert(n.x>=-480&&n.x<=1480&&n.y>=-340&&n.y<=1190,'Draft position outside artboard')
    if(['post','extreme'].includes(n.stage))assert(n.flags.includes('ending'),'Post-graduation gate missing')
    if(n.effect==='color'&&['aether','fireWind','earthWater','fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind'].includes(n.value))
      assert(n.flags.includes('ending'),'Advanced color before graduation')
  }
  const effectLaw={source:'core',symmetry:'symmetry',reference:'reference',ampCapacity:'ampCapacity',ampFollow:'ampFollow',fusionRegion:'fusionRegion',boundary:'boundary'}
  const checkpointValue=(effect,index)=>Math.max(...proposal.filter(n=>n.effect===effect&&stageOrder.indexOf(n.stage)<=index).map(n=>n.value))
  const endpoints={}
  for(const [effect,law]of Object.entries(effectLaw)){
    const [base,maximum]=PLANAR_PAINT_COEFFICIENTS[law]??PAINT_COEFFICIENTS[law]
    const graduation=checkpointValue(effect,stageOrder.indexOf('vi2')),final=checkpointValue(effect,stageOrder.length-1)
    assert(Math.abs(graduation-(base+(maximum-base)*8/12))<1e-9,'Graduation coefficient changed '+effect)
    assert.equal(final,maximum,'Final coefficient changed '+effect)
    const ordered=proposal.filter(n=>n.effect===effect).sort((a,b)=>stageOrder.indexOf(a.stage)-stageOrder.indexOf(b.stage))
    for(let i=1;i<ordered.length;i++)assert(ordered[i].value>ordered[i-1].value,'Non-increasing specialization '+effect)
    endpoints[effect]={graduation,final}
  }
  assert.deepEqual(proposal.filter(n=>n.effect==='quota').map(n=>n.value),[12,18,26,36,48])
  const extremeGate=ids.get('draft.s.q48')
  assert(extremeGate.research.includes('r.elements.sample.fireWaterWind')&&extremeGate.research.includes('r.elements.sample.earthWaterWind'))
  const direct={
    's.paintDust.entry':'d.entry','s.paintDust.earth':'d.earth','s.paintDust.water':'d.water','s.paintDust.wind':'d.wind',
    's.paintDust.section':'d.section','s.paintDust.region':'d.region','s.paintDust.quota1':'d.q12',
    's.paintCrown.fusion':'d.fusion0','s.paintCrown.steam':'c.steam','s.paintCrown.magma':'c.magma','s.paintCrown.thunder':'c.thunder','s.paintCrown.dust':'c.dust',
    's.paintCrown.symmetry':'c.sym0','s.paintCrown.reference':'d.reference0','s.paintCrown.quota2':'c.q18','s.paintCrown.quota3':'c.q26',
    's.paintSeal.ring':'c.boundary0','s.paintSeal.aether':'s.aether','s.paintSeal.ampCapacity':'d.amp1','s.paintSeal.ampFollow':'s.follow0',
    's.paintSeal.quota4':'s.q36','s.paintSeal.quota5':'s.q48',
    ...Object.fromEntries(['fireWind','earthWater','fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind'].map(e=>['s.paintSeal.'+e,'s.'+e])),
  }
  const migration=PAINT_STARS.map(st=>{
    const refine=st.id.match(/\.refine(\d)$/),target=direct[st.id]&&'draft.'+direct[st.id]
    assert(refine||ids.has(target),'Unmapped legacy star '+st.id)
    return {old:st.id,name:zh['star.'+st.id],originalCurrency:charts[st.sky==='paintDust'?'stardust':st.sky==='paintCrown'?'crown':'seal'].currency,
      originalGate:PAINT_BALANCE[st.id],target:target??'legacy.refinement.'+refine[1],
      policy:refine?'保留旧各阵律 '+Number(refine[1])*2+' 级及未来预付等级；不直接开放尚未购买的阵律。':
        '保留原工具／墨色／额度或阵律许可及原系数；已达强度自动覆盖相应新节点，跨货币不补扣、不退款。'}
  })
  const main=R.stars.all().filter(s=>!s.sky?.startsWith('paint')).map(s=>({id:s.id,name:zh[s.nameKey]??s.id,sky:s.sky??'I',requires:s.requires,
    x:s.sky==='crown'?500+(s.x-500)*(s.id.startsWith('c2.')?1.2:1.65):s.x,
    y:s.sky==='crown'?320+(s.y-320)*(s.id.startsWith('c2.')?1.2:1.65):s.y}))
  const data={stages,stageOrder,branches,charts,notes,nodes:proposal.map(n=>({...n,researchNames:n.research.map(r=>zh[R.research.must(r).nameKey]??r)})),main,migration,endpoints}
  const json=JSON.stringify(data,null,2)+'\n'
  writeFileSync(join(out,'nodes.json'),json)
  const named=id=>ids.get(id).name+'（'+charts[ids.get(id).chart].currency+'）'
  const md=['# 染色星群完整候选分配表','',`共 ${proposal.length} 个设计节点；现有 ${migration.length} 个星位均有迁移去向。以下全部为候选设计，未接入游戏。`,
    '',notes.accumulation,'',notes.pricing,'','原几何研究、传递和吞吐公式不变。系数表示满分且额度／阶段上限充足时的局部贡献，不是终端产量增量。','']
  for(const [chart,meta]of Object.entries(charts)){
    md.push('## '+meta.name,'','| ID | 星位 | 分支／阶段 | 前置星位 | 构筑／作品门槛 | 累计目标／用途 | 费用策略 |','|---|---|---|---|---|---|---|')
    for(const n of data.nodes.filter(n=>n.chart===chart))md.push(`| ${n.key} | ${n.name} | ${branches[n.branch]}；${stages[n.stage]} | ${n.requires.map(named).join('、')||'—'} | ${n.research.map((r,i)=>n.researchNames[i]+' ['+r+']').concat(n.flags.map(f=>f==='ending'?'七件作品毕业':f==='ability.subWorks2'?'完成两件作品':f==='album.3.3'?'完成第四件作品':f==='album.5.3'?'完成第六件作品':f)).join('；')} | ${n.description} | ${meta.currency}／${n.costPolicy} |`)
    md.push('')
  }
  md.push('## 现有星位迁移表','','这是实施合同草案，未执行迁移。旧等级保护必须按阵律分别取最大值，不把多个节点相加。','','| 原星位 | 原货币 | 设计去向 | 保护规则 |','|---|---|---|---|')
  for(const m of migration)md.push(`| ${m.name} [${m.old}] | ${m.originalCurrency} | ${ids.has(m.target)?named(m.target):m.target} | ${m.policy} |`)
  writeFileSync(join(out,'node-table.md'),md.join('\n')+'\n')
  const template=readFileSync(join(out,'starfields.template.html'),'utf8')
  const font=name=>readFileSync(join(root,'src/ui/styles/fonts',name+'.subset.woff2')).toString('base64')
  writeFileSync(join(out,'index.html'),template.replace('__DESIGN_DATA__',JSON.stringify(data).replaceAll('<','\\u003c'))
    .replace('__FONT_SANS__',font('NotoSansSC')).replace('__FONT_SERIF__',font('NotoSerifSC')))
  const digest=p=>createHash('sha256').update(readFileSync(resolve(p))).digest('hex')
  const verification={status:'design-only',nodes:proposal.length,counts:Object.fromEntries(Object.keys(charts).map(c=>[c,proposal.filter(n=>n.chart===c).length])),
    migratedOriginalStars:migration.length,acyclic:true,allResearchExists:true,postGraduationGates:true,endpointsPreserved:true,endpoints,
    rules:['No src/ import of proposal data','No real save reads or purchases','Cumulative targets use max; no duplicate stacking','Advanced colors require graduation','Fixed quotes still pending'],
    inputs:Object.fromEntries(['src/core/paint/stars.ts','src/content/economy/paint-balance.ts','src/core/paint/types.ts','src/ui/stars/field.ts','docs/design/color-starfields-v2/proposal.mjs'].map(p=>[p,digest(p)]))}
  writeFileSync(join(out,'structure-check.json'),JSON.stringify(verification,null,2)+'\n')
  console.log(JSON.stringify({nodes:verification.nodes,counts:verification.counts,migration:verification.migratedOriginalStars,endpoints}))
}finally{await server.close()}
