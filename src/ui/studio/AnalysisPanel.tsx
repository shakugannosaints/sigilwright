import { GlossaryText } from '../kit/Tip'
import { PaintAnalysis } from './PaintControls'
import Decimal from 'break_eternity.js'
import { MobileSheet, openSheet } from '../kit/MobileSheet'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { R } from '../../core/registry'
import { discoveryResearchForRule } from '../../core/economy/research-discovery'
import { designDelta, pctDelta, productionDelta } from './delta'
import { statName } from '../kit/ruleText'
import { ELEMENTS, type AnalyzeContext, type AnalysisLine, type SigilAnalysis } from '../../core/sigil/types'
import { fmt, fmtLoad, fmtMul, fmtPct, fmtQuality } from '../../core/math/format'
import { curveRequirementText } from '../kit/calculations'
import { clauseSeparator, t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useStudio } from './studioStore'
import { SigilPurpose } from './SigilPurpose'
import { designRates, productionAnalysis, type ProductionAnalysis } from './metrics'
import { useUI } from '../store'
import { Help, TermTipBody, Tip, TipBody } from '../kit/Tip'
import { explanationSummary, referenceTargetForNamed, referenceTargetForRule } from '../codex/wikiReference'
import { Icon } from '../kit/Icon'
import { ResGlyph } from '../shell/TopBar'
import { ruleDesc } from '../kit/ruleText'
import { namedBonusText } from '../curio'
import type { ResonanceHint } from '../../core/sigil/resonance'
import { GlobalBonuses } from './GlobalBonuses'
import { designP } from '../../core/economy/game'
import { useDocumentAnalysis } from './useDocumentAnalysis'
import { amplifierCapacity } from '../../content/economy/nodes'
import type { useEconomicPreview } from './useEconomicPreview'
import type { EconomicDetail, EconomicPreview } from '../sigil/economicPreview'
import { nestSummary, type NestSummary, type SubInspection } from '../../core/sigil/sub-inspection'
import { SubarrayBreakdown } from './SubarrayBreakdown'
import { CoreOverlapBreakdown } from './CoreOverlapBreakdown'
import { AmplifierInkBreakdown, InkBreakdown } from './InkBreakdown'
import { RuleChanges } from './BonusChanges'
import { usePageSearchSource, type SearchSource } from '../kit/PageSearch'
import { coreLabels, relatedCoreIndices, studioSearchItems } from './search'

const PHASES = ['core', 'structure', 'global', 'derive', 'load'] as const

function lineValue(l: AnalysisLine, kind: SigilAnalysis['kind']): string {
  if (l.phase === 'core') return l.count && l.count > 1 ? `×${l.count}` : ''
  if (l.phase === 'derive') return l.value !== undefined ? `+P ${fmtQuality(l.value)}` : ''
  if (l.phase === 'load') return l.mul !== undefined ? fmtMul(l.mul) : ''
  if (kind === 'amplifier' && (l.ampWeightShare !== undefined || l.ampThroughputShare !== undefined)) {
    return [
      l.ampWeightShare ? t('studio.line.structureWeight', { value: fmt(l.ampWeightShare) }) : '',
      l.ampThroughputShare ? t('studio.line.structureThroughput', { value: fmt(l.ampThroughputShare) }) : '',
    ].filter(Boolean).join(' · ')
  }
  if (kind === 'amplifier' && (l.phase === 'global' || l.ampMul !== undefined)) {
    const mul = l.ampMul ?? l.mul
    const throughput = l.tMul !== undefined ? t('studio.line.throughput', { mul: fmtMul(l.tMul) }) : ''
    return throughput ? `${mul !== undefined && mul !== 1 ? `${fmtMul(mul)} · ` : ''}${throughput}` : mul !== undefined ? fmtMul(mul) : ''
  }
  if (l.mul !== undefined) return fmtMul(l.mul)
  return ''
}

function DeltaRow({ label, before, after, up, same = false, pct }: { label: string; before: string; after: string; up: boolean; same?: boolean; pct?: string }) {
  const color = same ? '' : up ? 'gold' : 'warn'
  return <div className="an-delta-row"><span>{label}</span><span className="an-delta-values mono">
    <span>{before} → <span className={color}>{after}</span></span>
    {pct && <span className={color}>({pct})</span>}
  </span></div>
}

