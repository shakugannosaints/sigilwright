// From repository root: node native/crates/sigil-core/tests/geometry_math_generate.mjs
// Oracle executes vec.ts, intersect.ts and facts.ts directly, including the
// private onPiece function through a read-only Vite virtual export suffix.
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const pathURL=path=>new URL('../../../../'+path,import.meta.url);
const sourceFiles=['src/core/math/vec.ts','src/core/geometry/intersect.ts','src/core/geometry/facts.ts',
  'src/core/geometry/contour.ts','src/content/primitives/shapes.ts','src/content/primitives/curves.ts','src/content/primitives/itri.ts'];
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},
  server:{middlewareMode:true,hmr:false},plugins:[{name:'native-private-geometry-oracle',enforce:'pre',
    load(id){if(id.endsWith('intersect.ts?native-oracle'))return readFileSync(pathURL('src/core/geometry/intersect.ts'),'utf8')+'\nexport { onPiece };\n';}}]});
const encode=value=>typeof value==='number'&&!Number.isFinite(value)?String(value):Array.isArray(value)?value.map(encode)
  :value&&typeof value==='object'?Object.fromEntries(Object.entries(value).map(([k,v])=>[k,encode(v)])):value;
try{
  const m=await server.ssrLoadModule('/src/core/math/vec.ts');
  const i=await server.ssrLoadModule('/src/core/geometry/intersect.ts?native-oracle');
  const f=await server.ssrLoadModule('/src/core/geometry/facts.ts');
  await server.ssrLoadModule('/src/content/primitives/shapes.ts');
  await server.ssrLoadModule('/src/content/primitives/curves.ts');
  await server.ssrLoadModule('/src/content/primitives/itri.ts');
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
  const p=(x,y)=>({x,y});
  const seg=(a,b)=>({t:'seg',a,b});const circle=(x,y,r)=>({t:'circle',c:p(x,y),r});const ray=(x,y,dx,dy)=>({t:'ray',o:p(x,y),d:p(dx,dy)});
  const curves=[circle(0,0,1),circle(2,0,1),circle(0,0,.5),circle(.5,0,.5),circle(2+1e-7,0,1),circle(2-1e-7,0,1),
    circle(-.2,.3,.7),circle(0,0,0),seg(p(-2,0),p(2,0)),seg(p(0,-2),p(0,2)),seg(p(-1,-1),p(1,1)),
    seg(p(.5,0),p(1,0)),seg(p(0,0),p(0,0)),seg(p(-2,1),p(2,1)),seg(p(-2,1+1e-7),p(2,1+1e-7)),
    seg(p(-2,1-1e-7),p(2,1-1e-7)),seg(p(0,1e-5),p(1,1e-5)),seg(p(0,0),p(1e-11,0)),
    ray(0,0,1,0),ray(0,0,-1,0),ray(1,1,0,-1),ray(0,0,0,0),ray(.2,-.3,2,1)];
  const intersections=[];
  for(const a of curves)for(const b of curves)for(const tol of [0,1e-9,1e-6,.001])intersections.push({a,b,tol,expected:i.intersect(a,b,tol)});
  const nearest=[];
  for(const c of curves)for(const at of [p(0,0),p(.2,.3),p(2,4),p(1+1e-9,0)])nearest.push({c,p:at,point:i.closestOnCurve(at,c),distance:i.distToCurve(at,c)});
  const pieces=[];
  for(const c of curves)for(const t of [-2,-.001,-1e-9,0,.5,1,1+1e-9,1.001,2])for(const tol of [0,1e-6,.001])pieces.push({c,t,tol,expected:i.onPiece(c,t,tol)});
  const clusters=[];
  const cluster=(points,tol)=>{const items=points.map((p,tag)=>({p,tag}));clusters.push({items,tol,expected:i.clusterPoints(items,tol)});};
  cluster([0,1.8,.9,1.1,.9].map(x=>p(x,0)),1);
  cluster([0,.9,1.3,1.6,1.9,2.2,2.5,2.8,2.8].map(x=>p(x,0)),1);
  cluster([p(0,0),p(1,0),p(1,0),p(0,0),p(.5,.5),p(.5,.5)],1);
  cluster([p(0,0),p(0,0),p(1e-20,0)],0);
  cluster([p(0,0),p(0,0)],-1);
  cluster([p(0,0),p(2,2),p(-1,-1)],Infinity);
  cluster([p(0,0),p(0,0)],NaN);
  cluster([p(9e15,9e15),p(9e15+1,9e15),p(9e15,9e15)],1e-6);
  cluster([p(1e30,0),p(1e30,0),p(-1e30,0)],.01);
  let seed=0x56116;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let trial=0;trial<20;trial++)cluster(Array.from({length:200},()=>p((random()-.5)*8,(random()-.5)*8)),trial%2?.5:1);
  const vectors=[];
  for(let trial=0;trial<40;trial++){
    const a=p((random()-.5)*4,(random()-.5)*4),b=p((random()-.5)*4,(random()-.5)*4),s=(random()-.5)*8;
    for(const op of ['add','sub','dot','cross','dist'])vectors.push({op,a,b,expected:m[op](a,b)});
    for(const op of ['len','angleOf','norm'])vectors.push({op,a,expected:m[op](a)});
    for(const op of ['scale','polar','reflect'])vectors.push({op,a,s,expected:op==='polar'?m.polar(s,a.x):m[op](a,s)});
    vectors.push({op:'rotate',a,b,s,expected:m.rotate(a,s,b)});
    vectors.push({op:'lerp',a,b,s,expected:m.lerp(a,b,s)});
    vectors.push({op:'closestOnSegment',a,b,p:p(s,-s),expected:m.closestOnSegment(p(s,-s),a,b)});
  }
  for(const x of [-3.5,-2.5,-1.5,-.5,-.1,0,.1,.5,1.5,2.5,123456.9999995])for(const digits of [-2,0,6])vectors.push({op:'round',x,digits,expected:m.round(x,digits)});
  for(const x of [-10,-Math.PI*2,-.01,0,.01,Math.PI,Math.PI*2,20])for(const period of [Math.PI*2,Math.PI,Math.PI*2/3])vectors.push({op:'modAngle',x,period,expected:m.modAngle(x,period)});
  const geom=(prim,p)=>R.primitives.must(prim).geom(p);
  const originals=[geom('tri',{cx:0,cy:0,R:.7,rot:0}),geom('tri',{cx:.2,cy:-.3,R:.42,rot:.23}),
    geom('square',{cx:-.1,cy:.2,R:.7,rot:.19}),geom('hex',{cx:0,cy:0,R:.6,rot:.1}),geom('pent',{cx:0,cy:0,R:.6,rot:Math.PI/2}),
    geom('itri',{ax:.1,ay:.2,rot:-.8,h:.7,w:.27}),geom('star',{cx:0,cy:0,R:.7,rot:.3,n:5,k:2}),
    geom('rose',{cx:0,cy:0,R:.7,rot:.3,n:6}),geom('arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.5})];
  const facts=[];
  const boundaries=[];
  for(const g of originals){
    const boundary={vertices:g.vertices,curves:g.curves};boundaries.push(boundary);
    boundaries.push({vertices:[...g.vertices].reverse(),curves:g.curves});
    boundaries.push({vertices:g.vertices,curves:[]});
    boundaries.push({vertices:[...g.vertices,...g.vertices],curves:g.curves});
    if(g.curves.every(c=>c.t==='seg')){
      boundaries.push({vertices:g.vertices,curves:g.curves.flatMap(c=>{const mid=m.lerp(c.a,c.b,.3);return[seg(c.a,mid),seg(mid,c.b)];})});
      boundaries.push({vertices:g.vertices,curves:g.curves.slice(1)});
      const [edge,...rest]=g.curves;
      for(const gap of [1e-8,1e-3])boundaries.push({vertices:g.vertices,curves:[...rest,seg(edge.a,m.lerp(edge.a,edge.b,.5-gap)),seg(m.lerp(edge.a,edge.b,.5+gap),edge.b)]});
    }
  }
  boundaries.push({vertices:[p(0,0),p(1,0),p(1,.3),p(0,1)],curves:[seg(p(0,0),p(1,0)),seg(p(1,0),p(1,.3)),seg(p(1,.3),p(0,1)),seg(p(0,1),p(0,0))]});
  boundaries.push({vertices:[p(0,0),p(1,0),p(2,0)],curves:[seg(p(0,0),p(2,0)),seg(p(2,0),p(0,0))]});
  for(const boundary of boundaries)for(const tol of [0,1e-6,.001,.01,-.01,NaN])facts.push({boundary,tol,expected:f.polygonFacts(boundary,tol)??null});
  const incircles=[];
  for(const g of originals){const polygon=f.polygonFacts(g);if(!polygon)continue;
    const center=polygon.centroid,apothem=g.radius*Math.cos(Math.PI/polygon.vertices.length);
    for(const circle of [{c:center,r:apothem},{c:p(center.x+.1,center.y),r:apothem},{c:center,r:0},{c:p(2,2),r:.5}])
      for(const tol of [1e-6,.001])incircles.push({polygon,circle,tol,expected:f.isPolygonIncircle(polygon,circle,tol)});
  }
  const hexagrams=[];
  for(const cx of [0,.2])for(const rot of [0,.23,Math.PI/2]){
    const shapes=[{id:'上炎',sourceIds:['s1','s2'],geom:geom('tri',{cx,cy:0,R:.5,rot})},
      {id:'下炎',geom:geom('tri',{cx,cy:0,R:.5,rot:rot+Math.PI})},
      {id:'偏移',geom:geom('tri',{cx:cx+.1,cy:0,R:.5,rot:rot+Math.PI})}];
    hexagrams.push({shapes,tol:1e-6,expected:f.hexagramPairs(shapes,1e-6)});
  }
  const keys=[];
  for(const g of originals)if(g.center){const core={center:g.center,vertices:g.vertices,element:'fire',kind:'polygon',rule:'core.tri'};keys.push({core,expected:f.coreGeometryKey(core)});}
  for(const x of [-0,1e-7,1e-6,1e20,1e21,1.2345678901234567e30]){
    const core={center:p(x,-0),vertices:[p(x,1),p(0,0)],element:'火炎',kind:'polygon',rule:'core.tri'};keys.push({core,expected:f.coreGeometryKey(core)});
  }
  const fixture={source_commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    source_sha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(pathURL(path))).digest('hex')])),
    intersections,nearest,pieces,clusters,vectors,facts,incircles,hexagrams,keys};
  writeFileSync(new URL('geometry_math_vectors.json',import.meta.url),JSON.stringify(encode(fixture))+'\n');
  console.log(JSON.stringify(Object.fromEntries(Object.entries(fixture).filter(([,v])=>Array.isArray(v)).map(([k,v])=>[k,v.length]))));
}finally{await server.close();}
