import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc, FUSED_ELEMENTS, FUSIONS, type SigilDoc } from '../../src/core/sigil/types'
import { colorAffinity, paintInterval, pigmentColor } from '../../src/core/ink/pigment'
import { INK_IDS, type InkId } from '../../src/core/ink/types'
import { albumArtwork, renderAlbumArtwork } from '../../src/ui/album/artwork'
import { SIGIL_COLOR_TOKENS } from '../../src/ui/sigil/appearance'
import { App } from '../../src/ui/App'
import { ResGlyph } from '../../src/ui/shell/TopBar'
import { t, useLocale } from '../../src/i18n'
import { game, initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { useStudio } from '../../src/ui/studio/studioStore'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

// Paid saves and the real production Worker, with memory-only persistence.
await initializeSaves()
const g = new Game()
g.state.flags.started = 1; g.state.flags.ending = 1; g.state.ward = 6
g.state.research = R.research.all().filter(r => !r.disabled && r.branch !== 'ink').map(r => r.id)
for (const r of R.research.all()) if (g.hasResearch(r.id) && (r.levels ?? 1) > 1) g.state.researchLv[r.id] = r.levels!
for (const r of R.rules.all()) g.state.rules[r.id] = 'mastered'
g.invalidate()
const triangle = () => addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: 0 }).doc
const loop = g.createDesign('回环', triangle())
g.saveDesign(loop, addShape(triangle(), 'sub', { did: +loop.slice(1), cx: -.25, cy: .1, r: .35, rot: 0 }).doc)
if (!g.state.inkWorld) throw new Error('Ink fixture did not enter ℵ₀')
for (const id of Object.keys(g.state.res)) g.state.res[id] = new Decimal('1e500')
for (const id of ['foundation', 'fire', 'earth', 'water', 'wind', 'mixer', 'similar', 'opposite'])
  if (!g.research(`r.ink.${id}`)) throw new Error(`Ink fixture research failed: ${id}`)
