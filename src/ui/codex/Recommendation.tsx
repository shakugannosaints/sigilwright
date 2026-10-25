import { useEffect, useRef, useState } from 'react'
import { fmt, fmtLoad, fmtMul, fmtPct } from '../../core/math/format'
import { type ElementId } from '../../core/sigil/types'
import { listSeparator, t, useLocale } from '../../i18n'
import { useDisplayActive } from '../kit/DisplayActivity'
import { Help } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { game } from '../runtime'
import { SigilVector } from '../sigil/render'
import { PreviewPlaceholder, useWikiPreviews } from '../kit/PreviewPolicy'
import { useGameChange, useUI } from '../store'
import { ResGlyph } from '../shell/TopBar'
import { requestRecommendation } from './recommendationClient'
import { copyRecommendation, recommendationContext, recommendationElements, type RecommendationResult, type RecommendationTarget } from './recommendationEngine'
import './recommendation.css'

export function Recommendation() {
  useLocale(); useGameChange()
  const previews = useWikiPreviews()
  const active = useDisplayActive(), nf = useUI(s => s.settings.numberFormat)
  const available = recommendationElements(game), context = recommendationContext(game)
  const [kind, setKind] = useState<RecommendationTarget['kind']>('generator')
  const [elements, setElements] = useState<ElementId[]>(() => available.slice(0, 1))
  const [result, setResult] = useState<RecommendationResult>()
  const [status, setStatus] = useState('recommend.ready')
  const [tested, setTested] = useState(0)
  const [pending, setPending] = useState(false)
  const [copies, setCopies] = useState<Record<number, string>>({})
  const controller = useRef<AbortController | undefined>(undefined), sequence = useRef(0)
  const stale = !!result && result.context !== context
  const selected = elements.filter(e => available.includes(e))
  const cancel = () => { sequence.current++; controller.current?.abort(); controller.current = undefined; setPending(false); setStatus('recommend.cancelled') }
  const clear = () => { cancel(); setResult(undefined); setCopies({}); setStatus('recommend.ready') }
  useEffect(() => () => { sequence.current++; controller.current?.abort() }, [])
  useEffect(() => { if (!active && controller.current) cancel() }, [active])
  useEffect(() => { if (controller.current) { cancel(); setStatus('recommend.stale') } }, [context])
  const start = async () => {
    controller.current?.abort()
    const request = ++sequence.current, abort = new AbortController()
    controller.current = abort; setPending(true); setResult(undefined); setCopies({}); setTested(0); setStatus('recommend.searching')
    try {
      const value = await requestRecommendation(game, kind === 'amplifier' ? { kind } : { kind, elements: selected }, abort.signal,
        n => { if (sequence.current === request) setTested(n) })
      if (sequence.current !== request) return
      setResult(value); setTested(value.tested); setStatus(value.candidates.length ? 'recommend.complete' : 'recommend.empty')
    } catch (error) {
      if (sequence.current === request) setStatus(error instanceof Error && error.message.startsWith('recommend.') ? error.message : 'recommend.error')
    } finally {
      if (sequence.current === request) { setPending(false); controller.current = undefined }
    }
  }
  const copy = (index: number) => {
    if (!result) return
    const target = result.target.kind === 'amplifier' ? t('studio.kind.amplifier') : result.target.elements.map(e => t('res.' + e)).join(listSeparator())
    try {
      const id = copyRecommendation(game, result, index, t('recommend.name', { target, n: index + 1 }))
      if (id) { setCopies(old => ({ ...old, [index]: id })); setStatus('recommend.copied') }
      else setStatus('recommend.stale')
    } catch { setStatus('recommend.copyError') }
  }
  return <div className="sigil-recommendation" data-recommendation>
    <div className="recommend-heading"><span className="eyebrow">{t('recommend.target')}</span><Help title={t('recommend.title')} article="recommendation" section="method">{t('recommend.help')}</Help></div>
    <div className="recommend-modes" role="group" aria-label={t('recommend.target')}>
      {(['generator', 'amplifier'] as const).map(mode => <button type="button" className={`btn ${kind === mode ? 'on' : 'ghost'}`} aria-pressed={kind === mode} key={mode}
        onClick={() => { if (mode !== kind) { clear(); setKind(mode) } }}>{t('studio.kind.' + mode)}</button>)}
    </div>
    {kind === 'generator' && <fieldset className="recommend-elements"><legend>{t('recommend.elements')}</legend>
      {available.map(e => <label key={e} className={selected.includes(e) ? 'on' : ''}>
        <input type="checkbox" value={e} checked={selected.includes(e)} onChange={() => { clear(); setElements(old => old.includes(e) ? old.filter(x => x !== e) : [...old, e]) }} />
        <ResGlyph id={e} size={16} /><span>{t('res.' + e)}</span>
      </label>)}
      {!available.length && <span>{t('recommend.noElements')}</span>}
    </fieldset>}
    <div className="recommend-context mono"><span>{t('recommend.capacity')} {game.ctx().capacity.toFixed(2)}</span><span>{t('recommend.precision')} {fmtPct(game.ctx().precision)}</span></div>
    <div className="recommend-actions">
      <button type="button" className="btn gold" disabled={pending || !active || kind === 'generator' && !selected.length} onClick={() => void start()} data-recommend-start><Icon name="studio" size={16} />{t('recommend.generate')}</button>
      {pending && <button type="button" className="btn ghost" onClick={cancel}>{t('recommend.cancel')}</button>}
      <span role="status" aria-live="polite">{t(stale ? 'recommend.stale' : status, { n: tested })}</span>
    </div>
    {result && <div className="recommend-results" aria-label={t('recommend.results')}>
      {result.candidates.map((candidate, index) => {
        const saved = copies[index] && game.state.designs[copies[index]] ? copies[index] : undefined
        return <section className="recommend-card" key={index} data-recommend-result={index}>
          <header><h3 className="serif">{t('recommend.option', { n: index + 1 })}</h3><span>{t('recommend.family.' + candidate.family)}</span></header>
          <div className="recommend-preview">{previews ? <SigilVector doc={candidate.doc} size={240} /> : <PreviewPlaceholder size={180}/>}</div>
          <dl className="recommend-metrics">
            {result.target.kind === 'generator' ? result.target.elements.map(e => <div key={e}><dt><ResGlyph id={e} size={14} />{t('res.' + e)}</dt><dd className="mono">{fmt(candidate.rates[e] ?? '0', nf)} /s</dd></div>)
              : <><div><dt>{t('recommend.multiplier')}</dt><dd className="mono">{fmtMul(candidate.m)}</dd></div><div><dt>{t('recommend.throughput')}</dt><dd className="mono">{fmt(candidate.throughput, nf)} /s</dd></div></>}
            <div><dt>{t('recommend.load')}</dt><dd className="mono">{fmtLoad(candidate.load, candidate.capacity)}</dd></div>
            <div><dt>{t('recommend.efficiency')}</dt><dd className="mono">{fmtPct(candidate.efficiency)}</dd></div>
            <div><dt>{t('recommend.shapes')}</dt><dd className="mono">{candidate.doc.shapes.length}</dd></div>
          </dl>
          <div className="recommend-card-actions">
            {saved ? <><span className="recommend-saved"><Icon name="check" size={14} />{t('recommend.saved')}</span><button type="button" className="btn" onClick={() => useUI.getState().openStudio(saved)}>{t('recommend.edit')}</button>
              <button type="button" className="btn ghost" onClick={() => useUI.getState().setModal({ kind: 'share', designId: saved })}>{t('recommend.share')}</button></>
              : <button type="button" className="btn" disabled={stale} onClick={() => copy(index)} data-recommend-copy={index}><Icon name="copy" size={14} />{t('recommend.copy')}</button>}
          </div>
        </section>
      })}
    </div>}
  </div>
}
