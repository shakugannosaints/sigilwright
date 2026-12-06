import { useMemo, useState } from 'react'
import type { SigilDoc, ElementId } from '../../core/sigil/types'
import type { PaintLine, PaintResult } from '../../core/paint/types'
import { paintContributionSummary } from '../../core/paint/details'
import { BOUNDARY_PAINT_ID, editPaint } from '../../core/paint/edit'
import { paintContext } from '../../core/paint/progression'
import { game } from '../runtime'
import { t, useLocale } from '../../i18n'
import { GlossaryText, Help, Tip } from '../kit/Tip'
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
  disabled ||= !game.designToolsAvailable(doc)
  const apply = (clear = false) => {
    try { commit(editPaint(doc, ids, ctx, { color: clear ? undefined : color, strength: strength / 100,
      from: from / 100, to: to / 100 })); setError('') }
    catch (e) { setError(t(e instanceof Error ? e.message : 'paint.invalid')) }
  }
  return <section className="paint-controls" data-paint-controls onKeyDown={e => {if(e.target instanceof HTMLInputElement||e.target instanceof HTMLSelectElement)e.stopPropagation()}}>
    <div className="props-head"><strong>{t('coating.title')}</strong><Help title={t('coating.title')} article="coating" section="reading">{t('coating.help')}</Help></div>
    {result?.complete?<small className="mono">{t('coating.quota',{used:result.used.toFixed(2),budget:result.budget})}{result.dilution<1?' · '+t('coating.effective',{n:Math.round(result.dilution*1000)/10}):''}</small>:<small className="dim">{t('coating.unresolved')}</small>}
    <label className="paint-check"><input type="checkbox" checked={boundary || !selection.length} disabled={!selection.length} onChange={e => setBoundary(e.target.checked)} />{t('coating.boundary')}</label>
    <div className="paint-fields"><label>{t('coating.color')}<select className="field" value={ctx.colors.includes(color) ? color : ctx.colors[0]} style={{ color: ELEMENT_COLORS[color] }} onChange={e => setColor(e.target.value as ElementId)}>
      {ctx.colors.map(e => <option key={e} value={e}>{t('res.' + e)}</option>)}
    </select></label><label>{t('coating.strength')}<input className="field" type="number" min="1" max="100" value={strength} onChange={e => setStrength(Number(e.target.value))} /></label>
    <><label>{t('coating.from')}<input className="field" type="number" min="0" max="99.99" value={from} onChange={e => setFrom(Number(e.target.value))} /></label><label>{t('coating.to')}<input className="field" type="number" min="0.01" max="100" value={to} onChange={e => setTo(Number(e.target.value))} /></label></></div>
    <div className="paint-actions"><button className="btn sm" disabled={disabled} onClick={() => apply()}>{t('coating.apply')}</button><button className="btn ghost sm" disabled={disabled} onClick={() => apply(true)}>{t('coating.clear')}</button></div>
    {error && <p role="alert">{error}</p>}
  </section>
}
const PAGE_SIZE=6
const pct=(n:number)=>Math.round(n*1000)/10
const range=(values:number[],format:(n:number)=>string)=>{
  const [low,high]=values.reduce(([lo,hi],n)=>[Math.min(lo,n),Math.max(hi,n)],[Infinity,-Infinity])
  const from=format(low),to=format(high)
  return from===to?from:from+'–'+to
}
function PaintLawGroup({lines,highlight}:{lines:PaintLine[];highlight?:(ids:string[])=>void}){
  const [open,setOpen]=useState(false),[page,setPage]=useState(0)
  const last=Math.max(0,Math.ceil(lines.length/PAGE_SIZE)-1),current=Math.min(page,last)
  const reasons=new Set(lines.map(l=>l.reason)),reason=reasons.size===1?lines[0].reason:undefined
  return <details className="paint-law-group" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><span className="paint-law-heading"><strong><GlossaryText>{t('rule.paint.'+lines[0].law)}</GlossaryText></strong><span className="dim">{t('coating.relations',{n:lines.length})}</span></span>
      <small>{t('coating.score',{n:range(lines.map(l=>l.score),n=>String(pct(n)))})} · {t('coating.potential',{n:range(lines.map(l=>l.gain),n=>String(pct(n)))})}</small>
      {reason&&<small className="dim">{t('coating.reason.'+reason)}</small>}
    </summary>
    {open&&<div className="paint-law-details">
      {lines.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE).map((line,i)=><Tip key={current*PAGE_SIZE+i} content={t('coating.select')}><button className="paint-evidence" disabled={!highlight||!line.ids.length} onClick={()=>highlight?.(line.ids)}>
        <span>{t('coating.relation',{n:current*PAGE_SIZE+i+1})}{line.element?' · '+t('res.'+line.element):''}</span>
        <small>{t('coating.score',{n:pct(line.score)})} · {t('coating.potential',{n:pct(line.gain)})}</small>
        {line.correspondence&&<small>{t('coating.correspondence',{units:pct(line.correspondence.units),ring:pct(line.correspondence.ring)})}</small>}
        {line.fusionCoverage&&<small>{t('coating.fusionCoverage',{area:pct(line.fusionCoverage.area),band:pct(line.fusionCoverage.band)})}</small>}
        {line.reason&&<small className="dim">{t('coating.reason.'+line.reason)}</small>}
      </button></Tip>)}
      {last>0&&<nav className="paint-pages" aria-label={t('coating.details')}>
        <button className="btn ghost sm" disabled={!current} onClick={()=>setPage(current-1)}>{t('studio.geometry.previousPage')}</button>
        <span className="mono">{current+1}/{last+1}</span>
        <button className="btn ghost sm" disabled={current===last} onClick={()=>setPage(current+1)}>{t('studio.geometry.nextPage')}</button>
      </nav>}
    </div>}
  </details>
}
export function PaintAnalysis({ result, highlight }: { result?: PaintResult; highlight?: (ids: string[]) => void }) {
  useLocale()
  const groups=useMemo(()=>{
    const grouped=new Map<string,PaintLine[]>()
    for(const line of result?.lines??[]){const list=grouped.get(line.law)??[];list.push(line);grouped.set(line.law,list)}
    return [...grouped.values()]
  },[result?.lines])
  if (!result) return <p className="dim">{t('coating.unresolved')}</p>
  const source=paintContributionSummary(result,'source'),fusion=paintContributionSummary(result,'fusion')
  return <section className="paint-analysis" data-paint-analysis>
    <h4>{t('coating.title')}<Help title={t('coating.title')} article="coating" section="reading">{t('coating.help')}</Help></h4>
    <p className="mono">{result.regionsComplete===false?t('coating.unresolved'):t('coating.quota', { used: result.used.toFixed(2), budget: result.budget })}</p>
    {result.dilution < 1 && <p>{t('coating.dilution', { n: pct(result.dilution) })}</p>}
    {!result.complete ? <p role="alert">{t('coating.unfinished')}</p> : result.regionsComplete===false ? <p role="status" className="dim">{t('coating.regionsPending')}</p> : <>
      {result.linesTruncated && <p className="dim">{t('coating.detailsLimited')}</p>}
      {result.usage&&<details className="paint-usage" data-paint-usage>
        <summary>{t('coating.usage')} <Help title={t('coating.usage')} article="coating" section="coating.usage.note">{t('coating.usage.note')}</Help></summary>
        {Object.entries(result.usage).map(([law,used])=><p key={law}><span>{t('rule.paint.'+law)}</span><span className="mono">{used.toFixed(2)}</span></p>)}
      </details>}
      <div className="paint-applied-summary">
        {source.count!=='0'&&<p>{t('coating.sourceSummary',{n:source.count,range:range([source.min,source.max],n=>'×'+n.toFixed(3))})}</p>}
        {fusion.count!=='0'&&<p>{t('coating.fusionSummary',{n:fusion.count,range:range([fusion.min,fusion.max],n=>'×'+n.toFixed(3))})}</p>}
        {result.amplifier&&<p>{t('coating.amplifierApplied',{n:result.amplifier.capacity.toFixed(3),p:pct(result.amplifier.follow)})}</p>}
      </div>
      <div className="paint-law-groups">{groups.map(lines=><PaintLawGroup key={lines[0].law} lines={lines} highlight={highlight}/>)}</div>
      <div className="an-eyebrow-row">{t('coating.marginal.button')}<Help title={t('coating.marginal.button')} article="coating" section="refine">{t('coating.marginal.brief')}</Help></div>
    </>}
  </section>
}
