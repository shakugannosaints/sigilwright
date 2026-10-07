import { useEffect, useRef, useState } from 'react'
import { t } from '../../i18n'
import { fmt } from '../../core/math/format'
import { availableColor, infinityAnalysis, traceInfinity } from '../../core/infinity/analysis'
import { cloneProgram, type InfinityPortal, type InfinityProgram, type InkColor } from '../../core/infinity/model'
import { canResearchInfinity, deployInfinity, editInfinity, INFINITY_RESEARCH, researchCondition, researchInfinity, saveInfinityPattern, selectInfinityPath } from '../../core/infinity/progression'
import { game, saveNow } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { InfinityCanvas, INK_COLORS } from './InfinityCanvas'
import { analyzeThreshold, THRESHOLD_RESEARCH } from '../../core/infinity/threshold'
import { ThresholdPanel, ThresholdReadout } from './ThresholdPanel'
import { N0Rite } from './N0Rite'
import './infinity.css'

function NumberField({ label, value, min, max, step, onChange }: { label: string; value: number; min: number; max: number; step: number; onChange(n: number): void }) {
  return <label className="inf-number"><span>{label}</span><input type="number" min={min} max={max} step={step} value={Number(value.toFixed(3))}
    onChange={e => { const n = e.currentTarget.valueAsNumber; if (Number.isFinite(n)) onChange(Math.max(min, Math.min(max, n))) }} /></label>
}

