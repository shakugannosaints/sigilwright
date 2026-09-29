import { R } from '../../core/registry'
import { ELEMENTS, type AnalysisLine, type SigilAnalysis } from '../../core/sigil/types'
import { fmt, fmtMul, fmtPct } from '../../core/math/format'
import { t } from '../../i18n'
import { game } from '../runtime'
import { useStudio } from './studioStore'
import { designRates } from './metrics'
import { useUI } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { ruleDesc } from '../kit/ruleText'
import type { ResonanceHint } from '../../core/sigil/resonance'

const PHASES = ['core', 'structure', 'global', 'load'] as const

function lineValue(l: AnalysisLine): string {
  if (l.phase === 'core') return l.count && l.count > 1 ? `×${l.count}` : ''
  if (l.phase === 'load') return l.mul !== undefined ? fmtMul(l.mul) : ''
  if (l.mul !== undefined) return fmtMul(l.mul)
  return ''
}

function Line({ l }: { l: AnalysisLine }) {
  const set = useStudio(s => s.set)
  const focus = useStudio(s => s.focusRule)
  const focusCodex = useUI(s => s.focusCodex)
  const rule = R.rules.get(l.rule)
  if (!rule) return null
  // Explore rules become active the moment they are noticed; until then they show as new.
  const fresh = !l.active && rule.discovery === 'explore'
  const pending = !l.active && !fresh
  const name = t(rule.nameKey)
  const detail = l.phase === 'core' ? t('studio.line.coreBase', { v: (l.value ?? 0).toFixed(2) }) : l.phase === 'global' && l.value !== undefined && l.rule === 'gl.rotation' ? t('studio.line.order', { n: l.value }) : l.count && l.count > 1 ? t('studio.line.count', { n: l.count }) : ''
  return (
    <Tip content={() => <TipBody title={t(rule.nameKey)} body={ruleDesc(rule)} flavor={rule.flavorKey ? t(rule.flavorKey) : undefined}
          extra={pending ? <div style={{ marginTop: 6, color: 'var(--ley)' }}>{t('studio.line.pending')}</div> : undefined} />}>
      <div className={`an-line ${l.active || fresh ? 'active' : ''} ${pending ? 'pending' : ''} ${fresh ? 'fresh' : ''} ${focus === l.rule ? 'focus' : ''}`}
        onPointerEnter={() => set({ focusRule: l.rule })} onPointerLeave={() => set({ focusRule: undefined })}
        onClick={() => { if (pending) focusCodex(l.rule) }}>
        <span className="an-ico"><Icon name={rule.icon} size={15} /></span>
        <span className="an-name">{name}</span>
        {fresh && <span className="chip gold an-new">{t('studio.line.new')}</span>}
        {detail && <span className="an-detail">{detail}</span>}
        <span className="an-val mono">{pending ? <Icon name="codex" size={13} /> : fresh ? '' : lineValue(l)}</span>
      </div>
    </Tip>
  )
}

function HintRow({ h }: { h: ResonanceHint }) {
  const set = useStudio(s => s.set)
  const title = t(h.kind === 'named' ? 'studio.resonance.named' : 'studio.resonance.rule')
  const dev = `${(h.deviation * 100).toFixed(h.deviation < 0.01 ? 2 : 1)}%`
  return (
    <Tip content={<TipBody title={title} body={t('studio.resonance.row', { d: dev })} />}>
      <div className="an-line hint" onPointerEnter={() => set({ focusShapes: h.shapes })} onPointerLeave={() => set({ focusShapes: undefined })}>
        <span className="an-ico"><Icon name="sigil" size={15} /></span>
        <span className="an-name">{title}</span>
        <span className="an-val mono">{dev}</span>
      </div>
    </Tip>
  )
}

function Resonance() {
  const hints = useStudio(s => s.hints)
  if (!hints.length) return null
  return (
    <div className="an-group">
      <div className="eyebrow an-eyebrow an-eyebrow-row">
        <span>{t('studio.resonance')}</span>
        <Help title={t('studio.resonance')}>{t('studio.resonance.help')}</Help>
      </div>
      {hints.map(h => <HintRow key={`${h.kind}:${h.id}`} h={h} />)}
    </div>
  )
}

