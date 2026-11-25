import { GlossaryText } from '../kit/Tip'
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { R } from '../../core/registry'
import type { GuideCtx, GuideStepDef, GuideTip } from '../../core/guide/types'
import { fmt, fmtQuality } from '../../core/math/format'
import { listSeparator, t, useLocale } from '../../i18n'
import { game, guideSaveKey } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { useStudio } from '../studio/studioStore'
import { Icon } from '../kit/Icon'
import { sfx } from '../audio/sfx'
import { guideFact, hasGuideFact, onGuideFact } from './facts'
import { stagePos, stagesCompleted } from '../../core/guide/stages'
import { designP } from '../../core/economy/game'
import { fmtMul, fmtRate } from '../../core/math/format'
import { useGuideGeometry } from './useGuideGeometry'

function useGuideCtx(view: string): GuideCtx {
  const doc = useStudio(s => s.doc)
  const selection = useStudio(s => s.selection)
  const selfId = useStudio(s => s.designId)
  const trial = useStudio(s => s.trial)
  const geometry = useGuideGeometry(doc, selfId, trial, view)
  const studio = useMemo(() => {
    return {
      shapes: doc.shapes.length,
      ...geometry,
      triSelected: selection.some(id => doc.shapes.find(s => s.id === id)?.prim === 'tri'),
      selection: selection.length,
    }
  }, [doc, selection, geometry])
  return { game, view, studio, fact: hasGuideFact }
}

/** Current step plus the steps that completed since the last evaluation. */
function evaluate(ctx: GuideCtx): { step?: GuideStepDef; index: number; total: number; newly: string[] } {
  const steps = [...R.guide.all()].sort((a, b) => a.order - b.order)
  const done = new Set(game.state.guide.done)
  const newly: string[] = []
  let floor = -1
  for (let i = steps.length - 1; i >= 0; i--) {
    const s = steps[i]
    if (s.milestone && (done.has(s.id) || s.done(ctx))) { floor = i; break }
  }
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i]
    if (done.has(s.id)) continue
    if (i <= floor) { newly.push(s.id); continue }
    if (s.done(ctx)) { newly.push(s.id); continue }
    return { step: s, index: i + 1, total: steps.length, newly }
  }
  return { index: steps.length, total: steps.length, newly }
}

function findAnchor(name: string): HTMLElement | null {
  if (name.startsWith('res-')) {
    const id = CSS.escape(name.slice(4))
    const action = document.querySelector<HTMLElement>(`[data-quick-research="${id}"], .m-sheet.open [data-research="${id}"]`)
    if (action && action.getBoundingClientRect().width > 0) return action
  }
  const all = document.querySelectorAll<HTMLElement>(`[data-guide="${CSS.escape(name)}"]`)
  for (const el of all) {
    if (el.closest('[hidden]')) continue
    const r = el.getBoundingClientRect()
    if (r.width > 0 && r.height > 0) return el
  }
  // Hidden desktop targets point to their expand button; phone drawers to their tab.
  for (const el of all) {
    const collapsed = el.closest('.side-panel-shell[data-collapsed=true]')
    const toggle = collapsed?.querySelector<HTMLElement>('.side-panel-toggle')
    if (toggle) return toggle
    const sheet = el.closest('.m-sheet')
    const page = el.closest('.m-sheet-page')
    if (!sheet || !page) continue
    const idx = [...sheet.querySelectorAll('.m-sheet-page')].indexOf(page)
    const tab = sheet.querySelectorAll<HTMLElement>('.m-sheet-tab')[idx]
    if (tab) return tab
  }
  return null
}

type Rect = { l: number; t: number; w: number; h: number; panel?: string }
type Side = 'top' | 'bottom' | 'left' | 'right'

