/** Geometry gates spread new rights across IV–VI; the final goals follow the
 * seven works. Fixed first-purchase bills live in planar-prices.ts. */
export interface PaintBalance { tier: number; research: string[]; requiresFlag?: string }
const iv = (...research: string[]): PaintBalance => ({ tier: 4, research })
const v = (...research: string[]): PaintBalance => ({ tier: 5, research })
const vi = (...research: string[]): PaintBalance => ({ tier: 6, research })
const beyond = (): PaintBalance => ({ tier: 6, research: ['r.sub.follow4'], requiresFlag: 'ending' })
export const PAINT_BALANCE: Record<string, PaintBalance> = {
  's.paintDust.entry': iv('r.sub.curve'),
  's.paintDust.earth': iv('r.sub.follow'),
  's.paintDust.water': iv('r.sub.resonance'),
  's.paintDust.wind': iv('r.spiral'),
  's.paintDust.section': iv('r.sub.depth3'),
  's.paintDust.region': iv('r.rose'),
  's.paintDust.quota1': iv('r.ins4'),
  's.paintDust.refine1': iv('r.cycloid'),
  's.paintDust.refine2': v('r.ley2'),
  's.paintCrown.fusion': v('r.ley'),
  's.paintCrown.steam': v('r.amp.9'),
  's.paintCrown.magma': v('r.sub.inscription'),
  's.paintCrown.thunder': v('r.amp.11'),
  's.paintCrown.dust': v('r.sub.depth5'),
  's.paintCrown.symmetry': vi('r.sub.follow3','r.amp.eff.5'),
  's.paintCrown.reference': v('r.sub.full'),
  's.paintCrown.quota2': v('r.amp.11'),
  's.paintCrown.quota3': vi('r.sub.follow3','r.amp.eff.5'),
  's.paintCrown.refine3': v('r.sub.depth5'),
  's.paintCrown.refine4': vi('r.sub.follow4','r.amp.16'),
  's.paintSeal.ring': v('r.sub.follow2'),
  's.paintSeal.aether': beyond(),
  's.paintSeal.ampCapacity': v('r.sub.full'),
  's.paintSeal.ampFollow': vi('r.sub.follow4','r.amp.16'),
  's.paintSeal.quota4': beyond(),
  's.paintSeal.quota5': beyond(),
  's.paintSeal.refine5': beyond(),
  's.paintSeal.refine6': beyond(),
  ...Object.fromEntries(['fireWind','earthWater','fireEarthWater','fireEarthWind','fireWaterWind','earthWaterWind']
    .map(e=>['s.paintSeal.'+e,{tier:6,research:['r.elements.sample.'+e],requiresFlag:'ending'}])),
}
