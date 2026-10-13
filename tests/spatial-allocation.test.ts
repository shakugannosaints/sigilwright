import { expect,it } from 'vitest'
import Decimal from 'break_eternity.js'
import { allocateConfluences,type ConfluenceGroup } from '../src/core/spatial/confluence'
import type { ElementId } from '../src/core/sigil/types'

it('matches exhaustive allocation with shared sources, unequal product gains and geometric tie breaks',()=>{
  // Independent oracle: enumerate every eligible tuple, sort all realized yields,
  // then greedily remove tuples that use an already allocated nucleus.
  for(let seed=0;seed<40;seed++) {
    const values=new Map<string,number>(),keys=new Map<string,string>()
    for(const e of ['f','e','w','a'])for(let i=0;i<3;i++){const id=e+i;values.set(id,1+(seed*7+i*11+e.charCodeAt(0))%5);keys.set(id,`${e}:${2-i}`)}
    const gains:Partial<Record<ElementId,number>>={fireEarthWater:1,fireEarthWind:seed%2?3:1,fireWaterWind:2,earthWaterWind:1}
    const groups:ConfluenceGroup[]=Array.from({length:8},(_,i)=>{
      const triples=[['f','e','w'],['f','e','a'],['f','w','a'],['e','w','a']][i%4]
      const product=['fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind'][i%4] as ElementId
      return {product,key:`sphere:${i}`,angle:1-(i%3)*.15,spheres:[`s${i}`],points:[],sourceSets:triples.map((e,j)=>[0,1,2].filter(n=>(n+i+j+seed)%4!==0).map(n=>e+n))}
    })
    const all=groups.flatMap(group=>{
      let tuples:string[][]=[[]]
      for(const set of group.sourceSets)tuples=tuples.flatMap(xs=>set.map(id=>[...xs,id]))
      return tuples.map(sources=>({product:group.product,sources,key:`${group.key}:${sources.map(id=>keys.get(id)).sort().join('|')}`,score:sources.reduce((n,id)=>n.mul(values.get(id)!),new Decimal(1)).pow(1/3).mul(group.angle).mul(gains[group.product]??1)}))
    }).sort((a,b)=>b.score.cmp(a.score)||a.key.localeCompare(b.key))
    const used=new Set<string>(),expected:{product:ElementId;sources:string[]}[]=[]
    for(const candidate of all)if(candidate.sources.every(id=>!used.has(id))){candidate.sources.forEach(id=>used.add(id));expected.push({product:candidate.product,sources:candidate.sources})}
    const actual=allocateConfluences(groups,values,keys,gains)
    expect(actual.complete).toBe(true)
    expect(actual.fusions.map(({product,sources})=>({product,sources}))).toEqual(expected)
    expect(new Set(actual.fusions.flatMap(f=>f.sources)).size).toBe(actual.fusions.length*3)
  }
})
