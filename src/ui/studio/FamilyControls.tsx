import { useState } from 'react'
import { applyConstruct, resolveDoc, updateShape } from '../../core/sigil/ops'
import { hasInput, isFamilyShape, type FamilyResult } from '../../core/sigil/family'
import type { ShapeDef, SigilDoc } from '../../core/sigil/types'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useEditorState, useStudio } from './studioStore'
import { useGameChange, useUI } from '../store'

export const familyTemplates = (self?: string) => game.state.designOrder.filter(id => id !== self && !game.state.designs[id].unresolved &&
  game.state.designs[id].doc.shapes.some(hasInput) && !game.state.designs[id].doc.shapes.some(isFamilyShape))
  .map(id => ({ id, did: Number(id.slice(1)), name: game.state.designs[id].name }))

/** Input annotations change the program, without propagating a property edit through an inverse binding. */
export function annotateFamily(doc: SigilDoc, id: string, key: string, value: number): SigilDoc {
  const next = structuredClone(doc), s = next.shapes.find(s => s.id === id)
  if (!s) return doc
  if (value) s.p[key] = value; else delete s.p[key]
  if (value && (key === 'inputCenter' || key === 'inputRadius')) delete s.bind
  return resolveDoc(next)
}

export function FamilyFields({ shape }: { shape: ShapeDef }) {
  useLocale(); useGameChange()
  const st = useEditorState(), [mapper, setMapper] = useState(0)
  if (!game.state.flags['infinity.rank']) return null
  const circles = st.doc.shapes.filter(s => s.prim === 'circle')
  const annotation = (key: string, value: number) => st.commit(annotateFamily(st.doc, shape.id, key, value), st.selection)
  const param = (key: string, value: number) => st.commit(updateShape(st.doc, shape.id, { ...shape.p, [key]: value }), st.selection)
  const circleOptions = circles.map(s => <option key={s.id} value={s.seq}>{s.name || t('prim.circle')} #{s.seq}</option>)
  if (isFamilyShape(shape)) return <div className="family-fields">
    <label className="prop-field wide"><span>{t('family.template')}</span><select className="field" value={shape.p.did} onChange={e => param('did', Number(e.target.value))}>
      <option value={0}>{t('family.choose')}</option>{familyTemplates(st.designId).map(d => <option key={d.id} value={d.did}>{d.name}</option>)}
    </select></label>
    <button className="btn sm" disabled={!game.state.designs[`d${shape.p.did}`]} onClick={() => useUI.getState().openStudio(`d${shape.p.did}`)}>{t('family.editTemplate')}</button>
    <label className="prop-field wide"><span>{t('family.seed')}</span><select className="field" value={shape.p.seed} onChange={e => param('seed', Number(e.target.value))}><option value={0}>{t('family.choose')}</option>{circleOptions}</select></label>
    {shape.prim === 'sequence' && <label className="prop-field wide"><span>{t('family.anchor')}</span><select className="field" value={shape.p.anchor} onChange={e => param('anchor', Number(e.target.value))}><option value={0}>{t('family.choose')}</option>{circleOptions}</select></label>}
    {shape.prim === 'limit' && game.hasResearch('r.infinity.solutions') && <label className="family-check"><input type="checkbox" checked={shape.p.all === 1} onChange={e => param('all', e.target.checked ? 1 : 0)} />{t('family.all')}</label>}
    <p className="dim">{t('family.containerHelp')}</p>
  </div>
  const centered = 'cx' in shape.p && 'cy' in shape.p && !isFamilyShape(shape) && shape.prim !== 'sub'
  if (!centered) return null
  return <div className="family-fields">
    {shape.bind ? <p className="dim">{t('family.bindingHelp')}</p> : <>
    <label className="prop-field wide"><span>{t('family.inputCenter')}</span><select className="field" value={shape.p.inputCenter ?? 0} onChange={e => annotation('inputCenter', Number(e.target.value))}>
      <option value={0}>{t('family.fixed')}</option><option value={1}>{t('family.inputOne')}</option>
    </select></label>
    {('r' in shape.p || 'R' in shape.p) && <label className="prop-field wide"><span>{t('family.inputRadius')}</span><select className="field" value={shape.p.inputRadius ?? 0} onChange={e => annotation('inputRadius', Number(e.target.value))}>
      <option value={0}>{t('family.fixed')}</option><option value={1}>{t('family.inputOne')}</option>
    </select></label>}
    <p className="dim">{t('family.inputHelp')}</p>
    </>}
    {game.hasResearch('r.infinity.transfer') && shape.prim === 'circle' && shape.p.inputCenter === 1 && <>
      <label className="prop-field wide"><span>{t('family.mapper')}</span><select className="field" value={mapper} onChange={e => setMapper(Number(e.target.value))}><option value={0}>{t('family.choose')}</option>{circles.filter(s => s.id !== shape.id && !s.bind && !hasInput(s)).map(s => <option key={s.id} value={s.seq}>{s.name || t('prim.circle')} #{s.seq}</option>)}</select></label>
      <button className="btn sm" disabled={!mapper} onClick={() => {
        const result = applyConstruct(st.doc, shape.id, 'advance', { mapper })
        let doc = result.doc
        for (const id of result.ids) doc = annotateFamily(doc, id, 'familyOutput', 1)
        st.commit(doc, result.ids)
      }}>{t('family.createOutput')}</button>
    </>}
    {shape.prim === 'circle' && shape.bind?.construct === 'advance' && game.hasResearch('r.infinity.transfer') &&
      <label className="family-check"><input type="checkbox" checked={shape.p.familyOutput === 1} onChange={e => annotation('familyOutput', e.target.checked ? 1 : 0)} />{t('family.output')}</label>}
  </div>
}

export function FamilyReport({ families }: { families?: { shape: string; result: FamilyResult }[] }) {
  useLocale()
  const selected = useStudio(s => s.familyPreview)
  if (!families?.length) return null
  return <div className="family-reports">{families.map(({ shape, result: f }) => <div key={shape} className="family-report" data-family-report={shape}>
    <strong>{t(`family.mode.${f.mode}`)} <span className="mono gold">{f.rank === 2 ? 'ℵ₁' : f.rank === 1 ? 'ℵ₀' : '—'}</span></strong>
    {f.problem ? <p className="warn" role="status">{t(`family.problem.${f.problem}`)}</p> : <>
      <p>{t(f.rank === 2 ? 'family.certified' : f.feedback ? 'family.feedbackActive' : 'family.sequenceActive')}</p>
      {f.limit && <p className="mono">{t('family.limitPoint', { x: Number(f.limit.x.toFixed(5)), y: Number(f.limit.y.toFixed(5)) })}</p>}
      <label className="prop-field wide"><span>{t('family.preview')}</span><select className="field" value={Math.min(selected, f.samples.length - 1)} onChange={e => useStudio.getState().set({ familyPreview: Number(e.target.value) })}>
        {f.samples.map((sample, i) => <option key={i} value={i}>{t(f.mode === 'sequence' ? 'family.layer' : 'family.member', { n: i + 1 })} · {sample.total.toPrecision(3)} /s</option>)}
      </select></label>
      <p className="dim">{t('family.projectionHelp')}</p>
    </>}
  </div>)}</div>
}
