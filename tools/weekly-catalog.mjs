import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { amplifierDesigns, confluenceDesigns, fusionDesigns, layeredAmplifiers, mixedWindDesigns,
  pentagonDesigns, subarrayDesigns, supplyDesigns, threeElementDesigns, windDesigns } from './weekly-designs.mjs'

const catalogPath = new URL('../src/core/economy/weeklyCatalog.json', import.meta.url)
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
const round = v => Number(v.toPrecision(6))
const basic = { fire: .1, earth: .08, water: .06 }
const profiles = [
  { key: 'load', capacity: 12, maxShapes: 22, constraints: [{ kind: 'capacity' }], disabledRules: [] },
  { key: 'open', capacity: 16, maxShapes: 26, constraints: [], disabledRules: [] },
  { key: 'mirror', capacity: 24, maxShapes: 30, constraints: [{ kind: 'mirror' }], disabledRules: ['gl.junction'] },
]
const commonResearch = ['r.ray', 'r.symcap2']
const commonRules = ['gl.rotation', 'gl.mirror', 'gl.junction', 'ld.anchor', 'gl.lead']
const supplyRules = [...commonRules, 'st.incircle', 'st.echo', 'st.chamber', 'st.chain', 'st.vesica', 'st.starglow', 'gl.concord']

// A frontier contains only designs for which no sampled design matches or beats every output.
function frontier(rows) {
  return rows.filter(a => !rows.some(b =>
    b.values.every((v, i) => v >= a.values[i] * (1 - 1e-9)) && b.values.some((v, i) => v > a.values[i] * (1 + 1e-9))))
}

function limitingGoal(values, targets) {
  const factors = values.map((v, i) => v / targets[i])
  const strength = Math.min(...factors)
  return { strength, bottleneck: factors.indexOf(strength) }
}

function grade(topic, measured, targets, requiredLaws = [], previous) {
  const valid = measured.filter(({ values }) => topic.objective.kind !== 'ratio' ||
    (values[0] / values[1] >= topic.objective.minRatio && values[0] / values[1] <= topic.objective.maxRatio))
  const ranked = valid.map(row => ({ ...row, ...limitingGoal(row.values, targets) })).sort((a, b) => b.strength - a.strength)
  if (!ranked.length) return

  const best = ranked[0].strength
  const strong = frontier(ranked.filter(row => row.strength >= .8 * best))
  if (strong.length < 2) return

  // Prefer the scheduled starter while it still yields the same published targets. If it
  // no longer qualifies, first try to keep the brief with another small legal drawing.
  const starters = ranked.filter(c => c.shapes <= Math.floor(topic.maxShapes / 2) && c.strength <= best * .5)
    .sort((a, b) => Math.abs(a.strength / best - .27) - Math.abs(b.strength / best - .27) || a.shapes - b.shapes)
  if (!starters.length) return
  const old = previous?.objective
  const published = old?.kind === 'amplifier' ? old.cases.map(c => c.minGain) : old?.goals.map(g => g.min)
  const matches = published ? starters.filter(r => {
    const score = Math.round(limitingGoal(r.values, published).strength * 1000)
    return score >= 1000 && score <= 1050
  }) : []
  const reference = matches.find(r => r.work === previous.reference) ?? matches[0] ?? starters[0]
  const minima = matches.length ? published : targets.map(v => round(v * reference.strength * .97))
  const objective = topic.objective.kind === 'amplifier' ? { ...topic.objective,
    cases: topic.objective.cases.map((c, i) => ({ ...c, minGain: minima[i] })) } : { ...topic.objective,
    goals: topic.objective.goals.map((g, i) => ({ ...g, min: minima[i] })) }
  // Independent rounding of published minima can change the weakest output. Check the
  // final scores and retain alternate qualifying pairs in case an earlier week uses one.
  const contenders = strong.map(row => ({ ...row, ...limitingGoal(row.values, minima) }))
  const high = Math.max(...contenders.map(r => r.strength))
  const pairs = new Map()
  for (const [i, a] of contenders.entries()) for (const b of contenders.slice(i + 1)) {
    if (a.layout === b.layout || a.mechanism === b.mechanism || a.bottleneck === b.bottleneck ||
        Math.min(a.strength, b.strength) < .8 * high ||
        (requiredLaws.length && !requiredLaws.some(law => a.laws.includes(law) || b.laws.includes(law))) ||
        !b.values.some((v, i) => v >= a.values[i] * 1.1) || !a.values.some((v, i) => v >= b.values[i] * 1.1)) continue
    const signature = JSON.stringify([objective.kind, objective.goals?.map(g => g.resource),
      [a, b].map(r => [r.layout, r.bottleneck]).sort()])
    if (!pairs.has(signature)) pairs.set(signature, [a, b])
  }
  if (!pairs.size) return
  return { topic: { ...topic, objective, reference: reference.work }, pairs, best: ranked[0], high }
}

