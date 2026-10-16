import { afterEach, expect, it } from 'vitest'
import '../src/content'
import zh from '../src/i18n/zh-CN.json'
import en from '../src/i18n/en-US.json'
import { setLocale, getLocale, t } from '../src/i18n'
import { R } from '../src/core/registry'
import { BAL } from '../src/content/economy/balance'
import { game } from '../src/ui/runtime'
import { commandAvailable } from '../src/ui/kit/contentVisibility'
import { runCommands } from '../src/core/commands/parse'
import { tryEvaluate } from '../src/core/math/expr'
import { emptyDoc } from '../src/core/sigil/types'
import { CALCULATION_TERMS, calculationText } from '../src/ui/kit/calculations'
import { WIKI_ENTRIES, WIKI_GROUPS, type WikiBlock } from '../src/ui/codex/wikiCatalog'
import { searchWiki, wikiBlockText, wikiEntryText, wikiText } from '../src/ui/codex/wikiText'
import { PROCESSING_METHODS, PROCESSING_SPATIAL_LAWS } from '../src/core/ink/processing'
import { SPATIAL_EXPLORATIONS } from '../src/core/spatial/exploration'
import { runSpatialCommands } from '../src/core/spatial/commands'
import { emptySpatialDoc } from '../src/core/spatial/types'
import { EXAMPLE_PAINT } from '../src/ui/codex/referenceExamples'
import { PAINT_COEFFICIENTS, PLANAR_PAINT_COEFFICIENTS, PAINT_LAWS } from '../src/core/paint/types'
import { SPATIAL_SOLID_GROWTH } from '../src/content/economy/dimension'

