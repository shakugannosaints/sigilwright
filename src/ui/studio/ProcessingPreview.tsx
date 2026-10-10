import { useMemo } from 'react'
import { analyzeProcessing } from '../../core/ink/processing'
import { INK_IDS, type InkId } from '../../core/ink/types'
import { inkUnlocked } from '../../core/ink/progression'
import { fmtMul, fmtPct } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useUI } from '../store'
import { Help } from '../kit/Tip'
import { MobileSheet } from '../kit/MobileSheet'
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
        <label className="processing-recipe">{t('ink.recipe')}<select className="field" aria-label={t('processing.recipe')} value={recipe}
          onChange={e => useStudio.getState().set({ processingRecipe: e.target.value as InkId, focusShapes: undefined })}>
          {inks.map(id => <option key={id} value={id}>{t(`res.ink.${id}`)}</option>)}
        </select></label>
        <div className="an-big mono" data-processing-factor>{fmtMul(a.factor, nf)}</div>
        <p className="dim">{t('processing.factor.help')}</p>
        {a.warning && <p className="warn" role="status">{t(`processing.warning.${a.warning}`)}</p>}
        <div className="processing-stats mono">
          <div><span>{t('processing.area')}</span><span>{a.area.toFixed(3)}</span></div>
          <div><span>{t('processing.regions')}</span><span>{a.geometry.regions.length}</span></div>
          <div><span>{t('processing.structure')}</span><span>{fmtMul(a.structure, nf)}</span></div>
          <div><span>{t('processing.color')}</span><span>{fmtMul(a.color, nf)}</span></div>
          <div><span>{t('studio.load')}</span><span>{a.load.toFixed(2)} / {a.capacity.toFixed(0)}</span></div>
          <div><span>{t('studio.sub.qualityEfficiency')}</span><span>{fmtPct(a.eta)}</span></div>
        </div>
        <div className="processing-relations" data-processing-relations>{a.relations.map(r => <button key={r.kind} className="btn ghost sm"
          onClick={() => focus(a.geometry.relations.filter(x => x.kind === r.kind).flatMap(x => x.edges))}>
          <span>{t(`rule.st.region.${r.kind}`)}</span><span className="mono">{r.count}</span>
        </button>)}</div>
        {before && <p className="mono">{t('studio.delta')} {fmtMul(before.factor, nf)} → {fmtMul(a.factor, nf)}</p>}
        <div className="processing-actions">
          <button className="btn sm ghost" onClick={() => focus(a.geometry.edges.flatMap((e, i) => e.left === undefined && e.right === undefined ? [i] : []))}>{t('processing.locate.idle')}</button>
          <button className="btn sm ghost" onClick={() => useStudio.getState().set({ focusShapes: undefined })}>{t('processing.locate.clear')}</button>
        </div>
        {a.ignoredReferences > 0 && <p className="dim">{t('processing.references')}</p>}
        <p>{t('processing.geometry.help')}</p><p>{t('processing.color.help')}</p>
        <p>{t(INK_IDS.indexOf(recipe) >= 4 ? 'processing.mixing.help' : 'processing.basic.help')}</p>
        <p className="dim">{t('processing.preview.help')}</p>
        <button className="btn sm" onClick={() => useUI.getState().focusCodex('wiki:ink-processing')}>{t('processing.wiki')}</button>
      </div>
    </aside>
  </MobileSheet>
}
/** A quiet area overlay preserves the drawing's own lines and colors. */
export function ProcessingOverlay() {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), recipe = useStudio(s => s.processingRecipe), ctx = game.ctx()
  const a = useMemo(() => recipe ? analyzeProcessing(doc, recipe, ctx) : undefined, [doc, recipe, ctx])
  if (!a || !game.hasResearch('r.ink.processing')) return null
  const path = (ps: { x: number; y: number }[]) => `M ${ps.map(p => `${p.x} ${p.y}`).join(' L ')} Z`
  return <g className="processing-overlay" pointerEvents="none" data-processing-overlay>
    {a.geometry.regions.map(r => <path key={r.id} d={[path(r.outer), ...r.holes.map(path)].join(' ')} fillRule="evenodd"
      fill="var(--gold)" opacity={.018 + .035 * Math.min(1, a.regions[r.id]?.factor ?? 0)} />)}
  </g>
}
