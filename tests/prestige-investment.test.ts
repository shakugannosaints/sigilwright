import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import Decimal from 'break_eternity.js'
import { describe, expect, it } from 'vitest'
import '../src/content'
import { Game } from '../src/core/economy/game'
import { deserialize, serialize } from '../src/core/save/save'
import { previewInvestment } from '../src/ui/shell/prestige-investment'

describe('chapter-available reset investment explanation', () => {
  it('uses the actual first-reforge reward for the open star chart instead of hidden chapter-II upgrades', () => {
    const g = new Game(deserialize(gunzipSync(readFileSync('docs/reviews/2026-10-04/economy-v3/reset-target-observation/native-input.txt.gz')).toString()))
    const preview = g.prestigePreview('reforge', { recovery: false }), before = serialize(g.state)
    expect(preview.gain.toString()).toBe('35')
    const shown = previewInvestment(g, preview)
    expect(shown.targetVisible).toBe(false)
    expect(shown.affordable).toEqual([])
    expect(shown.star?.id).toBe('s.dawn')
    expect(shown.starCost?.toString()).toBe('1')
    expect(shown.starFunded).toBe(true)
    expect(serialize(g.state)).toBe(before)
  })
  it('keeps the visible star-forge target in chapter II', () => {
    const g = new Game(); g.state.ward = 2; g.state.res.stardust = new Decimal(5000)
    const shown = previewInvestment(g, g.prestigePreview('reforge', { recovery: false }))
    expect(shown.targetVisible).toBe(true)
    expect(shown.affordable).toContain('f.fire')
    expect(shown.star).toBeUndefined()
  })
  it('follows real star prerequisites and does not call an unfunded next star affordable', () => {
    const g = new Game(); g.state.stars.push('s.dawn'); g.state.res.stardust = new Decimal(1)
    const shown = previewInvestment(g, g.prestigePreview('reforge', { recovery: false }))
    expect(shown.star?.id).toBe('s.ward')
    expect(shown.starCost?.toString()).toBe('2')
    expect(shown.starFunded).toBe(false)
  })
})