export function InfinityWorkshop() {
  useGameChange(); useTicker(2)
  const nf = useUI(s => s.settings.numberFormat)
  const [moduleId, setModule] = useState('A'), [selected, setSelected] = useState('p1'), [paint, setPaint] = useState<InkColor>('gold')
  const [depth, setDepth] = useState(3), [tab, setTab] = useState<'edit' | 'research'>('research')
  const [notice, setNotice] = useState(''), [rite, setRite] = useState(false)
  const panelRef = useRef<HTMLElement>(null), canvasRef = useRef<HTMLDivElement>(null)
  const history = useRef<InfinityProgram[]>([]), pendingSave = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => () => { if (pendingSave.current) { clearTimeout(pendingSave.current); saveNow() } }, [])
  useEffect(() => { if (!game.state.infinity?.unlocked) useUI.getState().setView('blueprint') }, [])
  useEffect(() => {
    if (!rite) return
    const dismiss = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setRite(false)
      // This acknowledgement dialog has one action; keep keyboard focus on it.
      if (e.key === 'Tab') { e.preventDefault(); document.getElementById('inf-rite-action')?.focus() }
    }
    window.addEventListener('keydown', dismiss); return () => window.removeEventListener('keydown', dismiss)
  }, [rite])
  const s = game.state.infinity
  if (!s?.unlocked) return null
  const prelude = s.reachedN0 === undefined, threshold = prelude ? analyzeThreshold(game) : undefined
  const program = s.draft, module = program.modules.find(m => m.id === moduleId) ?? program.modules[0]
  const portal = module.portals.find(p => p.id === selected)
  const analysis = infinityAnalysis(program, s.studies), running = infinityAnalysis(s.active, s.studies)
  const displayPortals = threshold?.portals ?? analysis.portals
  const check = displayPortals.find(e => e.module === module.id && e.portal.id === selected)
  const reasonKey = (reason?: string) => prelude && reason === 'attenuation' ? 'infinity.threshold.loss' : reason ? `infinity.reason.${reason}` : prelude ? 'infinity.threshold.localValid' : 'infinity.reason.live'
  const dirty = JSON.stringify(program) !== JSON.stringify(s.active)
  const next = INFINITY_RESEARCH.find(r => !s.studies.includes(r.id) && !['compensation', 'outlets'].includes(r.id))
  function persist() { clearTimeout(pendingSave.current); pendingSave.current = setTimeout(() => { pendingSave.current = undefined; saveNow() }, 400) }
  function update(change: (p: InfinityProgram) => void, remember = true) {
    const before = game.state.infinity!.draft, after = cloneProgram(before)
    change(after)
    if (JSON.stringify(before) === JSON.stringify(after)) return
    if (editInfinity(game, after)) {
      if (remember) history.current = [...history.current.slice(-19), before]
      setNotice(''); persist()
    }
  }
  function modifyPortal(patch: Partial<InfinityPortal>, id = selected, remember = true) {
    update(p => { const e = p.modules.find(m => m.id === module.id)?.portals.find(e => e.id === id); if (e) Object.assign(e, patch) }, remember)
  }
  const colors = (['gold', 'blue', 'red'] as const).filter(c => availableColor(c, s.studies))
  const trace = traceInfinity(s.active, s.studies, s.path)
  return <section className="view infinity-view" aria-label={t('infinity.title')}>
    <header className="inf-heading">
      <div><span className="inf-overline">{t(prelude ? 'infinity.threshold.chapter' : 'infinity.chapter')}</span><h1 id="inf-title" tabIndex={-1} className="serif">{t(prelude ? 'infinity.threshold.title' : 'infinity.title')} <small>{prelude ? '→ ℵ₀' : s.reachedN1 === undefined ? 'ℵ₀' : 'ℵ₁'}</small></h1></div>
      {prelude ? <div className="inf-threshold-header"><span>{t('infinity.threshold.foundation')}</span><strong className="mono">{s.thresholdStudies.length} / 5</strong><small>{t('infinity.threshold.headerHint')}</small></div> : <>
        <div className="inf-wallet"><span>{t('infinity.ink')}</span><strong className="mono">{fmt(s.ink, nf)}</strong><small className="mono">+{running.rate.toFixed(2)}/s</small></div>
        <div className="inf-running"><span>{t('infinity.running', { name: s.active.name })}</span><small>{t('infinity.capacity', { supply: running.supply.toFixed(1), capacity: running.capacity })}</small></div>
      </>}
    </header>
    <div className="inf-mobile-nav">{(['edit', 'research'] as const).map(target => <button key={target} className="btn sm" onClick={() => {
      setTab(target); panelRef.current?.scrollIntoView({ block: 'start' }); panelRef.current?.focus({ preventScroll: true })
    }}>{t(target === 'edit' ? 'infinity.jumpEdit' : 'infinity.jumpResearch')}</button>)}</div>
    <div className="inf-layout">
      <div className="inf-workbench">
        <div className="inf-document-bar">
          <input aria-label={t('infinity.name')} value={program.name} maxLength={80} onChange={e => update(p => { p.name = e.target.value })} />
          <button className="btn sm" onClick={() => { if (saveInfinityPattern(game)) { setNotice('infinity.saved'); persist() } }}>{t('infinity.save')}</button>
          <select aria-label={t('infinity.library')} value="" onChange={e => { const p = s.library[Number(e.target.value)]; if (p) update(d => Object.assign(d, cloneProgram(p))) }}>
            <option value="" disabled>{t('infinity.library')}</option>{s.library.map((p, i) => <option value={i} key={i}>{p.name}</option>)}
          </select>
        </div>
        <div className="inf-module-bar">
          <div className="inf-modules">{program.modules.map(m => <button key={m.id} className={`btn sm ${m.id === module.id ? 'on' : 'ghost'}`} onClick={() => { setModule(m.id); setSelected(m.portals[0]?.id ?? ''); setTab('edit') }}>{m.name}{program.root === m.id && ' ◉'}</button>)}</div>
          <button className="btn ghost sm" disabled={program.modules.length >= 8 || !prelude && !s.studies.includes('blue')} onClick={() => {
            const id = Array.from({ length: 8 }, (_, i) => String.fromCharCode(65 + i)).find(id => !program.modules.some(m => m.id === id))!
            const portalId = `p${s.nextId++}`
            update(p => { p.modules.push({ id, name: `${t('infinity.module')} ${id}`, colors: [...module.colors], portals: [{ id: portalId, target: id, x: -.4, y: 0, scale: .32, rotation: 0, mirror: false, swap: false, color: module.colors[0] }] }) })
            setModule(id); setSelected(portalId); setTab('edit')
          }}>{t('infinity.addModule')}</button>
        </div>
        <div className="inf-canvas-wrap" ref={canvasRef}>
          <InfinityCanvas program={program} analysis={{ portals: displayPortals }} moduleId={module.id} selected={selected} depth={depth} paint={paint} minimumScale={threshold?.precision} depthLimit={threshold?.depthLimit}
            onSelect={id => { setSelected(id); setTab('edit'); history.current = [...history.current.slice(-19), cloneProgram(program)] }}
            onMove={(id, x, y) => modifyPortal({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 }, id, false)}
            onPaint={i => update(p => { p.modules.find(m => m.id === module.id)!.colors[i] = paint })} />
          <div className="inf-canvas-note">{prelude ? <span>{t('infinity.threshold.preview')}</span> : <><span>{t(analysis.sustained ? 'infinity.sustained' : 'infinity.tuning')}</span><span>{t(analysis.fractal ? 'infinity.fractalReady' : analysis.branching ? 'infinity.branching' : 'infinity.single')}</span></>}</div>
        </div>
        <div className="inf-canvas-tools">
          <div className="inf-inks">{colors.map(c => <button key={c} className={`inf-swatch ${paint === c ? 'on' : ''}`} style={{ color: INK_COLORS[c] }} onClick={() => setPaint(c)} aria-pressed={paint === c}>{t(`infinity.color.${c}`)}</button>)}</div>
          <label>{t('infinity.previewDepth')} <select value={depth} onChange={e => setDepth(Number(e.target.value))}>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
          <button className="btn ghost sm" disabled={!history.current.length} onClick={() => { const last = history.current.pop(); if (last && editInfinity(game, last)) persist() }}>{t('infinity.undo')}</button>
        </div>
        {prelude ? <ThresholdReadout /> : <div className="inf-deploy-row"><span>{t(dirty ? 'infinity.draftChanged' : 'infinity.draftRunning')}</span>
          <button className="btn ghost sm" disabled={!dirty} onClick={() => update(p => Object.assign(p, cloneProgram(s.active)))}>{t('infinity.restore')}</button>
          <button className="btn primary" disabled={!analysis.sustained || !dirty} onClick={() => { if (deployInfinity(game)) { setNotice('infinity.deployed'); persist() } }}>{t('infinity.deploy')}</button>
        </div>}
        <div className="inf-goal" role="status"><strong>{notice ? t(notice) : prelude ? t('infinity.threshold.goal') : next ? t(`infinity.study.${next.id}`) : t('infinity.n1Title')}</strong><p>{prelude ? t('infinity.threshold.hint') : next ? t(`infinity.hint.${next.id}`) : t('infinity.n1Body')}</p></div>
        <details className="inf-diagnostics" open={!!check?.reason}><summary>{t('infinity.diagnostics', { n: displayPortals.filter(e => e.reason).length })}</summary>
          <p>{t(prelude ? 'infinity.threshold.certificate' : 'infinity.certificate')}</p>
          {displayPortals.map(e => <button className={`inf-diagnostic ${e.live || prelude && !e.reason ? 'good' : ''}`} key={e.portal.id} onClick={() => { setModule(e.module); setSelected(e.portal.id); setTab('edit') }}>
            <span className="mono">{e.module} · {e.portal.id} → {e.portal.target}</span><span>{t(reasonKey(e.reason))}</span>
          </button>)}
        </details>
        {s.reachedN1 !== undefined && running.fractal && <section className="inf-paths">
          <h2>{t('infinity.paths')}</h2><p>{t('infinity.pathHelp')}</p>
          <div className="inf-path-address mono">{s.active.root} / {trace.path.length ? trace.path.join(' / ') : '∅'} <span>…</span></div>
          <div className="inf-path-actions">{trace.choices.map(e => <button className="btn sm" key={e.portal.id} style={{ color: INK_COLORS[e.portal.color] }} disabled={trace.path.length >= 64} onClick={() => { selectInfinityPath(game, [...trace.path, e.portal.id]); persist() }}>{t('infinity.follow', { id: e.portal.id, color: t(`infinity.color.${e.portal.color}`) })}</button>)}
            <button className="btn ghost sm" disabled={!trace.path.length} onClick={() => { selectInfinityPath(game, trace.path.slice(0, -1)); persist() }}>{t('infinity.backPath')}</button>
          </div>
        </section>}
      </div>
      <aside className="inf-sidebar" ref={panelRef} tabIndex={-1} aria-label={t('infinity.panel')}>
        <div className="inf-side-tabs" role="tablist" aria-label={t('infinity.panel')}>
          <button role="tab" aria-selected={tab === 'edit'} className={tab === 'edit' ? 'on' : ''} onClick={() => setTab('edit')}>{t('infinity.edit')}</button>
          <button role="tab" aria-selected={tab === 'research'} className={tab === 'research' ? 'on' : ''} onClick={() => setTab('research')}>{t(prelude ? 'infinity.threshold.research' : 'infinity.research')} <small>{prelude ? s.thresholdStudies.length : s.studies.length}/{prelude ? THRESHOLD_RESEARCH.length : INFINITY_RESEARCH.length}</small></button>
        </div>
        <button className="btn ghost sm inf-back-canvas" onClick={() => canvasRef.current?.scrollIntoView({ block: 'start' })}>{t('infinity.backCanvas')}</button>
        {tab === 'edit' ? <div className="inf-inspector">
          <h2>{module.name}</h2>
          <p>{t(prelude ? 'infinity.threshold.editHelp' : 'infinity.paintHelp')}</p>
          <div className="inf-actions"><button className="btn sm" onClick={() => update(p => { p.modules.find(m => m.id === module.id)!.colors.fill(paint) })}>{t('infinity.fill', { color: t(`infinity.color.${paint}`) })}</button>
            <button className="btn sm" disabled={!s.studies.includes('return')} onClick={() => update(p => { const m = p.modules.find(m => m.id === module.id)!; m.colors = m.colors.map((_, i) => i % 2 ? 'red' : 'blue') })}>{t('infinity.alternate')}</button></div>
          <label className="inf-field">{t('infinity.sectors')}<select value={module.colors.length} onChange={e => update(p => { p.modules.find(m => m.id === module.id)!.colors = Array<InkColor>(Number(e.target.value)).fill(paint) })}>{[3, 4, 6, 8].map(n => <option key={n}>{n}</option>)}</select></label>
          <label className="inf-field">{t('infinity.root')}<select value={program.root} onChange={e => update(p => { p.root = e.target.value })}>{program.modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
          <div className="inf-section-title"><h3>{t('infinity.portals')}</h3><button className="btn sm" disabled={module.portals.length >= (prelude ? 1 : 12)} onClick={() => {
            const id = `p${s.nextId++}`
            update(p => p.modules.find(m => m.id === module.id)!.portals.push({ id, target: module.id, x: .4, y: 0, scale: .3, rotation: 0, mirror: false, swap: false, color: paint }))
            setSelected(id)
          }}>{t('infinity.addPortal')}</button></div>
          <div className="inf-port-list">{module.portals.map(p => <button key={p.id} className={`btn sm ${p.id === selected ? 'on' : 'ghost'}`} style={{ color: INK_COLORS[p.color] }} onClick={() => setSelected(p.id)}>{p.id}</button>)}</div>
          {portal ? <>
            <label className="inf-field">{t('infinity.target')}<select value={portal.target} onChange={e => modifyPortal({ target: e.target.value })}>{program.modules.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
            <label className="inf-field">{t('infinity.portalColor')}<select value={portal.color} onChange={e => modifyPortal({ color: e.target.value as InkColor })}>{colors.map(c => <option key={c} value={c}>{t(`infinity.color.${c}`)}</option>)}</select></label>
            <div className="inf-numbers"><NumberField label={t('infinity.x')} value={portal.x} min={-.85} max={.85} step={.05} onChange={x => modifyPortal({ x })} />
              <NumberField label={t('infinity.y')} value={portal.y} min={-.85} max={.85} step={.05} onChange={y => modifyPortal({ y })} />
              <NumberField label={t('infinity.scale')} value={portal.scale} min={.12} max={.65} step={.01} onChange={scale => modifyPortal({ scale })} />
              <NumberField label={t('infinity.rotation')} value={portal.rotation} min={-360} max={360} step={360 / module.colors.length} onChange={rotation => modifyPortal({ rotation })} /></div>
            <label className="inf-toggle"><input type="checkbox" checked={portal.mirror} onChange={e => modifyPortal({ mirror: e.target.checked })} />{t('infinity.mirror')}</label>
            <label className="inf-toggle"><input type="checkbox" checked={portal.swap} disabled={!s.studies.includes('exchange')} onChange={e => modifyPortal({ swap: e.target.checked })} />{t('infinity.swap')}</label>
            <div className={`inf-check ${check?.live || prelude && !check?.reason ? 'good' : ''}`}><strong>{t(reasonKey(check?.reason))}</strong><p>{t('infinity.gain', { n: (check?.gain ?? 0).toFixed(2) })}</p></div>
            <button className="btn ghost sm" onClick={() => { update(p => { const m = p.modules.find(m => m.id === module.id)!; m.portals = m.portals.filter(e => e.id !== portal.id) }); setSelected('') }}>{t('infinity.removePortal')}</button>
          </> : <p>{t('infinity.selectHint')}</p>}
        </div> : prelude ? <ThresholdPanel persist={persist} /> : <div className="inf-studies">
          <p className="inf-study-intro">{t('infinity.researchHelp')}</p>
          {INFINITY_RESEARCH.map((r, i) => {
            const learned = s.studies.includes(r.id), prior = r.requires.every(id => s.studies.includes(id)), condition = researchCondition(game, r.id, analysis)
            return <article className={`inf-study ${learned ? 'learned' : ''} ${!prior ? 'later' : ''}`} key={r.id}>
              <div className="inf-study-heading"><span className="mono">{String(i + 1).padStart(2, '0')}</span><h3>{t(`infinity.study.${r.id}`)}</h3>{learned && <span className="inf-learned">✓</span>}</div>
              <p>{t(`infinity.desc.${r.id}`)}</p>
              {!learned && <>
                <div className={`inf-condition ${condition ? 'good' : ''}`}>{condition ? '✓ ' : '◇ '}{t(`infinity.condition.${r.condition}`)}</div>
                {!prior && <div className="inf-prerequisite">{t('infinity.requires', { names: r.requires.map(id => t(`infinity.study.${id}`)).join(' · ') })}</div>}
                <div className="inf-costs"><span className={s.ink.gte(r.ink) ? 'enough' : ''}>{t('infinity.ink')} {fmt(s.ink, nf)} / {fmt(r.ink, nf)}</span>
                  {Object.entries(r.cost).map(([id, n]) => <span key={id} className={game.state.res[id]?.gte(n) ? 'enough' : ''}>{t(`res.${id}`)} {fmt(game.state.res[id] ?? 0, nf)} / {fmt(n, nf)}</span>)}</div>
                <button className="btn primary sm" disabled={!canResearchInfinity(game, r.id)} onClick={() => {
                  if (researchInfinity(game, r.id)) { if (r.id === 'fractal') setRite(true); if (r.id === 'blue') setPaint('blue'); persist() }
                }}>{t('infinity.researchAction', { name: t(`infinity.study.${r.id}`) })}</button>
              </>}
            </article>
          })}
        </div>}
      </aside>
    </div>
    {s.n0RitePending && <N0Rite />}
    {rite && <div className="inf-rite-backdrop"><div className="inf-rite" role="dialog" aria-modal="true" aria-labelledby="inf-rite-title">
      <div className="inf-rite-symbol">ℵ₁</div><h2 id="inf-rite-title" className="serif">{t('infinity.n1Title')}</h2><p>{t('infinity.n1Body')}</p>
      <button id="inf-rite-action" className="btn primary" autoFocus onClick={() => setRite(false)}>{t('infinity.enterN1')}</button>
    </div></div>}
  </section>
}
