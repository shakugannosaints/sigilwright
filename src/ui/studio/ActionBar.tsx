import { useState, type ReactNode } from 'react'
import { R } from '../../core/registry'
import { copySelection } from './clipboard'
import { applyConstruct, deleteShapes, detachShapes, duplicateShapes, setGuide } from '../../core/sigil/ops'
import type { Params, SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { fmtMul } from '../../core/math/format'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useEditorState } from './studioStore'
import { Icon } from '../kit/Icon'
import { Tip } from '../kit/Tip'
import { sfx } from '../audio/sfx'
import { designRate } from './metrics'
import { useUI } from '../store'
import { fmt } from '../../core/math/format'
import { useDocumentAnalysis } from './useDocumentAnalysis'

interface Variant { key: string; label: string; icon?: string; opts: Params; unlock?: () => boolean }

const VARIANTS: Record<string, Variant[]> = {
  inscribe: [
    { key: '3', label: '△', icon: 'tri', opts: { sides: 3 } },
    { key: '4', label: '□', icon: 'square', opts: { sides: 4, rot: Math.PI / 4 }, unlock: () => game.isUnlocked('prim', 'square') },
    { key: '6', label: '⬡', icon: 'hex', opts: { sides: 6 }, unlock: () => game.isUnlocked('prim', 'hex') },
  ],
  rotate: [2, 3, 4, 5, 6, 8].map(n => ({ key: String(n), label: `×${n}`, opts: { n } })),
  mirror: [
    { key: 'v', label: '│', opts: { axis: Math.PI / 2 } },
    { key: 'h', label: '─', opts: { axis: 0 } },
  ],
  ring: [
    { key: '1.2', label: '1.2', opts: { f: 1.2 } },
    { key: '1.5', label: '1.5', opts: { f: 1.5 } },
    { key: '2', label: '2', opts: { f: 2 } },
  ],
}

function applyAll(doc: SigilDoc, ids: string[], construct: string, opts: Params): { doc: SigilDoc; ids: string[] } {
  let d = doc
  const made: string[] = []
  for (const id of ids) {
    const src = d.shapes.find(s => s.id === id)
    if (!src) continue
    const def = R.constructs.must(construct)
    const fam = R.primitives.must(src.prim).family
    if (!def.accepts(src, fam)) continue
    const r = applyConstruct(d, id, construct, opts)
    d = r.doc
    made.push(...r.ids)
  }
  return { doc: d, ids: made }
}

function ConstructDelta({ name, doc, id, before }: { name: string; doc: SigilDoc; id?: string; before: SigilAnalysis }) {
  const nf = useUI(s => s.settings.numberFormat), a = useDocumentAnalysis(game, doc, id)
  if (!a) return <><div className="tip-title">{name}</div><div role="status">{t('analysis.updating')}</div></>
  const rate = designRate(a), baseRate = designRate(before)
  return <>
    <div className="tip-title">{name}</div>
    {a.kind === 'amplifier' ? <div className="mono">{fmtMul(before.m)} → {fmtMul(a.m)}</div>
      : <div className="mono" style={{ color: rate.gt(baseRate.mul(1 + 1e-9)) ? 'var(--ok)' : rate.lt(baseRate.mul(1 - 1e-9)) ? 'var(--warn)' : undefined }}>{fmt(baseRate, nf, true)} → {fmt(rate, nf, true)} /s</div>}
    <div className="dim mono">{t('studio.load')} {a.load.toFixed(2)} / {a.capacity.toFixed(0)}</div>
  </>
}

export function ActionBar({ analysis }: { analysis: SigilAnalysis }) {
  const st = useEditorState()
  const [open, setOpen] = useState<string | null>(null)
  const { doc, selection } = st
  const shapes = doc.shapes.filter(s => selection.includes(s.id))
  if (!shapes.length) return null

  const constructs = R.constructs.all().filter(c => game.isUnlocked('construct', c.id) && shapes.some(s => c.accepts(s, R.primitives.must(s.prim).family)))
  const bound = shapes.some(s => s.bind)
  const allGuide = shapes.every(s => s.guide)

  const deltaTip = (name: string, construct: string, opts: Params): ReactNode => {
    const r = applyAll(doc, selection, construct, opts)
    return <ConstructDelta name={name} doc={r.doc} id={st.designId} before={analysis} />
  }
  const preview = (construct: string, opts: Params) => {
    const r = applyAll(doc, selection, construct, opts)
    st.set({ preview: { doc: r.doc, ids: r.ids } })
  }
  const clear = () => st.set({ preview: undefined })
  const apply = (construct: string, opts: Params) => {
    const r = applyAll(doc, selection, construct, opts)
    if (!r.ids.length) return
    st.commit(r.doc, selection)
    setOpen(null)
    sfx('place', { tone: 4 })
  }

  return (
    <div className="action-bar panel" onPointerLeave={e => { clear(); if (e.pointerType !== 'touch') setOpen(null) }}>
      {constructs.map(c => {
        const variants = VARIANTS[c.id]?.filter(v => !v.unlock || v.unlock())
        const name = t(c.nameKey)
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
            <button data-guide={`act-${c.id}`} className="ab-btn" onPointerEnter={() => preview(c.id, opts)} onPointerLeave={clear} onClick={() => apply(c.id, opts)}>
              <Icon name={c.icon} />
            </button>
          </Tip>
        )
      })}
      {constructs.length > 0 && <span className="ab-sep" />}
      <Tip content={t('studio.act.guide')}>
        <button className={`ab-btn ${allGuide ? 'on' : ''}`} onClick={() => { st.commit(setGuide(doc, selection, !allGuide), selection); sfx('toggle') }}><Icon name="guide" /></button>
      </Tip>
      {bound && (
        <Tip content={t('studio.act.detach')}>
          <button className="ab-btn" onClick={() => { st.commit(detachShapes(doc, selection), selection); sfx('toggle') }}><Icon name="detach" /></button>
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
