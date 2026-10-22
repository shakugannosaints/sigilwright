import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import {composition,factorsFor,faceCentroid,SCHEMES} from './ley-composition-rules.mjs'
import {makeLayout,seeds,rng,mutate,transform,attachFixed} from './ley-composition-layouts.mjs'
import {geometry,TAU,point,curveDistance} from './ley-structure-geometry.mjs'
let checks=0,mutations=0,replays=0,hashes=0,independentCentroids=0,wholeFootprintSamples=0
const yes=(x,message)=>{checks++;assert.ok(x,message)}
const near=(a,b,tol=1e-8)=>{checks++;assert.ok(Math.abs(a-b)<=tol,`${a} != ${b}`)}
const fixtures={
  ring:makeLayout([4,4,4,4,4],'ring',{localRadius:.175,R:.53}),
  axis:makeLayout([5,5,5,5],'axis',{localRadius:.17,width:.43,height:.33}),
  layers:makeLayout(Array(20).fill(1),'layers',{inner:.39,R:.70}),
  cells:makeLayout([5,5,5,5],'cells',{localRadius:.153,R:.70}),
}
const models={}
for(const [kind,g]of Object.entries(fixtures)) {
  const m=composition(g);models[kind]=m;yes(m.legal,kind);yes(m.relation.quality>0,kind);near(m.relation.covered.length,20)
  for(const angle of [.17,1.13,3.7]) {
    const next=composition(transform(g,angle));yes(next.legal);near(next.relation.quality,m.relation.quality)
    for(const scheme of SCHEMES)for(let i=0;i<20;i++)for(const k of ['gen','m','T'])near(factorsFor(m,scheme.strength)[i][k],factorsFor(next,scheme.strength)[i][k])
  }
  const duplicated=structuredClone(g);duplicated.spine.curves.push(...structuredClone(duplicated.spine.curves));const dm=composition(duplicated)
  yes(dm.legal);near(dm.length,m.length);near(dm.strokes,m.strokes);near(dm.relation.quality,m.relation.quality)
  const reversed=structuredClone(g),rev=i=>g.sites.length-1-i;reversed.sites.reverse()
  for(const c of [...reversed.curves,...reversed.spine.curves])for(const k of ['a','b'])if(typeof c[k]==='number')c[k]=rev(c[k])
  const rm=composition(reversed);yes(rm.legal);near(rm.relation.quality,m.relation.quality)
  const shifted=composition(transform(g,0,.07,0));if(shifted.legal)yes(shifted.relation.quality<m.relation.quality,kind+' mother alignment must matter')
  const empty=structuredClone(g);empty.spine.curves=[];near(composition(empty).relation.quality,0)
  for(const scheme of SCHEMES){const factors=factorsFor(m,scheme.strength);yes(factors.every(f=>Object.values(f).every(x=>x>=1&&Number.isFinite(x))));if(scheme.strength===0)assert.deepEqual(factors,m.local.factors)}
}
const overlap=structuredClone(fixtures.ring);overlap.sites[0]={...overlap.sites[1]};yes(!composition(overlap).legal)
const budget=structuredClone(fixtures.ring);for(const r of [.7,.8,.9])budget.spine.curves.push({type:'circle',x:0,y:0,r});yes(!composition(budget).legal)
const halfAxis=structuredClone(fixtures.axis);halfAxis.spine.curves.splice(1);near(composition(halfAxis).relation.quality,0)
const disconnected=structuredClone(fixtures.layers);disconnected.spine.curves=disconnected.spine.curves.slice(0,2);near(composition(disconnected).relation.quality,0)
const damagedRing=structuredClone(fixtures.ring);damagedRing.sites[0].x+=.01;const damaged=composition(damagedRing);yes(damaged.legal);yes(damaged.relation.strength<models.ring.relation.strength)
// The previous exact counterexample remains unmodified; add the same paid ring to both.
const old=JSON.parse(readFileSync('docs/reviews/2026-10-22/ley-structure/counterexample.json','utf8'))
const before=attachFixed(old.before.geometry,'ring',{R:.53}),after=attachFixed(old.after.geometry,'ring',{R:.53}),bm=composition(before),am=composition(after)
yes(bm.legal&&am.legal);near(bm.relation.quality,1);near(am.relation.quality,0)
for(let i=0;i<20;i++)for(const k of ['gen','m','T'])near(bm.local.factors[i][k],am.local.factors[i][k])
// Independent polygon integration checks the analytic centroid, not its own formula.
function polygon(face) {
  const points=[]
  for(const e of face.edges){const count=e.curve.type==='circle'?Math.ceil((e.b-e.a)/.003):1;for(let j=0;j<count;j++)points.push(point(e.curve,e.dir>0?e.a+(e.b-e.a)*j/count:e.b-(e.b-e.a)*j/count))}
  let twice=0,x=0,y=0
  for(let i=0;i<points.length;i++){const a=points[i],b=points[(i+1)%points.length],cross=a.x*b.y-a.y*b.x;twice+=cross;x+=(a.x+b.x)*cross;y+=(a.y+b.y)*cross}
  return {x:x/(3*twice),y:y/(3*twice)}
}
function checkCells(g,m) {
  if(m.relation.kind!=='cells'||!m.relation.faces)return
  const gm=geometry({...g,curves:g.spine.curves})
  for(const row of m.relation.faces) {
    const f=gm.faces.find(f=>f.id===row.id),a=faceCentroid(f),b=polygon(f);near(a.x,b.x,3e-6);near(a.y,b.y,3e-6);independentCentroids++
    for(const i of row.members)for(let j=0;j<24;j++) {
      const p={x:g.sites[i].x+gm.config.radius*.999*Math.cos(j*TAU/24),y:g.sites[i].y+gm.config.radius*.999*Math.sin(j*TAU/24)}
      yes(gm.locate(p).id===f.id);yes(gm.curves.every(c=>curveDistance(c,g.sites[i])>=gm.config.radius-1e-7));wholeFootprintSamples++
    }
  }
}
checkCells(fixtures.cells,models.cells)
const random=rng(0x22c0ff11)
for(const n of [7,20])for(const initial of seeds(n,random)) {
  let g=initial,m=composition(g);yes(m.legal);checkCells(g,m)
  for(let j=0;j<8;j++) {
    const next=mutate(g,m,random),nm=composition(next);if(!nm.legal)continue
    yes(nm.relation.strength>=0&&nm.relation.strength<=1);near(new Set(nm.relation.covered).size,nm.relation.covered.length)
    yes(nm.length<=nm.geom.config.length+1e-8);yes(nm.strokes<=nm.geom.config.strokes);near(nm.geom.totalArea,Math.PI,1e-7)
    g=next;m=nm;mutations++;checkCells(g,m)
  }
}
const file='docs/reviews/2026-10-22/ley-composition/search.json.gz'
if(existsSync(file)&&!process.argv.includes('--fixtures')) {
  const report=JSON.parse(gunzipSync(readFileSync(file)))
  for(const [path,hash]of Object.entries(report.sourceHashes)){const content=path.endsWith('.gz')?readFileSync(path):readFileSync(path,'utf8').replaceAll('\r\n','\n');assert.equal(createHash('sha256').update(content).digest('hex'),hash,path);hashes++}
  for(const c of report.candidates) {
    const m=composition(c.geometry);yes(m.legal);near(m.length,c.length);near(m.relation.quality,c.relation.quality)
    for(const scheme of SCHEMES){const factors=factorsFor(m,scheme.strength);for(let i=0;i<factors.length;i++)for(const k of ['gen','m','T'])near(factors[i][k],c.factors[scheme.id][i][k])}
    checkCells(c.geometry,m);replays++
  }
}
const result={checks,mutations,replays,hashes,independentCentroids,wholeFootprintSamples,previousCounterexample:{beforeQ:bm.relation.quality,afterQ:am.relation.quality},scope:'Whole-unit membership, single contract, shared cost, duplicate normalization, permutation and rotation invariance, mother alignment, damaged links, prior exact counterexample, independent polygon centroid integration, full circular footprints, retained candidate replay.'}
if(!process.argv.includes('--fixtures'))writeFileSync('docs/reviews/2026-10-22/ley-composition/checks.json',JSON.stringify(result,null,2)+'\n')
console.log(JSON.stringify(result))
