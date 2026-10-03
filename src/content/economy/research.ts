import { defineResearch, defineStat } from '../../core/registry'
import { BAL } from './balance'

// Layout: col = tier (left → right), row = lane, per codex branch.

// ── Form: new primitives and the core rules that come with them ─────────────
defineResearch({
  id: 'r.square', branch: 'form', nameKey: 'rs.square', descKey: 'rs.square.desc', flavorKey: 'flavor.rs.square', icon: 'square',
  cost: BAL.research['r.square'], requires: [], unlocks: { prims: ['square'], rules: ['core.square'] }, col: 0, row: 0,
})
defineResearch({
  id: 'r.hex', branch: 'form', nameKey: 'rs.hex', descKey: 'rs.hex.desc', flavorKey: 'flavor.rs.hex', icon: 'hex',
  cost: BAL.research['r.hex'], requires: ['r.square'], unlocks: { prims: ['hex'], rules: ['core.hex'] }, col: 1, row: 0,
})
defineResearch({
  id: 'r.segment', branch: 'form', nameKey: 'rs.segment', descKey: 'rs.segment.desc', flavorKey: 'flavor.rs.segment', icon: 'spokes',
  cost: BAL.research['r.segment'], requires: ['r.hex'], unlocks: { prims: ['segment'], rules: ['core.spokes'] }, col: 2, row: 0,
})
defineResearch({
  id: 'r.ray', branch: 'form', nameKey: 'rs.ray', descKey: 'rs.ray.desc', flavorKey: 'flavor.rs.ray', icon: 'ray',
  cost: BAL.research['r.ray'], requires: ['r.segment'], unlocks: { prims: ['ray'] }, col: 3, row: 0,
})
defineResearch({
  id: 'r.star', branch: 'form', nameKey: 'rs.star', descKey: 'rs.star.desc', flavorKey: 'flavor.rs.star', icon: 'star',
  cost: BAL.research['r.star'], requires: ['r.segment'], unlocks: { prims: ['star'] }, col: 3, row: 1,
})

// ── System: blueprint nodes and analysis limits ─────────────────────────────
defineStat({ id: 'routing.ports', base: 3 })
defineResearch({
  id: 'r.merger', branch: 'system', nameKey: 'rs.merger', descKey: 'rs.merger.desc', icon: 'splitter',
  cost: BAL.research['r.splitter'], requires: ['r.splitter'], unlocks: { nodes: ['merger'] }, col: 0, row: 3,
})
defineResearch({
  id: 'r.routing', branch: 'system', nameKey: 'rs.routing', descKey: 'rs.routing.desc', icon: 'splitter',
  cost: BAL.research['r.amplifier'], requires: ['r.splitter', 'r.amplifier'], unlocks: {}, col: 1, row: 3,
  mods: [{ stat: 'routing.ports', op: 'add', value: 3, source: 'r.routing' }],
})
defineResearch({
  id: 'r.splitter', branch: 'system', nameKey: 'rs.splitter', descKey: 'rs.splitter.desc', icon: 'splitter',
  cost: BAL.research['r.splitter'], requires: [], unlocks: { nodes: ['splitter'] }, col: 0, row: 0,
})
defineResearch({
  id: 'r.amplifier', branch: 'system', nameKey: 'rs.amplifier', descKey: 'rs.amplifier.desc', flavorKey: 'flavor.rs.amplifier', icon: 'amplifier',
  cost: BAL.research['r.amplifier'], requires: ['r.splitter'], unlocks: { tools: ['amplifier'] }, col: 1, row: 0,
})
defineResearch({
  id: 'r.symcap', branch: 'system', nameKey: 'rs.symcap', descKey: 'rs.symcap.desc', icon: 'symcap',
  cost: BAL.research['r.symcap'], requires: ['r.hex'], unlocks: {}, mods: [{ stat: 'symCap', op: 'add', value: 2, source: 'r.symcap' }],
  col: 2, row: 0,
})

// ── Deepening: rules discovered by drawing start at a base tier; each level adds `per` ──
const num = (x: number) => Number(x.toPrecision(3))
type Fmt = (v: number) => string
export const FMT: Record<string, Fmt> = {
  mul: v => `×${num(v)}`,
  echo: v => `×${num(1 + v)}`,
  pct: v => `+${num(v * 100)}%`,
  load: v => `×${num(v)}`,
  rate: v => `${num(v)}/s`,
}
export const deepen = (key: keyof typeof BAL.rules, rule: string, tune: string, fmt: Fmt, col: number, row: number, tier?: number) => {
  const r = BAL.rules[key]
  const d = BAL.deepen[key]
  const id = `r.d.${key}`
  const at = (L: number) => r.base + r.per * L
  defineResearch({
    id, branch: 'deepen', nameKey: `rs.d.${key}`, descKey: `rs.d.${key}.desc`, icon: 'deepen',
    cost: d.cost, growth: d.growth, levels: d.levels, requires: [], gateRule: rule, unlocks: {},
    modsAt: L => (L > 0 ? [{ stat: `tune.${tune}`, op: 'add', value: r.per * L, source: id }] : []),
    show: L => ({ cur: fmt(at(L)), next: fmt(at(Math.min(L + 1, d.levels))) }),
    col, row, tier,
  })
}
deepen('rotation', 'gl.rotation', 'gl.rotation.k', FMT.pct, 0, 0)
deepen('incircle', 'st.incircle', 'st.incircle.mul', FMT.mul, 1, 0)
deepen('echo', 'st.echo', 'st.echo.a', FMT.echo, 2, 0)
deepen('vesica', 'st.vesica', 'st.vesica.mul', FMT.mul, 3, 0)
deepen('anchor', 'ld.anchor', 'ld.anchor.mul', FMT.load, 0, 1)
deepen('junction', 'gl.junction', 'gl.junction.per', FMT.pct, 1, 1)
deepen('lead', 'gl.lead', 'gl.lead.gen', FMT.pct, 2, 1)
deepen('starglow', 'st.starglow', 'st.starglow.per', FMT.pct, 3, 1)
