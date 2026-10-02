import { R, defineResearch, defineWardTier } from '../../core/registry'
import type { AlbumEntry, WardRequirement } from '../../core/economy/types'
import { Game, designP } from '../../core/economy/game'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { BAL } from './balance'
import { FMT } from './research'

// Chapter VI — ward tier VI «Album»: interlocking triangles and the album. The album holds twelve
// works; each must carry a style signature (its three strongest structure rules) that differs from
// every work already enshrined, and a quality floor. Every work multiplies output and seals by its
// log-quality. Seven works including a Sri Yantra complete the chronicle.
const C6 = BAL.ch6
const T6 = 6

// ── Ward tier VI ────────────────────────────────────────────────
export const rewriteLevels = (g: Game) =>
  R.upgrades.all().filter(u => u.group === 'rewrite').reduce((n, u) => n + (g.state.upgrades[u.id] ?? 0), 0)

defineWardTier({
  id: 'ward.6', tier: 6, nameKey: 'ward.6', descKey: 'ward.6.desc',
  cost: {},
  requirements: (g): WardRequirement[] => {
    const rw = rewriteLevels(g)
    const running = g.leyOpen() && g.ley().named.includes(C6.ward.leyFlag) && g.leyPoints().filter(p => p.gen).length >= 3 && g.ley().mean > 1
    if (running) g.state.flags['ability.ley'] = 1
    const ley = Boolean(g.state.flags['ability.ley'])
    return [
      { key: 'ward.req.rewrites', params: { n: C6.ward.rewrites }, progress: Math.min(1, rw / C6.ward.rewrites), ok: rw >= C6.ward.rewrites },
      { key: 'ward.req.sealTotal', params: { n: C6.ward.sealTotal }, progress: Math.min(1, g.state.life.sealTotal.toNumber() / C6.ward.sealTotal), ok: g.state.life.sealTotal.toNumber() >= C6.ward.sealTotal },
      { key: 'ward.req.leyDesargues', params: {}, progress: ley ? 1 : 0, ok: ley },
    ]
  },
})

// ── Research (ward tier VI) ─────────────────────────────────────
defineResearch({
  id: 'r.itri', branch: 'form', nameKey: 'rs.itri', descKey: 'rs.itri.desc', flavorKey: 'flavor.rs.itri', icon: 'itri',
  cost: C6.research.itri, requires: [], unlocks: { prims: ['itri'] }, tier: T6, col: 8, row: 0,
})
const deepen6 = (key: keyof typeof C6.deepen, base: number, col: number) => {
  const d = C6.deepen[key]
  const id = `r.d.${key}`
  defineResearch({
    id, branch: 'deepen', nameKey: `rs.d.${key}`, descKey: `rs.d.${key}.desc`, icon: 'deepen',
    cost: d.cost, growth: d.growth, levels: d.levels, requires: ['r.itri'], gateRule: `st.${key}`, unlocks: {},
    modsAt: L => (L > 0 ? [{ stat: `tune.st.${key}.per`, op: 'add', value: d.per * L, source: id }] : []),
    show: L => ({ cur: FMT.pct(base + d.per * L), next: FMT.pct(base + d.per * Math.min(L + 1, d.levels)) }),
    col, row: 5, tier: T6,
  })
}
deepen6('concur', C6.concur, 3)
deepen6('coaxis', C6.coaxis, 4)

// ── Album ───────────────────────────────────────────────────────
export const albumOpen = (g: Game) => g.state.ward >= T6

/** Style signature: the three structure rules that lift the design's output the most. */
export function albumSignature(a: SigilAnalysis): string[] {
  const w = new Map<string, number>()
  const total = a.cores.reduce((s, c) => s + c.value, 0) || 1
  for (const c of a.cores) for (const m of c.muls) {
    const def = R.rules.get(m.rule)
    if (!def || def.phase !== 'structure' || m.mul <= 1) continue
    w.set(m.rule, (w.get(m.rule) ?? 0) + (c.value / total) * Math.log(m.mul))
  }
  return [...w].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 3).map(([id]) => id)
}

