import { afterEach, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { deserialize, serialize } from '../src/core/save/save'
import { PAINT_STARS, migratePaintStars } from '../src/core/paint/stars'
import { LEGACY_PAINT_STARS } from '../src/core/paint/legacy-stars'
import { paintContext } from '../src/core/paint/progression'
import { PAINT_LAWS, paintCoefficient } from '../src/core/paint/types'
import { applyReset } from '../src/core/economy/reset'
import { paintBranchRows } from '../src/ui/codex/mechanismReference'
import { setLocale, t } from '../src/i18n'
import { starField } from '../src/ui/stars/field'
import { starPitch } from '../src/ui/stars/melody'

afterEach(()=>setLocale('zh-CN'))
function prepared() {
 const g=new Game();g.state.ward=6
 g.state.research=R.research.all().filter(r=>!r.retired&&!r.disabled).map(r=>r.id)
 for(const f of ['ending','ability.subWorks2','album.3.3','album.5.3'])g.state.flags[f]=1
 for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e300')
 g.invalidate();return g
}
function buy(g:Game,id:string) {
 if(g.state.stars.includes(id))return
 for(const p of R.stars.must(id).requires)buy(g,p)
 expect(g.lightStar(id),id).toBe(true)
}
it('raises only the purchased branch and starts early same-color throughput below the historical base',()=>{
 const g=prepared();buy(g,'s.paintDust.source2')
 const before=paintContext(g.state)!
 expect(paintCoefficient(before,'core')).toBe(.45)
 expect(before.laws).not.toContain('reference');expect(before.levels.reference).toBe(0)
 buy(g,'s.paintDust.ampCapacity1')
 expect(paintCoefficient(paintContext(g.state)!,'ampCapacity')).toBe(.20)
 buy(g,'s.paintDust.ampCapacity2')
 expect(paintCoefficient(paintContext(g.state)!,'ampCapacity')).toBe(.30)
 expect(paintCoefficient(paintContext(g.state)!,'core')).toBe(.45)
 buy(g,'s.paintDust.reference')
 expect(paintCoefficient(paintContext(g.state)!,'reference')).toBe(.03)
 buy(g,'s.paintDust.region')
 expect(paintCoefficient(paintContext(g.state)!,'coreRegion')).toBe(.45)
 const loaded=new Game(deserialize(serialize(g.state)))
 expect(paintContext(loaded.state)).toEqual(paintContext(g.state))
})
it('retains the former level-eight graduation endpoints without prepaying post-graduation branches',()=>{
 const g=prepared();delete g.state.flags.ending
 for(const star of PAINT_STARS.filter(s=>!s.flags.includes('ending')))buy(g,star.id)
 const ctx=paintContext(g.state)!
 for(const law of PAINT_LAWS)expect(paintCoefficient(ctx,law)).toBeCloseTo(paintCoefficient({...ctx,coefficients:undefined,levels:{[law]:8}},law),12)
 expect(ctx.budget).toBe(26)
 expect(ctx.colors).not.toContain('aether')
 expect(Object.values(ctx.levels).every(n=>n===0)).toBe(true)
})
it.each(PAINT_LAWS)('protects every partial paid level of %s through migration, reload and reset',law=>{
 for(let level=0;level<=12;level++){
  const s=new Game().state;delete s.flags['fix.paintBranches']
  const license=law==='core'?'r.coating.entry':'r.coating.law.'+law
  s.research.push('r.coating.entry',license)
  s.researchLv['r.coating.refine.'+law]=level
  s.starCosts['s.paintDust.refine1']=new Decimal(7)
  const expected=paintCoefficient({version:1,mode:'planar',grade:1,budget:8,colors:[],laws:[],levels:{[law]:level}},law)
  migratePaintStars(s)
  const g=new Game(deserialize(serialize(s))),before=serialize(g.state)
  expect(paintCoefficient(paintContext(g.state)!,law)).toBeGreaterThanOrEqual(expected-1e-12)
  migratePaintStars(g.state);expect(serialize(g.state)).toBe(before)
  for(const layer of ['reforge','ascend','unity'] as const)applyReset(g.state,g.stats,layer)
  expect(paintCoefficient(paintContext(g.state)!,law)).toBeGreaterThanOrEqual(expected-1e-12)
  expect(g.state.starCosts['s.paintDust.refine1'].eq(7)).toBe(true)
 }
})
it('preserves future shared-refinement prepayment without granting a law, color or ending',()=>{
 const s=new Game().state;delete s.flags['fix.paintBranches']
 s.stars=['s.paintDust.entry','s.paintDust.refine2'];s.starHistory=[...s.stars]
 const wallet=JSON.stringify(s.res);migratePaintStars(s)
 expect(JSON.stringify(s.res)).toBe(wallet)
 expect(paintContext(s)?.laws).toEqual(['core'])
 expect(paintContext(s)?.colors).toEqual(['fire'])
 expect(s.flags.ending).toBeUndefined()
 expect(s.stars).toContain('s.paintCrown.reference1') // Paid strength, with no license.
 expect(s.stars).not.toContain('s.paintDust.reference')
 const future=s.flags['coating.legacy.reference']
 s.research.push('r.coating.law.reference')
 expect(paintCoefficient(paintContext(s)!,'reference')).toBe(future)
 expect(s.researchLv['r.coating.refine.reference']).toBe(4)
})
it('maps an already paid first license without charging it again when the new entrance is stronger',()=>{
 const s=new Game().state;delete s.flags['fix.paintBranches']
 s.research.push('r.coating.entry','r.coating.law.reference')
 migratePaintStars(s)
 expect(s.stars).toContain('s.paintDust.entry')
 expect(s.stars).toContain('s.paintDust.reference')
 expect(paintCoefficient(paintContext(s)!,'reference')).toBe(.03)
 expect(paintContext(s)!.laws).not.toContain('symmetry')
 const g=new Game(s),before=serialize(s)
 expect(g.lightStar('s.paintDust.reference')).toBe(false)
 expect(serialize(s)).toBe(before)
})
it('retains every old star entitlement without paying twice or changing artwork',()=>{
 const s=new Game().state;delete s.flags['fix.paintBranches'];delete s.flags['fix.paintStars']
 s.stars=LEGACY_PAINT_STARS.map(star=>star.id);s.starHistory=[...s.stars]
 const docs=JSON.stringify(s.designs);migratePaintStars(s)
 const ctx=paintContext(s)!
 expect(PAINT_STARS.every(star=>s.stars.includes(star.id))).toBe(true)
 expect(ctx.colors).toHaveLength(15);expect(ctx.budget).toBe(48)
 expect(ctx.tools).toHaveLength(5)
 for(const law of PAINT_LAWS)expect(paintCoefficient(ctx,law)).toBeCloseTo(paintCoefficient({...ctx,coefficients:undefined,levels:{[law]:12}},law),12)
 expect(JSON.stringify(s.designs)).toBe(docs)
})
it('keeps reset recovery previews usable when retired common-refinement IDs remain in paid history',()=>{
 const g=new Game(deserialize(gunzipSync(readFileSync('docs/reviews/2026-10-17/color-geometry-comparison/data/checkpoints/ward5.txt.gz')).toString()))
 expect(g.state.stars).toContain('s.paintDust.refine1')
 expect(g.rate('mana').gt(0)).toBe(true)
 g.state.run.manaTotal=new Decimal('1e300');g.invalidate()
 expect(g.reforgeGain().gt(0)).toBe(true)
 const before=serialize(g.state)
 expect(()=>g.prestigePreview('reforge')).not.toThrow()
 expect(serialize(g.state)).toBe(before)
})
it('keeps work milestones and real Mist/Loam samples required even with unlimited reset currency',()=>{
 const g=prepared();delete g.state.flags['album.3.3']
 buy(g,'s.paintCrown.symmetry');expect(g.lightStar('s.paintCrown.symmetry1')).toBe(false)
 g.state.flags['album.3.3']=1;expect(g.lightStar('s.paintCrown.symmetry1')).toBe(true)
 buy(g,'s.paintSeal.quota4')
 g.state.research=g.state.research.filter(id=>id!=='r.elements.sample.earthWaterWind')
 expect(g.lightStar('s.paintSeal.quota5')).toBe(false)
 g.state.research.push('r.elements.sample.earthWaterWind');expect(g.lightStar('s.paintSeal.quota5')).toBe(true)
})
it.each(['zh-CN','en-US'] as const)('uses one registry for chart names, wiki coefficients and gates in %s',locale=>{
 setLocale(locale);const rows=paintBranchRows()
 expect(rows).toHaveLength(56)
 for(const [i,star]of PAINT_STARS.entries()){
  expect(rows[i][0]).toBe(t(R.stars.must(star.id).nameKey))
  expect(rows[i].join(' ')).not.toMatch(/\{\w+\}|undefined|star\.s\./)
  const law=Object.keys(star.targets)[0]
  if(law&&!star.id.endsWith('.entry'))expect(rows[i][0]).toContain(t('rule.paint.'+law))
 }
})
it('keeps fixed display-position pitches stable across ordering and charts',()=>{
 const defs=R.stars.all(),heard=new Map<string,ReturnType<typeof starPitch>>()
 for(const sky of ['I','II','III','IV','V','crown','paintSeal'] as const){
  const a=starField(defs,sky),b=starField([...defs].reverse(),sky)
  for(const star of a){
   const pitch=starPitch(star.x)
   expect(pitch).toEqual(starPitch(b.find(s=>s.id===star.id)!.x))
   if(heard.has(star.id))expect(pitch).toEqual(heard.get(star.id))
   heard.set(star.id,pitch)
  }
 }
 // Layout-adjusted stars use the fixed rendered keyboard, including outer octaves.
 expect(heard.get('s.paintDust.entry')?.note).toBe('F4')
 expect(heard.get('s4.crown')?.note).toBe('C6')
 expect(heard.get('s.paintSeal.ampCapacity6')?.note).toBe('A6')
})