/** Keep the target actionable even when enlarged copy cannot fit beside it. */
export function placeGuideTip(rect: Rect, size: { w: number; h: number }, viewport: { w: number; h: number; minTop: number }, pref: NonNullable<GuideTip['placement']> = 'bottom') {
  const gap = 12, m = 8
  const { w: vw, h: vh, minTop } = viewport
  if (pref === 'inside') {
    const x = Math.max(m, Math.min(rect.l + (rect.w - size.w) / 2, vw - size.w - m))
    const y = Math.max(minTop, rect.t + gap)
    const maxHeight = Math.max(0, Math.min(rect.t + rect.h, vh) - y - m)
    return { side: pref, x, y, maxHeight, height: Math.min(size.h, maxHeight) }
  }
  const topRoom = Math.max(0, rect.t - gap - minTop)
  const bottomRoom = Math.max(0, vh - m - Math.max(minTop, rect.t + rect.h + gap))
  const fits = (sd: Side) => sd === 'right' ? rect.l + rect.w + gap + size.w <= vw - m
    : sd === 'left' ? rect.l - gap - size.w >= m
      : (sd === 'top' ? topRoom : bottomRoom) >= size.h
  const opposite: Record<Side, Side> = { right: 'left', left: 'right', top: 'bottom', bottom: 'top' }
  const side: Side = ([pref, opposite[pref], 'top', 'bottom'] as Side[]).find(fits)
    ?? (topRoom >= bottomRoom ? 'top' : 'bottom')
  const maxHeight = side === 'top' ? topRoom : side === 'bottom' ? bottomRoom : Math.max(0, vh - m - minTop)
  const height = Math.min(size.h, maxHeight)
  const cx = rect.l + rect.w / 2, cy = rect.t + rect.h / 2
  const x = Math.max(m, Math.min(side === 'right' ? rect.l + rect.w + gap : side === 'left' ? rect.l - gap - size.w : cx - size.w / 2, vw - size.w - m))
  const y = Math.max(minTop, Math.min(side === 'bottom' ? rect.t + rect.h + gap : side === 'top' ? rect.t - gap - height : cy - height / 2, vh - height - m))
  return { side, x, y, maxHeight, height }
}

function useAnchorRect(name: string, avoidNotices: boolean) {
  const [anchor, setAnchor] = useState<{ rect: Rect; noticeBottom: number } | null>(null)
  useEffect(() => {
    let raf = 0
    let last = ''
    const loop = () => {
      const el = findAnchor(name)
      const r = el?.getBoundingClientRect()
      const notices = avoidNotices ? document.querySelector('.toasts')?.getBoundingClientRect() : undefined
      const noticeBottom = notices?.height ? Math.ceil(notices.bottom) + 8 : 0
      const key = r ? `${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.width)},${Math.round(r.height)},${el?.dataset.guidePanel ?? ''},${noticeBottom}` : ''
      if (key !== last) {
        last = key
        setAnchor(r ? { rect: { l: r.left, t: r.top, w: r.width, h: r.height, panel: el?.dataset.guidePanel }, noticeBottom } : null)
      }
      raf = requestAnimationFrame(loop)
    }
    loop()
    return () => cancelAnimationFrame(raf)
  }, [name, avoidNotices])
  return anchor
}

function TipBubble({ tip, ack, onAck, onHide }: { tip: GuideTip; ack: boolean; onAck: () => void; onHide: () => void }) {
  useLocale()
  const inside = tip.placement === 'inside'
  const anchor = useAnchorRect(tip.anchor, inside)
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 280, h: 72 })
  useLayoutEffect(() => {
    const el = box.current
    // Measure the full text, including when the bubble is capped and scrollable.
    // Measuring the capped height would alternate between capped and full layouts.
    const height = el ? el.scrollHeight + el.offsetHeight - el.clientHeight : 0
    if (el && (el.offsetWidth !== size.w || height !== size.h)) setSize({ w: el.offsetWidth, h: height })
  })
  if (!anchor) return null
  const { rect, noticeBottom } = anchor
  const m = 8
  const vw = window.innerWidth
  const vh = window.innerHeight
  // Header and sidebar tips also stay below the goal, including wrapped resource rows.
  const reserved = document.querySelector('.guide-bar')?.getBoundingClientRect()
  const minTop = Math.max(reserved ? reserved.bottom + 8 : m, noticeBottom)
  const { side, x, y, maxHeight, height } = placeGuideTip(rect, size, { w: vw, h: vh, minTop }, tip.placement)
  // Wait for a tall notification stack to recede when there is room for only a fragment.
  const obscured = inside && height < Math.min(size.h, 64)
  const cx = rect.l + rect.w / 2
  const cy = rect.t + rect.h / 2
  const arrow = side === 'left' || side === 'right'
    ? { top: Math.max(14, Math.min(cy - y, height - 14)) }
    : { left: Math.max(14, Math.min(cx - x, size.w - 14)) }
  const pad = 4
  const hTop = Math.max(3, rect.t - pad)
  const hBottom = Math.min(vh - 3, rect.t + rect.h + pad)
  return createPortal(
    <>
      <div className="guide-halo" style={{ left: rect.l - pad, top: hTop, width: rect.w + pad * 2, height: hBottom - hTop }} />
      <div ref={box} className={`guide-tip panel side-${side}`} style={{ left: x, top: y, maxHeight, visibility: obscured ? 'hidden' : undefined, overflowY: height < size.h ? 'auto' : undefined }} role="dialog">
        {!inside && <i className="gt-arrow" style={arrow} />}
        <button className="gt-close" onClick={onHide} aria-label={t('guide.hideTip')}><Icon name="close" size={11} /></button>
        <div className="gt-text"><GlossaryText>{rect.panel ? t('guide.panel.expand', { name: rect.panel }) : t(tip.key, tip.params)}</GlossaryText></div>
        {ack && <div className="gt-foot"><button className="btn sm primary" onClick={onAck}>{t('guide.ack')}</button></div>}
      </div>
    </>,
    document.body,
  )
}

