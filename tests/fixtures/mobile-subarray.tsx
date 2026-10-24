import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { replaceGame } from '../../src/ui/runtime'
import { useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { useUI } from '../../src/ui/store'
import { installDeviceWatch } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { createStartupGuard } from '../../src/ui/startupGuard'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Independent browser context, synthetic drawings, and no runtime tick loop.
const g = new Game()
g.state.ward = 6
g.state.research = R.research.all().map(r => r.id)
g.state.rules = Object.fromEntries(R.rules.all().map(r => [r.id, 'mastered']))
g.invalidate()
let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
const dense = new URLSearchParams(location.search).has('dense')
if (dense) for (let i = 0; i < 32; i++) doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .6 }).doc
const leaf = g.createDesign('基础子阵', doc)
doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: 0 }).doc
for (let i = 0; i < (dense ? 39 : 1); i++) doc = addShape(doc, 'sub', { cx: 0, cy: 0, r: .5, rot: .1, did: Number(leaf.slice(1)) }).doc
const nested = g.createDesign('嵌套子阵', doc)
replaceGame(g)
useUI.setState(s => ({ view: 'studio', settings: { ...s.settings, guide: false, reduceMotion: true, geometrySound: false } }))
useStudio.getState().load(undefined)
installDeviceWatch()

const mainSolves: { shapes: number; nested: boolean; ms: number }[] = []
const analyze = g.analyzeDoc.bind(g)
g.analyzeDoc = (doc, id) => {
  const start = performance.now()
  try { return analyze(doc, id) }
  finally { mainSolves.push({ shapes: doc.shapes.length, nested: doc.shapes.some(s => s.prim === 'sub'), ms: performance.now() - start }) }
}
const guard = createStartupGuard()
const root = createRoot(document.getElementById('ui')!, { onUncaughtError: error => guard.fail(error) })
guard.attach({ stop: () => queueMicrotask(() => root.unmount()), backup: async () => g.state })
Object.assign(window, { mobileSubarrayHarness: { g, leaf, nested, useStudio, mainSolves, guard } })
root.render(<main style={{ height: '100vh' }}><Studio /><TipLayer /></main>)
requestAnimationFrame(() => guard.ready())
