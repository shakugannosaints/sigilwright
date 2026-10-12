import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game, designP } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { computeSummary, LibrarySummaries, summariesFor } from '../src/ui/blueprint/librarySummaries'
import { libraryAnalysis } from '../src/ui/sigil/presentation'
import { thumbAnalysisKey } from '../src/ui/sigil/bitmap'
import { generatorRates } from '../src/content/economy/nodes'
import { queryLibrary } from '../src/ui/blueprint/libraryQuery'
import { economicPreview } from '../src/ui/sigil/economicPreview'

const circle = (r = .5) => ({ nextSeq: 2, shapes: [{id:'s1',seq:1,prim:'circle',p:{cx:0,cy:0,r}}] })
const fill = (cache: LibrarySummaries, g: Game) => {
  for (const request of cache.pending(g)) expect(cache.accept(g, computeSummary(g,request))).toBe(true)
}

describe('independent blueprint library summaries', () => {
  it('keeps an 80-design library warm without evicting production analysis or retaining intersection graphs', () => {
    const g = new Game(), cache = summariesFor(g)
    for (let i=0;i<80;i++) g.createDesign(`circle-${i}`,circle(.2+i*.005))
    const first = g.state.designOrder[0], active = g.analysisFor(first)
    fill(cache,g)
    expect(g.analysisFor(first)).toBe(active)
    expect(cache.pending(g)).toEqual([])
    const score = vi.spyOn(g, 'analysisFor')
    g.bestDesignP(); expect(score).not.toHaveBeenCalled(); score.mockRestore()
    const a = cache.get(first)!
    expect(a.features.shapes[0]).toEqual({id:'s1',active:true})
    expect(Object.keys(a.features)).toEqual(['shapes'])
    const analyze = vi.spyOn(g,'analyzeDoc')
    g.state.res.mana = new Decimal('1e100')
    expect(g.buyUpgradeN('u.ink',1)).toBe(1)
    expect(cache.pending(g)).toEqual([])
    expect(g.analysisFor(first)).toBe(active)
    expect(analyze).not.toHaveBeenCalled()
    expect(summariesFor(new Game())).not.toBe(cache)
  })

  it('invalidates geometry-dependent changes, ignores renaming, prunes deletion and refuses stale responses', () => {
    const g = new Game(), cache = new LibrarySummaries(), id=g.createDesign('one',circle())
    fill(cache,g); const old=cache.get(id)
    g.renameDesign(id,'renamed'); expect(cache.pending(g)).toEqual([])
    g.state.res.mana=new Decimal('1e100'); g.buyUpgradeN('u.capacity',1)
    const request=cache.pending(g)[0], obsolete=computeSummary(g,request)
    expect(cache.get(id)).toBe(old)
    g.saveDesign(id,circle(.6))
    expect(cache.accept(g,obsolete)).toBe(false)
    fill(cache,g); expect(cache.pending(g)).toEqual([])
    g.deleteDesign(id); expect(cache.pending(g)).toEqual([]); expect(cache.get(id)).toBeUndefined()
  })

  it('updates nested parents when a referenced child revision changes', () => {
    const g=new Game(), cache=new LibrarySummaries()
    g.state.research=R.research.all().map(r=>r.id); g.invalidate()
    const child=g.createDesign('child',circle())
    const parent=g.createDesign('parent',{nextSeq:2,shapes:[{id:'s1',seq:1,prim:'sub',p:{did:Number(child.slice(1)),cx:0,cy:0,r:.8,rot:0}}]})
    fill(cache,g)
    const stale=computeSummary(g,{id:parent,key:cache.key(g,parent)})
    g.saveDesign(child,circle(.7))
    expect(cache.pending(g).map(x=>x.id)).toEqual([child,parent])
    expect(cache.accept(g,stale)).toBe(false)
    fill(cache,g)
    expect(cache.get(parent)).toEqual({ ...libraryAnalysis(g.analysisFor(parent)!), economy: economicPreview(g, g.state.designs[parent].doc, parent) })
  })

  it('matches thumbnail pixels and exact current economy rates without storing economic rates in the summary', () => {
    const g=new Game(), id=g.createDesign('fire',{nextSeq:2,shapes:[{id:'s1',seq:1,prim:'tri',p:{cx:0,cy:0,R:.6,rot:0}}]})
    for(const r of R.rules.all()) g.state.rules[r.id]='mastered'
    g.invalidate(); const full=g.analysisFor(id)!, summary=libraryAnalysis(full)
    expect(thumbAnalysisKey(summary)).toEqual(thumbAnalysisKey(full))
    const rates=()=>generatorRates({stats:g.stats,k:g.stats.get('k'),...g.flowUnit(),analysis:summary})
    expect(rates()).toEqual(generatorRates({stats:g.stats,k:g.stats.get('k'),...g.flowUnit(),analysis:full}))
    g.state.res.mana=new Decimal('1e100'); g.buyUpgradeN('u.ink',1)
    expect(rates()).toEqual(generatorRates({stats:g.stats,k:g.stats.get('k'),...g.flowUnit(),analysis:g.analysisFor(id)}))
    const rate=new Decimal(1), rows=[{analysis:summary,rate,rates:{fire:new Decimal(2)}},{analysis:summary,rate,rates:{fire:new Decimal(3)}}]
    expect(queryLibrary(rows,{kind:'all',elements:['fire'],sort:'desc'})[0]).toBe(rows[1])
  })

  it('clones Decimal nesting previews safely and refreshes finite reference geometry and economy at the new depth', () => {
    const g = new Game(), cache = new LibrarySummaries()
    g.state.ward = 4; g.state.research.push('r.sub', 'r.sub.cycle')
    for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
    g.invalidate()
    const id = g.createDesign('feedback', { nextSeq: 3, shapes: [
      { id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R: .6, rot: 0 } },
      { id: 's2', seq: 2, prim: 'sub', p: { did: g.state.nextId, cx: 0, cy: 0, r: .9, rot: .2 } },
    ] })
    fill(cache, g)
    const before = structuredClone(cache.get(id)!)
    expect(typeof before.economy?.output.fire).toBe('string')
    const flow = generatorRates({ stats: g.stats, k: g.stats.get('k'), ...g.flowUnit(), analysis: before })
    g.setBlueprint({ nodes: [{ id: 'source', type: 'sigil', design: id, x: 0, y: 0 }], links: [] })
    expect(g.flowUnit().unit.mul(flow.fire).div(g.rate('fire')).toNumber()).toBeCloseTo(1, 10)
    const stale = { id, key: cache.key(g, id), analysis: before }
    g.state.research.push('r.sub.depth5'); g.invalidate()
    expect(cache.accept(g, stale)).toBe(false); expect(cache.current(g, id, g.geometryContextKey())).toBeUndefined()
    fill(cache, g)
    expect(cache.current(g, id, g.geometryContextKey())?.P).toBe(designP(g.analyzeDoc(g.state.designs[id].doc, id)))
    expect(cache.current(g, id, g.geometryContextKey())!.P).toBeGreaterThan(before.P)
    expect(new Decimal(cache.get(id)!.economy!.total).gt(before.economy!.total)).toBe(true)
    const state = JSON.stringify(g.state)
    const draft = structuredClone(g.state.designs[id].doc); draft.shapes[0].p.R = .7
    const preview = economicPreview(g, draft, id)!
    expect(JSON.stringify(g.state)).toBe(state)
    g.saveDesign(id, draft)
    expect(new Decimal(preview.total).eq(g.productionShape(id)!.economy!.total)).toBe(true)
  })
})