const red = { ...triangle(), shapes: triangle().shapes.map(s => paintInterval(s, .1, .3, { fire: 2 })) }
const child = g.createDesign('彩墨子阵', red)
let mixed = addShape(emptyDoc(), 'tri', { cx: -.35, cy: 0, R: .45, rot: 0 }).doc
mixed = addShape(mixed, 'square', { cx: .45, cy: .15, R: .3, rot: 0 }).doc
mixed = { ...mixed, shapes: mixed.shapes.map((s, i) => paintInterval(s, .1, .4, i ? { water: 3 } : { fire: 2 })) }
const local = g.createDesign('双核彩墨阵', mixed)
function parent(opposite: boolean): SigilDoc {
  const doc = addShape(addShape(emptyDoc(), 'sub', { did: +child.slice(1), cx: 0, cy: 0, r: .4, rot: 0, inkPhase: opposite ? 1 : 0 }).doc,
    'circle', { cx: 0, cy: 0, r: .4 }).doc
  return { ...doc, shapes: doc.shapes.map(s => s.prim === 'circle' ? paintInterval(s, 0, 1, opposite ? { water: 4 } : { fire: 4 }) : s) }
}
const same = g.createDesign('同相母阵', parent(false)), opposite = g.createDesign('反相母阵', parent(true)), plain = g.createDesign('无色阵', triangle())
let ampDoc = emptyDoc()
for (const r of [.3, .5, .7]) ampDoc = addShape(ampDoc, 'circle', { cx: 0, cy: 0, r }).doc
const plainAmp = g.createDesign('无色增幅阵', ampDoc)
const colorAmp = g.createDesign('炎墨增幅阵', { ...ampDoc, shapes: ampDoc.shapes.map(s => paintInterval(s, .1, .6, { fire: 10 })) })
const ampQA = new URLSearchParams(location.search).has('amplifier')
if (ampQA) {
  delete g.state.flags['ink.entryPending']
  g.state.research.push('r.amplifier'); g.state.upgrades['u.slots'] = 5; g.invalidate()
  const source = g.addNode('sigil', 0, 0, plain), amp = g.addNode('sigil', 350, 0, colorAmp)
  if (!source || !amp || !g.connect(source, 'fire', amp, 'in')) throw new Error('Amplifier fixture wiring failed')
}
const appearance = new URLSearchParams(location.search).has('appearance'), appearanceDesigns: Record<string, string> = {}
const paletteQA = new URLSearchParams(location.search).has('palette')
const mixerId = paletteQA ? g.addNode('ink-mixer', 0, 0) : null
if (appearance) {
  const palette = (inks: InkId[]) => {
    let doc = emptyDoc()
    for (const [i, id] of inks.entries()) {
      const cx = i % 2 ? .4 : -.4, cy = i < 2 ? .4 : -.4
      doc = addShape(doc, 'circle', { cx, cy, r: .28 }).doc
      doc = addShape(doc, 'tri', { cx, cy, R: .22, rot: Math.PI / 2 }).doc
      doc = { ...doc, shapes: doc.shapes.map((s, j) => j >= i * 2 ? paintInterval(s, .1, .8, { [id]: 2 }) : s) }
    }
    return doc
  }
  appearanceDesigns.基础四色 = g.createDesign('基础四色', palette(['fire', 'earth', 'water', 'wind']))
  appearanceDesigns.混合四色 = g.createDesign('混合四色', palette(['steam', 'magma', 'thunder', 'dust']))
  let dense = emptyDoc()
  for (let i = 0; i < 24; i++) dense = addShape(dense, 'circle', { cx: 0, cy: 0, r: .18 + i * .023 }).doc
  dense = { ...dense, shapes: dense.shapes.map((s, i) => paintInterval(s, .08, .9, { [INK_IDS[i % INK_IDS.length]]: 2 })) }
  const denseId = g.createDesign('密集彩墨', dense)
  appearanceDesigns.密集彩墨 = denseId
  let nested = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .9 }).doc
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6
    nested = addShape(nested, 'sub', { did: +denseId.slice(1), cx: .56 * Math.cos(a), cy: .56 * Math.sin(a), r: .13, rot: a }).doc
  }
  appearanceDesigns.密集子阵 = g.createDesign('密集彩墨子阵', nested)
}
replaceGame(g)
useUI.setState(s => ({ modal: null, settings: { ...s.settings, music: 0, sfx: 0, guide: false, geometrySound: false, perf: 'saver', promptKindChange: false } }))
const load = (id: string) => { game.state.studioDraft = undefined; useUI.getState().openStudio(id); useStudio.setState({ solveEnabled: true }) }
load(ampQA ? colorAmp : appearance ? appearanceDesigns.基础四色 : local)
Object.assign(window, { inkAnalysisFixture: { ui: useUI, studio: useStudio, load, ids: { colorAmp, plainAmp }, get game() { return game } } })
function Controls() {
  useLocale()
  const [report, setReport] = useState('')
  const [exported, setExported] = useState<{ href: string; before?: string; after?: string }>()
  const exportDrawing = async () => {
    const st = useStudio.getState(), art = albumArtwork(st.doc, id => game.state.designs[id]?.doc)
    const css = getComputedStyle(document.documentElement), colors = new Map(SIGIL_COLOR_TOKENS.map(k => [k, css.getPropertyValue(k).trim()]))
    const before = game.economicForDoc(st.doc, st.designId)?.total.toString()
    const bitmap = await renderAlbumArtwork(art, 768, colors)
    setExported({ href: bitmap.href, before, after: game.economicForDoc(st.doc, st.designId)?.total.toString() })
  }
  useEffect(() => {
    const update = () => {
      const st = useStudio.getState(), detail = game.inspectEconomicDoc(st.doc, st.designId)
      setReport(JSON.stringify({ design: st.name, ink: detail?.inspection.nodes.map(n => n.ink ?? []),
        total: detail?.economy.total.toString(), focus: st.focusShapes, ready: st.solveReady }))
    }
    update(); const timer = setInterval(update, 250); return () => clearInterval(timer)
  }, [])
  return <><div className="fixture-buttons">
    {Object.entries({ 彩墨阵: local, 同相母阵: same, 反相母阵: opposite, 无色阵: plain, 炎墨增幅阵: colorAmp, 无色增幅阵: plainAmp }).map(([name, id]) =>
      <button key={id} className="btn sm" onClick={() => load(id)}>{name}</button>)}
    {Object.entries(appearanceDesigns).map(([name, id]) => <button key={id} className="btn sm" onClick={() => { setExported(undefined); load(id) }}>{name}</button>)}
    {appearance && <button className="btn sm" onClick={() => void exportDrawing()}>生成PNG预览</button>}
    {paletteQA && <button className="btn sm" onClick={() => useUI.getState().setView('blueprint')}>混合器预览</button>}
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ locale: useUI.getState().settings.locale === 'zh-CN' ? 'en-US' : 'zh-CN' })}>切换语言</button>
    <button className="btn sm" onClick={() => useUI.getState().setSettings({ fontScale: useUI.getState().settings.fontScale === 1 ? 1.5 : 1 })}>切换大字体</button>
  </div><output data-testid="ink-analysis-state">{report}</output>
    {paletteQA && <div className="palette-checks" data-mixer-id={mixerId}>
      {FUSED_ELEMENTS.map(id => {
        const [a, b] = FUSIONS[id], mix = { [a]: 1, [b]: 1 }
        return <div className="palette-check" key={id} data-element={id} data-palette={JSON.stringify({
          element: R.resources.must(id).color, ink: R.resources.must(`ink.${id}`).color,
          mixed: pigmentColor(mix), affinity: colorAffinity(mix, id),
        })}>
          <span className="palette-element"><ResGlyph id={id} size={16} />{t(`res.${id}`)}</span>
          <span className="palette-inputs"><ResGlyph id={a} size={13} />＋<ResGlyph id={b} size={13} /></span>
          <span className="palette-ink"><ResGlyph id={`ink.${id}`} size={16} />{t(`res.ink.${id}`)}</span>
          <span className="palette-css" style={{ color: `var(--${id})` }}>━━</span>
        </div>
      })}
    </div>}
    {exported && <div style={{ position: 'fixed', inset: '60px auto auto 10px', zIndex: 950, background: 'var(--bg-0)', padding: 10, maxWidth: 'calc(100vw - 20px)' }}>
      <button className="btn sm" onClick={() => setExported(undefined)}>关闭PNG预览</button>
      <output data-testid="ink-export-state">{JSON.stringify({ before: exported.before, after: exported.after })}</output>
      <img data-testid="ink-export-image" alt="实际PNG彩墨绘制" src={exported.href} style={{ display: 'block', width: 'min(512px, calc(100vw - 40px))', height: 'auto' }} />
    </div>}
  </>
}
const controls = createRoot(document.getElementById('fixture-controls')!), app = createRoot(document.getElementById('root')!)
controls.render(<Controls />); app.render(<App />)
const style = document.createElement('style')
style.textContent = 'body{height:100dvh;display:flex;flex-direction:column}#root{min-height:0;flex:1}.app-root{position:relative;inset:auto;height:100%}#fixture-controls{padding:4px 8px;flex-shrink:0;background:var(--ink)}.fixture-buttons{display:flex;gap:6px;overflow-x:auto}.fixture-buttons>.btn{flex:none;font-size:.625rem}[data-testid="ink-analysis-state"]{display:block;font:10px monospace;white-space:nowrap;overflow:hidden}'
document.head.append(style)
if (paletteQA) style.textContent += '.palette-checks{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:4px;padding:5px 0}.palette-check{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:6px;font-size:.65rem;border:1px solid var(--line);padding:5px}.palette-check>span{display:flex;align-items:center;gap:3px;min-width:0}.palette-inputs{margin:auto}.palette-css{font-size:.7rem}@media(max-width:640px){.palette-checks{grid-template-columns:repeat(2,minmax(0,1fr))}.palette-check{gap:3px}}'
if (import.meta.hot) import.meta.hot.dispose(() => { controls.unmount(); app.unmount(); style.remove() })
