import { createRoot } from 'react-dom/client'
import { memo, Profiler, useEffect, useState } from 'react'
import { R } from '../../src/core/registry'
import { addShape, moveShapes } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { game } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useEditorState, useStudio } from '../../src/ui/studio/studioStore'
import { Studio } from '../../src/ui/studio/Studio'
import { TipLayer } from '../../src/ui/kit/Tip'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'

const counts = { commits: 0, mounts: 0, editorRenders: 0, contexts: 0, analyses: 0, curves: 0, jobs: 0, paintJobs: 0, paintCancels: 0, errors: 0, canvasReplaced: 0, panelReplaced: 0 }
const analyze = game.analyzeDoc.bind(game), curve = game.curveQuality.bind(game)
const context = game.ctx.bind(game)
game.ctx = () => { counts.contexts++; return context() }
game.analyzeDoc = (...args) => { counts.analyses++; return analyze(...args) }
game.curveQuality = (...args) => { counts.curves++; return curve(...args) }
const post = Worker.prototype.postMessage
Worker.prototype.postMessage = function (message: unknown, options?: Transferable[] | StructuredSerializeOptions) {
  counts.jobs++
  const kind = (message as { kind?: string })?.kind
  if (kind === 'render') counts.paintJobs++
  if (kind === 'cancel') counts.paintCancels++
  const send = post.bind(this)
  if (Array.isArray(options)) send(message, options)
  else send(message, options)
}
window.addEventListener('error', () => { counts.errors++ })
game.state.ward = 6
game.state.research = R.research.all().map(r => r.id)
for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
game.invalidate()
useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: true, geometrySound: false, guide: false } }))
let doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .7, rot: Math.PI / 2 }).doc
doc = addShape(doc, 'circle', { cx: 0, cy: 0, r: .7 }).doc
const id = game.createDesign('悬停诊断', doc)
useStudio.getState().load(id)
useUI.setState({ studioDesign: id, studioResume: true })
let large = doc
for (let i = 0; i < 96; i++) large = addShape(large, 'segment', { x1: -.9, y1: -.95 + i * .02, x2: -.88, y2: -.95 + i * .02 }, { guide: true }).doc

const EditorProbe = memo(function EditorProbe() {
  const editor = useEditorState()
  counts.editorRenders++
  return <span data-testid="editor-state" data-tool={editor.tool} data-shapes={editor.doc.shapes.length} data-undo={editor.undo.length} hidden>{editor.name}</span>
})

function Probe() {
  const [text, setText] = useState('')
  useEffect(() => {
    let canvas: Element | null = null, panel: Element | null = null
    const timer = setInterval(() => {
      const c = document.querySelector('.studio-canvas'), p = document.querySelector('.studio-analysis')
      if (canvas && c !== canvas) counts.canvasReplaced++
      if (panel && p !== panel) counts.panelReplaced++
      canvas = c; panel = p
      setText(JSON.stringify({ ...counts, focus: useStudio.getState().focusRule, pending: p?.getAttribute('aria-busy'), origin: performance.timeOrigin }))
    }, 200)
    return () => clearInterval(timer)
  }, [])
  return <header style={{ padding: 8, height: 72, flexShrink: 0 }}>
    <button className="btn sm" onClick={() => useStudio.getState().live(doc)}>普通法阵</button>
    <button className="btn sm" onClick={() => useStudio.getState().live(large)}>后台解析法阵</button>
    <button className="btn sm" onClick={() => {
      const s = useStudio.getState()
      s.commit(moveShapes(s.doc, [s.doc.shapes[0].id], { x: .05, y: 0 }), [s.doc.shapes[0].id])
    }}>移动阵核</button>
    <EditorProbe />
    <output data-testid="hover-counts">{text}</output>
  </header>
}
createRoot(document.getElementById('root')!).render(<main style={{ display: 'flex', flexDirection: 'column', height: '100vh' }}>
  <Probe /><div style={{ position: 'relative', flex: 1, minHeight: 0 }}><Profiler id="studio" onRender={(_id, phase) => { counts.commits++; if (phase === 'mount') counts.mounts++ }}><Studio /></Profiler></div><TipLayer />
</main>)
