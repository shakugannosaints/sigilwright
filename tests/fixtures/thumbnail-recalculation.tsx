import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import '../../src/content'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/materials.css'
import '@xyflow/react/dist/style.css'
import { game } from '../../src/ui/runtime'
import { Blueprint } from '../../src/ui/blueprint/Blueprint'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { R } from '../../src/core/registry'

// Isolated fixture: no game loop, save writes, or production UI test hooks.
game.state.research.push('r.sub')
game.state.ward = 4
game.state.upgrades['u.slots'] = 3
for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
game.invalidate()
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: 0.8, rot: Math.PI / 2 }).doc
const child = game.createDesign('子阵源', triangle())
const plain = game.createDesign('普通三角阵', triangle())
const nested = game.createDesign('嵌套法阵', addShape(emptyDoc(), 'sub', { did: Number(child.slice(1)), cx: 0, cy: 0, r: 0.8, rot: 0 }).doc)
game.addNode('sigil', 410, 90, plain)
game.addNode('sigil', 630, 90, nested)
const metrics = { changes: 0, placeholders: 0 }
const images = () => [...document.querySelectorAll<SVGImageElement>('.lib-item > svg > image, .bpn-body > svg > image')]
const observer = new MutationObserver(records => {
  for (const record of records) if (record.type === 'attributes' && images().includes(record.target as SVGImageElement)) {
    metrics.changes++
    if (record.oldValue?.startsWith('data:image/png') && (record.target as Element).getAttribute('href')?.startsWith('data:image/svg')) metrics.placeholders++
  }
})
observer.observe(document.body, { attributes: true, attributeFilter: ['href'], attributeOldValue: true, subtree: true })

function Fixture() {
  const [status, setStatus] = useState('等待缩略图')
  const [busy, setBusy] = useState(false)
  const run = async (change: boolean) => {
    setBusy(true)
    metrics.changes = metrics.placeholders = 0
    const before = images().map(i => i.getAttribute('href'))
    if (change) game.saveDesign(child, addShape(triangle(), 'square', { cx: 0, cy: 0, R: 0.6, rot: 0 }).doc)
    else for (let i = 0; i < 10; i++) {
      for (const id of game.state.designOrder) {
        const d = game.state.designs[id]
        game.rememberAnalysis(id, d.doc, game.analyzeDoc(d.doc, id), game.ctx(), game.designsKey())
      }
      game.invalidate('flow')
      await new Promise(resolve => setTimeout(resolve, 60))
    }
    await new Promise(resolve => setTimeout(resolve, 700))
    const after = images().map(i => i.getAttribute('href'))
    setStatus(JSON.stringify({ scenario: change ? 'child-edit' : 'recalculate', ...metrics, images: after.length, allPNG: after.every(h => h?.startsWith('data:image/png')), same: after.every((h, i) => h === before[i]) }))
    setBusy(false)
  }
  return <div style={{ height: '100vh', display: 'flex', flexDirection: 'column' }}>
    <div style={{ padding: 12, display: 'flex', gap: 12, position: 'relative', zIndex: 100 }}>
      <button disabled={busy} onClick={() => void run(false)}>重算相同几何</button>
      <button disabled={busy} onClick={() => void run(true)}>修改子阵几何</button>
      <button onClick={() => setStatus(JSON.stringify({ images: images().length, allPNG: images().every(i => i.getAttribute('href')?.startsWith('data:image/png')) }))}>检查加载</button>
      <output>{status}</output>
    </div>
    <div style={{ position: 'relative', flex: 1 }}><Blueprint /></div>
  </div>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