function SinceSave({ a, production, detail, baseline, pending, changed }: {
  a: SigilAnalysis; production: ProductionAnalysis; detail?: EconomicDetail; baseline?: EconomicDetail; pending: boolean; changed: boolean
}) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const designId = useStudio(s => s.designId)
  const trial = useStudio(s => s.trial)
  const currentDoc = useStudio(s => s.doc)
  const doc = designId ? game.state.designs[designId]?.doc : undefined
  const base = useDocumentAnalysis(game, doc, designId, !trial && changed)
  if (trial || !changed) return null
  if (!base || pending) return <div className="an-delta"><div className="an-delta-row">
    <span className="eyebrow">{t('studio.delta')}</span><span className="dim" role="status">{t('studio.delta.pending')}</span>
  </div></div>
  const d = designDelta(base, a)
  const before = productionAnalysis(base, baseline), actual = productionDelta(game, before, production)
  const generator = !actual.kindChanged && production.kind === 'generator'
  const baseLoad = baseline?.inspection?.nodes[0].load ?? base.load, curLoad = detail?.inspection?.nodes[0].load ?? a.load
  const rate = (v: Decimal) => `${fmt(v, nf, true)}/s`
  const changedElements = actual.elements.filter(e => !e.same)
  return (
    <div className="an-delta">
      <div className="an-delta-row">
        <span className="eyebrow">{t('studio.delta')}</span>
        <Help title={t('studio.delta')} article="workshop-analysis" section="comparison">{t('studio.delta.help')}</Help>
        <span className="spacer" />
        {generator && <span className={`mono ${actual.output.same ? '' : actual.output.b.gte(actual.output.a) ? 'gold' : 'warn'}`}>{t('studio.delta.output')} {pctDelta(actual.output.a, actual.output.b, nf)}</span>}
      </div>
      {actual.kindChanged ? <DeltaRow label={t('studio.delta.kind')} before={t(`studio.kind.${before.kind}`)} after={t(`studio.kind.${production.kind}`)} up={true} />
        : generator ? <DeltaRow label={t('studio.delta.output')} before={rate(actual.output.a)} after={rate(actual.output.b)} up={actual.output.b.gte(actual.output.a)} same={actual.output.same} />
          : <>
            <DeltaRow label={t('studio.amp.m')} before={fmtMul(actual.m.a, nf)} after={fmtMul(actual.m.b, nf)} up={actual.m.b.gte(actual.m.a)} same={actual.m.same} pct={pctDelta(actual.m.a, actual.m.b, nf)} />
            <DeltaRow label={t('studio.amp.T')} before={rate(actual.throughput.a)} after={rate(actual.throughput.b)} up={actual.throughput.b.gte(actual.throughput.a)} same={actual.throughput.same} pct={pctDelta(actual.throughput.a, actual.throughput.b, nf)} />
            <DeltaRow label={t('coating.ampFollow')} before={`${actual.follow.a.mul(100).toNumber().toFixed(2)}%`} after={`${actual.follow.b.mul(100).toNumber().toFixed(2)}%`} up={actual.follow.b.gte(actual.follow.a)} same={actual.follow.same} />
            {actual.amplifierElements.filter(e => !e.same).map(e => <DeltaRow key={e.id} label={t('studio.ink.amp.element', { element: t(`res.${e.id}`) })}
              before={fmtMul(e.a, nf)} after={fmtMul(e.b, nf)} up={e.b.gte(e.a)} pct={pctDelta(e.a, e.b, nf)} />)}
          </>}
      <DeltaRow label={t('studio.geometry.quality')} before={fmtQuality(d.pa, nf)} after={fmtQuality(d.pb, nf)} up={d.pb >= d.pa} same={d.qualitySame} pct={pctDelta(d.pa, d.pb, nf)} />
      {Math.abs(baseLoad - curLoad) > 1e-9 && <DeltaRow label={t('studio.sub.localLoad')} before={baseLoad.toFixed(2)} after={curLoad.toFixed(2)} up={curLoad <= baseLoad} />}
      {generator && changedElements.length > 1 && <details className="an-delta-elements">
        <summary className="dim">{t('studio.delta.elements')}</summary>
        {changedElements.map(e => <DeltaRow key={e.id} label={t(`res.${e.id}`)} before={rate(e.a)} after={rate(e.b)} up={e.b.gte(e.a)} pct={pctDelta(e.a, e.b, nf)} />)}
      </details>}
      {doc && <RuleChanges before={base} after={a} saved={doc} doc={currentDoc} baseline={baseline?.inspection} inspection={detail?.inspection} />}
    </div>
  )
}

/** P → /s: logarithmic resonance, workshop output and element multipliers. */
function RateBreakdown({ a, total }: { a: SigilAnalysis & { economy?: EconomicPreview }; total: Decimal }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  if (a.total <= 0 || !total.gt(0)) return null
  const k = game.stats.get('k')
  // Resonance reads the geometric total (the inscription is a flat factor on top).
  const boost = new Decimal(a.economy?.geometricFour ?? a.geometricFour).div(10).add(1).log2().mul(Math.max(0, k - 1)).add(1)
  const g = game.stats.getD('output.mul')
  const els = ELEMENTS.filter(e => a.output[e] > 0 && e !== 'aether')
  const body = (
    <div className="an-bd">
      <div><span>{t('studio.bd.boost', { k: k.toFixed(2) })}</span><span className="mono">{fmtMul(boost)}</span></div>
      <div><span>{statName('output.mul')}</span><span className="mono">{fmtMul(g)}</span></div>
      {els.map(e => <div key={e}><span>{t('studio.bonuses.element', { name: `res.${e}` })}</span><span className="mono">{fmtMul(game.stats.getD(`${e}.mul`))}</span></div>)}
    </div>
  )
  return (
    <Tip content={<TipBody title={t('studio.bd.title')} body={t('studio.bd.help')} extra={body} facts={null} />}>
      <div className="an-rate-bd mono">{a.economy ? t('ui.text.33ca8a76bc', { p0: fmt(a.economy.total, nf, true) }) : `P ${fmtQuality(a.total, nf)}`} <span className="dim">·</span> {t('studio.bd.mul')} {fmtMul(total.div(a.economy?.total ?? a.total), nf)}</div>
    </Tip>
  )
}

