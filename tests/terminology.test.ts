import { readFileSync, readdirSync } from 'node:fs'
import { afterEach, describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import zh from '../src/i18n/zh-CN.json'
import en from '../src/i18n/en-US.json'
import releaseCatalog from '../src/ui/title/releases.en.json'
import { hasKey, localizeText, setLocale, t } from '../src/i18n'
import { R } from '../src/core/registry'
import { fmtLoad, fmtPct, fmtQuality, setNumberFormat } from '../src/core/math/format'
import { curioGrantText, curioRewardSummary, curioRewardText } from '../src/ui/curio'
import { GLOSSARY, glossaryParts } from '../src/ui/kit/glossary'
import { calculationText, curveRequirementText, overlapHelpText } from '../src/ui/kit/calculations'
import { OVERLAP_FREE, OVERLAP_RETAIN } from '../src/core/sigil/overlap'
import { Game } from '../src/core/economy/game'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import * as runtime from '../src/ui/runtime'
import { TrialBar } from '../src/ui/studio/TrialBar'
import { SigilCard } from '../src/ui/share/presentation'
import { captureShare } from '../src/ui/share/source'
import { ruleDesc } from '../src/ui/kit/ruleText'
import { BAL } from '../src/content/economy/balance'

afterEach(() => { setLocale('zh-CN'); setNumberFormat('scientific') })

describe('canonical player terminology', () => {
  it.each(['zh-CN', 'en-US'] as const)('shows the actual concurrence coefficient before and after purchased research in %s', locale => {
    setLocale(locale)
    const g = new Game(), research = R.research.must('r.d.concur'), rule = R.rules.must('st.concur')
    g.state.ward = 6
    g.state.research.push(...research.requires)
    for (const def of R.rules.all()) g.state.rules[def.id] = 'mastered'
    g.invalidate()
    let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: Math.PI / 2 }).doc
    const outer = doc.shapes[0].id
    doc = addShape(doc, 'tri', { cx: 0, cy: 0, R: .3, rot: Math.PI * 5 / 6 }).doc
    const before = g.analyzeDoc(doc), base = g.ctx().tune('st.concur.per', BAL.ch6.concur)
    const ownBonus = (a: typeof before) => a.cores.find(c => c.core.sourceShapeId === outer)!.muls.find(m => m.rule === rule.id)!.mul
    // Two drawing objects also assemble three complete smaller triangle outlines.
    // Their three genuine common points must retain the same per-core formula.
    expect(before.lines.find(l => l.rule === rule.id)!.points).toHaveLength(3)
    expect(ownBonus(before)).toBeCloseTo(1 + base * 3)
    const initial = ruleDesc(rule, undefined, g.ctx())
    expect(initial).toContain(`${base * 100}%`)
    for (const [currency, cost] of Object.entries(g.researchCost(research.id))) g.state.res[currency] = cost.mul(100)
    expect(g.researchBulk(research.id, 2).levels).toBe(2)
    Object.assign(g.state.res, g.researchBulk(research.id, 2).cost)
    expect(g.researchN(research.id, 2)).toBe(2)
    const per = g.ctx().tune('st.concur.per', BAL.ch6.concur), after = g.analyzeDoc(doc)
    expect(per).toBeGreaterThan(base)
    expect(after.lines.find(l => l.rule === rule.id)!.points).toHaveLength(3)
    expect(ownBonus(after)).toBeCloseTo(1 + per * 3)
    const updated = ruleDesc(rule, undefined, g.ctx())
    expect(updated).toContain(`${per * 100}%`)
    expect(updated).not.toContain(`${base * 100}%`)
    expect(updated).not.toMatch(/\{\w+\}/)
  })

  it.each(['zh-CN', 'en-US'] as const)('shares complete curve conditions across workshop, research and unification in %s', locale => {
    setLocale(locale)
    expect(t('studio.curve.contribution')).toBe(locale === 'zh-CN' ? '曲线贡献' : 'Curve contribution')
    for (const p of [1, 2.5]) {
      const requirements = curveRequirementText(p, 'scientific')
      expect(requirements).toContain(fmtQuality(p, 'scientific'))
      expect(requirements).toContain('20%')
      for (const rule of ['stream', 'width', 'petal', 'lock', 'growth']) expect(requirements).toContain(t(`rule.st.${rule}`))
      for (const key of ['studio.curve.need', 'unity.req.curve', 'unity.help', 'research.flag.ability.subCurve']) {
        const text = t(key, { requirements })
        expect(text).toContain(requirements)
        expect(text).not.toMatch(/\{\w+\}/)
      }
    }
    expect(glossaryParts(t('studio.curve.share')).some(part => part.entry?.id === 'curveContribution')).toBe(true)
  })

  it.each(['zh-CN', 'en-US'] as const)('reads core overlap limits from the actual rule in %s', locale => {
    setLocale(locale)
    const text = overlapHelpText()
    expect(text).toContain(String(OVERLAP_FREE))
    expect(text).toContain(String(OVERLAP_FREE + 1))
    expect(text).toContain(String(OVERLAP_RETAIN))
    expect(text).not.toMatch(/\{\w+\}/)
  })

  it.each(['zh-CN', 'en-US'] as const)('uses explicit glossary keys without ambiguous text lookup in %s', locale => {
    setLocale(locale)
    for (const entry of GLOSSARY) {
      expect(hasKey(entry.nameKey), entry.id).toBe(true)
      expect(hasKey(entry.bodyKey), entry.id).toBe(true)
      expect(entry.name, entry.id).toBe(t(entry.nameKey))
      const rule = R.rules.all().find(r => r.nameKey === entry.nameKey)
      expect(entry.body, entry.id).toBe(rule ? ruleDesc(rule) : t(entry.bodyKey))
      if (rule) expect(entry.bodyKey, entry.id).toBe(rule.descKey)
    }
    const names = Object.fromEntries(GLOSSARY.map(entry => [entry.id, entry.name]))
    expect(names.design).toBe(locale === 'zh-CN' ? '阵图' : 'Design')
    expect(names.rule).toBe(locale === 'zh-CN' ? '阵律' : 'Law')
    expect(names.chart).toBe(locale === 'zh-CN' ? '星图' : 'Star Chart')
    expect(names.workshop).toBe(locale === 'zh-CN' ? '工坊' : 'Workshop')
    expect(names.slot).toBe(locale === 'zh-CN' ? '阵位' : 'Sigil slots')
  })

  it.each(['zh-CN', 'en-US'] as const)('keeps names identical across panels and menus in %s', locale => {
    setLocale(locale)
    for (const keys of [
      ['bp.library', 'bp.sheet.library', 'studio.library'],
      ['studio.kind.generator', 'trial.rule.generator'],
      ['ley.spellcraft.title', 'wiki.spellcraft.title'],
      ['ley.spellcraft.orbit', 'ley.relation.orbit'],
      ['studio.bonuses.ley', 'studio.bonuses.leyLens'],
      ['studio.kind.amplifier', 'trial.rule.amplifier', 'tool.amplifier'],
      ['param.did', 'prim.sub'],
      ['bp.slots', 'stat.slots'],
      ['nav.ley', 'ley.title'],
      ['nav.album', 'album.title'],
      ['studio.efficiency', 'calculation.efficiency'],
      ['studio.geometry.quality', 'ui.text.cacec7b903'],
    ]) expect(new Set(keys.map(key => t(key))).size, keys.join(', ')).toBe(1)
    for (const sky of ['I', 'II', 'III', 'IV', 'V']) {
      expect(t(`stars.sky.${sky}.short`)).toBe(`${locale === 'zh-CN' ? '星座' : 'Constellation'} ${sky}`)
    }
    expect(t('up.magma')).not.toBe(t('res.ink.magma'))
    expect(t('rs.d.junction')).not.toBe(t('rs.d.ley.cross'))
  })

  it.each(['zh-CN', 'en-US'] as const)('keeps ink research, analysis and sub-sigil coloring names identical in %s', locale => {
    setLocale(locale)
    for (const keys of [
      ['studio.kind.processing', 'processing.design'],
      ['rs.ink.similar', 'processing.phase.same', 'ink.sub.similar'],
      ['rs.ink.opposite', 'processing.phase.opposite', 'ink.sub.opposite'],
      ...Object.entries({ harmony: 'domains', cycle: 'coordination', enclosure: 'envelope', hierarchy: 'hierarchy', correspondence: 'correspondence' })
        .map(([law, research]) => [`processing.law.${law}`, `rs.ink.${research}`]),
      ...Object.entries({ rooms: 'rooms', weave: 'weaving', hole: 'holeCorrespondence', compound: 'multicentre' })
        .map(([law, research]) => [`processing.spatial.${law}`, `rs.ink.${research}`]),
    ]) expect(new Set(keys.map(key => t(key))).size, keys.join(', ')).toBe(1)
    const dict = locale === 'zh-CN' ? zh : en
    const live = Object.entries(dict).filter(([key]) => /^(?:rs\.ink\.|processing\.|ink\.|node\.ink|wiki\.(?:ink-|processing\.))/.test(key))
    const synonyms = locale === 'zh-CN'
      ? /空间同相|空间反相|色证|相位研究|同相研习|反相研习|边界色相对应研习|工作面|彩墨世界|基础墨|二级墨/
      : /Spatial same phase|Spatial opposite phase|Similar-color coupling|Contrasting-color coupling|Similarity studies|Opposition studies|Processing Study[,.;]|working rooms|work face|working face/
    expect(live.filter(([, value]) => synonyms.test(value))).toEqual([])
  })

  it.each(['zh-CN', 'en-US'] as const)('maps throughput names and its symbol to one definition and formula in %s', locale => {
    setLocale(locale)
    const labels = locale === 'zh-CN' ? ['吞吐', '吞吐量', '吞吐上限', 'T'] : ['Throughput', 'Throughput limit', 'T']
    for (const label of labels) {
      expect(glossaryParts(label).filter(part => part.entry).map(part => part.entry!.id), label).toEqual(['throughput'])
    }
    expect(GLOSSARY.some(entry => entry.id === 'capacity')).toBe(false)
    expect(calculationText('throughput')).toBe(calculationText('amplifier'))
    expect(calculationText('throughput')).not.toMatch(/\{\w+\}/)
  })

  it('uses canonical terms in research requirements and keeps live projects translated', () => {
    expect(zh['research.flag.ability.subSource']).toContain('含有子阵的母阵')
    expect(zh['research.flag.ability.subSource']).toContain('子阵须为生成阵')
    expect(zh['research.flag.ability.subSource.hint']).toContain('子阵工作台')
    expect(zh['research.flag.ability.subThree.design']).toContain('连续三层子阵引用')
    expect(zh['named.collection.ley']).toContain(zh['nav.ley'])
    for (const locale of ['zh-CN', 'en-US'] as const) {
      setLocale(locale)
      for (const project of R.projects.all()) {
        const text = localizeText(project.description)
        if (locale === 'en-US') expect(text, project.id).not.toMatch(/\p{Script=Han}/u)
        else expect(text, project.id).not.toMatch(/子源|局部预算|放大链/)
      }
    }
  })

  it('rejects retired synonyms in current Chinese prose, while retaining historical text and search aliases', () => {
    const historical = new Set(Object.keys(releaseCatalog))
    for (const file of readdirSync('src/ui/title').filter(file => /^release\d+\.ts$/.test(file))) {
      const source = readFileSync(`src/ui/title/${file}`, 'utf8')
      for (const match of source.matchAll(/'([^'\\]*(?:\\.[^'\\]*)*)'/g)) historical.add(match[1])
    }
    const liveDescriptions = new Set(R.research.all().filter(def => !def.retired).map(def => def.descKey))
    const retiredDescriptions = new Set(R.research.all().filter(def => def.retired && !liveDescriptions.has(def.descKey)).map(def => def.descKey))
    const searchOnly = new Set(['ui.text.215a69ea7e'])
    const alternateNames = /绘图预算|图元预算|星天|法阵品质|阵效|父阵|子法阵|法力|洞见|衍生核|子源|地脉图(?!形)|局部预算|放大链|曲线几何品质|曲线贡献几何品质|归一几何品质/
    const bad = Object.entries(zh).filter(([key, value]) => !historical.has(value) && !retiredDescriptions.has(key) && !searchOnly.has(key)
      && !key.startsWith('flavor.') && !key.endsWith('.riddle') && alternateNames.test(value))
    expect(bad).toEqual([])
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
  })
})

