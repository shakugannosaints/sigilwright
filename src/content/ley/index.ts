import { defineLeyNamed, defineLeyRule } from '../../core/registry'
import type { LeyModel } from '../../core/ley/ley'
import { BAL } from '../economy/balance'

// Chapter V — ley rules. Slot-using facilities sit on the ley map; lines through ≥ 3 nodes are active.
const L5 = BAL.ch5.rules
const PHI = (1 + Math.sqrt(5)) / 2

/** 共线: useful support saturates; incidences share one additive bonus. */
defineLeyRule({
  id: 'ley.line', nameKey: 'ley.rule.line', icon: 'segment', order: 0,
  params: ctx => ({ v: ctx.tune('ley.line', L5.line) * 100, cap: BAL.ch5.supportCap }),
  evaluate(m, ctx) {
    const f = ctx.tune('ley.line', L5.line)
    const out: Record<string, number> = {}
    for (const l of m.active) {
      const bonus = f * Math.min(BAL.ch5.supportCap, l.members.length - 2)
      for (const id of l.members) out[id] = (out[id] ?? 1) + bonus
    }
    return out
  },
})

/** 交汇: diminishing structural contribution, rather than an exponent per line. */
defineLeyRule({
  id: 'ley.cross', nameKey: 'ley.rule.cross', icon: 'junction', order: 1,
  params: ctx => ({ v: (ctx.tune('ley.cross', L5.cross) - 1) * 100, cap: BAL.ch5.crossCap }),
  evaluate(m, ctx) {
    const g = ctx.tune('ley.cross', L5.cross)
    const out: Record<string, number> = {}
    for (const [id, n] of m.degree) if (n >= 2) out[id] = 1 + (g - 1) * Math.min(BAL.ch5.crossCap, n - 1)
    return out
  },
})

/** 间距: along an active line, neighbouring gaps in ratio φ or 2 → every member × (1 + h·matched / (members − 2)). */
defineLeyRule({
  id: 'ley.ratio', nameKey: 'ley.rule.ratio', icon: 'spiral', order: 2,
  params: ctx => ({ v: ctx.tune('ley.ratio', L5.ratio) * 100, tol: L5.ratioTol * 100 }),
  evaluate(m, ctx) {
    const h = ctx.tune('ley.ratio', L5.ratio)
    const out: Record<string, number> = {}
    for (const l of m.active) {
      const gaps = l.t.slice(1).map((t, i) => t - l.t[i])
      let hit = 0
      for (let i = 1; i < gaps.length; i++) {
        const a = gaps[i - 1], b = gaps[i]
        if (a < 1e-6 || b < 1e-6) continue
        const r = Math.max(a / b, b / a)
        if (Math.abs(r - PHI) / PHI <= L5.ratioTol || Math.abs(r - 2) / 2 <= L5.ratioTol) hit++
      }
      if (!hit) continue
      const v = 1 + (h * hit) / Math.max(1, l.members.length - 2)
      for (const id of l.members) out[id] = (out[id] ?? 1) + v - 1
    }
    return out
  },
})

// ── Named configurations (incidence geometry) ────────────────────
const deg = (m: LeyModel, k: number) => [...m.degree.values()].filter(n => n >= k).length
const N = BAL.ch5.named

/** Complete quadrilateral: four lines, six points where two of them meet. */
defineLeyNamed({ id: 'quad', nameKey: 'ley.named.quad', flavorKey: 'ley.named.quad.flavor', icon: 'square', order: 0, bonus: N.quad, detect: m => m.active.length >= 4 && deg(m, 2) >= 6 })
/** Well-field: eight lines threaded through nine points (the 3 × 3 lattice). */
defineLeyNamed({
  id: 'grid', nameKey: 'ley.named.grid', flavorKey: 'ley.named.grid.flavor', icon: 'hex', order: 1, bonus: N.grid,
  // At least eight lines each contain three crossing nodes. Extra crossings must
  // not invalidate an existing well-field, just as with the other named structures.
  detect: m => {
    const hubs = new Set([...m.degree].filter(([, n]) => n >= 2).map(([id]) => id))
    return m.active.filter(l => l.members.filter(id => hubs.has(id)).length >= 3).length >= 8
  },
})
/** Pappus 9₃: nine points, nine lines, three lines through every point. */
defineLeyNamed({ id: 'pappus', nameKey: 'ley.named.pappus', flavorKey: 'ley.named.pappus.flavor', icon: 'junction', order: 2, bonus: N.pappus, detect: m => m.active.length >= 9 && deg(m, 3) >= 9 })
/** Desargues 10₃: ten points, ten lines, three lines through every point. */
defineLeyNamed({ id: 'desargues', nameKey: 'ley.named.desargues', flavorKey: 'ley.named.desargues.flavor', icon: 'tri', order: 3, bonus: N.desargues, detect: m => m.active.length >= 10 && deg(m, 3) >= 10 })
