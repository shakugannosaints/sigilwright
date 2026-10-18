import { afterEach, expect, it, vi } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { R } from '../src/core/registry'

afterEach(() => vi.restoreAllMocks())
function setup(first: number, second: number) {
  const g = new Game(), familiars = R.familiars.all().filter(f => f.nextIn && !f.pauseReason).slice(0, 2)
  g.state.flags.altar = 1
  vi.spyOn(g, 'hasGrant').mockReturnValue(true)
  vi.spyOn(g, 'familiarEnabled').mockImplementation(id => familiars.some(f => f.id === id))
  vi.spyOn(g, 'upgradeMaxed').mockReturnValue(false)
  const a = vi.spyOn(familiars[0], 'nextIn').mockReturnValue(first), b = vi.spyOn(familiars[1], 'nextIn').mockReturnValue(second)
  return { g, a, b, wake: () => (g as unknown as { automationWake(): number }).automationWake() }
}

it.each([0, .1, .499999999])('stops redundant forecasts at an already-due half-second pulse, phase %s', phase => {
  const { g, b, wake } = setup(0, 100)
  g.state.automationPhase = phase
  expect(wake()).toBe(.5 - phase)
  expect(b).not.toHaveBeenCalled()
})

it('still inspects all future ETAs and preserves the original event-clock rounding', () => {
  const { g, a, b, wake } = setup(1.3, .72)
  g.state.automationPhase = .1
  expect(wake()).toBe(Math.max(1, Math.ceil((.72 + .1 - 1e-9) / .5)) * .5 - .1)
  expect(a).toHaveBeenCalledOnce(); expect(b).toHaveBeenCalledOnce()
})

it('does not wake when no eligible familiar or passive threshold can act', () => {
  const { wake } = setup(Infinity, Infinity)
  expect(wake()).toBe(Infinity)
})

it.each([NaN, -Infinity])('retains the existing rejection of a non-finite ETA %s', time => {
  const { wake } = setup(time, 0)
  expect(wake()).toBe(Infinity)
})
