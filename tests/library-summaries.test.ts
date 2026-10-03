import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import Decimal from 'break_eternity.js'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { computeSummary, LibrarySummaries, summariesFor } from '../src/ui/blueprint/librarySummaries'
import { libraryAnalysis } from '../src/ui/sigil/presentation'
import { thumbAnalysisKey } from '../src/ui/sigil/bitmap'
import { generatorRates } from '../src/content/economy/nodes'
import { queryLibrary } from '../src/ui/blueprint/libraryQuery'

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
    expect(cache.get(parent)).toEqual(libraryAnalysis(g.analysisFor(parent)!))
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
})
