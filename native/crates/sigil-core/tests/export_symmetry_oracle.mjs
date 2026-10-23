// From repository root: node native/crates/sigil-core/tests/export_symmetry_oracle.mjs
import {createServer} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const files=['src/core/sigil/symmetry-geometry.ts','src/core/sigil/symmetry.ts','src/core/sigil/xf.ts',
 'src/core/geometry/contour.ts','src/core/geometry/straight.ts','src/core/geometry/circular.ts','src/core/geometry/facts.ts'];
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true},server:{middlewareMode:true,hmr:false}});
try{
 for(const name of ['shapes','lines','curves','itri','sub'])await server.ssrLoadModule(`/src/content/primitives/${name}.ts`);
 const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
 const S=await server.ssrLoadModule('/src/core/sigil/symmetry-geometry.ts');
 const plain=await server.ssrLoadModule('/src/core/sigil/symmetry.ts');
 const {xfRotate,xfReflect}=await server.ssrLoadModule('/src/core/sigil/xf.ts');
 const TAU=Math.PI*2;let sequence=0;
 const shape=(prim,p)=>({id:`s${++sequence}`,seq:sequence,prim,p});
 const circle=(cx=0,cy=0,r=.3)=>shape('circle',{cx,cy,r});
 const tri=(rot=0)=>shape('tri',{cx:0,cy:0,R:.7,rot});
 const sub=(did,cx=0,cy=0,r=.4,rot=0,w=1)=>shape('sub',{did,cx,cy,r,rot,...w===-1?{w}:{}});
 const doc=shapes=>({shapes});
 const spec=(shapes,children={})=>({shapes,children});
 const view=g=>({order:g.order,axis:g.axis??null,opaque:g.opaque??null,shapes:g.shapes.map(s=>({prim:s.prim,p:s.p,outline:s.outline??null,child:s.child?view(s.child):null}))});
 const build=description=>{
   const resolved=new Map();const context={sub:did=>{
     const entry=description.children?.[did];if(!entry)return null;
     if(entry.body){if(!resolved.has(did))resolved.set(did,build(entry.body));const geometry=resolved.get(did);return{sym:geometry.order,geometry};}
     return{sym:entry.sym===null?Infinity:entry.sym};
   }};
   return S.symmetryGeometryUncached(description.shapes,context);
 };
 const child=spec([tri(.13)]);const childMirror=spec([shape('spiral',{cx:0,cy:0,R:.7,rot:.2,q:4,w:1})]);
 const children={1:{body:child},2:{body:child},3:{body:childMirror},4:{sym:3},5:{sym:null}};
 const nCircle=n=>Array.from({length:n},(_,i)=>circle(.55*Math.cos(i*TAU/n),.55*Math.sin(i*TAU/n),.08));
 const square=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
 const splitSquare=square.flatMap((p,i)=>{const q=square[(i+1)%4],m=[(p[0]+q[0])/2,(p[1]+q[1])/2];
   return [shape('segment',{x1:m[0],y1:m[1],x2:p[0],y2:p[1]}),shape('segment',{x1:q[0],y1:q[1],x2:m[0],y2:m[1]})];});
 const arc=shape('arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.5});
 const arcBack=shape('arc',{x1:.5,y1:0,x2:-.5,y2:0,h:.5});
 const variants=[
  ['empty',spec([])],['triangle',spec([tri(.2)])],['one concentric circle',spec([circle()])],
  ['circle continuous tolerance exact',spec([circle(.001,0)])],['circle beyond continuity diameter',spec([circle(.001000001,0)])],
  ['offset circle',spec([circle(.3,0)])],['thirteen off-center orbit',spec(nCircle(13))],
  ['triangle duplicates',spec([tri(),tri(TAU/3),tri(0)])],
  ['square native',spec([shape('square',{cx:0,cy:0,R:Math.SQRT1_2,rot:Math.PI/4})])],
  ['square split reversed',spec(splitSquare)],
  ['unresolved reference',spec([sub(99)])],['resolved centered triangle child',spec([sub(1)],children)],
  ['aliased child bodies',spec([sub(1,-.4,0),sub(2,.4,0)],children)],
  ['opaque legacy order',spec([sub(4)],children)],['opaque legacy continuous order',spec([sub(5)],children)],
  ['mirrored chiral child',spec([sub(3,-.4,0,.3,0,1),sub(3,.4,0,.3,0,-1)],children)],
  ['wrapped circular arc',spec([arc])],['two arcs assembled circle',spec([arc,arcBack])],
  ['late asymmetric ray with repeated child',spec([...Array.from({length:8},(_,i)=>sub(1,.6*Math.cos(i*TAU/8),.6*Math.sin(i*TAU/8),.2,i*TAU/8)),shape('ray',{x:.05,y:.02,a:.37})],children)],
 ];
 let deep=spec([sub(99),tri()]);
 for(let i=0;i<4;i++)deep=spec([sub(1,0,0,.45,.1),sub(1,.3,0,.2,.3)],{1:{body:deep}});
 variants.push(['finite repeated-child DAG with unresolved terminal',deep]);
 const bodies=variants.map(([label,description])=>{
   const body=build(description);
   const matches=[0,TAU/2,TAU/3,TAU/4,TAU,TAU+1e-8].flatMap(angle=>[false,true].map(mirror=>({angle,mirror,tol:.002,expected:S.geometryMatches(body,body,angle,mirror,.002)})));
   return{label,spec:description,expected:view(body),axes:S.geometryReflectionAxes(body),matches,
     standalone:{cap:16,order:plain.rotationalOrder(description.shapes,16),axis:plain.mirrorAxis(description.shapes)??null}};
 });
 const pairSpecs=[
  ['duplicate target cannot satisfy two sources',spec([circle(.1,0,.1),circle(.1025,0,.1)]),spec([circle(.101,0,.1),circle(-.5,0,.1)])],
  ['split and native square equivalent',variants.find(v=>v[0]==='square native')[1],spec(splitSquare)],
  ['reference aliases full turn',spec([sub(1)],children),spec([sub(2,0,0,.4,TAU/3)],children)],
  ['unresolved identities cannot manufacture child matches',spec([sub(99)]),spec([sub(99)])],
  ['opaque identities remain separate',spec([sub(4)],{4:{sym:3}}),spec([sub(6)],{6:{sym:3}})],
 ];
 const pairs=pairSpecs.map(([label,a,b])=>{const x=build(a),y=build(b);return{label,a,b,queries:[0,Math.PI,TAU/3].flatMap(angle=>[false,true].map(mirror=>({angle,mirror,tol:.002,expected:S.geometryMatches(x,y,angle,mirror,.002)})))};});
 const params=[
  ['circle',{cx:.1,cy:-.2,r:.4}],['tri',{cx:.1,cy:-.2,R:.4,rot:.3}],['square',{cx:0,cy:0,R:.5,rot:.2}],
  ['pent',{cx:0,cy:0,R:.5,rot:.2}],['hex',{cx:0,cy:0,R:.5,rot:.2}],['star',{cx:0,cy:0,R:.5,rot:.2,n:7,k:3}],
  ['rose',{cx:0,cy:0,R:.5,rot:.2,n:6}],['cycloid',{cx:0,cy:0,R:.5,rot:.2,n:5}],['spiral',{cx:0,cy:0,R:.5,rot:.2,q:4,w:1}],
  ['itri',{ax:0,ay:.4,h:.6,w:.3,rot:-1}],['segment',{x1:-.4,y1:0,x2:.5,y2:.1}],['arc',{x1:-.4,y1:0,x2:.5,y2:.1,h:.3}],
  ['ray',{x:.2,y:.3,a:.4}],['sub',{cx:0,cy:0,r:.4,rot:.2,did:1}],
 ];
 const equalities=params.flatMap(([prim,a])=>{
  const def=R.primitives.must(prim);const transforms=[{...a},def.transform(a,xfRotate(TAU)),def.transform(a,xfReflect(.31)),...Object.keys(a).map(k=>({...a,[k]:a[k]+.002}))];
  return transforms.flatMap((b,i)=>[.001,.002,.004].map(tol=>({label:`${prim} variant${i} tol${tol}`,prim,a,b,tol,expected:def.same(a,b,tol)})));
 });
 const subTests=[];
 const ctx={sub:did=>children[did]?.body?{geometry:build(children[did].body),sym:3}:children[did]?{sym:children[did].sym===null?Infinity:children[did].sym}:null};
 const seeds=[sub(1).p,sub(2,0,0,.4,TAU/3).p,sub(4,0,0,.4,TAU/3).p,sub(99).p,sub(99,0,0,.4,TAU/3).p,sub(3,0,0,.4,0,-1).p];
 for(let i=0;i<seeds.length;i++)for(let j=0;j<seeds.length;j++)subTests.push({a:seeds[i],b:seeds[j],tol:.002,expected:S.sameSubGeometry(seeds[i],seeds[j],ctx,.002)});
 const orbitShapes=Array.from({length:6},(_,i)=>sub(1,.6*Math.cos(i*TAU/6),.6*Math.sin(i*TAU/6),.2,i*TAU/6));
 const orbit={seed:orbitShapes[0],shapes:orbitShapes,children,n:6,tol:.002,expected:S.subOrbitMembers(orbitShapes[0],orbitShapes,ctx,6,.002)};
 writeFileSync(new URL('symmetry_vectors.json',import.meta.url),JSON.stringify({oracle:'actual TS recursive symmetry and primitive.same',
   source_sha256:Object.fromEntries(files.map(path=>[path,createHash('sha256').update(readFileSync(root+path)).digest('hex')])),
   source_commit:execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim(),bodies,pairs,equalities,children,subTests,orbit})+'\n');
 console.log(`Wrote ${bodies.length} symmetry bodies,${pairs.length} pairs,${equalities.length} primitive predicates,${subTests.length} sub matches and orbit`);
}finally{await server.close();}
