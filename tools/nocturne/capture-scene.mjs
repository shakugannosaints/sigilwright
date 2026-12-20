// Loaded only by the local capture process in an empty browser context.
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game, replaceGame, stopLoop } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { useUI } from '../../src/ui/store'
import { STAR_NOTES, TWINKLE } from '../../src/ui/stars/melody'

const pi = Math.PI
const top = pi / 2

function figure() {
  let doc = emptyDoc()
  return {
    circle(r, cx = 0, cy = 0) {
      doc = addShape(doc, 'circle', { cx, cy, r }).doc
    },
    shape(prim, R, rot = top, cx = 0, cy = 0, n) {
      doc = addShape(doc, prim, { cx, cy, R, rot, ...(n && { n }) }).doc
    },
    get doc() { return doc },
  }
}

function wreath(n, r, start, draw) {
  for (let i = 0; i < n; i++) {
    const a = start + i * 2 * pi / n
    draw(r * Math.cos(a), r * Math.sin(a), a)
  }
}

// The same design that is constructed on the drafting table feeds the middle branch.
function moth() {
  const f = figure()
  f.circle(.47)
  f.shape('tri', .47)
  f.shape('tri', .47, -top)
  f.circle(.235)
  f.shape('tri', .235)
  f.shape('tri', .235, -top)
  f.circle(.1175)
  f.circle(.94)
  f.shape('tri', .94)
  f.shape('tri', .94, -top)
  f.shape('rose', .94, 0, 0, 0, 6)
  f.shape('hex', .47, 0)
  f.circle(.705)
  wreath(6, .705, 0, (x, y) => f.circle(.235, x, y))
  wreath(6, .705, 0, (x, y, a) => f.shape('tri', .235, a, x, y))
  wreath(6, .705, 0, (x, y) => f.circle(.1175, x, y))
  wreath(6, .705, 0, (x, y, a) => f.shape('tri', .1175, a + pi, x, y))
  wreath(6, .705, 0, (x, y) => f.circle(.05875, x, y))
  wreath(6, .805, top, (x, y) => f.circle(.135, x, y))
  wreath(6, .805, top, (x, y, a) => f.shape('tri', .135, a, x, y))
  f.shape('hex', .94)
  f.shape('hex', .705, 0)
  f.circle(.5875)
  f.circle(.89)
  f.circle(.9)
  return { ...f.doc, ins: { text: 'NOCTURNE SIGILWRIGHT', layout: 'ring', size: 1.3 } }
}

function generators() {
  const sun = figure(), tide = figure(), jewel = figure(), star = figure()
  for (const r of [.92, .46, .23]) {
    sun.circle(r)
    sun.shape('tri', r)
    sun.shape('tri', r, -top)
    tide.circle(r)
    tide.shape('hex', r)
    tide.shape('hex', r, 0)
  }
  for (const r of [.95, .95 / Math.SQRT2, .475]) {
    jewel.circle(r)
    jewel.shape('square', r)
    jewel.shape('square', r, pi / 4)
  }
  star.circle(.96)
  star.shape('tri', .96)
  star.shape('rose', .96, top, 0, 0, 3)
  wreath(3, .56, top, (x, y, a) => {
    star.circle(.24, x, y)
    star.shape('tri', .24, a, x, y)
  })
  return [['赤日', sun.doc], ['潮汐', tide.doc], ['夜蛾', drawing], ['方晶', jewel.doc], ['烛心', star.doc]]
}

let wires
function network(g) {
  const place = (type, x, y, did, cfg) => {
    const id = g.addNode(type, x, y, did, cfg)
    if (!id) throw new Error('Cannot place ' + type)
    return id
  }
  const sources = generators().map(([name, doc], i) => {
    const did = g.createDesign(name, doc)
    return place('sigil', 0, i * 180, did)
  })
  const steam = place('fusion', 396, 92, undefined, { recipe: 0 })
  const magma = place('fusion', 396, 615, undefined, { recipe: 1 })
  const split = place('splitter', 414, 348)
  const altar = place('altar', 850, 98)
  g.moveNode('n1', 850, 617)
  const [sun, tide, moon, earth, fire] = sources
  if (!g.connect(sun, 'fire', steam, 'in') || !g.connect(fire, 'fire', magma, 'in')) throw new Error('Missing source')
  wires = [
    [moon, 'fire', split],
    [moon, 'water', split],
    [tide, 'water', steam],
    [earth, 'earth', magma],
    [steam, 'out', altar],
    [magma, 'out', 'n1'],
    [split, 'o1', altar],
    [split, 'o2', 'n1'],
  ]
}

