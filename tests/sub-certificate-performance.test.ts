import { describe, expect, it, vi } from 'vitest'
import '../src/content'
import { BAL } from '../src/content/economy/balance'
import { Game } from '../src/core/economy/game'
import { emptyDoc } from '../src/core/sigil/types'

function setup() {
  const g = new Game()
  g.state.ward = 4
  g.state.research.push('r.sub')
  g.invalidate()
  return g
}

describe('permanent curve certificate checks', () => {
  it('does not reprove an earned ability on load or after a library change', () => {
    const g = setup()
    g.state.flags['ability.subCurve'] = 1
    const benchmark = vi.spyOn(g, 'bestCurveP').mockImplementation(() => { throw new Error('unnecessary full-library benchmark') })
    g.checkUnlocks()
    g.createDesign('new drawing', emptyDoc())
    g.checkUnlocks()
    expect(benchmark).not.toHaveBeenCalled()
    expect(g.state.flags['ability.subCurve']).toBe(1)
  })

  it('still proves and awards a missing ability, then preserves it', () => {
    const g = setup()
    const benchmark = vi.spyOn(g, 'bestCurveP').mockReturnValue(BAL.ch4.unity.designP)
    g.checkUnlocks()
    expect(benchmark).toHaveBeenCalledOnce()
    expect(g.state.flags['ability.subCurve']).toBe(1)
    g.createDesign('changed drawing', emptyDoc())
    g.checkUnlocks()
    expect(benchmark).toHaveBeenCalledOnce()
  })

  it('rechecks an unearned ability after geometry changes', () => {
    const g = setup()
    const benchmark = vi.spyOn(g, 'bestCurveP').mockReturnValue(0)
    g.checkUnlocks()
    expect(g.state.flags['ability.subCurve']).toBeUndefined()
    benchmark.mockReturnValue(BAL.ch4.unity.designP)
    g.createDesign('qualifying drawing', emptyDoc())
    g.checkUnlocks()
    expect(benchmark).toHaveBeenCalledTimes(2)
    expect(g.state.flags['ability.subCurve']).toBe(1)
  })
})
