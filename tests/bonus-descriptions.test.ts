import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { buildLeyModel, type LeyPoint, type LeyLine, type LeyModel } from '../src/core/ley/ley'
import { analyze } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'
import { leyRuleDesc, ruleDesc } from '../src/ui/kit/ruleText'
import { setLocale, t } from '../src/i18n'
import { LeyMap } from '../src/ui/ley/LeyMap'
import { InstanceBonuses } from '../src/ui/studio/GlobalBonuses'
import { useStudio } from '../src/ui/studio/studioStore'
import { SPELLCRAFT_EXAMPLES } from '../src/content/ley/spellcraft-examples'
import { fmtMul, fmtPct } from '../src/core/math/format'
import * as runtime from '../src/ui/runtime'

// SSR uses the initial store snapshot; render the current editor selection for instance checks.
vi.mock('../src/ui/studio/studioStore', async importOriginal => {
  const actual = await importOriginal<typeof import('../src/ui/studio/studioStore')>()
  return { ...actual, useStudio: Object.assign((selector: (s: ReturnType<typeof actual.useStudio.getState>) => unknown) => selector(actual.useStudio.getState()), actual.useStudio) }
})

const locales = ['zh-CN', 'en-US'] as const
beforeAll(() => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
})
afterAll(() => vi.unstubAllGlobals())
afterEach(() => setLocale('zh-CN'))

function readyGame() {
  const g = new Game()
  g.state.ward = 6
  g.state.life.unities = 2
  g.state.life.precisionBest = .01
  g.state.research.push('r.ley', 'r.ley2')
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  return g
}

function buyResearch(g: Game, id: string, levels = 2) {
  for (const parent of R.research.must(id).requires) if (!g.hasResearch(parent)) g.state.research.push(parent)
  g.invalidate()
  for (const [currency, cost] of Object.entries(g.researchCost(id))) g.state.res[currency] = cost.mul(100)
  const quote = g.researchBulk(id, levels)
  expect(quote.levels, id).toBe(levels)
  Object.assign(g.state.res, quote.cost)
  expect(g.researchN(id, levels), id).toBe(levels)
}

function buyUpgrade(g: Game, id: string, levels = 1) {
  const u = R.upgrades.must(id)
  g.state.res[u.currency] = g.upgradeCost(id).mul(100)
  g.state.res[u.currency] = g.upgradeBulk(id, levels).cost
  expect(g.buyUpgradeN(id, levels), id).toBe(levels)
}

function lightStar(g: Game, id: string) {
  if (g.state.stars.includes(id)) return
  const s = R.stars.must(id)
  for (const parent of s.requires) lightStar(g, parent)
  for (const research of s.requiresResearch ?? []) if (!g.hasResearch(research)) g.state.research.push(research)
  g.invalidate()
  g.state.res[g.starCurrency(id)] = g.starCost(id)
  expect(g.lightStar(id), id).toBe(true)
}

function leyModel(g: Game, id: string): LeyModel {
  const points: LeyPoint[] = [], lines: LeyLine[] = []
  if (id === 'ley.cross') {
    points.push({ id: 'hub', x: 0, y: 0, gen: true })
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI / 5, x = .6 * Math.cos(a), y = .6 * Math.sin(a)
      points.push({ id: `a${i}`, x, y, gen: true }, { id: `b${i}`, x: -x, y: -y, gen: true })
      lines.push({ id: `line${i}`, a: { x, y }, b: { x: -x, y: -y } })
    }
  } else {
    const xs = id === 'ley.ratio' ? [-.7, -.5, -.1, .2] : [-.9, -.6, -.3, 0, .3, .6, .9]
    xs.forEach((x, i) => points.push({ id: `p${i}`, x, y: 0, gen: true }))
    lines.push({ id: 'line', a: { x: -1, y: 0 }, b: { x: 1, y: 0 } })
  }
  const model = buildLeyModel(points, lines, g.leyCtx())
  expect(model.active).toHaveLength(lines.length)
  return model
}

