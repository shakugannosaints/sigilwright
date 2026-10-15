import { defineNodeType, defineResearch, defineResource, defineStat } from '../../core/registry'
import { ELEMENT_COLORS, FUSION_RECIPES } from '../../core/elements'
import { EXTENDED_FUSED_ELEMENTS, TERNARY_ELEMENTS } from '../../core/sigil/types'
import { addFlow, compact, fuseRecipeFlow, times, zeroFlow, internalFlow, consumeFlow } from '../../core/graph/types'
import { hasSpatialAbility } from '../../core/spatial/capabilities'
import type { DimensionPractice } from '../../core/spatial/chapter'
import { unitTotal, generatorRates } from './nodes'
import { WORLD_CORE_DEMAND } from '../../core/spatial/worldBalance'
import type { ElementId } from '../../core/sigil/types'
import Decimal from 'break_eternity.js'

for (const [i, e] of [...EXTENDED_FUSED_ELEMENTS, ...TERNARY_ELEMENTS].entries()) {
  const glyph=['炎岚','磐潮','炎磐潮','炎磐岚','炎潮岚','磐潮岚'][i]
  defineResource({ id: e, nameKey: `res.${e}`, glyph, color: ELEMENT_COLORS[e], kind: 'element', element: e, condense: i < 2 ? 5 : 10, resetOn: 'never' })
  defineStat({ id: `${e}.mul`, base: 1, nameKey: `res.${e}` })
}
defineStat({ id: 'dimension.stage', base: 0 })
defineStat({ id: 'dimension.capacity', base: 64, nameKey: 'stat.dimension.capacity' })
defineStat({ id: 'dimension.worldCapacity', base: 128, nameKey: 'stat.dimension.worldCapacity' })
defineStat({ id: 'dimension.depth', base: 2 })
defineStat({ id: 'dimension.plane', base: 0 })
defineStat({ id: 'dimension.fusion.mul', base: 1 })
defineStat({ id: 'tune.space.solid.mul', base: 1, nameKey: 'stat.dimension.solidGrowth' })

/** Economic growth only; geometric quality and the ordinary campaign keep their own scale. */
export const SPATIAL_SOLID_GROWTH: Record<string, number> = { solids: 1e24, ternary: 8, compound: 8 }