export function AnalysisPanel({ analysis: a }: { analysis: SigilAnalysis }) {
  const nf = useUI(s => s.settings.numberFormat)
  const rates = designRates(a)
  const total = ELEMENTS.reduce((s, e) => s + rates[e], 0)
  const over = a.load > a.capacity
  const pct = Math.min(1, a.load / Math.max(1e-9, a.capacity))
  const k = game.stats.get('k')
  const inactive = a.features.shapes.filter(s => !s.active)
  const reasons = [...new Set(inactive.map(s => s.reason).filter(Boolean))] as string[]
  const empty = a.shapesTotal === 0

  return (
    <aside className="studio-analysis panel" data-guide="analysis">
      <div className="panel-title">
        <span>{t('studio.analysis')}</span>
        <span className="spacer" />
        <Help title={t('studio.analysis')}>{t('studio.analysis.help')}</Help>
      </div>
      <div className="an-head">
        <div className="an-kind">
          {empty ? <span className="chip">{t('studio.state.new')}</span> : <span className={`chip ${a.kind === 'generator' ? 'gold' : 'ley'}`}>{t(a.kind === 'generator' ? 'studio.kind.generator' : 'studio.kind.amplifier')}</span>}
          {a.kind === 'generator' && ELEMENTS.filter(e => a.output[e] > 0).map(e => <ResGlyph key={e} id={e} size={16} />)}
        </div>
        {a.kind === 'generator' || empty ? (
          <Tip content={<TipBody title={t('studio.output')} body={t('studio.output.help', { p: a.total.toFixed(3), k: k.toFixed(2) })} />}>
            <div className="an-big">
              <span className="mono">{empty ? '—' : fmt(total, nf, true)}</span><small>/s</small>
            </div>
          </Tip>
        ) : (
          <div className="an-amp">
            <Tip content={<TipBody title={t('studio.amp.m')} body={t('studio.amp.m.help')} />}>
              <div className="an-big"><span className="mono">{fmtMul(a.m)}</span></div>
            </Tip>
            <Tip content={<TipBody title={t('studio.amp.T')} body={t('studio.amp.T.help')} />}>
              <div className="an-sub mono">T {fmt(a.T * game.stats.get('ampT.mul'), nf, true)}/s</div>
            </Tip>
          </div>
        )}
        {a.kind === 'generator' && !empty && (
          <div className="an-els">
            {ELEMENTS.filter(e => rates[e] > 0).map(e => (
              <span key={e} className="an-el mono" style={{ color: `var(--${e})` }}>{t(`res.${e}`)} {fmt(rates[e], nf, true)}</span>
            ))}
            <span className="an-p mono">P {a.total.toFixed(3)}</span>
          </div>
        )}
      </div>

      <div className="an-load">
        <div className="an-load-row">
          <span>{t('studio.load')}</span>
          <Help title={t('studio.load')}>{t('studio.load.help')}</Help>
          <span className="spacer" />
          <span className={`mono ${over ? 'warn' : ''}`}>{a.load.toFixed(2)} / {a.capacity.toFixed(0)}</span>
        </div>
        <div className={`gauge ${over ? 'over' : ''}`}><i style={{ width: `${pct * 100}%` }} /></div>
        {over && <div className="an-eta mono">{t('studio.efficiency')} {fmtPct(a.eta)}</div>}
      </div>

      <div className="an-lines scroll">
        {PHASES.map(ph => {
          const lines = a.lines.filter(l => l.phase === ph && !(ph === 'load' && l.rule === 'ld.settle'))
          if (!lines.length) return null
          return (
            <div key={ph} className="an-group">
              <div className="eyebrow an-eyebrow">{t(`studio.phase.${ph}`)}</div>
              {lines.map(l => <Line key={l.rule} l={l} />)}
            </div>
          )
        })}
        {a.named.length > 0 && (
          <div className="an-group">
            <div className="eyebrow an-eyebrow">{t('studio.phase.named')}</div>
            {a.named.map(n => {
              const def = R.named.get(n.id)!
              return (
                <Tip key={n.id} content={<TipBody title={t(def.nameKey)} body={t(def.bonusKey)} flavor={t(def.flavorKey)} />}>
                  <div className="an-line active named"><span className="an-ico"><Icon name="stars" size={15} /></span><span className="an-name serif">{t(def.nameKey)}</span></div>
                </Tip>
              )
            })}
          </div>
        )}
        <Resonance />
        {empty && <div className="an-empty serif">{t('flavor.studio.empty')}</div>}
      </div>

      <div className="an-foot">
        <Tip content={<TipBody title={t('studio.shapes')} body={reasons.length ? reasons.map(r => t(`studio.reason.${r}`)).join('；') : t('studio.shapes.help')} />}>
          <span className="an-stat"><Icon name="studio" size={13} /> <span className="mono">{a.shapesActive}/{a.shapesTotal}</span></span>
        </Tip>
        <Tip content={<TipBody title={t('stat.precision')} body={t('studio.precision.help')} />}>
          <span className="an-stat"><Icon name="precision" size={13} /> <span className="mono">{fmtPct(game.stats.get('precision'))}</span></span>
        </Tip>
        <Tip content={<TipBody title={t('stat.symCap')} body={t('studio.symcap.help')} />}>
          <span className="an-stat"><Icon name="symcap" size={13} /> <span className="mono">{a.symmetry.n}/{game.stats.get('symCap')}</span></span>
        </Tip>
      </div>
    </aside>
  )
}
