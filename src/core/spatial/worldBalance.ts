import type { ElementId } from '../sigil/types'

/** Fixed raw units per second, independent of a player's current wallets or rates. */
export const WORLD_CORE_DEMAND: Partial<Record<ElementId, string>> = {
  fireEarthWater: '4e55', fireEarthWind: '4e55', fireWaterWind: '4e55', earthWaterWind: '4e55', aether: '2e7',
}
export const WORLD_BIRTH_SECONDS = 60
export const WORLD_SURPLUS = .1
