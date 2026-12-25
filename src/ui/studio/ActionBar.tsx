import { useState, type ReactNode } from 'react'
import { copySelection } from './clipboard'
import { deleteShapes, duplicateShapes } from '../../core/sigil/ops'
import type { Params, SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { fmtLoad, fmtMul, fmtQuality } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useEditorState, useStudio } from './studioStore'
import { Icon } from '../kit/Icon'
import { Tip } from '../kit/Tip'
import { useSigilPreviews } from '../kit/PreviewPolicy'
import { sfx } from '../audio/sfx'
import { designRate, productionAnalysis, type ProductionAnalysis } from './metrics'
import { useEconomicPreview } from './useEconomicPreview'
import { useUI } from '../store'
import { useDismiss } from '../kit/useDismiss'
import { fmt } from '../../core/math/format'
import { useDocumentAnalysis } from './useDocumentAnalysis'
import { actionKey, useAvailableConstructs, CONSTRUCT_VARIANTS as VARIANTS, constructSelection as applyAll, EDIT_ACTIONS, runEditAction } from './actions'

function OutlineDelta({ before, after }: { before: SigilAnalysis; after: SigilAnalysis }) {
  const counts = (a: SigilAnalysis) => new Map(a.lines.filter(l => l.phase === 'core' && l.active).map(l => [l.rule, l.count]))
  const from = counts(before), to = counts(after)
  return <>
    {before.kind !== after.kind && <div>{t(`studio.kind.${before.kind}`)} → {t(`studio.kind.${after.kind}`)}</div>}
    {[...new Set([...from.keys(), ...to.keys()])].map(rule => from.get(rule) !== to.get(rule) &&
      <div key={rule}>{t(`rule.${rule}`)} {from.get(rule) ?? 0} → {to.get(rule) ?? 0}</div>)}
  </>
}

function ConstructDelta({ name, doc, id, before, beforePending, outlineBefore }: {
  name: string; doc: SigilDoc; id?: string; before: ProductionAnalysis; beforePending: boolean
  outlineBefore?: Pick<SigilAnalysis, 'load' | 'capacity'>
}) {
  useLocale()
  const enabled = useStudio(s => s.solveEnabled)
  const trial = useStudio(s => s.trial), originalDoc = useStudio(s => s.doc)
  const nf = useUI(s => s.settings.numberFormat), a = useDocumentAnalysis(game, doc, id, enabled)
  const economic = useEconomicPreview(game, doc, id, enabled && !!a && !trial)
  if (!a || !trial && (beforePending || economic.pending || economic.error || !economic.economy)) return <><div className="tip-title">{name}</div><div role="status">{t('analysis.updating')}</div></>
  if (trial) {
    const next = game.trialCheck(trial, doc), previous = game.trialCheck(trial, originalDoc)
    const score = (n: number) => next?.processing ? `${fmtQuality(n, nf)} /min` : `P ${fmtQuality(n, nf)}`
    return <><div className="tip-title">{name}</div>
      {outlineBefore && previous && next && <OutlineDelta before={previous.a} after={next.a} />}
      <div className="mono">{score(previous?.score ?? 0)} → {score(next?.score ?? 0)}</div>
      <div className="dim mono">{t('studio.load')} {outlineBefore && previous && <>{fmtLoad(previous.a.load, previous.a.capacity)} → </>}{fmtLoad(next?.a.load ?? a.load, next?.a.capacity ?? a.capacity)}</div></>
  }
  const settled = productionAnalysis(a, economic)
  const rate = designRate(settled, game), baseRate = designRate(before, game)
  return <>
    <div className="tip-title">{name}</div>
    {outlineBefore && <OutlineDelta before={before} after={settled} />}
    {settled.kind === 'amplifier' ? <div className="mono">{fmtMul(before.m)} → {fmtMul(settled.m)}</div>
      : <div className="mono" style={{ color: rate.gt(baseRate.mul(1 + 1e-9)) ? 'var(--ok)' : rate.lt(baseRate.mul(1 - 1e-9)) ? 'var(--warn)' : undefined }}>{fmt(baseRate, nf, true)} → {fmt(rate, nf, true)} /s</div>}
    <div className="dim mono">{t('studio.load')} {outlineBefore && <>{fmtLoad(outlineBefore.load, outlineBefore.capacity)} → </>}{fmtLoad(economic.inspection?.nodes[0]?.load ?? a.load, economic.inspection?.nodes[0]?.capacity ?? a.capacity)}</div>
  </>
}

