import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'

describe('settled geometry retains complete recognition semantics', () => {
  it.each(R.named.all().filter(def => def.sample).map(def => [def.id, def.sample!] as const))(
    'matches a fresh full analysis for %s', (_id, sample) => {
      const g = new Game()
      g.state.ward = 6
      g.state.research = R.research.all().map(r => r.id)
      g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
      g.state.upgrades['u.capacity'] = 100; g.invalidate()
      const id = g.createDesign('recognition sample', sample()), doc = g.state.designs[id].doc
      const expected = g.analyzeDoc(doc, id)
      const production = g.productionShape(id)!
      expect(g.peekAnalysis(id)).toBeUndefined()
      const actual = g.analysisFor(id)!
      for (const key of ['kind', 'output', 'm', 'T', 'load', 'cores', 'lines', 'unknown', 'pending', 'named',
        'eta', 'capacity', 'geometricFour', 'symmetry', 'ins'] as const)
        expect(actual[key]).toEqual(expected[key])
      expect(production.output).toEqual(expected.output)
      expect(g.peekAnalysis(id)).toBe(actual)
      expect(g.analysisFor(id)).toBe(actual)
    }, 30000)
})
