// Run from the repository root: node native/crates/sigil-core/tests/export_contour_oracle.mjs
// Uses the actual TypeScript geometry functions, not translated equations.
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const sourceFiles=['src/core/geometry/contour.ts','src/core/geometry/straight.ts','src/core/geometry/circular.ts',
  'src/core/geometry/intersect.ts','src/core/math/vec.ts','src/content/primitives/shapes.ts','src/content/primitives/curves.ts'];
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false}});
try {
  for(const source of ['shapes','lines','curves','itri','sub'])await server.ssrLoadModule(`/src/content/primitives/${source}.ts`);
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
  const C=await server.ssrLoadModule('/src/core/geometry/contour.ts');
  const S=await server.ssrLoadModule('/src/core/geometry/straight.ts');
  const A=await server.ssrLoadModule('/src/core/geometry/circular.ts');
  const E=1e-6,TAU=Math.PI*2;
  const p=(x,y)=>({x,y});const seg=(a,b)=>({t:'seg',a,b});const circle=(c,r)=>({t:'circle',c,r});const ray=(o,d)=>({t:'ray',o,d});
  const geom=curves=>({family:'polygon',curves,vertices:[],anchorPoints:[],center:p(0,0),radius:1,size:1,extent:1,snaps:[]});
  const source=(id,curves)=>({id,prim:'segment',geom:geom(curves)});
  const primitive=(id,prim,p)=>({id,prim,geom:R.primitives.must(prim).geom(p)});
  const nativeGeom=g=>({family:g.family,curves:g.curves,vertices:g.vertices??[],anchor_points:g.anchorPoints??[],
    center:g.center??null,radius:g.radius??null,sides:g.sides??null,size:g.size,extent:g.extent,star_inner:g.star?.inner??null,
    star:g.star??null,arc:g.arc??null,curve:g.curve?{...g.curve,petal:g.curve.petal??null,cusps:g.curve.cusps??null}:null,snaps:g.snaps??[]});
  const nativeSource=s=>({id:s.id,geom:nativeGeom(s.geom),nested:!!R.primitives.get(s.prim)?.nested});
  const contourRows=[];
  const contourCase=(label,a,b,tol=E)=>contourRows.push({label,a,b,tol,expected:C.sameContour(C.contour(a),C.contour(b),tol)});
  contourCase('split reversed repeated ink',[seg(p(0,0),p(1,0))],[seg(p(.4,0),p(0,0)),seg(p(1,0),p(.4,0)),seg(p(.7,0),p(.1,0))]);
  contourCase('endpoint coverage hides gap',[seg(p(0,0),p(1,0))],[seg(p(0,0),p(.4,0)),seg(p(.6,0),p(1,0))]);
  contourCase('circle center plus radius tolerance',[circle(p(0,0),1)],[circle(p(E/2,0),1+E/2)]);
  contourCase('parallel rays equal after finite extension',[ray(p(0,0),p(1,0))],[seg(p(0,0),p(1,0)),ray(p(1,0),p(2,0))]);
  contourCase('ray angular drift rejected',[ray(p(0,0),p(1,0))],[ray(p(0,0),p(1,2e-12))]);
  contourCase('reverse rays differ',[ray(p(0,0),p(1,0))],[ray(p(0,0),p(-1,0))]);
  contourCase('empty contours differ',[],[]);
  contourCase('degenerate segment is not covered',[seg(p(0,0),p(0,0))],[seg(p(0,0),p(0,0))]);
  for(const factor of [.999999,1,1.000001]){
    contourCase(`offset INK_EPS ${factor}`,[seg(p(0,0),p(1,0))],[seg(p(0,E*factor),p(1,E*factor))]);
    contourCase(`gap INK_EPS ${factor}`,[seg(p(0,0),p(1,0))],[seg(p(0,0),p(.5,0)),seg(p(.5+E*factor,0),p(1,0))]);
  }
  const coverageRows=[
    ['backward ray plus forward ray',seg(p(-2,0),p(2,0)),[ray(p(0,0),p(-1,0)),ray(p(0,0),p(1,0))],E],
    ['circle needs complete circle',circle(p(0,0),1),[seg(p(-1,0),p(1,0))],E],
    ['ray needs infinite continuation',ray(p(0,0),p(1,0)),[seg(p(0,0),p(1e9,0))],E],
    ['tiny angular tolerance',ray(p(0,0),p(1,0)),[ray(p(0,0),p(1,1e-12))],E],
  ].map(([label,piece,targets,tol])=>({label,piece,targets,tol,expected:C.covered(piece,targets,tol)}));
  const indexInks=[
    [seg(p(-1,0),p(1,0))],[seg(p(-1,0),p(0,0)),seg(p(0,0),p(1,0))],
    [seg(p(-1,E*.9),p(1,E*.9))],[seg(p(-1,E*1.1),p(1,E*1.1))],
    [ray(p(0,0),p(1,0))],[ray(p(0,0),p(3,0))],
    [circle(p(1e12,0),.5)],[circle(p(1e12,0),.5)],
  ];
  const index=new C.ContourIndex();const indexRows=indexInks.map(curves=>{const ink=C.contour(curves);const expected=index.find(ink);index.add(ink);return{curves,expected};});
  const square=[p(-.5,-.5),p(.5,-.5),p(.5,.5),p(-.5,.5)];
  const polygonEdges=vs=>vs.map((a,i)=>seg(a,vs[(i+1)%vs.length]));
  const splitEdges=edges=>edges.flatMap(({a,b},i)=>{const m=p((a.x+b.x)/2,(a.y+b.y)/2);return[source(`s${i}a`,[seg(m,a)]),source(`s${i}b`,[seg(b,m)])];});
  const straightInputs=[
    ['square whole',[source('s1',polygonEdges(square))]],
    ['square split and reversed',splitEdges(polygonEdges(square))],
    ['triangle independent sources',splitEdges(polygonEdges([p(-.6,-.2),p(.5,-.2),p(.1,.7)]))],
    ['shared and overlapping strokes',[source('s1',[seg(p(-1,0),p(0,0))]),source('s2',[seg(p(.3,0),p(-.4,0))]),source('s3',[seg(p(0,0),p(1,0))]),source('s4',[seg(p(0,-1),p(0,1))])]],
    ['two touching squares',[source('left',polygonEdges(square)),source('right',polygonEdges(square.map(q=>p(q.x+1,q.y))))]],
    ['regular star paths',[primitive('s7','star',{cx:0,cy:0,R:.7,rot:.2,n:5,k:2})]],
    ['curves excluded from straight',[primitive('arc','arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.3}),primitive('rose','rose',{cx:0,cy:0,R:.5,rot:.1,n:4})]],
    ['locale provenance ties',['s1','sA','sa','s-a','s_a','s:a','阵','法','中','a😀','a𐀀'].map(id=>source(id,[seg(p(-1,0),p(1,0))]))],
    ['quantized Math.round below half boundary',[source('below-half',[seg(p(.49999999999999994*E,1),p(1,1))]),source('zero',[seg(p(0,2),p(1,2))])]],
    ...[.999999,1,1.000001].map(factor=>[`span seam ${factor}`,[source('s1',[seg(p(0,0),p(.5,0))]),source('s2',[seg(p(.5+E*factor,0),p(1,0))])]]),
  ];
  const straightRows=straightInputs.map(([label,sources])=>{
    const spans=S.straightSpans(sources);const contacts=[p(0,0),p(.5,-.5),p(0,E*.9),p(0,E*1.1)].map(point=>{
      const contacts=S.straightContacts(point,sources,.001);return{point,tol:.001,expected:contacts,supports:[1,2,3,4].map(n=>S.independentSupports(contacts,n))};
    });
    return{label,sources:sources.map(nativeSource),spans,closed:S.closedStraightPaths(spans).map(v=>({ids:v.ids,geom:nativeGeom(v.geom)})),contacts,
      portions:spans.map(span=>({ids:S.spanSources(span),middle_ids:S.spanSources(span,p((span.a.x+span.b.x)/2,(span.a.y+span.b.y)/2),span.b),arms:S.spanArms(span,p((span.a.x+span.b.x)/2,(span.a.y+span.b.y)/2),E)}))};
  });
  const arcSource=(id,start,sweep,steps=8)=>{
    const path=Array.from({length:steps+1},(_,i)=>p(Math.cos(start+sweep*i/steps),Math.sin(start+sweep*i/steps)));
    const s=source(id,path.slice(1).map((b,i)=>seg(path[i],b)));
    s.geom.arc={c:p(0,0),r:1,p0:path[0],p1:path.at(-1),t0:p(0,1),t1:p(0,1),path};return s;
  };
  const a=arcSource('a',-.2,.6,12);const splitArc=a.geom.curves.map((edge,i)=>source(`part${i}`,[edge]));
  const subdividedArc=a.geom.curves.flatMap(({a,b},i)=>{const m=p((a.x+b.x)/2,(a.y+b.y)/2);return[source(`a${i}`,[seg(a,m)]),source(`b${i}`,[seg(m,b)])];});
  const ring=primitive('ring','circle',{cx:0,cy:0,r:1});
  const nested=primitive('nested','sub',{cx:0,cy:0,r:1,rot:0,did:1});
  const reversed=arcSource('reversed',.4,-.6,12);
  const broken=arcSource('broken',-.2,.6,12);broken.geom.curves=broken.geom.curves.filter((_,i)=>i!==6);
  const circularInputs=[
    ['one real circle',[ring]],['equal circles retain source identity',[ring,primitive('other','circle',{cx:0,cy:0,r:1})]],
    ['nested ring separate identity',[ring,nested]],['sampled wrapped arc',[a]],['reversed sampled arc',[reversed]],
    ['split sample edges',splitArc],['subdivided sample chords',subdividedArc],['missing metadata sample',[broken]],
    ['touching arcs',[arcSource('a',0,.3),arcSource('b',.3,.3)]],
    ['small gap retained',[arcSource('a',0,.3),arcSource('b',.3+E*1.1,.3)]],
    ['full sampled circle',Array.from({length:72},(_,i)=>source(`e${i}`,[seg(p(Math.cos(i*TAU/72),Math.sin(i*TAU/72)),p(Math.cos((i+1)*TAU/72),Math.sin((i+1)*TAU/72)))]))],
    ['polygon chords are not arcs',[source('poly',polygonEdges(square))]],
    ['generated id collision',[primitive('circular:0','circle',{cx:0,cy:0,r:.7})]],
    ['actual positive arc',[primitive('actual','arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.3})]],
    ['actual negative arc',[primitive('actual','arc',{x1:-.5,y1:0,x2:.5,y2:0,h:-.3})]],
  ];
  const circularRows=circularInputs.map(([label,sources])=>{
    const aliases=new Map(sources.map(s=>[s.id,[s.id,`alias:${s.id}`]]));
    const paths=A.circularPaths({active:sources,aliases});
    const queries=paths.flatMap((arc,index)=>[
      {index,center:arc.c,p:arc.p0,q:arc.p1,tol:E},
      {index,center:arc.c,p:p(arc.c.x+arc.r,arc.c.y),q:p(arc.c.x,arc.c.y+arc.r),tol:.001},
      {index,center:p(arc.c.x+.01,arc.c.y),p:arc.p0,q:arc.p1,tol:E},
    ].map(q=>({...q,expected:A.coversCircularArc(arc,q.center,q.p,q.q,q.tol)})));
    return{label,sources:sources.map(nativeSource),aliases:Object.fromEntries(aliases),
      expected:paths.map(({sourceIds,...path})=>({...path,source_ids:sourceIds})),queries};
  });
  const fixture={oracle:'actual TypeScript contour/straight/circular modules',
    source_commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),
    node_icu:process.versions.icu,collator:new Intl.Collator().resolvedOptions(),
    source_sha256:Object.fromEntries(sourceFiles.map(path=>[path,createHash('sha256').update(readFileSync(root+path)).digest('hex')])),
    contour:contourRows,coverage:coverageRows,index:indexRows,straight:straightRows,circular:circularRows};
  writeFileSync(new URL('contour_vectors.json',import.meta.url),JSON.stringify(fixture)+'\n');
  console.log(`Wrote ${contourRows.length} contour, ${coverageRows.length} coverage, ${indexRows.length} index, ${straightRows.length} straight and ${circularRows.length} circular oracle cases`);
}finally{await server.close();}
