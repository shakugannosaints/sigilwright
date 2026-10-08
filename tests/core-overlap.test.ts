import { describe, expect, it } from 'vitest'
import '../src/content'
import { coreOverlap, overlapHighlights } from '../src/core/sigil/overlap'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type Core, type SigilDoc } from '../src/core/sigil/types'
import type { V2 } from '../src/core/math/vec'

const v = (x: number, y: number): V2 => ({ x, y })
function polygon(id: string, points: V2[]): Core {
  return { id, kind: 'polygon', rule: 'core.square', element: 'earth', base: 1, shapeIds: [id],
    center: v(points.reduce((s,p) => s+p.x,0)/points.length, points.reduce((s,p) => s+p.y,0)/points.length),
    vertices: points, edges: points.map((p,i) => [p,points[(i+1)%points.length]]), circumR: 1, sides: points.length }
}
const square = (id: string, x = 0, y = 0, r = 1) => polygon(id, [v(x-r,y-r),v(x+r,y-r),v(x+r,y+r),v(x-r,y+r)])
const disk = (id: string, x = 0, y = 0, r = 1): Core => ({ ...square(id), kind: 'sub', center: v(x,y), circumR: r,
  vertices: [], edges: [], sides: 0, sub: { did: 1, sym: 1 } })
const wind = (id: string, hub: V2, tips: V2[]): Core => ({ ...square(id), kind: 'spokes', rule: 'core.spokes',
  element: 'wind', center: hub, vertices: tips, edges: [], sides: tips.length })
const counts = (...cores: Core[]) => coreOverlap(cores).cores.map(c => c.count)

