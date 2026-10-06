import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import '../src/content'
import { importDesignPackage } from '../src/core/save/designPackage'
import { moveShapes } from '../src/core/sigil/ops'
import { R } from '../src/core/registry'
import { buildSnapIndex, snapMove } from '../src/ui/studio/snap'
import { PreviewEngine, requiresBackgroundPreview, unpackPreview } from '../src/ui/studio/preview'
import { Game } from '../src/core/economy/game'
import { analysisSnapshot } from '../src/ui/sigil/analysisSnapshot'

const bundle = importDesignPackage(readFileSync(new URL('./fixtures/moving-squares-player-code.txt', import.meta.url), 'utf8'))
const doc = bundle.designs[0].doc, ids = doc.shapes.slice(27).map(s => s.id)

it('routes the supplied assemblies to background analysis while small edits stay synchronous', () => {
  expect(doc.shapes).toHaveLength(54)
  expect(requiresBackgroundPreview(doc)).toBe(true)
  expect(requiresBackgroundPreview({ ...doc, shapes: doc.shapes.slice(0, 2) })).toBe(false)
  const nested = { shapes: [{ id: 'n1', seq: 1, prim: 'sub', p: { did: 1, cx: 0, cy: 0, r: .5, rot: 0 } }], nextSeq: 2 }
  expect(requiresBackgroundPreview(nested, id => id === 'd1' ? doc : undefined)).toBe(true)
  expect(requiresBackgroundPreview(nested, () => nested)).toBe(false)
})

it('keeps snapping and final background scoring consistent after a grouped move', () => {
  const keys = doc.shapes.slice(27).flatMap(s => R.primitives.must(s.prim).geom(s.p).snaps.map(s => s.p)).slice(0, 64)
  const idx = buildSnapIndex(doc, new Set(ids))
  const snapped = snapMove(keys, { x: -.07, y: .02 }, idx, .02)
  const moved = moveShapes(doc, ids, snapped.d)
  expect(moved.shapes.slice(0, 27)).toEqual(doc.shapes.slice(0, 27))
  expect(moved.shapes[27].p.cx).toBeCloseTo(doc.shapes[27].p.cx + snapped.d.x)
  const game = new Game(); game.state.ward = 6
  for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
  game.invalidate()
  const expected = game.analyzeDoc(moved)
  const packed = new PreviewEngine().compute({ id: 1, snapshot: analysisSnapshot(game), doc: moved, namedFound: [] })
  const actual = unpackPreview(packed)
  expect(actual.total).toBe(expected.total)
  expect(actual.cores.map(c => [c.core.id, c.value, c.muls])).toEqual(expected.cores.map(c => [c.core.id, c.value, c.muls]))
  expect(actual.lines).toEqual(expected.lines)
})
