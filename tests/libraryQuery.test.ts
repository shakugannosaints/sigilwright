import { describe, expect, it } from 'vitest'
import Decimal from 'break_eternity.js'
import '../src/content'
import { analyze, defaultContext } from '../src/core/sigil/analyze'
import { emptyDoc } from '../src/core/sigil/types'
import { defaultLibraryQuery, queryLibrary, type LibraryQuery } from '../src/ui/blueprint/libraryQuery'

const base = analyze(emptyDoc(), defaultContext())
const row = (id: string, rate: string | number, elements: string[] = [], kind: 'generator' | 'amplifier' = 'generator') => ({
  id, rate: new Decimal(rate), analysis: { ...base, kind, output: { ...base.output, ...Object.fromEntries(elements.map(e => [e, 1])) } },
})
const entries = [row('slow', 10, ['fire']), row('mixed', 30, ['fire', 'water']), row('water', 20, ['water']), row('amp', 0, [], 'amplifier')]
const ids = (p: Partial<LibraryQuery> = {}) => queryLibrary(entries, { ...defaultLibraryQuery(), ...p }).map(x => x.id)

describe('library filters and absolute output sorting', () => {
  it('keeps the full saved order by default', () => expect(ids()).toEqual(['slow', 'mixed', 'water', 'amp']))
  it('filters categories', () => expect(ids({ kind: 'amplifier' })).toEqual(['amp']))
  it('matches any selected output element', () => {
    expect(ids({ elements: ['water'] })).toEqual(['mixed', 'water'])
    expect(ids({ elements: ['fire', 'water'] })).toEqual(['slow', 'mixed', 'water'])
  })
  it('combines category, elements and sorting', () => {
    expect(ids({ kind: 'generator', elements: ['fire'], sort: 'desc' })).toEqual(['mixed', 'slow'])
    expect(ids({ kind: 'amplifier', elements: ['water'] })).toEqual([])
  })
  it('sorts absolute per-instance output in both directions', () => {
    expect(ids({ sort: 'desc' })).toEqual(['mixed', 'water', 'slow', 'amp'])
    expect(ids({ sort: 'asc' })).toEqual(['slow', 'water', 'mixed', 'amp'])
  })
  it('preserves stable ties and the saved array', () => {
    const tied = [row('first', 50), row('second', 50), row('third', 10)]
    const before = tied.slice()
    expect(queryLibrary(tied, { ...defaultLibraryQuery(), sort: 'desc' }).map(x => x.id)).toEqual(['first', 'second', 'third'])
    expect(tied).toEqual(before)
  })
  it('compares astronomical output without conversion to native numbers', () => {
    const huge = [row('smaller', '1e1000'), row('larger', '1e2000')]
    expect(queryLibrary(huge, { ...defaultLibraryQuery(), sort: 'desc' }).map(x => x.id)).toEqual(['larger', 'smaller'])
  })
  it('sorts amplifiers by multiplier in a separate group', () => {
    const low = { ...row('low', 0, [], 'amplifier'), analysis: { ...base, kind: 'amplifier' as const, m: 2 } }
    const high = { ...row('high', 0, [], 'amplifier'), analysis: { ...base, kind: 'amplifier' as const, m: 50 } }
    const all = [low, row('generator', 1), high]
    expect(queryLibrary(all, { ...defaultLibraryQuery(), sort: 'desc' }).map(x => x.id)).toEqual(['generator', 'high', 'low'])
    expect(queryLibrary(all, { ...defaultLibraryQuery(), kind: 'amplifier', sort: 'asc' }).map(x => x.id)).toEqual(['low', 'high'])
  })
  it('shows unavailable analyses only when matching the full library', () => {
    const missing = [{ id: 'missing', rate: new Decimal(0) }]
    expect(queryLibrary(missing, defaultLibraryQuery())).toHaveLength(1)
    expect(queryLibrary(missing, { ...defaultLibraryQuery(), elements: ['fire'] })).toHaveLength(0)
  })
  it('sorts by selected-element production, including multiple elements and huge independent aether', () => {
    const a = { ...row('mixed', '1e300', ['fire', 'water', 'aether']), rates: { fire: new Decimal(2), water: new Decimal(3), aether: new Decimal('1e300') } }
    const b = { ...row('fire', 10, ['fire']), rates: { fire: new Decimal(10) } }
    const entries = [a, b]
    const select = (elements: LibraryQuery['elements']) => queryLibrary(entries, { ...defaultLibraryQuery(), elements, sort: 'desc' }).map(x => x.id)
    expect(select([])).toEqual(['mixed', 'fire'])
    expect(select(['fire'])).toEqual(['fire', 'mixed'])
    expect(select(['fire', 'water'])).toEqual(['fire', 'mixed'])
    expect(select(['fire', 'aether'])).toEqual(['mixed', 'fire'])
  })
})
