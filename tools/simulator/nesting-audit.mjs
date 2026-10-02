/** Fixed-state nesting audit using the real recursive analyzer; never opens a save. */
import { createServer } from 'vite'
import { writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { addShape } = await server.ssrLoadModule('/src/core/sigil/ops.ts')
  const { emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  const { layeredHexagram, layeredPentad } = await server.ssrLoadModule('/tools/simulator/extreme-designs.ts')
  const summarize = a => ({ P: a.total, load: a.load, expandedLoad: a.expandedLoad,
    eta: a.eta, symmetry: a.features.geometry.order,
    rules: a.lines.filter(l => l.active && l.phase === 'structure').map(l => ({ id: l.rule, mul: l.mul })),
    importedBeforeEta: a.cores.filter(c => c.core.kind === 'sub').reduce((s, c) => s + c.value, 0) })
  function fixture(stage, capacity) {
    const strong = stage !== 'base'
    const g = new Game()
    g.state.ward = stage === 'deep' ? 6 : 3
    g.state.research = R.research.all().filter(r => r.branch !== 'deepen' && (r.tier ?? 1) <= g.state.ward).map(r => r.id)
    g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
    if (strong) {
      g.state.upgrades['a.depth'] = 2
      if (stage === 'deep') g.state.upgrades['rw.depth'] = 1
      g.state.upgrades['a.eff'] = 12
      g.state.stars = ['s3.sub', 's3.depth']
      for (const id of ['r.d.sub', 'r.d.nest']) { g.state.research.push(id); g.state.researchLv[id] = 8 }
      g.state.trials['t.nest'] = 1e100
    }
    g.invalidate()
    // Capacity is a controlled comparison parameter, not a natural progression snapshot.
    g.ctx().capacity = capacity
    return g
  }
  const wrap = (id, r, frame, pent) => {
    let d = addShape(emptyDoc(), 'sub', { did: +id.slice(1), cx: 0, cy: 0, r, rot: 0 }).doc
    if (frame) {
      if (pent) d = addShape(d, 'pent', { cx: 0, cy: 0, R: .96, rot: Math.PI / 2 }).doc
      else for (const rot of [Math.PI / 2, Math.PI / 2 + Math.PI / 3]) d = addShape(d, 'tri', { cx: 0, cy: 0, R: .96, rot }).doc
      d = addShape(d, 'circle', { cx: 0, cy: 0, r: .96 }).doc
    }
    return d
  }
  // Native reconstruction of exactly the displayed polygons and reference rings.
  function flatten(g, doc, scale = 1, angle = 0, center = [0, 0], out = emptyDoc()) {
    for (const s of doc.shapes) {
      const p = { ...s.p }, c = Math.cos(angle), n = Math.sin(angle)
      const x = center[0] + scale * (c * p.cx - n * p.cy), y = center[1] + scale * (n * p.cx + c * p.cy)
      if (s.prim === 'sub') {
        out = addShape(out, 'circle', { cx: x, cy: y, r: scale * p.r }).doc
        out = flatten(g, g.state.designs[`d${p.did}`].doc, scale * p.r, angle + p.rot, [x, y], out)
      } else {
        p.cx = x; p.cy = y
        if ('r' in p) p.r *= scale
        if ('R' in p) p.R *= scale
        if ('rot' in p) p.rot += angle
        out = addShape(out, s.prim, p).doc
      }
    }
    return out
  }
  const results = []
  for (const stage of ['base', 'chapter3', 'deep']) for (const capacity of [32, 80])
    for (const pent of [false, true]) for (const leafLayers of [1, 3, 6]) {
      const g = fixture(stage, capacity), leafDoc = pent ? layeredPentad(leafLayers) : layeredHexagram(leafLayers)
      const leaf = g.createDesign('audit leaf', leafDoc), direct = summarize(g.analysisFor(leaf))
      const eff = g.ctx().tune('core.sub.eff', 1), nest = g.ctx().tune('st.nest.mul', 1.5)
      for (const frame of [false, true]) for (const radius of [.96 / Math.SQRT2, .95]) {
        let child = leaf
        for (let depth = 1; depth <= g.stats.get('sub.depth'); depth++) {
          const doc = wrap(child, radius, frame, pent), id = g.createDesign('audit layer', doc)
          const a = summarize(g.analysisFor(id)), native = summarize(g.analyzeDoc(flatten(g, doc)))
          results.push({ stage, capacity, leaf: pent ? 'pentad' : 'hexagram', leafLayers, frame, radius, depth, eff, nest,
            direct, nested: a, flattened: native, ratioToLeaf: a.P / direct.P, ratioToFlattened: a.P / native.P })
          child = id
        }
      }
    }
  const controls = []
  for (const nestOff of [false, true]) {
    const g = fixture('deep', 80)
    if (nestOff) { g.state.rules['st.nest'] = 'unknown'; g.invalidate(); g.ctx().capacity = 80 }
    let child = g.createDesign('control leaf', layeredPentad(3))
    for (let depth = 1; depth <= 5; depth++) {
      child = g.createDesign('control layer', wrap(child, .95, true, true))
      controls.push({ nestOff, depth, ...summarize(g.analysisFor(child)) })
    }
  }
  const structuralOnly = []
  for (const nestLevel of [0, 8]) {
    const g = fixture('chapter3', 32)
    g.state.upgrades['a.eff'] = 0
    g.state.stars = ['s3.depth']; g.state.trials = {}
    g.state.researchLv['r.d.sub'] = 0; g.state.research = g.state.research.filter(id => id !== 'r.d.sub')
    g.state.researchLv['r.d.nest'] = nestLevel
    if (!nestLevel) g.state.research = g.state.research.filter(id => id !== 'r.d.nest')
    g.invalidate(); g.ctx().capacity = 32
    let child = g.createDesign('unboosted leaf', layeredPentad(3))
    for (let depth = 0; depth <= 4; depth++) {
      if (depth) child = g.createDesign('unboosted frame', wrap(child, .95, true, true))
      structuralOnly.push({ nestLevel, depth, eff: g.ctx().tune('core.sub.eff', 1), ...summarize(g.analysisFor(child)) })
    }
  }
  const withoutTrial = []
  {
    const g = fixture('chapter3', 32)
    g.state.trials = {}; g.invalidate(); g.ctx().capacity = 32
    let child = g.createDesign('no trial leaf', layeredPentad(3))
    for (let depth = 0; depth <= 4; depth++) {
      if (depth) child = g.createDesign('no trial frame', wrap(child, .95, true, true))
      withoutTrial.push({ depth, eff: g.ctx().tune('core.sub.eff', 1), ...summarize(g.analysisFor(child)) })
    }
  }
  const result = { revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    method: 'Real Game.analysisFor/subResolver. Fixed diagnostic states, all rules mastered; capacity deliberately fixed. Strong fixture saturates only sub efficiency, nest tuning and depth, not every game modifier. Flattened control reconstructs the displayed native polygons and reference rings.',
    results, controls, structuralOnly, withoutTrial }
  if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ cases: results.length,
    controls: controls.map(({ nestOff, depth, P, load }) => ({ nestOff, depth, P, load })),
    structuralOnly: structuralOnly.map(({ nestLevel, depth, eff, P, load }) => ({ nestLevel, depth, eff, P, load })),
    withoutTrial: withoutTrial.map(({ depth, eff, P, load }) => ({ depth, eff, P, load })),
    bestByFixture: ['base', 'chapter3', 'deep'].flatMap(stage => [32, 80].map(capacity => {
      const rows = results.filter(r => r.stage === stage && r.capacity === capacity)
      const b = rows.reduce((a,b) => a.ratioToFlattened > b.ratioToFlattened ? a : b)
      return { stage, capacity, leaf: b.leaf, leafLayers: b.leafLayers, frame: b.frame,
        radius: b.radius, depth: b.depth, P: b.nested.P, load: b.nested.load, ratioToFlattened: b.ratioToFlattened }
    })) }, null, 2))
} finally { await server.close() }
