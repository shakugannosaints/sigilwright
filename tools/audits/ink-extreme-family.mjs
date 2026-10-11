/** Spatial generator painting: use an existing central contour for the leaf;
 * give each disjoint sub-sigil chamber a real surrounding circle in its parent.
 * Only painting is billed, through Game.saveDesign, by the replay caller. */
export function focusedFamilyDoc(doc,amount,color,put,shapePaths,paintInterval,coverage){
  const children=doc.shapes.filter(s=>s.prim==='sub'),centres=[]
  for(const s of children)if(!centres.some(p=>Math.hypot(p.x-s.p.cx,p.y-s.p.cy)<1e-7)){
    const radii=children.filter(t=>Math.hypot(t.p.cx-s.p.cx,t.p.cy-s.p.cy)<1e-7).map(t=>t.p.r).sort((a,b)=>a-b)
    centres.push({x:s.p.cx,y:s.p.cy,r:radii[Math.floor(radii.length/2)]})
  }
  let after=doc,targets=[]
  if(centres.length){
    for(const c of centres){const result=put(after,'circle',{cx:c.x,cy:c.y,r:c.r});after=result.doc;targets.push(result.shape?.id??after.shapes.at(-1).id)}
  }else{
    const shape=doc.shapes.filter(s=>s.prim==='circle'&&Math.hypot(s.p.cx,s.p.cy)<1e-7).sort((a,b)=>a.p.r-b.p.r)[0]
    if(shape)targets=[shape.id]
  }
  if(!targets.length)throw Error('No real focus contour')
  const per=amount/targets.length
  return {...after,shapes:after.shapes.map(s=>{
    if(!targets.includes(s.id))return s
    const length=shapePaths(s)[0]?.total??0,fraction=Math.min(1,per*coverage/length)
    return paintInterval(s,0,fraction,{[color]:per})
  })}
}
