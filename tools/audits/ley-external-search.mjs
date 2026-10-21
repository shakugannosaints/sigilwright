/** Reproducible exterior-layout search on the actual whosyourdaddy blueprint.
 * node tools/audits/ley-external-search.mjs [output-directory]
 * No production source is patched, no wallet/time is edited, no player save is read. */
import { createServer } from 'vite'
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { cheatProfile } from './ley-external-profile.mjs'
import { RULES, exterior, lineAt, normal } from './ley-external-rules.mjs'

const out=resolve(process.argv[2]??'docs/reviews/2026-10-22/ley-external')
mkdirSync(out,{recursive:true})
const server=await createServer({configFile:false,cacheDir:'F:/temp/codex/ley-external/vite',
  optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false,ws:false,watch:null},appType:'custom'})
let randomState=0x2210cafe
const rand=()=>{randomState^=randomState<<13;randomState^=randomState>>>17;randomState^=randomState<<5;return(randomState>>>0)/4294967296}
const pick=a=>a[Math.floor(rand()*a.length)]
const clone=x=>JSON.parse(JSON.stringify(x))
const length=p=>Math.hypot(p.x,p.y)
const line=(a,b,id='')=>({id,a:{...a},b:{...b}})
const rot=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a)})
const clamp=(p,limit=.98)=>length(p)>limit?{x:p.x/length(p)*limit,y:p.y/length(p)*limit}:p
const labelLines=ls=>ls.slice(0,18).map((l,i)=>({...l,id:`l${i}`}))
const keyOf=g=>JSON.stringify([g.sites.map(p=>[+p.x.toFixed(9),+p.y.toFixed(9)]),g.lines.map(l=>{const n=normal(l);return n?[+n.nx.toFixed(9),+n.ny.toFixed(9),+n.c.toFixed(9)]:null})])

// Diverse line proposals. Tangency, incidence and arbitrary offsets are all
// available; no symmetry or visual preference appears in the search objective.
function linePool(sites,radius,count=18,style=0) {
  const pool=[],seen=new Set()
  const add=l=>{
    const n=normal(l);if(!n||Math.abs(n.c)>=.99)return
    const k=[n.nx,n.ny,n.c].map(x=>x.toFixed(6)).join(',');if(seen.has(k))return;seen.add(k)
    let centres=0,tangents=0
    for(const p of sites){const d=Math.abs(n.nx*p.x+n.ny*p.y-n.c);centres+=d<=.02?1:0;tangents+=Math.abs(d-radius)<=radius*.04?1:0}
    const score=(centres>=3?centres*(style===1?.15:1):0)+(tangents>=3?tangents*(style===2?.1:style===1?1: .45):0)+rand()*.04
    pool.push({l,score,centres,tangents})
  }
  for(let i=0;i<sites.length;i++)for(let j=i+1;j<sites.length;j++){
    const a=sites[i],b=sites[j],d=Math.hypot(b.x-a.x,b.y-a.y);if(d<1e-7)continue
    const angle=Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2
    const c=Math.cos(angle)*a.x+Math.sin(angle)*a.y
    add(lineAt(angle,c));add(lineAt(angle,c+radius));add(lineAt(angle,c-radius))
    if(d>=2*radius)for(const sign of[-1,1]){
      const angle=Math.atan2(b.y-a.y,b.x-a.x)+sign*Math.acos(2*radius/d)
      add(lineAt(angle,Math.cos(angle)*a.x+Math.sin(angle)*a.y+radius))
    }
  }
  for(let i=0;i<36;i++)add(lineAt(rand()*Math.PI,(rand()*2-1)*.8))
  pool.sort((a,b)=>b.score-a.score)
  const chosen=[],members=new Set()
  for(const p of pool){
    if(chosen.length>=count)break
    // Native repeated member-set lines cannot earn extra incidence bonuses.
    // Keep different tangent boundaries even when their centre sets are empty.
    const n=normal(p.l),m=sites.flatMap((s,i)=>Math.abs(n.nx*s.x+n.ny*s.y-n.c)<=.02?[i]:[]).join(',')
    if(p.centres>=3&&members.has(m)&&p.tangents<3)continue
    if(p.centres>=3)members.add(m)
    chosen.push(p.l)
  }
  return labelLines(chosen)
}

