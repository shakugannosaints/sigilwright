import { useMemo } from 'react'
import { analyzeProcessing } from '../../core/ink/processing'
import { INK_IDS, type InkId } from '../../core/ink/types'
import { inkUnlocked } from '../../core/ink/progression'
import { fmtMul, fmtPct, fmtLoad, fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useUI } from '../store'
import { Help } from '../kit/Tip'
import { MobileSheet } from '../kit/MobileSheet'
import { openWiki } from '../codex/wikiReference'
import { useStudio } from './studioStore'
import './ink.css'

export function ProcessingControls() {
  useLocale(); useGameChange()
  const recipe = useStudio(s => s.processingRecipe), trial = useStudio(s => s.trial)
  if (trial || !game.hasResearch('r.ink.processing')) return null
  return <button className={`btn ghost sm ${recipe ? 'on' : ''}`} data-processing-toggle aria-pressed={!!recipe}
    onClick={() => useStudio.getState().set({ processingRecipe: recipe ? undefined : 'fire', focusShapes: undefined })}>{t('processing.preview')}</button>
}
export function ProcessingPanel() {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), recipe = useStudio(s => s.processingRecipe) ?? 'fire'
  const savedId = useStudio(s => s.designId), nf = useUI(s => s.settings.numberFormat), ctx = game.ctx()
  const a = useMemo(() => analyzeProcessing(doc, recipe, ctx), [doc, recipe, ctx])
  const saved = savedId ? game.state.designs[savedId]?.doc : undefined
  const before = useMemo(() => saved ? analyzeProcessing(saved, recipe, ctx) : undefined, [saved, recipe, ctx])
  const inks = INK_IDS.filter(id => inkUnlocked(game, id))
  const focus = (edges: number[]) => useStudio.getState().set({ focusShapes: [...new Set(edges.flatMap(i => a.geometry.edges[i].shapeIds))] })
  return <MobileSheet id="studio" peek={<span className="m-peek"><span className="m-peek-title">{t('processing.analysis')}</span><span className="mono gold">{fmtMul(a.factor, nf)}</span></span>}>
    <aside className="studio-analysis panel processing-panel" data-testid="processing-analysis">
      <div className="panel-title">{t('processing.analysis')}<Help title={t('processing.analysis')}>{t('processing.help')}</Help></div>
      <div className="scroll processing-body">
        <span className="chip gold">{t(`studio.kind.${a.kind}`)}</span>
        <label className="processing-recipe">{t('ink.recipe')}<select className="field" aria-label={t('processing.recipe')} value={recipe}
          onChange={e => useStudio.getState().set({ processingRecipe: e.target.value as InkId, focusShapes: undefined })}>
          {inks.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}
        </select></label>
        <div className="an-big mono" data-processing-factor>{fmtMul(a.factor, nf)}</div>
        <p className="dim">{t('processing.factor.help')}</p>
        <div className="processing-stats mono"><div><span>{t('processing.yield')}</span><span data-processing-yield>{fmtMul(a.yield, nf)}</span></div></div>
        <p className="dim">{t('processing.yield.help')}</p>
        {a.warning && <p className="warn" role="status">{t(`processing.warning.${a.warning}`)}</p>}
        <div className="processing-stats mono">
          <div><span>{t('processing.area')}</span><span>{a.area.toFixed(3)}</span></div>
          <div><span>{t('processing.regions')}</span><span>{a.geometry.regions.length}</span></div>
          <div><span>{t('studio.load')}</span><span>{fmtLoad(a.load,a.capacity)}</span></div>
          <div><span>{t('studio.sub.localEfficiency')}</span><span>{fmtPct(a.eta)}</span></div>
        </div>
        <div className="processing-relations" data-processing-relations>{a.laws.map(r => <button key={r.id} className="btn ghost sm"
          title={t(`processing.law.${r.id}.desc`)} disabled={!r.edges.length||r.score===0} onClick={() => focus(r.edges)}>
          <span>{t(`processing.law.${r.id}`)}</span><span className="mono">{fmtPct(r.score)}</span>
        </button>)}</div>
        <details className="processing-methods" open data-processing-methods><summary>{t('processing.methods')}</summary>
          <p className="dim">{t('processing.methods.help')}</p>
          {a.methods.filter(m=>m.stage<=a.methodStage).map(m=><div className="processing-method" key={m.id} data-processing-method={m.id}>
            <button className="btn ghost sm" disabled={!m.proofs} onClick={()=>focus(a.proofs.filter(p=>p.method===m.id).flatMap(p=>p.edges))} title={t(`processing.method.${m.id}.desc`)}>
              <span>{t(`processing.method.${m.id}`)}</span><span className="mono">{fmtPct(m.score)} · +{fmt(m.deltaE,nf,true)}</span>
            </button>
            {m.proofs>0&&<p className="dim mono">{t('processing.without',{e:fmtMul(m.withoutE,nf),y:fmtMul(m.withoutY,nf)})}</p>}
          </div>)}
          {a.methodStage===0&&<p className="dim">{t('processing.methods.locked')}</p>}
        </details>
        {before && <p className="mono">{t('studio.delta')} {fmtMul(before.factor, nf)} → {fmtMul(a.factor, nf)}</p>}
        {before && <p className="mono">{t('processing.yield')} {fmtMul(before.yield, nf)} → {fmtMul(a.yield, nf)}</p>}
        <div className="processing-actions">
          <button className="btn sm ghost" onClick={() => focus(a.geometry.edges.flatMap((e, i) => e.left === undefined && e.right === undefined ? [i] : []))}>{t('processing.locate.idle')}</button>
          <button className="btn sm ghost" onClick={() => useStudio.getState().set({ focusShapes: undefined })}>{t('processing.locate.clear')}</button>
        </div>
        {a.ignoredReferences > 0 && <p className="dim">{t('processing.references')}</p>}
        <p>{t('processing.geometry.help')}</p><p>{t('processing.color.help')}</p>
        <p className="gold">{t(`processing.stage.${a.stage}`)}</p>
        <p>{t(INK_IDS.indexOf(recipe) >= 4 ? 'processing.mixing.help' : 'processing.basic.help')}</p>
        <p className="dim">{t('processing.preview.help')}</p>
        <button className="btn sm" onClick={() => openWiki({ id: 'ink-processing' })}>{t('processing.wiki')}</button>
      </div>
    </aside>
  </MobileSheet>
}
/** A quiet area overlay preserves the drawing's own lines and colors. */
export function ProcessingOverlay() {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), recipe = useStudio(s => s.processingRecipe)??'fire', ctx = game.ctx(), unlocked=game.hasResearch('r.ink.processing')
  const a = useMemo(() => unlocked ? analyzeProcessing(doc, recipe, ctx) : undefined, [doc, recipe, ctx,unlocked])
  if (!a || a.kind!=='processing') return null
  const path = (ps: { x: number; y: number }[]) => `M ${ps.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
  return <g className="processing-overlay" pointerEvents="none" data-processing-overlay>
    {a.geometry.regions.map(r => <path key={r.id} d={[path(r.outer), ...r.holes.map(path)].join(' ')} fillRule="evenodd"
      fill="var(--gold)" opacity={.018 + .035 * Math.min(1, a.regions[r.id]?.factor ?? 0)} />)}
  </g>
}
