import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc, type SigilAnalysis } from '../src/core/sigil/types'
import { BAL } from '../src/content/economy/balance'
import { t } from '../src/i18n'

let runtime: typeof import('../src/ui/runtime')
let RuleCards: typeof import('../src/ui/codex/Codex')['RuleCards']
let AnalysisPanel: typeof import('../src/ui/studio/AnalysisPanel')['AnalysisPanel']

beforeAll(async () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) },
  })
  runtime = await import('../src/ui/runtime')
  ;({ RuleCards } = await import('../src/ui/codex/Codex'))
  ;({ AnalysisPanel } = await import('../src/ui/studio/AnalysisPanel'))
})
beforeEach(() => {
  const game = new Game()
  game.state.ward = 4
  for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
  runtime.replaceGame(game)
})
afterAll(() => vi.unstubAllGlobals())

const cards = () => renderToStaticMarkup(createElement(RuleCards, { onPick: () => {}, fresh: new Set<string>() }))
const panel = (analysis: SigilAnalysis) => renderToStaticMarkup(createElement(AnalysisPanel, { analysis }))
const card = (html: string, id: string) => html.match(new RegExp(`<button[^>]*data-rule="${id.replaceAll('.', '\\.')}"[^>]*>[\\s\\S]*?</button>`))?.[0]
const confluence = () => {
  let doc = emptyDoc()
  doc = addShape(doc, 'circle', { cx: -0.25, cy: 0, r: 0.5 }).doc
  doc = addShape(doc, 'circle', { cx: 0.25, cy: 0, r: 0.5 }).doc
  doc = addShape(doc, 'tri', { cx: -0.45, cy: 0, R: 0.18, rot: Math.PI / 2 }).doc
  return addShape(doc, 'square', { cx: 0.45, cy: 0, R: 0.18, rot: Math.PI / 2 }).doc
}
const context = () => defaultContext({ wardTier: 4, capacity: 100, precision: 0.03, ruleState: id => runtime.game.state.rules[id] ?? 'unknown' })

describe('rule display coverage', () => {
  it('renders every registered player rule exactly once, excluding technical load settlement', () => {
    const shown = [...cards().matchAll(/data-rule="([^"]+)"/g)].map(m => m[1]).sort()
    const registered = R.rules.all().filter(r => r.id !== 'ld.settle').map(r => r.id).sort()
    expect(shown).toEqual(registered)
  })

  it('keeps confluence anonymous before discovery and reveals its card through the real discovery path', () => {
    runtime.game.state.rules['dv.confluence'] = 'unknown'
    runtime.game.invalidate()
    expect(card(cards(), 'dv.confluence')).toContain(t('codex.rule.unknown'))
    expect(card(cards(), 'dv.confluence')).not.toContain(t('rule.dv.confluence'))
    const before = analyze(confluence(), context())
    expect(before.unknown).toContain('dv.confluence')
    expect(before.output.magma).toBe(0)
    runtime.game.notice(before)
    const after = analyze(confluence(), context())
    expect(after.output.magma).toBeGreaterThan(0)
    expect(card(cards(), 'dv.confluence')).toContain(t('rule.dv.confluence'))
    expect(card(cards(), 'dv.confluence')).toContain(t('codex.state.mastered'))
  })

  it('retains the active confluence production line in the workshop', () => {
    const analysis = analyze(confluence(), context())
    expect(analysis.lines.find(l => l.rule === 'dv.confluence')?.value).toBeGreaterThan(0)
    expect(panel(analysis)).toContain(t('rule.dv.confluence'))
    expect(panel(analysis)).toContain(t('studio.phase.derive'))
  })

  it.each([
    ['ins.word', 'DEF'],
    ['ins.period', 'DEDEDE'],
    ['ins.mirror', 'DED'],
    ['ins.close', 'DEEF'],
  ])('shows %s even when its inscription house has no matching element', (id, text) => {
    const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc
    const b = BAL.inscription
    const ctx = { ...context(), ins: { slots: 36, cap: 3, a: b.a, p: b.p, capRatio: b.capRatio } }
    const analysis = analyze({ ...doc, ins: { text } }, ctx)
    expect(analysis.lines.find(l => l.rule === id)?.active).toBe(true)
    expect(analysis.ins!.houses.every(h => !h.applies)).toBe(true)
    expect(analysis.output).toEqual(analyze(doc, ctx).output)
    expect(panel(analysis)).toContain(t(R.rules.must(id).nameKey))
  })

  it('shows a newly found inscription rule before discovery even when its house has no target', () => {
    runtime.game.state.rules['ins.word'] = 'unknown'
    runtime.game.invalidate()
    const doc = { ...addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.6, rot: Math.PI / 2 }).doc, ins: { text: 'DEF' } }
    const b = BAL.inscription
    const ctx = { ...context(), ins: { slots: 36, cap: 3, a: b.a, p: b.p, capRatio: b.capRatio } }
    const analysis = analyze(doc, ctx)
    expect(analysis.unknown).toContain('ins.word')
    expect(analysis.ins!.houses.every(h => !h.applies)).toBe(true)
    expect(panel(analysis)).toContain(t('rule.ins.word'))
    expect(panel(analysis)).toContain(t('studio.line.new'))
    runtime.game.notice(analysis)
    expect(runtime.game.state.rules['ins.word']).toBe('mastered')
    expect(panel(analyze(doc, ctx))).not.toContain(t('studio.line.new'))
  })
})