const drawing = moth()

function draft(count) {
  return { shapes: drawing.shapes.slice(0, count), nextSeq: count + 1 }
}

export function prepare(view) {
  stopLoop()
  const g = new Game()
  const s = g.state
  s.ward = 6
  Object.assign(s.flags, { started: 1, altar: 1, 'fx.deploy': 1 })
  Object.assign(s.life, { playTime: 86400, reforges: 18, ascensions: 4, unities: 1 })
  Object.assign(s.upgrades, { 'u.capacity': 24, 'u.capacity2': 10, 'u.slots': 5 })
  s.research = R.research.all().filter(r => !r.retired && !r.disabled).map(r => r.id)
  s.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
  s.stars = R.stars.all().filter(st => !st.sky?.startsWith('paint') && (view !== 'stars' || st.sky !== 'crown')).map(st => st.id)
  s.run.manaTotal = new Decimal('8.3e16')
  s.run.time = 3600
  Object.assign(s.res, {
    stardust: new Decimal('4.2e10'), crown: new Decimal('1.21e30'), seal: new Decimal(321),
    insight: new Decimal('5.8e13'), mana: new Decimal('8.3e16'),
  })
  g.invalidate()
  if (view === 'blueprint') network(g)
  if (view === 'studio') {
    const a = g.analyzeDoc(drawing)
    g.notice(a)
    if (a.symmetry.n !== 6 || a.load > g.stats.get('capacity')) throw new Error('Check moth geometry')
    s.studioDraft = { name: '夜蛾', doc: draft(1), editor: { tool: 'tri', planarView: { zoom: 2.04, px: 0, py: -25 } } }
  }
  if (!replaceGame(g)) throw new Error('Isolated game failed to load')
  useUI.setState({ view, starSky: 'crown' })
}

export function ready(view) {
  if (view === 'studio') {
    // The solver can finish while a moving camera still displays the previous
    // drawing. Wait for the current worker tiles as well as the new analysis.
    const tiles = document.querySelector('[data-nested-renderer="studio-worker"]')
    return useStudio.getState().solveReady && (!tiles || tiles.dataset.state === 'ready')
  }
  if (view === 'blueprint') return !!document.querySelector('.react-flow__node') && !document.querySelector('.bpn-pending,.bp-preview-status')
  return !!document.querySelector('.st-star')
}

const smooth = (t, a, b) => {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()))
const tracks = new WeakMap()

// Chromium's compositor and page screenshots do not run at a shared rate.
// Sample the game's own CSS animations on the same timeline as the input.
export function sample(t) {
  for (const animation of document.getAnimations()) {
    if (!tracks.has(animation)) {
      animation.pause()
      tracks.set(animation, t)
    }
    animation.currentTime = (t - tracks.get(animation)) * 1000 / 24
  }
  if (document.querySelector('.modal,.bp-preview-status,.bpn-pending')) throw new Error('UI still updating at frame ' + t)
}

function wheel(el, x, y, deltaY, ctrlKey = false) {
  if (!deltaY) return
  const ev = new WheelEvent('wheel', {
    bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY, ctrlKey,
  })
  Object.defineProperty(ev, 'wheelDeltaY', { value: -Math.sign(deltaY) * 120 })
  el.dispatchEvent(ev)
}

function studioMatrix() {
  return document.querySelector('[data-studio-layer="geometry"] > g').getScreenCTM()
}

export function pen(f) {
  const { a, e, f: y } = studioMatrix()
  if (f === undefined) return [e, y]
  const stroke = f < 18 ? f : f - 18
  // Start outside the origin's snap range to avoid the default-size click preview.
  const u = smooth(stroke, -3.75, 15)
  const theta = (f < 18 ? top : -top) - (1 - u) * 1.9
  return [e + Math.cos(theta) * a * .47 * u, y - Math.sin(theta) * a * .47 * u]
}

