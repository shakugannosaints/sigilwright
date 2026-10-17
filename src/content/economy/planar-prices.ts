/** Branch coloring uses fixed currency bills validated by the paid branch route.
 * Geometry research and commissions retain the existing baseline below. */
/** Fixed planar campaign quotes; validated by fresh paid replays.
 * Training SHA256: 0012671d719a0094abe9559e77f2a09b33bab96bcc9309d2716bf40a1fa46c17
 * See docs/reviews/2026-10-17/planar-color-calibration/README.md.
 * No live-income pricing, timers, or changes to already purchased rights. */
export const PLANAR_PRICES: { research:Record<string,Record<string,string>>; commissions:Record<string,string>[]; coloring:Record<string,string> } = {
  "research": {
    "r.sub.structure": {
      "aether": "4.85e17"
    },
    "r.amp.6": {
      "aether": "6.29e17"
    },
    "r.amp.eff.2": {
      "aether": "6.29e17"
    },
    "r.sub.bandwidth": {
      "aether": "3.44e18"
    },
    "r.ins": {
      "insight": "6.04e92"
    },
    "r.ins.layout": {
      "insight": "1.6e94"
    },
    "r.sub.depth2": {
      "aether": "6.24e21"
    },
    "r.ins2": {
      "insight": "6.37e102"
    },
    "r.ins.free": {
      "insight": "2.29e103"
    },
    "r.ins3": {
      "insight": "2.39e103"
    },
    "r.symcap3": {
      "insight": "3.36e103"
    },
    "r.arc": {
      "insight": "3.05e103"
    },
    "r.sub.curve": {
      "aether": "5.4e23"
    },
    "r.amp.7": {
      "insight": "4.33e111"
    },
    "r.sub.follow": {
      "insight": "3.99e117"
    },
    "r.sub.resonance": {
      "insight": "8.79e117"
    },
    "r.amp.8": {
      "insight": "4e119"
    },
    "r.amp.eff.3": {
      "insight": "4.01e119"
    },
    "r.sub.depth3": {
      "aether": "3.72e30"
    },
    "r.ins4": {
      "insight": "8.05e119"
    },
    "r.rose": {
      "insight": "1.02e120"
    },
    "r.cycloid": {
      "insight": "1.27e120"
    },
    "r.spiral": {
      "insight": "1.42e120"
    },
    "r.sub.cycle": {
      "insight": "4.22e120"
    },
    "r.ley": {
      "insight": "2.3e130"
    },
    "r.amp.9": {
      "insight": "5.52e136"
    },
    "r.ley2": {
      "insight": "5.31e136"
    },
    "r.amp.10": {
      "insight": "2.19e137"
    },
    "r.amp.eff.4": {
      "insight": "2.19e137"
    },
    "r.sub.inscription": {
      "aether": "5.38e36"
    },
    "r.sub.flux": {
      "insight": "3.62e138"
    },
    "r.amp.11": {
      "aether": "3.49e38"
    },
    "r.sub.follow2": {
      "insight": "8.36e139"
    },
    "r.sub.full": {
      "aether": "2.1e39"
    },
    "r.amp.12": {
      "aether": "2.11e39"
    },
    "r.sub.depth5": {
      "aether": "3.32e39"
    },
    "r.itri": {
      "insight": "2.8e151"
    },
    "r.amp.13": {
      "insight": "1.18e153"
    },
    "r.sub.follow3": {
      "insight": "4.13e171"
    },
    "r.amp.14": {
      "insight": "7.7e172"
    },
    "r.amp.eff.5": {
      "insight": "7.7e172"
    },
    "r.amp.15": {
      "aether": "1.45e49"
    },
    "r.sub.follow4": {
      "insight": "1.7e197"
    },
    "r.amp.16": {
      "insight": "1.37e197"
    },
    "r.d.petal": {
      "insight": "1.02e120"
    },
    "r.d.lock": {
      "insight": "1.27e120"
    },
    "r.d.growth": {
      "insight": "1.42e120"
    }
  },
  "commissions": [
    {
      "insight": "8.02e153"
    },
    {
      "aether": "6.39e43"
    },
    {
      "insight": "1.08e174"
    },
    {
      "aether": "2.43e48"
    },
    {
      "insight": "9.88e185"
    },
    {
      "aether": "2.05e51"
    },
    {
      "insight": "5.12e197"
    }
  ],
  "coloring": {
    "s.paintDust.entry": "2.17e95",
    "s.paintDust.earth": "7.49e101",
    "s.paintDust.water": "2.85e102",
    "s.paintDust.wind": "1.5e103",
    "s.paintDust.section": "6.77e101",
    "s.paintDust.region": "8.19e102",
    "s.paintDust.quota1": "1.66e103",
    "s.paintDust.refine1": "9.29e102",
    "s.paintDust.refine2": "1.07e120",
    "s.paintCrown.fusion": "7.68e56",
    "s.paintCrown.steam": "7.68e56",
    "s.paintCrown.magma": "1.37e57",
    "s.paintCrown.thunder": "2.22e57",
    "s.paintCrown.dust": "5.61e57",
    "s.paintCrown.symmetry": "3e78",
    "s.paintCrown.reference": "5.63e57",
    "s.paintCrown.quota2": "3.23e57",
    "s.paintCrown.quota3": "4e78",
    "s.paintCrown.refine3": "5e57",
    "s.paintCrown.refine4": "3e101",
    "s.paintSeal.ring": "1.6e34",
    "s.paintSeal.aether": "1.15e72",
    "s.paintSeal.ampCapacity": "4.45e34",
    "s.paintSeal.ampFollow": "3e48",
    "s.paintSeal.quota4": "8.68e71",
    "s.paintSeal.quota5": "1.8e72",
    "s.paintSeal.refine5": "8.68e71",
    "s.paintSeal.refine6": "2e72",
    "s.paintSeal.fireWind": "7.62e71",
    "s.paintSeal.earthWater": "8.45e71",
    "s.paintSeal.fireEarthWater": "9.12e71",
    "s.paintSeal.fireEarthWind": "9.63e71",
    "s.paintSeal.fireWaterWind": "1.1e72",
    "s.paintSeal.earthWaterWind": "1.6e72",
    "s.paintDust.source1": "9.29e102",
    "s.paintDust.source2": "1.07e120",
    "s.paintDust.ampCapacity1": "1e100",
    "s.paintDust.ampCapacity2": "1e103",
    "s.paintDust.fusion": "1e114",
    "s.paintDust.reference": "1.2e120",
    "s.paintCrown.fusion1": "2.4e57",
    "s.paintCrown.fusion2": "7.5e76",
    "s.paintCrown.boundary": "3e57",
    "s.paintCrown.reference1": "5.63e57",
    "s.paintCrown.reference2": "7.5e76",
    "s.paintCrown.ampCapacity3": "1.4e57",
    "s.paintCrown.ampCapacity4": "5.6e57",
    "s.paintCrown.ampCapacity5": "6e57",
    "s.paintCrown.source3": "5e57",
    "s.paintCrown.source4": "7.5e76",
    "s.paintCrown.symmetry1": "1e85",
    "s.paintSeal.source5": "2e71",
    "s.paintSeal.source6": "1.8e72",
    "s.paintSeal.fusion3": "1.8e72",
    "s.paintSeal.boundary1": "1e64",
    "s.paintSeal.boundary2": "1.8e72",
    "s.paintSeal.reference3": "1e64",
    "s.paintSeal.reference4": "1.8e72",
    "s.paintSeal.ampCapacity6": "1e64",
    "s.paintSeal.ampCapacity7": "8.68e71",
    "s.paintSeal.ampCapacity8": "1.8e72",
    "s.paintSeal.ampFollow1": "3e54",
    "s.paintSeal.ampFollow2": "1e64",
    "s.paintSeal.ampFollow3": "1.8e72",
    "s.paintSeal.symmetry2": "1e64",
    "s.paintSeal.symmetry3": "1.8e72"
  }
}
