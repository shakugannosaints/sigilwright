/** Isolated hypothesis: physical evidence and one cumulative ley field. */
import { chainStage, chainAssignments } from './ley-density-rules.mjs'

export const UNIFIED_VARIANTS = [
  { id: 'gentle', name: '轻度拥挤折减', overlap: .25, cap: 24, knee: 20 },
  { id: 'root', name: '平方根累计', overlap: .35, mode: 'root', scale: 3 },
  { id: 'common', name: '共同支撑', overlap: .35, cap: 24, knee: 20 },
  { id: 'strong', name: '较强拥挤折减', overlap: .5, cap: 24, knee: 20 },
]
export const separation = .107
export const fieldMultiplier = (score, v = UNIFIED_VARIANTS[1]) => v.mode === 'root'
  ? 1 + v.scale * (Math.sqrt(1 + Math.max(0, score)) - 1)
  : 1 + v.cap * -Math.expm1(-Math.max(0, score) / v.knee)
const unique = a => [...new Set(a)]
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const diminishing = x => 2 * (Math.sqrt(1 + x) - 1)

/** Geometry receives coordinates and coefficients; category, role and names are absent. */
export function makeUnifiedAnalyzer(geo, chord, relationProviders = []) {
  const { physicalTracks, onTrack, trackDirection } = geo
  const normalize = lines => lines.map(l => {
    if (l.kind) return l
    const [a, b] = chord(l)
    return { id: l.id, kind: 'segment', a, b }
  })
  function features(points, lines, coefficients = {}) {
    const c = { line: .9, ratio: .5, cross: .25, tangent: 1, orbit: 1, junction: 1, ...coefficients }
    const tracks = physicalTracks(normalize(lines))
    const members = tracks.map(t => points.flatMap((p, i) => onTrack(t, p) ? [i] : []))
    const relations = []
    const add = (family, receivers, witnesses, ts, weight) => {
      if (weight > 0) relations.push({ family, receivers: unique(receivers), witnesses: unique(witnesses), tracks: unique(ts), weight })
    }
    for (let t = 0; t < tracks.length; t++) {
      if (tracks[t].kind !== 'segment' || members[t].length < 3) continue
      const ids = members[t]
      add('line', ids, ids, [t], c.line * Math.min(3, ids.length - 2))
      const u = tracks[t].direction
      const coordinates = ids.map(i => points[i].x * u.x + points[i].y * u.y).sort((a, b) => a - b)
      const gaps = coordinates.slice(1).map((n, i) => n - coordinates[i])
      let hit = 0
      for (let j = 1; j < gaps.length; j++) if (Math.min(gaps[j], gaps[j - 1]) > 1e-6) {
        const ratio = Math.max(gaps[j] / gaps[j - 1], gaps[j - 1] / gaps[j])
        if ([2, (1 + Math.sqrt(5)) / 2].some(target => Math.abs(ratio / target - 1) <= .08)) hit++
      }
      // The spacing relation includes its underlying collinear evidence.
      if (hit) add('spacing', ids, ids, [t], c.line * Math.min(3, ids.length - 2) + c.ratio * hit / (ids.length - 2))
    }
    for (let a = 0; a < points.length; a++) for (let b = 0; b < points.length; b++) if (a !== b) {
      const sides = [[], []]
      tracks.forEach((tr, t) => {
        if (tr.kind !== 'segment' || !onTrack(tr, points[a], .052)) return
        const u = tr.direction, normal = { x: -u.y, y: u.x }
        const signed = (points[b].x - tr.origin.x) * normal.x + (points[b].y - tr.origin.y) * normal.y
        if (Math.abs(Math.abs(signed) - .052) > .003) return
        const q = { x: points[b].x - signed * normal.x, y: points[b].y - signed * normal.y }
        if (!onTrack(tr, q, .45 * .052)) return
        const side = (points[b].x - points[a].x) * (q.y - points[a].y) - (points[b].y - points[a].y) * (q.x - points[a].x)
        sides[side < 0 ? 0 : 1].push(t)
        add('tangent', [a, b], [a, b], [t], c.tangent)
      })
      for (const x of sides[0]) for (const y of sides[1]) add('paired', [a, b], [a, b], [x, y], 3 * c.tangent)
    }
    for (let focus = 0; focus < points.length; focus++) {
      const layers = tracks.flatMap((tr, t) => tr.kind === 'arc' && members[t].length >= 2 && dist(tr.origin, points[focus]) <= .003 ? [t] : [])
      // Enumerate all one/two/three-layer proofs. Extra evidence preserves earlier proofs.
      const sets = layers.map(t => [t])
      for (let a = 0; a < layers.length; a++) for (let b = a + 1; b < layers.length; b++) {
        if (Math.abs(tracks[layers[a]].radius - tracks[layers[b]].radius) < separation) continue
        sets.push([layers[a], layers[b]])
        for (let d = b + 1; d < layers.length; d++) if ([a, b].every(k => Math.abs(tracks[layers[k]].radius - tracks[layers[d]].radius) >= separation)) sets.push([layers[a], layers[b], layers[d]])
      }
      for (const ls of sets) {
        const ids = unique([focus, ...ls.flatMap(t => members[t])])
        add('orbit', ids, ids, ls, [0, 1.2, 4.8, 5.7][ls.length] * c.orbit)
        if (ls.length < 2) continue
        tracks.forEach((tr, t) => {
          if (tr.kind !== 'segment' || !onTrack(tr, points[focus], .052)) return
          for (const side of [-1, 1]) {
            const aligned = ls.flatMap(layer => members[layer].filter(i => onTrack(tr, points[i]) && side *
              ((points[i].x - points[focus].x) * tr.direction.x + (points[i].y - points[focus].y) * tr.direction.y) > .052).map(i => ({ layer, i })))
            const used = unique(aligned.map(a => a.layer)), ids = unique([focus, ...aligned.map(a => a.i)])
            if (used.length >= 2) add('radial', ids, ids, [t, ...used], (used.length === 2 ? 4.2 : 4.8) * c.orbit)
          }
        })
      }
    }
    for (let p = 0; p < points.length; p++) {
      const through = tracks.flatMap((tr, t) => members[t].length >= 2 && onTrack(tr, points[p], .052) ? [t] : [])
      const separated = (a, b) => {
        const u = trackDirection(tracks[a], points[p]), v = trackDirection(tracks[b], points[p])
        return Math.abs(u.x * v.y - u.y * v.x) >= Math.sin(Math.PI / 12)
      }
      for (let a = 0; a < through.length; a++) for (let b = a + 1; b < through.length; b++) if (separated(through[a], through[b])) {
        const pair = [through[a], through[b]], ids = unique(pair.flatMap(t => members[t]))
        add('crossing', [p], ids, pair, (c.cross + 1.2 * c.junction))
        for (let d = b + 1; d < through.length; d++) if (pair.every(t => separated(t, through[d]))) {
          const triple = [...pair, through[d]]
          add('crossing', [p], triple.flatMap(t => members[t]), triple, (2 * c.cross + 2.1 * c.junction))
        }
      }
    }
    // Extensions emit the same proof records as the built-in geometric relations.
    // Their weights share the exact same evidence atoms and occupancy settlement.
    for (const provider of relationProviders) for (const r of provider({ points, tracks, members, coefficients: c })) {
      add(r.family, r.receivers, r.witnesses, r.tracks, r.weight)
    }
    // Per receiving array, partner and physical track: the strongest explanation
    // occupies the same evidence atom. Shared proof has one numerical contribution.
    const atoms = Array.from({ length: points.length }, () => new Map())
    for (const r of relations) for (const i of r.receivers) {
      const partners = r.witnesses.filter(j => j !== i)
      const amount = r.weight / Math.max(1, partners.length * r.tracks.length)
      for (const j of partners) for (const t of r.tracks) {
        const key = `${j}:${t}`
        atoms[i].set(key, Math.max(amount, atoms[i].get(key) ?? 0))
      }
    }
    const pairs = atoms.map(row => {
      const totals = Array(points.length).fill(0)
      for (const [key, amount] of row) totals[Number(key.split(':')[0])] += amount
      return totals.map(diminishing)
    })
    const crowding = points.map((p, i) => 1 + points.reduce((sum, q, j) => i === j ? sum : sum + Math.max(0, 1 - (dist(p, q) / separation) ** 2) ** 2, 0))
    return { pairs, crowding, relationCounts: Object.fromEntries(unique(relations.map(r => r.family)).map(f => [f, relations.filter(r => r.family === f).length])), tracks: tracks.length }
  }
  function score(f, v = UNIFIED_VARIANTS[1]) {
    const freedom = f.crowding.map(x => x ** -v.overlap)
    return f.pairs.map((row, i) => row.reduce((s, x, j) => s + x * freedom[i] * freedom[j], 0))
  }
  return { features, score, normalize }
}

