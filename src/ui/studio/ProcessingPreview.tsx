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
  return <button className={`btn ghost sm ${recipe ? 'on' : ''}`} data-processing-toggle
    aria-pressed={!!recipe} onClick={() => useStudio.getState().set({ processingRecipe: recipe ? undefined : 'fire', focusShapes: undefined })}>
    {t('processing.preview')}
  </button>
}
export function ProcessingPanel() {
  useLocale(); useGameChange()
  const doc = useStudio(s => s.doc), recipe = useStudio(s => s.processingRecipe) ?? 'fire'
  const savedId = useStudio(s => s.designId), nf = useUI(s => s.settings.numberFormat)
  const a = useMemo(() => analyzeProcessing(doc, recipe), [doc, recipe])
  const saved = savedId ? game.state.designs[savedId]?.doc : undefined
  const before = useMemo(() => saved ? analyzeProcessing(saved, recipe) : undefined, [saved, recipe])
  const inks = INK_IDS.filter(id => inkUnlocked(game, id))
  const focus = (active: boolean) => useStudio.getState().set({ focusShapes: [...new Set(a.edges.filter(e =>
    active ? e.flow > 1e-8 && e.completion < .8 : e.flow <= 1e-8).flatMap(e => e.shapeIds))] })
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
          <div><span>{t('processing.transport')}</span><span>{fmtPct(a.transport)}</span></div>
          <div><span>{t('processing.completion')}</span><span>{fmtPct(a.completion)}</span></div>
          {INK_IDS.indexOf(recipe) >= 4 && <div><span>{t('processing.balance')}</span><span>{fmtPct(a.balance)}</span></div>}
          <div><span>{t('processing.crowding')}</span><span>{fmtPct(a.crowding)}</span></div>
          <div><span>{t('processing.length')}</span><span>{a.length.toFixed(2)}</span></div>
        </div>
        {before && <p className="mono">{t('studio.delta')} {fmtMul(before.factor, nf)} → {fmtMul(a.factor, nf)}</p>}
        <div className="processing-actions">
          <button className="btn sm ghost" onClick={() => focus(true)}>{t('processing.locate.incomplete')}</button>
          <button className="btn sm ghost" onClick={() => focus(false)}>{t('processing.locate.idle')}</button>
          <button className="btn sm ghost" onClick={() => useStudio.getState().set({ focusShapes: undefined })}>{t('processing.locate.clear')}</button>
        </div>
        {a.ignoredReferences > 0 && <p className="dim">{t('processing.references')}</p>}
        <p>{t('processing.geometry.help')}</p>
        <p>{t('processing.color.help')}</p>
        <p>{t(INK_IDS.indexOf(recipe) >= 4 ? 'processing.mixing.help' : 'processing.basic.help')}</p>
        <p className="dim">{t('processing.preview.help')}</p>
        <button className="btn sm" onClick={() => useUI.getState().focusCodex('wiki:ink-processing')}>{t('processing.wiki')}</button>
      </div>
    </aside>
  </MobileSheet>
}

/** World-coordinate diagnostics; no motion is needed to read direction or work. */
export function ProcessingOverlay() {
  useLocale()
  const doc = useStudio(s => s.doc), recipe = useStudio(s => s.processingRecipe)
  const a = useMemo(() => recipe ? analyzeProcessing(doc, recipe) : undefined, [doc, recipe])
  if (!a || !game.hasResearch('r.ink.processing')) return null
  return <g className="processing-overlay" pointerEvents="none" data-processing-overlay>
    {a.edges.map((e, i) => {
      const live = e.flow > 1e-8, color = live ? e.completion >= .8 ? 'var(--ley)' : 'var(--warn)' : 'var(--muted)'
      const dx = e.b.x - e.a.x, dy = e.b.y - e.a.y, length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length
      const p = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 }
      return <g key={i}>
        <line x1={e.a.x} y1={e.a.y} x2={e.b.x} y2={e.b.y} stroke={color} strokeWidth={live ? .008 + .008 * Math.sqrt(e.flow) : .005} opacity={live ? .85 : .35} />
        {live && i % 4 === 0 && <path d={`M ${p.x - ux * .012 - uy * .008} ${p.y - uy * .012 + ux * .008} L ${p.x + ux * .012} ${p.y + uy * .012} L ${p.x - ux * .012 + uy * .008} ${p.y - uy * .012 - ux * .008}`}
          fill="none" stroke={color} strokeWidth={.005} />}
      </g>
    })}
    {a.ports.map((port, i) => <g key={i}>
      <circle cx={port.p.x} cy={port.p.y} r={.025} fill="var(--bg)" stroke={port.role === 'in' ? 'var(--gold)' : 'var(--ley)'} strokeWidth={.008} />
      <text transform={`translate(${port.p.x} ${port.p.y}) scale(1 -1)`} x={0} y={-.06} fontSize={.04} textAnchor="middle" fill={port.role === 'in' ? 'var(--gold)' : 'var(--ley)'}>
        {port.role === 'out' ? t('processing.port.out') : port.element ? t('processing.port.ingredient', { element: t(`res.ink.${port.element}`) }) : t('processing.port.in')}
      </text>
    </g>)}
  </g>
}
