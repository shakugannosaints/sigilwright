/** Reversible native blueprint edits for the extreme-route audit. No resource
 * injection and no alternative production formula. */
export function sourceBalancingGraph(bp,sourceId,basics,mixed){
  const add=(id,type,cfg)=>{bp.nodes.push({id,type,x:0,y:0,cfg});return id}
  const wire=(from,port,to)=>bp.links.push({id:'balance-link-'+bp.links.length,from,fromPort:port,to,toPort:'in'})
  const distributor=add('extreme-raw-channels','merger',{separate:1})
  for(const link of bp.links)if(link.to===sourceId)link.to=distributor
  for(const e of basics){const router=add('extreme-balance-'+e,'splitter',{n:2,w1:.5,w2:.5});wire(distributor,e,router);wire(router,'o1',sourceId)}
  for(const e of mixed){const mixer=bp.nodes.find(n=>n.id==='audit-ink-'+e),link=mixer&&bp.links.find(l=>l.to===mixer.id);if(!link)continue
    const channels=add('extreme-fusion-channels-'+e,'merger',{separate:1});link.to=channels
    const router=add('extreme-balance-'+e,'splitter',{n:2,w1:.05,w2:.95});wire(channels,e,router);wire(router,'o1',sourceId);wire(router,'o2',mixer.id)
  }
}
export function balanceSource(g){
  const candidates=g.state.blueprint.nodes.filter(n=>n.id.startsWith('extreme-balance-'))
  const streams=candidates.map(node=>({node,feed:g.flowTotalD(g.flow.nodes.get(node.id)?.input.in)})).filter(x=>x.feed.gt(0))
  if(!streams.length)return
  const target=streams.reduce((a,x)=>a.min(x.feed),streams[0].feed).mul(.5)
  let changed=false
  for(const {node,feed}of streams){const share=target.div(feed).toNumber();if(Math.abs((node.cfg.w1??0)-share)>Math.max(1e-12,share*.001)){
    g.setNodeCfg(node.id,{w1:share,w2:1-share});changed=true
  }}
  if(changed)g.invalidate('flow')
}
export function remapCandidate(doc,recipe,pair){
  const map=recipe==='fire'?{fire:'fire',water:'fire',steam:'fire'}:{fire:pair?.[0]??recipe,water:pair?.[1]??recipe,steam:recipe}
  return {...doc,shapes:doc.shapes.map(s=>({...s,ink:s.ink?.map(b=>({...b,amounts:Object.fromEntries(Object.entries(b.amounts).map(([id,n])=>[map[id]??recipe,n]))}))}))}
}