describe('bonus descriptions follow settlement', () => {
  it.each(locales)('fills every registered law parameter in %s', locale => {
    setLocale(locale)
    const g = readyGame()
    for (const r of R.rules.all()) {
      const template = t(r.descKey), desc = ruleDesc(r, undefined, g.ctx())
      for (const key of Object.keys(r.params?.(g.ctx()) ?? {})) expect(template, `${r.id}.${key}`).toContain(`{${key}}`)
      expect(desc, r.id).not.toMatch(/\{\w+\}/)
    }
    for (const r of R.leyRules.all()) expect(leyRuleDesc(r, g.leyCtx()), r.id).not.toMatch(/\{\w+\}/)
  })

  it.each(locales)('retains applicable amplifier placeholders when strength is zero in %s', locale => {
    setLocale(locale)
    const ctx = readyGame().ctx()
    const zero = { ...ctx, tune: (key: string, fallback: number) => key.startsWith('amp.') && key.endsWith('.strength') ? 0 : ctx.tune(key, fallback) }
    for (const id of ['amp.wheel', 'amp.petals', 'amp.tangent', 'amp.align', 'amp.outlets']) {
      const rule = R.rules.must(id), params = rule.params!(zero)
      expect(Object.keys(params), id).toEqual(Object.keys(rule.params!(ctx)))
      expect(Object.values(params), id).toEqual(Object.keys(params).map(() => 0))
      expect(ruleDesc(rule, undefined, zero), id).not.toMatch(/\{\w+\}/)
    }
  })

  it.each(locales)('matches fixed star and upgrade multipliers to their effects in %s', locale => {
    setLocale(locale)
    for (const d of [...R.stars.all(), ...R.upgrades.all()]) {
      const mods = typeof d.mods === 'function' ? d.mods(1) : d.mods ?? []
      const multipliers = mods.filter(m => m.op === 'mul').map(m => m.value)
      if (['u.ink', 'u.condense', 'u.insight', 'f.fire'].includes(d.id)) multipliers.push(BAL.progression.upgradeMilestone.effect)
      for (const match of t(d.descKey).matchAll(/×\s*(\d+(?:\.\d+)?)/g)) expect(multipliers, d.id).toContain(Number(match[1]))
    }
  })

  for (const id of ['ley.line', 'ley.cross', 'ley.ratio']) it.each(locales)(`${id} follows purchased research and stars in %s`, locale => {
    setLocale(locale)
    const g = readyGame(), rule = R.leyRules.must(id), model = leyModel(g, id)
    const check = () => {
      const ctx = g.leyCtx(), desc = leyRuleDesc(rule, ctx), per = rule.params!(ctx).weight
      expect(desc).toContain(String(Number(per.toPrecision(3))))
      const proofs = rule.evidence(model.geometry, ctx)
      expect(proofs.length).toBeGreaterThan(0)
      if (id === 'ley.ratio') expect(proofs[0].parts!['ley.ratio']).toBeCloseTo(per * .5, 12)
      else for (const proof of proofs) expect(proof.weight).toBeCloseTo(per * (id === 'ley.line' ? BAL.ch5.supportCap : proof.tracks.length - 1), 12)
      expect(desc).not.toMatch(/\{\w+\}/)
      return per
    }
    const base = check()
    const research = R.research.must(`r.d.${id}`)
    expect(Number(research.show!(0).cur)).toBeCloseTo(base, 3)
    buyResearch(g, `r.d.${id}`)
    expect(check()).toBeGreaterThan(base)
    const studied = check()
    expect(Number(research.show!(g.researchLevel(research.id)).cur)).toBeCloseTo(studied, 3)
    lightStar(g, `s5.${id.split('.')[1]}`)
    expect(check()).toBeGreaterThan(studied)
  })

  it.each(locales)('renders current ley coefficients in the map and its search text in %s', locale => {
    setLocale(locale)
    const g = readyGame(), original = runtime.game
    buyResearch(g, 'r.d.ley.line')
    lightStar(g, 's5.line')
    runtime.replaceGame(g)
    try {
      const html = renderToStaticMarkup(createElement(LeyMap))
      for (const r of R.leyRules.all()) expect(html).toContain(`data-search-text="${leyRuleDesc(r, g.leyCtx())}"`)
      expect(html).not.toMatch(/\{(?:v|cap|tol|weight)\}/)
    } finally { runtime.replaceGame(original) }
  })

  it.each(locales)('shows amplifier leycraft beneficiaries and instance bonuses after buying the lens in %s', locale => {
    setLocale(locale)
    const g = readyGame(), original = runtime.game, studio = useStudio.getState(), e = SPELLCRAFT_EXAMPLES[0]
    g.state.research.push('r.amplifier', 'r.ley.tangent'); g.invalidate()
    const generator = g.createDesign('generator', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
    const amplifier = g.createDesign('amplifier', addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .4 }).doc)
    const points = e.points.slice(0, 2)
    g.setBlueprint({ nodes: points.map((p, i) => ({ id: p.id, type: 'sigil', design: i === 0 ? generator : amplifier, x: 0, y: 0 })), links: [] })
    g.setLey({ pos: Object.fromEntries(points.map(p => [p.id, { x: p.x, y: p.y }])), lines: e.strokes.slice(0, 2) })
    runtime.replaceGame(g)
    useStudio.setState({ designId: amplifier })
    try {
      for (const lens of [false, true]) {
        if (lens) buyUpgrade(g, 'rw.lens')
        const html = renderToStaticMarkup(createElement(LeyMap)), count = lens ? 2 : 1
        expect(html.match(/class="ley-mul"/g)).toHaveLength(count)
        expect(html).toContain(t('ley.spellcraft.beneficiaries', { n: count }))
        const instance = renderToStaticMarkup(createElement(InstanceBonuses))
        expect(instance).toContain(t('studio.bonuses.leyLens'))
        if (lens) {
          expect(instance).toContain(t('ley.spellcraft.title'))
          expect(instance).toContain(fmtPct(g.ley().spellcraft.bonus[points[1].id]))
          expect(instance).toContain(fmtMul(g.ley().mul[points[1].id]))
        } else expect(instance).not.toContain(t('ley.spellcraft.title'))
      }
    } finally { runtime.replaceGame(original); useStudio.setState(studio) }
  })

  it.each(locales)('shows the actual streamline sharing after its rewrite in %s', locale => {
    setLocale(locale)
    const g = readyGame(), rule = R.rules.must('st.stream')
    let doc = addShape(emptyDoc(), 'tri', { cx: -.2, cy: 0, R: .08, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'tri', { cx: .2, cy: 0, R: .08, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'arc', { x1: -.75, y1: 0, x2: .75, y2: 0, h: .75 }).doc
    doc = addShape(doc, 'arc', { x1: .75, y1: 0, x2: -.75, y2: 0, h: .75 }).doc
    for (const rewritten of [false, true]) {
      if (rewritten) buyUpgrade(g, 'rw.stream')
      const desc = ruleDesc(rule, undefined, g.ctx()), a = analyze(doc, g.ctx())
      const [base, smooth] = [...desc.matchAll(/(\d+(?:\.\d+)?)%/g)].map(m => Number(m[1]) / 100)
      const power = Number(desc.match(/m\^(\d+(?:\.\d+)?)/)![1])
      expect(power).toBe(rewritten ? .5 : 1)
      expect(a.cores).toHaveLength(2)
      for (const c of a.cores) expect(c.muls.find(m => m.rule === rule.id)!.mul).toBeCloseTo(1 + (base + smooth) / 2 ** power)
    }
  })

  it.each(locales)('shows both cores receiving the rewritten petal bonus in %s', locale => {
    setLocale(locale)
    const g = readyGame(), rule = R.rules.must('st.petal')
    let doc = addShape(emptyDoc(), 'rose', { cx: 0, cy: 0, R: .98, rot: Math.PI / 2, n: 3 }).doc
    doc = addShape(doc, 'tri', { cx: 0, cy: .62, R: .07, rot: Math.PI / 2 }).doc
    doc = addShape(doc, 'tri', { cx: 0, cy: .82, R: .06, rot: Math.PI / 2 }).doc
    expect(ruleDesc(rule, undefined, g.ctx())).toMatch(/(?:最多容纳|at most) 1/)
    expect(analyze(doc, g.ctx()).lines.find(l => l.rule === rule.id)?.active).toBeFalsy()
    buyUpgrade(g, 'rw.petal')
    const desc = ruleDesc(rule, undefined, g.ctx()), mul = Number(desc.match(/×(\d+(?:\.\d+)?)/)![1])
    expect(desc).toMatch(/(?:最多容纳|at most) 2/)
    const cores = analyze(doc, g.ctx()).cores
    expect(cores).toHaveLength(2)
    for (const c of cores) expect(c.muls.find(m => m.rule === rule.id)!.mul).toBeCloseTo(mul)
  })

  it.each(locales)('matches aether growth and linear embedding efficiency after two purchases in %s', locale => {
    setLocale(locale)
    const g = readyGame(), before = g.stats.getD('aether.mul')
    const effect = Number(t('up.law.aether.desc').match(/×(\d+(?:\.\d+)?)/)![1])
    buyUpgrade(g, 'u.law.aether', 2)
    expect(g.stats.getD('aether.mul').div(before).toNumber()).toBeCloseTo(effect ** 2)
    const efficiency = g.ctx().tune('core.sub.eff', BAL.rules.sub.base)
    buyUpgrade(g, 'a.eff', 2)
    const per = Number(t('up.a.eff.desc').match(/(\d+(?:\.\d+)?)%/)![1]) / 100
    expect(g.ctx().tune('core.sub.eff', BAL.rules.sub.base) / efficiency).toBeCloseTo(1 + per * 2)
    expect(ruleDesc(R.rules.must('core.sub'), undefined, g.ctx())).toContain(String(Number(g.ctx().tune('core.sub.eff', BAL.rules.sub.base).toPrecision(3))))
  })

  it.each(locales)('labels echo research as strength rather than a decay-dependent multiplier in %s', locale => {
    setLocale(locale)
    const g = readyGame(), research = R.research.must('r.d.echo')
    buyResearch(g, research.id)
    buyUpgrade(g, 'rw.echo')
    const shown = research.show!(g.researchLevel(research.id)).cur
    const strength = Number(shown.match(/a = (\d+(?:\.\d+)?)/)![1])
    expect(strength).toBeCloseTo(g.ctx().tune('st.echo.a', BAL.rules.echo.base))
    const desc = ruleDesc(R.rules.must('st.echo'), undefined, g.ctx())
    expect(desc).toContain(String(strength))
    expect(desc).toContain('0.7')
    expect(shown).not.toContain('×')
  })
})
