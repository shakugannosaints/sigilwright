import Decimal from 'break_eternity.js'
import type { Game } from '../../src/core/economy/game'
import type { ResearchDef } from '../../src/core/economy/types'
import { R } from '../../src/core/registry'
import { ELEMENTS } from '../../src/core/sigil/types'

/** Funding capability survives the simulator's temporary, unconnected blueprint.
 * Native income and saved schedules are checked first; known legal source drawings
 * also count because growthPolicy routes them before the next production tick. */
export function fundableResearch(g: Game): ResearchDef[] {
  let currencies: Set<string> | undefined
  const sourceCurrencies = () => {
    if (currencies) return currencies
    currencies = new Set<string>()
    for (const d of Object.values(g.state.designs)) {
      if (!(d.name === 'sim' || d.id === 'el-aether' || d.name === 'audit candidate'
        || d.name === 'audit insight source' || d.name.startsWith('audit resource source '))) continue
      if (d.doc.shapes.some(s => !s.guide && !g.isUnlocked('prim', s.prim))) continue
      const shape = g.productionShape(d.id)
      if (shape?.kind !== 'generator') continue
      const output = shape.economy?.output ?? shape.output
      const produces = (id: typeof ELEMENTS[number]) => new Decimal(output[id] ?? 0).gt(0)
      for (const id of ELEMENTS) if (produces(id)) currencies.add(id)
      if (ELEMENTS.some(id => produces(id) && (R.resources.must(id).condense ?? 0) > 0)) currencies.add('mana')
      if (g.isUnlocked('node', 'altar') && ELEMENTS.some(id => id !== 'aether' && produces(id))) currencies.add('insight')
      if (g.hasResearch('r.fusion')) for (const [a, b, product] of [
        ['fire', 'water', 'steam'], ['fire', 'earth', 'magma'], ['wind', 'water', 'thunder'], ['earth', 'wind', 'dust'],
      ] as const) if (produces(a) && produces(b)) currencies.add(product)
    }
    return currencies
  }
  const reachable = (id: string, amount: Decimal) => {
    if (amount.lte(g.state.res[id] ?? 0)) return true
    const layer = R.prestige.all().find(p => p.currency === id)
    if (layer) {
      const amountForGain = layer.amountForGain?.(g.state, g.stats, amount.sub(g.state.res[id] ?? 0), g.crystallizationFactor())
      if (!amountForGain?.isFinite()) return false
      const funded = { ...g.state, run: { ...g.state.run, manaTotal: g.state.run.manaTotal.max(amountForGain) } }
      if (!layer.canReset(funded, g.stats) || layer.id === 'unity' && !g.unityDesignOk()) return false
      const missing = amountForGain.sub(g.state.run.manaTotal).max(0)
      return missing.eq(0) || g.goalFunding({ mana: g.state.res.mana.add(missing) }).eta.isFinite() || sourceCurrencies().has('mana')
    }
    return g.goalFunding({ [id]: amount }).eta.isFinite() || sourceCurrencies().has(id)
  }
  return R.research.all().filter(r => r.branch !== 'drafting' && r.branch !== 'deepen' && g.researchReady(r.id)
    && Object.entries(g.researchCost(r.id)).every(([id, amount]) => reachable(id, amount)))
}

/** Native schedules rank productive states. During a disconnected intermediate
 * layout, a smaller bill in every currency still precedes the larger bill. */
export function compareResearchFunding(g: Game, a: ResearchDef, b: ResearchDef): number {
  const ac = g.researchCost(a.id), bc = g.researchCost(b.id)
  const ae = g.goalFunding(ac).eta, be = g.goalFunding(bc).eta
  const order = ae.cmp(be)
  if (order || ae.isFinite()) return order || a.id.localeCompare(b.id)
  const currencies = new Set([...Object.keys(ac), ...Object.keys(bc)])
  let smaller = false, larger = false
  for (const id of currencies) {
    const missing = (cost: typeof ac) => new Decimal(cost[id] ?? 0).sub(g.state.res[id] ?? 0).max(0)
    const cmp = missing(ac).cmp(missing(bc))
    smaller ||= cmp < 0; larger ||= cmp > 0
  }
  return smaller && !larger ? -1 : larger && !smaller ? 1 : a.id.localeCompare(b.id)
}

/** Reconsider a pending target when a newly demonstrated method has a strictly
 * shorter funding path. Equal schedules keep their selected target stable. */
export function preferredResearchGoal(g: Game, candidates: ResearchDef[], active: ResearchDef, decisionSeconds = 30): ResearchDef {
  const best = [...candidates].sort((a, b) => compareResearchFunding(g, a, b))[0] ?? active
  const cost = g.researchCost(active.id), alternative = g.researchCost(best.id)
  const eta = g.goalFunding(cost).eta, nextEta = g.goalFunding(alternative).eta
  // Finish a target within the next decision instead of switching during its
  // last supply phase; longer waits can benefit from newly opened methods.
  if (eta.lte(decisionSeconds)) return active
  if (nextEta.lt(eta)) return best
  if (eta.isFinite() || nextEta.isFinite()) return active
  const ids = [...new Set([...Object.keys(cost), ...Object.keys(alternative)])]
  const gap = (bill: typeof cost, id: string) => new Decimal(bill[id] ?? 0).sub(g.state.res[id] ?? 0).max(0)
  return ids.every(id => gap(alternative, id).lte(gap(cost, id)))
    && ids.some(id => gap(alternative, id).lt(gap(cost, id))) ? best : active
}

/** Simulator-created research targets buy one grade, then reconsider the next
 * bill. A resumed cross-chapter target can wait behind its missing source method. */
export function refreshResearchQueue(g: Game, candidates: ResearchDef[], decisionSeconds = 30): void {
  let queue = g.state.automation.queue
  while (true) {
    const active = g.activeGoal()
    if (active?.kind !== 'research') return
    const research = candidates.find(r => r.id === active.id)
    if (!research) {
      queue = queue.filter(goal => goal !== active)
      g.setAutomation({ queue })
      continue
    }
    const preferred = preferredResearchGoal(g, candidates, research, decisionSeconds)
    if (preferred.id !== research.id) {
      g.setAutomation({ queue: queue.map(goal => goal === active
        ? { kind: 'research', id: preferred.id, level: g.researchLevel(preferred.id) + 1 } : goal) })
      return
    }
    if (active.level === undefined) {
      const level = Math.min(g.researchLevel(active.id) + 1, research.levels ?? 1)
      g.setAutomation({ queue: queue.map(goal => goal === active ? { ...goal, level } : goal) })
    }
    return
  }
}
