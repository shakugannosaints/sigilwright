import { coreGeometryKey } from '../geometry/facts'
import { TERNARY_FUSIONS } from '../elements'
import { dist } from '../math/vec'
import type { AnalyzeContext, CircleF, Core, Features, RuleHit, TernaryElementId } from './types'

type Triad = { circles: CircleF[]; sides: Core[][]; key: string; options?: Choice[] }
type Choice = { triad: Triad; cores: Core[]; product: TernaryElementId; value: number; key: string }
const PERMUTATIONS = [[0,1,2],[0,2,1],[1,0,2],[1,2,0],[2,0,1],[2,1,0]]
const MAX_OPTIONS = 8192, SEARCH_WORK = 65536
const compare = (a: Choice, b: Choice) => b.value - a.value || a.key.localeCompare(b.key)

/** Three pairwise vesicae make one central curved triangle. A source belongs to
 * its own disc, with its centre outside both others. No painted seam proves it. */
export function planarTriconfluences(f: Features, ctx: AnalyzeContext, values: Map<string, number>, coefficient = .65): RuleHit[] {
  const products = (Object.entries(TERNARY_FUSIONS) as [TernaryElementId, string[]][])
    .filter(([e]) => ctx.tune('elements.'+e,0)>0)
  if (!products.length) return []
  const ck = (c: CircleF) => JSON.stringify([c.c.x, c.c.y, c.r])
  const circles = [...new Map(f.circles.map(c => [ck(c), c])).values()].sort((a,b) => ck(a).localeCompare(ck(b)))
  const adjacent = circles.map(() => new Set<number>())
  for (let i=0;i<circles.length;i++) for (let j=i+1;j<circles.length;j++) {
    const a=circles[i],b=circles[j]
    if (Math.abs(a.r-b.r)<=f.tol && Math.abs(dist(a.c,b.c)-a.r)<=f.tol) { adjacent[i].add(j); adjacent[j].add(i) }
  }
  const keys = new Map(f.cores.map(c => [c.id, coreGeometryKey(c)]))
  const eligible = f.cores.filter(c => c.kind !== 'sub' && (values.get(c.id) ?? 0)>0 && ['fire','earth','water','wind'].includes(c.element))
  const triads: Triad[] = []
  for (let i=0;i<circles.length;i++) for (const j of adjacent[i]) if(j>i) for(const k of adjacent[j]) if(k>j&&adjacent[i].has(k)) {
    const cs=[circles[i],circles[j],circles[k]]
    const sides=cs.map((c,index)=>eligible.filter(core=>core.vertices.every(p=>dist(c.c,p)<=c.r+f.tol)
      && cs.every((other,n)=>n===index||dist(other.c,core.center)>other.r+f.tol))
      .sort((a,b)=>(values.get(b.id)!-values.get(a.id)!)||keys.get(a.id)!.localeCompare(keys.get(b.id)!)))
    if(sides.every(s=>s.length))triads.push({circles:cs,sides,key:JSON.stringify(cs.map(ck))})
  }
  const choice=(t:Triad,cores:Core[],product:TernaryElementId):Choice=>({triad:t,cores,product,
    // Multiplying cube roots avoids intermediate overflow and preserves degree one.
    value:coefficient*cores.reduce((v,c)=>v*Math.cbrt(values.get(c.id)!),1)
      *(ctx.paintFusionGain?.(cores.map(c=>c.id),t.circles.map(c=>c.id),product)??1),
    key:JSON.stringify([t.key,product,cores.map(c=>keys.get(c.id))])})
  const bestFree=(t:Triad,used:Set<string>):Choice|undefined=>{
    if(t.options)return t.options.find(p=>p.cores.every(c=>!used.has(c.id)))
    let best:Choice|undefined
    for(const [e,bases] of products)for(const order of PERMUTATIONS){
      const cores=t.sides.map((side,i)=>side.find(c=>c.element===bases[order[i]]&&!used.has(c.id)))
      if(cores.some(c=>!c))continue
      const p=choice(t,cores as Core[],e);if(!best||compare(p,best)<0)best=p
    }
    return best
  }
  // Independent source components keep separate search budgets.
  const parent=triads.map((_,i)=>i),owners=new Map<string,number>()
  const root=(i:number):number=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i}
  triads.forEach((t,i)=>{for(const side of t.sides)for(const c of side){const old=owners.get(c.id);if(old===undefined)owners.set(c.id,i);else parent[root(i)]=root(old)}})
  const groups=new Map<number,Triad[]>()
  triads.forEach((t,i)=>{const list=groups.get(root(i))??[];list.push(t);groups.set(root(i),list)})
  const all:Choice[]=[]
  for(const group of groups.values()){
    let cached=0,complete=true
    for(const t of group){
      const options:Choice[]=[]
      outer:for(const [e,bases]of products)for(const order of PERMUTATIONS){
        const lists=t.sides.map((s,i)=>s.filter(c=>c.element===bases[order[i]]))
        for(const a of lists[0])for(const b of lists[1])for(const c of lists[2]){
          if(++cached>MAX_OPTIONS){complete=false;break outer}
          options.push(choice(t,[a,b,c],e))
        }
      }
      t.options=complete?options.sort(compare):undefined
    }
    if(!complete)for(const t of group)t.options=undefined
    const canonical=(ps:Choice[])=>[...ps].sort((a,b)=>a.key.localeCompare(b.key))
    const total=(ps:Choice[])=>canonical(ps).reduce((v,p)=>v+p.value,0)
    const better=(a:Choice[],b:Choice[])=>a.length>b.length||a.length===b.length
      &&(total(a)>total(b)||total(a)===total(b)&&JSON.stringify(canonical(a).map(p=>p.key))<JSON.stringify(canonical(b).map(p=>p.key)))
    const greedy=(constrained:boolean)=>{
      const used=new Set<string>(),pending=[...group],ps:Choice[]=[]
      while(pending.length){
        const choices=pending.flatMap(t=>{const p=bestFree(t,used);return p?[p]:[]})
          .sort((a,b)=>constrained?((a.triad.options?.length??Infinity)-(b.triad.options?.length??Infinity)||compare(a,b)):compare(a,b))
        const p=choices[0];if(!p)break
        ps.push(p);p.cores.forEach(c=>used.add(c.id));pending.splice(pending.indexOf(p.triad),1)
      }
      return ps
    }
    let best=greedy(false);const alternate=greedy(true);if(better(alternate,best))best=alternate
    if(complete&&group.length>1&&group.length<=32){
      const ordered=[...group].sort((a,b)=>a.options!.length-b.options!.length||a.key.localeCompare(b.key))
      // Find completed regions in geometric order before spending work on yield.
      // Large paint multipliers must not consume the count search first.
      const geometric=ordered.map(t=>[...t.options!].sort((a,b)=>a.key.localeCompare(b.key)))
      let countWork=0;const countChosen:Choice[]=[],countUsed=new Set<string>()
      const countVisit=(i:number)=>{
        if(++countWork>SEARCH_WORK||countChosen.length+ordered.length-i<=best.length)return
        if(i===ordered.length){best=[...countChosen];return}
        for(const p of geometric[i]){
          if(++countWork>SEARCH_WORK||best.length===ordered.length)return
          if(p.cores.some(c=>countUsed.has(c.id)))continue
          p.cores.forEach(c=>countUsed.add(c.id));countChosen.push(p);countVisit(i+1);countChosen.pop();p.cores.forEach(c=>countUsed.delete(c.id))
        }
        countVisit(i+1)
      }
      countVisit(0)
      let work=0;const chosen:Choice[]=[],used=new Set<string>()
      const visit=(i:number)=>{
        if(++work>SEARCH_WORK||chosen.length+ordered.length-i<best.length)return
        if(i===ordered.length){if(better(chosen,best))best=[...chosen];return}
        for(const p of ordered[i].options!){
          if(++work>SEARCH_WORK)break
          if(p.cores.some(c=>used.has(c.id)))continue
          p.cores.forEach(c=>used.add(c.id));chosen.push(p);visit(i+1);chosen.pop();p.cores.forEach(c=>used.delete(c.id))
        }
        visit(i+1)
      }
      visit(0)
    }
    all.push(...best)
  }
  return all.sort(compare).map(p=>({produce:{[p.product]:p.value},value:p.value,
    incomeSources:p.cores.map(c=>c.element),
    sourceIds:p.cores.map(c=>c.id),domainIds:p.triad.circles.map(c=>c.id),highlight:[...p.cores.flatMap(c=>c.shapeIds),...p.triad.circles.map(c=>c.id)]}))
}
