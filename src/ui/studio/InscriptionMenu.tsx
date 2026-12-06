import { useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { INSCRIPTION_MAX_CHARS, transliterate, type InscriptionLayout, type InscriptionSpec } from '../../core/sigil/inscription'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { fmtMul } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange } from '../store'
import { useEditorState, useStudio } from './studioStore'
import { useDismiss } from '../kit/useDismiss'
import { Icon } from '../kit/Icon'
import { referenceTargetForRule } from '../codex/wikiReference'
import { Help, Tip, TipBody } from '../kit/Tip'

const LAYOUTS: InscriptionLayout[] = ['mirror', 'ring', 'double', 'inner']
const MODE_KEY = ['ins.mode.0', 'ins.mode.1', 'ins.mode.2']

/** Inline glyph (editor and tooltips). */
export function GlyphIcon({ id, size = 18, color, dim }: { id?: string; size?: number; color?: string; dim?: boolean }) {
  const g = id ? R.glyphs.get(id) : undefined
  const c = color ?? (g ? R.houses.get(g.house)?.color : undefined) ?? 'var(--gold)'
  return (
    <svg width={size} height={size} viewBox="-1 -1 14 14" className="glyph-ico" aria-hidden style={{ opacity: dim ? 0.3 : 1 }}>
      <path d={g ? g.d : 'M6.7 6A0.7 0.7 0 1 1 5.3 6A0.7 0.7 0 1 1 6.7 6'} fill="none" stroke={c} strokeWidth={1} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export const glyphLabel = (id: string) => {
  const g = R.glyphs.get(id)!
  return t('ins.glyph.label', { house: t(`ins.house.${g.house}`), mode: t(MODE_KEY[g.mode]), letter: g.latin[0] })
}

export const insUnlocked = () => game.stats.get('ins.slots') > 0

/** The studio's «铭文» popover: write the ring inscription, see its glyphs and effects. */
export function InscriptionMenu({ analysis }: { analysis: SigilAnalysis }) {
  useLocale()
  useGameChange()
  const [open, setOpen] = useState(false)
  const [palette, setPalette] = useState(false)
  const dis = useDismiss(open, () => setOpen(false))
  const st = useEditorState()
  const input = useRef<HTMLInputElement>(null)
  const spec: InscriptionSpec = st.doc.ins ?? { text: '' }
  const tokens = useMemo(() => transliterate(spec.text), [spec.text])
  if (!insUnlocked()) return null
  const slots = game.stats.get('ins.slots')
  const cap = game.stats.get('ins.cap')
  const glyphs = tokens.filter(x => x.glyph).length
  const ins = analysis.ins
  const layoutOn = game.state.research.includes('r.ins.layout')
  const freeOn = game.state.research.includes('r.ins.free')

  const withSpec = (doc: SigilDoc, p: Partial<InscriptionSpec>): SigilDoc => {
    const next = { ...(doc.ins ?? { text: '' }), ...p }
    if (next.text) return { ...doc, ins: next }
    const { ins: _old, ...rest } = doc
    return rest
  }
  const live = (p: Partial<InscriptionSpec>, persist = false) => st.live(withSpec(useStudio.getState().doc, p), persist)
  const commit = (p: Partial<InscriptionSpec> = {}) => useStudio.getState().commit(withSpec(useStudio.getState().doc, p))
  const append = (s: string) => {
    const text = [...(spec.text + s)].slice(0, INSCRIPTION_MAX_CHARS).join('')
    commit({ text })
  }
  const slider = (key: 'start' | 'size' | 'offset', min: number, max: number, step: number, def: number, fmt: (v: number) => string) => (
    <label className="ins-slider">
      <span className="dim">{t(`ins.free.${key}`)}</span>
      <input type="range" min={min} max={max} step={step} value={spec[key] ?? def}
        onPointerDown={() => useStudio.getState().snapshot()} onChange={e => live({ [key]: Number(e.target.value) })}
        onPointerUp={() => commit()} onKeyUp={() => commit()} />
      <span className="mono">{fmt(spec[key] ?? def)}</span>
    </label>
  )
  let gi = 0
  return (
    <div className={`design-menu ins-menu${open ? ' is-open' : ''}`} {...dis}>
      <Tip content={<TipBody title={t('ins.title')} body={t('ins.help')} target={{ id: 'inscription', section: 'calculation' }} />}>
        <button data-guide="inscription" aria-expanded={open} className={`btn ghost sm ${spec.text ? 'on' : ''}`} onClick={() => { setOpen(!open); if (!open) setTimeout(() => input.current?.focus(), 0) }}>
          <Icon name="ins" size={14} />{t('ins.button')}<Icon name="chevronDown" size={12} />
        </button>
      </Tip>
      {open && (
        <div className="dm-pop panel ins-pop">
          <div className="ins-head">
            <span className="eyebrow">{t('ins.title')}</span>
            <span className="spacer" />
            <Tip content={t('ins.slots.help', { n: slots })}><span className={`mono ${glyphs > slots ? 'warn' : 'dim'}`}>{t('ins.count', { n: Math.min(glyphs, slots), m: slots })}</span></Tip>
            <Help title={t('ins.title')} article="inscription" section="calculation">{t('ins.help.full')}</Help>
          </div>
          <input ref={input} aria-label={t('ins.title')} className="ins-input serif" value={spec.text} spellCheck={false} maxLength={INSCRIPTION_MAX_CHARS} placeholder={t('ins.placeholder')}
            onFocus={() => useStudio.getState().snapshot()} onChange={e => live({ text: e.target.value }, true)} onBlur={() => commit()}
            onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur() }} />
          <div className="ins-strip">
            {tokens.length === 0 && <span className="dim">{t('ins.empty')}</span>}
            {tokens.map((tok, i) => {
              if (!tok.glyph) return <span key={i} className="ins-div">·</span>
              const live = gi++ < slots
              return (
                <Tip key={i} content={<><b>{tok.src}</b> → {glyphLabel(tok.glyph)}</>}>
                  <span className="ins-cell"><GlyphIcon id={tok.glyph} dim={!live} /></span>
                </Tip>
              )
            })}
          </div>
          {ins && ins.houses.length > 0 && (
            <div className="ins-fx">
              {ins.houses.map(h => {
                const hd = R.houses.get(h.house)!
                return (
                  <Tip key={h.house} label={t('ins.house.'+h.house)} target={{ id: 'inscription', section: 'calculation' }} content={t(h.applies ? `ins.fx.${hd.target.kind}` : `ins.fx.need.${hd.target.kind}`, { house: t(`ins.house.${h.house}`), cap: fmtMul(cap) })}>
                    <span className={`chip ins-chip ${h.applies ? '' : 'faint'}`} style={{ ['--hc' as string]: hd.color }}>
                      {hd.mark} {fmtMul(hd.target.kind === 'capacity' ? ins.capacityMul : h.applies ? h.eff : h.mul)}
                      {h.applies && h.mul > h.eff + 1e-9 && <span className="dim"> · {t('ins.capped')}</span>}
                    </span>
                  </Tip>
                )
              })}
              {analysis.lines.filter(l => l.phase === 'inscription' && l.active).map(l => (
                <Tip key={l.rule} label={t('rule.'+l.rule)} target={referenceTargetForRule(l.rule)} content={t(`rule.${l.rule}.desc`, R.rules.get(l.rule)?.params?.(game.ctx()) ?? {})}>
                  <span className="chip ins-chip gram">{t(`rule.${l.rule}`)}{l.mul ? ` ${fmtMul(l.mul)}` : ''}</span>
                </Tip>
              ))}
            </div>
          )}
          <div className="ins-tools">
            <button className={`btn ghost sm ${palette ? 'on' : ''}`} aria-expanded={palette} onClick={() => setPalette(!palette)}><Icon name="ins" size={13} />{t('ins.palette')}</button>
            <span className="spacer" />
            {spec.text && <button className="btn ghost sm" onClick={() => commit({ text: '' })}><Icon name="trash" size={13} />{t('ins.clear')}</button>}
          </div>
          {palette && (
            <div className="ins-palette">
              {[...R.houses.all()].sort((a, b) => a.order - b.order).map(h => (
                <div key={h.id} className="ins-pal-row">
                  <span className="ins-pal-mark" style={{ color: h.color }}>{h.mark}</span>
                  {R.glyphs.all().filter(g => g.house === h.id).sort((a, b) => a.mode - b.mode).map(g => (
                    <Tip key={g.id} content={glyphLabel(g.id)}>
                      <button className="ins-pal-btn" aria-label={glyphLabel(g.id)} onClick={() => append(g.latin[0])}><GlyphIcon id={g.id} size={23} /></button>
                    </Tip>
                  ))}
                </div>
              ))}
              <Tip content={t('ins.divider')}><button className="ins-pal-btn ins-pal-div" aria-label={t('ins.divider')} onClick={() => append(' ')}><GlyphIcon size={23} color="var(--text-1)" /></button></Tip>
            </div>
          )}
          {layoutOn && (
            <div className="ins-layouts seg">
              {LAYOUTS.map(l => (
                <button key={l} className={(spec.layout ?? 'mirror') === l ? 'on' : ''} disabled={!spec.text} onClick={() => commit({ layout: l })}>{t(`ins.layout.${l}`)}</button>
              ))}
            </div>
          )}
          {freeOn && spec.text && (
            <div className="ins-free">
              {slider('start', -180, 180, 5, 0, v => `${v}°`)}
              {slider('size', 0.7, 1.4, 0.05, 1, v => `${Math.round(v * 100)}%`)}
              {slider('offset', -0.06, 0.06, 0.005, 0, v => `${v > 0 ? '+' : ''}${Math.round(v * 1000)}`)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
