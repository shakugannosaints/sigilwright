// A midgame shooting save. Native placement, port, geometry and production checks
// run here. The opening of the film always starts in a separate, empty profile.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createServer } from 'vite'

export async function midgame(root, cacheDir) {
  const vite = await createServer({ root, configFile: false, cacheDir, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom' })
  try {
    await vite.ssrLoadModule('/src/content/index.ts')
    const { Game } = await vite.ssrLoadModule('/src/core/economy/game.ts')
    const { serialize } = await vite.ssrLoadModule('/src/core/save/save.ts')
    const { emptyDoc } = await vite.ssrLoadModule('/src/core/sigil/types.ts')
    const { addShape } = await vite.ssrLoadModule('/src/core/sigil/ops.ts')
    const { R } = await vite.ssrLoadModule('/src/core/registry/index.ts')
    const game = new Game()
    const state = game.state
    state.ward = 3
    state.flags.started = 1
    state.flags.altar = 1
    state.life.playTime = 3600
    state.research = ['r.square', 'r.hex', 'r.segment', 'r.ray', 'r.splitter', 'r.merger', 'r.amplifier']
    state.techniques = ['t.rotate', 't.mirror', 't.symbrush']
    for (const rule of R.rules.all()) if ((rule.tier ?? 1) <= 2) state.rules[rule.id]='mastered'
    state.upgrades['u.capacity'] = 24
    state.upgrades['u.slots'] = 4
    game.invalidate()
    assert(game.isUnlocked('tool', 'symbrush'))
    const make = (doc, kind, params) => addShape(doc, kind, params).doc
    const core = (kind, r) => make(make(emptyDoc(), kind, { cx:0, cy:0, R:r, rot:Math.PI / 2 }), 'circle', { cx:0, cy:0, r })
    const crown = game.createDesign('六重炎轮', core('tri', .76))
    const rock = game.createDesign('方庭磐阵', core('square', .72))
    const windArt = JSON.parse(await readFile(path.join(root, 'docs/designs/2026-10-09-early-wind/design.json'), 'utf8'))
    const wind = game.createDesign(windArt.name, windArt.doc)
    assert(game.analysisFor(wind).output.wind > 0 && game.analysisFor(rock).output.earth > 0)
    let rings = emptyDoc()
    for (const r of [.16,.24,.36,.48,.64,.76,.88]) rings = make(rings, 'circle', { cx:0, cy:0, r })
    const amp = game.createDesign('同心增幅阵', rings)
    assert.equal(game.analysisFor(amp).kind, 'amplifier')
    game.setBlueprint({ nodes: [], links: [] })
    function node(type, x, y, design, cfg) {
      const id = game.addNode(type, x, y, design, cfg)
      assert(id, 'Unavailable apparatus: ' + type)
      return id
    }
    const sources = [crown, wind, rock].map((design, i) => node('sigil', 0, i * 178, design, { combined:1 }))
    const merge = node('merger', 296, 142, undefined, { separate: 0 })
    const amplify = node('sigil', 562, 142, amp, { separate: 0 })
    const sink = node('condenser', 835, 142)
    const wire = (a, port, b) => assert(game.connect(a, port, b, 'in'), 'Unavailable wire: '+a+'/'+port+' -> '+b)
    sources.forEach(source => wire(source, 'out', merge))
    wire(merge, 'out', amplify)
    wire(amplify, 'out', sink)
    assert(game.rate('mana').gt(0))
    return { save: serialize(state), crown, source: sources[0], merge, amplify, sink }
  } finally { await vite.close() }
}
