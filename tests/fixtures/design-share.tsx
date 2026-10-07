import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/content'
import { serialize } from '../../src/core/save/save'
import { importDesignPackage } from '../../src/core/save/designPackage'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { Album } from '../../src/ui/album/Album'
import { Modals } from '../../src/ui/shell/Modals'
import { TipLayer } from '../../src/ui/kit/Tip'
import { useDevice } from '../../src/ui/kit/device'
import { useUI } from '../../src/ui/store'
import { nestedPattern } from './nested-pattern'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const { g, id } = nestedPattern(2, true)
game.state = g.state; game.invalidate()
let rays = emptyDoc()
for (const rot of [Math.PI / 2, Math.PI / 2 + Math.PI / 3]) rays = addShape(rays, 'tri', { cx: 0, cy: 0, R: .8, rot }).doc
for (const r of [.25, .5, .82]) rays = addShape(rays, 'circle', { cx: 0, cy: 0, r }).doc
for (let i = 0; i < 12; i++) {
  const a = i * Math.PI / 6
  rays = addShape(rays, 'ray', { x: .62 * Math.cos(a), y: .62 * Math.sin(a), a }).doc
}
rays.ins = { text: 'LUMEN AETERNA', layout: 'ring', size: 1.3 }
const rayId = game.createDesign('十二光芒原稿', rays)
game.state.album = [
  { id: 'a1', did: rayId, name: '十二光芒', doc: structuredClone(rays), P: 123456789, at: 12000, sig: [], named: [], slot: 0, stage: 3 },
  { id: 'a2', did: id, name: '三重星环', doc: structuredClone(game.state.designs[id].doc), P: 9876543210, at: 36000, sig: [], named: [], slot: 1, stage: 3 },
]
useUI.setState(s => ({ view: 'album', modal: null, settings: { ...s.settings, music: 0, sfx: 0, reduceMotion: true, layout: 'desktop' } }))
game.ctx()
let before = serialize(game.state), writesBefore = document.documentElement.dataset.memoryWrites
const resetObservation = () => { game.ctx(); before = serialize(game.state); writesBefore = document.documentElement.dataset.memoryWrites }
function Fixture() {
  const [phone, setPhone] = useState(false), [result, setResult] = useState<Record<string, unknown>>(), [report, setReport] = useState('')
  const [image, setImage] = useState(''), [showImage, setShowImage] = useState(false)
  useEffect(() => {
    const capture = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[download]')
      if (!link) return
      event.preventDefault()
      const filename = link.download
      void fetch(link.href).then(async response => {
        const blob = await response.blob()
        if (blob.type.startsWith('text/')) {
          const code = await blob.text(), bundle = importDesignPackage(code)
          setResult({ filename, type: blob.type, bytes: blob.size, designs: bundle.designs.length, roots: bundle.roots.length, name: bundle.name, rootShapes: bundle.designs.find(d => d.id === bundle.roots[0])!.doc.shapes.length })
          return
        }
        const href = await new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(reader.error); reader.readAsDataURL(blob) })
        const img = new Image(); img.src = href; await img.decode()
        let vector: Record<string, unknown> = {}
        if (blob.type.startsWith('image/svg')) {
          const text = await blob.text(), xml = new DOMParser().parseFromString(text, 'image/svg+xml')
          vector = { xmlValid: !xml.querySelector('parsererror'), images: xml.querySelectorAll('image').length, paths: xml.querySelectorAll('path').length,
            uses: xml.querySelectorAll('use').length, unresolvedCss: text.includes('var('), embeddedFonts: (text.match(/@font-face/g) ?? []).length }
        }
        setResult({ filename, type: blob.type, bytes: blob.size, width: img.naturalWidth, height: img.naturalHeight, ...vector }); setImage(href)
      }).catch(error => setResult({ filename, error: String(error) }))
    }
    document.addEventListener('click', capture)
    return () => document.removeEventListener('click', capture)
  }, [])
  return <>
    <div style={{ padding: 8, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
      <button className="btn sm" onClick={() => useUI.getState().setModal({ kind: 'share', designId: rayId })}>分享阵图库原稿</button>
      <button className="btn sm" onClick={() => { game.saveDesign(rayId, addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .25 }).doc); resetObservation() }}>修改原稿为单圆</button>
      <button className="btn sm" onClick={() => { game.deleteDesign(rayId); resetObservation() }}>删除原稿</button>
      <button className="btn sm" onClick={() => { const next = !phone; setPhone(next); useDevice.setState({ mobile: next }); document.body.classList.toggle('is-mobile', next) }}>切换手机布局</button>
      <button className="btn sm" onClick={() => setShowImage(v => !v)}>查看导出成品</button>
      <button className="btn sm" onClick={() => setReport(JSON.stringify({ unchanged: serialize(game.state) === before, writesUnchanged: writesBefore === document.documentElement.dataset.memoryWrites }))}>核验状态</button>
    </div>
    <pre data-testid="download-info" style={{ margin: '0 8px', fontSize: 11, whiteSpace: 'pre-wrap' }}>{result && JSON.stringify(result)}</pre>
    <pre data-testid="report">{report}</pre>
    <div style={{ height: 'calc(100vh - 92px)', position: 'relative', width: phone ? 'min(390px, 100%)' : '100%' }}><Album /><TipLayer /></div>
    <Modals />
    {showImage && image && <div style={{ position: 'fixed', inset: 0, zIndex: 1000, background: 'var(--bg-0)', overflow: 'auto', padding: 12 }}>
      <button className="btn" onClick={() => setShowImage(false)}>返回图录</button><img alt="实际导出的法阵作品" src={image} style={{ display: 'block', width: 'min(760px, 100%)', height: 'auto', margin: 'auto' }} />
    </div>}
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