/** Short result card shown when an onboarding stage completes. */
function stageCard(stage: number, nf: Parameters<typeof fmt>[1]) {
  const stageName = t(`guide.stage.${stage}`)
  let bodyKey = `guide.stageDone.${stage}`
  let params: Record<string, string | number> = {}
  if (stage === 1) {
    const id = game.state.designOrder[0]
    const a = id ? game.analysisFor(id) : undefined
    const best = new Map<string, number>()
    for (const k of a?.cores ?? []) for (const m of k.muls) if (m.mul > 1) best.set(m.rule, Math.max(best.get(m.rule) ?? 1, m.mul))
    const rules = [...best].slice(0, 3).map(([r, m]) => `${t(R.rules.get(r)?.nameKey ?? r)} ${fmtMul(m, nf)}`)
    params = { p: a ? fmtQuality(designP(a)) : '0', rules: rules.length ? ` · ${rules.join(listSeparator())}` : '' }
  } else if (stage === 2) {
    params = { rate: fmtRate(game.rate('mana'), nf) }
  } else if (stage === 3) {
    const a0 = game.state.guide.snap?.p3, b0 = game.bestDesignP()
    if (a0 !== undefined && b0 > a0) params = { a: fmtQuality(a0), b: fmtQuality(b0) }
    else bodyKey = 'guide.stageDone.3.plain'
  }
  useUI.getState().toast({ tone: 'gold', titleKey: 'guide.stageDone', bodyKey, params: { stage: stageName, ...params }, ttl: 4000 })
}

