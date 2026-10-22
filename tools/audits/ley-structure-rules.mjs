/** Fixed rules for allocation + local geometric completion. No global beauty score. */
import {TAU,dist,mod,point} from './ley-structure-geometry.mjs'
export const SCHEMES=[{id:'structure',name:'结构分工'},{id:'quality',name:'分工＋局部规整'}]
export const WEIGHTS={cycle:[5,.15,4],chain:[2.5,.1,3],hub:[2,1.2,.5],room:[2,.25,5]}
export const RULES={
  cycle:'全部接线构成简单闭环，支撑由成员分享。',
  hub:'一个枢纽连接至少三个单接线成员，支撑集中给枢纽。',
  chain:'至少三阵形成完整无分叉链，支撑由成员分享。',
  room:'完整入驻有付费边界的基本面，区域支撑由入驻阵图分享。',
}
const clamp=x=>Math.max(0,Math.min(1,x))
const mean=xs=>xs.reduce((a,b)=>a+b,0)/Math.max(1,xs.length)
const cv=xs=>{const m=mean(xs);return m>1e-9?Math.sqrt(mean(xs.map(x=>(x/m-1)**2))):0}
const deviation=xs=>Math.sqrt(mean(xs.map(x=>(x-mean(xs))**2)))
const plateau=x=>clamp(1-Math.max(0,x-.035)/.45)
function radialQuality(sites,ids,centre) {
  const rs=ids.map(i=>dist(sites[i],centre)),angles=ids.map(i=>mod(Math.atan2(sites[i].y-centre.y,sites[i].x-centre.x))).sort((a,b)=>a-b)
  const gaps=angles.map((a,i)=>mod(angles[(i+1)%angles.length]-a)||TAU)
  return plateau(cv(rs))*plateau(cv(gaps))
}
function componentGroups(layout,g) {
  const seen=new Set(),groups=[]
  for(let i=0;i<g.nodes.length;i++)if(!seen.has(i)&&g.adjacency[i].size) {
    const ids=[i];seen.add(i)
    for(let k=0;k<ids.length;k++)for(const j of g.adjacency[ids[k]])if(!seen.has(j)){seen.add(j);ids.push(j)}
    const degrees=ids.map(j=>g.adjacency[j].size),edges=g.links.filter(l=>ids.includes(l.a)&&ids.includes(l.b))
    let type,hub,quality=0
    const uniqueEdges=new Set(edges.map(e=>[e.a,e.b].sort((a,b)=>a-b).join('/')))
    // Multiple geometric paths connecting the same pair disqualify simple routes.
    if(uniqueEdges.size!==edges.length)continue
    if(ids.length>=3&&degrees.every(d=>d===2)) {
      type='cycle'
      const centre={x:mean(ids.map(j=>layout.sites[j].x)),y:mean(ids.map(j=>layout.sites[j].y))}
      quality=radialQuality(layout.sites,ids,centre)
      // A simple cycle must bound a face. Self-crossing graph cycles have more than one bounded interior.
      const edgeIds=new Set(edges.map(e=>e.curve)),ownFaces=g.faces.filter(f=>f.area<Math.PI-1e-7&&f.outer.edges.every(e=>edgeIds.has(e.curve.id)))
      if(ownFaces.length!==1)continue
    } else if(ids.length>=4&&degrees.filter(d=>d>=3).length===1&&degrees.filter(d=>d===1).length===ids.length-1) {
      type='hub';hub=ids.find(j=>g.adjacency[j].size>=3)
      quality=radialQuality(layout.sites,ids.filter(j=>j!==hub),layout.sites[hub])
    } else if(ids.length>=3&&degrees.filter(d=>d===1).length===2&&degrees.every(d=>d<=2)) {
      type='chain'
      const ends=ids.filter(j=>g.adjacency[j].size===1),a=layout.sites[ends[0]],b=layout.sites[ends[1]],d=dist(a,b)
      const ls=edges.map(e=>dist(layout.sites[e.a],layout.sites[e.b]))
      const deviation=mean(ids.map(j=>Math.abs((layout.sites[j].x-a.x)*(b.y-a.y)-(layout.sites[j].y-a.y)*(b.x-a.x))/Math.max(d,1e-9)))/Math.max(mean(ls),1e-9)
      quality=plateau(cv(ls))*plateau(deviation)
      // Curved chains can be smooth: compare the analytic tangent at each internal connection.
      if(edges.every(e=>g.curves.find(c=>c.id===e.curve).type==='circle')) {
        const cs=edges.map(e=>g.curves.find(c=>c.id===e.curve))
        if(cs.every(c=>dist(c,cs[0])<1e-6&&Math.abs(c.r-cs[0].r)<1e-6))quality=plateau(cv(ls))
      }
    }
    if(type) {
      // Local regularity applies to actual contours as well as endpoint positions.
      // Matching signed bends allows coherent curved spokes and rounded loops.
      if(type==='hub'||type==='cycle') {
        const centre=type==='hub'?layout.sites[hub]:{x:mean(ids.map(j=>layout.sites[j].x)),y:mean(ids.map(j=>layout.sites[j].y))}
        const bends=[],lengths=[]
        for(const edge of edges) {
          const c=g.curves.find(c=>c.id===edge.curve),a=layout.sites[edge.a],b=layout.sites[edge.b]
          const sign=type==='hub'?(edge.a===hub?1:-1):Math.sign((a.x-centre.x)*(b.y-centre.y)-(a.y-centre.y)*(b.x-centre.x))
          bends.push(c.type==='circle'?(edge.hi-edge.lo)*sign:0)
          lengths.push((edge.hi-edge.lo)*(c.type==='circle'?c.r:1))
        }
        quality*=plateau(deviation(bends)/(Math.PI/2))*plateau(cv(lengths))
      }
      groups.push({id:`group${groups.length}`,type,members:ids,hub,quality,links:edges,edgeIds:[]})
    }
  }
  return groups
}
export function settle(layout,g,scheme='quality') {
  const n=layout.sites.length,factors=Array.from({length:n},()=>({gen:1,m:1,T:1})),roles=Array(n).fill('闲置'),groups=componentGroups(layout,g)
  const r=g.config.radius
  for(const group of groups)for(const e of g.edges) {
    const mid=(e.a+e.b)/2
    if(group.links.some(l=>l.curve===e.curve.id&&(mid>=l.lo-1e-8&&mid<=l.hi+1e-8||mid+TAU>=l.lo-1e-8&&mid+TAU<=l.hi+1e-8)))group.edgeIds.push(e.half/2)
  }
  for(const f of g.faces)if(f.occupants.length&&f.area<Math.PI-1e-7) {
    const edgeIds=[...new Set(f.edges.filter(e=>e.curve.id!=='mother').map(e=>e.edge))]
    if(!edgeIds.length)continue
    // Compact rooms need meaningful occupied area; broad empty enclosures grade lower.
    const density=n=>Math.min(1,Math.sqrt(n*Math.PI*r*r/Math.max(f.area,1e-9))/.72)
    const ids=f.occupants,centre={x:mean(ids.map(i=>layout.sites[i].x)),y:mean(ids.map(i=>layout.sites[i].y))}
    const quality=density(ids.length)*(ids.length<=2?1:Math.max(radialQuality(layout.sites,ids,centre),.4))
    groups.push({id:`room${f.id}`,type:'room',members:ids,quality,edgeIds,face:f.id,area:f.area})
  }
  // Every paid analytic edge has one physical length budget, shared by all claims.
  const claims=g.edges.map(()=>[])
  for(const group of groups)for(const i of group.edgeIds)claims[i].push(group.id)
  let usedLength=0
  for(const group of groups) {
    const length=group.edgeIds.reduce((s,i)=>s+g.edges[i].length/claims[i].length,0)
    usedLength+=length
    const quality=scheme==='quality'?.2+.8*group.quality:1
    const cap=group.type==='hub'?group.members.length-1:group.members.length
    // A room needs a perimeter-sized share; graph links need a diameter-sized share.
    const support=Math.min(cap,length/(group.type==='room'?TAU*r:2*r))*quality
    const recipients=group.type==='hub'?[group.hub]:group.members
    const share=support/recipients.length,weights=WEIGHTS[group.type]
    for(const i of recipients) {
      if(roles[i]!=='闲置')throw new Error('Competing node claims escaped geometry exclusivity')
      factors[i]={gen:1+share*weights[0],m:1+share*weights[1],T:1+share*weights[2]}
      roles[i]=group.type
    }
    if(group.type==='hub')for(const i of group.members)if(i!==group.hub)roles[i]='support'
    Object.assign(group,{allocatedLength:length,effectiveQuality:quality,support,recipients})
  }
  if(usedLength>g.length+1e-7)throw new Error('Shared boundary generated extra support budget')
  return {factors,roles,groups,usedLength,unusedLength:Math.max(0,g.length-usedLength),unrewarded:roles.filter(r=>r==='闲置').length}
}
