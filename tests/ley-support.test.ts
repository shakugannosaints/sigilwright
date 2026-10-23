import { describe, expect, it } from 'vitest'
import '../src/content'
import { R } from '../src/core/registry'
import { analyzeLey, chord, type LeyCtx, type LeyLine, type LeyPoint } from '../src/core/ley/ley'
import { leyWitnesses } from '../src/core/ley/incidence'
import { settleLey, type LeyEvidence } from '../src/core/ley/support'
import { makeArc, tangentStroke } from '../src/core/ley/geometry'
import { SPELLCRAFT_EXAMPLES } from '../src/content/ley/spellcraft-examples'
import { drawArc } from '../src/ui/ley/drawing'
import { analyzeSpellcraft } from '../src/core/ley/spellcraft'

const point = (id: string, x: number, y = 0): LeyPoint => ({ id, x, y, gen: true })
const ctx: LeyCtx = { tol: .003, maxLines: 24, tune: (_key, base) => base, namedActive: () => true,
  spellcraft: { tangent: true, orbit: true, junction: true, strength: 1, familyStrength: { tangent: 1, orbit: 1, junction: 1 }, crossingValue: .5 } }
const run = (points: LeyPoint[], lines: LeyLine[], context = ctx) => analyzeLey(points, lines, context, R.leyRules.all(), R.leyNamed.all())
const evidence = (weight: number, family = 'test', tracks = [0]): LeyEvidence => ({ family, weight, tracks, receivers: [0], witnesses: [0, 1] })
const compare = (a: Record<string, number>, b: Record<string, number>) => {
  expect(Object.keys(a).sort()).toEqual(Object.keys(b).sort())
  for (const id of Object.keys(a)) expect(a[id], id).toBeCloseTo(b[id], 12)
}

