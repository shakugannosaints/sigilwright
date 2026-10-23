// Actual TypeScript Features oracle. Run from repository root.
import {createServer} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
const root=fileURLToPath(new URL('../../../../',import.meta.url));
const server=await createServer({root,configFile:false,appType:'custom',optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,hmr:false}});
const encode=v=>typeof v==='number'&&!Number.isFinite(v)?String(v):Array.isArray(v)?v.map(encode):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,encode(x)])):v;
try{
  for(const file of ['shapes','lines','curves','itri','sub'])await server.ssrLoadModule(`/src/content/primitives/${file}.ts`);
  const F=await server.ssrLoadModule('/src/core/sigil/features.ts');
  const {boundaryIndex}=await server.ssrLoadModule('/src/core/geometry/entities.ts');
  const {R}=await server.ssrLoadModule('/src/core/registry/index.ts');
  const shapes=[];
  const make=(prim,p,extra={})=>({prim,p,...extra});
  const tri=(R=.5,cx=0,cy=0,rot=Math.PI/2)=>make('tri',{cx,cy,R,rot});
  const circle=(r=.5,cx=0,cy=0)=>make('circle',{cx,cy,r});
  const seg=(x1,y1,x2,y2)=>make('segment',{x1,y1,x2,y2});
  shapes.push([], [tri()], [tri(.119999998)], [tri(.119999999)], [tri(1)], [tri(1.002)], [tri(1.003)],
    [circle(1)],[circle(.999)],[circle(1,.0005,0)],[circle(.4),circle(.4)],[tri(),tri()],
    [make('circle',{cx:0,cy:0,r:.5},{guide:true}),tri()],
    [tri(.5,.3,.2)], [tri(.6),circle(.6)], [tri(.6),circle(.3)],
    [seg(-1,0,1,0),seg(0,-1,0,1)], [seg(-1,0,1,0),seg(1,0,-1,0)],
    [seg(-1,0,0,0),seg(0,0,1,0),seg(0,-1,0,1)],
    [seg(-1,0,1,0),seg(-1,1e-5,1,1e-5)],
    [make('ray',{x:0,y:0,a:0}),make('ray',{x:0,y:0,a:Math.PI/2})],
    [make('ray',{x:1,y:0,a:Math.PI}),circle(.5)],
    [make('ray',{x:1.01,y:0,a:Math.PI})],
    [make('arc',{x1:-.5,y1:0,x2:.5,y2:0,h:.5}),make('arc',{x1:-.5,y1:0,x2:.5,y2:0,h:-.5})],
    [make('arc',{x1:-.5,y1:0,x2:.5,y2:0,h:1e-10}),circle(.3)],
    [make('rose',{cx:0,cy:0,R:.7,rot:.3,n:6}),circle(.4)],
    [make('cycloid',{cx:0,cy:0,R:.6,rot:.4,n:5}),tri(.3)],
    [make('spiral',{cx:0,cy:0,R:.8,rot:.2,q:6,w:-1}),circle(.5)],
    [make('itri',{ax:0,ay:.5,rot:-Math.PI/2,h:.7,w:.3}),circle(.5)],
    [make('star',{cx:0,cy:0,R:.7,rot:.1,n:5,k:2}),circle(.3)]);
  const g=R.primitives.must('tri').geom(tri(.6).p);
  const sides=g.curves.map(c=>seg(c.a.x,c.a.y,c.b.x,c.b.y));
  shapes.push(sides,[tri(.6),...sides], [tri(.6),...sides,seg(0,-.3,.7,.3)],
    [...sides,seg(.7,.3,0,-.3)], [tri(.6),...sides.map(s=>({...s,p:{x1:s.p.x2,y1:s.p.y2,x2:s.p.x1,y2:s.p.y1}}))]);
  const arc=(a,b,h)=>make('arc',{x1:a[0],y1:a[1],x2:b[0],y2:b[1],h});
  const h=-(1-Math.SQRT1_2);
  shapes.push([arc([1,0],[0,1],h),arc([0,1],[-1,0],h),arc([-1,0],[0,-1],h),arc([0,-1],[1,0],h)]);
  let seed=0xFEA710;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  for(let n=0;n<20;n++){
    const ss=[];
    for(let i=0;i<7;i++){
      const cx=(random()-.5)*1.2,cy=(random()-.5)*1.2;
      ss.push(i%3===0?circle(.1+random()*.4,cx,cy):i%3===1?tri(.1+random()*.4,cx,cy,random()*Math.PI):seg(cx,cy,(random()-.5)*1.7,(random()-.5)*1.7));
    }
    shapes.push(ss);
  }
  const rows=[];
  const specs=shapes.map(shapes=>({shapes,sub:null}));
  const sub=(did,rot=0,w=1)=>make('sub',{cx:0,cy:0,r:.4,rot,did,...(w===-1?{w:-1}:{})});
  const info={'1':{load:2,sym:3},'2':{load:4,sym:3}};
  specs.push({shapes:[sub(1),sub(1,2*Math.PI/3)],sub:info},
    {shapes:[sub(1),sub(2)],sub:info},{shapes:[sub(1),sub(1,0,-1)],sub:info},
    {shapes:[sub(99),sub(99)],sub:info},{shapes:[sub(99),sub(99,.4)],sub:info});
  for(const [index,spec]of specs.entries())for(const tol of [.001,.01,1e-6,0]){
    const ss=spec.shapes;
    const doc={shapes:ss.map((s,i)=>({...s,id:`s${i+1}`,seq:i+1})),nextSeq:ss.length+1};
    const precision=index%5===0?.03:.12;
    const ctx=spec.sub?{precision,ruleState:()=> 'mastered',localSubLoad:true,
      subLoad:did=>spec.sub[did]?.load??0,
      sub:did=>spec.sub[did]?{...spec.sub[did],output:{},total:0}:undefined}:{precision};
    const f=F.buildFeatures(doc,ctx,tol),boundaries=boundaryIndex(f);
    const queries=[{p:{x:0,y:0},exceptId:'missing'},{p:{x:1,y:0},exceptId:'missing'},
      ...doc.shapes.flatMap(s=>[{p:{x:0,y:0},exceptId:s.id},...(f.byId.get(s.id)?.geom.anchorPoints??[]).map(p=>({p,exceptId:s.id}))])];
    const expected={shapes:f.shapes.map(s=>({id:s.id,seq:s.seq,prim:s.prim,family:s.family,load:s.load,weight:s.weight,active:s.active,...(s.reason?{reason:s.reason}:{})})),
      active:f.active.map(s=>s.id),circles:f.circles,points:f.points,
      aliases:[...f.aliases],src:[...f.src.keys()],paint:[...f.paint.keys()],byId:[...f.byId.keys()],
      anchors:F.anchoredShapes(f).map(s=>s.id),support:queries.map(q=>F.onAnyCurve(q.p,f,q.exceptId)),
      boundaryIds:boundaries.outlines.map(e=>({id:e.id,sourceIds:e.sourceIds,directIds:e.directIds})),
      geometry:f.geometry?{order:f.geometry.order,axis:f.geometry.axis??null}:null};
    rows.push({label:`${spec.sub?'resolved-sub':'ordinary'}${index} tol=${tol}`,doc,precision,tol,queries,expected,
      ...(spec.sub?{sub:spec.sub,resolvedLoads:doc.shapes.map(s=>({p:s.p,load:f.byId.get(s.id).load}))}:{})});
  }
  const sourceFiles=['src/core/sigil/features.ts','src/core/math/vec.ts','src/core/geometry/intersect.ts'];
  const fixture={source_sha256:Object.fromEntries(sourceFiles.map(p=>[p,createHash('sha256').update(readFileSync(new URL('../../../../'+p,import.meta.url))).digest('hex')])),rows};
  writeFileSync(new URL('features_vectors.json',import.meta.url),JSON.stringify(encode(fixture))+'\n');
  console.log(`Wrote ${rows.length} actual TypeScript feature graphs`);
}finally{await server.close();}
