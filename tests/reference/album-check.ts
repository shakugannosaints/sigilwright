// Uncached album check (c928bee algorithm), with the current catalogue acceptance policy.
import { R } from '../../src/core/registry'
import { Game, designP } from '../../src/core/economy/game'
import { designIdentities } from '../../src/core/sigil/sub-contract'
import { BAL } from '../../src/content/economy/balance'
import { albumSignature, albumSlot, albumNextStage, albumMethodShare, albumThreshold, albumSlotsOpen, albumCommission, GRADUATION_TASKS, type AlbumCheck } from '../../src/content/economy/chapter6'
const C6 = BAL.ch6

export function referenceAlbumCheck(g: Game, did: string, requestedSlot?: number, requestedStage?: number): AlbumCheck | null {
  const d = g.state.designs[did]
  if (!d) return null
  const a = g.analysisFor(did)
  if (!a) return null
  const named = a.named.filter(n => {
    if (g.state.named[n.id]) return true
    const p = R.named.must(n.id).progress
    return g.state.ward >= p.tier && (p.research ?? []).every(id => g.hasResearch(id))
  })
  const P = designP(a)
  const sig = albumSignature(a)
  const slot = requestedSlot ?? g.state.album.find(e => e.did === did && e.slot !== undefined)?.slot ??
    Array.from({ length: C6.album.slots }, (_, i) => i).find(i => !albumSlot(g.state.album, i)) ?? C6.album.slots
  const replaces = albumSlot(g.state.album, slot)
  const legacy = g.state.album.find(e => e.did === did && e.slot === undefined)
  const others = g.state.album.filter(e => e !== replaces && e !== legacy)
  const task = GRADUATION_TASKS[slot]
  const methodShare = task ? albumMethodShare(a, task.rules) : 0
  const earned = task ? [3, 2, 1].find(stage => P >= albumThreshold(slot, stage)
    && methodShare + 1e-10 >= C6.album.stageShares[stage - 1]
    && !(stage === 3 && 'named' in task && !named.some(n => n.id === task.named))) ?? 1 : 3
  const stage = requestedStage !== undefined ? Math.max(1, Math.min(3, requestedStage)) : Math.max(albumNextStage(g, slot), earned)
  const need = albumThreshold(slot, stage)
  // Compare resolved content, including equivalent child aliases; shape IDs and names are irrelevant.
  const ids = designIdentities({ ...g.state.designs, 'd-1': { doc: d.doc },
    ...Object.fromEntries(others.map((e, i) => [`d${-2 - i}`, { doc: e.doc }])) })
  const identity = ids.identity(-1)
  const clash = others.filter((e, i) => e.did === did || ids.identity(-2 - i) === identity)
  const reqs: AlbumCheck['reqs'] = [
    { key: 'album.req.generator', params: {}, ok: a.kind === 'generator' },
    { key: 'album.req.P', params: { n: Math.ceil(need) }, ok: P >= need },
    { key: 'album.req.distinct', params: {}, ok: clash.length === 0 },
    { key: 'album.req.slot', params: { n: albumSlotsOpen(g) }, ok: Number.isInteger(slot) && slot >= 0 && slot < albumSlotsOpen(g) },
  ]
  if (task) {
    const share = C6.album.stageShares[stage - 1]
    reqs.splice(2, 0, { key: 'album.req.method', params: { method: `album.task.${task.id}`, n: Math.round(share * 100) }, ok: methodShare + 1e-10 >= share })
  }
  if (task && 'named' in task && stage === 3) reqs.push({ key: 'album.req.named', params: { name: R.named.get(task.named)?.nameKey ?? task.named }, ok: named.some(n => n.id === task.named) })
  if (replaces && stage <= (replaces.stage ?? 3)) reqs.push({ key: 'album.req.better', params: { n: Math.ceil(replaces.P) }, ok: P > replaces.P })
  const geometryOk = reqs.every(r => r.ok), cost = albumCommission(g, slot, stage)
  return { ok: geometryOk && g.canAfford(cost), geometryOk, cost, P, need, sig, named: named.filter(n => !R.named.get(n.id)?.minor).map(n => n.id), clash, replaces, slot, methodShare, stage, reqs }
}
