import { useMemo } from 'react'
import { R } from '../../core/registry'
import { analyzeProcessing } from '../../core/ink/processing'
import { INK_IDS, type InkId } from '../../core/ink/types'
import { inkUnlocked } from '../../core/ink/progression'
import { fmtMul, fmtPct, fmtLoad, fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useUI } from '../store'
import { Help } from '../kit/Tip'
import { MobileSheet } from '../kit/MobileSheet'
import { explanationSummary, openWiki } from '../codex/wikiReference'
import { useStudio } from './studioStore'
import type { SigilAnalysis } from '../../core/sigil/types'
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
  const doc = useStudio(s => s.doc), selectedRecipe = useStudio(s => s.processingRecipe), trialId = useStudio(s => s.trial)
  const trial = trialId ? R.trials.get(trialId) : undefined
  const inks = trial?.processing?.recipes ?? INK_IDS.filter(id => inkUnlocked(game, id))
  const recipe = selectedRecipe && inks.includes(selectedRecipe) ? selectedRecipe : inks[0] ?? 'fire'
  const savedId = useStudio(s => s.designId), nf = useUI(s => s.settings.numberFormat), ctx = trial?.processing ? game.trialCtx(trial) : game.ctx()
  const a = useMemo(() => analyzeProcessing(doc, recipe, ctx), [doc, recipe, ctx])
  const saved = !trial?.processing && savedId ? game.state.designs[savedId]?.doc : undefined
  const before = useMemo(() => saved ? analyzeProcessing(saved, recipe, ctx) : undefined, [saved, recipe, ctx])
  const focus = (edges: number[]) => useStudio.getState().set({ focusShapes: [...new Set(edges.flatMap(i => a.geometry.edges[i].shapeIds))] })
  return <MobileSheet id="studio" peek={<span className="m-peek"><span className="m-peek-title">{t('processing.analysis')}</span><span className="mono gold">{fmtMul(a.factor, nf)}</span></span>}>
    <aside className="studio-analysis panel processing-panel" data-testid="processing-analysis">
      <div className="panel-title">{t('processing.analysis')}<Help title={t('processing.analysis')} article="ink-processing">{t('processing.analysis.help')}</Help></div>
      <div className="scroll processing-body">
        <span className="chip gold">{t(`studio.kind.${a.kind}`)}</span>
        <label className="processing-recipe"><span className="ink-help-label">{t('ink.recipe')}<Help title={t('ink.recipe')} article="ink-processing">{t(INK_IDS.indexOf(recipe) >= 4 ? 'processing.mixing.help' : 'processing.basic.help')}</Help></span><select className="field" aria-label={t('processing.recipe')} value={recipe}
          onChange={e => useStudio.getState().set({ processingRecipe: e.target.value as InkId, focusShapes: undefined })}>
          {inks.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}
        </select></label>
        <div className="ink-help-label dim">{t('processing.factor')}<Help title={t('processing.factor')} article="ink-processing">{t('processing.factor.help')}</Help></div>
        <div className="an-big mono" data-processing-factor>{fmtMul(a.factor, nf)}</div>
        <div className="processing-stats mono"><div><span className="ink-help-label">{t('processing.yield')}<Help title={t('processing.yield')} article="ink-processing">{t('processing.yield.help')}</Help></span><span data-processing-yield>{fmtMul(a.yield, nf)}</span></div></div>
        {a.warning && <div className="ink-help-label warn" role="status"><span>{explanationSummary(t(`processing.warning.${a.warning}`))}</span><Help title={t('processing.analysis')} article="ink-processing">{t(`processing.warning.${a.warning}`)}</Help></div>}
        <div className="processing-stats mono">
          <div><span>{t('processing.area')}</span><span>{a.area.toFixed(3)}</span></div>
          <div><span>{t('processing.regions')}</span><span>{a.geometry.regions.length}</span></div>
          <div><span>{t('studio.load')}</span><span>{fmtLoad(a.load,a.capacity)}</span></div>
          <div><span>{t('studio.sub.localEfficiency')}</span><span>{fmtPct(a.eta)}</span></div>
        </div>
        <div className="processing-help-links">
          <span className="ink-help-label">{t('processing.structure')}<Help title={t('processing.structure')} article="ink-processing">{t('processing.geometry.help')}</Help></span>
          <span className="ink-help-label">{t('processing.color')}<Help title={t('processing.color')} article="ink-processing">{t('processing.color.help')}</Help></span>
        </div>
        <div className="processing-relations" data-processing-relations>{a.laws.map(r => <div key={r.id} className="processing-relation">
          <button className="btn ghost sm" disabled={!r.edges.length||r.score===0} onClick={() => focus(r.edges)}>
            <span>{t(`processing.law.${r.id}`)}</span><span className="mono">{fmtPct(r.score)}</span>
          </button>
          <Help title={t(`processing.law.${r.id}`)} article="ink-processing">{t(`processing.law.${r.id}.desc`)}</Help>
        </div>)}</div>
        <details className="processing-methods" open data-processing-methods><summary>{t('processing.methods')}{' '}<span onClickCapture={e => e.preventDefault()}><Help title={t('processing.methods')} article="ink-processing">{t('processing.methods.help')}</Help></span></summary>
          {a.methods.filter(m=>m.stage<=a.methodStage).map(m=><div className="processing-method" key={m.id} data-processing-method={m.id}>
            <div className="processing-method-head">
              <button className="btn ghost sm" disabled={!m.proofs} onClick={()=>focus(a.proofs.filter(p=>p.method===m.id).flatMap(p=>p.edges))}>
                <span>{t(`processing.method.${m.id}`)}</span><span className="mono">{fmtPct(m.score)} · +{fmt(m.deltaE,nf,true)}</span>
              </button>
              <Help title={t(`processing.method.${m.id}`)} article="ink-processing">{t(`processing.method.${m.id}.desc`)}</Help>
            </div>
            {m.proofs>0&&<p className="dim mono">{t('processing.without',{e:fmtMul(m.withoutE,nf),y:fmtMul(m.withoutY,nf)})}</p>}
          </div>)}
          {a.methodStage===0&&<p className="dim">{t('processing.methods.locked')}</p>}
        </details>
        {a.spatialStage>0&&<details className="processing-methods" open data-processing-spatial><summary>{t('processing.spatial')}{' '}<span onClickCapture={e=>e.preventDefault()}><Help title={t('processing.spatial')} article="ink-processing">{t('processing.spatial.help')}</Help></span></summary>
          {a.spatial.map(l=><div className="processing-method" key={l.id} data-processing-spatial-law={l.id}>
            <div className="processing-method-head">
              <button className="btn ghost sm" disabled={l.score===0} onClick={()=>focus(a.spatialProofs.filter(p=>p.law===l.id).flatMap(p=>p.edges))}>
                <span>{t(`processing.spatial.${l.id}`)}</span><span className="mono">{fmtPct(l.score)} · +{fmt(a.factor-l.without.E,nf,true)}</span>
              </button>
              <Help title={t(`processing.spatial.${l.id}`)} article="ink-processing">{t(`processing.spatial.${l.id}.desc`)}</Help>
            </div>
            {l.score>0&&<p className="dim mono">{t('processing.without',{e:fmtMul(l.without.E,nf),y:fmtMul(l.without.Y,nf)})}</p>}
          </div>)}
          {(['same','opposite'] as const).map(phase=><div className="processing-method" key={phase} data-processing-phase={phase}>
            <div className="processing-method-head">
              <button className="btn ghost sm" disabled={a.phase[phase].score===0} onClick={()=>focus(a.spatialProofs.filter(p=>p[phase]>0).flatMap(p=>p.edges))}>
                <span>{t(`processing.phase.${phase}`)}</span><span className="mono">{a.phase[phase].enabled?fmtPct(a.phase[phase].score):t('processing.phase.locked')}</span>
              </button>
              <Help title={t(`processing.phase.${phase}`)} article="ink-processing">{t(`processing.phase.${phase}.desc`)}</Help>
            </div>
            {a.phase[phase].enabled&&<p className="dim mono">{t(`processing.phase.${phase}.gain`,{n:fmt(phase==='same'?a.phase.same.deltaE:a.phase.opposite.deltaY,nf,true)})}</p>}
          </div>)}
        </details>}
        {before && <p className="mono">{t('studio.delta')} {fmtMul(before.factor, nf)} → {fmtMul(a.factor, nf)}</p>}
        {before && <p className="mono">{t('processing.yield')} {fmtMul(before.yield, nf)} → {fmtMul(a.yield, nf)}</p>}
        <div className="processing-actions">
          <button className="btn sm ghost" onClick={() => focus(a.geometry.edges.flatMap((e, i) => e.left === undefined && e.right === undefined ? [i] : []))}>{t('processing.locate.idle')}</button>
          <button className="btn sm ghost" onClick={() => useStudio.getState().set({ focusShapes: undefined })}>{t('processing.locate.clear')}</button>
        </div>
        {a.ignoredReferences > 0 && <div className="ink-help-label dim"><span>{t('processing.references.count', { n: a.ignoredReferences })}</span><Help title={t('processing.references.count', { n: a.ignoredReferences })} article="ink-processing">{t('processing.references')}</Help></div>}
        <p className="gold">{t(`processing.stage.${a.stage}`)}</p>
        <div className="ink-help-label dim">{t('processing.preview')}<Help title={t('processing.preview')} article="ink-processing">{t('processing.preview.help')}</Help></div>
        <button className="btn sm" onClick={() => openWiki({ id: 'ink-processing' })}>{t('processing.wiki')}</button>
      </div>
    </aside>
  </MobileSheet>
}
/** A quiet area overlay preserves the drawing's own lines and colors. */
export function ProcessingOverlay({ kind }: { kind: SigilAnalysis['kind'] }) {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), selectedRecipe = useStudio(s => s.processingRecipe), solveEnabled = useStudio(s => s.solveEnabled)
  const recipe = selectedRecipe ?? 'fire', ctx = game.ctx()
  const active = solveEnabled && game.hasResearch('r.ink.processing') && (!!selectedRecipe || kind === 'processing')
  const a = useMemo(() => active ? analyzeProcessing(doc, recipe, ctx) : undefined, [doc, recipe, ctx, active])
  if (!a || a.kind!=='processing') return null
  const path = (ps: { x: number; y: number }[]) => `M ${ps.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
  return <g className="processing-overlay" pointerEvents="none" data-processing-overlay>
    {a.geometry.regions.map(r => <path key={r.id} d={[path(r.outer), ...r.holes.map(path)].join(' ')} fillRule="evenodd"
      fill="var(--gold)" opacity={.018 + .035 * Math.min(1, a.regions[r.id]?.factor ?? 0)} />)}
  </g>
}
