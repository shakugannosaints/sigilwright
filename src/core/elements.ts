import { FUSIONS, type BaseElementId, type ElementId, type SecondaryElementId, type TernaryElementId } from './sigil/types'

export interface FusionRecipe {
  id: string
  product: ElementId
  ingredients: { element: ElementId; amount: number }[]
  research?: string
  /** Product before economic modifiers, per complete recipe batch. */
  yield: number
}
export const SECONDARY_FUSIONS: Record<SecondaryElementId, [BaseElementId, BaseElementId]> = {
  ...FUSIONS, fireWind: ['fire', 'wind'], earthWater: ['earth', 'water'],
}
export const TERNARY_FUSIONS: Record<TernaryElementId, [BaseElementId, BaseElementId, BaseElementId]> = {
  fireEarthWater: ['fire', 'earth', 'water'], fireEarthWind: ['fire', 'earth', 'wind'],
  fireWaterWind: ['fire', 'water', 'wind'], earthWaterWind: ['earth', 'water', 'wind'],
}
export const ELEMENT_COLORS: Record<ElementId, string> = {
  fire:'#E48B62', earth:'#BCC27E', water:'#72A9E4', wind:'#9FD9C8', aether:'#C6A6EF',
  steam:'#a19995', magma:'#cfa46f', thunder:'#87c0d6', dust:'#adcd9f', fireWind:'#efb66b', earthWater:'#729e83',
  fireEarthWater:'#d9a37a', fireEarthWind:'#dbd083', fireWaterWind:'#a7cde9', earthWaterWind:'#a6d3b1',
}
export function elementBases(e: ElementId): BaseElementId[] | undefined {
  if (['fire', 'earth', 'water', 'wind'].includes(e)) return [e as BaseElementId]
  return (SECONDARY_FUSIONS as Partial<Record<ElementId, BaseElementId[]>>)[e]
    ?? (TERNARY_FUSIONS as Partial<Record<ElementId, BaseElementId[]>>)[e]
}
export function secondaryOf(a: ElementId, b: ElementId): SecondaryElementId | undefined {
  return (Object.entries(SECONDARY_FUSIONS) as [SecondaryElementId, BaseElementId[]][])
    .find(([, xs]) => a !== b && xs.includes(a as BaseElementId) && xs.includes(b as BaseElementId))?.[0]
}
export function ternaryOf(xs: ElementId[]): TernaryElementId | undefined {
  if (new Set(xs).size !== 3) return undefined
  return (Object.entries(TERNARY_FUSIONS) as [TernaryElementId, BaseElementId[]][])
    .find(([, ys]) => xs.every(x => ys.includes(x as BaseElementId)))?.[0]
}
export const FUSION_RECIPES: FusionRecipe[] = [
  ...Object.entries(SECONDARY_FUSIONS).map(([product, xs]) => ({ id: product, product: product as ElementId,
    ingredients: xs.map(element => ({ element, amount: 1 })), yield:1,
    ...(['fireWind','earthWater'].includes(product) ? { research:'r.dimension.binary' } : {}) })),
  ...Object.entries(TERNARY_FUSIONS).flatMap(([product, xs]) => {
    const base = { product:product as ElementId, research:'r.dimension.ternary', yield:.5 }
    return [{ ...base, id:`${product}:raw`, ingredients:xs.map(element => ({ element, amount:1 })) },
      ...xs.map((element, i) => ({ ...base, id:`${product}:${element}`, ingredients:[
        { element:secondaryOf(xs[(i+1)%3], xs[(i+2)%3])!, amount:1 }, { element, amount:1 },
      ] }))]
  }),
]
