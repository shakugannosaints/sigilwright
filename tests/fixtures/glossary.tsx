import { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { GlossaryText, Help, Tip, TipBody, TipLayer, useTipStore } from '../../src/ui/kit/Tip'
import { t } from '../../src/i18n'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/materials.css'

// No game runtime or storage: this fixture exercises production tooltip components in isolation.
function Fixture() {
  const trigger = useRef<HTMLSpanElement>(null)
  const [mobile, setMobile] = useState(new URLSearchParams(location.search).has('mobile'))
  const [crossing, setCrossing] = useState('')
  const [chainResult, setChainResult] = useState('')
  const { active, pinned } = useTipStore()
  useEffect(() => {
    document.documentElement.classList.toggle('is-mobile', mobile)
  }, [mobile])
  useEffect(() => {
    // A real narrow iframe viewport validates clipping; the public help control opens its long prose.
    if (new URLSearchParams(location.search).has('long')) document.querySelector<HTMLElement>('[aria-label="长说明 · ?"]')?.click()
  }, [])
  useEffect(() => {
    if (parent === window) return
    const report = () => {
      const tip = document.querySelector('.tip'), body = tip?.querySelector('.tip-content')
      parent.postMessage({ type: 'glossary-layout', viewport: { width: innerWidth, height: innerHeight },
        tip: tip?.getBoundingClientRect().toJSON(), body: body ? { client: body.clientHeight, scroll: body.scrollHeight } : null,
        pin: tip?.querySelector('.tip-pin')?.getBoundingClientRect().toJSON() }, '*')
    }
    const frame = requestAnimationFrame(report)
    const settled = (event: AnimationEvent) => { if (event.animationName === 'tip-in') report() }
    document.addEventListener('animationend', settled)
    return () => { cancelAnimationFrame(frame); document.removeEventListener('animationend', settled) }
  }, [active, pinned])
  const event = (type: 'pointerover' | 'pointerout', pointerType = 'mouse') => {
    const r = trigger.current!.getBoundingClientRect()
    trigger.current!.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType, clientX: r.right, clientY: r.bottom, relatedTarget: document.body }))
  }
  const slowCrossing = async () => {
    useTipStore.getState().clear()
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
    const source = trigger.current!, r = source.getBoundingClientRect()
    event('pointerover'); await pause(500)
    const initial = document.querySelector<HTMLElement>('.tip')?.getBoundingClientRect()
    if (!initial) { setCrossing('浮窗未出现'); return }
    source.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: r.right - 3, clientY: r.bottom - 3 }))
    await pause(80)
    const moved = document.querySelector('.tip')!.getBoundingClientRect()
    const still = initial.x === moved.x && initial.y === moved.y
    event('pointerout')
    const button = document.querySelector<HTMLElement>('.tip-pin')!, target = button.getBoundingClientRect()
    const x = target.x + target.width / 2, y = target.y + target.height / 2
    for (let i = 1; i <= 16; i++) {
      document.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerType: 'mouse', clientX: r.right + (x - r.right) * i / 16, clientY: r.bottom + (y - r.bottom) * i / 16 }))
      await pause(80)
    }
    const survived = !!document.querySelector('.tip-pin')
    if (survived) button.click()
    setCrossing(JSON.stringify({ still, survived, pinned: useTipStore.getState().pinned.length, crossingMs: 1280 }))
  }
  const linkedCrossing = async () => {
    useTipStore.getState().clear()
    const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))
    const emit = (el: EventTarget, type: string, x: number, y: number) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: 'mouse', clientX: x, clientY: y, relatedTarget: document.body }))
    const move = (el: Element) => { const r = el.getBoundingClientRect(); emit(el, 'pointermove', r.left + 3, r.top + 3) }
    event('pointerover'); event('pointerout'); await pause(400)
    const quickPass = document.querySelectorAll('.tip').length === 0
    event('pointerover'); await pause(400)
    const root = document.querySelector<HTMLElement>('.tip')!
    const first = root.querySelector<HTMLElement>('.glossary-term')!
    move(root)
    const r = first.getBoundingClientRect()
    emit(first, 'pointerover', r.left + 2, r.top + 2); await pause(400)
    const child = document.querySelectorAll<HTMLElement>('.tip')[1]
    const twoLevels = document.querySelectorAll('.tip').length === 2
    if (!child) { setChainResult(JSON.stringify({ quickPass, twoLevels })); return }
    emit(first, 'pointerout', r.right, r.bottom)
    move(child); await pause(700)
    const retained = document.querySelectorAll('.tip').length === 2
    const second = child.querySelector<HTMLElement>('.glossary-term')!
    const r2 = second.getBoundingClientRect()
    emit(second, 'pointerover', r2.left + 2, r2.top + 2); await pause(400)
    const third = document.querySelectorAll<HTMLElement>('.tip')[2]
    const threeLevels = !!third
    if (third) { emit(second, 'pointerout', r2.right, r2.bottom); move(third); move(child); await pause(50) }
    const returnedOneLevel = document.querySelectorAll('.tip').length === 2
    move(root); await pause(50)
    const returnedRoot = document.querySelectorAll('.tip').length === 1
    emit(document, 'pointermove', innerWidth - 2, innerHeight - 2); await pause(400)
    const allClosed = document.querySelectorAll('.tip').length === 0
    setChainResult(JSON.stringify({ quickPass, twoLevels, retained, threeLevels, returnedOneLevel, returnedRoot, allClosed }))
  }
  return <>
    <style>{`html, body { height: auto; overflow: auto; } main { margin: 30px; max-width: 720px; } .fixture-controls { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; } .fixture-prose { font-size: 15px; line-height: 2.2; } .fixture-trigger { display: inline-block; padding: 10px; border: 1px solid var(--line-2); }`}</style>
    <main>
      <h1>名词解释与固定浮窗回归</h1>
      <p className="fixture-prose"><GlossaryText>重铸获得星尘。生成阵的几何品质 P 取决于阵核和阵律；增幅阵由增幅倍率和吞吐量决定品质。</GlossaryText></p>
      <div className="fixture-controls">
        <Help title="重铸说明">{t('reforge.help')}</Help>
        <Help title="长说明">{Array.from({ length: 18 }, (_, i) => <p key={i}>{t('ascend.help')}</p>)}</Help>
        <button className="btn" onClick={() => event('pointerover')}>模拟鼠标悬停</button>
        <button className="btn" onClick={() => event('pointerout')}>模拟鼠标离开</button>
        <button className="btn" onClick={() => void slowCrossing()}>慢速移入并固定</button>
        <button className="btn" onClick={() => void linkedCrossing()}>解释链回归</button>
        <button className="btn" onClick={() => event('pointerover', 'touch')}>模拟触摸进入</button>
        <button className="btn" onClick={() => { useTipStore.getState().clear(); setMobile(v => !v); document.documentElement.classList.toggle('is-mobile', !mobile) }}>{mobile ? '切换桌面样式' : '切换手机样式'}</button>
        <button className="btn" onClick={() => useTipStore.getState().clear()}>清空浮窗</button>
      </div>
      <Tip content={<TipBody title="悬停说明" body="共鸣系数提高生成阵产出，玄质使用自己的倍率。" />}><span ref={trigger} className="fixture-trigger" tabIndex={0}>悬停测试入口</span></Tip>
      <p data-testid="tip-status">临时浮窗：{active ? 1 : 0}；固定浮窗：{pinned.length}</p>
      <p data-testid="crossing-status">{crossing}</p>
      <p data-testid="chain-status">{chainResult}</p>
      <p>当前布局：{mobile ? '手机' : '桌面'}。长说明正文可滚动，固定与关闭按钮保持可见。</p>
    </main>
    <TipLayer />
  </>
}
createRoot(document.getElementById('root')!).render(<Fixture />)
