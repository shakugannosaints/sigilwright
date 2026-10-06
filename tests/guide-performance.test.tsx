import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { Game } from '../src/core/economy/game'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { game } from '../src/ui/runtime'
import { useStudio } from '../src/ui/studio/studioStore'
import { useUI } from '../src/ui/store'
import { Guide } from '../src/ui/guide/Guide'
import { guideGeometry, needsGuideGeometry, useGuideGeometry } from '../src/ui/guide/useGuideGeometry'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
// Zustand SSR deliberately reads initial state; use current fixture state only
// at this component boundary, without replacing any geometry or guide logic.
vi.mock('../src/ui/studio/studioStore', async importOriginal => {
  const m = await importOriginal<typeof import('../src/ui/studio/studioStore')>()
  return { ...m, useStudio: Object.assign((select: (s: ReturnType<typeof m.useStudio.getState>) => unknown) => select(m.useStudio.getState()), m.useStudio) }
})
vi.mock('../src/ui/store', async importOriginal => {
  const m = await importOriginal<typeof import('../src/ui/store')>()
  return { ...m, useUI: Object.assign((select: (s: ReturnType<typeof m.useUI.getState>) => unknown) => select(m.useUI.getState()), m.useUI) }
})
const initialGame = game.state, initialStudio = useStudio.getState(), initialUI = useUI.getState()
afterEach(() => { vi.restoreAllMocks(); game.state = initialGame; game.invalidate(); useStudio.setState(initialStudio); useUI.setState(initialUI) })
afterAll(() => vi.unstubAllGlobals())

it('never solves an unseen draft while rendering the disabled guide or changing its selection', () => {
  game.state = new Game().state; game.invalidate()
  const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
  useStudio.setState({ doc, designId: undefined, selection: [] })
  useUI.setState(s => ({ view: 'codex', settings: { ...s.settings, guide: false } }))
  const solve = vi.spyOn(game, 'analyzeDoc')
  expect(renderToStaticMarkup(<Guide />)).toBe('')
  useStudio.setState({ selection: [doc.shapes[0].id] })
  expect(renderToStaticMarkup(<Guide />)).toBe('')
  expect(solve).not.toHaveBeenCalled()
})

it('keeps early geometry tracking available even when the guide is hidden, and skips completed milestones', () => {
  const g = new Game()
  expect(needsGuideGeometry(g)).toBe(true)
  g.state.guide.done = ['g.core']
  expect(needsGuideGeometry(g)).toBe(true)
  g.state.guide.done.push('g.circum')
  expect(needsGuideGeometry(g)).toBe(false)
  for (const step of R.guide.all().filter(s => s.milestone && s.order >= R.guide.must('g.save').order)) {
    g.state.guide.done = [step.id]
    expect(needsGuideGeometry(g)).toBe(false)
  }
})

it('uses exactly the current settled ordinary preview, rejecting a changed document or context', () => {
  game.state = new Game().state; game.invalidate()
  const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
  const a = game.analyzeDoc(doc)
  expect(a.cores.length).toBeGreaterThan(0)
  expect(game.rememberDraftAnalysis(doc, undefined, a, game.geometryContextKey(), game.designsKey())).toBe(true)
  const solve = vi.spyOn(game, 'analyzeDoc')
  function Probe({ source = doc }) {
    const facts = useGuideGeometry(source, undefined, undefined, 'studio')
    return <output>{JSON.stringify(facts)}</output>
  }
  expect(renderToStaticMarkup(<Probe />)).toContain('true')
  expect(guideGeometry(a)).toEqual({ hasCore: true, hasCircum: a.cores.some(k => k.muls.some(m => m.rule === 'st.circum')) })
  expect(renderToStaticMarkup(<Probe source={addShape(doc, 'circle', { cx: 0, cy: 0, r: .5 }).doc} />)).not.toContain('true')
  game.state.ward = 2; game.invalidate('stats')
  expect(renderToStaticMarkup(<Probe />)).not.toContain('true')
  expect(solve).not.toHaveBeenCalled()
})
