import { FUSIONS, type BaseElementId, type ElementId, type SecondaryElementId, type TernaryElementId } from './sigil/types'

export interface FusionRecipe {
  id: string; product: ElementId; ingredients: { element: ElementId; amount: number }[]; yield: number
  research?: string
}
export const SECONDARY_FUSIONS: Record<SecondaryElementId, [BaseElementId, BaseElementId]> = {
  ...FUSIONS, fireWind: ['fire', 'wind'], earthWater: ['earth', 'water'],
}
export const TERNARY_FUSIONS: Record<TernaryElementId, [BaseElementId, BaseElementId, BaseElementId]> = {
  fireEarthWater: ['fire', 'earth', 'water'], fireEarthWind: ['fire', 'earth', 'wind'],
  fireWaterWind: ['fire', 'water', 'wind'], earthWaterWind: ['earth', 'water', 'wind'],
}
/** These licences have no dimension or world-layout dependency. */
export const elementResearch = (e: ElementId): string | undefined =>
  e === 'fireWind' || e === 'earthWater' || e in TERNARY_FUSIONS ? 'r.elements.' + e : undefined
const primaryColors = { fire:'#E48B62',earth:'#BCC27E',water:'#72A9E4',wind:'#9FD9C8' }
const mixedColor=(bases:BaseElementId[])=>'#'+[0,1,2].map(i=>Math.round(Math.exp(bases.reduce((n,e)=>
  n+Math.log(parseInt(primaryColors[e].slice(1+i*2,3+i*2),16)/255)/bases.length,0))*255).toString(16).padStart(2,'0')).join('')
export const ELEMENT_COLORS: Record<ElementId, string> = {
  ...primaryColors, aether:'#C6A6EF', steam:'#a19995', magma:'#cfa46f', thunder:'#87c0d6', dust:'#adcd9f',
  fireWind:mixedColor(SECONDARY_FUSIONS.fireWind), earthWater:mixedColor(SECONDARY_FUSIONS.earthWater),
  fireEarthWater:mixedColor(TERNARY_FUSIONS.fireEarthWater),fireEarthWind:mixedColor(TERNARY_FUSIONS.fireEarthWind),
  fireWaterWind:mixedColor(TERNARY_FUSIONS.fireWaterWind),earthWaterWind:mixedColor(TERNARY_FUSIONS.earthWaterWind),
}
export function elementBases(e: ElementId): BaseElementId[] | undefined {
  return ['fire','earth','water','wind'].includes(e) ? [e as BaseElementId]
    : (SECONDARY_FUSIONS as Partial<Record<ElementId, BaseElementId[]>>)[e]
      ?? (TERNARY_FUSIONS as Partial<Record<ElementId, BaseElementId[]>>)[e]
}
export function secondaryOf(a: ElementId, b: ElementId): SecondaryElementId | undefined {
  return (Object.entries(SECONDARY_FUSIONS) as [SecondaryElementId, BaseElementId[]][])
    .find(([, xs]) => a !== b && xs.includes(a as BaseElementId) && xs.includes(b as BaseElementId))?.[0]
}
export const FUSION_RECIPES: FusionRecipe[] = [
  ...Object.entries(SECONDARY_FUSIONS).map(([product, xs]) => ({ id: product, product: product as ElementId,
    ingredients: xs.map(element => ({ element, amount: 1 })), yield: 1, research: elementResearch(product as ElementId) })),
  ...Object.entries(TERNARY_FUSIONS).flatMap(([product, xs]) => {
    const base = { product: product as ElementId, research: elementResearch(product as ElementId), yield: .5 }
    return [{ ...base, id: product + ':raw', ingredients: xs.map(element => ({ element, amount: 1 })) },
      ...xs.map((element, i) => ({ ...base, id: product + ':' + element, ingredients: [
        { element: secondaryOf(xs[(i+1)%3], xs[(i+2)%3])!, amount: 1 }, { element, amount: 1 },
      ] }))]
  }),
]