const costs: Record<string, Record<string, string>> = {
  entry: {}, spheres: { insight: '1e84', aether: '3e55' }, binary: { insight: '1.2e84', aether: '3.6e55' },
  solids: { fireWind: '3e61', earthWater: '3e61', insight: '5e84' }, ternary: { fireWind: '6e79', earthWater: '6e79', insight: '6e84' },
  compound: { fireEarthWater: '1.5e80', fireEarthWind: '1.5e80', fireWaterWind: '1.5e80', earthWaterWind: '1.5e80' },
}
const quote = (main: string, fraction = .25) => Object.fromEntries(Object.entries(costs[main]).map(([e, n]) => [e, new Decimal(n).mul(fraction)]))
const id = (s: string) => `r.dimension.${s}`
interface Study { key: string; chapter: number; requires: string[]; cost: Record<string, string | Decimal>; practice?: DimensionPractice; rules?: string[]; nodes?: string[]; col: number; row: number; icon?: string; stat?: string; value?: number }
const studies: Study[] = [
  { key: 'entry', chapter: 1, requires: [], cost: {}, col: 0, row: 0, icon: 'sub' },
  { key: 'spheres', chapter: 2, requires: ['entry'], practice: 'orientation', cost: costs.spheres, col: 1, row: 0, icon: 'circle' },
  { key: 'intersections', chapter: 2, requires: ['spheres'], cost: quote('spheres'), col: 1, row: 1 },
  { key: 'binaryGeometry', chapter: 2, requires: ['spheres'], cost: quote('spheres'), rules: ['st.space.binary'], col: 2, row: 0, icon: 'fusion' },
  { key: 'planeOffset', chapter: 2, requires: ['spheres'], cost: quote('spheres'), col: 2, row: 2, stat: 'dimension.plane' },
  { key: 'binary', chapter: 3, requires: ['binaryGeometry'], practice: 'binary', cost: costs.binary, rules: ['st.space.binaryComplete'], col: 3, row: 0, icon: 'fusion' },
  { key: 'link', chapter: 3, requires: ['binary'], cost: quote('solids'), rules: ['st.space.link'], col: 3, row: 1 },
  { key: 'planeConstruct', chapter: 3, requires: ['intersections', 'planeOffset'], cost: quote('solids'), col: 3, row: 2, stat: 'dimension.plane' },
  { key: 'support', chapter: 3, requires: ['binary'], cost: quote('solids'), col: 3, row: 3, icon: 'capacity' },
  { key: 'solids', chapter: 4, requires: ['binary'], practice: 'supply', cost: costs.solids, rules: ['core.space.tetrahedron', 'core.space.cube'], col: 4, row: 0, icon: 'tri' },
  ...['octahedron', 'icosahedron', 'dodecahedron'].map((key, i) => ({ key, chapter: 4, requires: ['solids'], cost: quote('solids'), rules: [`core.space.${key}`], col: 5, row: i + 1, icon: 'tri' })),
  { key: 'duality', chapter: 4, requires: ['solids'], cost: quote('ternary'), rules: ['st.space.duality'], col: 4, row: 3, icon: 'tri' },
  { key: 'supportSolid', chapter: 4, requires: ['solids', 'support'], cost: quote('solids'), col: 5, row: 4, icon: 'capacity' },
  { key: 'planeFree', chapter: 4, requires: ['solids', 'planeConstruct'], cost: quote('ternary'), col: 4, row: 2, stat: 'dimension.plane' },
  { key: 'ternary', chapter: 5, requires: ['solids'], practice: 'solid', cost: costs.ternary, rules: ['st.space.ternary'], col: 6, row: 0, icon: 'fusion' },
  { key: 'ternaryDirect', chapter: 5, requires: ['ternary'], cost: quote('ternary'), nodes: ['fusion3'], col: 6, row: 1, icon: 'fusion' },
  { key: 'ternaryMixed', chapter: 5, requires: ['ternary'], cost: quote('ternary'), nodes: ['fusion3'], col: 6, row: 2, icon: 'fusion' },
  { key: 'compound', chapter: 6, requires: ['ternary'], practice: 'ternary', cost: costs.compound, col: 7, row: 0, icon: 'sub' },
  { key: 'array', chapter: 6, requires: ['compound'], cost: quote('compound'), col: 7, row: 1, icon: 'sub' },
  { key: 'symmetry', chapter: 6, requires: ['compound'], cost: quote('compound'), rules: ['st.space.symmetry'], col: 7, row: 2 },
  { key: 'depth', chapter: 6, requires: ['compound'], cost: quote('compound', .125), col: 8, row: 1, icon: 'sub', stat: 'dimension.depth' },
  { key: 'worldCore', chapter: 6, requires: ['compound'], cost: quote('compound'), nodes: ['world-core'], col: 8, row: 0, icon: 'album' },
]
const main = new Set(['entry', 'spheres', 'binary', 'solids', 'ternary', 'compound'])
for (const s of studies) defineResearch({ id: id(s.key), campaign: 'dimension', chapter: s.chapter, branch: 'boundary', tier: 6,
  visibleAfter: 'ending', requiresFlag: 'ending', requiresPractice: s.practice,
  nameKey: `rs.dimension.${s.key}`, descKey: `rs.dimension.${s.key}.desc`, icon: s.icon ?? 'circle', cost: s.cost,
  requires: s.requires.map(id), col: s.col, row: s.row, unlocks: { rules: s.rules, nodes: s.nodes },
  mods: [...(main.has(s.key) ? [{ stat: 'dimension.stage', op: 'add' as const, value: 1, source: id(s.key) }] : []),
    ...(SPATIAL_SOLID_GROWTH[s.key] ? [{ stat: 'tune.space.solid.mul', op: 'mul' as const, value: SPATIAL_SOLID_GROWTH[s.key], source: id(s.key) }] : []),
    ...(s.stat ? [{ stat: s.stat, op: 'add' as const, value: s.value ?? 1, source: id(s.key) }] : [])],
})
defineResearch({ id: id('capacity'), campaign: 'dimension', chapter: 4, branch: 'boundary', tier: 6, visibleAfter: 'ending', requiresFlag: 'ending', requires: [id('solids')], col: 4, row: 1,
  nameKey: 'rs.dimension.capacity', descKey: 'rs.dimension.capacity.desc', icon: 'capacity', cost: quote('solids',.03), costAt: n=>quote('solids',.03*(1+n/6)), levels: 12, unlocks: {},
  modsAt: n => [{ stat: 'dimension.capacity', op: 'add', value: n * 32, source: id('capacity') }] })
