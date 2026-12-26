import { afterEach, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { FUSION_RECIPES } from '../src/core/elements'
import { BASE_ELEMENTS, ELEMENTS, SECONDARY_ELEMENTS, TERNARY_ELEMENTS } from '../src/core/sigil/types'
import { zeroFlow } from '../src/core/graph/types'
import { generatorRates } from '../src/content/economy/nodes'
import { PAINT_LAWS } from '../src/core/paint/types'
import { setLocale, t } from '../src/i18n'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { calculationText } from '../src/ui/kit/calculations'
import { leyRuleDesc, ruleDesc } from '../src/ui/kit/ruleText'
import { mechanismReferences } from '../src/ui/codex/mechanismReference'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { exampleDrawing, referenceExamples } from '../src/ui/codex/referenceExamples'
import { referenceTargetForTerm } from '../src/ui/codex/wikiReference'
import { wikiEntryText } from '../src/ui/codex/wikiText'

afterEach(() => setLocale('zh-CN'))
const term = (id: string) => GLOSSARY.find(entry => entry.id === id)!

it.each(['zh-CN', 'en-US'] as const)('keeps compound names linked to their own definitions in %s', locale => {
  setLocale(locale)
  for (const [key, id] of [['bp.library', 'designLibrary'], ['weekly.title', 'weeklyTrial'], ['album.title', 'catalog']]) {
    expect(glossaryParts(t(key)).map(part => part.entry?.id)).toEqual([id])
  }
  expect(referenceTargetForTerm('designLibrary')).toEqual({ id: 'orientation', section: 'route', term: 'designLibrary' })
  expect(referenceTargetForTerm('weeklyTrial')).toEqual({ id: 'weekly', section: 'scoring' })
  expect(t('nav.studio.short')).not.toBe(t('up.title'))
  expect(t('keys.action.albumScroll')).toContain(t('nav.album'))
})

it.each(['zh-CN', 'en-US'] as const)('distinguishes the drawing studio and upgrade workshop in %s', locale => {
  setLocale(locale)
  expect(term('studio').name).toBe(t('nav.studio'))
  expect(term('workshop').name).toBe(t('up.title'))
  expect(referenceTargetForTerm('studio')).toEqual({id:'orientation',section:'route'})
  expect(referenceTargetForTerm('workshop').id).toBe('upgrade-reference')
  expect(glossaryParts(term('studio').name).flatMap(part=>part.entry?[part.entry.id]:[])).toEqual(['studio'])
  expect(glossaryParts(term('workshop').name).flatMap(part=>part.entry?[part.entry.id]:[])).toEqual(['workshop'])
})

it.each(['zh-CN', 'en-US'] as const)('shares resource, slot and node definitions with interface tooltips in %s', locale => {
  setLocale(locale)
  for (const id of [...ELEMENTS, 'mana', 'insight', 'stardust', 'crown', 'seal']) {
    expect(term(id).bodyKey).toBe(`res.${id}.desc`)
    expect(term(id).body, id).not.toBe(term(id).bodyKey)
  }
  expect(term('slot').bodyKey).toBe('bp.slots.help')
  for (const id of ['condenser', 'altar', 'splitter', 'merger', 'furnace']) {
    expect(term(id).bodyKey).toBe(R.nodes.must(id === 'furnace' ? 'fusion' : id).descKey)
  }
})

it.each(['zh-CN', 'en-US'] as const)('documents every native secondary and tertiary product and uses the node definition in %s', locale => {
  setLocale(locale)
  for (const [id, elements] of [['secondary', SECONDARY_ELEMENTS], ['tertiary', TERNARY_ELEMENTS]] as const) {
    for (const element of elements) expect(term(id).body, element).toContain(t('res.' + element))
    expect(referenceTargetForTerm(id)).toEqual({id:'node-reference',section:'elements',term:id})
  }
  expect(term('furnace').bodyKey).toBe(R.nodes.must('fusion').descKey)
  expect(term('furnace').body).toBe(t(R.nodes.must('fusion').descKey))
  const formula=calculationText('fusion')!
  expect(formula).toBe(calculationText('furnace'))
  expect(formula).toContain('0.5')
  const g=new Game()
  g.state.research.push(...new Set(FUSION_RECIPES.flatMap(recipe=>recipe.research?[recipe.research]:[])));g.invalidate()
  const env={stats:g.stats,k:1,unit:new Decimal(1),inv:1}
  for (const [index, recipe] of FUSION_RECIPES.entries()) {
    const input=zeroFlow()
    for (const ingredient of recipe.ingredients) input[ingredient.element]=ingredient.amount
    const output=R.nodes.must('fusion').solve({id:'furnace-test',type:'fusion',x:0,y:0,cfg:{recipe:index}}, {in:input},env).out.out
    expect(new Decimal(output[recipe.product]).toNumber(),recipe.id).toBeCloseTo(recipe.yield,12)
    expect(recipe.ingredients.length,recipe.id).toBeGreaterThanOrEqual(2)
  }
})

it('keeps fused output inside the native resonance base and separate from displayed geometric quality', () => {
  const g=new Game();g.state.ward=6
  g.state.research=R.research.all().filter(r=>!r.retired&&!r.disabled).map(r=>r.id)
  for(const r of R.rules.all())g.state.rules[r.id]='mastered'
  g.invalidate()
  const example=referenceExamples().find(entry=>entry.id==='fusion')!
  const analysis=g.analyzeDoc(exampleDrawing(example,false).doc)
  const primaries=BASE_ELEMENTS.reduce((sum,e)=>sum+analysis.output[e],0)
  expect(analysis.output.magma).toBeGreaterThan(0)
  expect(analysis.geometricFour).toBeGreaterThan(primaries)
  expect(analysis.geometricFour).toBeCloseTo(ELEMENTS.filter(e=>e!=='aether').reduce((sum,e)=>sum+analysis.output[e],0),10)

  const output={...zeroFlow(),fire:999} as typeof analysis.output
  const settled=Object.fromEntries(ELEMENTS.map(e=>[e,e==='fire'?10:0]))
  const rates=generatorRates({stats:new Game().stats,k:2,ley:3,unit:new Decimal(1),inv:1,
    analysis:{kind:'generator',output,geometricFour:999,economy:{output:settled as typeof analysis.output,geometricFour:20}}})
  expect(new Decimal(rates.fire).toNumber()).toBeCloseTo(10*(1+Math.log2(3))*3,12)
})

it.each(['zh-CN', 'en-US'] as const)('shares production bases and fixed-throughput terminology with Wiki formulas in %s', locale => {
  setLocale(locale)
  const generator=WIKI_ENTRIES.find(entry=>entry.id==='generator')!
  const text=wikiEntryText(generator)
  for(const id of ['productionBase','resonanceBase']){
    expect(text).toContain(term(id).body)
    expect(calculationText(id)).toBe(calculationText('generator'))
    expect(referenceTargetForTerm(id)).toEqual({id:'generator',section:'calculation',term:id})
  }
  expect(t('wiki.terms.symbols.cell.2.1').toLowerCase()).toContain(locale==='zh-CN'?'固定吞吐':'fixed throughput')
  expect(calculationText('generator')).not.toMatch(/四元几何产出|sum of Fire, Earth, Water and Wind/i)
})

it('records discovery before awarding a named collection', () => {
  const g=new Game(), id='named.seed', before=g.stats.get('output.mul')
  g.state.namedDiscoveries[id]=1
  expect(g.namedDiscovered(id)).toBe(true)
  expect(g.namedCollected(id)).toBe(false)
  expect(g.stats.get('output.mul')).toBe(before)
  expect(g.collectNamed(id)).toBe(true)
  expect(g.stats.get('output.mul')).toBeGreaterThan(before)
  expect(g.collectNamed(id)).toBe(false)
})

it.each(['zh-CN', 'en-US'] as const)('reuses live rule wording and canonical paint introductions in %s', locale => {
  setLocale(locale)
  for(const law of R.leyRules.all())expect(mechanismReferences('ley').find(entry=>entry.id==='ley-'+law.id)!.description).toBe(leyRuleDesc(law))
  for(const law of PAINT_LAWS){
    expect(ruleDesc(R.rules.must('paint.'+law))).toContain(t('rs.coating.law.'+law+'.desc'))
  }
  const coating=WIKI_ENTRIES.find(entry=>entry.id==='coating')!
  for(const law of ['core','coreRegion','ampCapacity','ampFollow','symmetry']){
    expect(coating.sections.find(section=>section.id==='law-'+law)!.blocks[0]).toEqual({kind:'text',key:'rs.coating.law.'+law+'.desc'})
  }
  expect(term('offline').body).toMatch(locale==='zh-CN'?/自动操作/:/automation/i)
  expect(term('paint.strength').body).not.toMatch(/球面|sphere/i)
  expect(term('paint.strength').body).toContain(term('paint.strength').name)
  expect(term('ascend').body).toContain(t('star.c2.keep'))
  expect(t('star.k1.desc')).toContain(term('resonanceBase').name.toLowerCase())
  expect(t('wiki.coating.editing.0')).toContain(t('up.ink'))
  const text=wikiEntryText(coating)
  expect(text).not.toMatch(/retained strength|color strength/i)
})