describe('common ley support', () => {
  it('reports supporting strokes across basic crossings, spellcraft and merged tracks', () => {
    const example = SPELLCRAFT_EXAMPLES.find(e => e.id === 'combined')!
    const all = run(example.points, example.strokes)
    expect(new Set(all.supportingLines)).toEqual(new Set(example.strokes.map(l => l.id)))
    const limited = run(example.points, example.strokes, { ...ctx, maxLines: 1 })
    expect(limited.supportingLines).toEqual([example.strokes[0].id])

    const points = [point('c', 0), point('a', .4), point('b', 0, .4)]
    const strokes: LeyLine[] = [{ id: 'h', a: point('', -.2), b: points[1], kind: 'segment' },
      { id: 'v', a: point('', 0, -.2), b: points[2], kind: 'segment' }]
    const crossing = run(points, strokes, { ...ctx, spellcraft: undefined })
    expect(crossing.model.active).toHaveLength(0)
    expect(new Set(crossing.supportingLines)).toEqual(new Set(['h', 'v']))
    const split = run([point('a', -.4), point('b', 0), point('c', .4)], [
      { id: 'left', kind: 'segment', a: point('', -.6), b: point('', .1) },
      { id: 'right', kind: 'segment', a: point('', -.1), b: point('', .6) },
    ])
    expect(new Set(split.supportingLines)).toEqual(new Set(['left', 'right']))
  })

  it('takes the strongest receiver/partner/track share, then settles both diminishing roots', () => {
    const points = [point('a', -.4), point('b', .4)]
    const result = settleLey(points, [evidence(2, 'basic'), evidence(3, 'named.grid'), evidence(1, 'orbit', [1])])
    // Distinct tracks add 3 + 1; the weaker proof on track 0 contributes zero.
    const score = 2 * (Math.sqrt(5) - 1), expected = 1 + 3 * (Math.sqrt(1 + score) - 1)
    expect(result.mul[0]).toBeCloseTo(expected, 12)
    expect(result.mul[1]).toBe(1)
    expect(result.familyBonus.basic[0]).toBe(0)
    expect(result.familyBonus['named.grid'][0]).toBeCloseTo((expected - 1) * .75, 12)
    expect(result.familyBonus.orbit[0]).toBeCloseTo((expected - 1) * .25, 12)
  })

  it('duplicates split attribution while keeping the same numerical support', () => {
    const points = [point('a', -.4), point('b', .4)], base = settleLey(points, [evidence(3)])
    const repeated = settleLey(points, [evidence(3, 'first'), evidence(3, 'second')])
    expect(repeated.mul).toEqual(base.mul)
    expect(repeated.familyBonus.first[0]).toBeCloseTo((base.mul[0] - 1) / 2, 12)
    expect(repeated.familyBonus.second).toEqual(repeated.familyBonus.first)
  })

  it('splits a proof across its actual partners and tracks before taking maxima', () => {
    const points = [point('a', -.6), point('b', 0), point('c', .6)]
    const result = settleLey(points, [{ family: 'full', receivers: [0], witnesses: [0, 1, 2], tracks: [0, 1], weight: 8 }, evidence(3, 'local')])
    // Full gives 2 per atom. Local raises just partner 1 / track 0 to 3.
    const score = 2 * (Math.sqrt(6) - 1) + 2 * (Math.sqrt(5) - 1)
    expect(result.scores[0]).toBeCloseTo(score, 12)
    expect(result.mul[0]).toBeCloseTo(1 + 3 * (Math.sqrt(1 + score) - 1), 12)
  })

  it.each(['ley.line', 'named.grid', 'tangent', 'orbit', 'junction'])('applies the same smooth occupancy to %s', family => {
    const points = [point('a', 0), point('b', .0575)]
    const result = settleLey(points, [evidence(3, family)])
    const freedom = (1 + .75 ** 2) ** -.35
    expect(result.freedom[0]).toBeCloseTo(freedom, 12)
    expect(result.freedom[1]).toBeCloseTo(freedom, 12)
    expect(result.scores[0]).toBeCloseTo(2 * freedom ** 2, 12)
    const atBoundary = settleLey([points[0], point('b', .115)], [evidence(3, family)])
    expect(atBoundary.freedom).toEqual([1, 1])
    expect(result.mul[0]).toBeLessThan(atBoundary.mul[0])
    expect(result.mul[0]).toBeGreaterThan(1)
  })

  it('keeps tangencies eligible inside the occupancy range, with a smooth reduction', () => {
    const a = point('a', 0), b = point('b', .104), line = tangentStroke('t', a, b, 1)!
    const actual = run([a, b], [line])
    expect(actual.spellcraft.relations.some(r => r.type === 'tangent')).toBe(true)
    expect(actual.freedom.a).toBeLessThan(1)
    expect(actual.mul.a).toBeGreaterThan(1)
  })

  it('uses physical tracks for old chords, finite strokes, splits and retracing', () => {
    const points = [point('a', -.5), point('b', 0), point('c', .5)]
    const legacy: LeyLine = { id: 'old', a: points[0], b: points[2] }, [a, b] = chord(legacy)!
    const finite: LeyLine = { id: 'finite', kind: 'segment', a, b }
    const split: LeyLine[] = [{ id: 'l', kind: 'segment', a, b: points[1] }, { id: 'r', kind: 'segment', a: points[1], b }]
    const base = run(points, [legacy])
    for (const lines of [[finite], split, [legacy, finite, ...split]]) {
      const actual = run(points, lines)
      expect(actual.model.geometry.tracks).toHaveLength(1)
      compare(actual.mul, base.mul)
    }
  })

  it('uses the orbital layer separation independently of occupancy radius', () => {
    const points = [point('o', 0), ...[.35, .458].flatMap((r, i) => [point(`a${i}`, r * Math.cos(.6), -r * Math.sin(.6)), point(`b${i}`, r * Math.cos(.6), r * Math.sin(.6))])]
    const lines = [.35, .458].map((r, i) => makeArc(`arc${i}`, points[0], r, -.7, 1.4))
    const actual = run(points, lines)
    expect(actual.spellcraft.relations.some(r => r.type === 'orbit' && r.tracks.length === 2)).toBe(true)
    expect(actual.freedom.a0).toBeLessThan(1)
  })

  it('draws a compact orbit whose occupancy is settled by the common rules', () => {
    const origin = point('o', 0), radius = .09
    const a = point('a', radius * Math.cos(.5), -radius * Math.sin(.5))
    const b = point('b', a.x, -a.y)
    const line = drawArc('arc', origin, a, b, [a, b])
    expect(line).not.toBeNull()
    const actual = run([origin, a, b], [line!])
    expect(actual.spellcraft.relations.some(r => r.type === 'orbit')).toBe(true)
    expect(actual.mul.o).toBeGreaterThan(1)
    expect(actual.freedom.o).toBeLessThan(1)
  })

  it('keeps final attribution and recognition stable under point and stroke permutations', () => {
    const e = SPELLCRAFT_EXAMPLES[3], before = run(e.points, e.strokes)
    const after = run([...e.points].reverse(), [...e.strokes].reverse())
    compare(after.mul, before.mul)
    expect(after.named.sort()).toEqual(before.named.sort())
    for (const p of e.points) {
      expect(Object.values(after.byFamily).reduce((s, family) => s + family[p.id], 0)).toBeCloseTo(after.mul[p.id] - 1, 12)
      expect(after.mul[p.id]).toBeGreaterThanOrEqual(1)
    }
  })

  it('recognizes the complete incidence proof and limits its reward to participating arrays', () => {
    const points = Array.from({ length: 9 }, (_, i) => point(`p${i}`, (i % 3 - 1) * .4, (Math.floor(i / 3) - 1) * .4))
    const lines = [[0, 2], [3, 5], [6, 8], [0, 6], [1, 7], [2, 8], [0, 8], [2, 6]].map(([a, b], i) => ({ id: `l${i}`, a: points[a], b: points[b] }))
    const isolated = point('isolated', .8, .13), actual = run([...points, isolated], lines)
    expect(actual.namedMembers.grid).toHaveLength(9)
    expect(actual.byFamily['named.grid'].isolated).toBe(0)
    expect(actual.mul.isolated).toBe(1)
    expect(run(points, lines.slice(0, -1)).named).not.toContain('grid')
    const pattern = R.leyNamed.must('grid').pattern!
    // Large degree counts alone cannot certify the exact point/line incidences.
    expect(leyWitnesses(pattern, 9, Array.from({ length: 8 }, () => points.map((_, i) => i)))).toEqual([])
    const copy = run([...points, { ...points[0], id: 'copy' }], lines)
    expect(copy.namedMembers.grid).toHaveLength(10)
    expect(copy.mul.copy).toBe(copy.mul.p0)
    expect(copy.mul.p0).toBeLessThan(actual.mul.p0)
  })

  it('uses the same geometric aliases and participants in drawing previews', () => {
    const e = SPELLCRAFT_EXAMPLES[0], points = [...e.points, { ...e.points[0], id: 'copy' }]
    const main = run(points, e.strokes), preview = analyzeSpellcraft(points, e.strokes, ctx.spellcraft)
    expect(preview.relations.map(r => [r.type, r.points])).toEqual(main.spellcraft.relations.map(r => [r.type, r.points]))
    expect(preview.bonus.copy).toBe(preview.bonus[points[0].id])
    expect(preview.relations.some(r => r.points.includes('copy') && r.usedBy.includes('copy'))).toBe(true)
  })

  it('matches overlapping complete structures in a larger grid and reuses incidence results', () => {
    const points = Array.from({ length: 25 }, (_, i) => point(`p${i}`, -.6 + (i % 5) * .3, -.6 + Math.floor(i / 5) * .3))
    const pairs = Array.from({ length: 5 }, (_, i) => [[i * 5, i * 5 + 4], [i, i + 20]]).flat().concat([[0, 24], [4, 20]])
    const lines = pairs.map(([a, b], i) => ({ id: `l${i}`, a: points[a], b: points[b] }))
    const actual = run(points, lines), geometry = actual.model.geometry
    expect(actual.named).toContain('grid')
    const expected = [...new Set([[0, 2, 4], [1, 2, 3]].flatMap(rows => rows.flatMap(y => rows.map(x => `p${y * 5 + x}`))))]
    expect(actual.namedMembers.grid.sort()).toEqual(expected.sort())
    const pattern = R.leyNamed.must('grid').pattern!
    expect(leyWitnesses(pattern, 25, geometry.members)).toBe(leyWitnesses(pattern, 25, geometry.members))
    expect(Object.values(actual.mul).every(m => Number.isFinite(m) && m >= 1)).toBe(true)
  })
})