export function Guide({deferTip = false}: {deferTip?: boolean}) {
  useLocale()
  useTicker(3)
  useGameChange()
  const [, bump] = useReducer((x: number) => x + 1, 0)
  useEffect(() => onGuideFact(bump), [])
  const view = useUI(s => s.view)
  const modal = useUI(s => s.modal)
  const enabled = useUI(s => s.settings.guide)
  const nf = useUI(s => s.settings.numberFormat)
  const [min, setMin] = useState(() => localStorage.getItem(guideSaveKey()) === '1')
  const [hidden, setHidden] = useState<Set<string>>(() => new Set())
  const ctx = useGuideCtx(view)
  const { step, index, total, newly } = evaluate(ctx)
  const first = useRef(true)

  useEffect(() => {
    if (!newly.length) { first.current = false; return }
    const steps = R.guide.all()
    const finished = stagesCompleted(steps, game.state.guide.done, newly)
    game.state.guide.done.push(...newly)
    if (!first.current && enabled && view !== 'title') {
      if (!step) useUI.getState().toast({ tone: 'gold', titleKey: 'guide.complete', bodyKey: 'guide.complete.body' })
      else {
        sfx('step')
        // One light result card per stage, only for the stage the player just finished.
        const st = finished[finished.length - 1]
        if (st && st < 4) stageCard(st, nf)
      }
    }
    first.current = false
  }, [newly.join('|')])
  // Remember the best design as stage III begins, so its card can show the improvement.
  useEffect(() => {
    if (!step || step.stage !== 3) return
    const snap = (game.state.guide.snap ??= {})
    if (snap.p3 === undefined) snap.p3 = game.bestDesignP()
  }, [step?.id])

  const active = enabled && view !== 'title' && !!step
  const barRef = useRef<HTMLElement | null>(null)
  useLayoutEffect(() => {
    const bar = barRef.current
    if (!active || !bar) return
    const headers = [...document.querySelectorAll<HTMLElement>('.topbar, .resource-bar, .save-health')]
    const update = () => {
      const headerBottom = Math.max(0, ...headers.map(header => header.getBoundingClientRect().bottom))
      const rect = bar.getBoundingClientRect()
      // Use the settled layout position, independent of entrance transforms and
      // the deferred layout after changing the header offset in this observer.
      const top = headerBottom + (getComputedStyle(bar).position === 'fixed' ? 10 : 0)
      document.body.style.setProperty('--guide-bar-bottom', `${top + rect.height}px`)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(bar)
    for (const header of headers) observer.observe(header)
    return () => {
      observer.disconnect()
      document.body.style.removeProperty('--guide-bar-bottom')
    }
  }, [active, min, step?.id])
  useEffect(() => {
    document.body.classList.toggle('has-goal', active)
    return () => document.body.classList.remove('has-goal')
  }, [active])
  // Reveal the requested research once on entry or step change, including when
  // opening the stage plan has pushed its card below the scroll viewport.
  useEffect(() => {
    if (!active || view !== 'codex' || step?.view !== 'codex') return
    const anchor = step.tip?.(ctx)?.anchor
    if (anchor?.startsWith('res-')) useUI.setState({ codexFocus: anchor.slice(4), codexFocusPassive: true })
  }, [active, view, step?.id])
  if (!active || !step) return null

  const setMinP = (v: boolean) => { setMin(v); localStorage.setItem(guideSaveKey(), v ? '1' : '0'); sfx('tap') }
  const elsewhere = !!step.view && step.view !== view
  const tip: GuideTip | null = elsewhere
    ? { anchor: `nav-${step.view}`, key: 'guide.go', params: { view: t(`nav.${step.view}`) }, placement: 'bottom' }
    : step.tip?.(ctx) ?? null
  const showTip = !!tip && !deferTip && !modal && !min && !hidden.has(step.id)
  const prog = step.progress?.(ctx) ?? null
  const pos = stagePos(R.guide.all(), step.id)
  const ratio = prog ? Math.max(0, Math.min(1, prog.cur / Math.max(1e-9, prog.max))) : 0

  return (
    <>
      {min ? (
        <button ref={node => { barRef.current = node }} className="guide-bar min panel" onClick={() => setMinP(false)}>
          <Icon name="goal" size={14} /><span className="mono">{pos ? `${t(`guide.stage.${pos.stage}`).split(' ')[0]} ${pos.index}/${pos.total}` : `${index}/${total}`}</span>
        </button>
      ) : (
        <div ref={node => { barRef.current = node }} className="guide-bar panel" key={step.id}>
          <Icon name="goal" size={15} className="gb-mark" />
          {pos ? <span className="gb-count"><span className="gb-stage">{t(`guide.stage.${pos.stage}`)}</span><span className="mono"> · {pos.index}/{pos.total}</span></span>
            : <span className="gb-count mono">{index}/{total}</span>}
          <span className="gb-goal"><GlossaryText>{t(step.goalKey, step.goalParams?.(ctx))}</GlossaryText></span>
          {prog && <span className="gb-prog mono">{fmt(Math.min(prog.cur, prog.max), nf)} / {fmt(prog.max, nf)}</span>}
          <span className="gb-actions">
            {hidden.has(step.id) && tip && (
              <button className="gb-btn" onClick={() => setHidden(h => { const n = new Set(h); n.delete(step.id); return n })} aria-label={t('guide.showTip')}><Icon name="eye" size={14} /></button>
            )}
            <button className="gb-btn" onClick={() => setMinP(true)} aria-label={t('guide.collapse')}><Icon name="chevronUp" size={14} /></button>
          </span>
          {prog && <i className="gb-line" style={{ transform: `scaleX(${ratio})` }} />}
        </div>
      )}
      {showTip && tip && (
        <TipBubble key={`${step.id}:${tip.anchor}:${tip.key}`} tip={tip} ack={!!(tip.ack ?? step.ack) && !elsewhere}
          onAck={() => { guideFact(`ack:${step.id}`); sfx('tap') }}
          onHide={() => setHidden(h => new Set(h).add(step.id))} />
      )}
    </>
  )
}
