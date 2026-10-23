/** Isolated QA seed for the real App, loaded only by the browser audit. */
import { Game } from '../../src/core/economy/game'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { SPELLCRAFT_EXAMPLES } from '../../src/content/ley/spellcraft-examples'
import { game, replaceGame, stopLoop } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'

export function setupLeyReview(full = false, lens = true, options: { coincident?: boolean; locked?: boolean } = {}) {
  const example = SPELLCRAFT_EXAMPLES.find(e => e.id === 'combined')!, g = new Game()
  g.state.ward = 5
  g.state.research.push('r.ley', 'r.ley2')
  if (!options.locked) g.state.research.push('r.ley.tangent', 'r.ley.orbit', 'r.ley.junction')
  Object.assign(g.state.upgrades, { 'u.slots': 10, 'rw.lines': 3, 'rw.lens': lens ? 1 : 0 })
  g.state.seen.push('help.ley.tools'); g.state.life.reforges = 1; g.state.flags.altar = 1
  g.invalidate()
  const gen = g.createDesign('炎 · 生成阵', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .4, rot: 0 }).doc)
  let ampDoc = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .5 }).doc
  ampDoc = addShape(ampDoc, 'circle', { cx: 0, cy: 0, r: .3 }).doc
  const amp = g.createDesign('双环 · 增幅阵', ampDoc)
  g.setBlueprint({ nodes: example.points.map((p, i) => ({ id: p.id, type: 'sigil', design: i === 1 ? amp : gen, x: i * 160, y: 0 })), links: [] })
  g.setLey({ pos: Object.fromEntries(example.points.map(p => [p.id, { x: p.x, y: p.y }])), lines: full ? example.strokes : [] })
  if (options.coincident) {
    g.state.upgrades['u.slots'] = 0
    g.setLey({ ...g.state.ley, pos: { ...g.state.ley.pos, p2: g.state.ley.pos.p0 } })
    g.invalidate()
  }
  if (!replaceGame(g)) throw new Error('Review save could not be installed')
  useUI.getState().setSettings({ guide: false, geometrySound: false, music: 0, sfx: 0, reduceMotion: true })
  useUI.getState().setView('blueprint')
  stopLoop()
  return example
}

export function leyReviewState() {
  const a = game.ley()
  return { ley: game.state.ley, mul: a.mul, mean: a.mean, byFamily: a.byFamily, freedom: a.freedom,
    spellcraft: a.spellcraft, points: [...a.model.byId.values()], seal: game.leySealFactor(),
    presets: game.state.leyPresets, roles: game.state.blueprint.nodes.map(n => ({ id: n.id, kind: game.nodeEnv(n).analysis?.kind, m: game.nodeEnv(n).analysis?.m })) }
}
