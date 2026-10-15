import {afterEach,expect,it,vi} from 'vitest'
import '../src/content'
import {Game} from '../src/core/economy/game'
import {R} from '../src/core/registry'
import {game} from '../src/ui/runtime'
import {getLocale,setLocale,t,hasKey} from '../src/i18n'
import {GLOSSARY} from '../src/ui/kit/glossary'
import {mechanismReferences,SPATIAL_TOOL_KEYS,EDITOR_FUNCTION_KEYS,fusionRecipeRows,paintProgressRows} from '../src/ui/codex/mechanismReference'
import {WIKI_ENTRIES} from '../src/ui/codex/wikiCatalog'
import {wikiEntryText,searchWiki,wikiText} from '../src/ui/codex/wikiText'
import {referenceTargetForTerm,topicForTerm} from '../src/ui/codex/wikiReference'
import {ruleDesc} from '../src/ui/kit/ruleText'
import {spatialFusionMetrics} from '../src/ui/spatial/fusionMetrics'
import {PAINT_CAPS,PAINT_LAWS} from '../src/core/paint/types'
import {FUSION_RECIPES} from '../src/core/elements'
import {WORLD_CORE_DEMAND} from '../src/core/spatial/worldBalance'

const before=game.state,locale=getLocale()
afterEach(()=>{game.state=before;game.invalidate();setLocale(locale);vi.restoreAllMocks()})
function allCapabilities() {
  game.state=new Game().state;game.state.ward=6;game.state.flags.ending=1
  game.state.research=R.research.all().filter(r=>!r.disabled&&!r.retired).map(r=>r.id)
  for(const r of R.rules.all())game.state.rules[r.id]='mastered'
  for(const node of R.nodes.all())if(node.unlock&&!node.unlock.startsWith('r.'))game.state.flags[node.unlock]=1
  game.invalidate()
}
it.each(['zh-CN','en-US'] as const)('uses shared law and node definitions throughout the reference in %s',lang=>{
  setLocale(lang);allCapabilities()
  const laws=mechanismReferences('rules'),nodes=mechanismReferences('nodes')
  expect(laws).toHaveLength(R.rules.all().length);expect(nodes).toHaveLength(R.nodes.all().length)
  for(const law of R.rules.all())expect(laws.find(e=>e.id==='rule-'+law.id)?.description).toBe(ruleDesc(law))
  for(const node of R.nodes.all())expect(nodes.find(e=>e.id==='node-'+node.id)?.description).toBe(t(node.descKey))
  for(const row of [...laws,...nodes,...mechanismReferences('spatialTools'),...mechanismReferences('editorFunctions')])expect([row.name,row.description,...row.facts].join(' '),row.id).not.toMatch(/\{\w+\}|wiki\.|studio\.phase\./)
  for(const key of SPATIAL_TOOL_KEYS){expect(hasKey(key)).toBe(true);expect(hasKey(key+'.help')).toBe(true)}
  for(const keys of EDITOR_FUNCTION_KEYS)for(const key of keys)expect(hasKey(key),key).toBe(true)
  for(const e of WIKI_ENTRIES)expect(wikiEntryText(e),e.id).not.toMatch(/\{\w+\}/)
})
it('keeps unknown laws hidden and browsing free of progression or drawing solves',()=>{
  game.state=new Game().state;game.invalidate()
  const known=new Set(mechanismReferences('rules').map(e=>e.id))
  for(const r of R.rules.all().filter(r=>r.discovery!=='start'))expect(known.has('rule-'+r.id),r.id).toBe(false)
  const state=JSON.stringify(game.state),solve=vi.spyOn(game,'analyzeDoc'),saved=vi.spyOn(game,'analysisFor'),world=vi.spyOn(game,'worldAnalysis')
  for(const e of WIKI_ENTRIES)wikiEntryText(e)
  searchWiki('球域');searchWiki('配色评分')
  expect(JSON.stringify(game.state)).toBe(state);expect(solve).not.toHaveBeenCalled();expect(saved).not.toHaveBeenCalled();expect(world).not.toHaveBeenCalled()
})
it('resolves every definition to a real article and every detailed anchor to its matching mechanism',()=>{
  allCapabilities()
  for(const term of GLOSSARY){
    const target=referenceTargetForTerm(term.id),entry=WIKI_ENTRIES.find(e=>e.id===target.id)
    expect(entry,term.id).toBeDefined()
    if(target.section)expect(entry!.sections.some(s=>s.id===target.section||s.blocks.some(b=>b.kind==='reference'&&mechanismReferences(b.source).some(e=>e.id===target.section))),term.id).toBe(true)
  }
  for(const id of ['coating','paintQuota','paint.core','paint.score'])expect(topicForTerm(id)).toBe('coating')
  for(const id of ['worldLayout','worldCore','worldSupport','space.ring'])expect(topicForTerm(id)).toBe('dimension')
  expect(referenceTargetForTerm('circum')).toEqual({id:'law-reference',section:'rule-st.circum'})
})
it.each(['zh-CN','en-US'] as const)('indexes detailed color laws, recipes, caps and fixed maintenance demand in %s',lang=>{
  setLocale(lang);allCapabilities()
  const article=WIKI_ENTRIES.find(e=>e.id==='coating')!
  for(const law of PAINT_LAWS){const section=article.sections.find(s=>s.id==='law-'+law)!;expect(section.title).toBe('rule.paint.'+law);expect(section.blocks.flatMap(b=>'key'in b?[b.key]:[])).toEqual([0,1,2].map(i=>'wiki.coating.law.'+law+'.'+i));expect(section.blocks.some(b=>b.kind==='example')).toBe(true)}
  expect(fusionRecipeRows()).toHaveLength(FUSION_RECIPES.length)
  expect(paintProgressRows().map(r=>r.slice(2))).toEqual(PAINT_CAPS.map(row=>row.map(v=>`${Number((v*100).toFixed(2))}%`)))
  for(const n of Object.values(WORLD_CORE_DEMAND))expect(wikiText('wiki.dimension.ending.demand')).toContain(n)
  expect(searchWiki(t('glossary.paint.retention.name')).map(e=>e.id)).toContain('coating')
  expect(searchWiki(t('spatial.construct.planeCircle')).map(e=>e.id)).toContain('spatial-tools')
})
it.each(['zh-CN','en-US'] as const)('distinguishes angle, stability and actual ring efficiency in %s',lang=>{
  setLocale(lang)
  expect(spatialFusionMetrics({route:'geometric',angle:.5})).toBe(t('spatial.angle')+' 50%')
  const linked=spatialFusionMetrics({route:'linked',angle:.5,stability:.4})
  expect(linked).toBe(`${t('spatial.planeAngle')} 50% · ${t('spatial.stability')} 40% · ${t('spatial.fusionEfficiency')} 30%`)
  expect(t('coating.effective',{n:80})).toContain(t('glossary.paint.retention.name'))
})
