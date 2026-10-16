import { R } from '../../core/registry'
import type { Game } from '../../core/economy/game'
import { isPaintSky } from '../../core/paint/stars'

/** Explain purchases available after this reset at the current chapter. */
export function previewInvestment(g: Game, p: ReturnType<Game['prestigePreview']>) {
  const after = { ...g.state, life: { ...g.state.life,
    reforges: g.state.life.reforges + Number(p.layer === 'reforge'),
    ascensions: g.state.life.ascensions + Number(p.layer === 'ascend'),
    unities: g.state.life.unities + Number(p.layer === 'unity') } }
  const visible = (id: string) => !!R.upgrades.get(id)?.visible(after)
  const targetVisible = !!p.target && p.targets.every(visible)
  const affordable = p.affordable.filter(visible)
  const star = p.layer === 'reforge' && !targetVisible ? R.stars.all()
    .filter(s => !isPaintSky(s.sky ?? 'I') && g.starCurrency(s.id) === p.currency && g.starReady(s.id))
    .sort((a, b) => g.starCost(a.id).cmp(g.starCost(b.id)) || a.id.localeCompare(b.id))[0] : undefined
  const starCost = star ? g.starCost(star.id) : undefined
  return { targetVisible, affordable, star, starCost,
    starFunded: !!starCost && g.state.res[p.currency].add(p.gain).gte(starCost) }
}
