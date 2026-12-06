import { afterEach,expect,it } from 'vitest'
import '../src/content'
import { FUSION_RECIPES } from '../src/core/elements'
import { R } from '../src/core/registry'
import { ELEMENTS } from '../src/core/sigil/types'
import { getLocale,setLocale,t } from '../src/i18n'
import zh from '../src/i18n/zh-CN.json'
import { fusionRecipeRows } from '../src/ui/codex/mechanismReference'
import { WIKI_ENTRIES } from '../src/ui/codex/wikiCatalog'
import { wikiEntryText,wikiText } from '../src/ui/codex/wikiText'
import { GLOSSARY,glossaryParts } from '../src/ui/kit/glossary'

const locale=getLocale()
afterEach(()=>setLocale(locale))
const approved={fire:'炎',earth:'磐',water:'潮',wind:'岚',aether:'玄',steam:'汽',magma:'熔',thunder:'霆',dust:'砂',fireWind:'燎',earthWater:'泽',fireEarthWater:'陶',fireEarthWind:'烬',fireWaterWind:'雾',earthWaterWind:'壤'}
it('uses the approved single-character names and matching resource badges with distinct spoken syllables',()=>{
  setLocale('zh-CN')
  expect([...ELEMENTS].sort()).toEqual(Object.keys(approved).sort())
  const readings:string[]=[]
  for(const id of ELEMENTS){
    const resource=R.resources.must(id),name=t(resource.nameKey)
    expect(name).toBe(approved[id]);expect(name).toMatch(/^\p{Script=Han}$/u)
    expect(resource.glyph).toBe(name)
    const reading=t(`res.${id}.reading`)
    expect(reading).not.toContain('res.')
    readings.push(reading.normalize('NFD').replace(/\p{M}/gu,''))
  }
  expect(new Set(readings).size).toBe(ELEMENTS.length)
  for(const [key,value]of Object.entries(zh))expect(value,key).not.toMatch(/玄质|炎磐潮|炎磐岚|炎潮岚|磐潮岚|炎岚|磐潮/)
})
it.each(['zh-CN','en-US'] as const)('shares resource names across recipes, color research, glossary and wiki in %s',language=>{
  setLocale(language)
  const rows=fusionRecipeRows(),article=wikiEntryText(WIKI_ENTRIES.find(e=>e.id==='node-reference')!)
  for(const id of ELEMENTS){
    const name=t('res.'+id)
    expect(article).toContain(name);expect(article).toContain(t(`res.${id}.reading`))
    expect(wikiText('wiki.catalog.elements.0')).toContain(name)
    if(id!=='fire')expect(t('rs.coating.color.'+id)).toContain(name)
    const entry=GLOSSARY.find(e=>e.id===id)!
    expect(entry.name).toBe(name)
    expect(glossaryParts(name).find(p=>p.entry)?.entry?.id).toBe(id)
  }
  FUSION_RECIPES.forEach((recipe,i)=>{
    expect(rows[i][1]).toBe(`${t('res.'+recipe.product)} × ${recipe.yield}`)
    if (recipe.research) expect(rows[i][2]).toContain(t(R.research.must(recipe.research).nameKey))
    recipe.ingredients.forEach(input=>expect(rows[i][0]).toContain(`${t('res.'+input.element)} × ${input.amount}`))
  })
})
