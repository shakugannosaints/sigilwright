/** Actual selected drawings across supply phases, independent of economic stats. */
export function drawingConfigurationKey(g, digest, cache = new Map(), includeSupply = true) {
  const key = id => {
    const d = g.state.designs[id]
    if (!d) return `missing:${id}`
    const references = g.referencedDesignKey(d.doc), cached = cache.get(id)
    if (cached?.rev === d.rev && cached.references === references) return cached.key
    const value = digest(JSON.stringify(d.doc) + ':' + references)
    cache.set(id, { rev: d.rev, references, key: value })
    return value
  }
  const plans = includeSupply && g.state.automation.supply && g.hasGrant('automation.queue') && g.familiarEnabled('fam.queue')
    ? [g.state.blueprint, ...Object.values(g.state.supplyPlans).filter(p => g.supplyPlanValid(p)).map(p => p.blueprint)] : [g.state.blueprint]
  const drawings = plans.flatMap(bp => bp.nodes.filter(n => n.design).map(n => key(n.design))).sort()
  // Automatic transitions from a joint configuration to pure saved phases do
  // not discover drawings. Active combinations and copy counts are recorded
  // separately, and only manual changes to those combinations count as work.
  return digest(JSON.stringify(includeSupply ? [...new Set(drawings)] : drawings))
}

/** Ignore tiny routing edits while preserving actually adopted drawing changes. */
export function meaningfulConfigurationChanges(rows) {
  const manual = rows.filter(c => !c.automated)
  return manual.filter((row, i) => {
    const before = manual[i - 1]
    return !before || ['design', 'drawingConfiguration', 'activeDrawingConfiguration', 'mainAmplifiers', 'aetherAmplifiers', 'aetherSlots', 'leySites'].some(k => row[k] !== before[k])
      || Math.abs((row.leyMultiplier ?? 1) / (before.leyMultiplier ?? 1) - 1) >= .05
  })
}

/** Action groups are an explicit simulation model, never measured human clicks. */
export function pacingWorkload(run) {
  const configurationsRecorded = Array.isArray(run.configurations)
  const resetsRecorded = Array.isArray(run.resets)
  const resetCounts = rows => ({ manual: rows.filter(r => r.automated === false).length,
    automatic: rows.filter(r => r.automated === true).length, unclassified: rows.filter(r => typeof r.automated !== 'boolean').length })
  const resets = resetCounts(run.resets ?? [])
  const resetsClassified = resetsRecorded && resets.unclassified === 0
  const fromHours = run.freshSave === false ? run.chapters?.[0]?.hours ?? run.snapshots?.[0]?.hours ?? 0 : 0
  const groups = new Map()
  for (const p of run.purchases ?? []) if (!p.automated) {
    const kind = ['buyUpgrade', 'buyUpgradeN'].includes(p.method) ? `upgrade:${Object.keys(p.cost ?? {}).sort().join(',')}` : `${p.method}:${p.id}`
    groups.set(`${p.t}:${kind}`, { t: p.t, ward: p.ward, kind })
  }
  for (const c of run.configurations ?? []) if (!c.automated) groups.set(`${c.t}:configuration`, { t: c.t, ward: c.ward, kind: 'configuration' })
  for (const r of run.resets ?? []) if (r.automated === false) groups.set(`${r.t}:reset:${r.method}`, { t: r.t, ward: r.ward, kind: `reset:${r.method}` })
  const actions = [...groups.values()].sort((a, b) => a.t - b.t)
  const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)] ?? null
  const windows = seconds => {
    const rows = []
    let a = 0, b = 0
    for (let t = fromHours * 3600; t + seconds <= run.hours * 3600; t += 60) {
      while (a < actions.length && actions[a].t < t) a++
      b = Math.max(b, a)
      while (b < actions.length && actions[b].t < t + seconds) b++
      rows.push({ fromHours: t / 3600, toHours: (t + seconds) / 3600, groups: b - a })
    }
    return { seconds, windows: rows.length, median: quantile(rows.map(r => r.groups), .5), p95: quantile(rows.map(r => r.groups), .95),
      maximum: Math.max(0, ...rows.map(r => r.groups)), busiest: rows.sort((a, b) => b.groups - a.groups).slice(0, 10) }
  }
  const chapters = (run.chapters ?? []).filter(c => c.duration > 0).map(c => {
    const selected = actions.filter(a => a.t >= c.hours * 3600 && a.t < (c.hours + c.duration) * 3600)
    const bought = (run.purchases ?? []).filter(p => p.ward === c.ward)
    return { ward: c.ward, manualGroups: selected.length, groupsPerHour: selected.length / c.duration,
      entryFiveMinutes: selected.filter(a => a.t < c.hours * 3600 + 300).length,
      resets: resetCounts((run.resets ?? []).filter(r => r.ward === c.ward)),
      automatedPurchases: bought.filter(p => p.automated).length, manualPurchases: bought.filter(p => !p.automated).length }
  })
  return { boundary: 'Simulation action groups, not human clicks or drawing minutes. Burst peaks require interface review; automatic investment is reported separately.',
    configurationsRecorded, resetsRecorded, resetsClassified, resets, observedFromHours: fromHours,
    completeness: configurationsRecorded && resetsClassified ? 'purchases-configurations-and-resets'
      : configurationsRecorded ? 'purchases-and-configurations-lower-bound' : 'purchase-only-lower-bound',
    groups: actions.length, windows: { fiveMinutes: windows(300), thirtyMinutes: windows(1800) }, chapters }
}