function Line({ l, kind, ctx, nest, quality = false }: { l: AnalysisLine; kind: SigilAnalysis['kind']; ctx?: AnalyzeContext; nest?: NestSummary; quality?: boolean }) {
  useLocale()
  const set = useStudio(s => s.set)
  const val = lineValue(l, kind) + (l.active ? 'a' : '')
  const prev = useRef(val)
  const [flash, setFlash] = useState(false)
  useEffect(() => {
    if (prev.current === val) return
    prev.current = val
    setFlash(true)
    const id = setTimeout(() => setFlash(false), 1000)
    return () => clearTimeout(id)
  }, [val])
  const focused = useStudio(s => s.focusRule === l.rule)
  const revealed = useStudio(s => !!s.reveal?.rules.includes(l.rule))
  const focusCodex = useUI(s => s.focusCodex)
  const rule = R.rules.get(l.rule)
  if (!rule) return null
  // Explore rules become active the moment they are noticed; until then they show as new.
  const fresh = !l.active && rule.discovery === 'explore'
  const pending = !l.active && !fresh
  const name = t(rule.nameKey)
  const detail = nest ? t('studio.sub.nestCount', { instances: nest.instances, channels: nest.channelHits })
    : l.phase === 'core' ? t(quality ? 'studio.sub.coreBase' : 'studio.line.coreBase', { v: (l.value ?? 0).toFixed(2) })
    : l.ampWeightShare !== undefined ? t(l.rule === 'amp.align' ? 'studio.line.structureLayers' : 'studio.line.structureGroup', { n: l.count ?? 0 })
    : l.phase === 'global' && l.value !== undefined && l.rule === 'gl.rotation' ? t('studio.line.order', { n: Number.isFinite(l.value) ? l.value : '∞' }) : l.count && l.count > 1 ? t('studio.line.count', { n: l.count }) : ''
  return (
    <Tip content={() => <TipBody title={t(rule.nameKey)} body={ruleDesc(rule, kind, ctx)} target={referenceTargetForRule(rule.id)}
          extra={pending ? <div style={{ marginTop: 6, color: 'var(--ley)' }}>{t('studio.line.pending')}</div> : nest ? <p>{t('studio.sub.nestHelp')}{!nest.applied && ` ${t('studio.sub.structureLocked')}`}</p> : undefined} />}>
      <div className={`an-line ${nest ? 'has-subcount' : ''} ${l.active || fresh ? 'active' : ''} ${pending ? 'pending' : ''} ${fresh ? 'fresh' : ''} ${focused ? 'focus' : ''} ${flash ? 'changed' : ''} ${revealed ? 'revealed' : ''}`}
        onPointerEnter={() => set({ focusRule: l.rule })} onPointerLeave={() => set({ focusRule: undefined })}
        onClick={() => { if (pending) focusCodex(l.rule) }}>
        <span className="an-ico"><Icon name={rule.icon} size={15} /></span>
        <span className="an-name">{name}</span>
        {fresh && <span className="chip gold an-new">{t('studio.line.new')}</span>}
        {detail && <span className="an-detail">{detail}</span>}
        <span className="an-val mono">{pending ? <Icon name="codex" size={13} /> : fresh ? '' : lineValue(l, kind)}</span>
      </div>
    </Tip>
  )
}

function HintRow({ h }: { h: ResonanceHint }) {
  useLocale()
  const set = useStudio(s => s.set)
  const title = t(h.kind === 'named' ? 'studio.resonance.named' : 'studio.resonance.rule')
  const dev = `${(h.deviation * 100).toFixed(h.deviation < 0.01 ? 2 : 1)}%`
  return (
    <Tip content={<TipBody title={title} body={t('studio.resonance.row', { d: dev })} target={{ id: 'geometry', section: 'studio.resonance.help' }} />}>
      <div className="an-line hint" onPointerEnter={() => set({ focusShapes: h.shapes })} onPointerLeave={() => set({ focusShapes: undefined })}>
        <span className="an-ico"><Icon name="sigil" size={15} /></span>
        <span className="an-name">{title}</span>
        <span className="an-val mono">{dev}</span>
      </div>
    </Tip>
  )
}

function Resonance() {
  useLocale()
  const hints = useStudio(s => s.hints)
  if (!hints.length) return null
  return (
    <div className="an-group">
      <div className="eyebrow an-eyebrow an-eyebrow-row">
        <span>{t('studio.resonance')}</span>
        <Help title={t('studio.resonance')} article="geometry" section="studio.resonance.help">{t('studio.resonance.help')}</Help>
      </div>
      {hints.map(h => <HintRow key={`${h.kind}:${h.id}`} h={h} />)}
    </div>
  )
}

