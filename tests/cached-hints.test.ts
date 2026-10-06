import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'
import { addShape } from '../src/core/sigil/ops'
import { emptyDoc } from '../src/core/sigil/types'
import { findResonance } from '../src/core/sigil/resonance'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'
import { packPreview, PreviewEngine } from '../src/ui/studio/preview'
import { PreviewCache, previewHintsKey } from '../src/ui/studio/previewCache'

afterEach(() => vi.restoreAllMocks())
it('preserves the original resonance hints without repeating strict analysis or curve qualification', () => {
  const g = new Game(); g.state.ward = 6; g.state.research = R.research.all().map(r => r.id)
  g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  g.state.rules['st.incircle'] = 'unknown'; g.state.life.precisionBest = .02; g.invalidate()
  const doc = addShape(addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc, 'circle', { cx: 0, cy: 0, r: .34 }).doc
  const strict = g.analyzeDoc(doc), expected = findResonance(doc, g.ctx(), strict)
  expect(expected.length).toBeGreaterThan(0)
  const request = { id: 1, snapshot: analysisSnapshot(g), doc, namedFound: [], base: packPreview(1, strict) }
  const compute = vi.spyOn(Game.prototype, 'analyzeDoc'), qualify = vi.spyOn(Game.prototype, 'curveQuality')
  const detectors = R.named.all().map(named => vi.spyOn(named, 'detect'))
  const engine = new PreviewEngine(), base = engine.hintBase(request)
  expect(compute).not.toHaveBeenCalled(); expect(qualify).not.toHaveBeenCalled()
  for (const detector of detectors) expect(detector).not.toHaveBeenCalled()
  expect(engine.hints(request, base)).toEqual(expected)
  expect(compute).not.toHaveBeenCalled(); expect(qualify).not.toHaveBeenCalled()
})

it('keys cached hints by geometry, references and found named figures, independent of inscription and found order', () => {
  const doc = emptyDoc(), key = previewHintsKey(doc, 'ctx', 'deps', 'd1', ['b', 'a'])
  expect(previewHintsKey({ ...doc, ins: { text: 'ABC' } }, 'ctx', 'deps', 'd1', ['a', 'b'])).toBe(key)
  for (const mismatch of [previewHintsKey(doc, 'other', 'deps', 'd1', ['a', 'b']),
    previewHintsKey(doc, 'ctx', 'edited-child', 'd1', ['a', 'b']), previewHintsKey(doc, 'ctx', 'deps', 'd1', ['a'])])
    expect(mismatch).not.toBe(key)
})

it('retains an empty hint result and bounds both hint history and oversized highlight lists', () => {
  const cache = new PreviewCache(); cache.putHints('solved', [])
  expect(cache.getHints('solved')).toEqual([])
  for (const key of ['a', 'b', 'c', 'd']) cache.putHints(key, [])
  expect(cache.getHints('solved')).toBeUndefined()
  cache.putHints('huge', [{ kind: 'named', id: 'test', deviation: .01, shapes: Array(20_001).fill('s1') }])
  expect(cache.getHints('huge')).toBeUndefined(); expect(cache.getHints('d')).toEqual([])
})
