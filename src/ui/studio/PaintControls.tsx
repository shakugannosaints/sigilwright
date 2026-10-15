import { useState } from 'react'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import type { PaintResult } from '../../core/paint/types'
import { BOUNDARY_PAINT_ID, editPaint } from '../../core/paint/edit'
import { paintContext } from '../../core/paint/progression'
import { isSpatial } from '../../core/spatial/types'
import { game } from '../runtime'
import { t, useLocale } from '../../i18n'
import { Help } from '../kit/Tip'
import { ELEMENT_COLORS } from '../../core/elements'
import './paint.css'

export function PaintControls({ doc, selection, commit, disabled = false, result }: {
  doc: SigilDoc; selection: string[]; commit: (doc: SigilDoc) => void; disabled?: boolean; result?:PaintResult
}) {
  useLocale()
  const ctx = paintContext(game.state)
  const [color, setColor] = useState<ElementId>('fire'), [strength, setStrength] = useState(100)
  const [from, setFrom] = useState(0), [to, setTo] = useState(100), [boundary, setBoundary] = useState(false), [error, setError] = useState('')
  if (!ctx) return null
  const ids = boundary || !selection.length ? [BOUNDARY_PAINT_ID] : selection
  const surface = isSpatial(doc) && (ids.includes(BOUNDARY_PAINT_ID)
    || doc.spatial.objects.some(o => ids.includes(o.id) && ['sphere', 'reference'].includes(o.kind)))
  const supported = ids.includes(BOUNDARY_PAINT_ID) || !isSpatial(doc) || doc.spatial.objects.some(o => ids.includes(o.id)
    && ['sphere', 'circle', 'segment', 'solid', 'planar', 'reference'].includes(o.kind))
  disabled ||= !game.designToolsAvailable(doc)
  const apply = (clear = false) => {
    try { commit(editPaint(doc, ids, ctx, { color: clear ? undefined : color, strength: strength / 100,
      from: surface ? 0 : from / 100, to: surface ? 1 : to / 100 })); setError('') }
    catch (e) { setError(t(e instanceof Error ? e.message : 'paint.invalid')) }
  }
  return <section className="paint-controls" data-paint-controls onKeyDown={e => {if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)e.stopPropagation()}}>
    <div className="props-head"><strong>{t('coating.title')}</strong><Help title={t('coating.title')} article="coating">{t('coating.help')}</Help></div>
    {result?.complete?<small className="mono">{t('coating.quota',{used:result.used.toFixed(2),budget:result.budget})}{result.dilution<1?' · '+t('coating.effective',{n:Math.round(result.dilution*1000)/10}):''}</small>:<small className="dim">{t('coating.unresolved')}</small>}
    <label className="paint-check"><input type="checkbox" checked={boundary || !selection.length} disabled={!selection.length} onChange={e => setBoundary(e.target.checked)} />{t('coating.boundary')}</label>
    <div className="paint-fields"><label>{t('coating.color')}<select className="field" value={ctx.colors.includes(color) ? color : ctx.colors[0]} style={{ color: ELEMENT_COLORS[color] }} onChange={e => setColor(e.target.value as ElementId)}>
      {ctx.colors.map(e => <option key={e} value={e}>{t('res.' + e)}</option>)}
    </select></label><label>{t('coating.strength')}<input className="field" type="number" min="1" max="100" value={strength} onChange={e => setStrength(Number(e.target.value))} /></label>
    {!surface && <><label>{t('coating.from')}<input className="field" type="number" min="0" max="99.99" value={from} onChange={e => setFrom(Number(e.target.value))} /></label><label>{t('coating.to')}<input className="field" type="number" min="0.01" max="100" value={to} onChange={e => setTo(Number(e.target.value))} /></label></>}</div>
    <div className="paint-actions"><button className="btn sm" disabled={disabled || !supported} onClick={() => apply()}>{t('coating.apply')}</button><button className="btn ghost sm" disabled={disabled || !supported} onClick={() => apply(true)}>{t('coating.clear')}</button></div>
    {surface && <small className="dim">{t('coating.uniform')}</small>}
    {error && <p role="alert">{error}</p>}
  </section>
}
export function PaintAnalysis({ result, highlight }: { result?: PaintResult; highlight?: (ids: string[]) => void }) {
  useLocale()
  if (!result) return null
  const pct = (n: number) => Math.round(n * 1000) / 10
  return <section className="paint-analysis" data-paint-analysis>
    <h4>{t('coating.title')}<Help article="coating">{t('coating.help')}</Help></h4>
    <p className="mono">{t('coating.quota', { used: result.used.toFixed(2), budget: result.budget })}</p>
    {result.dilution < 1 && <p>{t('coating.dilution', { n: pct(result.dilution) })}</p>}
    {!result.complete ? <p role="alert">{t('coating.unfinished')}</p> : <>
      {result.lines.map((line, i) => <button className="paint-evidence" key={i} onClick={() => highlight?.(line.ids)} title={t('coating.select')}>
        <span>{t('rule.paint.' + line.law)}{line.element ? ' · ' + t('res.' + line.element) : ''}</span>
        <small>{t('coating.score', { n: pct(line.score) })} · {t('coating.potential', { n: pct(line.gain) })}</small>
        {line.reason && <small className="dim">{t('coating.reason.' + line.reason)}</small>}
      </button>)}
      {Object.entries(result.source).map(([id, gain]) => gain > 1 && <div className="paint-applied" key={id}>{t('coating.sourceApplied', { n: gain.toFixed(3) })}</div>)}
      {Object.entries(result.fusion).map(([id, gain]) => gain > 1 && <div className="paint-applied" key={id}>{t('coating.fusionApplied', { n: gain.toFixed(3) })}</div>)}
      {result.amplifier && <div className="paint-applied">{t('coating.amplifierApplied', { n: result.amplifier.capacity.toFixed(3), p: pct(result.amplifier.follow) })}</div>}
      <p className="dim">{t('coating.marginal')}</p>
    </>}
  </section>
}