// Short exposures of the native tool preview before each group is committed.
const stages = [
  [36, 42, 7], [42, 48, 10], [48, 58, 11], [58, 64, 13],
  [64, 72, 19], [72, 78, 25], [78, 84, 31], [84, 90, 43],
  [90, 96, 49], [96, 102, 55], [102, 108, 60],
]
function studio(t) {
  const st = useStudio.getState()
  const svg = document.querySelector('[data-studio-layer="geometry"]')
  const matrix = studioMatrix()
  const zoom = 2.04 - 1.045 * smooth(t, 13, 59) - .085 * smooth(t, 56, 123) + .023 * smooth(t, 122, 144)
  const ratio = .42 * svg.clientHeight * zoom / matrix.a
  wheel(svg, matrix.e, matrix.f, -Math.log(ratio) / .0015)
  if (t === 35) st.setTool('select')
  const stage = stages.find(([begin, end]) => t >= begin && t < end)
  if (stage) {
    const [begin, end, count] = stage
    const doc = draft(count)
    if (t === end - 1) st.commit(doc, [])
    else {
      const shapes = doc.shapes.slice(st.doc.shapes.length)
      const u = smooth(t + .5, begin, end - 1)
      for (const [i, shape] of shapes.entries()) {
        const p = { ...shape.p }
        if (p.R) p.R *= .15 + .85 * u
        if (p.r) p.r *= .15 + .85 * u
        if (p.rot !== undefined) p.rot += (1 - u) * .75
        shapes[i] = { ...shape, p }
      }
      st.set({ preview: { doc: { ...doc, shapes }, ids: shapes.map(s => s.id) } })
    }
  }
  if (t === 108) {
    st.commit(drawing, [])
    st.set({ insRite: 1 })
  }
}

let baseZoom
export function endpoints(i) {
  const [a, port, b] = wires[i]
  const center = (id, p) => {
    const r = document.querySelector('[data-nodeid="' + id + '"][data-handleid="' + p + '"]').getBoundingClientRect()
    return [r.x + r.width / 2, r.y + r.height / 2]
  }
  return [center(a, port), center(b, 'in')]
}

function blueprint(t) {
  const el = document.querySelector('.react-flow__renderer')
  const zoom = new DOMMatrix(document.querySelector('.react-flow__viewport').style.transform).a
  baseZoom ??= zoom
  const target = baseZoom * (1.86 - .80 * smooth(t, 0, 64) - .065 * smooth(t, 64, 118) + .04 * smooth(t, 118, 144))
  const anchor = t < 118 ? [520, 558] : [1340, 700]
  wheel(el, ...anchor, Math.round(-Math.log(target / zoom) / .0015))
  if (t > 0) game.settleAtCurrentRates(1 / 24)
}

const crown = ['c.hand', 'c.k', 'c.cap', 'c.keep', 'c.dust', 'c.fused', 'c.insight', 'c.slot', 'c.crown', 'c.k2',
  'c2.keep', 'c2.aether', 'c2.k', 'c2.start', 'c2.cap', 'c2.slot', 'c2.crown', 'c2.k2']
async function stars(t) {
  const svg = document.querySelector('.st-svg')
  if (t === 0) {
    const { e, f, d } = svg.getScreenCTM()
    svg.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: e, clientY: f, deltaX: .001, deltaY: -140 * d }))
    await frame()
  }
  const m = svg.getScreenCTM()
  const ratio = (.696 - .08 * smooth(t, 0, 28) + .113 * smooth(t, 31, 75) + 1.02 * smooth(t, 75, 104)) * svg.viewBox.baseVal.width / 1000
  wheel(svg, m.e + m.a * 500, m.f + m.d * 320, -Math.log(ratio) / .002, true)
  if (t >= 3 && t % 3 === 0 && t <= 54) {
    const id = crown[t / 3 - 1]
    const star = document.querySelector('[data-guide="star-' + id + '"]')
    star.dispatchEvent(new MouseEvent('click', { bubbles: true }))
    if (!game.state.stars.includes(id)) throw new Error('Star failed to light ' + id)
  }
  // Play the in-game constellation instrument to trigger its own star shower.
  if (t >= 56 && t < 56 + TWINKLE.length) {
    const note = STAR_NOTES[TWINKLE[t - 56]]
    svg.querySelector('[data-note="' + note + '"]').dispatchEvent(new MouseEvent('click', { bubbles: true }))
  }
  if (t === 70 && !svg.querySelector('[data-star-burst]')) throw new Error('The constellation melody did not complete')
}

export async function step(view, t) {
  await ({ studio, blueprint, stars })[view](t)
  await frame()
  if (view === 'studio') await frame()
}
