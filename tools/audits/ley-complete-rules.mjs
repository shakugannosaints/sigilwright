/** Generic complete-incidence proofs for the isolated structure experiment. */
export function incidenceGraph(pointCount, memberships) {
  const links = Array.from({ length: pointCount + memberships.length }, () => new Set())
  memberships.forEach((members, line) => members.forEach(point => {
    links[point].add(pointCount + line); links[pointCount + line].add(point)
  }))
  return { pointCount, links }
}

/** Enumerate every distinct participant/track set. Exact incidence constraints are
 * checked inside each witness; extra arrays and tracks remain free to participate
 * in other witnesses. Budget exhaustion is an explicit unknown result. */
export function completeWitnesses(pattern, target, maxVisits = 500000) {
  const p = pattern.links, t = target.links, pn = pattern.pointCount, tn = target.pointCount
  if (pn > tn || p.length - pn > t.length - tn) return { proofs: [], visits: 0, exhausted: false }
  const candidates = p.map((ns, i) => t.flatMap((ts, j) => (i < pn) === (j < tn) && ts.size >= ns.size ? [j] : []))
  const mapping = Array(p.length).fill(-1), taken = new Set(), unique = new Map()
  let visits = 0, exhausted = false
  function search(left) {
    if (++visits > maxVisits) { exhausted = true; return }
    if (!left) {
      const points = mapping.slice(0, pn).sort((a, b) => a - b), tracks = mapping.slice(pn).map(i => i - tn).sort((a, b) => a - b)
      unique.set(`${points.join(',')}/${tracks.join(',')}`, { points, tracks })
      return
    }
    let chosen = -1, choices
    for (let i = 0; i < p.length; i++) if (mapping[i] < 0) {
      const possible = candidates[i].filter(j => !taken.has(j) && mapping.every((mapped, k) => mapped < 0 ||
        (i < pn) === (k < pn) || p[i].has(k) === t[j].has(mapped)))
      if (!possible.length) return
      if (!choices || possible.length < choices.length || possible.length === choices.length && p[i].size > p[chosen].size) {
        chosen = i; choices = possible
      }
    }
    for (const j of choices) {
      mapping[chosen] = j; taken.add(j); search(left - 1); mapping[chosen] = -1; taken.delete(j)
      if (exhausted) return
    }
  }
  search(p.length)
  return { proofs: [...unique.values()], visits, exhausted }
}

/** A provider is independent of the settlement and of layout/category identifiers. */
export function makeStructureProvider(patterns, weights, maxVisits = 500000) {
  const cache = new Map()
  const stats = { evaluations: 0, searches: 0, visits: 0, proofs: 0, exhausted: 0 }
  function inspect({ points, tracks, members }) {
    const indices = tracks.flatMap((tr, i) => tr.kind === 'segment' && members[i].length >= 3 ? [i] : [])
    const memberships = indices.map(i => members[i]), key = JSON.stringify([points.length, memberships])
    if (cache.has(key)) return cache.get(key)
    const target = incidenceGraph(points.length, memberships)
    const proofs = []
    for (const pattern of patterns) {
      const result = completeWitnesses(pattern.graph, target, maxVisits)
      stats.searches++; stats.visits += result.visits; stats.exhausted += Number(result.exhausted)
      if (result.exhausted) throw new Error(`Incomplete incidence search: ${pattern.id}; ${points.length} arrays / ${indices.length} tracks`)
      for (const proof of result.proofs) proofs.push({ rule: pattern.id, points: proof.points, tracks: proof.tracks })
    }
    stats.proofs += proofs.length; cache.set(key, proofs)
    return proofs
  }
  const provider = state => {
    stats.evaluations++
    const indices = state.tracks.flatMap((tr, i) => tr.kind === 'segment' && state.members[i].length >= 3 ? [i] : [])
    return inspect(state).map(proof => ({ family: `structure:${proof.rule}`, receivers: proof.points,
      witnesses: proof.points, tracks: proof.tracks.map(i => indices[i]), weight: weights[proof.rule] ?? 0 }))
  }
  return { provider, stats, inspect, clear: () => cache.clear() }
}

/** Uniform least-change calibration of a content rule's proof weight. */
export function fitProofWeight(measure, target, { upper = 1024, iterations = 48 } = {}) {
  if (measure(0) >= target) return { weight: 0, actual: measure(0), target }
  if (measure(upper) < target) throw new Error('Calibration target exceeds the common proof-weight search range')
  let lo = 0, hi = upper
  for (let i = 0; i < iterations; i++) {
    const mid = (lo + hi) / 2
    if (measure(mid) < target) lo = mid; else hi = mid
  }
  const weight = (lo + hi) / 2
  return { weight, actual: measure(weight), target }
}
