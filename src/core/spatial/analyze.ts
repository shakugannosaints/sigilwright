import { spatialCapabilities, spatialPermissionIssues, hasSpatialAbility } from './permissions'
import { analyze } from '../sigil/analyze'
import { emptyDoc, ELEMENTS, type AnalyzeContext, type ElementId, type SigilAnalysis, type SigilDoc } from '../sigil/types'
import { secondaryOf, ternaryOf } from '../elements'
import { allocateConfluences,type ConfluenceGroup } from './confluence'
import { closedCircle, circleGeometryKey, relateClosedCurves, stableCurveTree, type ClosedCurveRelation } from './topology'
import { spatialDualities } from './duality'
import { resolveSpatial } from './ops'
import { SOLID_ELEMENTS, recognizeSolid, solidGeometry,edgeSolids } from './solids'
import { CONTACT_EPS, add3, center3, circlePoints, circleContacts, circleMaxDistance, segmentCircle, cross3, dist3, dot3, len3, pointKey, rotate3, scale3, segmentContact, spherePlane, sphereSphere, sub3, threeSpheres, transform3, unit3, v3 } from './math'
import { isSpatial, type SpatialConfluenceProof, type SpatialCore, type SpatialFusion, type SpatialIssue, type SpatialObject, type SpatialPath, type SpatialResult, type SpatialSigilDoc, type V3 } from './types'

export interface SpatialResolver {
  /** Trusted production instances, not document references and not an editing licence. */
  deployments?: { id:string; doc:SpatialSigilDoc; pose:SpatialObject['p']; support?:boolean }[]
  sourceFactor?(ids:string[]):number
  owner?:object
  document(did:number):SigilDoc|undefined
  planar(did:number):SigilAnalysis|undefined
  ready?(did:number):boolean
  key:string
  planarKey?(did:number):string
  planarDepth?:number
}
const MAX_OBJECTS=2048,MAX_PATH_POINTS=131072,MAX_CANDIDATES=100000,MAX_DEPTH=3
const cache=new WeakMap<SpatialSigilDoc,{key:string;owner?:object;result:SigilAnalysis}>()
interface PlanarGeometry {paths:SpatialPath[];circles:{id:string;c:V3;r:number;n:V3}[];cores:SpatialCore[];complete:boolean;weight:number}
const planarCaches=new WeakMap<object,Map<SigilDoc,{key:string;geometry:PlanarGeometry}>>()
/** Cache the local finite expansion, independent of each instance's pose. */
function localPlanarGeometry(did:number,root:SigilDoc,resolver:SpatialResolver):PlanarGeometry {
  const owner=resolver.owner??root,key=`${resolver.planarKey?.(did)??resolver.key}|${resolver.planarDepth??10}`
  const cache=planarCaches.get(owner)??new Map<SigilDoc,{key:string;geometry:PlanarGeometry}>(),old=cache.get(root)
  if(old?.key===key){cache.delete(root);cache.set(root,old);return old.geometry}
  const paths:SpatialPath[]=[],circles:PlanarGeometry['circles']=[],cores:SpatialCore[]=[]
  let complete=true,points=0
  const pathSeen=new Set<string>()
  const path=(p:SpatialPath)=>{const key=geometryKey(p.points);if(pathSeen.has(key))return;points+=p.points.length;if(points>MAX_PATH_POINTS){complete=false;return}pathSeen.add(key);paths.push(p)}
  const expand=(id:number,place:(p:V3)=>V3,size:number,depth:number,prefix:string)=>{
    const analysis=resolver.planar(id)
    if(!analysis)return
    for(const active of analysis.features.active) {
      if(!complete)return
      if(active.prim==='sub')continue
      for(const [i,c]of active.geom.curves.entries()) {
        const pathId=`${prefix}/${active.id}/${i}`
        if(c.t==='circle'){
          const c0=place(v3(c.c.x,c.c.y,0)),normal=unit3(sub3(place(v3(c.c.x,c.c.y,1)),c0)),radius=c.r*size
          circles.push({id:pathId,c:c0,r:radius,n:normal});path({id:pathId,ids:[],points:circlePoints({c:c0,r:radius,n:normal}),closed:true})
        }else{const ps=c.t==='seg'?[v3(c.a.x,c.a.y,0),v3(c.b.x,c.b.y,0)]:[v3(c.o.x,c.o.y,0),v3(c.o.x+c.d.x*2,c.o.y+c.d.y*2,0)];path({id:pathId,ids:[],points:ps.map(place)})}
      }
    }
    for(const c of analysis.cores)if(c.core.kind!=='sub'&&c.value>0)cores.push({id:`${prefix}/${c.core.id}`,objectIds:[],element:c.core.element,center:place(v3(c.core.center.x,c.core.center.y,0)),vertices:c.core.vertices.map(p=>place(v3(p.x,p.y,0))),radius:c.core.circumR*size,value:c.value*size*size})
    if(depth>=(resolver.planarDepth??10))return
    for(const active of analysis.features.active.filter(s=>s.prim==='sub')) {
      if(!complete)return
      const shape=analysis.features.src.get(active.id)
      if(!shape||!(shape.p.r>0))continue
      const next=(p:V3)=>place(add3(v3(shape.p.cx,shape.p.cy,0),scale3(rotate3(p,{rz:shape.p.rot??0}),shape.p.r)))
      expand(shape.p.did,next,size*shape.p.r,depth+1,`${prefix}/${shape.id}`)
    }
  }
  expand(did,p=>p,1,0,'')
  const geometry={paths,circles,cores,complete,weight:points+cores.reduce((n,c)=>n+c.vertices.length+8,0)}
  if(complete&&geometry.weight<=131072){cache.delete(root);cache.set(root,{key,geometry});while(cache.size>8||[...cache.values()].reduce((n,x)=>n+x.geometry.weight,0)>262144)cache.delete(cache.keys().next().value!);planarCaches.set(owner,cache)}
  return geometry
}
const solidBase:Record<keyof typeof SOLID_ELEMENTS,number>={tetrahedron:.1,cube:.08,octahedron:.1,icosahedron:.06,dodecahedron:.03}
const solidTune:Record<keyof typeof SOLID_ELEMENTS,string>={tetrahedron:'core.tri.base',cube:'core.square.base',octahedron:'core.spokes.base',icosahedron:'core.hex.base',dodecahedron:'core.pent.base'}
const vectorParams=(p:Record<string,number>,prefix:string)=>v3(p[`${prefix}x`]??0,p[`${prefix}y`]??0,p[`${prefix}z`]??0)
const geometryKey=(ps:V3[])=>ps.map(pointKey).sort().join(';')
const sphereKey=(c:V3,r:number)=>`${pointKey(c)}:${Math.round(r/CONTACT_EPS)}`
const stageOf=(o:SpatialObject)=>o.kind==='sphere'||o.kind==='circle'?2:o.kind==='solid'?4:o.kind==='reference'?6:1