function CoreBreakdown({ a, nf }: { a: SigilAnalysis; nf: NonNullable<Parameters<typeof fmt>[1]> }) {
  useLocale()
  const [open, setOpen] = useState(false), [page, setPage] = useState(0)
  const section = useRef<HTMLDetailsElement>(null), scrolled = useRef(0), selectionSeen = useRef('')
  const doc = useStudio(s => s.doc), selection = useStudio(s => s.selection), hoverShape = useStudio(s => s.hoverShape)
  const target = useStudio(s => s.coreTarget), hoverCore = useStudio(s => s.coreHover)
  const set = useStudio(s => s.set), locate = useStudio(s => s.locateCore)
  const byId = useMemo(() => new Map(doc.shapes.map(s => [s.id, s])), [doc.shapes])
  const related = new Set(relatedCoreIndices(a, hoverShape ? [...selection, hoverShape] : selection))
  const selectionKey = selection.join('\0')
  const pages = Math.ceil(a.cores.length / 40), current = Math.min(page, Math.max(0, pages - 1))
  useEffect(() => {
    if (!open || target || selectionSeen.current === selectionKey) return
    selectionSeen.current = selectionKey
    const first = relatedCoreIndices(a, selection)[0]
    if (first !== undefined) setPage(Math.floor(first / 40))
  }, [open, target, selectionKey, a.cores])
  useLayoutEffect(() => {
    if (!target) { scrolled.current = 0; return }
    const index = a.cores.findIndex(c => c.core.id === target.id)
    if (index < 0 || !section.current) return
    const parent = section.current.parentElement?.closest('details.an-geometry') as HTMLDetailsElement | null
    if (parent) parent.open = true
    section.current.open = true
    setOpen(true); setPage(Math.floor(index / 40))
  }, [target, a.cores])
  useLayoutEffect(() => {
    if (!target || !open || scrolled.current === target.nonce) return
    const row = [...(section.current?.querySelectorAll<HTMLDetailsElement>('[data-core-id]') ?? [])].find(el => el.dataset.coreId === target.id)
    if (!row) return
    scrolled.current = target.nonce
    row.open = true
    row.querySelector('summary')?.scrollIntoView({ block: 'start' })
  }, [target, open, current, a.cores])
  return <details ref={section} className="an-bonus-section" onToggle={e => {
    if (e.target === e.currentTarget) setOpen(e.currentTarget.open)
  }}>
    <summary className="eyebrow an-eyebrow">{t('studio.geometry.coreBreakdown')} <Help title={t('studio.geometry.coreBreakdown')} article="workshop-analysis" section="cores">{t('studio.geometry.coreBrief')}</Help></summary>
    {open && <>
      {pages > 1 && <div className="an-bonus-sources">
        <button className="btn sm" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('studio.geometry.previousPage')}</button>
        <span className="mono">{current + 1} / {pages}</span>
        <button className="btn sm" disabled={current + 1 >= pages} onClick={() => setPage(current + 1)}>{t('studio.geometry.nextPage')}</button>
      </div>}
      {a.cores.slice(current * 40, (current + 1) * 40).map((c, i) => <details className={`an-bonus an-core ${related.has(current * 40 + i) ? 'related' : ''} ${hoverCore === c.core.id || target?.id === c.core.id ? 'focus' : ''}`} key={c.core.id} data-core-id={c.core.id}
        onPointerEnter={() => set({ coreHover: c.core.id })} onPointerLeave={() => set({ coreHover: undefined })}
        onFocus={() => set({ coreHover: c.core.id })} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) set({ coreHover: undefined }) }}>
        <summary><span className="an-core-title"><span>{t('studio.geometry.coreIndex', { n: current * 40 + i + 1, element: `res.${c.core.element}` })}</span>
          <span className="an-core-shapes dim">{coreLabels(c.core, byId)}</span></span><span className="mono">P {fmtQuality(c.value * (c.core.kind === 'sub' ? 1 : a.factors?.global ?? 1) * a.eta, nf)}</span>
          <button className="btn ghost icon an-core-locate" aria-label={t('studio.geometry.locateCore', { n: current * 40 + i + 1 })}
            onClick={e => { e.preventDefault(); e.stopPropagation(); locate(c.core.id) }}><Icon name="search" size={14} /></button></summary>
        <div className="an-bonus-sources">
          <div><span>{t('studio.parameter.base')}</span><span className="mono">{fmt(c.core.base, nf)}</span></div>
          {c.muls.map((m, j) => <div key={j}><span>{t(R.rules.must(m.rule).nameKey)}</span><span className="mono">{fmtMul(m.mul, nf)}</span></div>)}
          <div><span>{t('studio.geometry.globalFactor')}</span><span className="mono">{fmtMul(c.core.kind === 'sub' ? 1 : a.factors?.global ?? 1, nf)}</span></div>
          <div><span>{t('studio.efficiency')}</span><span className="mono">{fmtPct(a.eta)}</span></div>
        </div>
      </details>)}
    </>}
  </details>
}

