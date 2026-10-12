import {afterEach,expect,it,vi} from 'vitest'
import '../src/content'
import {buildFeatures} from '../src/core/sigil/features'
import {defaultContext} from '../src/core/sigil/analyze'
import {emptyDoc} from '../src/core/sigil/types'
import {addShape} from '../src/core/sigil/ops'
import {regionGeometry,regionCacheEntries} from '../src/core/geometry/regions'
import {packStoredRegions,unpackStoredRegions,RegionCacheStorage} from '../src/ui/regionCacheStorage'
afterEach(()=>{vi.unstubAllGlobals();vi.useRealTimers()})
const doc=()=>addShape(emptyDoc(),'circle',{cx:0,cy:0,r:.71}).doc
it('restores physical facts in a fresh module and rejects changed exact input',async()=>{
 const ctx=defaultContext({precision:0,wardTier:6}),drawing=doc()
 const geometry=regionGeometry(buildFeatures(drawing,ctx))
 const entries=regionCacheEntries(0),stored=await packStoredRegions('solver-a',entries)
 expect(stored).toBeDefined()
 const rows=await unpackStoredRegions('solver-a',stored)
 vi.resetModules()
 await import('../src/content')
 const fresh=await import('../src/core/geometry/regions')
 fresh.restoreRegionCache(rows)
 const before=fresh.regionCacheStats()
 const restored=fresh.regionGeometry(buildFeatures(structuredClone(drawing),ctx))
 expect(restored).toEqual(geometry);expect(fresh.regionCacheStats().hits).toBe(before.hits+1)
 drawing.shapes[0].p.r+=1e-10
 expect(fresh.regionGeometry(buildFeatures(drawing,ctx))).not.toEqual(geometry)
 expect(fresh.regionCacheStats().misses).toBe(before.misses+1)
})
it('rejects version changes, damaged checksums and incomplete payloads',async()=>{
 regionGeometry(buildFeatures(doc(),defaultContext({precision:0,wardTier:6})))
 const stored=await packStoredRegions('solver-a',regionCacheEntries(0))
 expect(await unpackStoredRegions('solver-b',stored)).toEqual([])
 expect(await unpackStoredRegions('solver-a',{...stored,text:stored!.text+' '})).toEqual([])
 expect(await unpackStoredRegions('solver-a',{})).toEqual([])
 expect(await packStoredRegions('solver-a',[])).toBeUndefined()
})
it('keeps missing or blocked storage optional, bounded and independent of saves',async()=>{
 vi.stubGlobal('indexedDB',undefined)
 const store=new RegionCacheStorage('solver-a')
 expect((await store.restore()).status).toBe('unavailable')
 expect((await store.restore()).status).toBe('miss')
 expect((await new RegionCacheStorage(undefined).persist()).status).toBe('miss')
 vi.useFakeTimers();vi.stubGlobal('indexedDB',{open:vi.fn(()=>({}))})
 const pending=new RegionCacheStorage('solver-a').restore()
 await vi.advanceTimersByTimeAsync(1000)
 expect((await pending).status).toBe('unavailable')
})
