/** Native SVG and native processing analysis of the equal-budget examples. */
import{createServer}from'vite'
import{readFileSync,writeFileSync,mkdirSync}from'node:fs'
import{resolve}from'node:path'
const out=resolve(process.argv[2]??'docs/reviews/2026-10-12/ink-stage-extreme')
const input=JSON.parse(readFileSync(process.argv[3]??'F:/temp/codex/ink-extreme/candidates.json','utf8'))
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ink-extreme/gallery-vite',server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
try{
  await server.ssrLoadModule('/src/content/index.ts')
  const{Game}=await server.ssrLoadModule('/src/core/economy/game.ts'),{importSave}=await server.ssrLoadModule('/src/core/save/save.ts'),{analyzeProcessing}=await server.ssrLoadModule('/src/core/ink/processing.ts'),{shapePaths}=await server.ssrLoadModule('/src/core/ink/paths.ts'),{inkBill}=await server.ssrLoadModule('/src/core/ink/pigment.ts'),{emptyDoc}=await server.ssrLoadModule('/src/core/sigil/types.ts')
  const{albumArtwork}=await server.ssrLoadModule('/src/ui/album/artwork.tsx'),{artworkSvg}=await server.ssrLoadModule('/src/ui/share/export.tsx')
  const g=new Game(importSave(readFileSync('docs/reviews/2026-10-11/ink-stage-balance/optimized-save.txt','utf8'))),ctx=g.ctx(),cards=[],data=[]
  const examples=[['旧分色圆花','old','roles'],['八瓣反相环列','r340','opposed-layers'],['十二瓣内切复合','r398','basic'],['八域复合','lib-cluster-8','basic'],['旋叶编织','x509','basic'],['混合编织','lib-mixed-balanced','basic']]
  const inkNames={'ink.raw':'原墨','ink.fire':'炎墨','ink.earth':'磐墨','ink.water':'潮墨','ink.wind':'岚墨','ink.steam':'汽墨','ink.magma':'熔墨','ink.thunder':'霆墨','ink.dust':'砂墨'}
  for(const [name,id,mode]of examples){
    let doc,recipe=mode==='basic'?'fire':'steam'
    if(id==='old')doc=JSON.parse(readFileSync('tests/fixtures/processingSpatial.json','utf8')).find(r=>r.id==='circle-roles').doc
    else{const row=input.candidates.find(r=>r.id===id),clean=row.doc,p=row.params,lengths=clean.shapes.map(s=>shapePaths(s)[0]?.total??0),L=lengths.reduce((a,b)=>a+b,0)
      doc={...clean,shapes:clean.shapes.map((s,i)=>{const color=mode==='basic'?'fire':mode==='uniform'||i>=p.n+p.m?'steam':(i+(i>=p.n?1:0))%2?'water':'fire';return {...s,ink:lengths[i]?[{from:0,to:1,amounts:{[color]:400*lengths[i]/L}}]:undefined}})}
    }
    if(mode==='opposed-layers'){
      const held=inkBill(emptyDoc(),doc),budget={'ink.fire':120,'ink.water':120,'ink.steam':160}
      doc={...doc,shapes:doc.shapes.map(s=>({...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([color,n])=>[color,n*budget['ink.'+color]/held['ink.'+color]]))}))}))}
    }
    const a=analyzeProcessing(doc,recipe,ctx),bill=inkBill(emptyDoc(),doc),svg=artworkSvg(albumArtwork(doc,()=>undefined),640,{layout:'art',palette:'night',transparent:true,title:name,author:'',caption:''})
    const filename=id+'.svg';mkdirSync(out,{recursive:true});writeFileSync(resolve(out,filename),svg)
    const row={name,id,recipe,E:a.factor,Y:a.yield,load:a.load,bill,phase:a.phase,doc};data.push(row)
    cards.push(`<article><h2>${name}</h2><img alt="${name}" src="${filename}"><p>加工速度 E <b>${a.factor.toFixed(2)}</b>　原料利用率 Y <b>${a.yield.toFixed(2)}</b></p><p>承载 ${a.load.toFixed(2)} / 355　彩墨合计 ${Object.values(bill).reduce((x,y)=>x+y,0).toFixed(0)}</p><small>${Object.entries(bill).map(([c,n])=>`${inkNames[c]??c}: ${n.toFixed(1)}`).join('　')}</small></article>`)
  }
  writeFileSync(resolve(out,'examples.json'),JSON.stringify({context:{capacity:ctx.capacity,ink:ctx.ink},kind:'Equal total 400 colour units, current native analysis and renderer. Old/new secondary pair has identical 120 fire, 120 water, 160 steam bill. Other colour budgets differ and are listed. Not a funded campaign.',examples:data},null,2)+'\n')
  writeFileSync(resolve(out,'gallery.html'),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>加工构筑进一步优化</title><style>body{margin:0;background:#0b0e1a;color:#ede7d8;font:16px/1.65 system-ui}main{max-width:1240px;margin:32px auto;padding:24px}h1,h2,b{color:#e8c47a}h1{font-size:28px}h2{font-size:19px}section{display:grid;grid-template-columns:repeat(2,1fr);gap:24px}article{padding:24px;background:#141b30;border:1px solid #303956;border-radius:12px}img{width:100%;height:410px}small{color:#aab4c9}p{margin:8px 0}@media(max-width:800px){section{grid-template-columns:1fr}img{height:350px}}</style><main><h1>加工构筑进一步优化</h1><p>现行满研究规则、同承载上限、总彩墨均为 400 点。各色账单不同，见每张图下方。高利用率可能牺牲加工速度；筹资时间另用真实蓝图、订单与付款回放。</p><section>${cards.join('')}</section></main></html>`)
  console.log(JSON.stringify(data.map(({doc,phase,...r})=>r)))
}finally{await server.close()}
