import Decimal,{type DecimalSource} from 'break_eternity.js'
import type { ElementId } from '../sigil/types'
import type { SpatialConfluenceProof,SpatialFusion,V3 } from './types'

export interface ConfluenceGroup extends SpatialConfluenceProof {
  product:ElementId;spheres:string[];points:V3[];angle:number;sourceSets:string[][];key:string
}
export const confluenceEfficiency=(proof:SpatialConfluenceProof&{angle:number})=>proof.route==='linked'?.75*(proof.stability??0):proof.angle
/** Each group is a Cartesian product of independent, distinct element classes.
 * Its best remaining tuple is simply the best unused member of each class.
 * A priority queue reproduces exhaustive greedy allocation without expanding that product. */
export function allocateConfluences(groups:ConfluenceGroup[],values:Map<string,DecimalSource>,keys:Map<string,string>,income:Partial<Record<ElementId,DecimalSource>>={},
  paintGain?:(group:ConfluenceGroup,sources:string[])=>number, sourceRate?:(group:ConfluenceGroup,id:string)=>number) {
  const used=new Set<string>(),heap:Entry[]=[],fusions:SpatialFusion[]=[]
  const rates=new Map([...values].map(([id,value])=>[id,new Decimal(value)]))
  type Entry={group:ConfluenceGroup;sets:string[][];indices:number[];sources:string[];score:Decimal;key:string;gain:number}
  const rate=(group:ConfluenceGroup,id:string)=>(rates.get(id)??new Decimal(0)).mul(sourceRate?.(group,id)??1)
  const above=(a:Entry,b:Entry)=>a.score.gt(b.score)||a.score.eq(b.score)&&a.key.localeCompare(b.key)<0
  const push=(e:Entry)=>{heap.push(e);let i=heap.length-1;while(i>0){const p=(i-1)>>1;if(!above(heap[i],heap[p]))break;[heap[p],heap[i]]=[heap[i],heap[p]];i=p}}
  const pop=()=>{const first=heap[0],last=heap.pop()!;if(heap.length){heap[0]=last;let i=0;while(true){let b=i,l=i*2+1,r=l+1;if(l<heap.length&&above(heap[l],heap[b]))b=l;if(r<heap.length&&above(heap[r],heap[b]))b=r;if(b===i)break;[heap[b],heap[i]]=[heap[i],heap[b]];i=b}}return first}
  const refresh=(e:Entry):boolean=>{
    for(let i=0;i<e.sets.length;i++){while(e.indices[i]<e.sets[i].length&&used.has(e.sets[i][e.indices[i]]))e.indices[i]++;if(e.indices[i]>=e.sets[i].length)return false}
    e.sources=e.sets.map((xs,i)=>xs[e.indices[i]])
    e.gain=(e.group.paintGain??1)*(paintGain?.(e.group,e.sources)??1)*e.sources.reduce((n,id)=>n*(sourceRate?.(e.group,id)??1),1)**(1/e.sources.length)
    e.score=(e.group.fixedValue!==undefined?new Decimal(e.group.fixedValue):e.sources.reduce((n,id)=>n.mul(rates.get(id)??0),new Decimal(1)).pow(1/e.sources.length).mul(confluenceEfficiency(e.group)).mul(e.sources.length===2?.5:1)).mul(e.gain).mul(income[e.group.product]??1)
    e.key=`${e.group.key}:${e.sources.map(id=>keys.get(id)??id).sort().join('|')}`
    return e.score.gt(0)
  }
  for(const group of groups){const e:Entry={group,sets:group.sourceSets.map(xs=>[...xs].sort((a,b)=>rate(group,b).cmp(rate(group,a))||(keys.get(a)??a).localeCompare(keys.get(b)??b))),indices:group.sourceSets.map(()=>0),sources:[],score:new Decimal(0),key:'',gain:1};if(refresh(e))push(e)}
  let work=0,complete=true
  while(heap.length) {
    if(++work>100000){complete=false;break}
    const e=pop(),sources=e.sources
    if(!refresh(e))continue
    if(e.sources.some((id,i)=>id!==sources[i])){push(e);continue}
    e.sources.forEach(id=>used.add(id))
    fusions.push({product:e.group.product,spheres:e.group.spheres,points:e.group.points,angle:e.group.angle,route:e.group.route??'geometric',rings:e.group.rings,links:e.group.links,stability:e.group.stability,sources:e.sources,value:e.score.toNumber(),fixedValue:e.group.fixedValue,paintGain:e.gain})
    if(refresh(e))push(e)
  }
  return {fusions,complete,work,amount:(f:SpatialFusion)=>(f.fixedValue!==undefined?new Decimal(f.fixedValue):f.sources.reduce((n,id)=>n.mul(rates.get(id)??0),new Decimal(1)).pow(1/f.sources.length).mul(confluenceEfficiency(f)).mul(f.sources.length===2?.5:1)).mul(f.paintGain??1)}
}
