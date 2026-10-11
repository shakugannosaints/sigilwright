import type { ElementId, SigilDoc } from '../sigil/types'

export const INK_IDS = ['fire', 'earth', 'water', 'wind', 'steam', 'magma', 'thunder', 'dust'] as const
export type InkId = typeof INK_IDS[number]
export type InkAmounts = Partial<Record<InkId, number>>
/** Fractions of this shape's own ordered path. Amounts are retained pigment,
 * never historical spending; geometry transformations conserve that amount. */
export interface InkBand { from: number; to: number; amounts: InkAmounts }
export interface InkContext {
  coverage: number; power: number; similar: boolean; opposite: boolean; geometry?: boolean
  processingStage?: number; processingMethods?: number; processingSpatial?: number
}
/** Multipliers of the extra amplifier gain, never of the input itself. */
export interface AmplifierInkBonus {
  gain: Record<ElementId, number>
  dose: Record<ElementId, number>
  shapeIds: string[]
}
/** The multiplier actually used by production, reported per core and channel. */
export interface CoreInkBonus {
  coreId: string; index: number; element: ElementId; shapeIds: string[]
  kind: 'color' | 'similar' | 'opposite' | 'geometry' | 'harmonization'; multiplier: number
}
export interface InkWorld {
  version: 1
  enteredAt: number
  sourceId: string
  sourceDoc: SigilDoc
  /** Earned drawing permissions keep old works usable; economic investments reset. */
  usage: { capacity: number; precision: number; symCap: number; junctionCap: number; ward: number; subDepth: number }
}
export const inkResource = (id: InkId) => `ink.${id}`
export const inkTotal = (amounts: InkAmounts): number => INK_IDS.reduce((n, id) => n + (amounts[id] ?? 0), 0)
