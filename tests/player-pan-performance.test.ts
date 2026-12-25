import { readFileSync } from 'node:fs'
import { beforeAll, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { executeTestCode } from '../src/content/testing/cheats'
import { importDesignPackage } from '../src/core/save/designPackage'
import { deserialize, serialize } from '../src/core/save/save'
import { requiresBackgroundPreview } from '../src/ui/studio/preview'

const bundle = () => importDesignPackage(readFileSync(new URL('./fixtures/player-pan.swdp.txt', import.meta.url), 'utf8').trim())
let g: Game, id: string

// Graduation presets are the shared input; each regression checks its own work.
beforeAll(() => {
  g = new Game()
  executeTestCode(g, 'whosyourdaddy')
  id = g.importDesignBundle(bundle()).roots[0]
})

it('settles the supplied Pan using independent strokes for junctions', () => {
  const doc = g.state.designs[id].doc
  expect(doc.shapes).toHaveLength(295)
  expect(requiresBackgroundPreview(doc)).toBe(true)
  const a = g.analysisFor(id)!
  expect(a.cores).toHaveLength(43)
  expect(a.features.points).toHaveLength(929)
  // 485 points have three outline names, 420 have only two physical strokes.
  expect(a.features.points.filter(p => p.geometryIds!.length >= 3)).toHaveLength(485)
  expect(a.junctions).toBe(65)
  expect(a.total).toBeCloseTo(517889413.14257056, 5)
  expect(g.economicForDesign(id)!.total.toNumber()).toBeCloseTo(517886273.12336564, 5)
  expect(g.curveQuality(doc).eligible).toBe(true)
})

it('reuses ley roles across ordinary flow invalidations and matches a restored save', () => {
  const before = g.ley(), points = vi.spyOn(g, 'leyPoints')
  for (let i = 0; i < 10; i++) { g.invalidate('flow'); expect(g.ley()).toBe(before) }
  expect(points).not.toHaveBeenCalled()
  expect(g.ley()).toEqual(new Game(deserialize(serialize(g.state))).ley())
})
