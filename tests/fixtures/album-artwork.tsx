import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/content'
import { serialize } from '../../src/core/save/save'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { Album } from '../../src/ui/album/Album'
import { albumArtwork, renderAlbumArtwork } from '../../src/ui/album/artwork'
import { thumbBitmap } from '../../src/ui/sigil/bitmap'
import { SIGIL_COLOR_TOKENS } from '../../src/ui/sigil/appearance'
import { useDevice } from '../../src/ui/kit/device'
import { TipLayer } from '../../src/ui/kit/Tip'
import { useUI } from '../../src/ui/store'
import { nestedPattern } from './nested-pattern'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

const { g, id } = nestedPattern(2, true)
if (new URLSearchParams(location.search).has('fallback-dialog')) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { value: undefined, configurable: true })
game.state = g.state; game.invalidate()
let rays = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2 }).doc
rays = addShape(rays, 'tri', { cx: 0, cy: 0, R: .8, rot: Math.PI / 2 + Math.PI / 3 }).doc
for (const r of [.25, .5, .82]) rays = addShape(rays, 'circle', { cx: 0, cy: 0, r }).doc
for (let i = 0; i < 12; i++) {
  const a = i * Math.PI / 6
  rays = addShape(rays, 'ray', { x: .62 * Math.cos(a), y: .62 * Math.sin(a), a }).doc
}
const rayId = game.createDesign('十二光芒', rays)
const nested = game.state.designs[id].doc
const ins = { ...rays, ins: { text: 'LUMEN AETERNA', layout: 'ring' as const, offset: .08, size: 1.3 } }
game.state.album = [
  { id: 'a1', did: rayId, name: '十二光芒', doc: rays, P: 123456789, at: 12000, sig: [], named: [], slot: 0, stage: 3 },
  { id: 'a2', did: id, name: '三重星环', doc: nested, P: 9876543210, at: 36000, sig: [], named: [], slot: 1, stage: 3 },
  { id: 'a3', did: rayId, name: '永恒之光', doc: ins, P: 123456789, at: 72000, sig: [], named: [], slot: 2, stage: 3 },
]
useUI.setState(s => ({ view: 'album', modal: null, settings: { ...s.settings, music: 0, sfx: 0, reduceMotion: true, layout: 'desktop' } }))
// The game's ordinary precision getter settles its historical best on first use.
// Establish that normal UI context before checking that artwork is observational.
game.ctx()
const before = serialize(game.state), writesBefore = document.documentElement.dataset.memoryWrites
const colors = () => {
  const css = getComputedStyle(document.documentElement)
  return new Map([...SIGIL_COLOR_TOKENS, '--bg-0'].map(k => [k, css.getPropertyValue(k).trim()]))
}
function Fixture() {
  const [phone, setPhone] = useState(false), [preview, setPreview] = useState(false), [report, setReport] = useState('')
  const [download, setDownload] = useState<{ filename: string; type: string; width: number; height: number; bytes: number; href: string }>()
  const comparison = useRef<(HTMLCanvasElement | null)[]>([])
  const [quality, setQuality] = useState('')
  useEffect(() => {
    const click = (event: MouseEvent) => {
      const link = (event.target as Element).closest<HTMLAnchorElement>('a[download]')
      if (!link) return
      const filename = link.download
      document.documentElement.dataset.downloadCount = String(Number(document.documentElement.dataset.downloadCount ?? 0) + 1)
      void fetch(link.href).then(async response => {
        const blob = await response.blob(), image = await createImageBitmap(blob)
        const href = await new Promise<string>(resolve => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.readAsDataURL(blob) })
        setDownload({ filename, type: blob.type, width: image.width, height: image.height, bytes: blob.size, href }); image.close()
      })
    }
    document.addEventListener('click', click)
    return () => document.removeEventListener('click', click)
  }, [])
  const compare = async () => {
    setQuality('绘制中')
    const old = await thumbBitmap({ doc: nested, size: 120 }, key => game.state.designs[key]?.doc, colors())
    const art = albumArtwork(nested, key => game.state.designs[key]?.doc)
    const start = performance.now(), fresh = await renderAlbumArtwork(art, 640, colors())
    for (const [i, b] of [old, fresh].entries()) {
      const image = new Image(); image.src = b.href; await image.decode()
      const ctx = comparison.current[i]!.getContext('2d')!
      ctx.clearRect(0, 0, 640, 640); ctx.drawImage(image, 0, 0, 640, 640)
    }
    setQuality(JSON.stringify({ oldPixels: old.pixels, freshPixels: fresh.pixels, ms: Math.round(performance.now() - start), radius: art.frame.radius }))
  }
  return <>
    <div style={{ padding: '10px 16px', display: 'flex', gap: 12, alignItems: 'center' }}>
      <button className="btn sm" onClick={() => { const next = !phone; setPhone(next); useDevice.setState({ mobile: next }); document.body.classList.toggle('is-mobile', next) }}>{phone ? '桌面布局' : '手机布局'}</button>
      <button className="btn sm" onClick={() => setPreview(!preview)}>下载图片预览</button>
      <button className="btn sm" onClick={() => setReport(JSON.stringify({ unchanged: serialize(game.state) === before,
        changes: Object.keys(JSON.parse(before)).filter(key => JSON.stringify(JSON.parse(before)[key]) !== JSON.stringify(JSON.parse(serialize(game.state))[key])),
        writesUnchanged: document.documentElement.dataset.memoryWrites === writesBefore, workers: document.documentElement.dataset.artWorkers,
        drawings: [...document.querySelectorAll('.al-art')].map(el => ({ pixels: el.getAttribute('data-art-pixels'), status: el.getAttribute('data-art-status') })) }))}>核验状态</button>
      <button className="btn sm" onClick={() => void compare()}>画质对照</button>
      <span data-testid="download-info">{download && JSON.stringify({ ...download, href: undefined })}</span>
    </div>
    <div className="fixture-album" style={{ position: 'relative', height: phone ? 'calc(100vh - 44px)' : 'calc(100vh - 100px)', width: phone ? 390 : '100%' }}><Album /><TipLayer /></div>
    <pre data-testid="report" style={{ whiteSpace: 'pre-wrap' }}>{report}</pre>
    {preview && download && <img id="downloaded-image" src={download.href} alt="实际下载的高清快照" style={{ display: 'block', width: 'min(960px,100%)', margin: 'auto' }} />}
    <section hidden={!quality} style={{ position: 'fixed', inset: '44px 0 0', padding: 20, zIndex: 800, background: 'var(--bg-0)', overflow: 'auto' }}>
      <button className="btn sm" onClick={() => setQuality('')}>返回图录</button><pre data-testid="quality">{quality}</pre><div style={{ display: 'flex', gap: 16 }}>
      {['旧缩略图放大', '新快照原始曲线绘制'].map((title, i) => <div key={title}><p>{title}</p><canvas ref={el => { comparison.current[i] = el }} width={640} height={640} style={{ width: 480, height: 480 }} /></div>)}
    </div></section>
  </>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
