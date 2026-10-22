/** Experimental ley rules. Imported by audit tools only. */
export const DENSITY_VARIANTS = [
  { id: 'current', name: '现行规则', current: true },
  { id: 'hard-merge', name: '重叠硬合并', hardMerge: true, knee: 3, ceiling: 8, fill: 2, premium: .12 },
  { id: 'soft-6', name: '饱和上沿 6', knee: 3, ceiling: 6, fill: 2, premium: .12 },
  { id: 'soft-8', name: '饱和上沿 8', knee: 3, ceiling: 8, fill: 2, premium: .12 },
  { id: 'soft-10', name: '饱和上沿 10', knee: 4, ceiling: 10, fill: 2, premium: .12 },
  { id: 'named-after', name: '具名倍率保留在饱和之后', knee: 3, ceiling: 6, fill: 2, premium: .12, namedAfter: true },
]
export const separation = .107
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

// A complete incidence witness is required for the four major named structures.
// Extra points and lines are permitted; mapped points have separate footprints.
export function incidenceWitness(pattern, target, maxVisits = 100000) {
  const pn = pattern.points.length, tn = target.points.length
  const make = m => {
    const ids = new Map(m.points.map((p, i) => [p.id, i]))
    const links = Array.from({ length: m.points.length + m.active.length }, () => new Set())
    m.active.forEach((line, j) => line.members.forEach(id => {
      const i = ids.get(id); links[i].add(m.points.length + j); links[m.points.length + j].add(i)
    }))
    return links
  }
  if (tn < pn || target.active.length < pattern.active.length) return { found: false, visits: 0 }
  const p = make(pattern), t = make(target), mapping = Array(p.length).fill(-1), taken = new Set()
  const candidates = p.map((neighbors, i) => t.map((ns, j) => j)
    .filter(j => (i < pn) === (j < tn) && t[j].size >= neighbors.size))
  let visits = 0, exhausted = false
  function search(left) {
    if (!left) return true
    if (++visits > maxVisits) { exhausted = true; return false }
    let chosen = -1, choices
    for (let i = 0; i < p.length; i++) if (mapping[i] < 0) {
      const possible = candidates[i].filter(j => !taken.has(j) && [...p[i]].every(k => mapping[k] < 0 || t[j].has(mapping[k])) &&
        (i >= pn || mapping.slice(0, pn).every(k => k < 0 || dist(target.points[k], target.points[j]) >= separation)))
      if (!possible.length) return false
      if (!choices || possible.length < choices.length || possible.length === choices.length && p[i].size > p[chosen].size) {
        chosen = i; choices = possible
      }
    }
    for (const j of choices) {
      mapping[chosen] = j; taken.add(j)
      if (search(left - 1)) return true
      mapping[chosen] = -1; taken.delete(j)
      if (exhausted) return false
    }
    return false
  }
  return { found: search(p.length), visits, exhausted, mapping: [...mapping] }
}

export function makeDensityAnalyzer({ analyzeLey, buildLeyModel, rules, named, templates }) {
  const patterns = templates.map(l => ({ id: l.id, model: buildLeyModel(l.pts.map((p, i) => ({ ...p, id: `p${i}`, gen: false })), l.lines,
    { tol: 1e-6, maxLines: 99, tune: (_, fallback) => fallback }) }))
  let featureCalls = 0, witnessVisits = 0, witnessExhausted = 0
  function features(layout, ctx, { checkNamed = true } = {}) {
    featureCalls++
    const old = analyzeLey(layout.points, layout.lines, { ...ctx, spellcraft: undefined }, rules, named)
    const all = analyzeLey(layout.points, layout.lines, ctx, rules, named)
    const originalNamed = Math.max(1, ...named.filter(n => old.named.includes(n.id) && (!ctx.namedActive || ctx.namedActive(n.id))).map(n => n.bonus))
    const strictModel = buildLeyModel(layout.points, layout.lines, { ...ctx, tol: .003 })
    const strictNamed = []
    if (checkNamed) for (const pattern of patterns) {
      const proof = incidenceWitness(pattern.model, strictModel)
      witnessVisits += proof.visits; witnessExhausted += Number(!!proof.exhausted)
      if (proof.found) strictNamed.push(pattern.id)
    }
    const strictBonus = Math.max(1, ...named.filter(n => strictNamed.includes(n.id) && (!ctx.namedActive || ctx.namedActive(n.id))).map(n => n.bonus))
    const quality = layout.points.map(p => {
      const chosen = all.spellcraft.relations.filter(r => r.usedBy.includes(p.id))
      const tangent = chosen.filter(r => r.family === 'tangent').reduce((s, r) => s + r.completion, 0) / .8
      const orbit = chosen.filter(r => r.family === 'orbit').reduce((s, r) => s + r.completion, 0) / 1.75
      const junction = chosen.filter(r => r.family === 'junction').reduce((s, r) => s + r.completion, 0) / .35
      const families = [tangent, orbit, junction].sort((a, b) => b - a)
      return Math.min(1, families[0] + .15 * (families[1] + families[2]))
    })
    const growth = layout.points.map(p => {
      const families = new Set(all.spellcraft.relations.filter(r => r.usedBy.includes(p.id)).map(r => r.family))
      return (ctx.spellcraft?.strength ?? 1) * Math.max(1, ...[...families].map(f => ctx.spellcraft.familyStrength[f]))
    })
    const parent = layout.points.map((_, i) => i)
    const root = i => parent[i] === i ? i : parent[i] = root(parent[i])
    layout.points.forEach((p, i) => layout.points.slice(i + 1).forEach((q, j) => {
      if (dist(p, q) < separation) parent[root(i)] = root(i + 1 + j)
    }))
    const groups = new Map()
    layout.points.forEach((p, i) => { const r = root(i); groups.set(r, [...(groups.get(r) ?? []), i]) })
    const sites = [...groups.values()].map((ids, i) => ({ id: `site${i}`, gen: false,
      x: ids.reduce((s, j) => s + layout.points[j].x, 0) / ids.length,
      y: ids.reduce((s, j) => s + layout.points[j].y, 0) / ids.length }))
    const mergedModel = buildLeyModel(sites, layout.lines, { ...ctx, tol: .003 }), mergedNamed = []
    if (checkNamed) for (const pattern of patterns) {
      const proof = incidenceWitness(pattern.model, mergedModel)
      witnessVisits += proof.visits; witnessExhausted += Number(!!proof.exhausted)
      if (proof.found) mergedNamed.push(pattern.id)
    }
    const merged = analyzeLey(sites, layout.lines, { ...ctx, spellcraft: undefined,
      namedActive: id => mergedNamed.includes(id) && (!ctx.namedActive || ctx.namedActive(id)) }, rules, named)
    const mergedMul = layout.points.map((_, i) => merged.mul[sites[[...groups.values()].findIndex(ids => ids.includes(i))].id])
    return { current: layout.points.map(p => all.mul[p.id]), old: layout.points.map(p => old.mul[p.id]),
      raw: layout.points.map(p => old.mul[p.id] / originalNamed * strictBonus), quality, growth,
      strictNamed, strictBonus, originalNamed: old.named, merged: mergedMul, groups: groups.size,
      activeOldLines: old.model.active.length, relationCount: all.spellcraft.relations.length,
      blocked: all.spellcraft.blocked.length, original: all }
  }
  return { features, patterns, stats: () => ({ featureCalls, witnessVisits, witnessExhausted }) }
}

