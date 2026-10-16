import type { ElementId } from '../sigil/types'
import { add3, dist3, dot3, cross3, len3, scale3, sub3, unit3, v3, CONTACT_EPS,pointKey } from './math'
import type { SolidKind, V3 } from './types'

export const SOLID_ELEMENTS:Record<SolidKind,ElementId>={tetrahedron:'fire',cube:'earth',octahedron:'wind',icosahedron:'water',dodecahedron:'aether'}
/** Match a complete regular edge cage inside a larger drawing. Extra leads or
 * adjoining cages cannot invalidate an otherwise identical construction. */
export function edgeSolids(vertices:V3[],edges:[number,number][],budget=100000) {
  const adj=vertices.map(()=>new Set<number>()),edgeSet=new Set(edges.map(([a,b])=>a<b?`${a},${b}`:`${b},${a}`)),byPoint=new Map(vertices.map((p,i)=>[pointKey(p),i]))
  for(const [a,b]of edges){adj[a].add(b);adj[b].add(a)}
  const find=(p:V3)=>{const q=[p.x,p.y,p.z].map(x=>Math.round(x/CONTACT_EPS));for(let x=-1;x<=1;x++)for(let y=-1;y<=1;y++)for(let z=-1;z<=1;z++){const i=byPoint.get(`${q[0]+x},${q[1]+y},${q[2]+z}`);if(i!==undefined&&dist3(vertices[i],p)<=CONTACT_EPS)return i}}
  const found=new Map<string,{kind:SolidKind;vertices:number[];edges:[number,number][]}>();let work=0,complete=true
  outer:for(let i=0;i<vertices.length;i++) {
    // Every vertex of a regular cage has at least three incident cage edges.
    // Open leads cannot supply a frame, however many meet at their hub.
    const ns=[...adj[i]].filter(n=>adj[n].size>=3);if(ns.length<3)continue
    const a=sub3(vertices[ns[0]],vertices[i]),b=ns.map(n=>sub3(vertices[n],vertices[i])).find(b=>len3(cross3(a,b))>CONTACT_EPS)
    if(!b||!ns.some(n=>Math.abs(dot3(unit3(cross3(a,b)),sub3(vertices[n],vertices[i])))>CONTACT_EPS))continue
    for(const kind of Object.keys(SOLID_ELEMENTS) as SolidKind[]) {
      const g=solidGeometry(kind),neighbors=g.edges.flatMap(([a,b])=>a===0?[b]:b===0?[a]:[]),p=g.vertices[0],u0=sub3(g.vertices[neighbors[0]],p),v0=sub3(g.vertices[neighbors[1]],p),edge=len3(u0),cos=dot3(u0,v0)/(edge*edge)
      const candidates=ns.filter(n=>adj[n].size>=neighbors.length);if(candidates.length<neighbors.length)continue
      const u=unit3(u0),v=unit3(sub3(v0,scale3(u,dot3(v0,u)))),w=cross3(u,v)
      for(const n of candidates)for(const m of candidates)if(n!==m) {
        const aa=sub3(vertices[n],vertices[i]),bb=sub3(vertices[m],vertices[i]),r=len3(aa)
        if(Math.abs(len3(bb)-r)>CONTACT_EPS||Math.abs(dot3(aa,bb)/(r*r)-cos)>CONTACT_EPS)continue
        if(++work>budget){complete=false;break outer}
        const uu=unit3(aa),vv=unit3(sub3(bb,scale3(uu,dot3(bb,uu)))),ww=cross3(uu,vv),scale=r/edge
        const place=(q:V3)=>{const s=sub3(q,p);return add3(vertices[i],scale3(add3(scale3(uu,dot3(s,u)),add3(scale3(vv,dot3(s,v)),scale3(ww,dot3(s,w)))),scale))}
        const ids=g.vertices.map(q=>find(place(q)));if(ids.some(n=>n===undefined))continue
        const index=ids as number[],ee=g.edges.map(([a,b])=>[index[a],index[b]] as [number,number])
        if(!ee.every(([a,b])=>edgeSet.has(a<b?`${a},${b}`:`${b},${a}`))||recognizeSolid(index.map(n=>vertices[n]),g.edges)!==kind)continue
        found.set([...index].sort((a,b)=>a-b).join(','),{kind,vertices:index,edges:ee})
      }
    }
  }
  return {solids:[...found.values()],complete,work}
}
export interface SolidGeometry { vertices:V3[]; edges:[number,number][]; faces:number[][]; inradius:number }
const memo=new Map<SolidKind,SolidGeometry>()
export function solidGeometry(kind:SolidKind):SolidGeometry {
  const hit=memo.get(kind);if(hit)return hit
  const phi=(1+Math.sqrt(5))/2,vertices:V3[]=[]
  if(kind==='tetrahedron')vertices.push(v3(1,1,1),v3(1,-1,-1),v3(-1,1,-1),v3(-1,-1,1))
  if(kind==='cube'||kind==='dodecahedron')for(const x of [-1,1])for(const y of [-1,1])for(const z of [-1,1])vertices.push(v3(x,y,z))
  if(kind==='octahedron')for(const s of [-1,1])vertices.push(v3(s,0,0),v3(0,s,0),v3(0,0,s))
  if(kind==='icosahedron'||kind==='dodecahedron')for(const a of [-1,1])for(const b of [-1,1]) {
    const k=kind==='icosahedron'?1:1/phi
    vertices.push(v3(0,a*k,b*phi),v3(a*k,b*phi,0),v3(b*phi,0,a*k))
  }
  const radius=len3(vertices[0]);for(let i=0;i<vertices.length;i++)vertices[i]=scale3(vertices[i],1/radius)
  let edge=Infinity
  for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)edge=Math.min(edge,dist3(vertices[i],vertices[j]))
  const edges:[number,number][]=[]
  for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)if(Math.abs(dist3(vertices[i],vertices[j])-edge)<1e-8)edges.push([i,j])
  const faces:number[][]=[],seen=new Set<string>();let inradius=Infinity
  for(let i=0;i<vertices.length;i++)for(let j=i+1;j<vertices.length;j++)for(let k=j+1;k<vertices.length;k++) {
    let n=cross3(sub3(vertices[j],vertices[i]),sub3(vertices[k],vertices[i]));if(len3(n)<1e-8)continue
    n=unit3(n);let h=dot3(n,vertices[i]);if(h<0){n=scale3(n,-1);h=-h}
    if(vertices.some(v=>dot3(n,v)>h+1e-8))continue
    const face=vertices.flatMap((v,q)=>Math.abs(dot3(n,v)-h)<1e-8?[q]:[]),key=face.join(',')
    if(seen.has(key))continue;seen.add(key);inradius=Math.min(inradius,h)
    const mid=scale3(face.reduce((a,q)=>add3(a,vertices[q]),v3()),1/face.length),u=unit3(sub3(vertices[face[0]],mid)),w=cross3(n,u)
    face.sort((a,b)=>Math.atan2(dot3(sub3(vertices[a],mid),w),dot3(sub3(vertices[a],mid),u))-Math.atan2(dot3(sub3(vertices[b],mid),w),dot3(sub3(vertices[b],mid),u)))
    faces.push(face)
  }
  const result={vertices,edges,faces,inradius};memo.set(kind,result);return result
}
/** Tool-independent recognition of a complete straight-edge boundary. */
export function recognizeSolid(vertices:V3[],edges:[number,number][]):SolidKind|undefined {
  const center=scale3(vertices.reduce(add3,v3()),1/vertices.length),radii=vertices.map(v=>dist3(v,center)),r=radii[0]
  if(!(r>CONTACT_EPS)||radii.some(x=>Math.abs(x-r)>Math.max(CONTACT_EPS,r*1e-7)))return
  const candidates=(Object.keys(SOLID_ELEMENTS) as SolidKind[]).filter(k=>solidGeometry(k).vertices.length===vertices.length&&solidGeometry(k).edges.length===edges.length)
  const distances=(vs:V3[])=>vs.flatMap((a,i)=>vs.slice(i+1).map(b=>dist3(a,b))).sort((a,b)=>a-b)
  const actual=distances(vertices.map(v=>scale3(sub3(v,center),1/r)))
  for(const kind of candidates) {
    const geom=solidGeometry(kind),expected=distances(geom.vertices),edgeLength=dist3(geom.vertices[geom.edges[0][0]],geom.vertices[geom.edges[0][1]])
    if(actual.length!==expected.length||actual.some((x,i)=>Math.abs(x-expected[i])>1e-7))continue
    if(edges.some(([a,b])=>Math.abs(dist3(vertices[a],vertices[b])/r-edgeLength)>1e-7))continue
    const degrees=vertices.map((_,i)=>edges.filter(([a,b])=>a===i||b===i).length),degree=geom.edges.filter(([a,b])=>a===0||b===0).length
    if(degrees.every(d=>d===degree))return kind
  }
}