/** Bounds and line-plane invariants only reject candidates; exact contacts still use double precision geometry. */
function pathPairs(paths:SpatialPath[]):[number,number][] {
  const rows=paths.map((p,i)=>({i,min:v3(Math.min(...p.points.map(q=>q.x)),Math.min(...p.points.map(q=>q.y)),Math.min(...p.points.map(q=>q.z))),
    max:v3(Math.max(...p.points.map(q=>q.x)),Math.max(...p.points.map(q=>q.y)),Math.max(...p.points.map(q=>q.z))),direction:p.points.length===2?sub3(p.points[1],p.points[0]):undefined})).sort((a,b)=>a.min.x-b.min.x)
  const out:[number,number][]=[]
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length&&rows[j].min.x<=rows[i].max.x+CONTACT_EPS;j++) {
    const a=rows[i],b=rows[j]
    if(paths[a.i].ids.some(id=>paths[b.i].ids.includes(id)))continue
    if(!(a.min.y<=b.max.y+CONTACT_EPS&&b.min.y<=a.max.y+CONTACT_EPS&&a.min.z<=b.max.z+CONTACT_EPS&&b.min.z<=a.max.z+CONTACT_EPS))continue
    if(a.direction&&b.direction){const aa=dot3(a.direction,a.direction),bb=dot3(a.direction,b.direction),cc=dot3(b.direction,b.direction)
      if(aa<=CONTACT_EPS**2||cc<=CONTACT_EPS**2||Math.abs(aa*cc-bb*bb)<=CONTACT_EPS**2*aa*cc)continue
      const normal=cross3(a.direction,b.direction)
      if(Math.abs(dot3(sub3(paths[a.i].points[0],paths[b.i].points[0]),normal))>2*CONTACT_EPS*len3(normal))continue}
    out.push([a.i,b.i])
    if(out.length>MAX_CANDIDATES)return out
  }
  return out
}
export function analyzeSpatial(doc:SpatialSigilDoc,ctx:AnalyzeContext,resolver:SpatialResolver):SigilAnalysis {
  const key=resolver.key,old=cache.get(doc);if(old?.key===key&&old.owner===resolver.owner)return old.result
  const start=performance.now(),cap=spatialCapabilities(ctx),level=cap.level,capacity=ctx.dimension?.capacity??64
  const nativeValue=(kind:keyof typeof SOLID_ELEMENTS,r:number)=>3*solidBase[kind]*ctx.tune(solidTune[kind],1)*r**3
  const observations:NonNullable<SigilAnalysis['observations']>=[],lines:SigilAnalysis['lines']=[],unknown:string[]=[],pending:string[]=[]
  const paths:SpatialPath[]=[],spheres:SpatialResult['spheres']=[],shells:SpatialResult['spheres']=[],cores:SpatialCore[]=[],contacts:SpatialResult['contacts']=[],issues:SpatialIssue[]=[],fusions:SpatialFusion[]=[]
  let complete=true,objectCount=0,pointCount=0,candidateCount=0,load=0,contactOverflow=false
  const coreSeen=new Map<string,number>(),sphereSeen=new Set<string>(),pathSeen=new Map<string,number>(),contactSeen=new Set<string>()
  const stack=new Set<number>(),circles:{id:string;c:V3;r:number;n:V3;owner?:string}[]=[],planes:{id:string;o:V3;n:V3}[]=[]
  const issue=(key:string,ids:string[],detail?:string)=>{issues.push({key,ids,detail})}
  const core=(c:SpatialCore)=>{
    if(resolver.deployments){c={...c,value:c.value*(resolver.sourceFactor?.(c.objectIds)??1),deployment:[...new Set(c.objectIds.map(id=>id.split('/')[0]))].sort()[0]}}
    const k=`${c.element}|${geometryKey(c.vertices.length?c.vertices:[c.center])}|${Math.round(c.radius/CONTACT_EPS)}`
    const index=coreSeen.get(k)
    if(index!==undefined){const old=cores[index];cores[index]={...(c.value>old.value?c:old),aliases:[...new Set([old.id,c.id,...old.aliases??[],...c.aliases??[]])],objectIds:[...new Set([...old.objectIds,...c.objectIds])]};return}
    coreSeen.set(k,cores.length);cores.push(c)
  }
  const path=(p:SpatialPath)=>{
    if(!p.points.length)return
    const k=`${p.guide?'g':'p'}:${geometryKey(p.points)}`
    const index=pathSeen.get(k)
    if(index!==undefined){paths[index].ids=[...new Set([...paths[index].ids,...p.ids])];return}
    // Native guides are bounded by MAX_OBJECTS and remain available to the
    // editor. They never participate in production contacts or symmetry.
    if(!p.guide){pointCount+=p.points.length;if(pointCount>MAX_PATH_POINTS){complete=false;return}}
    pathSeen.set(k,paths.length);paths.push(p)
  }
  const contact=(ids:string[],point:V3,kind:'point'|'circle'='point',radius?:number)=>{
    const k=`${[...ids].sort().join('|')}:${pointKey(point)}:${kind}`
    if(contactSeen.has(k))return
    if(contacts.length>=MAX_CANDIDATES){complete=false;if(!contactOverflow)issue('budget',[]);contactOverflow=true;return}
    contactSeen.add(k);contacts.push({ids,point,kind,radius})
  }
  const extraSources=new Map<string,{did:number;scale:number;elements:ElementId[];value:number;owner?:string}>()
  const planarModules:NonNullable<SpatialResult['planarModules']>=[]
  const planar=(did:number,map:(p:V3)=>V3,scale:number,owner:string)=>{
    const root=resolver.document(did),a=resolver.planar(did)
    if(!root||isSpatial(root)||!a||resolver.ready&&!resolver.ready(did)){complete=false;issue('reference',[owner],String(did));return}
    planarModules.push({did,owner,scale,factor:resolver.sourceFactor?.([owner])??1})
    const local=localPlanarGeometry(did,root,resolver)
    if(!local.complete){complete=false;issue('budget',[owner]);return}
    const placedPaths=local.paths.map(p=>({...p,id:owner+p.id,ids:[owner],points:p.points.map(map)}))
    const placedCircles=local.circles.map(c=>{const c0=map(c.c);return {...c,id:owner+c.id,c:c0,r:c.r*scale,n:unit3(sub3(map(add3(c.c,c.n)),c0)),owner}})
    if(placedPaths.some(p=>p.points.some(q=>len3(q)>1+CONTACT_EPS))||placedCircles.some(c=>circleMaxDistance(c)>1+CONTACT_EPS)){complete=false;issue('bounds',[owner]);return}
    for(const p of placedPaths)path(p)
    circles.push(...placedCircles)
    const lifted=local.cores.map(c=>({...c,id:owner+c.id,objectIds:[owner],center:map(c.center),vertices:c.vertices.map(map),radius:c.radius*scale,value:c.value*scale*scale}))
    if(lifted.some(c=>c.vertices.some(p=>len3(p)>1+CONTACT_EPS))){complete=false;issue('bounds',[owner]);return}
    for(const p of a.features.points)contact([owner],map(v3(p.p.x,p.p.y,0)))
    // Preserve the original planar settlement, then distribute it onto its actual spatial core witnesses.
    // Source weights locate the contribution; output comes from the completed parent, not a second child settlement.
    const moduleKey=paths.filter(p=>p.ids.includes(owner)).map(p=>geometryKey(p.points)).sort().join('|')
    for(const element of ELEMENTS) {
      const group=lifted.filter(c=>c.element===element),weight=group.reduce((n,c)=>n+c.value,0),value=a.output[element]*scale*scale
      if(weight>0)for(const c of group)core({...c,value:value*c.value/weight,planar:{did,geometryValue:a.output[element]}})
      else if(value>0){const factor=resolver.sourceFactor?.([owner])??1,key=`${element}:${moduleKey}`,old=extraSources.get(key),amount=value*factor;if(amount>0&&(!old||amount>old.value))extraSources.set(key,{did,scale:scale*Math.sqrt(factor),elements:[element],value:amount,owner:resolver.deployments?owner.split('/')[0]:undefined})}
    }
    load+=a.load*scale*scale
  }
  const visit=(body:SpatialSigilDoc,poses:SpatialObject['p'][],prefix:string,depth:number)=>{
    const world=(p:V3)=>poses.reduceRight((p,pose)=>transform3(p,pose),p)
    const worldScale=poses.reduce((n,p)=>n*(p.scale??1),1)
    const resolved=resolveSpatial(body),permissions=spatialPermissionIssues(body,spatialCapabilities(ctx))
    if(resolved.invalid.length)complete=false
    for(const id of resolved.invalid)issue('binding',[`${prefix}${id}`])
    for(const o of resolved.objects) {
      if(++objectCount>MAX_OBJECTS){complete=false;return}
      const id=`${prefix}${o.id}`,p=o.p,c=world(center3(p)),r=(p.r??0)*worldScale
      if(permissions.has(o.id)){complete=false;issue('permission',[id],permissions.get(o.id));continue}
      if(stageOf(o)>level){complete=false;issue('locked',[id]);continue}
      if(o.guide&&(o.kind==='planar'||o.kind==='reference'))continue
      if(o.kind==='point'){path({id,ids:[id],points:[c],guide:o.guide});continue}
      if(o.kind==='plane') {
        const n=unit3(sub3(world(add3(center3(p),rotate3(v3(0,0,1),p))),c));if(!o.guide)planes.push({id,o:c,n});continue
      }
      if(o.kind==='planar') {
        // Flatten just the reference transform, never its serialized document.
        const pose={...p,scale:p.scale??.25}
        planar(p.did,q=>world(transform3(q,pose)),worldScale*(pose.scale??1),id);continue
      }
      if(o.kind==='reference') {
        const child=resolver.document(p.did)
        if(!child||!isSpatial(child)||stack.has(p.did)||depth>=Math.min(MAX_DEPTH,ctx.dimension?.depth??2)||resolver.ready&&!resolver.ready(p.did)) {
          complete=false;issue('reference',[id],String(p.did));continue
        }
        stack.add(p.did);visit(child,[...poses,p],`${id}/`,depth+1);stack.delete(p.did);continue
      }
      if(o.kind==='sphere') {
        if(!(r>CONTACT_EPS)||len3(c)+r>1+CONTACT_EPS){issue('bounds',[id]);continue}
        if(!o.guide){if(resolver.deployments?.some(d=>d.support&&id.startsWith(d.id+'/')))shells.push({id,c,r,ids:[id]});else{const k=sphereKey(c,r);if(!sphereSeen.has(k)){sphereSeen.add(k);spheres.push({id,c,r,ids:[id]});load+=.5}}}
        continue
      }
      if(o.kind==='circle') {
        const n=unit3(sub3(world(add3(center3(p),rotate3(v3(0,0,1),p))),c)),ps=circlePoints({c,r,n})
        if(circleMaxDistance({c,r,n})>1+CONTACT_EPS||r<=CONTACT_EPS){issue('bounds',[id]);continue}
        path({id,ids:[id],points:ps,closed:true,guide:o.guide});if(!o.guide){circles.push({id,c,r,n});load+=.4}continue
      }
      if(o.kind==='segment') {
        const ps=[world(vectorParams(p,'a')),world(vectorParams(p,'b'))]
        if(ps.some(q=>len3(q)>1+CONTACT_EPS)){issue('bounds',[id]);continue}
        path({id,ids:[id],points:ps,guide:o.guide});if(!o.guide)load+=dist3(ps[0],ps[1]);continue
      }
      if(o.kind==='solid'&&o.solid) {
        const geom=solidGeometry(o.solid),vs=geom.vertices.map(q=>world(add3(center3(p),rotate3(scale3(q,p.r),p))))
        if(vs.some(q=>len3(q)>1+CONTACT_EPS)||r<=CONTACT_EPS){issue('bounds',[id]);continue}
        for(const [i,[a,b]] of geom.edges.entries())path({id:`${id}/e${i}`,ids:[id],points:[vs[a],vs[b]],guide:o.guide})
        if(o.guide)continue
        const recognized=recognizeSolid(vs,geom.edges)
        if(recognized){core({id,objectIds:[id],element:SOLID_ELEMENTS[recognized],center:c,vertices:vs,radius:r,value:nativeValue(recognized,r),solid:recognized});load+=geom.edges.reduce((n,[a,b])=>n+dist3(vs[a],vs[b]),0)}
      }
    }
  }
  if(level>0){if(resolver.deployments)for(const d of resolver.deployments)visit(d.doc,[d.pose],d.id+'/',0);else visit(doc,[],'',0)}else {complete=false;issue('locked',[])}
  if(pointCount>MAX_PATH_POINTS||objectCount>MAX_OBJECTS)issue('budget',[])
  // Independent drawn edge components receive exactly the same regularity tests as shortcut solids.
  if(level>=1) {
    const vertices:V3[]=[],byPoint=new Map<string,number>(),edges:[number,number][]=[],owners=new Map<string,string[]>()
    const index=(p:V3)=>{const key=pointKey(p),old=byPoint.get(key);if(old!==undefined&&dist3(vertices[old],p)<=CONTACT_EPS)return old;const i=vertices.length;vertices.push(p);byPoint.set(key,i);return i}
    for(const p of paths)if(!p.guide&&p.points.length===2){const a=index(p.points[0]),b=index(p.points[1]);if(a===b)continue;edges.push([a,b]);owners.set(a<b?a+','+b:b+','+a,p.ids)}
    const result=edgeSolids(vertices,edges,Math.max(0,MAX_CANDIDATES-candidateCount));candidateCount+=result.work
    if(!result.complete){complete=false;issue('budget',[])}
    for(const solid of result.solids){const vs=solid.vertices.map(i=>vertices[i]),c=scale3(vs.reduce(add3,v3()),1/vs.length),r=dist3(vs[0],c),ids=[...new Set(solid.edges.flatMap(([a,b])=>owners.get(a<b?a+','+b:b+','+a)??[]))],kind=solid.kind
      if(hasSpatialAbility(cap,'solid.'+kind))core({id:'manual:'+geometryKey(vs),objectIds:ids,element:SOLID_ELEMENTS[kind],center:c,vertices:vs,radius:r,value:nativeValue(kind,r),solid:kind})
      else observations.push({rule:'core.space.'+kind,highlight:ids})
    }
  }
  const circleIds=new Set(circles.map(c=>c.id))
  const live=paths.filter(p=>!p.guide&&p.points.length>1&&!circleIds.has(p.id)),pairs=pathPairs(live)
  for(const [ai,bi] of pairs) {
    const a=live[ai],b=live[bi];if(a.ids.some(id=>b.ids.includes(id)))continue
    for(let i=1;i<a.points.length;i++)for(let j=1;j<b.points.length;j++) {
      if(++candidateCount>MAX_CANDIDATES){complete=false;break}
      const q=segmentContact(a.points[i-1],a.points[i],b.points[j-1],b.points[j]);if(q)contact([...a.ids,...b.ids],q)
    }
    if(!complete)break
  }
  const neighbors=spheres.map(()=>new Set<number>())
  circlePairs:for(let i=0;i<circles.length;i++)for(let j=i+1;j<circles.length;j++) {
    const a=circles[i],b=circles[j],d=dist3(a.c,b.c)
    if(a.owner&&a.owner===b.owner||d>a.r+b.r+CONTACT_EPS||d<Math.abs(a.r-b.r)-CONTACT_EPS)continue
    if(len3(cross3(unit3(a.n),unit3(b.n)))<=CONTACT_EPS&&(d<=CONTACT_EPS||Math.abs(dot3(sub3(b.c,a.c),unit3(a.n)))>CONTACT_EPS))continue
    if(++candidateCount>MAX_CANDIDATES){complete=false;break circlePairs}
    for(const p of circleContacts(circles[i],circles[j]))contact([circles[i].id,circles[j].id],p)
  }
  circleLines:for(const circle of circles)for(const line of live)for(let i=1;i<line.points.length;i++) {
    if(circle.owner&&line.ids.includes(circle.owner))continue
    const a=line.points[i-1],b=line.points[i]
    if(['x','y','z'].some(axis=>{const k=axis as keyof V3;return Math.min(a[k],b[k])>circle.c[k]+circle.r+CONTACT_EPS||Math.max(a[k],b[k])<circle.c[k]-circle.r-CONTACT_EPS}))continue
    const normal=unit3(circle.n)
    if(Math.abs(dot3(sub3(b,a),normal))<=CONTACT_EPS&&Math.abs(dot3(sub3(a,circle.c),normal))>CONTACT_EPS)continue
    if(Math.max(dist3(a,circle.c),dist3(b,circle.c))<circle.r-CONTACT_EPS)continue
    if(++candidateCount>MAX_CANDIDATES){complete=false;break circleLines}
    for(const p of segmentCircle(a,b,circle))contact([...line.ids,circle.id],p)
  }
  const sphereOrder=spheres.map((s,i)=>({s,i})).sort((a,b)=>a.s.c.x-a.s.r-(b.s.c.x-b.s.r))
  spherePairs:for(let x=0;x<sphereOrder.length;x++)for(let y=x+1;y<sphereOrder.length&&sphereOrder[y].s.c.x-sphereOrder[y].s.r<=sphereOrder[x].s.c.x+sphereOrder[x].s.r;y++) {
    const i=sphereOrder[x].i,j=sphereOrder[y].i
    const a=spheres[i],b=spheres[j],circle=sphereSphere(a.c,a.r,b.c,b.r);if(!circle)continue
    if(++candidateCount>MAX_CANDIDATES){complete=false;break spherePairs}
    neighbors[i].add(j);neighbors[j].add(i);contact([a.id,b.id],circle.c,'circle',circle.r)
  }
  spherePlanes:for(const s of spheres)for(const p of planes){const c=spherePlane(s.c,s.r,p.o,p.n);if(!c)continue;if(++candidateCount>MAX_CANDIDATES){complete=false;break spherePlanes}contact([s.id,p.id],c.c,'circle',c.r)}
  sphereCircles:for(const s of spheres)for(const c of circles) {
    // A coincident sphere/plane section is centered at the projection of the
    // sphere center and cannot be larger than that sphere. Reject distant
    // circles before spending the exact-relation budget.
    if(c.r>s.r+CONTACT_EPS||dist3(s.c,c.c)>s.r+CONTACT_EPS)continue
    const d=Math.abs(dot3(sub3(s.c,c.c),c.n))
    const radius=Math.sqrt(Math.max(0,s.r*s.r-d*d))
    if(d<s.r&&dist3(sub3(s.c,scale3(c.n,dot3(sub3(s.c,c.c),c.n))),c.c)<=CONTACT_EPS&&Math.abs(radius-c.r)<=CONTACT_EPS){
      if(++candidateCount>MAX_CANDIDATES){complete=false;break sphereCircles}
      contact([s.id,c.id],c.c,'circle',c.r)
    }
  }
  const owns=(s:SpatialResult['spheres'][number],c:SpatialCore)=>c.vertices.length?c.vertices.every(p=>dist3(p,s.c)<=s.r+CONTACT_EPS):dist3(c.center,s.c)+c.radius<=s.r+CONTACT_EPS
  const eligible=spheres.map(s=>cores.filter(c=>c.value>0&&Math.abs(c.center.x-s.c.x)<=s.r&&owns(s,c)))
  const structure=(id:string,ids:string[],mul:number)=>{
    const state=ctx.ruleState(id),active=state==='mastered'
    if(state==='unknown')unknown.push(id);else if(!active)pending.push(id)
    const old=lines.find(l=>l.rule===id)
    if(old){old.count=(old.count??0)+1;old.highlight=[...new Set([...old.highlight,...ids])]}else lines.push({rule:id,phase:'structure',state,active,mul,count:1,highlight:ids,points:[]})
    return active?mul:1
  }
  for(const c of cores) {
    const circum=spheres.find(s=>c.vertices.length&&c.vertices.every(p=>Math.abs(dist3(p,s.c)-s.r)<=CONTACT_EPS))
    if(circum)c.value*=structure('st.space.circumsphere',[...c.objectIds,circum.id],5*ctx.tune('st.circum.mul',1))
    const inner=c.solid&&spheres.find(s=>dist3(s.c,c.center)<=CONTACT_EPS&&Math.abs(s.r-c.radius*solidGeometry(c.solid!).inradius)<=CONTACT_EPS)
    if(inner)c.value*=structure('st.space.insphere',[...c.objectIds,inner.id],ctx.tune('st.incircle.mul',1.5))
  }
  const dualityResult=spatialDualities(cores.filter(c=>c.value>0),Math.max(0,MAX_CANDIDATES-candidateCount));candidateCount+=dualityResult.work
  if(!dualityResult.complete){complete=false;issue('budget',[])}
  for(const pair of dualityResult.pairs){
    observations.push({rule:'st.space.duality',highlight:pair.ids})
    const mul=structure('st.space.duality',pair.ids,1.25)
    for(const id of [pair.inner,pair.outer])cores.find(c=>c.id===id)!.value*=mul
  }
  const groups:ConfluenceGroup[]=[],curveRelations:ClosedCurveRelation[]=[]
  let groupWeight=0
  const addGroups=(ss:SpatialResult['spheres'],sourceSets:SpatialCore[][],points:V3[],angle:number,proof:SpatialConfluenceProof={route:'geometric'})=>{
    const buckets=sourceSets.map(xs=>ELEMENTS.flatMap(e=>{const members=xs.filter(c=>c.element===e).map(c=>c.id);return members.length?[{element:e,members}]:[]}))
    const sets:string[][]=[],elements:ElementId[]=[];let matched=false
    const visit=(i:number)=>{
      if(!complete)return
      if(i===buckets.length){const product=i===2?secondaryOf(elements[0],elements[1]):ternaryOf(elements);if(!product)return;matched=true
        const extended=product==='fireWind'||product==='earthWater',rule=i===3?'st.space.ternary':extended?'st.space.binaryComplete':'st.space.binary'
        if(proof.route==='linked')observations.push({rule:'st.space.link',highlight:[...ss.map(s=>s.id),...proof.rings??[]]})
        observations.push({rule,highlight:ss.map(s=>s.id)})
        if(i===3&&level<5||extended&&level<3||ctx.ruleState(rule)!=='mastered'||proof.route==='linked'&&ctx.ruleState('st.space.link')!=='mastered')return
        groupWeight+=sets.reduce((n,xs)=>n+xs.length,0);if(groupWeight>100000||groups.length>=4096){complete=false;return}
        groups.push({product,spheres:ss.map(s=>s.id),points,angle,...proof,sourceSets:[...sets],key:product+':'+(proof.route??'geometric')+':'+ss.map(s=>sphereKey(s.c,s.r)).sort().join('|')+':'+(proof.rings??[]).map(id=>circleGeometryKey(circles.find(c=>c.id===id)!)).sort().join('|')});return}
      for(const bucket of buckets[i])if(!elements.includes(bucket.element)){sets.push(bucket.members);elements.push(bucket.element);visit(i+1);sets.pop();elements.pop()}
    }
    visit(0)
    if(!matched)issue(sourceSets.some(xs=>!xs.length)?'sources':'elements',ss.map(s=>s.id))
  }
  const sourcesFor=(indices:number[])=>indices.map(i=>eligible[i].filter(c=>indices.every(j=>i===j||dist3(c.center,spheres[j].c)>spheres[j].r+CONTACT_EPS)))
  // No geometric or linked reaction can use an empty class, repeated element,
  // or source whose center belongs to another participating domain.
  const canFuse=(sets:SpatialCore[][])=>{
    const es=sets.map(xs=>[...new Set(xs.map(c=>c.element))])
    return es[0].some(a=>es[1].some(b=>es.length===2?secondaryOf(a,b):es[2].some(c=>ternaryOf([a,b,c]))))
  }
  sphereConfluences:for(let i=0;i<spheres.length;i++)for(const j of neighbors[i])if(j>i) {
    const a=spheres[i],b=spheres[j],circle=sphereSphere(a.c,a.r,b.c,b.r)!
    const q=circlePoints(circle,4)[0],angle=Math.min(1,len3(cross3(unit3(sub3(q,a.c)),unit3(sub3(q,b.c)))))
    const pairSources=sourcesFor([i,j])
    if(angle>CONTACT_EPS)addGroups([a,b],pairSources,[circle.c],angle)
    if(!canFuse(pairSources))continue
    for(const k of neighbors[j])if(k>j&&neighbors[i].has(k)) {
      const sourceSets=sourcesFor([i,j,k]);if(!canFuse(sourceSets))continue
      if(++candidateCount>MAX_CANDIDATES){complete=false;break sphereConfluences}
      const c=spheres[k],ps=threeSpheres(a.c,a.r,b.c,b.r,c.c,c.r)
      if(!ps.length){issue('degenerate',[a.id,b.id,c.id]);continue}
      const q=ps[0],angle=Math.min(1,Math.abs(dot3(unit3(sub3(q,a.c)),cross3(unit3(sub3(q,b.c)),unit3(sub3(q,c.c))))))
      if(angle<=CONTACT_EPS){issue('degenerate',[a.id,b.id,c.id]);continue}
      addGroups([a,b,c],sourceSets,ps,angle)
      if(!complete)break sphereConfluences
    }
  }
  // The production layer consumes a closed-curve relation graph. The first
  // provider is an analytic equator; future curve providers keep this contract.
  const equators=spheres.map(s=>[...new Map(circles.filter(c=>dist3(c.c,s.c)<=CONTACT_EPS&&Math.abs(c.r-s.r)<=CONTACT_EPS).map(c=>[circleGeometryKey(c),c])).values()])
  const ringGraph=spheres.map(()=>new Set<number>()),relationCache=new Map<string,ClosedCurveRelation>()
  const relation=(a:typeof circles[number],b:typeof circles[number])=>{
    const key=[a.id,b.id].sort().join('|'),old=relationCache.get(key);if(old)return old
    if(++candidateCount>MAX_CANDIDATES){complete=false;return}
    const result=relateClosedCurves(closedCircle(a.id,a),closedCircle(b.id,b));relationCache.set(key,result);curveRelations.push(result);return result
  }
  type RingProof={rings:string[];links:ClosedCurveRelation[];stability:number;angle:number;points:V3[];key:string}
  const better=(a:RingProof,b:RingProof|undefined)=>!b||a.stability>b.stability||a.stability===b.stability&&a.key.localeCompare(b.key)<0
  const ringProof=(selected:typeof circles)=>{
    const rs:ClosedCurveRelation[]=[]
    for(let i=0;i<selected.length;i++)for(let j=i+1;j<selected.length;j++){const r=relation(selected[i],selected[j]);if(!r)return;rs.push(r)}
    const links=stableCurveTree(selected.map(c=>c.id),rs);if(!links)return
    return {rings:selected.map(c=>c.id),links,stability:links.reduce((n,r)=>n*r.stability,1)**(1/links.length),angle:links.reduce((n,r)=>n*r.angle,1)**(1/links.length),points:links.flatMap(r=>r.points),key:selected.map(circleGeometryKey).sort().join('|')}
  }
  ringPairs:for(let i=0;i<spheres.length;i++)for(const j of neighbors[i])if(j>i&&equators[i].length&&equators[j].length){
    let best:RingProof|undefined
    for(const a of equators[i])for(const b of equators[j]){const proof=ringProof([a,b]);if(proof&&better(proof,best))best=proof;if(!complete)break ringPairs}
    if(best){ringGraph[i].add(j);ringGraph[j].add(i);addGroups([spheres[i],spheres[j]],sourcesFor([i,j]),best.points,best.angle,{route:'linked',...best})}
  }
  const triples=new Map<string,number[]>()
  ringTriples:for(let center=0;center<ringGraph.length;center++){
    const ns=[...ringGraph[center]]
    for(let a=0;a<ns.length;a++)for(let b=a+1;b<ns.length;b++){
      const ids=[center,ns[a],ns[b]].sort((a,b)=>a-b),key=ids.join(',')
      if(triples.has(key)||!canFuse(sourcesFor(ids)))continue
      if(++candidateCount>MAX_CANDIDATES){complete=false;break ringTriples}
      triples.set(key,ids)
    }
  }
  ringTripleProofs:for(const indices of triples.values()){
    let best:RingProof|undefined
    for(const a of equators[indices[0]])for(const b of equators[indices[1]])for(const c of equators[indices[2]]){
      if(++candidateCount>MAX_CANDIDATES){complete=false;break ringTripleProofs}
      const proof=ringProof([a,b,c]);if(proof&&better(proof,best))best=proof
    }
    if(best)addGroups(indices.map(i=>spheres[i]),sourcesFor(indices),best.points,best.angle,{route:'linked',...best})
  }
  for(const r of curveRelations)if(r.kind==='touching')issue('linkContact',[r.a,r.b])
  const sourceKeys=new Map(cores.map(c=>[c.id,c.element+':'+geometryKey(c.vertices.length?c.vertices:[c.center])]))
  const allocation=allocateConfluences(groups,new Map(cores.map(c=>[c.id,c.value])),sourceKeys)
  if(level>=5&&spheres.length>=3&&!groups.length)issue('confluence',spheres.slice(0,6).map(s=>s.id))
  fusions.push(...allocation.fusions)
  const reportLaw=(rule:string,ids:string[])=>{structure(rule,ids,1);const line=lines.find(l=>l.rule===rule)!;line.phase='derive';delete line.mul}
  for(const f of fusions){reportLaw(f.sources.length===3?'st.space.ternary':f.product==='fireWind'||f.product==='earthWater'?'st.space.binaryComplete':'st.space.binary',f.spheres);if(f.route==='linked')reportLaw('st.space.link',[...f.spheres,...f.rings??[]])}for(const f of fusions)for(const p of f.points)contact(f.spheres,p)
  if(candidateCount>MAX_CANDIDATES||pairs.length>MAX_CANDIDATES||!allocation.complete||groupWeight>100000||groups.length>4096){complete=false;issue('budget',[])}
  const symmetryResult=spaceSymmetry(cores,[...spheres,...shells],live,circles,new Set(shells.map(s=>s.id))),foundSymmetry=symmetryResult.n
  if(!symmetryResult.complete){complete=false;issue('budget',[])}
  const symmetry=hasSpatialAbility(cap,'symmetry')?foundSymmetry:1,symMul=1+.1*Math.log2(Math.max(1,symmetry)),imports=[...extraSources.values()]
  if(!hasSpatialAbility(cap,'symmetry')&&foundSymmetry>1)observations.push({rule:'st.space.symmetry',highlight:[...spheres.map(s=>s.id),...paths.flatMap(p=>p.ids)]})
  const eta=load<=capacity?1:(capacity/load)**2,output=Object.fromEntries(ELEMENTS.map(e=>[e,0])) as Record<ElementId,number>
  if(complete){for(const extra of imports)output[extra.elements[0]]+=extra.value*eta*symMul;for(const c of cores)output[c.element]+=c.value*eta*symMul;for(const f of fusions)output[f.product]+=f.value*eta*symMul}
  for(const c of cores)if(c.solid)lines.push({rule:`core.space.${c.solid}`,phase:'core',state:'mastered',active:true,count:1,value:c.value,highlight:c.objectIds,points:[]})
  if(symmetry>1)lines.push({rule:'st.space.symmetry',phase:'global',state:'mastered',active:true,mul:symMul,count:symmetry,highlight:[...spheres.map(s=>s.id),...cores.flatMap(c=>c.objectIds)],points:[]})
  const result:SpatialResult={planarModules,confluences:groups,curveRelations,dualities:dualityResult.pairs,imports,circles,complete,paths,spheres,cores,contacts,fusions,issues,symmetry,elapsedMs:performance.now()-start,candidateCount}
  const base=analyze(emptyDoc(),{...ctx,ink:undefined},{namedFilter:()=>false})
  const total=ELEMENTS.reduce((n,e)=>n+output[e],0),geometricFour=['fire','earth','water','wind'].reduce((n,e)=>n+output[e as ElementId],0)
  const a:SigilAnalysis={...base,kind:'generator',purposeSwitchable:false,output,total,geometricFour,m:1,T:0,load,expandedLoad:load,capacity,eta,
    symmetry:{n:symmetry,mirror:false},cores:[],lines,unknown:[...new Set(unknown)],pending:[...new Set(pending)],observations,named:[],shapesTotal:objectCount,shapesActive:paths.length+spheres.length,spatial:result,
    junctions:contacts.filter(c=>c.kind==='point').length,features:{...base.features,ctx:{...ctx,ink:undefined}}}
  cache.set(doc,{key,owner:resolver.owner,result:a});return a
}
function spaceSymmetry(cores:SpatialCore[],spheres:SpatialResult['spheres'],paths:SpatialPath[],circles:{c:V3;r:number;n:V3}[],supports=new Set<string>()):{n:number;complete:boolean} {
  let work=0
  const charge=()=>++work<=2_000_000
  const points:{p:V3;tag:string}[]=[],strokes=new Set<string>()
  for(const c of cores){points.push({p:c.center,tag:`${c.element}:center:${Math.round(c.radius/CONTACT_EPS)}`});for(const p of c.vertices)points.push({p,tag:`${c.element}:vertex`})}
  for(const s of spheres)points.push({p:s.c,tag:`${supports.has(s.id)?'support':'sphere'}:${Math.round(s.r/CONTACT_EPS)}`})
  for(const path of paths)for(const p of path.points){const key=pointKey(p);if(!strokes.has(key)){strokes.add(key);points.push({p,tag:'stroke'})}}
  const nonzero=points.filter(q=>len3(q.p)>CONTACT_EPS)
  const a=nonzero[0],b=a&&nonzero.find(q=>len3(cross3(a.p,q.p))>CONTACT_EPS)
  if(!a||!b)return {n:1,complete:true}
  const origin=points[0].p,offsets=points.map(q=>sub3(q.p,origin)),first=offsets.find(p=>len3(p)>CONTACT_EPS),second=first&&offsets.find(p=>len3(cross3(first,p))>CONTACT_EPS)
  if(!first||!second||!offsets.some(p=>Math.abs(dot3(p,unit3(cross3(first,second))))>CONTACT_EPS))return {n:1,complete:true}
  const axes:V3[]=[]
  const u=unit3(a.p),v=unit3(sub3(b.p,scale3(u,dot3(u,b.p)))),w=cross3(u,v)
  const aCandidates=nonzero.filter(q=>q.tag===a.tag&&Math.abs(len3(q.p)-len3(a.p))<=CONTACT_EPS)
  const bCandidates=nonzero.filter(q=>q.tag===b.tag&&Math.abs(len3(q.p)-len3(b.p))<=CONTACT_EPS)
  const byTag=new Map<string,Map<string,V3[]>>(),byEdge=new Map<string,{a:V3;b:V3}[]>(),byCircle=new Map<number,Map<string,typeof circles>>()
  for(const q of points){const cells=byTag.get(q.tag)??new Map<string,V3[]>(),key=pointKey(q.p),xs=cells.get(key)??[];xs.push(q.p);cells.set(key,xs);byTag.set(q.tag,cells)}
  const edges=paths.flatMap(path=>path.points.slice(1).map((b,i)=>({a:path.points[i],b})))
  for(const edge of edges)for(const [a,b]of [[edge.a,edge.b],[edge.b,edge.a]]){const key=pointKey(a),xs=byEdge.get(key)??[];xs.push({a,b});byEdge.set(key,xs)}
  for(const c of circles){const radius=Math.round(c.r/CONTACT_EPS),cells=byCircle.get(radius)??new Map<string,typeof circles>(),key=pointKey(c.c),xs=cells.get(key)??[];xs.push(c);cells.set(key,xs);byCircle.set(radius,cells)}
  // Empty cells are search overhead, not an exact geometric witness. Charge
  // the actual point/edge/orientation checks and retain their original tests.
  const nearby=(p:V3,check:(key:string)=>boolean)=>{const q=[p.x,p.y,p.z].map(x=>Math.round(x/CONTACT_EPS));for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){if(check(`${q[0]+x},${q[1]+y},${q[2]+z}`))return true}return false}
  const circleMatches=(c:typeof circles[number],turn:(p:V3)=>V3)=>{
    const center=turn(c.c),normal=turn(c.n),radius=Math.round(c.r/CONTACT_EPS)
    for(let r=-1;r<=1;r++)if(nearby(center,key=>(byCircle.get(radius+r)?.get(key)??[]).some(o=>Math.abs(o.r-c.r)<=CONTACT_EPS&&dist3(o.c,center)<=CONTACT_EPS&&charge()&&Math.abs(dot3(o.n,normal))>=1-CONTACT_EPS)))return true
    return false
  }
  let count=0
  for(const aa of aCandidates)for(const bb of bCandidates) {
    if(Math.abs(dot3(aa.p,bb.p)-dot3(a.p,b.p))>CONTACT_EPS)continue
    if(!charge())return {n:1,complete:false}
    const uu=unit3(aa.p),vv=unit3(sub3(bb.p,scale3(uu,dot3(uu,bb.p)))),ww=cross3(uu,vv)
    const turn=(p:V3)=>add3(scale3(uu,dot3(u,p)),add3(scale3(vv,dot3(v,p)),scale3(ww,dot3(w,p))))
    const matches=points.every(q=>{const p=turn(q.p);return nearby(p,key=>(byTag.get(q.tag)?.get(key)??[]).some(o=>charge()&&dist3(o,p)<=CONTACT_EPS))})
      &&edges.every(edge=>{const a=turn(edge.a),b=turn(edge.b);return nearby(a,key=>(byEdge.get(key)??[]).some(o=>charge()&&dist3(o.a,a)<=CONTACT_EPS&&dist3(o.b,b)<=CONTACT_EPS))})
      &&circles.every(c=>circleMatches(c,turn))
    if(work>2_000_000)return {n:1,complete:false}
    if(matches){count++;const ex=turn(v3(1,0,0)),ey=turn(v3(0,1,0)),ez=turn(v3(0,0,1)),trace=ex.x+ey.y+ez.z
      if(trace<3-CONTACT_EPS){let axis=v3(ey.z-ez.y,ez.x-ex.z,ex.y-ey.x);if(len3(axis)<=CONTACT_EPS)axis=[add3(ex,v3(1,0,0)),add3(ey,v3(0,1,0)),add3(ez,v3(0,0,1))].sort((a,b)=>len3(b)-len3(a))[0];axis=unit3(axis);if(!axes.some(n=>Math.abs(dot3(n,axis))>=1-CONTACT_EPS))axes.push(axis)}
    }
  }
  return {n:axes.length>1?Math.max(1,count):1,complete:true}
}
