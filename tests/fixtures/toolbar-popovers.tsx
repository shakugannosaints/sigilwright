import { createRoot } from 'react-dom/client'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { addShape } from '../../src/core/sigil/ops'
import { emptyDoc } from '../../src/core/sigil/types'
import { replaceGame } from '../../src/ui/runtime'
import { useEditorState, useStudio } from '../../src/ui/studio/studioStore'
import { Toolbar } from '../../src/ui/studio/Tools'
import { ActionBar } from '../../src/ui/studio/ActionBar'
import { useEconomicPreview } from '../../src/ui/studio/useEconomicPreview'
import { TipLayer } from '../../src/ui/kit/Tip'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/studio.css'

const game = new Game()
game.state.ward = 6
game.state.research = R.research.all().map(r => r.id)
for (const rule of R.rules.all()) game.state.rules[rule.id] = 'mastered'
game.invalidate(); replaceGame(game)
const doc = addShape(emptyDoc(), 'tri', { cx: 0, cy: 0, R: .6, rot: Math.PI / 2 }).doc
useStudio.getState().set({ doc, selection: [doc.shapes[0].id], trial: undefined })
useUI.setState(s => ({ settings: { ...s.settings, geometrySound: false, guide: false, reduceMotion: true } }))

function Fixture() {
  const st = useEditorState()
  const economic = useEconomicPreview(game, st.doc, st.designId)
  return <main style={{ padding: 24 }}>
    <h1 style={{ fontSize: 20 }}>工具栏菜单跨空隙回归</h1>
    <p>点击图标展开菜单，慢慢移过间隙，再选择选项。点击画布外部或按 Esc 关闭菜单。</p>
    <p role="status">工具 {st.tool} · 星形 {st.starVariant.n}/{st.starVariant.k} · 图元 {st.doc.shapes.length}</p>
    <button className="btn small" onClick={() => st.set({ doc, tool: 'select', selection: [doc.shapes[0].id] })}>重选三角形</button>
    <button className="btn small" onClick={() => {
      const circle = addShape(emptyDoc(), 'circle', { cx: 0, cy: 0, r: .6 }).doc
      st.set({ doc: circle, tool: 'select', selection: [circle.shapes[0].id] })
    }}>测试圆形构造菜单</button>
    <div className="studio-stage" style={{ position: 'relative', height: 430, width: 900, border: '1px solid var(--line)' }}>
      <Toolbar /><ActionBar analysis={game.analyzeDoc(st.doc)} economic={economic} />
      <div style={{ position: 'absolute', left: 400, top: 190, pointerEvents: 'none', color: 'var(--text-2)' }}>画布空白区域</div>
    </div><TipLayer />
  </main>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