describe('physical core overlap', () => {
  it('counts positive area and containment, but not shared edges or points', () => {
    expect(counts(square('a'),square('b',1.9))).toEqual([1,1])
    expect(counts(square('a'),square('b',0,0,.01))).toEqual([1,1])
    expect(counts(square('a'),square('b',2))).toEqual([0,0])
    expect(counts(square('a'),square('b',2,2))).toEqual([0,0])
    expect(counts(square('a'),square('b',2+1e-9))).toEqual([0,0])
    expect(counts(square('a'),square('b',2-1e-9))).toEqual([1,1])
  })
  it('detects an area crossing without contained vertices, in either winding', () => {
    const a = polygon('a',[v(-2,-.1),v(2,-.1),v(2,.1),v(-2,.1)])
    const b = polygon('b',[v(-.1,-2),v(.1,-2),v(.1,2),v(-.1,2)].reverse())
    expect(counts(a,b)).toEqual([1,1])
  })
  it.each([1e-6, 1e-3, 1, 1e3])('keeps strict boundary semantics at scale %s', scale => {
    const transform = (core: Core) => polygon(core.id, core.vertices.map(p => v((p.x*.6-p.y*.8)*scale,(p.x*.8+p.y*.6)*scale)))
    expect(counts(transform(square('a')),transform(square('b',2)))).toEqual([0,0])
    expect(counts(transform(square('a')),transform(square('b',1.999999)))).toEqual([1,1])
  })
  it('uses the filled sub-sigil disk, including disk/polygon containment and tangency', () => {
    expect(counts(disk('a'),disk('b',2))).toEqual([0,0])
    expect(counts(disk('a'),disk('b',1.99))).toEqual([1,1])
    expect(counts(disk('a'),disk('b',0,0,.01))).toEqual([1,1])
    expect(counts(square('a'),disk('b',2))).toEqual([0,0])
    expect(counts(square('a'),disk('b',1.99))).toEqual([1,1])
    expect(counts(square('a'),disk('b',0,0,.01))).toEqual([1,1])
    expect(counts(disk('a'),square('b',0,0,.01))).toEqual([1,1])
  })
  it('counts finite Spokes arms entering a face once, excluding border-only contact', () => {
    expect(counts(square('a'),wind('b',v(-2,0),[v(2,0),v(2,.5),v(2,-.5)]))).toEqual([1,1])
    expect(counts(square('a'),wind('b',v(-2,1),[v(2,1),v(-2,3),v(-3,1)]))).toEqual([0,0])
    expect(counts(square('a'),wind('b',v(-3,0),[v(-2,0),v(-3,2),v(-3,-2)]))).toEqual([0,0])
    expect(counts(disk('a'),wind('b',v(-2,1),[v(2,1),v(-2,3),v(-3,1)]))).toEqual([0,0])
    expect(counts(disk('a'),wind('b',v(-2,.99),[v(2,.99),v(-2,3),v(-3,.99)]))).toEqual([1,1])
  })
  it('counts all Spokes/Spokes contact, including a single endpoint and shared arms', () => {
    const a = wind('a',v(0,0),[v(1,0),v(-.5,1),v(-.5,-1)])
    expect(counts(a,wind('b',v(2,0),[v(1,0),v(3,1),v(3,-1)]))).toEqual([1,1])
    expect(counts(a,wind('b',v(2,0),[v(1+1e-9,0),v(3,1),v(3,-1)]))).toEqual([0,0])
    expect(counts(a,wind('b',v(1,0),[v(0,0),v(2,1),v(2,-1)]))).toEqual([1,1])
    expect(counts(a,wind('b',v(.5,-2),[v(.5,2),v(2,-2),v(-2,-2)]))).toEqual([1,1])
  })
  it('groups channels by physical identity, independently of element and source tools', () => {
    const a = { ...square('a'), geometryId: 'boundary:one' }
    const alias = { ...a, id: 'alias', element: 'fire' as const, kind: 'derived' as const, shapeIds: ['segments'] }
    const child = disk('sub'), channel = { ...child, id: 'sub:water', element: 'water' as const }
    const result = coreOverlap([a,alias,child,channel])
    expect(result.cores).toHaveLength(2)
    expect(result.cores.map(c => c.count)).toEqual([1,1])
    expect(overlapHighlights([a,alias,child,channel],['alias'])).toEqual(expect.arrayContaining(['a','segments','sub']))
  })
  it('excludes interstice cores from both sides of counting and counterpart highlights', () => {
    const active = Array.from({length:7},(_,i) => square(`c${i}`,0,0,1-i*.05))
    const gaps = Array.from({length:8},(_,i): Core => ({ ...square(`gap${i}`,0,0,.5-i*.03),
      kind:'derived', rule:'core.interstice' }))
    const cores = [...active,...gaps], result = coreOverlap(cores)
    expect(result.taxed).toBe(0)
    expect(result.cores).toHaveLength(7)
    expect(result.cores.every(c => c.count === 6 && c.efficiency === 1)).toBe(true)
    expect(overlapHighlights(cores,['c0'])).toEqual(active.map(c => c.id))
    expect(overlapHighlights(cores,gaps.map(c => c.id))).toEqual([])
    expect(coreOverlap(gaps)).toEqual({cores:[],taxed:0})
  })
  it('filters exempt channels before contour grouping in either source order', () => {
    const direct = {...square('direct'),geometryId:'one'}
    const gap: Core = {...direct,id:'gap',kind:'derived',rule:'core.interstice',shapeIds:['gap-lines']}
    const other = square('other',0,0,.1)
    for (const cores of [[gap,direct,other],[direct,gap,other]]) {
      expect(coreOverlap(cores).cores).toEqual([
        {coreIds:['direct'],shapeIds:['direct'],elements:['earth'],count:1,efficiency:1},
        {coreIds:['other'],shapeIds:['other'],elements:['earth'],count:1,efficiency:1},
      ])
      expect(overlapHighlights(cores,['gap'])).toEqual([])
      expect(overlapHighlights(cores,['direct'])).toEqual(['direct','other'])
    }
  })
  it('starts tax at seven other cores, and counts distinct sizes equally', () => {
    const cores = Array.from({length:8},(_,i) => square(`c${i}`,0,0,1-i*.05))
    expect(coreOverlap(cores.slice(0,7)).taxed).toBe(0)
    const eight = coreOverlap(cores)
    expect(eight.taxed).toBe(8)
    expect(eight.cores.every(c => c.count === 7 && c.efficiency === .9)).toBe(true)
    expect(coreOverlap([...cores,square('ninth',0,0,.1)]).cores.every(c => c.count === 8 && c.efficiency === .81)).toBe(true)
    expect(coreOverlap([...cores].reverse()).cores.map(c => c.count)).toEqual(eight.cores.map(c => c.count))
  })
  it('taxes each core by its own neighbors, without propagating through a cluster', () => {
    const small = Array.from({length:8},(_,i) => disk(`c${i}`,(i%4-.5)*.3,(Math.floor(i/4)-.5)*.3,.05))
    const result = coreOverlap([square('outer',0,0,2),...small])
    expect(result.cores[0]).toMatchObject({count:8,efficiency:.81})
    expect(result.cores.slice(1).every(c => c.count === 1 && c.efficiency === 1)).toBe(true)
  })
  it('counts only licensed active cores, with auxiliary circles and guide shapes excluded', () => {
    let doc: SigilDoc = emptyDoc()
    for (let i=0;i<8;i++) doc=addShape(doc,'tri',{cx:0,cy:0,R:.5,rot:i*.05}).doc
    doc=addShape(doc,'circle',{cx:0,cy:0,r:.6}).doc
    doc=addShape(doc,'square',{cx:0,cy:0,R:.4,rot:0}).doc
    doc.shapes.at(-1)!.guide=true
    const a=analyze(doc,defaultContext({capacity:1000,precision:.001,wardTier:6,
      ruleState:id=>id==='core.tri'?'mastered':'unknown'}))
    expect(coreOverlap(a.cores.map(c=>c.core)).cores).toHaveLength(8)
    expect(coreOverlap(a.cores.map(c=>c.core)).cores.every(c=>c.count===7)).toBe(true)
  })
  it('keeps dense summaries linear instead of storing all pair identities', () => {
    const cores=Array.from({length:1000},(_,i)=>square(`c${i}`))
    const result=coreOverlap(cores)
    expect(result.cores.every(c=>c.count===999)).toBe(true)
    expect(JSON.stringify(result).length).toBeLessThan(180000)
  })
  it('counts the same directly drawn and assembled boundary only once', () => {
    let doc=emptyDoc()
    for(let i=0;i<8;i++) doc=addShape(doc,'tri',{cx:0,cy:0,R:.7-i*.06,rot:0}).doc
    const context=defaultContext({wardTier:6,capacity:1e6,precision:.001,
      ruleState:id=>['core.tri','core.interstice'].includes(id)?'mastered':'unknown'})
    const before=analyze(doc,context)
    for(const c of before.cores) for(const [a,b] of c.core.edges)
      doc=addShape(doc,'segment',{x1:a.x,y1:a.y,x2:b.x,y2:b.y}).doc
    const mixed=analyze(doc,context), result=coreOverlap(mixed.cores.map(c=>c.core))
    expect(mixed.cores).toHaveLength(8)
    expect(result.cores).toHaveLength(8)
    expect(result.cores.every(c=>c.count===7)).toBe(true)
  })
})