export function applyDensityRule(f, variant) {
  if (variant.current) return { mul: f.current, base: f.old, quality: f.quality }
  const saturate = n => n <= variant.knee ? n : variant.knee + (variant.ceiling - variant.knee) *
    -Math.expm1(-(n - variant.knee) / (variant.ceiling - variant.knee))
  const legacy = (variant.hardMerge ? f.merged : f.raw).map(n => variant.namedAfter ? saturate(n / f.strictBonus) * f.strictBonus : saturate(n))
  const base = legacy.map((n, i) => Math.max(n, 1 + (variant.ceiling - 1) * Math.min(1, f.quality[i] * variant.fill)))
  const mul = base.map((n, i) => n * (1 + Math.min(.25, variant.premium * f.quality[i] * f.growth[i])))
  return { mul, base, legacy, quality: f.quality }
}

export function chainStage(input, ley, depth, profile, amp) {
  if (depth >= profile.stats['amp.chain']) return input
  const m = amp.m * ley, base = Math.min(1, 1 / (amp.paintCapacity * input) + profile.stats['amp.follow'])
  const extra = Math.min(1 - base, (1 - 1 / amp.paintCapacity) / input + amp.paintFollow / Math.max(1, m - 1))
  const gain = 1 + (m - 1) * (base + extra)
  return input * gain ** (profile.stats['amp.efficiency'] ** Math.max(0, depth + 1 - profile.stats['amp.fullDepth']))
}
export function chainAssignments(mul, depth) {
  const plans = [], size = mul.length - 1, branches = Math.ceil(size / depth)
  for (let source = 0; source < mul.length; source++) {
    const sorted = mul.map((_, i) => i).filter(i => i !== source).sort((a, b) => mul[b] - mul[a] || a - b)
    const orders = [sorted, [...sorted].reverse(), sorted.filter((_, i) => i % 2 === 0).concat(sorted.filter((_, i) => i % 2 === 1).reverse())]
    plans.push({ source, groups: Array.from({ length: branches }, (_, i) => sorted.filter((_, j) => j % branches === i)) },
      ...orders.map(order => ({ source, groups: Array.from({ length: branches }, (_, i) => order.slice(i * depth, (i + 1) * depth)) })))
  }
  return plans
}
export function evaluateChain(mul, plan, x, profile, amp) {
  let total = 0
  for (const group of plan.groups) {
    let value = x * mul[plan.source] / plan.groups.length
    group.forEach((i, d) => { value = chainStage(value, mul[i], d, profile, amp) }); total += value
  }
  return total
}
export function bestChain(candidates, profile, amp, depth, x, variant) {
  let best
  for (const l of candidates) {
    const a = l.analysis[profile.id][variant.id]
    const plans = (a.plans ??= {})[depth] ??= chainAssignments(a.mul, depth)
    for (const plan of plans) {
      const output = evaluateChain(a.mul, plan, x, profile, amp)
      if (!best || output > best.value) best = { layout: l.id, ...plan, value: output }
    }
  }
  return best
}
