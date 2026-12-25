import { createRoot } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { emptyDoc } from '../../src/core/sigil/types'
import { addShape } from '../../src/core/sigil/ops'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { ShellDisplayProvider, useShellDisplay } from '../../src/ui/shell/ShellDisplay'
import { ResourceBar } from '../../src/ui/shell/ResourceBar'
import { ShellPreviewEngine, type ShellRequest } from '../../src/ui/shell/shellPreview'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'

// Delayed replies exercise the real provider and resource bar without starting
// the game loop. The audit uses an isolated browser context, never player saves.
const requests: { worker: DelayedWorker; request: ShellRequest }[] = []
class DelayedWorker {
  engine = new ShellPreviewEngine(Game)
  onmessage?: (event: { data: unknown }) => void
  onerror?: () => void
  postMessage(request: ShellRequest) { requests.push({ worker: this, request }) }
  terminate() {}
}
window.Worker = DelayedWorker as unknown as typeof Worker
function source(level = 4) {
  const g = new Game()
  g.state.ward = 2; g.state.flags.altar = 1; g.state.upgrades['u.ink'] = level
  const id = g.createDesign('source', addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc)
  g.state.blueprint.nodes.push({ id: 'source', type: 'sigil', design: id, x: 0, y: 0 })
  g.state.blueprint.links.push({ id: 'flow', from: 'source', fromPort: 'fire', to: 'n1', toPort: 'in' })
  g.invalidate(); return g
}
game.state = source().state; game.invalidate()
useUI.setState({ view: 'title', modal: null })
Object.assign(window, { resourceAudit: {
  pending: () => requests.length,
  flush: () => { const item = requests.shift()!; item.worker.onmessage?.({ data: item.worker.engine.evaluate(item.request) }) },
  fail: () => { const item = requests.shift()!; item.worker.onerror?.() },
  autoReforge: () => {
    const before = game.state.life.reforges
    game.state.run.manaTotal = new Decimal('1e14'); game.state.run.time = 60; game.state.run.clockPeakLg = 1000
    R.familiars.must('fam.clock').act!(game)
    game.bus.emit('change', undefined)
    if (game.state.life.reforges !== before + 1) throw Error('Clock did not reforge')
  },
  rebuild: () => { game.state.upgrades['u.ink'] = 4; game.invalidate(); game.bus.emit('change', undefined) },
  replace: () => { if (!replaceGame(source(7))) throw Error('Cannot replace isolated save') },
  connectAltar: () => {
    const altar = game.addNode('altar', 350, 200)!
    if (!game.connect('source', 'fire', altar, 'in')) throw Error('Cannot connect altar')
    const before = game.state.res.insight
    game.tick(1)
    return game.state.res.insight.gt(before)
  },
  pin: () => { game.state.pin = 'r.square'; game.bus.emit('change', undefined) },
} })
function Probe() {
  const shell = useShellDisplay()
  return <><ResourceBar /><output data-testid="shell-state">{JSON.stringify({ current: !!shell.display, forecasts: Object.keys(shell.display?.forecasts ?? {}), pending: shell.pending, error: shell.error })}</output></>
}
const root = createRoot(document.getElementById('root')!)
root.render(<ShellDisplayProvider><Probe /></ShellDisplayProvider>)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
