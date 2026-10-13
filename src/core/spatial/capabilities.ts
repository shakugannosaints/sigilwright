import type { SolidKind } from './types'

export interface SpatialCapabilities { level: number; planeLevel: number; abilities?: string[] }
const main = ['entry', 'spheres', 'binary', 'solids', 'ternary', 'compound']
export function capabilitiesFromResearch(research: readonly string[]): SpatialCapabilities {
  const has = (id: string) => research.includes(`r.dimension.${id}`)
  const abilities: string[] = []
  if (has('entry')) abilities.push('point', 'segment', 'plane', 'planar', 'deployment', 'construct.segmentPoints')
  if (has('spheres')) abilities.push('sphere', 'circle')
  if (has('intersections')) abilities.push('construct.spherePlane', 'construct.sphereSphere', 'construct.triplePoint')
  if (has('solids')) abilities.push('solid.tetrahedron', 'solid.cube', 'construct.insphere', 'construct.circumsphere')
  for (const k of ['octahedron', 'icosahedron', 'dodecahedron']) if (has(k)) abilities.push(`solid.${k}`)
  if (has('planeOffset')) abilities.push('construct.planeCenter')
  if (has('planeConstruct')) abilities.push('construct.planePoints', 'construct.planeCircle')
  for (const k of ['array', 'symmetry', 'ternaryDirect', 'ternaryMixed', 'support', 'supportSolid', 'worldCore']) if (has(k)) abilities.push(k)
  if (has('compound')) abilities.push('reference')
  return { level: Math.max(0, ...main.map((id, i) => has(id) ? i + 1 : 0)), planeLevel: has('planeFree') ? 3 : has('planeConstruct') ? 2 : has('planeOffset') ? 1 : 0, abilities }
}
/** Legacy analysis callers retain their explicit stage contract; live games always supply abilities. */
export function hasSpatialAbility(cap: SpatialCapabilities, ability: string): boolean {
  if (cap.abilities) return cap.abilities.includes(ability)
  const stage = ['reference', 'array', 'symmetry', 'worldCore'].includes(ability) ? 6
    : ability.startsWith('solid.') || ['construct.insphere', 'construct.circumsphere', 'supportSolid'].includes(ability) ? 4
    : ability.startsWith('ternary') ? 5 : ability === 'support' ? 3
    : ['sphere', 'circle', 'construct.spherePlane', 'construct.sphereSphere', 'construct.triplePoint'].includes(ability) ? 2 : 1
  return cap.level >= stage
}
export function spatialAbilityResearch(ability: string): string {
  const id = ability.startsWith('solid.') ? ['tetrahedron', 'cube'].includes(ability.slice(6)) ? 'solids' : ability.slice(6)
    : ability.startsWith('construct.') ? ['planePoints', 'planeCircle'].includes(ability.slice(10)) ? 'planeConstruct'
      : ability === 'construct.planeCenter' ? 'planeOffset' : ['construct.insphere', 'construct.circumsphere'].includes(ability) ? 'solids'
      : ability === 'construct.segmentPoints' ? 'entry' : 'intersections'
    : ['sphere', 'circle'].includes(ability) ? 'spheres' : ability === 'reference' ? 'compound'
    : ['array', 'symmetry', 'ternaryDirect', 'ternaryMixed', 'support', 'supportSolid', 'worldCore'].includes(ability) ? ability : 'entry'
  return `r.dimension.${id}`
}
export const availableSolidKinds = (cap: SpatialCapabilities): SolidKind[] => (['tetrahedron', 'cube', 'octahedron', 'icosahedron', 'dodecahedron'] as SolidKind[]).filter(k => hasSpatialAbility(cap, `solid.${k}`))
