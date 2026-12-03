import type { Game } from '../core/economy/game'
import { desktop } from './desktop'

// Bit positions are part of the shipped Steam stats. Keep them stable.
const major = ['named.yantra', 'named.seed', 'named.hexagram', 'named.flower', 'named.golden', 'named.reuleaux', 'named.trefoil', 'named.sequence', 'named.gauss']
const curios = [
  'twelve', 'solar', 'eight', 'rings', 'trio', 'beads', 'medial', 'squared', 'cross', 'sun', 'wheel', 'hive',
  'grid', 'pentacle', 'eye', 'moon', 'web', 'cube', 'seven', 'eightfold', 'lotus', 'ten', 'pent5', 'six',
  'gemini', 'taiji', 'astroid', 'deltoid', 'triskele', 'clover', 'pentcusp', 'hexcusp', 'mandala', 'hourglass',
  'rhomb', 'peak',
].map(id => 'named.c.' + id)
curios.push('ley.c.ltrio', 'ley.c.lhub', 'ley.quad', 'ley.grid', 'ley.pappus', 'ley.desargues')

const melodyFlag = 'steam.starMelody'
function mask(ids: readonly string[], game: Game): number {
  return ids.reduce((value, id, bit) => {
    const ley = id.startsWith('ley.')
    return game.namedCollected(ley ? id.slice(4) : id, ley) ? value | 1 << bit : value
  }, 0)
}

export function rememberSteamMelody(game: Game): void {
  game.state.flags[melodyFlag] = 1
}

let wanted: readonly [number, number, number, boolean] = [0, 0, 0, false]
let confirmed = wanted
let pending: Promise<void> | undefined

/** Give Steam the collected entries, never the geometry or a list of unrevealed names. */
export function syncSteamAchievements(game: Game): void {
  if (!desktop?.steam) return
  const next = [wanted[0] | mask(major, game), wanted[1] | mask(curios.slice(0, 31), game),
    wanted[2] | mask(curios.slice(31), game), wanted[3] || !!game.state.flags[melodyFlag]] as const
  if (next.some((value, index) => value !== wanted[index])) wanted = next
  submit()
}

function submit(): void {
  const steam = desktop?.steam
  if (!steam || pending || wanted === confirmed) return
  const values = wanted
  pending = steam.achievements(...values).then(() => {
    confirmed = values
  }, error => {
    console.warn('[steam achievements]', error)
  }).finally(() => {
    pending = undefined
    if (confirmed === values) submit()
  })
}