describe('shared quality formatting', () => {
  it('preserves fractional capacity and meaningful percentage precision', () => {
    expect(fmtLoad(8.3, 8.4)).toBe('8.30 / 8.40')
    expect(fmtPct(.1496)).toBe('14.96%')
    expect(fmtPct(.15)).toBe('15%')
    expect(fmtPct(.035)).toBe('3.5%')
  })

  it.each(['zh-CN', 'en-US'] as const)('uses localized separators for compound rewards in %s', locale => {
    setLocale(locale)
    const reward = { floor: { up: 'u.ink', now: 1, lv: 2 }, burst: { res: 'mana', min: 3 } }
    const receipt = { floor: { up: 'u.ink', levels: 1, lv: 2 }, burst: { res: 'mana', amount: '12' } }
    for (const text of [curioRewardText(reward), curioRewardSummary(reward), curioGrantText(receipt)]) {
      expect(text).toContain(locale === 'zh-CN' ? '；' : '; ')
      if (locale === 'en-US') expect(text).not.toContain('；')
      expect(text).not.toMatch(/[。.][；;]/)
    }
  })

  it('keeps small scores precise and respects every selected notation for large scores', () => {
    expect(fmtQuality(1.234, 'standard')).toBe('1.234')
    expect(fmtQuality(100.1, 'standard')).toBe('100.1')
    expect(fmtQuality(0.0001234, 'standard')).toBe('0.0001234')
    const expected = { standard: '12.3K', scientific: '1.23e4', chinese: '1.23万' }
    for (const format of ['standard', 'scientific', 'chinese'] as const) {
      setNumberFormat(format)
      expect(fmtQuality(12345)).toBe(expected[format])
    }
  })

  it('shows identical scores in a trial result and its saved artwork card', () => {
    const original = runtime.game, game = new Game()
    const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
    const did = game.createDesign('Term audit', doc), trial = R.trials.all()[0]
    runtime.replaceGame(game)
    try {
      for (const score of [1.234, 100.1, 12345]) {
        game.state.album = [{ id: 'term-audit', did, name: 'Term audit', doc, P: score, at: 0, sig: [], named: [], slot: 0, stage: 3 }]
        const source = captureShare(game.state, { albumId: 'term-audit' })
        const trialHtml = renderToStaticMarkup(createElement(TrialBar, { id: trial.id, res: { a: game.analyzeDoc(doc), score, issues: [] } }))
        const cardHtml = renderToStaticMarkup(createElement(SigilCard, { source,
          style: { layout: 'card', palette: 'night', transparent: false, title: '', author: '', caption: '' }, artwork: null }))
        expect(trialHtml).toContain(`P ${fmtQuality(score)}`)
        expect(cardHtml).toContain(`P ${fmtQuality(score)}`)
      }
    } finally { runtime.replaceGame(original) }
  })
})