export function AnalysisPanel({ analysis: geometry, pending: geometryPending = false, qualityPending = false, economic = { economy: undefined, inspection: undefined, baseline: undefined, pending: false, error: undefined }, compare = false }: { analysis: SigilAnalysis; pending?: boolean; qualityPending?: boolean; economic?: ReturnType<typeof useEconomicPreview>; compare?: boolean }) {
  const locale = useLocale()
  const [tab, setTab] = useState<'sigil' | 'global' | 'coating'>('sigil')
  const nf = useUI(s => s.settings.numberFormat)
  const trial = useStudio(s => s.trial)
  const doc = useStudio(s => s.doc), selfId = useStudio(s => s.designId)
  const searchSource = useMemo<SearchSource>(() => ({
    view: 'studio', scope: 'studio', title: t('nav.studio'),
    items: studioSearchItems(doc, geometryPending ? { ...geometry, cores: [] } : geometry, id => {
      const st = useStudio.getState(), shape = st.doc.shapes.find(s => s.id === id)
      if (!shape) return
      if (shape.guide && !st.showGuides) st.setGuideVisibility(true)
      st.setTool('select'); st.select([id]); st.set({ fitSelection: st.fitSelection + 1, labelsPinned: true })
    }, id => { setTab('sigil'); openSheet('studio'); useStudio.getState().locateCore(id) }),
  }), [doc.shapes, geometry, geometryPending, locale])
  usePageSearchSource(searchSource)
  const epoch = useUI(s => s.studioNonce)
  const previousEconomy = useRef<{ owner: typeof game; selfId?: string; epoch: number; economy: EconomicPreview; inspection?: SubInspection } | undefined>(undefined)
  useLayoutEffect(() => {
    if (economic.economy) previousEconomy.current = { owner: game, selfId, epoch, economy: economic.economy, inspection: economic.inspection }
  }, [game, selfId, epoch, economic.economy, economic.inspection])
  const old = previousEconomy.current
  const economy = economic.economy ?? (economic.pending && old?.owner === game && old.selfId === selfId && old.epoch === epoch ? old.economy : undefined)
  const inspection = economic.inspection ?? (economic.pending && old?.owner === game && old.selfId === selfId && old.epoch === epoch ? old.inspection : undefined)
  const pending = geometryPending || economic.pending || !!economic.error
  const settlement = inspection?.nodes[0]
  const a = productionAnalysis(geometry, { economy, inspection })
  const trialDef = trial ? R.trials.get(trial) : undefined
  const ctx = trialDef ? game.trialCtx(trialDef) : game.ctx()
  const rates = trial ? Object.fromEntries(ELEMENTS.map(e => [e, new Decimal(a.output[e])])) as Record<typeof ELEMENTS[number], Decimal> : designRates(a, game)
  const total = ELEMENTS.reduce((s, e) => s.add(rates[e]), new Decimal(0))
  const load = settlement?.load ?? a.load, capacity = settlement?.capacity ?? a.capacity, eta = settlement?.eta ?? a.eta
  const over = load > capacity
  const pct = Math.min(1, load / Math.max(1e-9, capacity))
  const nest = useMemo(() => inspection?.nodes[0].nest ?? nestSummary(geometry), [inspection, geometry])
  const k = game.stats.get('k')
  const inactive = a.features.shapes.filter(s => !s.active)
  const reasons = [...new Set(inactive.map(s => s.reason).filter(Boolean))] as string[]
  const empty = a.shapesTotal === 0
  const named = a.named.filter(n => !R.named.get(n.id)?.hidden || game.namedDiscovered(n.id) || game.namedCollected(n.id))
  const observations = (a.observations ?? []).filter(hit => game.state.rules[hit.rule] !== 'mastered' && !a.lines.some(line => line.rule === hit.rule))
  useEffect(()=>{if(!economy?.paint&&tab==='coating')setTab('sigil')},[economy?.paint,tab])
  const tabs = economy?.paint ? ['sigil','global','coating'] as const : ['sigil','global'] as const
  const totalLabel = trial ? `P ${fmtQuality(total, nf)}` : fmt(total, nf, true)
  const headline = empty ? '—' : a.kind === 'amplifier' ? fmtMul(a.m) : pending ? '…' : totalLabel
  const readout = <div className="an-big" style={{ '--readout-chars': headline.length } as CSSProperties}>
    <span className="mono">{headline}</span>{!trial && (empty || a.kind === 'generator') && <small>/s</small>}
  </div>

  const peek = (
    <span className="m-peek">
      <span className="m-peek-title">{t('studio.analysis')}</span>
      <span className="mono gold">{pending ? t('studio.analyzing') : empty ? '—' : a.kind === 'generator' ? totalLabel + (trial ? '' : '/s') : fmtMul(a.m)}</span>
      <span className={`mono m-peek-sub ${over ? 'warn' : ''}`}>{t(trial ? 'studio.load' : 'studio.sub.localLoad')} {pending ? '…' : fmtLoad(load, capacity)}</span>
    </span>
  )
  return (
    <MobileSheet id="studio" peek={peek}>
    <aside className="studio-analysis panel" data-guide="analysis" aria-busy={pending}>
      {economic.error && <p className="warn" role="status">{t('ui.text.6a827db068')}</p>}
      <div className="an-tabs" role="tablist" aria-label={t('studio.analysis')} onKeyDown={e => {
        e.stopPropagation()
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return
        e.preventDefault()
        const index = Math.max(0, tabs.findIndex(t => t === tab))
        const next = e.key === 'Home' ? tabs[0] : e.key === 'End' ? tabs[tabs.length-1] : tabs[(index + (e.key === 'ArrowLeft' ? tabs.length-1 : 1)) % tabs.length]
        setTab(next)
        document.getElementById(`studio-${next}-tab`)?.focus()
      }}>
        <button id="studio-sigil-tab" role="tab" tabIndex={tab === 'sigil' ? 0 : -1} aria-selected={tab === 'sigil'} aria-controls="studio-sigil-panel" onClick={() => setTab('sigil')}>{t('studio.bonuses.tab.sigil')}</button>
        <button id="studio-global-tab" role="tab" tabIndex={tab === 'global' ? 0 : -1} aria-selected={tab === 'global'} aria-controls="studio-global-panel" onClick={() => setTab('global')}>{t('studio.bonuses.tab.global')}</button>
        {economy?.paint && <button id="studio-coating-tab" role="tab" tabIndex={tab === 'coating' ? 0 : -1} aria-selected={tab === 'coating'} aria-controls="studio-coating-panel" onClick={() => setTab('coating')}>{t('coating.title')}</button>}
      </div>
      {tab === 'coating' && economy?.paint ? <div className="an-sigil-page scroll" role="tabpanel" id="studio-coating-panel" aria-labelledby="studio-coating-tab">
        {pending ? <p className="dim" role="status">{t('studio.analyzing')}</p> : <PaintAnalysis result={economy.paint} highlight={ids => useStudio.getState().set({ focusShapes: ids.map(id => id.split('/')[0]) })} />}
      </div> : tab === 'global' ? <GlobalBonuses analysis={a} pending={pending} /> : <div className="an-sigil-page scroll" role="tabpanel" id="studio-sigil-panel" aria-labelledby="studio-sigil-tab">
      <>
      <div className="panel-title">
        <span>{t(a.kind === 'processing' ? 'studio.analysis' : a.kind === 'amplifier' ? 'studio.amp.m' : trial ? 'studio.trial.quality' : 'studio.output.total')}</span>
        <span className="spacer" />
        <span className="an-updating dim" role="status">{pending ? t('studio.analyzing') : ''}</span>
        <Help title={t('studio.analysis')} article="workshop-analysis" section="cores">{t('studio.analysis.help')}</Help>
      </div>
      <div className="an-head">
        <div className="an-kind">
          {empty ? <span className="chip">{t('studio.state.new')}</span> : <SigilPurpose kind={a.kind} switchable={a.purposeSwitchable} pending={pending} />}
        </div>
        {a.kind==='processing'?<div className="ink-help-label dim"><span>{explanationSummary(t('processing.discovery'))}</span><Help title={t('studio.kind.processing')} article="ink-processing">{t('processing.help')}</Help></div>:a.kind === 'generator' || empty ? (
          <Tip content={<TipBody title={t(trial ? 'studio.trial.quality' : 'studio.output')} body={trial ? t('studio.bonuses.trial') : t('studio.output.help', { p: fmt(a.economy?.total ?? a.total, nf), k: k.toFixed(2) })} />}>
            {readout}
          </Tip>
        ) : (
          <div className="an-amp">
            <Tip content={<TermTipBody id="multiplier" />}>
              <div>{readout}
                {!trial && economy?.amplifierInk && <div className="an-sub dim">{t('studio.ink.amp.base')}</div>}</div>
            </Tip>
            <Tip content={<TermTipBody id="throughput" facts={!trial && game.stats.get('amp.follow') > 0 ? t('studio.amp.follow.help', { p: game.stats.get('amp.follow') * 100 }) : undefined} />}>
              <div className="an-sub mono">T {fmt(trial ? new Decimal(a.T) : amplifierCapacity({ stats: game.stats, analysis: a }), nf, true)}/s</div>
            </Tip>
            {!trial && (a.economy?.paint?.amplifier?.follow ?? 0) > 0 && <div className="an-sub mono">{t('coating.ampFollow')} +{((a.economy?.paint?.amplifier?.follow ?? 0)*100).toFixed(2)}%</div>}
          </div>
        )}
        {a.kind === 'generator' && !empty && (
          <div className="an-els">
            {ELEMENTS.filter(e => a.output[e] > 0 || rates[e].gt(0)).map(e => (
              <div key={e} className="an-el">
                <span className="an-el-name"><span aria-hidden="true"><ResGlyph id={e} size={14} /></span>{t(`res.${e}`)}</span>
                <span className="mono">{trial ? `P ${fmtQuality(rates[e], nf)}` : <>{fmt(rates[e], nf, true)}<span className="an-unit">/s</span></>}</span>
              </div>
            ))}
          </div>
        )}
        {!trial && a.kind === 'generator' && !empty && <RateBreakdown a={a} total={total} />}
      </div>
      <SinceSave a={geometry} production={a} detail={{ economy, inspection }} baseline={economic.baseline} pending={pending} changed={compare} />

      <div className="an-load">
        <div className="an-load-row">
          <span>{t(trial ? 'studio.load' : 'studio.sub.localLoad')}</span>
          <Help title={t(trial ? 'studio.load' : 'studio.sub.localLoad')} article={trial ? 'efficiency' : 'sub-transfer'} section={trial ? 'calculation' : 'inspection'}>{t(trial ? 'studio.load.help' : 'studio.sub.loadHelp')}</Help>
          <span className="spacer" />
          <span className={`mono ${over ? 'warn' : ''}`}>{pending ? '…' : fmtLoad(load, capacity)}</span>
        </div>
        <div className={`gauge ${over ? 'over' : ''}`}><i style={{ width: `${pct * 100}%` }} /></div>
        <div className={`an-eta ${over ? 'warn' : ''}`}><span>{t(trial ? 'studio.efficiency' : 'studio.sub.localEfficiency')}</span><span className="mono">{pending ? '…' : fmtPct(eta)}</span></div>
      </div>

      <div className="an-lines">
        {!trial && economy?.amplifierInk && <AmplifierInkBreakdown bonus={economy.amplifierInk} m={a.m} pending={pending} nf={nf}
          focus={ids => useStudio.getState().set({ focusShapes: pending ? undefined : ids })} />}
        {!trial && settlement?.ink && <InkBreakdown bonuses={settlement.ink} pending={pending} nf={nf}
          focus={ids => useStudio.getState().set({ focusShapes: pending ? undefined : ids })} />}
        {!trial && settlement?.overlap && <CoreOverlapBreakdown overlap={settlement.overlap} analysis={geometry} pending={pending}
          focus={ids => useStudio.getState().set({ focusShapes: pending ? undefined : ids })} />}
        {!trial && inspection && (settlement?.references.total ?? 0) > 0 && <SubarrayBreakdown inspection={inspection} pending={pending} nf={nf}
          name={id => game.state.designs[id]?.name ?? useStudio.getState().name}
          focus={ids => useStudio.getState().set({ focusShapes: pending ? undefined : ids })} />}
        {!empty && <details className="an-geometry">
          <summary className="an-load-row"><span>{t('studio.sub.qualityTitle')}</span><Help title={t('studio.sub.qualityTitle')} article="workshop-analysis" section="studio.sub.qualityHelp">{t('studio.sub.qualityBrief')}</Help><span className="spacer" /><span className="mono">P {pending ? '…' : fmtQuality(designP(geometry), nf)}</span></summary>
          {a.kind === 'generator' && qualityPending && !a.curveQuality && <div className="an-load-row dim" role="status">{t('studio.curve.contribution')} · {t('studio.analyzing')}</div>}
          {a.kind === 'generator' && a.curveQuality && <div className="an-curve">
            <div className="an-load-row"><span>{t('studio.curve.contribution')}</span><Help title={t('studio.curve.contribution')} article="workshop-analysis" section="studio.curve.benchmark">{t('studio.curve.brief')}</Help><span className="spacer" /><span className="mono">{pending ? '…' : fmtQuality(a.curveQuality.contribution, nf)}</span></div>
            <div className="an-load-row"><span>{t('studio.curve.share')}</span><span className="spacer" /><span className="mono">{pending ? '…' : fmtPct(a.curveQuality.share)}</span></div>
            <p className={`an-bonus-note ${a.curveQuality.eligible && a.curveQuality.contribution >= game.stats.get('unity.designP') ? 'gold' : 'dim'}`}><GlossaryText>
              {t(a.curveQuality.eligible && a.curveQuality.contribution >= game.stats.get('unity.designP') ? 'studio.curve.pass' : 'studio.curve.need', { requirements: curveRequirementText(game.stats.get('unity.designP'), nf) })}
            </GlossaryText></p>
          </div>}
          <details>
            <summary className="eyebrow an-eyebrow">{t('studio.geometry')}</summary>
            <div className="an-bonus-sources">
              <div><span>{t('studio.sub.qualityLoad')}</span><span className="mono">{fmtLoad(a.load, a.capacity)}</span></div>
              <div><span>{t('studio.sub.qualityEfficiency')}</span><span className="mono">{fmtPct(a.eta)}</span></div>
              <div><span>{t('studio.geometry.expandedLoad')}</span><span className="mono">{a.expandedLoad.toFixed(2)}</span></div>
              <div><span>{t('studio.geometry.cores')}</span><span className="mono">{a.cores.length}</span></div>
              <div><span>{t('studio.geometry.junctions')}</span><span className="mono">{a.junctions} / {ctx.junctionCap}</span></div>
              {a.kind === 'amplifier' && <div><span>{t('studio.geometry.weight')}</span><span className="mono">{fmt(a.weight, nf)}</span></div>}
            </div>
          </details>
          {a.kind === 'generator' && a.cores.length > 0 && <CoreBreakdown a={a} nf={nf} />}
          {a.kind === 'amplifier' && a.factors && <details className="an-bonus-section">
            <summary className="eyebrow an-eyebrow">{t('studio.geometry.ampBreakdown')} <Help title={t('studio.geometry.ampBreakdown')} article="amplifier" section="parameters">{t('studio.geometry.ampBrief')}</Help></summary>
            <div className="an-bonus-sources">
              <div><span>{t('studio.geometry.ampCoefficient')}</span><span className="mono">{fmt(a.factors.ampK, nf)}</span></div>
              <div><span>{t('studio.geometry.weight')}</span><span className="mono">{fmt(a.weight, nf)}</span></div>
              {!!a.factors.structureWeight && <div><span>{t('studio.geometry.structureWeight')}</span><span className="mono">+{fmt(a.factors.structureWeight, nf)}</span></div>}
              <div><span>{t('studio.geometry.ampFactor')}</span><span className="mono">{fmtMul(a.factors.amp, nf)}</span></div>
              <div><span>{t('studio.efficiency')}</span><span className="mono">{fmtPct(a.eta)}</span></div>
              <div><span>{t('studio.geometry.baseT')}</span><span className="mono">{fmt(a.factors.ampBaseT, nf)}</span></div>
              <div><span>{t('studio.geometry.throughputFactor')}</span><span className="mono">{fmtMul(a.factors.throughput, nf)}</span></div>
              {!!a.factors.structureThroughput && <div><span>{t('studio.geometry.structureThroughput')}</span><span className="mono">+{fmt(a.factors.structureThroughput, nf)}</span></div>}
            </div>
          </details>}
        </details>}
        {PHASES.map(ph => {
          const lines = a.lines.filter(l => l.phase === ph && !(ph === 'load' && l.rule === 'ld.settle'))
          if (!lines.length) return null
          return (
            <div key={ph} className="an-group">
              <div className="eyebrow an-eyebrow">{t(inspection && ph === 'core' ? 'studio.sub.coreTitle' : `studio.phase.${ph}`)}</div>
              {lines.map(l => <Line key={l.rule} l={l} kind={a.kind} ctx={ctx} quality={!!inspection} nest={l.rule === 'st.nest' ? nest : undefined} />)}
            </div>
          )
        })}
        {a.ins && (a.ins.houses.some(h => h.applies) || a.lines.some(l => l.phase === 'inscription')) && (
          <div className="an-group">
            <div className="eyebrow an-eyebrow">{t('studio.phase.inscription')}</div>
            {a.ins.houses.filter(h => h.applies).map(h => {
              const hd = R.houses.get(h.house)!
              const v = fmtMul(hd.target.kind === 'capacity' ? a.ins!.capacityMul : h.eff)
              return (
                <Tip key={h.house} content={t(`ins.fx.${hd.target.kind}`, { house: t(`ins.house.${h.house}`), cap: fmtMul(game.stats.get('ins.cap')) })}>
                  <div className="an-line active"><span className="an-ico ins-mark" style={{ color: hd.color }}>{hd.mark}</span><span className="an-name">{t(`ins.house.${h.house}`)}</span><span className="spacer" /><span className="mono">{v}</span></div>
                </Tip>
              )
            })}
            {a.lines.filter(l => l.phase === 'inscription').map(l => <Line key={l.rule} l={l} kind={a.kind} ctx={ctx} />)}
          </div>
        )}
        {named.length > 0 && (
          <div className="an-group">
            <div className="eyebrow an-eyebrow">{t('studio.phase.named')}</div>
            {named.map(n => {
              const def = R.named.get(n.id)!
              const collected = game.namedCollected(n.id)
              const ready = game.canCollectNamed(n.id)
              return (
                <Tip key={n.id} content={<TipBody title={t(def.nameKey)} body={t(def.descKey)} target={referenceTargetForNamed(def.id)} facts={collected ? namedBonusText(def.id) : `${t('named.collection.reward')} ${namedBonusText(def.id)}${clauseSeparator()}${t('named.collection.preview')}`} />}>
                  <button className={`an-line named ${collected ? 'active' : 'pending'}`} data-observed-named={n.id} onClick={() => useUI.getState().focusCodex(n.id)}>
                    <span className="an-ico"><Icon name="stars" size={15} /></span><span className="an-name serif">{t(def.nameKey)}</span><span className="spacer" />
                    <span className="dim">{t(collected ? 'named.collection.collected' : ready ? 'named.collection.ready' : 'named.collection.locked')}</span>
                  </button>
                </Tip>
              )
            })}

          </div>
        )}
        {!!observations.length && <div className="an-group">
          <div className="eyebrow an-eyebrow">{t('research.discovery.title')}</div>
          {observations.map(hit => {
            const rule = R.rules.must(hit.rule)
            const research = discoveryResearchForRule(hit.rule).find(r => !game.hasResearched(r.id))
            if (!research) return null
            return <Tip key={hit.rule} content={t('research.discovery.preview')}>
              <button className="an-line pending" data-observed-rule={hit.rule}
                onPointerEnter={() => useStudio.getState().set({ focusShapes: pending ? undefined : hit.highlight })}
                onPointerLeave={() => useStudio.getState().set({ focusShapes: undefined })}
                onFocus={() => useStudio.getState().set({ focusShapes: pending ? undefined : hit.highlight })}
                onBlur={() => useStudio.getState().set({ focusShapes: undefined })}
                onClick={() => useUI.getState().focusCodex(research.id)}>
                <span className="an-ico"><Icon name={rule.icon} size={15} /></span>
                <span className="an-name">{t(rule.nameKey)}</span><span className="spacer" />
                <span className="dim">{t('research.discovery.status')}</span>
              </button>
            </Tip>
          })}
        </div>}
        <Resonance />
        {empty && <div className="an-empty serif">{t('flavor.studio.empty')}</div>}
      </div>

      <div className="an-foot">
        <Tip content={<TipBody title={t('studio.shapes')} body={reasons.length ? reasons.map(r => t(`studio.reason.${r}`)).join(clauseSeparator()) : t('studio.shapes.help')} />}>
          <span className="an-stat"><Icon name="studio" size={13} /> <span className="mono">{a.shapesActive}/{a.shapesTotal}</span></span>
        </Tip>
        <Tip content={<TipBody title={t('stat.precision')} body={t('studio.precision.help')} />}>
          <span className="an-stat"><Icon name="precision" size={13} /> <span className="mono">{fmtPct(ctx.precision)}</span></span>
        </Tip>
        <Tip content={<TipBody title={t('stat.symCap')} body={t('studio.symcap.help')} />}>
          <span className="an-stat"><Icon name="symcap" size={13} /> <span className="mono">{Number.isFinite(a.symmetry.n) ? a.symmetry.n : '∞'}/{ctx.symCap}</span></span>
        </Tip>
      </div>
      </>
      </div>}
    </aside>
    </MobileSheet>
  )
}
