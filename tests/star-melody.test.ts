import { expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { STAR_NOTES, StarMelody, TWINKLE, starDegree, starFrequency } from '../src/ui/stars/melody'

it('keeps pitch ordered by horizontal position and covers the theme in the first sky', () => {
  const stars = R.stars.all().filter(s => (s.sky ?? 'I') === 'I').sort((a, b) => a.x - b.x)
  expect(stars.map(s => starDegree(s.x))).toEqual([...stars.map(s => starDegree(s.x))].sort((a, b) => a - b))
  expect(new Set(stars.map(s => STAR_NOTES[starDegree(s.x)]))).toEqual(new Set(STAR_NOTES))
  expect(starDegree(170)).toBe(0)
  expect(starDegree(620)).toBe(4)
  expect(starFrequency(0)).toBeCloseTo(523.25113, 4)
  expect(starFrequency(4) / starFrequency(0)).toBeCloseTo(2 ** (7 / 12), 12)
})

it('fires only on completion of both phrases and requires a new complete tune to repeat', () => {
  const matcher = new StarMelody()
  expect(TWINKLE.map((n, i) => matcher.feed(n, i * 400))).toEqual([...Array(13).fill(false), true])
  expect(matcher.feed(0, 6000)).toBe(false)
  expect(TWINKLE.map((n, i) => matcher.feed(n, 6500 + i * 400)).filter(Boolean)).toHaveLength(1)
})

it('recovers after a wrong note, including overlapping repeated opening notes', () => {
  const matcher = new StarMelody()
  ;[0, 0, 4, 2, 0].forEach((n, i) => expect(matcher.feed(n, i)).toBe(false))
  expect(TWINKLE.map((n, i) => matcher.feed(n, 100 + i)).filter(Boolean)).toHaveLength(1)
})

it('clears unfinished phrases on interruption, time reversal and explicit sky reset', () => {
  for (const kind of ['pause', 'reverse', 'reset']) {
    const matcher = new StarMelody()
    TWINKLE.slice(0, 7).forEach((n, i) => matcher.feed(n, 1000 + i * 100))
    if (kind === 'reset') matcher.reset()
    const start = kind === 'pause' ? 10000 : kind === 'reverse' ? 0 : 2000
    expect(TWINKLE.slice(7).map((n, i) => matcher.feed(n, start + i * 100)).some(Boolean)).toBe(false)
  }
})
