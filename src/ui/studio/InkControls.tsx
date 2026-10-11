import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { game } from '../runtime'
import { R } from '../../core/registry'
import { useGameChange, useTicker, useUI } from '../store'
import { useStudio } from './studioStore'
import { t, useLocale } from '../../i18n'
import { Icon } from '../kit/Icon'
import { Help } from '../kit/Tip'
import { ResGlyph } from '../shell/TopBar'
import { INK_IDS, inkResource, inkTotal, type InkId } from '../../core/ink/types'
import { inkCoverage, inkUnlocked } from '../../core/ink/progression'
import { paintInterval, pigmentTotals } from '../../core/ink/pigment'
import { shapePaths } from '../../core/ink/paths'
import { fmt } from '../../core/math/format'
import { useDismiss } from '../kit/useDismiss'
import './ink.css'

export function InkControls() {
  useLocale(); useGameChange(); useTicker(2)
  const st = useStudio(), [open, setOpen] = useState(false), [color, setColor] = useState<InkId>('fire'), [amount, setAmount] = useState('1')
  const [from, setFrom] = useState(0), [to, setTo] = useState(100), [selectedOnly, setSelectedOnly] = useState(false)
  const dis = useDismiss(open, () => setOpen(false), null, true), panel = useRef<HTMLElement>(null)
  const nf = useUI(s => s.settings.numberFormat)
  const trial = st.trial ? R.trials.get(st.trial)?.processing : undefined
  const coverage = trial?.ink.coverage ?? inkCoverage(game)
  const colors = INK_IDS.filter(id => inkUnlocked(game, id)), colorKey = colors.join('|')
  useEffect(() => {
    if (!inkUnlocked(game, color)) {
      const available = colors[0]
      if (available) setColor(available)
    }
  }, [color, colorKey])
  useLayoutEffect(() => {
    if (!open || !panel.current || !dis.ref.current) return
    const popup = panel.current, anchor = dis.ref.current
    const update = () => {
      const scale = popup.getBoundingClientRect().width / (popup.offsetWidth || 1) || 1
      const fontScale = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16
      const rect = anchor.getBoundingClientRect(), width = Math.min(310 * fontScale * scale, window.innerWidth - 24)
      const bottom = document.querySelector('.m-nav')?.getBoundingClientRect().top ?? window.innerHeight
      const top = Math.min(rect.bottom + 6, bottom - 100)
      popup.style.left = `${Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)) / scale}px`
      popup.style.top = `${top / scale}px`
      popup.style.width = `${width / scale}px`
      popup.style.maxHeight = `${Math.max(60, bottom - top - 12) / scale}px`
    }
    update()
    const observer = new ResizeObserver(update)
    for (const el of [anchor, popup, ...document.querySelectorAll('.topbar, .resource-bar, .save-health, .studio-top, .m-nav')]) observer.observe(el)
    window.addEventListener('resize', update)
    return () => { observer.disconnect(); window.removeEventListener('resize', update) }
  }, [open])
  useEffect(() => {
    if (st.tool === 'ink') st.set({ inkBrush: { color, amount: Number(amount), selectedOnly } })
  }, [color, amount, selectedOnly, st.tool])
  if (!game.hasResearch('r.ink.foundation')) return null
  const shape = st.selection.length === 1 ? st.doc.shapes.find(s => s.id === st.selection[0]) : undefined
  const length = shape ? shapePaths(shape)[0]?.total ?? 0 : 0
  const n = Number(amount), valid = Number.isFinite(n) && n > 0 && n <= 1e9
  const base = st.designId ? game.state.designs[st.designId]?.doc : undefined
  const bill = game.inkEditBill(base ?? { shapes: [], nextSeq: 1 }, st.doc)
  const canSave = game.canAfford(bill), totals = pigmentTotals(st.doc)
  const trialUsed = trial ? st.doc.shapes.reduce((n, s) => n + (s.ink ?? []).reduce((n, b) => n + inkTotal(b.amounts), 0), 0) : 0
  const stroke = (wash: boolean) => {
    if (!shape || !(length > 0) || !(to > from) || !wash && !valid) return
    const used = Math.min(n, length * (to - from) / 100 / coverage)
    const end = wash ? to / 100 : from / 100 + used * coverage / length
    const next = paintInterval(shape, from / 100, end, wash ? undefined : { [color]: used })
    st.commit({ ...st.doc, shapes: st.doc.shapes.map(s => s.id === shape.id ? next : s) }, st.selection)
  }
  return <div className="ink-menu" {...dis}>
    <button className={`btn ghost sm ${open ? 'on' : ''}`} data-guide="ink-controls" onClick={() => setOpen(!open)}><Icon name="inscription" size={14} />{t('ink.paint')}</button>
    {open && <section ref={panel} className="ink-controls panel" aria-label={t('ink.paint')}>
      <div className="ink-head"><span className="ink-help-label"><strong className="serif">{t('ink.paint')}</strong><Help title={t('ink.paint')} article={trial ? 'ink-processing' : 'ink-paint'}>{t(trial ? 'trial.processing.paint.help' : 'ink.paint.help', { length: coverage.toFixed(3) })}</Help></span><button className="btn ghost sm" onClick={() => setOpen(false)}>×</button></div>
      <label>{t('ink.color')}<span className="ink-choice"><span className="ink-color-mark" aria-hidden="true"><ResGlyph id={inkResource(color)} size={16} /></span><select className="field" value={color} onChange={e => setColor(e.target.value as InkId)}>{colors.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}</select></span></label>
      {!colors.length && <button className="btn sm" onClick={() => useUI.getState().focusCodex('r.ink.fire')}>{t('ink.unlockColor')}</button>}
      <label>{t('ink.amount')}<input className="field mono" aria-label={t('ink.amount')} inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></label>
      <div className="mono dim">{t(trial ? 'trial.processing.budget' : 'ink.have', { n: trial ? Math.max(0, trial.pigmentBudget - trialUsed).toFixed(2) : fmt(game.state.res[`ink.${color}`], nf), length: valid ? (n * coverage).toFixed(3) : '0' })}</div>
      <label className="ink-check"><input type="checkbox" checked={selectedOnly} onChange={e => setSelectedOnly(e.target.checked)} />{t('ink.selectedOnly')}</label>
      <button className={`btn sm ${st.tool === 'ink' ? 'primary' : ''}`} disabled={!valid || !inkUnlocked(game, color)} onClick={() => {
        if (st.tool === 'ink') st.setTool('select')
        else { st.set({ inkBrush: { color, amount: n, selectedOnly } }); st.setTool('ink'); setOpen(false) }
      }}>{t(st.tool === 'ink' ? 'ink.stop' : 'ink.drip')}</button>
      {shape?.prim === 'sub' ? <div className="ink-sub">
        <div className="ink-help-label"><button className="btn sm" onClick={() => useUI.getState().openStudio(`d${shape.p.did}`)}>{t('ink.sub.edit')}</button><Help title={t('ink.sub.edit')} article="ink-paint">{t('ink.sub.help')}</Help></div>
        {game.hasResearch('r.ink.similar') && <label>{t('ink.sub.mode')}<select className="field" value={shape.p.inkPhase ?? 0} onChange={e => st.commit({ ...st.doc, shapes: st.doc.shapes.map(s => s.id === shape.id ? { ...s, p: { ...s.p, inkPhase: Number(e.target.value) } } : s) }, st.selection)}>
          <option value={0}>{t('ink.sub.similar')}</option>{game.hasResearch('r.ink.opposite') && <option value={1}>{t('ink.sub.opposite')}</option>}
        </select></label>}
      </div> : shape && length > 0 && <div className="ink-precision">
        <div className="ink-help-label"><span>{t('ink.precision', { length: length.toFixed(3) })}</span><Help title={t('ink.apply')} article="ink-paint">{t('ink.precision.help')}</Help></div>
        <label>{t('ink.from')}<input aria-label={t('ink.from')} type="range" min={0} max={99.9} step={.1} value={from} onChange={e => setFrom(Number(e.target.value))} /><span className="mono">{from}%</span></label>
        <label>{t('ink.to')}<input aria-label={t('ink.to')} type="range" min={.1} max={100} step={.1} value={to} onChange={e => setTo(Number(e.target.value))} /><span className="mono">{to}%</span></label>
        <div className="ink-actions"><button className="btn sm" disabled={!valid || !inkUnlocked(game, color) || to <= from} onClick={() => stroke(false)}>{t('ink.apply')}</button><button className="btn sm ghost" disabled={to <= from} onClick={() => stroke(true)}>{t('ink.wash')}</button></div>
      </div>}
      <div className="ink-bill"><span className="ink-help-label"><strong>{t(trial ? 'trial.rule.budget' : 'ink.preview', { n: trial?.pigmentBudget ?? 0 })}</strong><Help title={t('ink.preview')} article={trial ? 'ink-processing' : 'ink-paint'}>{t(trial ? 'trial.processing.paint.help' : 'ink.preview.help', { length: coverage.toFixed(3) })}</Help></span><span className="mono">{t('ink.retained', { n: (trial ? trialUsed : inkTotal(totals)).toFixed(2) })}</span>
        {!trial && Object.entries(bill).map(([id, value]) => <div key={id} className={`ink-cost mono ${game.state.res[id]?.gte(value) ? '' : 'warn'}`}><ResGlyph id={id} size={13} />{t(`res.${id}`)} −{fmt(value, nf)}</div>)}
        {!trial && !canSave && <p className="warn" role="status">{t('ink.insufficient')}</p>}
        {trial && trialUsed > trial.pigmentBudget + 1e-8 && <p className="warn" role="status">{t('trial.issue.budget', { n: trial.pigmentBudget })}</p>}
      </div>
    </section>}
  </div>
}