/** Carrier amounts follow the unchanged intrinsic amplifier; field history is cumulative. */
export function evaluateUnified(scores, plan, x, profile, amp, variant) {
  let output = 0
  for (const group of plan.groups) {
    let carrier = x / plan.groups.length, total = scores[plan.source]
    group.forEach((i, d) => { carrier = chainStage(carrier, 1, d, profile, amp); total += scores[i] })
    output += carrier * fieldMultiplier(total, variant)
  }
  return output
}
export function bestUnified(candidates, profile, amp, depth, x, variant) {
  let best
  for (const l of candidates) {
    const scores = l.analysis[profile.id][variant.id]
    for (const plan of chainAssignments(scores, depth)) {
      const value = evaluateUnified(scores, plan, x, profile, amp, variant)
      if (!best || value > best.value) best = { layout: l.id, ...plan, value }
    }
  }
  return best
}

// Packet histories survive splits and joins; each physical array contributes once
// to a packet. Different histories remain separate, including after convergence.
export const packetValue = (packet, variant) => packet.carrier * fieldMultiplier(Object.values(packet.support).reduce((s, n) => s + n, 0), variant)
export const visitPacket = (packet, id, score) => ({ ...packet, support: { ...packet.support, [id]: Math.max(score, packet.support[id] ?? 0) } })
export const splitPacket = (packet, weights) => weights.map(w => ({ ...packet, carrier: packet.carrier * w / weights.reduce((a, b) => a + b, 0), support: { ...packet.support } }))
export const joinPackets = packets => packets.map(p => ({ ...p, support: { ...p.support } }))