const locale = getLocale()
afterEach(() => setLocale(locale))
const keys = (block: WikiBlock): string[] => {
  switch (block.kind) {
    case 'text': case 'note': case 'formula': return [block.key]
    case 'steps': return block.items
    case 'table': return [...block.headers, ...block.rows.flat()]
    default: return []
  }
}
it('documents growth, every coating coefficient and illustrated upgrade examples using the established terms',()=>{
  const dimension=WIKI_ENTRIES.find(e=>e.id==='dimension')!,coating=WIKI_ENTRIES.find(e=>e.id==='coating')!
  const growth=dimension.sections.find(s=>s.id==='growth')!,refine=coating.sections.find(s=>s.id==='refine')!
  const table=refine.blocks.find(b=>b.kind==='table')!
  expect(table.kind).toBe('table')
  for(const section of [growth,refine,coating.sections.find(s=>s.id==='amplifier')!])expect(section.blocks.some(b=>b.kind==='example')).toBe(true)
  for(const lang of ['zh-CN','en-US'] as const){
    setLocale(lang)
    const growthText=growth.blocks.map(wikiBlockText).join(' ')
    expect(growthText).toContain(String(SPATIAL_SOLID_GROWTH.solids).replace('e+','e'))
    for(const stage of ['solids','ternary','compound'])expect(growthText).toContain(t('rs.dimension.'+stage))
    expect(t('rs.coating.capacity.desc').toLowerCase()).toContain(t('glossary.paintQuota.name').toLowerCase())
    expect(t('coating.quota',{used:1,budget:8}).toLowerCase()).toContain(t('glossary.paintQuota.name').toLowerCase())
    if(table.kind==='table')for(const [i,law]of PAINT_LAWS.entries()){
      // The planar Core Regions alternative must match Elemental Coloring;
      // the spatial coefficients remain unchanged in the shared constants.
      const [base,max]=PLANAR_PAINT_COEFFICIENTS[law]??PAINT_COEFFICIENTS[law]
      expect(table.rows[i].map(wikiText)).toEqual([t('rule.paint.'+law),... [base,(max-base)/12,max].map(n=>String(Number(n.toFixed(4))))])
      expect(t('rs.coating.law.'+law)).toBe(t('rule.paint.'+law))
      expect(t('rs.coating.refine.'+law)).toBe(t('rule.paint.'+law)+(lang==='zh-CN'?'精研':' Advanced Research'))
    }
    expect(WIKI_ENTRIES.find(e=>e.id==='amplifier')!.related).toContain('coating')
  }
})
it('explains spatial mechanisms and every exploration in the embedded wiki', () => {
  const entry = WIKI_ENTRIES.find(e => e.id === 'dimension')!
  const referenced = entry.sections.flatMap(s => s.blocks.flatMap(keys))
  for (const e of SPATIAL_EXPLORATIONS) expect(referenced).toContain('dimension.explore.' + e.id + '.desc')
  expect(referenced.some(k => /^dimension\.(question|lesson|step)\./.test(k))).toBe(false)
  expect(entry.sections.some(s => s.id === 'pacing')).toBe(false)
})
it('has stable unique entry IDs, complete translations and valid related links', () => {
  const wikiKeys = (dict: Record<string, string>) => Object.keys(dict).filter(key => key.startsWith('wiki.')).sort()
  expect(wikiKeys(en)).toEqual(wikiKeys(zh))
  const ids = new Set(WIKI_ENTRIES.map(e => e.id))
  expect(ids.size).toBe(WIKI_ENTRIES.length)
  for (const e of WIKI_ENTRIES) {
    expect(WIKI_GROUPS.some(g => g.id === e.group)).toBe(true)
    expect(new Set(e.sections.map(s => s.id)).size).toBe(e.sections.length)
    for (const id of e.related) expect(ids.has(id), `${e.id} -> ${id}`).toBe(true)
    const entryKeys = [e.title, e.intro, ...e.sections.flatMap(s => [s.title, ...s.blocks.flatMap(keys)])]
    for (const key of entryKeys) { expect(zh).toHaveProperty(key); expect(en).toHaveProperty(key) }
  }
  for (const g of WIKI_GROUPS) { expect(zh).toHaveProperty(g.title); expect(en).toHaveProperty(g.title) }
})
it('indexes every complete glossary definition and its shared calculation', () => {
  const block: WikiBlock = { kind: 'glossary' }
  const text = wikiBlockText(block)
  expect(text).toContain('吞吐')
  expect(text).toContain(calculationText('amplifier'))
})
it('retains every existing calculation and reads the same live text as tooltips', () => {
  const calculationBlocks = WIKI_ENTRIES.flatMap(e => e.sections.flatMap(s => s.blocks)).filter(b => b.kind === 'calculation')
  expect(calculationBlocks.map(b => b.id).sort()).toEqual([...CALCULATION_TERMS].sort())
  for (const lang of ['zh-CN', 'en-US'] as const) {
    setLocale(lang)
    for (const b of calculationBlocks) expect(wikiBlockText(b)).toBe(calculationText(b.id))
    for (const e of WIKI_ENTRIES) expect(wikiEntryText(e), e.id + ': ' + wikiEntryText(e).match(/\{[\w-]+\}/)?.[0]).not.toMatch(/\{[\w-]+\}/)
  }
})
it('reuses processing-law names and definitions in wiki prose while reading live coefficients', () => {
  for (const lang of ['zh-CN', 'en-US'] as const) {
    setLocale(lang)
    for (const [prefix, laws] of [['method', PROCESSING_METHODS], ['spatial', PROCESSING_SPATIAL_LAWS]] as const) {
      for (const law of laws) {
        const key = `processing.${prefix}.${law.id}`, text = wikiText(`wiki.${key}`)
        expect(text).toContain(t(key))
        expect(text).toContain(t(`${key}.desc`))
        expect(text).toContain(String(law.speed))
        expect(text).toContain(String(law.yield))
        expect(text).not.toMatch(/\{\w+\}/)
      }
    }
    const phases = wikiText('wiki.processing.spatial.phase')
    for (const phase of ['same', 'opposite']) expect(phases).toContain(t(`processing.phase.${phase}`))
  }
})
it('searches unread articles by prose, formulas and command aliases in both languages', () => {
  setLocale('zh-CN')
  expect(searchWiki('原墨').map(e => e.id)).not.toContain('ink-production')
  expect(searchWiki('维度提升').map(e => e.id)).toContain('dimension')
  expect(searchWiki('512').map(e => e.id)).toContain('console-loop')
  expect(searchWiki('sqrt').map(e => e.id)).toContain('console-expressions')
  expect(searchWiki('rm').map(e => e.id)).toContain('console-reference')
  expect(searchWiki('完全无匹配的检索文字')).toEqual([])
  setLocale('en-US')
  expect(searchWiki('COUNTED LOOPS')[0]?.id).toBe('console-loop')
  expect(searchWiki('retention').map(e => e.id)).toContain('overlap')
})
it('documents ley coefficients and caps from the same balance values used by rule settlement', () => {
  const entry = WIKI_ENTRIES.find(e => e.id === 'ley')!
  const ctx = { tol: .02, maxLines: 20, tune: (_key: string, base: number) => base }
  for (const lang of ['zh-CN', 'en-US'] as const) {
    setLocale(lang)
    const text = wikiEntryText(entry)
    for (const id of ['ley.line', 'ley.cross', 'ley.ratio']) {
      const params = R.leyRules.must(id).params!(ctx)
      expect(text).toContain(`${Number(params.v.toPrecision(3))}%`)
      if (params.cap) expect(text).toContain(`min(${params.cap},`)
    }
    expect(text).toContain(`${BAL.ch5.rules.ratioTol * 100}%`)
    expect(searchWiki(lang === 'zh-CN' ? '间距对数' : 'adjacent gap pairs').map(e => e.id)).toContain('ley')
  }
})
it('documents available commands without exposing locked drawing instructions or testing codes', () => {
  const block: WikiBlock = { kind: 'commands' }, text = wikiBlockText(block)
  for (const c of R.commands.all()) {
    if (commandAvailable(game, c.id)) expect(text).toContain(c.syntax)
    else expect(text).not.toContain(c.syntax)
  }
  expect(text).not.toMatch(/whosyourdaddy|thereisnospoon/)
})
it('ships executable drawing examples, with the saved-design example explicitly requiring a source', async () => {
  for (const entry of WIKI_ENTRIES) for (const block of entry.sections.flatMap(s => s.blocks)) {
    if (block.kind !== 'code' || block.value.startsWith('sub ')) continue
    if(block.dimension===3){expect(()=>runSpatialCommands(block.value,emptySpatialDoc(),{cap:{level:6,planeLevel:3},paint:EXAMPLE_PAINT}),entry.id).not.toThrow();continue}
    let doc = emptyDoc(), selection: string[] = []
    // #1 examples are explained as transforms on an existing selected drawing.
    if (block.value.includes('#1')) {
      await runCommands('circle', () => ({ doc, selection, unlocked: () => true, num: tryEvaluate }), r => { if (r.doc) doc = r.doc; selection = r.select ?? selection })
    }
    const result = await runCommands(block.value, () => ({ doc, selection, unlocked: () => true, num: tryEvaluate }), r => { if (r.doc) doc = r.doc; selection = r.select ?? selection })
    expect(result.last?.ok, `${entry.id}: ${block.value}`).toBe(true)
  }
  setLocale('zh-CN')
  expect(wikiText('wiki.console-construct.sub.1')).toContain('did=1')
})
