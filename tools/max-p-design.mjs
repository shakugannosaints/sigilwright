/** Read-only endgame drawing search. Does not access browser saves or change rules. */
import { createServer } from 'vite'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
const out = resolve(process.argv[2] ?? 'docs/designs/2026-10-05-max-p')
mkdirSync(out, { recursive: true })
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { settleInscription } = await server.ssrLoadModule('/src/core/sigil/inscription-settle.ts')
  const { analyze } = await server.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { exportDesign, importDesign } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { fireStack, goldenStack, roseChambers, latticeTriangles, lensStack } = await server.ssrLoadModule('/tools/simulator/growth-designs.ts')
  const g = new Game()
  g.state.ward = 6
  g.state.life.unities = 1
  g.state.research = R.research.all().map(r => r.id)
  g.state.researchLv = Object.fromEntries(R.research.all().map(r => [r.id, r.levels ?? 1]))
  g.state.upgrades = Object.fromEntries(R.upgrades.all().filter(u => u.max !== undefined).map(u => [u.id, u.max]))
  g.state.stars = R.stars.all().map(s => s.id)
  g.state.named = Object.fromEntries(R.named.all().map(n => [n.id, 1]))
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.invalidate()
  const ctx = g.ctx(), rows = [], leaders = []
  console.log('CONTEXT', JSON.stringify({ capacity: ctx.capacity, precision: ctx.precision, symCap: ctx.symCap, junctionCap: ctx.junctionCap, ins: ctx.ins }))
  let checked = 0
  function inspect(name, doc) {
    // Every candidate uses the actual six-decimal import representation.
    doc = importDesign(exportDesign(name, doc)).doc
    // Recognition names do not affect P; the winning import still gets the full analyzer.
    let a = analyze(doc,ctx,{namedFilter:()=>false})
    if(a.shapesActive!==doc.shapes.length) {
      const active=new Set(a.features.active.map(s=>s.id))
      doc={...doc,shapes:doc.shapes.filter(s=>active.has(s.id))}
      a=analyze(doc,ctx,{namedFilter:()=>false})
    }
    checked++
    if(checked%10===0) console.log('CHECKED',checked,name)
    if (a.kind !== 'generator' || !Number.isFinite(a.total) || a.total <= 0) return
    const row = { name, doc, a }
    rows.push({ name, P: a.total, load: a.load, active: a.shapesActive, shapes: doc.shapes.length })
    leaders.push(row); leaders.sort((x,y) => y.a.total-x.a.total); leaders.length = Math.min(12, leaders.length)
    if (leaders[0] === row) console.log('BEST', checked, name, a.total, a.load)
    return row
  }
  const leads = (doc,n) => {
    for(let i=0;i<n;i++) doc=addShape(doc,'ray',{x:0,y:0,a:Math.PI/2+i*2*Math.PI/n}).doc
    return doc
  }
  const refine = process.env.MAX_P_REFINE === '1'
  const quick = process.env.MAX_P_QUICK === '1'
  if (refine) {
    if(existsSync(resolve(out,'design.json'))) {
      const previous = JSON.parse(readFileSync(resolve(out,'design.json'),'utf8')).doc
      const { ins, ...bare } = previous
      inspect('previous-best',bare)
    }
    inspect('seed-fire20-rays96',leads(fireStack(20,Math.sqrt(3)/2,2,.98,.022),96))
    if(quick) {
      const seed=fireStack(32,Math.sqrt(3)/2,2,.98,.022)
      for(const removed of [0,.98,.848705]) {
        const doc=removed?{...seed,shapes:seed.shapes.filter(s=>s.prim!=='tri'||Math.abs(s.p.R-removed)>1e-5)}:seed
        inspect(`seed-fire32-without-${removed}`,leads(doc,180))
      }
    }
    if(!quick)
    for (const depth of [24,32,40]) for (const q of [Math.sqrt(3)/2,.90,.94]) for (const copies of [2,3])
      inspect(`refine-fire-${depth}-${q}-${copies}`,fireStack(depth,q,copies,.98,.022))
  } else {
  for (const depth of [2,4,6,8,10,12,16,20]) for (const q of [.5,1/Math.SQRT2,Math.sqrt(3)/2,.94]) for (const copies of [1,2,3])
    inspect(`fire-${depth}-${q}-${copies}`,fireStack(depth,q,copies,.98,.022))
  for (const depth of [2,4,6,8,10,12,16]) for (const q of [1/((1+Math.sqrt(5))/2),1/Math.SQRT2,.86,.94])
    inspect(`gold-${depth}-${q}`,goldenStack(depth,q,true,0,.022))
  for(const down of [3,5,7,9,12]) inspect(`lattice-${down}`,latticeTriangles(down))
  inspect('lens',lensStack())
  for(const n of [3,6,12]) for(const pent of [false,true]) inspect(`rose-${n}-${pent}`,roseChambers(n,pent))
  }
  // Leads and enclosing curves are evaluated on the strongest independent families.
  const baseLeaders=[...leaders]
  for(const base of baseLeaders.slice(0,quick?1:refine?4:12)) for(const n of quick?[96,120,144,156,180,216,240,300]:refine?[36,96,180,300]:[6,12,24,36,60,96])
    inspect(`${base.name}-rays${n}`,leads(base.doc.shapes.some(s=>s.prim==='ray')?{...base.doc,shapes:base.doc.shapes.filter(s=>s.prim!=='ray')}:base.doc,n))
  const curveLeaders=[...leaders].slice(0,4)
  for(const base of refine?[]:curveLeaders) for(const n of [3,6,12]) for(const R0 of [.96,.70,.48])
    inspect(`${base.name}-rose${n}-${R0}`,addShape(base.doc,'rose',{cx:0,cy:0,R:R0,n,rot:Math.PI/2}).doc)
  // Remove full symmetric groups; individual deletion is deliberately opt-in.
  let best=leaders[0]
  for(let pass=0;pass<(quick?0:2);pass++) {
    let pick=best
    const groups=[...new Set(best.doc.shapes.filter(s=>s.prim!=='ray').map(s=>`${s.prim}:${s.p.R??s.p.r??s.id}`))]
    const selected=[...new Set([...groups.slice(0,8),...groups.slice(-8),...groups.filter((_,i)=>i%Math.max(1,Math.floor(groups.length/8))===0)])]
    for(const key of selected) {
      const shapes=best.doc.shapes.filter(s=>`${s.prim}:${s.p.R??s.p.r??s.id}`!==key)
      const row=inspect(`prune-group-${pass}-${key}`,{...best.doc,shapes})
      if(row && row.a.total>pick.a.total) pick=row
    }
    if(pick===best) break
    best=pick
  }
  // Optimize inscriptions cheaply using the engine's geometry-preserving settlement.
  const houses=[['A','B','C'],['D','E','F'],['G','H','I'],['K','L','M'],['N','O','P'],['Q','R','S'],['X','Y','Z']]
  const word=(h,n)=>n<3?h[1].repeat(n):h[0]+h[1].repeat(n-2)+h[2]
  let insBest=best, inscriptionCases=0
  for(const base of [...leaders.slice(0,8),best]) {
    const count=Math.min(72,ctx.ins.slots)
    const texts=new Set()
    for(const h of houses) {
      for(let n=3;n<=count;n++) texts.add(word(h,n))
      for(const repeat of [2,3,4,5,6,8,10,12]) {
        const n=Math.floor(count/repeat)
        if(n>=3) texts.add(Array(repeat).fill(word(h,n)).join(' ').slice(0,72))
      }
      for(let n=0;n<=count;n+=2) texts.add(`${word(h,count-n)} ${word(houses[6],n)}`.trim().slice(0,72))
    }
    for(const text of texts) {
      const doc={...base.doc,ins:{text}},a=settleInscription(base.a,doc,ctx)
      inscriptionCases++
      if(a.total>insBest.a.total) insBest={name:base.name,doc,a}
    }
  }
  best=insBest
  const name='极值候选·共轴炎阵'
  const code=exportDesign(name,best.doc), imported=importDesign(code), a=g.analyzeDoc(imported.doc)
  if(Math.abs(a.total-best.a.total)>Math.max(1,a.total)*1e-9) throw new Error('Import/settlement mismatch')
  if(a.shapesActive!==imported.doc.shapes.length) throw new Error('Inactive or duplicate shape in final design')
  const report={revision:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),name,family:best.name,
    conditions:{ward:6,finiteUpgrades:g.state.upgrades,researchLevels:g.state.researchLv,allStars:true,allNamedBonuses:true,allRulesMastered:true,trialScores:{},unboundedUpgrades:0,
      capacity:ctx.capacity,precision:ctx.precision,symCap:ctx.symCap,junctionCap:ctx.junctionCap,ins:ctx.ins},
    searchMode:quick?'focused-final':refine?'refine':'broad',geometryCases:checked,inscriptionCases,P:a.total,output:a.output,load:a.load,capacity:a.capacity,eta:a.eta,symmetry:a.symmetry,
    shapes:a.shapesActive,inscription:imported.doc.ins,inscriptionResult:a.ins,
    rules:a.lines.filter(l=>l.active).map(l=>({id:l.rule,mul:l.mul,count:l.count,value:l.value})),
    verification:{importRoundTrip:true,fullAnalyzerMatchesSettlement:true,allShapesActive:true},
    limitation:'Best found in the recorded search; no proof of a global maximum. Full finite drawing abilities are a diagnostic endgame fixture, not an actual player save. Trial bonuses excluded because completion does not determine their scores.',
    leaders:rows.sort((x,y)=>y.P-x.P).slice(0,25)}
  writeFileSync(resolve(out,'design.txt'),code+'\n')
  writeFileSync(resolve(out,'design.json'),JSON.stringify(imported,null,2))
  writeFileSync(resolve(out,'report.json'),JSON.stringify(report,null,2))
  // Render actual game geometry and inscription artwork, not generated illustrative geometry.
  const { createElement }=await import('react')
  const { renderToStaticMarkup }=await import('react-dom/server')
  const { SigilVector }=await server.ssrLoadModule('/src/ui/sigil/render.tsx')
  const svg=renderToStaticMarkup(createElement(SigilVector,{doc:imported.doc,analysis:a,size:1400,stroke:.55,glow:false}))
  const style='--fire:#e48b62;--earth:#bcc27e;--water:#72a9e4;--wind:#9fd9c8;--aether:#cfc6f2;--gold:#e8c47a;--line:#71829a;--text:#e7e4dc;--dim:#73849b;'
  writeFileSync(resolve(out,'preview.svg'),svg.replace('<svg','<svg xmlns="http://www.w3.org/2000/svg" style="'+style+'background:#071326"'))
  writeFileSync(resolve(out,'preview.html'),`<!doctype html><meta charset="utf-8"><title>${name}</title><style>body{margin:0;background:#071326;color:#e8c47a;font-family:system-ui;text-align:center}svg{max-width:94vw;height:auto;${style}}p{color:#b9c4d6}a{color:#e8c47a}</style><h1>${name}</h1><p>P = ${a.total.toExponential(8)} · 图元 ${a.shapesActive} · 承载 ${a.load} / ${a.capacity.toFixed(2)} · 效率 ${(a.eta*100).toFixed(2)}%</p>${svg}<p>第六章有限绘图能力全满；当前搜索最佳候选，尚无全局最优证明。</p><p><a href="design.txt">下载阵图导入码</a> · <a href="report.json">计算条件与验证记录</a></p>`)
  console.log('RESULT',JSON.stringify({P:a.total,load:a.load,capacity:a.capacity,eta:a.eta,shapes:a.shapesActive,family:best.name,ins:imported.doc.ins,checked,inscriptionCases,out}))
} finally { await server.close() }
