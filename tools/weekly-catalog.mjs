import { createServer } from 'vite'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const catalogPath = new URL('../src/core/economy/weeklyCatalog.json', import.meta.url)
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })

try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { judgeWeeklyWork, measureWeeklyWork, weeklyFixture } = await server.ssrLoadModule('/src/core/economy/weekly.ts')

  const prim = { fire: 'tri', earth: 'square', water: 'hex' }
  function documentOf(shapes) {
    let doc = emptyDoc()
    for (const [type, args] of shapes) doc = addShape(doc, type, args).doc
    return doc
  }
  const draft = shapes => weeklyFixture(documentOf(shapes))
  function generators(elements) {
    const results = []
    for (const clearance of [.3, .4, .5]) for (const decoration of [false, true]) {
      const pieces = (element, cx, cy, r) => {
        const core = [prim[element], { cx, cy, R: r, rot: 0 }]
        return decoration ? [core, ['circle', { cx, cy, r }]] : [core]
      }
      if (elements.length === 3) {
        const diameters = elements.map((e, i) => pieces(e, (i - 1) * clearance, 0, .28))
        const triangle = elements.map((e, i) => pieces(e, clearance * Math.cos(i * 2 * Math.PI / 3), clearance * Math.sin(i * 2 * Math.PI / 3), .33))
        const paired = elements.flatMap((e, i) => [-.34, .34].flatMap(y => pieces(e, (i - 1) * clearance, y, .22)))
        const nested = elements.flatMap((e, i) => pieces(e, 0, 0, .83 - i * clearance / 2))
        for (const [family, shapes] of [['line', diameters.flat()], ['triangle', triangle.flat()], ['six-cores', paired], ['nested', nested]])
          results.push({ family, work: draft(shapes) })
        continue
      }
      for (const [family, shapes] of [
        ['separate', elements.flatMap((e, i) => pieces(e, (i - .5) * 2 * clearance, 0, .88 - clearance))],
        ['nested', elements.flatMap((e, i) => pieces(e, 0, 0, i ? clearance : .86))],
        ['separate', elements.flatMap((e, i) => pieces(e, clearance * (i ? 1 : -1), .27 * (i ? 1 : -1), .66 - clearance / 2))],
        ['four-cores', elements.flatMap((e, i) => [-.37, .37].flatMap(y => pieces(e, clearance * (i ? 1 : -1), y, .56 - clearance / 2)))],
        ['three-cores', [...pieces(elements[0], -.46, 0, .39), ...[-.36, .36].flatMap(y => pieces(elements[1], clearance, y, .53 - clearance / 2))]],
      ]) results.push({ family, work: draft(shapes) })
    }
    return results
  }
  function amplifiers() {
    const results = []
    const circle = (cx, cy, r) => ['circle', { cx, cy, r }]
    for (const n of [2, 3, 4, 5, 6]) for (const rays of [0, 2, 4]) {
      const leads = Array.from({ length: rays }, (_, i) => {
        const a = i * 2 * Math.PI / rays
        return ['ray', { x: Math.cos(a), y: Math.sin(a), a: a + Math.PI }]
      })
      const rings = Array.from({ length: n }, (_, i) => circle(0, 0, .28 + i * .095))
      results.push({ family: 'concentric', work: draft([...rings, ...leads]) })
      const spread = Array.from({ length: n }, (_, i) => {
        const a = i * 2 * Math.PI / n
        return circle(.48 * Math.cos(a), .48 * Math.sin(a), .2)
      })
      results.push({ family: 'orbital', work: draft([circle(0, 0, .27), ...spread, ...leads]) })
      const paired = [-.38, .38].flatMap(x => Array.from({ length: Math.ceil(n / 2) }, (_, i) => circle(x, 0, .15 + .08 * i)))
      results.push({ family: 'paired', work: draft([...paired, ...leads]) })
    }
    return results
  }

  const constraints = [
    { key: 'balanced-load', checks: [{ kind: 'capacity' }], shapeLimit: 10, disabledRules: ['gl.junction'], disabledTools: [] },
    { key: 'spare-geometry', checks: [], shapeLimit: 6, disabledRules: [], disabledTools: ['ring'] },
    { key: 'mirror', checks: [{ kind: 'mirror' }], shapeLimit: 10, disabledRules: ['gl.mirror'], disabledTools: ['symbrush'] },
    { key: 'clear-center', checks: [{ kind: 'center', radius: .24 }], shapeLimit: 10, disabledRules: [], disabledTools: [] },
    { key: 'three-cores', checks: [{ kind: 'cores', count: 3 }], shapeLimit: 10, disabledRules: [], disabledTools: [] },
    { key: 'compact-mirror', checks: [{ kind: 'capacity' }, { kind: 'mirror' }], shapeLimit: 7, disabledRules: ['gl.rotation'], disabledTools: [] },
    { key: 'wide', checks: [{ kind: 'span', width: .82 }], shapeLimit: 12, disabledRules: [], disabledTools: [] },
    { key: 'wide-light', checks: [{ kind: 'span', width: .72 }, { kind: 'capacity' }], shapeLimit: 9, disabledRules: ['ld.anchor'], disabledTools: [] },
    { key: 'axial-centers', checks: [{ kind: 'mirror' }, { kind: 'center', radius: .17 }], shapeLimit: 12, disabledRules: [], disabledTools: [] },
    { key: 'rotation', checks: [{ kind: 'rotation', count: 2 }], shapeLimit: 12, disabledRules: ['gl.rotation'], disabledTools: ['rotate'] },
    { key: 'rotation-load', checks: [{ kind: 'rotation', count: 2 }, { kind: 'capacity' }], shapeLimit: 9, disabledRules: [], disabledTools: [] },
    { key: 'lead', checks: [{ kind: 'leads', count: 2 }], shapeLimit: 10, disabledRules: [], disabledTools: [] },
    { key: 'two-leads-mirror', checks: [{ kind: 'leads', count: 2 }, { kind: 'mirror' }], shapeLimit: 11, disabledRules: ['gl.mirror'], disabledTools: [] },
    { key: 'rings-without-lead-law', checks: [], shapeLimit: 7, disabledRules: ['gl.lead'], disabledTools: ['symbrush'] },
  ]
  const generated = { supply: [], ratio: [], amplifier: [] }
  const byDifficulty = [0, 1, 2]
  const envFor = (base, constraint, difficulty) => ({
    ...base, constraints: constraint.checks,
    disabledRules: constraint.disabledRules, disabledTools: constraint.disabledTools,
    ink: difficulty * 2, capacity: difficulty * 2 + 2, maxDesigns: 1, maxShapes: constraint.shapeLimit,
  })
  const lower = value => Number((value * .97).toPrecision(6))
  function select(brief, candidates, difficulty) {
    const measured = candidates.flatMap(candidate => {
      try {
        const result = measureWeeklyWork(brief, candidate.work)
        const values = result.values.map(x => x.toNumber())
        return result.violations.length || values.some(x => !(x > .0001) || !Number.isFinite(x)) ? [] : [{ ...candidate, values, shapes: result.shapes }]
      } catch (error) {
        if (!(error instanceof Error) || !error.message.startsWith('weekly.')) throw error
        return []
      }
    })
    measured.sort((a, b) => a.values.reduce((p, n) => p * n, 1) - b.values.reduce((p, n) => p * n, 1) || a.shapes - b.shapes)
    for (const reference of measured.slice(Math.floor(difficulty * .14 * measured.length))) {
      const alternate = measured.find(other => other.family !== reference.family && other.values.every((v, i) => v >= reference.values[i] * 1.12))
      if (!alternate) continue
      const initial = brief.objective
      let objective
      if (initial.kind === 'amplifier') {
        objective = { ...initial, cases: initial.cases.map((c, i) => ({ ...c, minGain: lower(reference.values[i]) })) }
      } else {
        objective = { ...initial, goals: initial.goals.map((g, i) => ({ ...g, min: lower(reference.values[i]) })) }
        if (initial.kind === 'ratio') {
          const ratio = reference.values[0] / reference.values[1]
          const another = alternate.values[0] / alternate.values[1]
          if (Math.max(ratio, another) / Math.min(ratio, another) > 1.35) continue
          objective = { ...objective, minRatio: Number((Math.min(ratio, another) * .95).toPrecision(6)),
            maxRatio: Number((Math.max(ratio, another) * 1.05).toPrecision(6)) }
        }
      }
      const topic = { ...brief, objective, reference: reference.work }
      const refScore = judgeWeeklyWork(topic, reference.work).score
      const alternateScore = judgeWeeklyWork(topic, alternate.work).score
      if (!refScore || refScore > 1050 || !alternateScore || alternateScore <= refScore) continue
      return topic
    }
  }

  for (const elements of [['fire', 'earth'], ['fire', 'water'], ['earth', 'water'], ['fire', 'earth', 'water']]) {
    const witnesses = generators(elements)
    const research = elements.includes('water') ? ['r.square', 'r.hex'] : ['r.square']
    const base = { prims: [...elements.map(e => prim[e]), 'circle'], research, rules: ['gl.rotation', 'gl.mirror', 'gl.junction', 'ld.anchor'] }
    for (const difficulty of byDifficulty) for (const constraint of constraints.filter(c => !c.checks.some(x => x.kind === 'leads') && !c.disabledRules.includes('gl.lead')))
      for (const kind of elements.length === 2 ? ['supply', 'ratio'] : ['supply']) {
      const goals = elements.map(resource => ({ resource, min: 1 }))
      const objective = kind === 'supply' ? { kind, goals } : { kind, goals, minRatio: 0, maxRatio: 100 }
      const topic = select({ ...envFor(base, constraint, difficulty),
        key: [kind, ...elements, constraint.key, difficulty].join('-'), objective }, witnesses, difficulty)
      if (topic) generated[kind].push(topic)
    }
  }

  for (const elements of [['fire', 'earth'], ['fire', 'water'], ['earth', 'water']]) {
    const witnesses = []
    const polygon = (e, cx, cy, R) => [prim[e], { cx, cy, R, rot: 0 }]
    const circ = (cx, cy, r) => ['circle', { cx, cy, r }]
    const sub = (cx, cy, r) => ['sub', { cx, cy, r, did: 1, rot: 0 }]
    for (const r of [.31, .42, .54, .65]) for (const rings of [false, true]) {
      const leaf = (e, x, r) => rings ? [polygon(e, x, 0, r), circ(x, 0, r)] : [polygon(e, x, 0, r)]
      const one = documentOf(leaf(elements[0], 0, .69))
      const both = documentOf([...leaf(elements[0], -.42, .36), ...leaf(elements[1], .42, .36)])
      const shapes = [
        ['embedded-core', [sub(-.42, 0, r), polygon(elements[1], .4, 0, .54)], one],
        ['two-embedded-cores', [sub(-.42, .28, r), sub(-.42, -.28, r), polygon(elements[1], .4, 0, .53), circ(.4, 0, .53)], one],
        ['mixed-subarray', [sub(0, 0, r), circ(0, 0, r)], both],
        ['mixed-subarrays', [sub(-.42, 0, r), sub(.42, 0, r), circ(0, 0, .92)], both],
      ]
      for (const [family, root, child] of shapes) witnesses.push({ family, work: weeklyFixture(documentOf(root), [child]) })
    }
    for (const difficulty of byDifficulty) for (const limitation of ['shape-limit', 'symmetry', 'capacity']) {
      const base = { prims: [...elements.map(e => prim[e]), 'circle', 'sub'],
        research: ['r.square', ...(elements.includes('water') ? ['r.hex'] : []), 'r.pent', 'r.sub'],
        rules: ['gl.rotation', 'gl.mirror', 'gl.junction'] }
      const extra = limitation === 'symmetry' ? [{ kind: 'mirror' }] : limitation === 'capacity' ? [{ kind: 'capacity' }] : []
      const constraint = { checks: [{ kind: 'subarray' }, ...extra], shapeLimit: limitation === 'shape-limit' ? 7 : 10,
        disabledRules: limitation === 'symmetry' ? ['gl.mirror'] : [], disabledTools: [] }
      const objective = { kind: 'supply', goals: elements.map(resource => ({ resource, min: 1 })) }
      const topic = select({ ...envFor(base, constraint, difficulty), maxDesigns: 2,
        key: ['subarray', ...elements, limitation, difficulty].join('-'), objective }, witnesses, difficulty)
      if (topic) generated.supply.push(topic)
    }
  }

  const ampWitnesses = amplifiers()
  for (const difficulty of byDifficulty) for (const constraint of constraints.filter(c => !c.checks.some(x => ['center', 'cores', 'span'].includes(x.kind)))) {
    for (const inputs of [[.75, 4], [2, 12], [5, 28]]) {
      const base = { prims: ['circle', 'ray'],
        research: ['r.square', 'r.hex', 'r.segment', 'r.ray', 'r.splitter', 'r.amplifier'],
        rules: ['gl.lead', 'gl.rotation', 'gl.mirror', 'gl.junction', 'ld.anchor'] }
      const objective = { kind: 'amplifier', cases: inputs.map(input => ({ input, minGain: 1 })) }
      const topic = select({ ...envFor(base, constraint, difficulty),
        key: ['amplifier', ...inputs, constraint.key, difficulty].join('-'), objective }, ampWitnesses, difficulty)
      if (topic) generated.amplifier.push(topic)
    }
  }

  const groups = Object.values(generated)
  const digest = key => createHash('sha256').update(key).digest('hex')
  const topics = groups.flat().map(topic => ({ topic, hash: digest(topic.key) }))
    .sort((a, b) => a.hash < b.hash ? -1 : a.hash === b.hash ? 0 : 1).map(entry => entry.topic)
  if (topics.length < 24 || groups.some(group => group.length < 6)) throw new Error('Not enough verified weekly combinations')
  for (const topic of topics) {
    for (const id of topic.research) if (R.research.must(id).requires.some(req => !topic.research.includes(req)))
      throw new Error('Incomplete research for ' + topic.key)
  }
  const json = '[\n' + topics.map(topic => '  ' + JSON.stringify(topic)).join(',\n') + '\n]\n'
  if (process.argv.includes('--write')) writeFileSync(catalogPath, json)
  else if (readFileSync(catalogPath, 'utf8').replaceAll('\r\n', '\n') !== json) throw new Error('Weekly catalog differs; run the generator with --write')
  console.log(JSON.stringify(Object.fromEntries(Object.entries(generated).map(([key, group]) => [key, group.length]))))
} finally {
  await server.close()
}