function grid(nx,ny,spacing,mode,radius) {
  const sites=Array.from({length:nx*ny},(_,i)=>({x:(i%nx-(nx-1)/2)*spacing,y:(Math.floor(i/nx)-(ny-1)/2)*spacing})).map(p=>clamp(p))
  let lines=[]
  if(mode!=='cells') {
    for(let i=0;i<nx;i++)lines.push(lineAt(0,(i-(nx-1)/2)*spacing))
    for(let j=0;j<ny;j++)lines.push(lineAt(Math.PI/2,(j-(ny-1)/2)*spacing))
  }
  if(mode!=='centres') {
    for(let i=0;i<=nx;i++)lines.push(lineAt(0,(i-nx/2)*spacing))
    for(let j=0;j<=ny;j++)lines.push(lineAt(Math.PI/2,(j-ny/2)*spacing))
  }
  if(mode==='centres')lines=linePool(sites,radius,18,2)
  else if(mode==='mixed') lines=[...lines,...linePool(sites,radius,18,0)]
  return {sites,lines:labelLines(lines),family:`square-${mode}`,params:{nx,ny,spacing}}
}

function triangular(radius,spacing,mode) {
  const candidates=[]
  for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++)candidates.push({x:spacing*(x+(Math.abs(y)%2)/2),y:spacing*y*Math.sqrt(3)/2})
  candidates.sort((a,b)=>length(a)-length(b)||a.y-b.y||a.x-b.x)
  const sites=candidates.slice(0,20).map(p=>clamp(p))
  return {sites,lines:linePool(sites,radius,18,mode),family:'triangular-packing',params:{spacing,mode}}
}

function inscribedGrid(radius) {
  const lines=labelLines([0,Math.PI/3,2*Math.PI/3].flatMap(a=>Array.from({length:6},(_,i)=>lineAt(a,(i-3)*3*radius))).filter(l=>Math.abs(normal(l).c)<1))
  const ns=lines.map(normal),sites=[]
  for(let i=0;i<ns.length;i++)for(let j=i+1;j<ns.length;j++)for(const sa of[-1,1])for(const sb of[-1,1]){
    const a=ns[i],b=ns[j],den=a.nx*b.ny-a.ny*b.nx;if(Math.abs(den)<1e-6)continue
    const ca=a.c+sa*radius,cb=b.c+sb*radius
    const p={x:(ca*b.ny-cb*a.ny)/den,y:(a.nx*cb-b.nx*ca)/den}
    if(length(p)>1-radius||ns.some(l=>Math.abs(l.nx*p.x+l.ny*p.y-l.c)<radius-1e-6))continue
    if(!sites.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<1e-5))sites.push(p)
  }
  sites.sort((a,b)=>length(a)-length(b)||a.y-b.y||a.x-b.x)
  if(sites.length<20)return null
  const packed=[]
  for(const s of sites)if(packed.every(p=>Math.hypot(s.x-p.x,s.y-p.y)>=2*radius-1e-7))packed.push(s)
  if(packed.length<20)return null
  return {sites:packed.slice(0,20),lines,family:'triangular-faces',params:{radius}}
}

function ring(radius,n=20,scale=1,mode=0) {
  const r=Math.min(.98,radius/Math.sin(Math.PI/n)*scale)
  const sites=Array.from({length:n},(_,i)=>({x:r*Math.cos(2*Math.PI*i/n),y:r*Math.sin(2*Math.PI*i/n)}))
  if(n<20){const r2=Math.min(.98,radius/Math.sin(Math.PI/(20-n)))*scale
    for(let i=0;i<20-n;i++){const a=2*Math.PI*(i+.5)/(20-n);sites.push(clamp({x:r2*Math.cos(a),y:r2*Math.sin(a)}))}}
  return {sites,lines:linePool(sites,radius,18,mode),family:n===20?'ring':'double-ring',params:{n,scale,mode}}
}

