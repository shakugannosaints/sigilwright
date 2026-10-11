import { beforeEach, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { R } from '../src/core/registry'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { GlossaryText, TipBody, useTipStore } from '../src/ui/kit/Tip'
import { explanationSummary } from '../src/ui/codex/wikiReference'
import { t } from '../src/i18n'
import { defaultContext } from '../src/core/sigil/analyze'
import { BAL } from '../src/content/economy/balance'

describe('player glossary', () => {
  it('covers all player-facing rules and keeps names and aliases unambiguous', () => {
    const ids = GLOSSARY.map(e => e.id), aliases = GLOSSARY.flatMap(e => [...e.aliases])
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(aliases).size).toBe(aliases.length)
    for (const rule of R.rules.all()) expect(GLOSSARY.some(e => e.aliases.includes(t(rule.nameKey))), rule.id).toBe(true)
    for (const res of R.resources.all()) expect(GLOSSARY.some(e => e.aliases.includes(t(res.nameKey))), res.id).toBe(true)
  })
  it('defines terms directly, using positive prose with complete content', () => {
    for (const e of GLOSSARY) {
      expect(e.body.length, e.id).toBeGreaterThan(10)
      expect(e.body, e.id).not.toMatch(/\{\w+\}/)
      // The hover defines the term; later detail may state real limits and exclusions.
      // “无穷” names infinity and “不同位置” names distinct positions, not prohibitions.
      // Curio summaries must state skipped rewards and locked tools.
      if (!e.id.startsWith('curio.')) expect(explanationSummary(e.body).replace(/无穷/g, ''), e.id).not.toMatch(/不(?!同)|无|未|禁止|不能|无法/)
    }
  })
  it('prefers compound terms, preserves all text, and leaves Latin words intact', () => {
    const text = '子阵核、几何品质 P、吞吐量 T；Blueprint / HTML / mana / MP。'
    const parts = glossaryParts(text)
    expect(parts.map(p => p.text).join('')).toBe(text)
    expect(parts.filter(p => p.entry).map(p => p.entry!.id)).toEqual(['subcore', 'quality', 'throughput', 'throughput'])
    expect(glossaryParts('P = 200，m = 2，T = 30').filter(p => p.entry).map(p => p.entry!.id)).toEqual(['quality', 'multiplier', 'throughput'])
    expect(glossaryParts('炎、磐、潮、岚；熔合、潮流、砂金、汽化。').filter(p => p.entry).map(p => p.entry!.id)).toEqual(['fire', 'earth', 'water', 'wind'])
  })
  it('keeps self references plain while enabling other definitions inside them', () => {
    expect(glossaryParts('交融产生熔合元素', ['confluence']).filter(p => p.entry).map(p => p.entry!.id)).toEqual(['fusion'])
  })
  it('enriches prose and floating explanations without inserting controls inside buttons, SVG or inputs', () => {
    const html = renderToStaticMarkup(<GlossaryText><p>重铸获得星尘。</p><button>重铸</button><svg><text>星尘</text></svg><input value="魔力" readOnly /></GlossaryText>)
    expect(html.match(/class="glossary-term"/g)).toHaveLength(2)
    expect(html).toContain('<button>重铸</button>')
    expect(html).toContain('<svg><text>星尘</text></svg>')
    const tip = renderToStaticMarkup(<TipBody title="解释" body={<p>共鸣系数提高生成阵产出。</p>} />)
    expect(tip.match(/class="glossary-term"/g)).toHaveLength(2)
    expect(typeof t('reforge.help')).toBe('string')
  })
})

describe('independent pinned tooltips', () => {
  beforeEach(() => useTipStore.getState().clear())
  it('retains a pinned parent while opening and pinning its nested term', () => {
    const store = useTipStore.getState()
    store.show('重铸与星尘', 10, 20, false, 'parent')
    store.pin(useTipStore.getState().active!.id, 24, 38)
    store.show('星尘解释', 60, 80, false, 'term')
    store.hide('parent')
    expect(useTipStore.getState().active?.content).toBe('星尘解释')
    store.pin(useTipStore.getState().active!.id, 74, 98)
    expect(useTipStore.getState().pinned.map(w => w.content)).toEqual(['重铸与星尘', '星尘解释'])
    store.hide()
    expect(useTipStore.getState().pinned).toHaveLength(2)
    store.close(useTipStore.getState().pinned[0].id)
    expect(useTipStore.getState().pinned.map(w => w.content)).toEqual(['星尘解释'])
  })
  it('holds the first position on reentry and only lets the owner dismiss its window', () => {
    const store = useTipStore.getState()
    store.show('active', 3, 4, true, 'a')
    store.hide('b')
    expect(useTipStore.getState().active).toMatchObject({ x: 3, y: 4, sticky: true, owner: 'a' })
    store.show('refreshed', 20, 30, true, 'a')
    expect(useTipStore.getState().active).toMatchObject({ x: 3, y: 4, content: 'refreshed' })
    store.hide('a'); expect(useTipStore.getState().active).toBeNull()
  })
  it('ignores a stale pin and clears every window when replacing a save', () => {
    const store = useTipStore.getState()
    store.show('old', 0, 0, false, 'old'); const id = useTipStore.getState().active!.id
    store.show('new', 0, 0, false, 'new'); store.pin(id, 0, 0)
    expect(useTipStore.getState().pinned).toHaveLength(0)
    store.pin(useTipStore.getState().active!.id, 0, 0)
    store.show('next', 0, 0); store.clear()
    expect(useTipStore.getState()).toMatchObject({ active: null, pinned: [] })
  })
})