defineResearch({ id: id('worldCapacity'), campaign: 'dimension', chapter: 3, branch: 'boundary', tier: 6, visibleAfter: 'ending', requiresFlag: 'ending', requires: [id('binary')], col: 2, row: 4,
  nameKey: 'rs.dimension.worldCapacity', descKey: 'rs.dimension.worldCapacity.desc', icon: 'capacity', cost: quote('solids',.08), costAt: n=>quote('solids',.08*(1+n/3)), levels: 3, unlocks: {},
  modsAt: n => [{ stat: 'dimension.worldCapacity', op: 'add', value: n * 128, source: id('worldCapacity') }] })

// Stable recipe indices preserve existing blueprint settings.
export const TERNARY_RECIPES = FUSION_RECIPES.filter(r => r.research === 'r.dimension.ternary')
defineNodeType({ id: 'fusion3', nameKey: 'node.fusion3', descKey: 'node.fusion3.desc', icon: 'fusion', usesSlot: false, unlock: 'r.dimension.ternary',
  ports: () => [{ id: 'in', dir: 'in' }, { id: 'out', dir: 'out' }],
  solve(node, input, env) {
    const flow = Object.values(input).reduce(addFlow, zeroFlow()), index = Math.max(0, Math.min(TERNARY_RECIPES.length - 1, Math.floor(node.cfg?.recipe ?? 0))), recipe = TERNARY_RECIPES[index]
    const allowed = env.dimension ? hasSpatialAbility(env.dimension, recipe.ingredients.length === 3 ? 'ternaryDirect' : 'ternaryMixed') : env.stats.get('dimension.stage') >= 5
    if (!allowed) return { out: { out: flow }, produce: {}, info: { in: unitTotal(flow, env), made: 0, recipe: index } }
    const gain = env.stats.getD('dimension.fusion.mul').mul(env.stats.getD(`${recipe.product}.mul`)).mul(recipe.yield)
    const batches = recipe.ingredients.reduce((a, i) => Decimal.min(a, new Decimal(flow[i.element]).div(i.amount)), new Decimal(Infinity))
    return { out: { out: fuseRecipeFlow(flow, recipe.ingredients, recipe.product, gain) }, produce: {}, info: { in: unitTotal(flow, env), made: times(compact(batches), compact(gain)), recipe: index } }
  },
})

// This outlet owns only joint confluence products. Actual instances still own their base output.
defineNodeType({ id: 'world-source', nameKey: 'node.world-source', descKey: 'node.world-source.desc', icon: 'fusion', usesSlot: false, unlock: 'r.dimension.entry',
  ports: () => [{ id: 'out', dir: 'out' }],
  solve(_node, _input, env) { const flow = generatorRates(env); return { out: { out: flow }, produce: {}, info: { total: unitTotal(flow, env) } } },
})
defineNodeType({ id: 'world-core', nameKey: 'node.world-core', descKey: 'node.world-core.desc', icon: 'album', usesSlot: false, unlock: 'r.dimension.worldCore',
  ports: () => [{ id: 'in', dir: 'in' }, { id: 'out', dir: 'out' }],
  solve(node, input, env) {
    const flow = Object.values(input).reduce(addFlow, zeroFlow()), owned = internalFlow(flow), internalOnly = node.cfg?.externalOpen !== 1
    const demand = Object.fromEntries(Object.entries(WORLD_CORE_DEMAND).map(([e, n]) => [e, new Decimal(n).div(e === 'aether' ? env.aetherUnit ?? 1 : env.unit)])) as Partial<Record<ElementId, Decimal>>
    const supply = internalOnly ? owned : flow
    const cover = Object.entries(demand).reduce((v, [e, n]) => Decimal.min(v, new Decimal(supply[e as ElementId]).div(n!)), new Decimal(Infinity))
    const ownCover = Object.entries(demand).reduce((v, [e, n]) => Decimal.min(v, new Decimal(owned[e as ElementId]).div(n!)), new Decimal(Infinity))
    const ratio = env.worldCore?.enabled ? Math.max(0, Math.min(env.worldCore.eta, cover.toNumber(), 1)) : 0
    const cost = Object.fromEntries(Object.entries(demand).map(([e, n]) => [e, compact(n!.mul(ratio))]))
    return { out: { out: consumeFlow(flow, cost, internalOnly) }, produce: {}, info: { ratio, cover: compact(ownCover), externalOpen: internalOnly ? 0 : 1, in: unitTotal(flow, env),
      ...Object.fromEntries(Object.entries(WORLD_CORE_DEMAND).flatMap(([e,n])=>{const supplied=new Decimal(owned[e as ElementId]).mul(e==='aether'?env.aetherUnit??1:env.unit);return [['supply.'+e,compact(supplied)],['gap.'+e,compact(new Decimal(n).mul(1.1).sub(supplied).max(0))]]})) } }
  },
})
