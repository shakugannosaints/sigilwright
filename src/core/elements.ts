import { FUSIONS, type BaseElementId, type ElementId, type SecondaryElementId } from './sigil/types'
export interface FusionRecipe {id:string;product:ElementId;ingredients:{element:ElementId;amount:number}[];yield:number}
export const SECONDARY_FUSIONS: Record<SecondaryElementId,[BaseElementId,BaseElementId]> = {...FUSIONS}
export const ELEMENT_COLORS:Record<ElementId,string>={fire:'#E48B62',earth:'#BCC27E',water:'#72A9E4',wind:'#9FD9C8',aether:'#C6A6EF',steam:'#a19995',magma:'#cfa46f',thunder:'#87c0d6',dust:'#adcd9f'}
export function elementBases(e:ElementId):BaseElementId[]|undefined {return ['fire','earth','water','wind'].includes(e)?[e as BaseElementId]:(SECONDARY_FUSIONS as Partial<Record<ElementId,BaseElementId[]>>)[e]}
export const FUSION_RECIPES:FusionRecipe[]=Object.entries(SECONDARY_FUSIONS).map(([product,xs])=>({id:product,product:product as ElementId,ingredients:xs.map(element=>({element,amount:1})),yield:1}))
