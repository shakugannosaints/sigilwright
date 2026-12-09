import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createServer } from 'vite'
import { amplifierDesigns, fusionDesigns, subarrayDesigns, supplyDesigns, threeElementDesigns, windDesigns } from './weekly-designs.mjs'

const catalogPath = new URL('../src/core/economy/weeklyCatalog.json', import.meta.url)
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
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

function grade(topic, measured, targets) {
  const valid = measured.filter(({ values }) => topic.objective.kind !== 'ratio' ||
    (values[0] / values[1] >= topic.objective.minRatio && values[0] / values[1] <= topic.objective.maxRatio))
  const ranked = valid.map(row => {
    const factors = row.values.map((v, i) => v / targets[i])
    const strength = Math.min(...factors)
    return { ...row, strength, bottleneck: factors.indexOf(strength) }
  }).sort((a, b) => b.strength - a.strength)
  if (!ranked.length) return

  const best = ranked[0].strength
  const strong = frontier(ranked.filter(row => row.strength >= .8 * best))
  let rivals
  for (const a of strong) {
    const b = strong.find(b => b.family !== a.family && b.mechanism !== a.mechanism && b.bottleneck !== a.bottleneck &&
      b.values.some((v, i) => v >= a.values[i] * 1.1) && a.values.some((v, i) => v >= b.values[i] * 1.1))
    if (b) { rivals = [a, b]; break }
  }
  if (!rivals) return

  // A small, legal starting frame. Leave both room in the drawing and headroom on the board.
  const starters = ranked.filter(c => c.shapes <= Math.floor(topic.maxShapes / 2) && c.strength <= best * .5)
  const reference = starters.sort((a, b) => Math.abs(a.strength / best - .27) - Math.abs(b.strength / best - .27)
    || a.shapes - b.shapes)[0]
  if (!reference) return
  const minima = targets.map(value => round(value * reference.strength * .97))
  const objective = topic.objective.kind === 'amplifier' ? { ...topic.objective,
    cases: topic.objective.cases.map((c, i) => ({ ...c, minGain: minima[i] })) } : { ...topic.objective,
    goals: topic.objective.goals.map((g, i) => ({ ...g, min: minima[i] })) }
  return { topic: { ...topic, objective, reference: reference.work }, rivals }
}

