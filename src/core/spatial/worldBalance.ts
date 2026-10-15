import type { ElementId } from '../sigil/types'

/** Fixed raw units per second, independent of a player's current wallets or rates. */
export const WORLD_CORE_DEMAND: Partial<Record<ElementId, string>> = {
  fireEarthWater: '2e77', fireEarthWind: '2e77', fireWaterWind: '2e77', earthWaterWind: '2e77', aether: '2e53',
}
export const WORLD_BIRTH_SECONDS = 60
export const WORLD_SURPLUS = .1
