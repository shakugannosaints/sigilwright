import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { emptyDoc } from '../src/core/sigil/types'
import { addShape } from '../src/core/sigil/ops'
import * as tips from '../src/ui/kit/Tip'
import { t } from '../src/i18n'

const curveStatus = vi.hoisted(() => ({ pending: false, error: false, retry: vi.fn() }))
vi.mock('../src/ui/stars/useCurveScores', () => ({ useCurveScores: () => curveStatus }))
// SSR must read the current seeded stores, rather than Zustand's initial snapshot.
vi.mock('../src/ui/store', async importOriginal => {
  const original = await importOriginal<typeof import('../src/ui/store')>()
  return { ...original, useUI: Object.assign((select: (s: ReturnType<typeof original.useUI.getState>) => unknown) => select(original.useUI.getState()), original.useUI) }
})
vi.mock('../src/ui/studio/studioStore', async importOriginal => {
  const original = await importOriginal<typeof import('../src/ui/studio/studioStore')>()
  return { ...original, useStudio: Object.assign((select: (s: ReturnType<typeof original.useStudio.getState>) => unknown) => select(original.useStudio.getState()), original.useStudio) }
})

let runtime: typeof import('../src/ui/runtime')
let studio: typeof import('../src/ui/studio/studioStore')
let trialBar: typeof import('../src/ui/studio/TrialBar')
let analysisPanel: typeof import('../src/ui/studio/AnalysisPanel')
let globalBonuses: typeof import('../src/ui/studio/GlobalBonuses')
let stars: typeof import('../src/ui/stars/Stars')
beforeAll(async () => {
  const storage = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k) })
  runtime = await import('../src/ui/runtime')
  studio = await import('../src/ui/studio/studioStore')
  trialBar = await import('../src/ui/studio/TrialBar')
  analysisPanel = await import('../src/ui/studio/AnalysisPanel')
  globalBonuses = await import('../src/ui/studio/GlobalBonuses')
  stars = await import('../src/ui/stars/Stars')
})
beforeEach(() => {
  runtime.replaceGame(new Game())
  studio.useStudio.getState().set({ trial: undefined, doc: emptyDoc(), designId: undefined })
  curveStatus.pending = false; curveStatus.error = false
})
afterEach(() => vi.restoreAllMocks())
afterAll(() => vi.unstubAllGlobals())

describe('stable layout while recalculating', () => {
  it('renders the trial constraints and disabled action before its first result', () => {
    const html = renderToStaticMarkup(createElement(trialBar.TrialBar, { id: 't.bloom', pending: true }))
    expect(html).toMatch(/class="trial-bar panel\s*" aria-busy="true"/)
    expect(html).toContain('class="tr-rules"')
    expect(html).toContain(t('trial.score'))
    expect(html).toMatch(/class="mono tr-num\s*">—<\/span>/)
    expect(html.match(/<button[^>]*class="btn primary tr-go"[^>]*>/)?.[0]).toContain('disabled')
  })

  it('keeps a previous trial score visible but allows submission only after recalculation', () => {
    const res = { a: runtime.game.analyzeDoc(emptyDoc()), score: 123, issues: [] }
    const render = (pending: boolean) => renderToStaticMarkup(createElement(trialBar.TrialBar, { id: 't.bloom', res, pending }))
    expect(render(true)).toContain('P 123')
    expect(render(true).match(/<button[^>]*class="btn primary tr-go"[^>]*>/)?.[0]).toContain('disabled')
    expect(render(false).match(/<button[^>]*class="btn primary tr-go"[^>]*>/)?.[0]).not.toContain('disabled')
  })

  it('keeps generator rows and rate breakdown mounted during a pending preview', () => {
    const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
    studio.useStudio.getState().set({ doc })
    const analysis = runtime.game.analyzeDoc(doc)
    expect(analysis.total).toBeGreaterThan(0)
    for (const pending of [false, true]) {
      const html = renderToStaticMarkup(createElement(analysisPanel.AnalysisPanel, { analysis, pending }))
      expect(html).toContain('class="an-els"')
      expect(html).toContain('class="an-rate-bd mono"')
    }
  })

  it('keeps all unlocked reset panels without scoring drawings on the main thread while busy', () => {
    const g = runtime.game
    g.state.ward = 6; g.invalidate()
    curveStatus.pending = true
    const scoring = vi.spyOn(g, 'bestCurveP')
    const payouts = [vi.spyOn(g, 'reforgeGain'), vi.spyOn(g, 'ascendGain'), vi.spyOn(g, 'unityGain')]
    const preview = vi.spyOn(g, 'prestigePreview')
    const html = renderToStaticMarkup(createElement(stars.Stars))
    expect(html).toContain('class="reforge panel" aria-busy="true"')
    expect(html).toContain('class="reforge ascend panel" aria-busy="true"')
    expect(html).toContain('class="reforge ascend unity panel" aria-busy="true"')
    expect(html.match(/<button[^>]*class="btn primary"[^>]*>/g)).toHaveLength(3)
    expect(html.match(/<button[^>]*class="btn primary"[^>]*>/g)?.every(tag => tag.includes('disabled'))).toBe(true)
    expect(scoring).not.toHaveBeenCalled()
    expect(preview).not.toHaveBeenCalled()
    for (const payout of payouts) expect(payout).not.toHaveBeenCalled()
  })

  it('keeps the effective bonus section present in the global tab while updating', () => {
    const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
    const analysis = runtime.game.analyzeDoc(doc)
    const help = vi.spyOn(tips, 'Help')
    for (const pending of [false, true]) {
      help.mockClear()
      const html = renderToStaticMarkup(createElement(globalBonuses.GlobalBonuses, { analysis, pending }))
      expect(html).toContain(t('studio.bonuses.effective'))
      expect(html).toContain('data-wiki-section="studio.bonuses.effective.help"')
      expect(help.mock.calls.map(([props]) => props)).toContainEqual(expect.objectContaining({
        article: 'workshop-analysis', section: 'studio.bonuses.effective.help', children: t('studio.bonuses.effective.help'),
      }))
    }
  })
})