// For two crossing output vectors, their component-wise minimum gives each route a
// different limiting output at the same score. Round relative demand to simple ratios,
// then let grade evaluate that brief against the entire pool, including simpler controls.
function crossingDemands(rows) {
  const candidates = frontier(rows), demands = new Map()
  const steps = [1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]
  for (let i = 0; i < candidates.length; i++) for (let j = i + 1; j < candidates.length; j++) {
    const a = candidates[i], b = candidates[j]
    if (a.layout === b.layout || a.mechanism === b.mechanism ||
        !a.values.some((v, k) => v >= b.values[k] * 1.1) || !b.values.some((v, k) => v >= a.values[k] * 1.1)) continue
    const floor = a.values.map((v, k) => Math.min(v, b.values[k]))
    const targets = floor.map(v => {
      const ratio = v / floor[0], power = 10 ** Math.floor(Math.log10(ratio))
      const step = steps.reduce((best, n) => Math.abs(Math.log(n * power / ratio)) < Math.abs(Math.log(best * power / ratio)) ? n : best)
      return round(step * power)
    })
    demands.set(targets.join('/'), { targets })
  }
  return [...demands.values()]
}

try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { weeklyState, weeklyFixture, measureWeeklyWork, judgeWeeklyWork } = await server.ssrLoadModule('/src/core/economy/weekly.ts')
  const doc = shapes => shapes.reduce((d, [type, args]) => addShape(d, type, args).doc, emptyDoc())
  const schedule = JSON.parse(readFileSync(catalogPath, 'utf8'))
  const scheduled = new Map(schedule.map(t => [t.key, t]))
  const candidates = new Map()
  const groups = { supply: [], dual: [], amplifier: [], mixed: [], fusion: [], pentagon: [], ratio: [], threefold: [], subarray: [], layers: [], three: [] }
  const evidence = new Map()
  const routePairs = new Set()
  function researchTree(targets) {
    const completed = new Set()
    function add(id) {
      if (completed.has(id)) return
      R.research.must(id).requires.forEach(add)
      completed.add(id)
    }
    targets.forEach(add)
    return [...completed]
  }
  function record(group, result) {
    const { topic, rivals, best } = result
    const starter = judgeWeeklyWork(topic, topic.reference)
    const reference = starter.score
    const high = judgeWeeklyWork(topic, best.work).score
    const scores = rivals.map(r => judgeWeeklyWork(topic, r.work).score)
    if (!(reference >= 1000 && reference <= 1050) || high === null ||
        scores.some(s => s === null || s < 1.5 * reference || s < .8 * high))
      throw new Error('Weekly judge disagrees with selected designs for ' + topic.key)
    groups[group].push(topic)
    evidence.set(topic.key, { reference, referenceShapes: starter.shapes, best: high / 1000,
      rivals: rivals.map((r, i) => ({ family: r.family, shapes: r.shapes, values: r.values.map(round),
        bottleneck: r.bottleneck, laws: r.laws, score: scores[i] / 1000 })) })
  }
  function generate(group, resources, designs, options) {
    const { demands } = options
    const samples = [], seen = new Set()
    for (const { family, shapes, child } of designs) {
      const key = JSON.stringify([family, shapes, child])
      if (seen.has(key)) continue
      seen.add(key)
      const layout = group === 'dual' || group === 'threefold' ? family.replace(/^(star-|rim-)/, '') : family
      samples.push({ family, layout, shapes: shapes.length + (child?.length ?? 0), work: weeklyFixture(doc(shapes), child ? [doc(child)] : []) })
    }
    for (const profile of options.profiles ?? profiles) {
      const amplifier = group === 'amplifier' || group === 'layers', subarray = group === 'subarray'
      const research = researchTree([...commonResearch, ...(amplifier ? ['r.amp.petals', 'r.amp.tangent'] : ['r.star']),
        ...(subarray ? ['r.sub'] : []), ...(options.research ?? [])])
      const base = {
        prims: amplifier ? ['circle', 'segment', 'ray'] : ['circle', 'tri', 'square', 'hex', 'segment', 'ray', 'star', ...(subarray ? ['sub'] : []), ...(options.prims ?? [])],
        research, rules: [...(amplifier ? [...commonRules, 'amp.wheel', 'amp.petals', 'amp.tangent'] : supplyRules),
          ...(group === 'fusion' ? ['dv.confluence'] : []), ...(options.rules ?? [])],
        constraints: subarray ? [{ kind: 'subarray' }, ...profile.constraints] : profile.constraints,
        disabledRules: profile.disabledRules, disabledTools: [], ink: 0,
        capacity: profile.capacity, maxShapes: profile.maxShapes, maxDesigns: subarray ? 2 : 1,
      }
      const editor = new Game(weeklyState(base))
      for (const id of base.prims) if (!editor.isUnlocked('prim', id)) throw new Error('Unavailable primitive ' + id)
      // Actual input rates must straddle real throughput after the chapter production multiplier.
      const unit = editor.stats.getD('output.mul').toNumber()
      const objective = amplifier ? { kind: 'amplifier', cases: [1, 60].map(input => ({ input: input * unit, minGain: 1 })) }
        : { kind: 'supply', goals: resources.map(resource => ({ resource, min: 1 })) }
      const measured = []
      for (const sample of samples) {
        if (sample.shapes > base.maxShapes) continue
        const { values, violations, analysis } = measureWeeklyWork({ ...base, objective }, sample.work)
        if (violations.length) continue
        const lines = analysis.lines.filter(l => l.active && ['structure', 'derive'].includes(l.phase))
        const mechanism = lines.map(l => l.rule === 'dv.confluence' && l.count > 1 ? 'multiple-confluences' : l.rule).sort().join('/')
        measured.push({ ...sample, mechanism, laws: lines.map(l => l.rule), values: values.map(v => v.toNumber()) })
      }
      for (const requested of options.orders ?? [resources]) {
        const indices = amplifier ? objective.cases.map((_, i) => i) : requested.map(e => resources.indexOf(e))
        const rows = measured.map(r => ({ ...r, values: indices.map(i => r.values[i]) }))
          .filter(r => r.values.every(v => v > 0 && Number.isFinite(v)))
        const delivery = amplifier ? objective : { kind: 'supply', goals: requested.map(resource => ({ resource, min: 1 })) }
        const prefix = kind => [group === 'supply' ? kind : group, ...requested, profile.key].join('-') + '-'
        const offer = (targets, kind = delivery.kind, fixed = false) => {
          const key = prefix(kind) + targets.map(round).join('-')
          if (candidates.has(key)) return
          const ratio = targets[0] / targets[1]
          const targetObjective = kind === 'ratio' ? { ...delivery, kind, minRatio: round(ratio * .78), maxRatio: round(ratio * 1.25) } : delivery
          const result = grade({ ...base, key, objective: targetObjective }, rows, targets, options.requiredLaws, scheduled.get(key))
          if (result) {
            candidates.set(key, { ...result, group: kind === 'ratio' ? kind : group, order: prefix(kind), profile: profile.key, fixed })
          }
        }
        for (const { kind, targets } of demands ?? []) offer(targets, kind, true)
        // An accepted demand may still be competitive even if a different crossing is
        // now closer to a round number. Recheck it on the entire current sample pool.
        for (const t of scheduled.values()) {
          const start = prefix(t.objective.kind)
          if (!t.key.startsWith(start)) continue
          const targets = t.key.slice(start.length).split('-').map(Number)
          if (targets.length !== indices.length || targets.some(v => !Number.isFinite(v) || v <= 0)) throw new Error('Invalid weekly demand ' + t.key)
          offer(targets, t.objective.kind)
        }
        for (const { targets } of crossingDemands(rows)) {
          offer(targets)
          if (group === 'supply') offer(targets, 'ratio')
        }
      }
    }
  }

  for (const [a, b] of [['fire', 'water'], ['fire', 'earth'], ['earth', 'water']]) {
    const targets = factor => [1, round(basic[b] / basic[a] * factor)]
    generate('supply', [a, b], supplyDesigns([a, b]), { demands: [
      ...[.43, .65, 1, 1.55].map(f => ({ targets: targets(f) })),
      ...[.43, .62, .8, 1.28, 1.6, 1.8].map(f => ({ kind: 'ratio', targets: targets(f) })),
    ] })
    generate('subarray', [a, b], subarrayDesigns([a, b]), { demands: [.65, 1, 1.55].map(f => ({ targets: targets(f) })) })
  }
  const elements = ['fire', 'earth', 'water']
  for (const e of elements) generate('supply', [e, 'wind'], windDesigns(e), { demands: [
    ...[.3, .5, .75, 1, 1.5, 2].map(rate => ({ targets: [1, rate] })),
    ...[.4, .7, 1.2, 1.75].map(rate => ({ kind: 'ratio', targets: [1, rate] })),
  ] })
  generate('three', elements, threeElementDesigns(elements), { demands: [[1, .8, .6], [1, 1.2, .5], [1, .55, .9]].map(targets => ({ targets })) })
  for (const [a, b, product] of [['fire', 'water', 'steam'], ['fire', 'earth', 'magma']]) {
    for (const extra of elements) generate('fusion', [product, extra], fusionDesigns([a, b]),
      { demands: [1, 2, 3.5, 5.5, 8].map(rate => ({ targets: [1, rate] })) })
  }
  generate('amplifier', [], amplifierDesigns(), { demands: [8, 12, 16, 20, 24, 30, 36].map(rate => ({ targets: [1, rate] })) })

  const pairs = [['fire', 'earth'], ['fire', 'water'], ['earth', 'water']]
  const spread = { key: 'span', capacity: 18, maxShapes: 28, constraints: [{ kind: 'span', width: .8 }], disabledRules: [] }
  const fieldProfiles = [...profiles, spread]
  const mixedOrders = [...pairs.map(pair => [...pair, 'wind']), [...elements, 'wind']]
  generate('mixed', [...elements, 'wind'], [...pairs, elements].flatMap(mixedWindDesigns),
    { orders: mixedOrders, profiles: fieldProfiles })

  const pentagon = { research: ['r.pent'], prims: ['pent'], rules: ['st.pentad', 'st.harmony'],
    requiredLaws: ['st.pentad', 'st.harmony'], profiles: fieldProfiles }
  for (const e of [...elements, 'wind']) {
    const designs = e === 'wind' ? windDesigns('aether') : supplyDesigns(['aether', e])
    generate('pentagon', ['aether', e], pentagonDesigns(designs, ['aether', e]), pentagon)
  }
  for (const pair of pairs) {
    const order = ['aether', ...pair]
    generate('pentagon', order, pentagonDesigns(threeElementDesigns(order), order), pentagon)
  }

  for (const [shared, a, b, first, second, ternary] of [
    ['fire', 'earth', 'water', 'magma', 'steam', 'fireEarthWater'],
    ['wind', 'earth', 'water', 'dust', 'thunder', 'earthWaterWind'],
    ['water', 'fire', 'wind', 'steam', 'thunder', 'fireWaterWind'],
    ['earth', 'fire', 'wind', 'magma', 'dust', 'fireEarthWind'],
  ]) {
    const receipts = [shared, a, b, first, second]
    generate('dual', receipts, confluenceDesigns(shared, a, b, 'dual'), { profiles: fieldProfiles, research: ['r.precision'], rules: ['dv.confluence'],
      orders: [[first, second], [first, second, shared]] })
    generate('threefold', [...receipts, ternary], confluenceDesigns(shared, a, b, 'threefold'), { profiles: fieldProfiles,
      research: ['r.elements.' + ternary], rules: ['dv.confluence', 'dv.triconfluence'],
      orders: [[ternary, first], [ternary, second], [ternary, shared], [ternary, first, second]] })
  }
  const fixedFrame = { key: 'no-rotation-law', capacity: 16, maxShapes: 26, constraints: [], disabledRules: ['gl.rotation'] }
  generate('layers', [], layeredAmplifiers(), { research: ['r.precision', 'r.amp.align', 'r.amp.outlets'],
    rules: ['amp.align', 'amp.outlets'], requiredLaws: ['amp.align'], profiles: [...profiles, fixedFrame] })

  // The checked-in catalog is the schedule. Reserving all still valid weeks before
  // filling gaps avoids changing unrelated trials when the geometry rules evolve.
  const pinned = [[0, 'supply-earth-wind-open-1-0.75'], [-2, 'fusion-magma-earth-open-1-3.5'], [-1, 'supply-earth-water-mirror-1-0.3225']]
  const topics = Array(schedule.length)
  const used = new Set(), inferred = new Set()
  const available = (choice, keep) => {
    if (!choice || used.has(choice.topic.key) || !choice.fixed && inferred.has(choice.order)) return
    // Historic fixed demands were scheduled independently. Inferred orders and all
    // replacements must use a different pair of layouts or limiting deliveries.
    return [...choice.pairs].find(([id]) => (keep && choice.fixed) || !routePairs.has(id))
  }
  function select(i, choice, [signature, rivals]) {
    const { topic, group } = choice
    topics[i] = topic
    used.add(topic.key)
    routePairs.add(signature)
    if (!choice.fixed) inferred.add(choice.order)
    record(group, { ...choice, rivals })
  }
  // A brief with one possible pair takes precedence over one with several alternatives.
  const byRivals = t => candidates.get(t.key)?.pairs.size ?? Infinity
  for (const [i, t] of [...schedule.entries()].sort((a, b) => byRivals(a[1]) - byRivals(b[1]))) {
    const choice = candidates.get(t.key)
    const pair = available(choice, true)
    if (pair) select(i, choice, pair)
  }
  for (const [i, key] of pinned) {
    if (topics.at(i)?.key !== key || JSON.stringify(topics.at(i)) !== JSON.stringify(schedule.at(i)))
      throw new Error('Cannot change an issued weekly topic: ' + key)
  }
  for (const [i, t] of schedule.entries()) {
    if (topics[i]) continue
    const group = t.key.split('-')[0]
    const resources = t.objective.goals?.map(g => g.resource) ?? []
    const priority = c => Number(c.group === group) * 4 + Number(c.topic.key.startsWith([group, ...resources].join('-') + '-')) * 2 +
      Number(t.key.includes('-' + c.profile + '-'))
    const replacements = []
    for (const choice of candidates.values()) {
      const pair = available(choice, false)
      if (pair) replacements.push({ choice, pair, priority: priority(choice),
        strength: Math.min(...pair[1].map(c => c.strength)) / choice.high })
    }
    replacements.sort((a, b) => b.priority - a.priority || b.strength - a.strength)
    if (!replacements.length) throw new Error('No qualifying replacement for ' + t.key)
    const { choice, pair } = replacements[0]
    select(i, choice, pair)
  }
  const queues = Object.values(groups)
  console.log(JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k, q]) => [k, q.length]))))
  if (topics.length < 100 || queues.some(q => !q.length) || new Set(topics.map(t => t.key)).size !== topics.length)
    throw new Error('Insufficient distinct qualifying weekly topics')
  const examples = process.argv.includes('--examples=all') ? topics : process.argv.includes('--examples') ? queues.map(q => q[0]) : []
  for (const t of examples) {
    console.log(JSON.stringify({ key: t.key, objective: t.objective, ...evidence.get(t.key) }))
  }
  const json = '[\n' + topics.map(t => '  ' + JSON.stringify(t)).join(',\n') + '\n]\n'
  if (process.argv.includes('--write')) writeFileSync(catalogPath, json)
  else if (readFileSync(catalogPath, 'utf8').replaceAll('\r\n', '\n') !== json) throw new Error('Weekly catalog differs; run the generator with --write')
} finally {
  await server.close()
}
