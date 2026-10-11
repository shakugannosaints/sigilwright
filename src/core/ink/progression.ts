import type { Game } from '../economy/game'
import { newState } from '../economy/state'
import { R } from '../registry'
import { analyze } from '../sigil/analyze'
import type { SigilDoc } from '../sigil/types'
import type { InkId } from './types'
import { FUSIONS } from '../sigil/types'

export const N0_STUDIES = ['r.boundary.scale', 'r.boundary.precision', 'r.boundary.feedback', 'r.boundary.recursion', 'r.boundary.anchor']
export const inInkWorld = (g: Game) => g.state.inkWorld?.version === 1
export const inkCoverage = (g: Game) => .1 * (1 + .25 * g.researchLevel('r.ink.efficiency'))
export function inkContext(g: Game) {
  return inInkWorld(g) ? {
    coverage:inkCoverage(g), power:1+.15*g.researchLevel('r.ink.power'),
    similar:g.hasResearch('r.ink.similar'), opposite:g.hasResearch('r.ink.opposite'), geometry:g.hasResearch('r.ink.processing'),
    processingStage:g.hasResearch('r.ink.correspondence')?6:g.hasResearch('r.ink.hierarchy')?5:g.hasResearch('r.ink.envelope')?4
      :g.hasResearch('r.ink.coordination')?3:g.hasResearch('r.ink.domains')?2:g.hasResearch('r.ink.processing')?1:0,
    processingMethods:g.hasResearch('r.ink.arrays')?4:g.hasResearch('r.ink.junctions')?3:g.hasResearch('r.ink.closed')?2:g.hasResearch('r.ink.contour')?1:0,
    processingSpatial:g.hasResearch('r.ink.multicentre')?4:g.hasResearch('r.ink.holeCorrespondence')?3:g.hasResearch('r.ink.weaving')?2:g.hasResearch('r.ink.rooms')?1:0,
  } : undefined
}
export const inkUnlocked = (g: Game, id: InkId) => inInkWorld(g) && g.hasResearch(`r.ink.${id in FUSIONS ? 'mixer' : id}`)
export function validN0(g: Game, id: string, doc: SigilDoc): boolean {
  if (inInkWorld(g) || !g.state.flags.ending || !N0_STUDIES.every(r => g.hasResearch(r))) return false
  const self = doc.shapes.filter(s => !s.guide && s.prim === 'sub' && s.p.did === Number(id.slice(1)))
  if (self.length !== 1) return false
  const p = self[0].p
  if (!(p.r > 0 && p.r < 1) || Math.hypot(p.cx, p.cy) + p.r > 1 + 1e-8) return false
  const local = { ...doc, shapes: doc.shapes.filter(s => s !== self[0]) }
  const a = analyze(local, { ...g.ctx(), sub: () => null }, { namedFilter: () => false })
  return a.cores.some(c => c.core.kind !== 'sub' && c.value > 0)
}
/** A new economy with durable exploration/tool rights. No former investment,
 * wallet, automation order or reward floor is carried into the fresh run. */
export function enterN0(g: Game, id: string): void {
  const old = g.state, ctx = g.ctx(), fresh = newState(old.lastSeen, old.speedrun ? 'speedrun' : 'normal')
  fresh.designs = old.designs; fresh.designOrder = old.designOrder; fresh.designFolders = old.designFolders
  fresh.album = old.album; fresh.named = old.named; fresh.techniques = old.techniques; fresh.rules = { ...old.rules }; fresh.trials = old.trials
  fresh.namedDiscoveries = { ...old.namedDiscoveries }; fresh.leyDiscoveries = { ...old.leyDiscoveries }
  fresh.researchHistory = [...new Set([...old.researchHistory, ...old.research])]
  fresh.researchDiscoveries = [...(old.researchDiscoveries ?? [])]
  fresh.created = old.created; fresh.nextId = old.nextId; fresh.seen = old.seen.filter(k => !k.startsWith('r:')); fresh.guide = old.guide
  fresh.speedrun = old.speedrun
  const native = ['prim', 'construct', 'tool'] as const
  for (const kind of native) {
    const ids = kind === 'prim' ? R.primitives.all().map(p => p.id) : kind === 'construct' ? R.constructs.all().map(p => p.id) : R.research.all().flatMap(r => r.unlocks.tools ?? [])
    for (const tool of ids) if (g.isUnlocked(kind, tool)) fresh.flags[`tool.${kind}.${tool}`] = 1
  }
  for (const snap of g.snapSets()) fresh.flags[`tool.snap.${snap.id}`] = 1
  for (const [key, value] of Object.entries(old.flags)) if (key.startsWith('ley.') || key.startsWith('album.')) fresh.flags[key] = value
  // Graduation is an exploration milestone; its economic purchases still reset.
  fresh.flags.started = 1; fresh.flags.ending = 1; fresh.flags['ink.0'] = 1; fresh.flags['fix.curioFloorsRetired'] = 1
  // The economy settles once. Reloading an interrupted presentation only needs
  // to acknowledge the arrival; it must never grant the starter ink again.
  fresh.flags['ink.entryPending'] = 1
  fresh.res['ink.raw'] = fresh.res['ink.raw'].add(1)
  fresh.inkWorld = { version: 1, enteredAt: old.life.playTime, sourceId: id, sourceDoc: JSON.parse(JSON.stringify(old.designs[id].doc)),
    usage: { capacity: ctx.capacity, precision: .00001, symCap: ctx.symCap, junctionCap: ctx.junctionCap, ward: ctx.wardTier ?? 6, subDepth: g.economicSubDepth() } }
  // The vision ends on two quiet devices. Retained ordinary drawings can be
  // placed by the player afterwards to restart the ordinary economy.
  fresh.blueprint.nodes.push({ id: `n${fresh.nextId++}`, type: 'ink-source', x: 140, y: 220 })
  g.state = fresh; g.invalidate(); g.bus.emit('blueprint:change', undefined)
  g.bus.emit('ink:entered', { id, resources: Object.fromEntries(Object.entries(old.res).map(([key, value]) => [key, value.toString()])) })
}