describe('linked tooltip chain', () => {
  beforeEach(() => useTipStore.getState().clear())
  it('keeps three levels, retains their positions, and collapses only descendants on return', () => {
    const store = useTipStore.getState()
    store.show('root', 10, 20, false, 'root')
    const root = useTipStore.getState().active!
    store.show('child', 30, 40, false, 'child', root.id)
    const child = useTipStore.getState().active!
    store.show('grandchild', 50, 60, false, 'grandchild', child.id)
    expect(useTipStore.getState().ancestors.map(w => w.content)).toEqual(['root', 'child'])
    store.show('root refreshed', 999, 999, false, 'root')
    expect(useTipStore.getState().active?.content).toBe('grandchild')
    expect(useTipStore.getState().ancestors[0]).toMatchObject({ x: 10, y: 20 })
    store.returnTo(child.id)
    expect(useTipStore.getState().active?.content).toBe('child')
    expect(useTipStore.getState().ancestors.map(w => w.content)).toEqual(['root refreshed'])
    store.returnTo(root.id)
    expect(useTipStore.getState().ancestors).toEqual([])
    store.hide()
    expect(useTipStore.getState().active).toBeNull()
  })
  it('replaces sibling explanations and ignores delayed events from closed windows', () => {
    const store = useTipStore.getState()
    store.show('root', 0, 0, false, 'root')
    const root = useTipStore.getState().active!
    store.show('old child', 0, 0, false, 'old', root.id)
    const old = useTipStore.getState().active!
    store.show('new child', 0, 0, false, 'new', root.id)
    store.show('stale', 0, 0, false, 'stale', old.id)
    store.hide('old')
    expect(useTipStore.getState().active?.content).toBe('new child')
    store.close(root.id)
    expect(useTipStore.getState()).toMatchObject({ active: null, ancestors: [] })
  })
  it('keeps a pinned root on group dismissal, and closes all descendants with its root', () => {
    const store = useTipStore.getState()
    store.show('root', 0, 0, false, 'root')
    const root = useTipStore.getState().active!
    store.pin(root.id, 0, 0)
    store.show('child', 0, 0, false, 'child', root.id)
    store.show('grandchild', 0, 0, false, 'grandchild', useTipStore.getState().active!.id)
    store.hide()
    expect(useTipStore.getState().pinned).toHaveLength(1)
    store.show('child', 0, 0, false, 'child', root.id)
    store.show('grandchild', 0, 0, false, 'grandchild', useTipStore.getState().active!.id)
    store.close(root.id)
    expect(useTipStore.getState()).toMatchObject({ active: null, ancestors: [], pinned: [] })
  })
})

describe('mechanical wording', () => {
  it('distinguishes additive reset floors and ascension-only starting stardust', () => {
    expect(t('named.curio.r.floor', { up: '墨质精炼', now: 1, lv: 2 })).toContain('每次重置后至少 2 级，保留更高等级')
    expect(t('named.curio.r.floor0', { up: '墨质精炼', lv: 2 })).toContain('保留更高等级')
    expect(t('named.curio.r.start', { v: 50 })).toBe('重置后的初始魔力 +50')
    expect(t('star.c2.start.desc')).toContain('每次升阶后')
    expect(t('res.stardust.desc')).toContain('升阶或归一后重新积累')
  })
  it('reports the actual echo decay and asymptotic multiplier after rewriting', () => {
    const rule = R.rules.must('st.echo')
    const ctx = defaultContext(), base = rule.params!(ctx)
    expect(base.d).toBe(0.6); expect(base.v).toBeCloseTo(1 + BAL.rules.echo.base)
    const modified = defaultContext({ tune: (id, fallback) => id === 'st.echo.decay' ? 0.7 : fallback })
    const params = rule.params!(modified)
    expect(params.d).toBe(0.7)
    expect(params.v).toBeCloseTo(1 + params.a * 0.4 / 0.3)
    expect(t(rule.descKey, params)).toContain('前一个的 0.7 倍')
    expect(t(rule.descKey, params)).not.toMatch(/\{\w+\}/)
  })
})
