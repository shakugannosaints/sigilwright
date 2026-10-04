import { expect, it } from 'vitest'
import { PACING_TARGET, pacingVerdict } from '../tools/simulator/pacing-target'

it('keeps duration descriptive for the actual skilled cohort', () => {
  expect(PACING_TARGET.cohort).toBe('skilled')
  for (const hours of [1, 100, 200, 500]) expect(pacingVerdict(hours, true, 'skilled')).toBe('reference')
})

it('does not turn an unfinished run into a duration comparison', () => {
  expect(pacingVerdict(200, false, 'skilled')).toBe('incomplete')
  expect(pacingVerdict(100, true, 'extreme')).toBe('comparison')
})
