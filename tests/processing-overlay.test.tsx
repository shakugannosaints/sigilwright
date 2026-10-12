import { renderToStaticMarkup } from 'react-dom/server'
import { afterAll, afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import * as processing from '../src/core/ink/processing'
import { emptyDoc } from '../src/core/sigil/types'
import { game } from '../src/ui/runtime'
import { useStudio } from '../src/ui/studio/studioStore'
import { ProcessingOverlay } from '../src/ui/studio/ProcessingPreview'
import { processingExamples } from './fixtures/processingExamples'

vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }))
// React server rendering reads Zustand's initial snapshot rather than subscribing.
const previous = game.state, studio = useStudio.getInitialState(), previousStudio = { ...studio }
afterEach(() => { game.state = previous; game.invalidate(); Object.assign(studio, previousStudio); vi.restoreAllMocks() })
afterAll(() => vi.unstubAllGlobals())

it('does not analyze a hidden processing preview or a paused drawing, and still evaluates an explicitly requested overlay', () => {
  game.state = new Game().state
  game.state.ward = 6; game.state.research = R.research.all().filter(r => !r.disabled).map(r => r.id)
  game.state.inkWorld = { version: 1, enteredAt: 0, sourceId: 'd0', sourceDoc: emptyDoc(),
    usage: { capacity: 355, precision: .00001, symCap: 20, junctionCap: 20, ward: 6, subDepth: 10 } }
  game.invalidate()
  Object.assign(studio, { doc: processingExamples().closed, solveEnabled: true, processingRecipe: undefined })
  const analyze = vi.spyOn(processing, 'analyzeProcessing')
  expect(renderToStaticMarkup(<ProcessingOverlay kind="generator" />)).toBe('')
  Object.assign(studio, { solveEnabled: false, processingRecipe: 'fire' })
  expect(renderToStaticMarkup(<ProcessingOverlay kind="processing" />)).toBe('')
  expect(analyze).not.toHaveBeenCalled()
  Object.assign(studio, { solveEnabled: true })
  renderToStaticMarkup(<ProcessingOverlay kind="generator" />)
  expect(analyze).toHaveBeenCalledTimes(1)
  Object.assign(studio, { processingRecipe: undefined })
  renderToStaticMarkup(<ProcessingOverlay kind="processing" />)
  expect(analyze).toHaveBeenCalledTimes(2)
})
