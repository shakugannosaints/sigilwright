import { Game } from '../../core/economy/game'
import { CommandError } from '../../core/commands/types'
import { R } from '../../core/registry'
import { deserialize, serialize } from '../../core/save/save'
import { BAL } from '../economy/balance'
import { fillTestAlbum } from './albumPresets'
import { fillGraduationProduction, reuseProductionCaches } from './productionPresets'
import { applyPaintStar, PAINT_STARS } from '../../core/paint/stars'

function discoverAll(g: Game): void {
  for (const r of R.rules.all()) if (r.discovery === 'explore') g.state.rules[r.id] = 'mastered'
  g.state.techniques = [...new Set([...g.state.techniques, ...R.techniques.all().map(t => t.id)])]
  // Record everything before granting rewards, so flow reads see a consistent catalogue.
  const rewards = []
  for (const n of R.named.all()) if (!g.state.named[n.id]) {
    g.state.named[n.id] = Date.now()
    if (n.minor) rewards.push(n.minor.reward)
  }
  for (const n of R.leyNamed.all()) if (!g.state.flags[`ley.${n.id}`]) {
    g.state.flags[`ley.${n.id}`] = 1
    if (n.minor) rewards.push(n.minor.reward)
  }
  g.invalidate()
  for (const reward of rewards) g.grantCurio(reward)
}

function researchAll(g: Game): void {
  const research = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink')
  g.state.research = [...new Set([...g.state.research, ...research.map(r => r.id)])]
  g.state.researchHistory = [...new Set([...g.state.researchHistory, ...g.state.research])]
  for (const r of research) {
    if ((r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
    for (const rule of R.rules.all()) if (rule.research === r.id || r.unlocks.rules?.includes(rule.id)) g.state.rules[rule.id] = 'mastered'
  }
  g.state.pin = undefined
  g.invalidate()
}

function unlockAll(g: Game): void {
  g.state.ward = Math.max(g.state.ward, ...R.wardTiers.all().map(w => w.tier))
  g.state.flags.altar = 1 // Unlock the node without adding it to the player's blueprint.
  g.state.flags['ability.fusion'] = 1
  g.state.flags['ability.ley'] = 1
  g.state.life.reforges = Math.max(1, g.state.life.reforges)
  g.state.life.ascensions = Math.max(1, g.state.life.ascensions)
  g.state.life.unities = Math.max(1, g.state.life.unities)
  g.state.life.sealTotal = g.state.life.sealTotal.max(Math.max(...BAL.ch6.album.slotSeals))
  g.state.guide.done = [...new Set([...g.state.guide.done, ...R.guide.all().map(step => step.id)])]
  g.state.stars = [...new Set([...g.state.stars, ...R.stars.all().map(s => s.id)])]
  for (const s of PAINT_STARS) applyPaintStar(g.state, s.id)
  for (const f of R.familiars.all()) g.state.familiars[f.id] = true
  for (const u of R.upgrades.all()) {
    // Compatibility-only upgrades cap at their already purchased level.
    // Never grant new legacy depth rights or lower existing paid investments.
    const current = g.state.upgrades[u.id] ?? 0
    const granted = Math.min(u.max ?? 1, u.levelCap?.(g.state) ?? Infinity)
    if (granted > current) g.state.upgrades[u.id] = granted
  }
  researchAll(g)
  discoverAll(g)
  for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
  g.invalidate()
  fillTestAlbum(g)
  fillGraduationProduction(g)
  // A deployed root needs its whole reference closure, including children that
  // have no blueprint card of their own. Unused library works stay editable,
  // but must not enqueue a solve for every gifted drawing.
  const used = new Set(g.state.blueprint.nodes.flatMap(n => n.design ? [n.design] : []))
  const pending = [...used]
  for (let i = 0; i < pending.length; i++) for (const s of g.state.designs[pending[i]]?.doc.shapes ?? []) {
    if (s.prim !== 'sub') continue
    const id = `d${s.p.did}`
    if (!used.has(id)) { used.add(id); pending.push(id) }
  }
  for (const d of Object.values(g.state.designs)) if (!used.has(d.id)) d.unresolved = true
  g.invalidate()
}

/** Exact standalone inputs only. No registration, completion, help text or public announcement. */
export function executeTestCode(g: Game, input: string): boolean {
  const code = input.trim().toLowerCase()
  if (!['fkxqsvivo50', 'iseedeadpeople', 'blacksheepwall', 'whosyourdaddy'].includes(code)) return false
  if (code === 'fkxqsvivo50') {
    if (g.state.speedrun) throw new CommandError({ key: 'cmd.msg.normalModeOnly' })
    g.recordAction('test-tool', { tool: code })
    g.simulate(50 * 60)
  }
  else {
    // Stage bulk changes so an invalid preset cannot leave a half-unlocked live save.
    const next = new Game(deserialize(serialize(g.state)))
    next.recordAction('test-tool', { tool: code })
    if (code === 'iseedeadpeople') discoverAll(next)
    else if (code === 'blacksheepwall') researchAll(next)
    else unlockAll(next)
    const ending = !g.state.flags.ending && next.state.flags.ending
    g.state = next.state
    g.invalidate()
    reuseProductionCaches(g, next)
    if (ending) g.bus.emit('ending', { at: g.state.life.playTime })
  }
  g.bus.emit('change', undefined)
  return true
}
