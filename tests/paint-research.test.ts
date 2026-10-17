import Decimal from 'break_eternity.js'
import { describe,expect,it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { applyReset } from '../src/core/economy/reset'
import { serialize, deserialize } from '../src/core/save/save'
import { paintCoefficient } from '../src/core/paint/types'
import { paintContext, assertPaintEdit } from '../src/core/paint/progression'
import { PAINT_STARS, type PaintSky } from '../src/core/paint/stars'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { runCommand } from '../src/core/commands/parse'
import { exampleDrawing, referenceExamples } from '../src/ui/codex/referenceExamples'

function prepared() {
 const g = new Game()
 for (const r of R.resources.all()) g.state.res[r.id] = new Decimal('1e300')
 // Geometry is supplied independently; color purchases never grant geometry.
 g.state.research = R.research.all().filter(r => !r.retired && !r.disabled && !r.id.startsWith('r.coating.')).map(r => r.id)
 g.state.ward = 6; g.state.flags.ending = 1; for(const f of ['ability.subWorks2','album.3.3','album.5.3'])g.state.flags[f]=1; g.invalidate(); return g
}
function buy(g: Game, id: string): void {
 if (g.state.stars.includes(id)) return
 for (const prerequisite of R.stars.must(id).requires) buy(g, prerequisite)
 const currency = g.starCurrency(id), before = g.state.res[currency], cost = g.starCost(id)
 expect(g.lightStar(id), id).toBe(true)
 expect(g.state.res[currency].eq(before.sub(cost)), id).toBe(true)
}
const stage = (g: Game, sky: PaintSky) => PAINT_STARS.filter(s => s.sky === sky).forEach(s => buy(g, s.id))

describe('permanent coloring purchases in three star-chart stages', () => {
 it.each([
  ['s.paintDust.section','r.sub.depth3'],['s.paintDust.region','r.rose'],
  ['s.paintCrown.magma','r.sub.inscription'],['s.paintCrown.dust','r.sub.depth5'],
  ['s.paintCrown.symmetry','r.amp.eff.5'],['s.paintSeal.ampFollow2','r.amp.16'],
 ])('keeps %s behind its own construction milestone even with surplus reset money', (id,milestone)=>{
  const g=prepared();g.state.research=g.state.research.filter(r=>r!==milestone);g.invalidate()
  for(const parent of R.stars.must(id).requires)buy(g,parent)
  expect(g.lightStar(id)).toBe(false)
  g.state.research.push(milestone);g.invalidate()
  expect(g.lightStar(id)).toBe(true)
 })
 it('adds working fusion, correspondence and amplifier choices at successive purchase stages',()=>{
  const g=prepared()
  for(const r of R.rules.all())if(!r.id.startsWith('paint.'))g.state.rules[r.id]='mastered'
  g.invalidate()
  const drawing=(id:string)=>exampleDrawing(referenceExamples().find(e=>e.id===id)!).doc
  stage(g,'paintDust')
  const fusion=drawing('paint-fusionRegion'),before=g.economicForDoc(fusion)!.output.magma
  stage(g,'paintCrown')
  const middle=g.economicForDoc(fusion)!
  expect(middle.output.magma.gt(before)).toBe(true)
  expect(middle.paint!.lines.some(l=>l.law==='fusionRegion'&&l.active&&l.gain>0)).toBe(true)
  const ring=g.economicForDoc(drawing('paint-ring'))!
  expect(ring.paint!.lines.some(l=>l.law==='symmetry'&&l.active&&l.score>.8)).toBe(true)
  const amplifier=drawing('paint-ampCapacity'),base=g.economicForDoc(amplifier)!.paint?.amplifier?.capacity??1
  stage(g,'paintSeal')
  expect(g.economicForDoc(amplifier)!.paint!.amplifier!.capacity).toBeGreaterThan(base)
 })

 it('opens coloring across IV, V, VI and graduation rather than buying a whole branch in early resets',()=>{
  const g=new Game()
  for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e300')
  g.state.life.reforges=10;g.state.life.ascensions=10;g.state.life.unities=10
  const geometry=(tier:number)=>{g.state.ward=tier;g.state.research=[...g.state.research.filter(id=>id.startsWith('r.coating.')),...R.research.all().filter(r=>!r.retired&&!r.disabled&&!r.campaign&&(r.tier??1)<=tier).map(r=>r.id)];g.invalidate()}
  geometry(3)
  for(const star of PAINT_STARS)expect(g.lightStar(star.id),star.id).toBe(false)
  expect(g.ctx().paint).toBeUndefined()
  geometry(4)
  for(const s of PAINT_STARS.filter(s=>(R.stars.must(s.id).tier??1)===4))buy(g,s.id)
  expect(g.ctx().paint?.colors).toHaveLength(4);expect(g.ctx().paint?.tools).toContain('fill')
  expect(g.ctx().paint?.budget).toBe(12);expect(paintCoefficient(g.ctx().paint!,'core')).toBe(.30)
  expect(g.lightStar('s.paintDust.source2')).toBe(false)
  geometry(5)
  for(const s of PAINT_STARS.filter(s=>(R.stars.must(s.id).tier??1)===5))buy(g,s.id)
  expect(g.ctx().paint?.laws).toEqual(expect.arrayContaining(['reference','fusionRegion','ampCapacity']))
  expect(g.ctx().paint?.tools).toContain('band')
  expect(g.ctx().paint?.colors).toHaveLength(8);expect(g.ctx().paint?.budget).toBe(18)
  geometry(6);for(const f of ['ability.subWorks2','album.3.3','album.5.3'])g.state.flags[f]=1
  for(const s of PAINT_STARS.filter(s=>R.stars.must(s.id).requiresFlag!=='ending'))buy(g,s.id)
  expect(g.ctx().paint?.laws).toEqual(expect.arrayContaining(['symmetry','ampFollow']))
  expect(g.ctx().paint?.budget).toBe(26);expect(paintCoefficient(g.ctx().paint!,'core')).toBe(.75)
  for(const s of PAINT_STARS.filter(s=>R.stars.must(s.id).requiresFlag==='ending'))expect(g.lightStar(s.id),s.id).toBe(false)
  g.state.flags.ending=1;g.invalidate()
  for(const s of PAINT_STARS)buy(g,s.id)
  expect(g.ctx().paint?.colors).toHaveLength(15);expect(g.ctx().paint?.budget).toBe(48)
  expect(paintCoefficient(g.ctx().paint!,'core')).toBe(1.05)
 })

 it('requires a player purchase, with no palette or tool granted by any reset', () => {
  const g = new Game()
  for (const layer of ['reforge', 'ascend', 'unity'] as const) {
   applyReset(g.state, g.stats, layer); g.invalidate()
   expect(paintContext(g.state)).toBeUndefined(); expect(g.isUnlocked('tool', 'paint')).toBe(false)
  }
  g.state.life.reforges = 1
  expect(g.skyOpen('paintDust')).toBe(true); expect(g.starReady('s.paintDust.entry')).toBe(false)
  g.state.ward=4;g.state.research.push('r.sub.curve');g.invalidate()
  expect(g.starReady('s.paintDust.entry')).toBe(true)
  expect(g.lightStar('s.paintDust.entry')).toBe(false)
  g.state.res.stardust = g.starCost('s.paintDust.entry')
  expect(g.lightStar('s.paintDust.entry')).toBe(true); expect(g.state.res.stardust.eq(0)).toBe(true)
  expect(paintContext(g.state)).toMatchObject({grade:1,budget:8,colors:['fire'],laws:['core'],tools:['stroke']})
  expect(g.researchCount()).toBe(1) // Only the supplied geometry study counts, never color receipts.
  expect(g.lightStar('s.paintDust.entry')).toBe(false); expect(g.research('r.coating.entry')).toBe(false)
 })
 it('uses separate currencies and retains all purchases through every reset and reload', () => {
  const g = prepared()
  for (const [sky,currency] of [['paintDust','stardust'],['paintCrown','crown'],['paintSeal','seal']] as const) {
   for (const s of PAINT_STARS.filter(s => s.sky === sky)) expect(g.starCurrency(s.id)).toBe(currency)
   stage(g,sky)
   const before=paintContext(g.state),ids=[...g.state.stars]
   for(const layer of ['reforge','ascend','unity'] as const){applyReset(g.state,g.stats,layer);g.invalidate();expect(paintContext(g.state)).toEqual(before);expect(g.state.stars).toEqual(ids)}
   expect(paintContext(deserialize(serialize(g.state)))).toEqual(before)
   for(const r of R.resources.all())g.state.res[r.id]=new Decimal('1e300')
  }
 })
 it('distributes colors, tools and usable relationships rather than numeric upgrades alone', () => {
  const g=prepared();stage(g,'paintDust')
  expect(paintContext(g.state)).toMatchObject({colors:['fire','earth','water','wind'],grade:2,budget:12,tools:['stroke','section','fill','confluence'],coefficients:{core:.45,coreRegion:.45,ampCapacity:.30}})
  stage(g,'paintCrown');const middle=paintContext(g.state)!
  expect(middle.colors).toHaveLength(8);expect(middle.tools).toContain('confluence')
  expect(middle.laws).toEqual(expect.arrayContaining(['fusionRegion','symmetry','reference']))
  expect(middle.grade).toBe(4);expect(middle.budget).toBe(26)
  stage(g,'paintSeal');const final=paintContext(g.state)!
  expect(final.colors).toHaveLength(15);expect(final.tools).toContain('band')
  expect(final.laws).toEqual(expect.arrayContaining(['boundary','ampCapacity','ampFollow']))
  expect(final.grade).toBe(6);expect(final.budget).toBe(48)
  expect(final.coefficients).toEqual({core:1.05,coreRegion:1.05,symmetry:1.95,reference:.5,ampCapacity:13,ampFollow:1.3,fusionRegion:.4,boundary:.3})
  expect(Object.values(final.levels).every(n=>n===0)).toBe(true)
  expect(R.research.all().filter(r=>r.id.startsWith('r.coating.')&&!r.retired)).toEqual([])
 })
 it('keeps geometry prerequisites and all cross-stage paths acyclic and reachable', () => {
  const g=prepared(),visited=new Set<string>(),path=new Set<string>()
  const walk=(id:string)=>{expect(path.has(id),id).toBe(false);if(visited.has(id))return;path.add(id);const s=R.stars.must(id);for(const r of s.requiresResearch??[])expect(R.research.get(r),r).toBeDefined();for(const p of s.requires)walk(p);path.delete(id);visited.add(id)}
  for(const s of PAINT_STARS)walk(s.id)
  g.state.research=['r.sub.curve'];g.invalidate();buy(g,'s.paintDust.entry')
  expect(g.starReady('s.paintDust.earth')).toBe(false);expect(g.lightStar('s.paintDust.earth')).toBe(false)
  expect(g.isUnlocked('prim','square')).toBe(false)
  g.state.research.push('r.square','r.sub.follow');g.invalidate();buy(g,'s.paintDust.earth')
  expect(paintContext(g.state)?.colors).toContain('earth')
  g.state.research.push('r.fusion');g.invalidate()
  expect(g.starReady('s.paintDust.fusion')).toBe(false)
  g.state.research.push('r.sub.resonance','r.rose','r.ley');g.invalidate();buy(g,'s.paintDust.region')
  expect(g.starReady('s.paintDust.fusion')).toBe(true)
  expect(paintContext(g.state)?.tools).toContain('fill')
 })
 it('retains old paid prices and restores paid color rights without the new chapter or graduation gates',()=>{
  const g=prepared();stage(g,'paintDust');stage(g,'paintCrown');stage(g,'paintSeal')
  g.state.starCosts['s.paintSeal.aether']=new Decimal(16)
  g.state.stars=g.state.stars.filter(id=>id!=='s.paintSeal.aether')
  g.state.ward=2;delete g.state.flags.ending;g.state.research=g.state.research.filter(id=>id.startsWith('r.coating.'));g.invalidate()
  expect(g.starCost('s.paintSeal.aether').eq(16)).toBe(true)
  expect(g.lightStar('s.paintSeal.aether')).toBe(true)
  expect(g.ctx().paint?.colors).toContain('aether')
 })
 it('enforces editor and console rights without changing imported artwork or P', () => {
  const g=prepared();buy(g,'s.paintDust.entry')
  const doc=addShape(emptyDoc(),'tri',{cx:0,cy:0,R:.3,rot:0}).doc
  const env=()=>({doc,selection:[doc.shapes[0].id],unlocked:()=>true,num:Number,paint:g.ctx().paint})
  expect(runCommand('paint #1 color=fire',env()).ok).toBe(true)
  expect(runCommand('paint #1 color=water',env()).ok).toBe(false)
  expect(runCommand('paint #1 color=fire from=0.2 to=0.8',env()).ok).toBe(false)
  expect(runCommand('fill x=0 y=0 color=fire',env()).ok).toBe(false)
  expect(()=>assertPaintEdit(g.ctx().paint,'band','fire')).toThrow('paint.editor.toolLocked')
  const painted={...doc,shapes:doc.shapes.map(s=>({...s,paint:[{from:0,to:1,color:'water' as const,strength:1}]}))}
  expect(g.economicForDoc(painted)!.output.fire.eq(g.economicForDoc(doc)!.output.fire)).toBe(true)
  expect(g.analyzeDoc(painted).geometricFour).toBe(g.analyzeDoc(doc).geometricFour)
  buy(g,'s.paintDust.section');buy(g,'s.paintDust.region')
  expect(runCommand('paint #1 color=fire from=0.2 to=0.8',env()).ok).toBe(true)
  expect(runCommand('fill x=0 y=0 color=fire',env()).ok).toBe(true)
 })
 it('migrates paid historical receipts once without losing partial levels or granting unrelated laws', () => {
  const g=new Game();g.state.ward=5
  g.state.research.push('r.coating.entry','r.coating.color.water','r.coating.capacity','r.coating.refine.core','r.ley2')
  g.state.researchLv['r.coating.capacity']=2;g.state.researchLv['r.coating.refine.core']=5
  delete g.state.flags['fix.paintStars'];delete g.state.flags['fix.paintBranches']
  const wallet=JSON.stringify(g.state.res),loaded=deserialize(serialize(g.state)),ctx=paintContext(loaded)!
  expect(JSON.stringify(loaded.res)).toBe(wallet)
  expect(ctx.colors).toEqual(['fire','water']);expect(ctx.budget).toBe(18);expect(ctx.levels.core).toBe(5)
  expect(ctx.tools).toEqual(['stroke','section','fill','band','confluence'])
  expect(ctx.laws).not.toContain('boundary');expect(ctx.laws).not.toContain('fusionRegion')
  expect(loaded.stars).toContain('s.paintDust.entry');expect(loaded.stars).toContain('s.paintDust.region')
  expect(paintContext(deserialize(serialize(loaded)))).toEqual(ctx)
  const withoutFlags=JSON.parse(serialize(g.state));delete withoutFlags.flags
  expect(paintContext(deserialize(JSON.stringify(withoutFlags)))?.tools).toEqual(['stroke','section','fill','band','confluence'])
  const fresh=prepared();buy(fresh,'s.paintDust.entry')
  expect(paintContext(deserialize(serialize(fresh.state)))?.tools).toEqual(['stroke'])
  expect(paintContext(deserialize(serialize(fresh.state)))?.grade).toBe(1)
 })
})