export function ActionBar({ analysis, economic }: { analysis: SigilAnalysis; economic: ReturnType<typeof useEconomicPreview> }) {
  useLocale()
  const st = useEditorState(), previews = useSigilPreviews()
  const [open, setOpen] = useState<string | null>(null)
  const dismiss = useDismiss(open !== null, () => { setOpen(null); st.set({ preview: undefined }) }, null)
  const { doc, selection } = st
  const { shapes, constructs } = useAvailableConstructs(doc, selection, st.trial)
  if (!shapes.length) return null

  const bound = shapes.some(s => s.bind)
  const allGuide = shapes.every(s => s.guide)

  const deltaTip = (name: string, construct: string, opts: Params): ReactNode => {
    if (!st.solveEnabled || !previews) return `${name} · ${t('preview.unsolved')}`
    const r = applyAll(doc, selection, construct, opts, st.trial)
    return <ConstructDelta name={name} doc={r.doc} id={st.designId} before={productionAnalysis(analysis, economic)}
      beforePending={economic.pending || !!economic.error || !economic.economy}
      outlineBefore={construct === 'outline' ? economic.inspection?.nodes[0] ?? analysis : undefined} />
  }
  const preview = (construct: string, opts: Params) => {
    if (!previews) return
    const r = applyAll(doc, selection, construct, opts, st.trial)
    st.set({ preview: { doc: r.doc, ids: r.ids } })
  }
  const clear = () => st.set({ preview: undefined })
  const apply = (construct: string, opts: Params) => {
    const r = applyAll(doc, selection, construct, opts, st.trial)
    if (!r.ids.length) return
    st.commit(r.doc, construct === 'outline' ? r.ids : selection)
    setOpen(null)
    sfx('place', { tone: 4 })
  }

  return (
    <div ref={dismiss.ref} className="action-bar panel" onPointerLeave={clear}>
      {EDIT_ACTIONS.filter(a => a.id === 'flipX' || a.id === 'flipY').map(a => <Tip key={a.id} content={<>{t(a.label)} <span className="kbd">{a.key}</span></>}>
        <button className="ab-btn" aria-label={t(a.label)} onClick={() => runEditAction(a.id)}><Icon name="mirror" /></button>
      </Tip>)}
      {constructs.map(c => {
        const variants = VARIANTS[c.id]?.filter(v => !v.unlock || v.unlock())
        const name = c.name
        if (variants && variants.length > 1) {
          return (
            <div key={c.id} className="ab-group">
              <Tip content={name}>
                <button className={`ab-btn ${open === c.id ? 'on' : ''}`} onClick={() => setOpen(open === c.id ? null : c.id)}
                  onPointerEnter={() => preview(c.id, variants[0].opts)} onPointerLeave={clear}>
                  <Icon name={c.icon} /><Icon name="chevronDown" size={10} />
                </button>
              </Tip>
              {open === c.id && (
                <div className="ab-pop panel">
                  {variants.map(v => (
                    <Tip key={v.key} content={() => deltaTip(`${name} ${v.label}`, c.id, v.opts)}>
                      <button className="ab-var" onPointerEnter={() => preview(c.id, v.opts)} onPointerLeave={clear} onClick={() => apply(c.id, v.opts)}>
                        {v.icon ? <Icon name={v.icon} size={16} /> : <span className="mono">{v.label}</span>}
                      </button>
                    </Tip>
                  ))}
                </div>
              )}
            </div>
          )
        }
        const opts = variants?.[0]?.opts ?? {}
        return (
          <Tip key={c.id} content={() => deltaTip(name, c.id, opts)}>
            <button data-guide={`act-${c.id}`} aria-label={name} className="ab-btn" onPointerEnter={() => preview(c.id, opts)} onPointerLeave={clear} onClick={() => apply(c.id, opts)}>
              <Icon name={c.icon} />
            </button>
          </Tip>
        )
      })}
      {constructs.length > 0 && <span className="ab-sep" />}
      <Tip content={<>{t('studio.act.guide')} <span className="kbd">{actionKey('guideSelection')}</span></>}>
        <button className={`ab-btn ${allGuide ? 'on' : ''}`} onClick={() => runEditAction('guideSelection')}><Icon name="guide" /></button>
      </Tip>
      {bound && (
        <Tip content={<>{t('studio.act.detach')} <span className="kbd">{actionKey('detach')}</span></>}>
          <button className="ab-btn" onClick={() => runEditAction('detach')}><Icon name="detach" /></button>
        </Tip>
      )}
      <Tip content={<>{t('studio.act.duplicate')} <span className="kbd">Ctrl D</span></>}>
        <button className="ab-btn" onClick={() => { const r = duplicateShapes(doc, selection, { x: 0.06, y: -0.06 }); st.commit(r.doc, r.ids); sfx('place', { tone: 2 }) }}><Icon name="duplicate" /></button>
      </Tip>
      <Tip content={<>{t('studio.act.copy')} <span className="kbd">Ctrl C</span></>}>
        <button className="ab-btn" onClick={() => copySelection()}><Icon name="copy" /></button>
      </Tip>
      <Tip content={<>{t('studio.act.delete')} <span className="kbd">Del</span></>}>
        <button className="ab-btn danger" onClick={() => { st.commit(deleteShapes(doc, selection), []); sfx('delete') }}><Icon name="trash" /></button>
      </Tip>
    </div>
  )
}
