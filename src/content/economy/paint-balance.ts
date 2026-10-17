import { PAINT_STARS } from '../../core/paint/stars'
export const PAINT_BALANCE = Object.fromEntries(PAINT_STARS.map(s => [s.id,{tier:s.tier,research:s.research,requiresFlag:s.flags[0]}]))