try {
  const p=await cheatProfile(server),{game,R}=p
  const {analyzeLey}=await server.ssrLoadModule('/src/core/ley/ley.ts')
  const {bestLayout,concentratedGrid}=await server.ssrLoadModule('/tools/simulator/ley_layouts.ts')
  const ctx=game.leyCtx(),rules=R.leyRules.all(),named=R.leyNamed.all()
  const baseline={sites:p.points.map(q=>({x:q.x,y:q.y})),lines:clone(game.state.ley.lines),family:'gift-line',params:{}}
  const sourceFiles=['src/core/ley/ley.ts','src/content/ley/index.ts','src/content/testing/cheats.ts','src/content/testing/productionPresets.ts',
    'src/content/economy/nodes.ts','src/core/graph/types.ts','tools/audits/ley-external-rules.mjs','tools/audits/ley-external-profile.mjs',
    'tools/audits/ley-external-search.mjs']
  const profiles=[
    {id:'existing',title:'现行规则',radius:.052,external:false,spacingGate:false},
    {id:'additive',title:'直接叠加外部规则',radius:.052,external:true,spacingGate:false},
    {id:'spaced-small',title:'统一有效阵位（原半径）',radius:.052,external:true,spacingGate:true},
    {id:'spaced',title:'统一有效阵位（半径 0.12）',radius:.12,external:true,spacingGate:true},
    {id:'shared',title:'线与面共用收益上限',radius:.12,external:true,spacingGate:true,shared:true},
  ]
  const coeffs=p.ELEMENTS.map((e,i)=>(R.resources.get(e)?.condense??1)/p.scales[i].toNumber())
  const mana=f=>f.channels.reduce((s,x,i)=>s+x*coeffs[i],0),aether=f=>f.channels[p.ELEMENTS.indexOf('aether')]
  const oldBaseline=analyzeLey(p.points,baseline.lines,ctx,rules,named)
  const reference=p.fast(oldBaseline.mul),referenceMana=mana(reference),referenceAether=aether(reference)
  let evaluations=0,ids=0
  const finalists=new Map(),winners={},profileResults=[],validationSample=[]
  const evaluate=(g,profile)=>{
    evaluations++
    const points=p.points.map((q,i)=>({...q,...g.sites[i]}))
    const ext=exterior(points,g.lines,profile.radius,ctx.maxLines)
    const validPoints=profile.spacingGate?points.filter((q,i)=>ext.detail[i].valid):points
    const old=analyzeLey(validPoints,g.lines,ctx,rules,named)
    for(const q of points)old.mul[q.id]??=1
    let appliedOld=old.mul
    if(profile.shared) {
      appliedOld=Object.fromEntries(points.map(q=>[q.id,1]))
      for(const d of ext.detail) {
        const legacy=d.valid?Math.min(1,Math.log(old.mul[d.id])/Math.log(16)):0
        const enclosure=d.face>=RULES.faceClosed?1:d.face>0?.5:0
        const support=Math.max(legacy,enclosure)
        const s=support+RULES.tangentPer*Math.min(RULES.tangentCap,d.tangents)
          +RULES.neighbourPer*Math.min(RULES.neighbourCap,d.neighbours)+(d.cycle?RULES.cycle:0)
        Object.assign(d,{legacy,enclosure,support,s,gen:1+12*s,m:1+12*s,T:1+s})
        ext.factors[d.id]={gen:d.gen,m:d.m,T:d.T}
      }
    }
    const f=p.fast(appliedOld,profile.external?ext.factors:undefined)
    const score=.5*(Math.log(mana(f)/referenceMana)+Math.log(aether(f)/referenceAether))
    return {score,manaRatio:mana(f)/referenceMana,aetherRatio:aether(f)/referenceAether,old,appliedOld,ext,f}
  }
  const retain=(g,r,profile,stage,tag)=>{
    const key=`${profile.id}/${tag}`,old=finalists.get(key)
    if(old&&old.score>=r.score-1e-12)return old
    const c={id:`c${++ids}`,profile:profile.id,stage,tag,family:g.family,params:g.params??{},score:r.score,
      geometry:clone(g),manaRatio:r.manaRatio,aetherRatio:r.aetherRatio,balancedRatio:Math.exp(r.score),
      oldMultipliers:r.appliedOld,legacyMultipliers:r.old.mul,oldActiveLines:r.old.model.active.length,oldNamed:r.old.named,
      external:r.ext,oldMean:r.old.mean}
    finalists.set(key,c);return c
  }
  const stageBest=(profile,stage,c)=>{const key=`${profile.id}/${stage}`;if(!winners[key]||c.score>winners[key].score)winners[key]=c}
  const note=(profile,stage,g,r)=>{
    const c=retain(g,r,profile,stage,`family/${g.family}`)
    if(c)stageBest(profile,stage,c)
    if(validationSample.length<40&&(evaluations%101===0))validationSample.push({geometry:clone(g),profile:profile.id})
  }
  for(const profile of profiles) {
    const start=evaluations,r=profile.radius
    const baseResult=evaluate(baseline,profile)
    const base=retain(baseline,baseResult,profile,'naive','gift-baseline');winners[`${profile.id}/naive`]=base
    const seeds=[baseline]
    const old=bestLayout(18,20),conc=concentratedGrid()
    for(const s of[.04,.08,.15,.3,.5,.75,1]) {
      for(const layout of[old,{...conc,pts:conc.pts.filter(q=>q.x!==-.6).slice(0,20)}]) {
        if(layout.pts.length!==20)continue
        seeds.push({sites:layout.pts.map(q=>({x:q.x*s,y:q.y*s})),lines:labelLines(layout.lines.map(l=>line({x:l.a.x*s,y:l.a.y*s},{x:l.b.x*s,y:l.b.y*s}))),
          family:layout.id,params:{scale:s}})
      }
    }
    for(const nx of[4,5])for(const spacing of[.003,.012,.03,.055,.08,.104,.15,.2,.24,.28,.31,.35])for(const mode of['centres','cells','mixed'])
      seeds.push(grid(nx,20/nx,spacing,mode,r))
    for(const spacing of[.02,.04,2*r,2.04*r,2.4*r,3*r,.25,.32])for(const mode of[0,1,2])seeds.push(triangular(r,spacing,mode))
    const triangle=inscribedGrid(r);if(triangle)seeds.push(triangle)
    for(const n of[6,8,10,12,20])for(const scale of[.4,.7,1,1.5,2.2])for(const mode of[0,1,2])seeds.push(ring(r,n,scale,mode))
    for(let k=0;k<180;k++) {
      const scale=pick([.004,.012,.025,.04,.06,.1,.2,.4,.7,.94])
      const sites=Array.from({length:20},()=>{const a=rand()*Math.PI*2,d=Math.sqrt(rand())*scale;return{x:d*Math.cos(a),y:d*Math.sin(a)}})
      const family=scale<.1?'compressed-random':'random'
      const g={sites,lines:linePool(sites,r,18,k%3),family,params:{scale}}
      seeds.push(g)
      if(k<30){const fan=clone(g);fan.lines=labelLines(Array.from({length:18},()=>lineAt(rand()*.25,(rand()*2-1)*scale)));fan.family='near-parallel-fan';seeds.push(fan)}
      if(k<15){const same=clone(g);for(let i=10;i<20;i++)same.sites[i]={...same.sites[i-10]};same.lines=linePool(same.sites,r,18,0);same.family='coincident';seeds.push(same)}
    }
    const ranked=[]
    for(const g of seeds) {
      const result=evaluate(g,profile);ranked.push({g:clone(g),result});note(profile,'optimized',g,result)
    }
    const simple=grid(4,5,2*r,'cells',r),simpleResult=evaluate(simple,profile)
    winners[`${profile.id}/simple`]=retain(simple,simpleResult,profile,'simple','simple-example')
    ranked.sort((a,b)=>b.result.score-a.result.score)
    // Assignment and line-subset search within ordinary templates.
    const leaders=()=>[...new Map([...ranked].reverse().map(row=>[row.g.family,row])).values()].sort((a,b)=>b.result.score-a.result.score)
    for(const seed of [...ranked.slice(0,4),...leaders().slice(0,12)]) {
      let g=clone(seed.g),result=seed.result
      for(let step=0;step<350;step++) {
        const h=clone(g),a=Math.floor(rand()*20),b=Math.floor(rand()*20)
        ;[h.sites[a],h.sites[b]]=[h.sites[b],h.sites[a]]
        if(step%7===0&&h.lines.length>1){const a=Math.floor(rand()*h.lines.length),b=Math.floor(rand()*h.lines.length);[h.lines[a],h.lines[b]]=[h.lines[b],h.lines[a]]}
        const v=evaluate(h,profile)
        if(v.score>result.score+1e-12){g=h;result=v;note(profile,'optimized',g,result)}
      }
      ranked.push({g,result})
    }
    ranked.sort((a,b)=>b.result.score-a.result.score)
    const optimized=winners[`${profile.id}/optimized`]
    stageBest(profile,'extreme',optimized)
    console.log(`${profile.id}: template search ${evaluations-start} evaluations; best ×${optimized.balancedRatio.toFixed(3)} (${optimized.family})`)
    // Multiple free-coordinate restarts. No visual objective, no symmetry
    // constraint. Exact incidence/tangency-preserving moves complement jitter.
    const restarts=[...ranked.slice(0,4),...leaders().slice(0,12)]
    for(let restart=0;restart<restarts.length;restart++) {
      let g=clone(restarts[restart].g),v=restarts[restart].result,bestScore=v.score
      const seen=new Set()
      for(let step=0;step<1800;step++) {
        const h=clone(g),kind=Math.floor(rand()*10),i=Math.floor(rand()*20),j=Math.floor(rand()*20)
        const sigma=pick([.0001,.0005,.002,.006,.015,.04,.1])
        if(kind<=1){[h.sites[i],h.sites[j]]=[h.sites[j],h.sites[i]]}
        else if(kind===2){h.sites[i]=clamp({x:h.sites[i].x+(rand()*2-1)*sigma,y:h.sites[i].y+(rand()*2-1)*sigma})}
        else if(kind===3){
          const a=rand()*Math.PI*2,d=2*r*(1+(rand()-.5)*.06)
          h.sites[i]=clamp({x:h.sites[j].x+d*Math.cos(a),y:h.sites[j].y+d*Math.sin(a)})
        } else if(kind===4&&h.lines.length){
          const index=Math.floor(rand()*h.lines.length),l=normal(h.lines[index]),a=Math.atan2(l.ny,l.nx)
          h.lines[index]=lineAt(a+(rand()*2-1)*sigma,l.c+(rand()*2-1)*sigma,`l${index}`)
        } else if(kind===5&&h.lines.length){
          const index=Math.floor(rand()*h.lines.length),a=h.sites[i],b=h.sites[j]
          if(i===j)continue
          if(rand()<.6)h.lines[index]=line(a,b,`l${index}`)
          else {const angle=Math.atan2(b.y-a.y,b.x-a.x)+Math.PI/2;h.lines[index]=lineAt(angle,Math.cos(angle)*a.x+Math.sin(angle)*a.y+(rand()<.5?-r:r),`l${index}`)}
        } else if(kind===6){
          const s=1+(rand()*2-1)*sigma,dx=(rand()*2-1)*sigma,dy=(rand()*2-1)*sigma
          h.sites=h.sites.map(q=>clamp({x:q.x*s+dx,y:q.y*s+dy}))
          h.lines=h.lines.map(l=>line({x:l.a.x*s+dx,y:l.a.y*s+dy},{x:l.b.x*s+dx,y:l.b.y*s+dy},l.id))
        } else if(kind===7&&h.lines.length){
          // Snap one node to a centre line, line crossing, or line-circle tangent.
          const a=normal(pick(h.lines)),b=normal(pick(h.lines)),den=a.nx*b.ny-a.ny*b.nx
          if(Math.abs(den)>.01&&rand()<.5)h.sites[i]=clamp({x:(a.c*b.ny-b.c*a.ny)/den,y:(a.nx*b.c-b.nx*a.c)/den})
          else {const q=h.sites[i],d=a.nx*q.x+a.ny*q.y-a.c,offset=pick([0,r,-r]);h.sites[i]=clamp({x:q.x-(d-offset)*a.nx,y:q.y-(d-offset)*a.ny})}
        } else if(kind===8){
          const a=rand()*Math.PI*2,offset=rand()<.5?r:0,q=h.sites[i]
          const newLine=lineAt(a,q.x*Math.cos(a)+q.y*Math.sin(a)+offset)
          if(h.lines.length<18&&rand()<.5)h.lines.push(newLine)
          else if(h.lines.length)h.lines[Math.floor(rand()*h.lines.length)]=newLine
          h.lines=labelLines(h.lines)
        } else {if(h.lines.length>1)h.lines.splice(Math.floor(rand()*h.lines.length),1);h.lines=labelLines(h.lines)}
        // Coincident endpoint proposals are not drawable infinite lines. In
        // particular, never exploit the native point-distance fallback for one.
        h.lines=labelLines(h.lines.filter(l=>normal(l)))
        const key=keyOf(h);if(seen.has(key))continue;seen.add(key)
        const z=evaluate(h,profile),temperature=.002*(1-step/1800)
        if(z.score>=v.score-1e-12||(temperature>0&&rand()<Math.exp((z.score-v.score)/temperature))){g=h;v=z}
        if(z.score>bestScore+1e-10){bestScore=z.score;note(profile,'extreme',h,z)}
      }
    }
    profileResults.push({...profile,evaluations:evaluations-start,seedTemplates:seeds.length,restarts:restarts.length,
      best: winners[`${profile.id}/extreme`].id})
    console.log(`${profile.id}: finished ${evaluations-start} evaluations; extreme ×${winners[`${profile.id}/extreme`].balancedRatio.toFixed(3)}`)
  }
  // Cross-evaluate all stage winners under every profile. This removes the
  // random-seed advantage from direct comparisons of competing rulesets.
  const donors=Object.entries(winners).filter(([key])=>key.endsWith('/optimized')||key.endsWith('/extreme')).map(([key,c])=>({key,c}))
  const crossMatrix=[]
  for(const {key,c} of donors)for(const profile of profiles) {
    const v=evaluate(c.geometry,profile),stage=key.endsWith('/extreme')?'extreme':'optimized'
    crossMatrix.push({donor:key,candidate:c.id,profile:profile.id,balancedRatio:Math.exp(v.score),manaRatio:v.manaRatio,aetherRatio:v.aetherRatio})
    const kept=retain(c.geometry,v,profile,stage,`cross/${key}`);stageBest(profile,stage,kept)
  }
  // Keep every family champion as well as actual winners: a prettier substitute
  // can never displace an ugly high scorer in the gallery.
  const retained=[...new Map([...finalists.values(),...Object.values(winners)].map(c=>[c.id,c])).values()]
  let maxRelativeError=0
  const validate=(g,profile)=>{
    const v=evaluate(g,profile),native=p.solve(v.appliedOld,profile.external?v.ext.factors:undefined)
    const output=native.flow.nodes.get('gp-amp-10').out.out
    for(let i=0;i<p.ELEMENTS.length;i++){
      const actual=p.scales[i].mul(output[p.ELEMENTS[i]]).toNumber(),expected=v.f.channels[i]
      const err=actual>0?Math.abs(expected/actual-1):Math.abs(expected)
      maxRelativeError=Math.max(maxRelativeError,err);assert.ok(err<1e-9,`native/fast error ${err}`)
    }
    return {rates:Object.fromEntries(Object.entries(native.rates).map(([k,v])=>[k,v.toString()])),
      outlet:game.stats.getD('output.mul').mul(v.f.total).toString(),
      amps:p.points.filter(q=>!q.gen).map(q=>({id:q.id,info:Object.fromEntries(Object.entries(native.flow.nodes.get(q.id).info).map(([k,v])=>[k,String(v)]))}))}
  }
  for(const c of retained)c.native=validate(c.geometry,profiles.find(p=>p.id===c.profile))
  for(const s of validationSample)validate(s.geometry,profiles.find(p=>p.id===s.profile))
  const currentNative=validate(baseline,profiles[0])
  for(const k of['mana','aether','insight'])assert.ok(game.rate(k).div(currentNative.rates[k]).sub(1).abs().lt(1e-9),`fixture baseline mismatch ${k}`)
  for(const c of retained){
    c.nativeRelative=Object.fromEntries(['mana','insight','aether'].map(k=>[k,new game.state.res.mana.constructor(c.native.rates[k]).div(currentNative.rates[k]).toNumber()]))
    assert.ok(Math.abs(c.nativeRelative.mana/c.manaRatio-1)<1e-9,'Final mana objective must match native production')
    assert.ok(Math.abs(c.nativeRelative.aether/c.aetherRatio-1)<1e-9,'Final aether objective must match native production')
    // Export neutral layout presets without research/cheat/wallet state.
    c.layout={pos:Object.fromEntries(p.points.map((q,i)=>[q.id,c.geometry.sites[i]])),lines:c.geometry.lines}
  }
  const upperOld=(1+18*ctx.tune('ley.line',.4)*3+(ctx.tune('ley.cross',1.5)-1)*3+18*ctx.tune('ley.ratio',.5))*2.5
  const upperS=RULES.tangentPer*RULES.tangentCap+RULES.neighbourPer*RULES.neighbourCap+RULES.faceClosed+RULES.cycle
  const ub=p.fast(Object.fromEntries(p.points.map(q=>[q.id,upperOld])),Object.fromEntries(p.points.map(q=>[q.id,{gen:1+upperS,m:1+.4*upperS,T:1+upperS}])))
  const sharedCeiling=p.fast(Object.fromEntries(p.points.map(q=>[q.id,1])),Object.fromEntries(p.points.map(q=>[q.id,{gen:31,m:31,T:3.5}])))
  const sensitivity=[]
  for(const delta of[0,120,180]) {
    const scale=1.5**delta,ref=p.fast(oldBaseline.mul,undefined,scale)
    const throughput=game.stats.getD('ampT.mul').mul(scale)
    const stats={get:key=>key==='ampT.mul'?throughput.toNumber():game.stats.get(key),getD:key=>key==='ampT.mul'?throughput:game.stats.getD(key)}
    for(const profile of profiles)for(const objective of['balanced','mana','aether']) {
      const pool=retained.filter(c=>c.profile===profile.id).map(c=>{
        const f=p.fast(c.oldMultipliers,profile.external?c.external.factors:undefined,scale)
        const mr=mana(f)/mana(ref),ar=aether(f)/aether(ref)
        return {c,f,manaRatio:mr,aetherRatio:ar,score:objective==='mana'?Math.log(mr):objective==='aether'?Math.log(ar):.5*(Math.log(mr)+Math.log(ar))}
      }).sort((a,b)=>b.score-a.score)
      const best=pool[0],native=p.solve(best.c.oldMultipliers,profile.external?best.c.external.factors:undefined,stats)
      const nativeOut=native.flow.nodes.get('gp-amp-10').out.out
      for(let i=0;i<p.ELEMENTS.length;i++)if(best.f.channels[i]>0){
        const err=Math.abs(p.scales[i].mul(nativeOut[p.ELEMENTS[i]]).toNumber()/best.f.channels[i]-1)
        maxRelativeError=Math.max(maxRelativeError,err);assert.ok(err<1e-9,`throughput sensitivity native error ${err}`)
      }
      sensitivity.push({deltaAmpTLevels:delta,ampT:throughput.toString(),objective,profile:profile.id,
        id:best.c.id,family:best.c.family,manaRatio:best.manaRatio,aetherRatio:best.aetherRatio,balancedRatio:Math.sqrt(best.manaRatio*best.aetherRatio),
        overlaps:best.c.external.overlaps,faceNodes:best.c.external.faceNodes})
    }
  }
  const sourceSHA256=Object.fromEntries(sourceFiles.map(f=>[f,createHash('sha256').update(readFileSync(f)).digest('hex')]))
  const report={date:'2026-10-22',seed:'0x2210cafe',objective:'Geometric mean of final mana and aether rate ratios to the exact current gift baseline. Insight is reported separately. No aesthetic term.',
    scope:'Same actual gift documents, research, upgrades, 20 slots, 10 generators, 10 ordered amplifiers, splitter and converters; <=18 infinite lines. No optimisation of internal designs, node counts, blueprint routing, purchases or prestige.',
    rules:{...RULES,shared:{legacy:'min(1, log(nativeOldMultiplier)/log(16))',faceTwo:.5,faceClosed:1,
      support:'max(legacy, enclosure)',score:'support + tangent + neighbour + cycle',gen:'1 + 12*S',m:'1 + 12*S',T:'1 + S',maxS:2.5,
      note:'Alternative rebalanced settlement only; native old detection remains the same, old multiplier is folded into support instead of multiplying again. 31x geometric ceiling is near the current non-overlapping endgame incidence range; campaign migration/pacing not validated.'}},
    sourceSHA256,profile:p.summary,profiles:profileResults,evaluations,crossMatrix,
    sensitivity:{scope:'Re-rank the retained pool only, not a new geometry search. Native upgrade growth 1.5 per ampT level; +120 and +180 levels isolate throughput investment without changing other stats.',rows:sensitivity},
    validation:{cases:retained.length+validationSample.length+1+sensitivity.length,maxRelativeError},
    baseline:currentNative,winners:Object.fromEntries(Object.entries(winners).map(([k,c])=>[k,c.id])),
    upperBound:{oldMultiplier:upperOld,structureS:upperS,balancedRatio:Math.sqrt(mana(ub)/referenceMana*aether(ub)/referenceAether),
      sharedBalancedRatio:Math.sqrt(mana(sharedCeiling)/referenceMana*aether(sharedCeiling)/referenceAether),
      caveat:'Deliberately loose algebraic ceiling, requiring mutually incompatible per-node maxima. Search winners are not certified global optima.'},finalists:retained}
  writeFileSync(resolve(out,'search.json'),JSON.stringify(report,null,2)+'\n')
  writeFileSync(resolve(out,'fixture.json'),JSON.stringify({points:p.points,blueprint:p.blueprint,
    designs:game.state.designs,summary:p.summary},null,2)+'\n')
  console.log(JSON.stringify({evaluations,validation:report.validation,winners:Object.fromEntries(Object.entries(winners).map(([k,c])=>[k,{id:c.id,family:c.family,
    balanced:c.balancedRatio,...c.nativeRelative,overlaps:c.external.overlaps,faces:c.external.faceNodes}]))},null,2))
}finally{await server.close()}
