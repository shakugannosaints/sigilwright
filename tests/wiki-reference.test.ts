import { afterEach,expect,it } from 'vitest'
import '../src/content'
import { BAL } from '../src/content/economy/balance'
import { R } from '../src/core/registry'
import { getLocale,setLocale,t } from '../src/i18n'
import en from '../src/i18n/en-US.json'
import zh from '../src/i18n/zh-CN.json'
import { WIKI_ENTRIES,WIKI_GROUPS,type WikiBlock } from '../src/ui/codex/wikiCatalog'
import { searchWiki,wikiBlockText,wikiEntryText,wikiText } from '../src/ui/codex/wikiText'
import { CALCULATION_TERMS,calculationText } from '../src/ui/kit/calculations'
import { commandAvailable } from '../src/ui/kit/contentVisibility'
import { PAINT_COEFFICIENTS, PLANAR_PAINT_COEFFICIENTS, PAINT_LAWS } from '../src/core/paint/types'
import { game } from '../src/ui/runtime'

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
it('documents every coating coefficient and illustrated upgrade examples using the established terms',()=>{
  const coating=WIKI_ENTRIES.find(e=>e.id==='coating')!
  const refine=coating.sections.find(s=>s.id==='refine')!
  const table=refine.blocks.find(b=>b.kind==='table')!
  expect(table.kind).toBe('table')
  for(const section of [refine,coating.sections.find(s=>s.id==='amplifier')!])expect(section.blocks.some(b=>b.kind==='example')).toBe(true)
  for(const lang of ['zh-CN','en-US'] as const){
    setLocale(lang)
    expect(t('rs.coating.capacity.desc').toLowerCase()).toContain(t('glossary.paintQuota.name').toLowerCase())
    expect(t('coating.quota',{used:1,budget:8}).toLowerCase()).toContain(t('glossary.paintQuota.name').toLowerCase())
    if(table.kind==='table')for(const [i,law]of PAINT_LAWS.entries()){
      // Core Regions uses the same coefficient as Elemental Coloring.
      const [base,max]=PLANAR_PAINT_COEFFICIENTS[law]??PAINT_COEFFICIENTS[law]
      expect(table.rows[i].map(wikiText)).toEqual([t('rule.paint.'+law),... [base,(max-base)/12,max].map(n=>String(Number(n.toFixed(4))))])
      expect(t('rs.coating.law.'+law)).toBe(t('rule.paint.'+law))
      expect(t('rs.coating.refine.'+law)).toBe(t('rule.paint.'+law)+(lang==='zh-CN'?'精研':' Advanced Research'))
    }
    expect(WIKI_ENTRIES.find(e=>e.id==='amplifier')!.related).toContain('coating')
  }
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
it('searches unread articles by prose, formulas and command aliases in both languages', () => {
  setLocale('zh-CN')
  expect(searchWiki('原墨').map(e => e.id)).not.toContain('ink-production')
  expect(searchWiki('维度提升').map(e => e.id)).not.toContain('dimension')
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