try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { weeklyState, weeklyFixture, measureWeeklyWork, judgeWeeklyWork } = await server.ssrLoadModule('/src/core/economy/weekly.ts')
  const doc = shapes => shapes.reduce((d, [type, args]) => addShape(d, type, args).doc, emptyDoc())
  const groups = { supply: [], amplifier: [], fusion: [], ratio: [], subarray: [], three: [] }
  const evidence = new Map()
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
  function generate(group, resources, designs, demands) {
    const samples = designs.map(({ family, shapes, child }) => ({ family, shapes: shapes.length + (child?.length ?? 0),
      work: weeklyFixture(doc(shapes), child ? [doc(child)] : []) }))
    for (const profile of profiles) {
      const amplifier = group === 'amplifier', subarray = group === 'subarray'
      const research = researchTree(amplifier ? [...commonResearch, 'r.amp.petals', 'r.amp.tangent']
        : [...commonResearch, 'r.star', ...(subarray ? ['r.sub'] : [])])
      const base = {
        prims: amplifier ? ['circle', 'segment', 'ray'] : ['circle', 'tri', 'square', 'hex', 'segment', 'ray', 'star', ...(subarray ? ['sub'] : [])],
        research, rules: amplifier ? [...commonRules, 'amp.wheel', 'amp.petals', 'amp.tangent'] : [...supplyRules, ...(group === 'fusion' ? ['dv.confluence'] : [])],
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
        if (violations.length || values.some(v => !v.gt(0) || !Number.isFinite(v.toNumber()))) continue
        const mechanism = analysis.lines.filter(l => l.active && ['structure', 'derive'].includes(l.phase))
          .map(l => l.rule === 'dv.confluence' && l.count > 1 ? 'multiple-confluences' : l.rule).sort().join('/')
        measured.push({ ...sample, mechanism, values: values.map(v => v.toNumber()) })
      }
      for (const { kind = objective.kind, targets } of demands) {
        const ratio = targets[0] / targets[1]
        const targetObjective = kind === 'ratio' ? { ...objective, kind, minRatio: round(ratio * .78), maxRatio: round(ratio * 1.25) } : objective
        const key = [group === 'supply' ? kind : group, ...resources, profile.key, ...targets.map(round)].join('-')
        const result = grade({ ...base, key, objective: targetObjective }, measured, targets)
        if (!result) continue
        const { topic, rivals } = result
        const reference = judgeWeeklyWork(topic, topic.reference).score
        const scores = rivals.map(r => judgeWeeklyWork(topic, r.work).score)
        if (!(reference >= 1000 && reference <= 1050) || scores.some(s => s === null || s < 1.5 * reference))
          throw new Error('Weekly judge disagrees with selected designs for ' + key)
        groups[kind === 'ratio' ? kind : group].push(topic)
        evidence.set(key, { reference, rivals: rivals.map((r, i) => ({ family: r.family, shapes: r.shapes, values: r.values.map(round), score: scores[i] / 1000 })) })
      }
    }
  }

  for (const [a, b] of [['fire', 'water'], ['fire', 'earth'], ['earth', 'water']]) {
    const targets = factor => [1, round(basic[b] / basic[a] * factor)]
    generate('supply', [a, b], supplyDesigns([a, b]), [
      ...[.43, .65, 1, 1.55].map(f => ({ targets: targets(f) })),
      ...[.43, .62, .8, 1.28, 1.6, 1.8].map(f => ({ kind: 'ratio', targets: targets(f) })),
    ])
    generate('subarray', [a, b], subarrayDesigns([a, b]), [.65, 1, 1.55].map(f => ({ targets: targets(f) })))
  }
  const elements = ['fire', 'earth', 'water']
  for (const e of elements) generate('supply', [e, 'wind'], windDesigns(e), [
    ...[.3, .5, .75, 1, 1.5, 2].map(rate => ({ targets: [1, rate] })),
    ...[.4, .7, 1.2, 1.75].map(rate => ({ kind: 'ratio', targets: [1, rate] })),
  ])
  generate('three', elements, threeElementDesigns(elements), [[1, .8, .6], [1, 1.2, .5], [1, .55, .9]].map(targets => ({ targets })))
  for (const [a, b, product] of [['fire', 'water', 'steam'], ['fire', 'earth', 'magma']]) {
    for (const extra of elements) generate('fusion', [product, extra], fusionDesigns([a, b]),
      [1, 2, 3.5, 5.5, 8].map(rate => ({ targets: [1, rate] })))
  }
  generate('amplifier', [], amplifierDesigns(), [8, 12, 16, 20, 24, 30, 36].map(rate => ({ targets: [1, rate] })))

  const digest = topic => createHash('sha256').update(topic.key).digest('hex')
  const queues = Object.values(groups)
  for (const queue of queues) queue.sort((a, b) => {
    const left = digest(a), right = digest(b)
    return left < right ? -1 : left > right ? 1 : 0
  })
  const topics = queues.flatMap(queue => queue.map((topic, index) => ({ topic, position: index / queue.length })))
    .sort((a, b) => a.position - b.position).map(entry => entry.topic)
  console.log(JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k, q]) => [k, q.length]))))
  if (topics.length < 24 || queues.some(q => !q.length) || new Set(topics.map(t => t.key)).size !== topics.length)
    throw new Error('Insufficient distinct qualifying weekly topics')
  if (process.argv.includes('--examples')) for (const queue of queues) {
    const t = queue[0]
    console.log(JSON.stringify({ key: t.key, objective: t.objective, ...evidence.get(t.key) }))
  }
  const json = '[\n' + topics.map(t => '  ' + JSON.stringify(t)).join(',\n') + '\n]\n'
  if (process.argv.includes('--write')) writeFileSync(catalogPath, json)
  else if (readFileSync(catalogPath, 'utf8').replaceAll('\r\n', '\n') !== json) throw new Error('Weekly catalog differs; run the generator with --write')
} finally {
  await server.close()
}