export const albumThreshold = (n: number) => C6.album.p0 * C6.album.pg ** n

export interface AlbumCheck {
  ok: boolean
  P: number
  need: number
  sig: string[]
  named: string[]
  /** Existing works sharing more than one signature rule. */
  clash: AlbumEntry[]
  replaces?: AlbumEntry
  reqs: { key: string; params: Record<string, string | number>; ok: boolean }[]
}

/** Album slots open so far: every slot whose lifetime-seal mark has been reached. */
export function albumSlotsOpen(g: Game): number {
  const total = g.state.life.sealTotal
  return C6.album.slotSeals.filter(v => total.gte(v)).length
}

export function albumCheck(g: Game, did: string): AlbumCheck | null {
  const d = g.state.designs[did]
  if (!d) return null
  const a = g.analyzeDoc(d.doc, did)
  const P = designP(a)
  const sig = albumSignature(a)
  const replaces = g.state.album.find(e => e.did === did)
  const others = g.state.album.filter(e => e !== replaces)
  const need = albumThreshold(others.length)
  const clash = others.filter(e => e.sig.filter(r => sig.includes(r)).length > C6.album.overlap)
  const reqs: AlbumCheck['reqs'] = [
    { key: 'album.req.generator', params: {}, ok: a.kind === 'generator' },
    { key: 'album.req.sig', params: {}, ok: sig.length === 3 },
    { key: 'album.req.P', params: { n: Math.ceil(need) }, ok: P >= need },
    { key: 'album.req.distinct', params: {}, ok: clash.length === 0 },
    { key: 'album.req.slot', params: { n: albumSlotsOpen(g) }, ok: Boolean(replaces) || others.length < albumSlotsOpen(g) },
  ]
  if (replaces) reqs.push({ key: 'album.req.better', params: { n: Math.ceil(replaces.P) }, ok: P > replaces.P })
  return { ok: reqs.every(r => r.ok), P, need, sig, named: a.named.filter(n => !R.named.get(n.id)?.minor).map(n => n.id), clash, replaces, reqs }
}

export function enshrine(g: Game, did: string): boolean {
  if (!albumOpen(g)) return false
  const c = albumCheck(g, did)
  if (!c?.ok) return false
  const d = g.state.designs[did]
  const entry: AlbumEntry = {
    id: c.replaces?.id ?? `w${Date.now().toString(36)}${g.state.album.length}`, did, name: d.name,
    doc: JSON.parse(JSON.stringify(d.doc)) as SigilDoc, P: c.P, sig: c.sig, named: c.named, at: g.state.life.playTime,
  }
  g.state.album = c.replaces ? g.state.album.map(e => (e === c.replaces ? entry : e)) : [...g.state.album, entry]
  g.invalidate()
  g.bus.emit('album:enshrine', { id: entry.id })
  if (endingReached(g.state.album) && !g.state.flags['ending']) {
    g.state.flags['ending'] = 1
    g.bus.emit('ending', { at: g.state.life.playTime })
  }
  g.bus.emit('change', undefined)
  return true
}

/** The chronicle completes with `ending` works in the album, one of them a Sri Yantra. */
export const endingReached = (album: AlbumEntry[]) => album.length >= C6.album.ending && album.some(e => e.named.includes('named.yantra'))

export function unenshrine(g: Game, id: string): void {
  g.state.album = g.state.album.filter(e => e.id !== id)
  g.invalidate()
  g.bus.emit('change', undefined)
}

/** Album multiplier: 1 + per × Σ log10 P over enshrined works. */
export const albumMul = (album: AlbumEntry[]) => 1 + C6.album.per * album.reduce((s, e) => s + Math.log10(Math.max(10, e.P)), 0)

Game.modHooks.push(g => {
  const album = g.state.album ?? []
  if (album.length === 0) return []
  const m = albumMul(album)
  return [
    { stat: 'output.mul', op: 'mul', value: m, source: 'album' },
    { stat: 'seal.mul', op: 'mul', value: m, source: 'album' },
  ]
})
