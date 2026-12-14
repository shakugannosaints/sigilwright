import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { useDevice } from '../kit/device'
import { TouchSelection } from '../kit/TouchSelection'
import { useDismiss } from '../kit/useDismiss'
import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { cleanOverlaps, deleteShapes, duplicateShapes, moveShapes, sameDoc, withoutShapeNames } from '../../core/sigil/ops'
import { copySelection, cutSelection, hasClip, insertable, insertDesign, pasteClip, useClip } from './clipboard'
import { emptyDoc } from '../../core/sigil/types'
import { t, useLocale } from '../../i18n'
import { completeDesignSolve, designDependenciesReady } from '../../core/economy/game'
import { game, saveNow } from '../runtime'
import { useGameChange, useUI } from '../store'
import { isDirty, nextDesignName, useEditorState, useStudio } from './studioStore'
import { usePreview } from './usePreview'
import { useEconomicPreview } from './useEconomicPreview'
import { solvedProduction } from './metrics'
import { solveDependencies, unresolvedDependencies } from './solveDependencies'
import { MobileSheet } from '../kit/MobileSheet'
import { useCachedHints } from './useCachedHints'
import { findResonance } from '../../core/sigil/resonance'
import { StudioCanvas } from './StudioCanvas'
import { ActionBar } from './ActionBar'
import { designDelta, fmtP } from './delta'
import { AnalysisPanel } from './AnalysisPanel'
import { TrialBar } from './TrialBar'
import { CommandBar, PropsPanel, Toolbar, cycleToolVariant } from './Tools'
import { editActionFor, editingText, EDIT_ACTIONS, finishLiveEdit, runEditAction } from './actions'
import { ConstructionMenu } from './ConstructionMenu'
import { Icon } from '../kit/Icon'
import { Tip, TipBody } from '../kit/Tip'
import { SigilThumb } from '../sigil/render'
import { resonate, sfx } from '../audio/sfx'
import { useDiscoveryReveal } from './reveal'
import { InscriptionMenu } from './InscriptionMenu'
import { useLibrarySummaries } from '../blueprint/useLibrarySummaries'
import type { Design } from '../../core/economy/types'
import { groupLibrary } from '../blueprint/libraryQuery'
import { summariesFor } from '../blueprint/librarySummaries'
import type { SigilAnalysis, SigilDoc } from '../../core/sigil/types'
import { canPaintTool } from '../../core/paint/progression'
const hasDrawing=(doc:SigilDoc)=>doc.shapes.length>0||!!doc.paint?.bands.length||!!doc.areaPaint?.fills.some(f=>f.color)

function createStudioDesign(name: string, doc: SigilDoc, unresolved = false, folderId?: string): string | undefined {
  try { return game.createDesign(name, doc, undefined, unresolved, folderId || undefined) }
  catch (error) {
    if (!(error instanceof Error) || !['ink.insufficient'].includes(error.message)) throw error
    useUI.getState().toast({ tone: 'plain', titleKey: error.message })
    return undefined
  }
}

function draftFolder(id?: string) {
  return id === '' || game.state.designFolders.some(f => f.id === id) ? id : undefined
}

export function saveCurrent(opts: { folderId?: string; confirmed?: boolean; baseline?: { key: string; analysis: SigilAnalysis } } = {}): void {
  const s = useStudio.getState()
  const ui = useUI.getState()
  if (!hasDrawing(s.doc) && !s.designId) return
  const folderId = opts.folderId ?? draftFolder(s.draftFolderId)
  if (!s.designId && game.state.designFolders.length && folderId === undefined) {
    ui.setModal({ kind: 'save-folder', name: s.name.trim() || nextDesignName(), onSave: folderId => saveCurrent({ ...opts, folderId }) })
    return
  }
  const original = s.designId ? game.state.designs[s.designId]?.doc : undefined
  const inkCost = game.inkEditBill(original ?? emptyDoc(), s.doc)
  if (!game.canAfford(inkCost)) { ui.toast({ tone: 'plain', titleKey: 'ink.insufficient', bodyKey: 'ink.preview.help' }); return }
  // A paused or still-loading editor does not invalidate an unchanged published body.
  const published = s.designId && game.state.designs[s.designId]
  if (published && game.designReady(published.id) && sameDoc(published.doc, s.doc)) {
    const name = s.name.trim() || published.name
    if (name !== published.name) game.renameDesign(published.id, name)
    s.markSaved(published.id, name)
    ui.toast({ tone: 'plain', titleKey: 'studio.saved' }); sfx('save')
    return
  }
  // Off/pending drawings are published as inert bodies, never solved by the save path.
  if (!s.solveEnabled || typeof Worker !== 'undefined' && (!s.solveReady || !game.draftAnalysis(s.doc, s.designId))) {
    const name = s.name.trim() || nextDesignName()
    const existing = s.designId && game.state.designs[s.designId]
    if (existing && !game.saveDesign(existing.id, s.doc, name, true)) { ui.toast({ tone: 'plain', titleKey: 'ink.insufficient' }); return }
    const id = existing ? existing.id : createStudioDesign(name, s.doc, true, folderId)
    if (!id) return
    s.markSaved(id, name)
    ui.toast({ tone: 'plain', titleKey: 'studio.saved', bodyKey: 'studio.solve.saved' })
    sfx('save')
    return
  }
  const baseline = s.designId && opts.baseline && opts.baseline.key === game.savedAnalysisKey(s.designId) ? opts.baseline.analysis : undefined
  const name = s.name.trim() || t('studio.defaultName', { n: game.state.designOrder.length + 1 })
  if (s.designId && game.state.designs[s.designId]) {
    const baseA = baseline ?? game.peekAnalysis(s.designId) ?? (typeof Worker === 'undefined' ? game.analysisFor(s.designId) : undefined)
    const curA = game.analyzeDoc(s.doc, s.designId)
    const before = baseA?.kind ?? summariesFor(game).current(game, s.designId)?.kind
    const after = curA.kind
    if (!opts.confirmed && before && before !== after && ui.settings.promptKindChange) {
      const n = game.instancesOf(s.designId)
      ui.setModal({
        kind: 'confirm', titleKey: 'studio.kindChange.title', confirmKey: 'studio.kindChange.go', suppress: 'promptKindChange',
        bodyKey: n > 0 ? before !== 'generator' && after !== 'generator' ? 'studio.kindChange.body.purpose' : 'studio.kindChange.body.placed' : 'studio.kindChange.body',
        params: { name, from: t(`studio.kind.${before}`), to: t(`studio.kind.${after}`), n },
        onConfirm: () => saveCurrent({ ...opts, confirmed: true }),
      })
      return
    }
    const d = baseA ? designDelta(baseA, curA) : undefined
    if (!game.saveDesign(s.designId, s.doc, name)) { ui.toast({ tone: 'plain', titleKey: 'ink.insufficient' }); return }
    s.markSaved(s.designId, name)
    if (useUI.getState().inkTransition) return
    const n = game.instancesOf(s.designId)
    const nf = ui.settings.numberFormat
    const moved = d && !d.same && Math.abs(d.pa - d.pb) > 1e-9
    ui.toast({
      tone: 'gold', titleKey: 'studio.saved',
      bodyKey: moved ? (n > 0 ? 'studio.saved.delta.synced' : 'studio.saved.delta') : n > 0 ? 'studio.saved.synced' : undefined,
      params: { n, a: moved ? fmtP(d!.pa, nf) : '', b: moved ? fmtP(d!.pb, nf) : '', d: moved ? d!.pct : '' },
    })
  } else {
    const id = createStudioDesign(name, s.doc, false, folderId)
    if (!id) return
    s.markSaved(id, name)
    ui.toast({
      // While the guide is running its goal bar already names the next step.
      tone: 'gold', titleKey: 'studio.saved.new', bodyKey: guideRunning() ? undefined : 'studio.saved.library',
      action: { labelKey: 'studio.toBlueprint', run: () => useUI.getState().setView('blueprint') },
    })
  }
  sfx('save')
}

function guideRunning(): boolean {
  return useUI.getState().settings.guide && R.guide.all().some(s => !game.state.guide.done.includes(s.id))
}

/** Waiting is normal; this status never blocks input or changes solve state. */
function BackgroundWorkStatus({ pending, failed = false }: { pending: boolean; failed?: boolean }) {
  const [slow, setSlow] = useState(false)
  useEffect(() => {
    setSlow(false)
    if (!pending || failed) return
    const timer = window.setTimeout(() => setSlow(true), 1500)
    return () => window.clearTimeout(timer)
  }, [pending, failed])
  if (!pending && !failed) return null
  return <div className="studio-work-status" role="status">{t(failed ? 'analysis.failed' : slow ? 'studio.work.slow' : 'studio.work.preparing')}</div>
}

function DependencySolveControl({ doc, designId, count }: { doc: SigilDoc; designId?: string; count: number }) {
  const task = useRef<AbortController | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [failed, setFailed] = useState(false)
  const owner = game
  useLayoutEffect(() => {
    setProgress(null)
    setFailed(false)
    return () => {
      task.current?.abort()
      task.current = null
    }
  }, [owner, doc, designId])
  if (!count && !progress) return null

  async function run() {
    if (task.current) return
    const controller = new AbortController()
    task.current = controller
    let completed = 0
    setFailed(false)
    setProgress({ done: 0, total: count })
    try {
      await solveDependencies(owner, doc, designId, controller.signal, (done, total) => {
        completed = done
        if (!controller.signal.aborted) setProgress({ done, total })
      })
      if (!controller.signal.aborted) useStudio.getState().set({ solveEnabled: true })
    } catch (error) {
      if (!controller.signal.aborted) {
        console.warn('[studio] Could not solve referenced designs', error)
        setFailed(true)
      }
    } finally {
      if (completed && game === owner) saveNow()
      if (task.current === controller) {
        task.current = null
        setProgress(null)
      }
    }
  }
  return <div className="studio-missing-references" data-guide="solve-dependencies">
    <span role="status">{progress ? t('studio.solve.subProgress', progress)
      : t(failed ? 'studio.solve.subFailed' : 'studio.solve.subPending', { n: count })}</span>
    {progress
      ? <button type="button" className="btn ghost sm" onClick={() => task.current?.abort()}>{t('studio.cmd.cancel')}</button>
      : <button type="button" className="btn sm" onClick={run}>{t('studio.solve.subAction')}</button>}
  </div>
}

export function deleteStudioDesign(id: string): void {
  const d = game.state.designs[id]
  if (!d) return
  const current = useStudio.getState()
  useUI.getState().setModal({ kind: 'confirm', titleKey: 'bp.delete.title', bodyKey: current.designId === id && isDirty(current) ? 'studio.delete.body' : 'bp.delete.body', deleteDesignId: id, params: { name: d.name }, confirmKey: 'bp.delete', danger: true,
    onConfirm: () => {
      if (!game.deleteDesign(id)) { useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }); return }
      if (useStudio.getState().designId === id) { useStudio.getState().load(undefined); useUI.getState().openStudio(undefined) }
      sfx('delete')
    },
  })
}

export function copyStudioDesign(): void {
  const s = useStudio.getState()
  if (!hasDrawing(s.doc)) return
  const name = t('studio.copyDesign.name', { name: s.name.trim() || nextDesignName() })
  if (!game.canAfford(game.inkEditBill(emptyDoc(), s.doc))) { useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }); return }
  const id = createStudioDesign(name, s.doc, !s.solveEnabled || !s.solveReady)
  if (!id) return
  s.markSaved(id, name)
  useUI.getState().openStudio(id)
  sfx('save')
}

function useDesignGroups() {
  const [expansion, setExpansion] = useState<Record<string, boolean>>({})
  const designId = useStudio(s => s.designId)
  const currentFolder = (designId && game.state.designs[designId]?.folderId) || 'unfiled'
  return (list: Design[], renderDesign: (design: Design) => ReactNode, hideEmpty = false) => {
    const folders = game.state.designFolders
    if (!folders.length) return list.map(renderDesign)
    const groups = groupLibrary(list.map(design => ({ design })), folders, 'saved')
    return groups.map(group => {
      if (hideEmpty && !group.rows.length) return null
      const expanded = expansion[group.id] ?? (group.id === currentFolder)
      const name = group.name || t('bp.folder.unfiled')
      return <section className="dm-group" key={group.id}>
        <div className="lib-folder-bar">
          <button className="lib-folder-toggle" title={name} aria-expanded={expanded}
            onClick={() => setExpansion(prev => ({ ...prev, [group.id]: !expanded }))}>
            <Icon name={expanded ? 'chevronDown' : 'chevron'} size={14} /><Icon name="folder" size={16} />
            <span>{name}</span><small className="mono">{group.rows.length}</small>
          </button>
        </div>
        {expanded && <div className="lib-children">
          {group.rows.length ? group.rows.map(({ design }) => renderDesign(design)) : <div className="lib-empty">{t('bp.folder.empty')}</div>}
        </div>}
      </section>
    })
  }
}

function DesignMenu({ onPick }: { onPick: (id?: string) => void }) {
  useLocale()
  const [open, setOpen] = useState(false)
  const dis = useDismiss(open, () => setOpen(false))
  useGameChange()
  const summaries = summariesFor(game)
  const renderGroups = useDesignGroups()
  const { designs, designOrder } = game.state
  const renderDesign = (d: Design) => {
    const id = d.id
    return (
      <div key={id} className="dm-item">
        <button className="dm-row" onClick={() => { setOpen(false); onPick(id) }}>
          <SigilThumb doc={d.doc} analysis={summaries.get(id)} size={34} />
          <span>{d.name}</span>
        </button>
        <button className="btn ghost icon" aria-label={t('share.title')} onClick={() => { setOpen(false); useUI.getState().setModal({ kind: 'share', designId: id }) }}><Icon name="share" size={14} /></button>
        <button className="btn ghost icon danger" aria-label={t('bp.delete.title')} onClick={() => { setOpen(false); deleteStudioDesign(id) }}><Icon name="trash" size={14} /></button>
      </div>
    )
  }
  return (
    <div className="design-menu" {...dis}>
      <button className="btn ghost sm" onClick={() => setOpen(!open)}><Icon name="codex" size={14} />{t('studio.library')}<Icon name="chevronDown" size={12} /></button>
      {open && (
        <div className="dm-pop panel scroll">
          <button className="dm-row new" onClick={() => { setOpen(false); onPick(undefined) }}><Icon name="plus" size={16} /><span>{t('studio.new')}</span></button>
          {renderGroups(designOrder.map(id => designs[id]), renderDesign)}
          <button className="dm-row new" onClick={() => { setOpen(false); useUI.getState().setModal({ kind: 'import-design' }) }}><Icon name="import" size={16} /><span>{t('share.import')}</span></button>
        </div>
      )}
    </div>
  )
}

/** Insert a saved design (or the clipboard) into the open one as ordinary, editable shapes. */
function InsertMenu() {
  useLocale()
  const [open, setOpen] = useState(false)
  const dis = useDismiss(open, () => setOpen(false))
  useGameChange()
  const summaries = summariesFor(game)
  const designId = useStudio(s => s.designId)
  const renderGroups = useDesignGroups()
  const list = insertable(designId)
  const clipN = useClip(c => c.n) > 0
  return (
    <div className="design-menu" {...dis}>
      <Tip content={<TipBody title={t('studio.insert')} body={t('studio.insert.help')} extra={game.isUnlocked('prim', 'sub') ? <div className="dim" style={{ marginTop: 6 }}>{t('studio.insert.help.sub')}</div> : undefined} />}>
        <button data-guide="insert" className="btn ghost sm" disabled={!list.length && !clipN} onClick={() => setOpen(!open)}><Icon name="insert" size={14} />{t('studio.insert')}<Icon name="chevronDown" size={12} /></button>
      </Tip>
      {open && (
        <div className="dm-pop panel scroll">
          {clipN && (
            <button className="dm-row new" onClick={() => { setOpen(false); pasteClip() }}>
              <Icon name="copy" size={16} /><span>{t('studio.paste')}</span><span className="spacer" /><span className="kbd">Ctrl V</span>
            </button>
          )}
          {list.length > 0 && <div className="dm-head dim">{t('studio.insert.from')}</div>}
          {renderGroups(list, d => (
            <button key={d.id} className="dm-row dm-insert" onClick={() => { setOpen(false); insertDesign(d.id) }}>
              <SigilThumb doc={d.doc} analysis={summaries.get(d.id)} size={34} />
              <span className="dm-insert-name">{d.name}</span><span className="mono dim">{t('studio.insert.n', { n: d.doc.shapes.length })}</span>
            </button>
          ), true)}
        </div>
      )}
    </div>
  )
}

function PlanarStudio() {
  const mobile = useDevice(d => d.mobile)
  const panelStyle = usePanelLayout('studio')
  useLocale()
  const solveEnabled = useStudio(s => s.solveEnabled)
  useLibrarySummaries(game, solveEnabled)
  // Preview acceptance also drives discoveries/rewards, including behind a modal.
  useGameChange(true)
  useDiscoveryReveal()
  const st = useEditorState()
  const nonce = useUI(s => s.studioNonce)
  const setModal = useUI(s => s.setModal)
  const settings = useUI(s => s.settings)
  const [fitTick, setFitTick] = useState(0)
  const [commandOpen, setCommandOpen] = useState(false)
  const topRef = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    if (!mobile) return
    const top = topRef.current!
    const update = () => top.style.setProperty('--studio-menu-top', `${top.getBoundingClientRect().bottom}px`)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(top); observer.observe(top.parentElement!)
    window.addEventListener('scroll', update, true)
    return () => { observer.disconnect(); window.removeEventListener('scroll', update, true); top.style.removeProperty('--studio-menu-top') }
  }, [mobile])

  const dependenciesReady = designDependenciesReady(game, st.doc, st.designId)
  const solving = solveEnabled
  const result = usePreview(st.doc, st.designId, st.trial, solving)
  const { analysis, pending, background, hints: workerHints, trial: trialRes } = result
  const savedDoc = st.designId ? game.state.designs[st.designId]?.doc : undefined
  const savedReady = !!st.designId && game.designReady(st.designId)
  const compare = useMemo(() => !!savedDoc && savedReady && !sameDoc(withoutShapeNames(savedDoc), withoutShapeNames(st.doc)), [savedDoc, savedReady, st.doc])
  // The coordinator stays outside the mobile drawer. Panel visibility cannot certify completion.
  const economic = useEconomicPreview(game, st.doc, st.designId, solving && !st.trial, compare, true)
  const solveContext = game.geometryContextKey(), solveVersion = game.designsKey()
  const pendingDependencies = useMemo(() => dependenciesReady ? 0 : unresolvedDependencies(game, st.doc, st.designId).length,
    [game, st.doc, st.designId, dependenciesReady, solveVersion])
  useEffect(() => {
    const ready = solving && !pending && !result.error && !economic.pending && !economic.error
    const current = useStudio.getState()
    if (current.doc !== st.doc || current.designId !== st.designId || current.solveEnabled !== solveEnabled) return
    if (current.solveReady !== ready) useStudio.setState({ solveReady: ready })
    if (ready && dependenciesReady && !st.trial && st.designId && completeDesignSolve(game, st.designId, st.doc, analysis, solveContext, solveVersion, solvedProduction(analysis, economic))) saveNow()
  }, [solving, solveEnabled, dependenciesReady, pending, result.error, st.doc, st.designId, st.trial, analysis, economic.pending, economic.error, economic.economy, economic.inspection, solveContext, solveVersion])
  const namedProgress = game.namedProgressKey()
  const cachedHints = useCachedHints(st.doc, st.designId, result.geometry, solving && background && !pending && workerHints === undefined)

  // Discovery + geometry voicing
  const prevSym = useRef(1)
  useEffect(() => {
    if (!solving || pending) return
    const owner = game
    const id = window.setTimeout(() => {
      if (game !== owner) return
      owner.notice(analysis)
      const n = analysis.symmetry.n
      if (settings.geometrySound && n > prevSym.current && n >= 2) resonate(Math.min(n, game.stats.get('symCap')))
      prevSym.current = n
    }, 260)
    return () => window.clearTimeout(id)
  }, [analysis, settings.geometrySound, pending, namedProgress, solving])
  // Geometry hints do not need to be rebuilt while writing an inscription.
  useEffect(() => {
    if (!solving || pending || background) return
    const shapes = useStudio.getState().doc.shapes
    useStudio.setState({ hints: [] })
    const hid = window.setTimeout(() => {
      const doc = useStudio.getState().doc
      if (doc.shapes !== shapes) return
      const hints = findResonance(doc, game.ctx(), result.geometry, { namedFound: nid => game.namedDiscovered(nid), namedReady: id => game.namedReady(id) })
      useStudio.setState({ hints })
    }, 520)
    return () => window.clearTimeout(hid)
  }, [result.geometry, pending, background, namedProgress, solving])
  useEffect(() => { if (solving && background && !pending && workerHints) useStudio.setState({ hints: workerHints }) }, [background, pending, workerHints, solving])
  useEffect(() => { if (solving && background && !pending && cachedHints) useStudio.setState({ hints: cachedHints }) }, [background, pending, cachedHints, solving])

  const onAction = (a: 'save' | 'undo' | 'redo' | 'fit' | 'clear') => {
    const s = useStudio.getState()
    if (a === 'save') saveCurrent()
    else if (a === 'undo') s.undoAct()
    else if (a === 'redo') s.redoAct()
    else if (a === 'fit') setFitTick(x => x + 1)
    else if (a === 'clear') s.commit(emptyDoc(), [])
  }

  useEffect(() => {
    let repeating: string | undefined
    const finishRepeat = () => {
      if (!repeating) return
      repeating = undefined
      finishLiveEdit()
    }
    const onKey = (e: KeyboardEvent) => {
      if (editingText(e.target) || e.isComposing || e.keyCode === 229) return
      if (useUI.getState().modal) return
      const s = useStudio.getState()
      if (s.commandMenu) return
      const ctrl = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (s.tool === 'rotate' && e.key === 'Enter') { e.preventDefault(); finishRepeat(); s.confirmRotation(); return }
      if (s.tool === 'rotate' && e.key === 'Escape') { e.preventDefault(); finishRepeat(); s.backRotation(); return }
      if(s.tool==='paint'&&!ctrl&&!e.altKey&&!e.shiftKey){
        const p=s.planarPaint,mode=k==='b'?'stroke':k==='i'?'picker':k==='g'?'fill':undefined
        if(mode){e.preventDefault();if(mode==='fill'&&!canPaintTool(game.ctx().paint,'fill')){useUI.getState().toast({tone:'plain',titleKey:'paint.editor.toolLocked'});return}s.set({planarPaint:{...p,mode,...(mode==='picker'?{}:{target:mode,erase:false}),...(mode==='fill'&&!canPaintTool(game.ctx().paint,p.fillRange==='region'?'fill':p.fillRange)?{fillRange:'region' as const}:{})}});return}
        if(e.key==='Delete'||e.key==='Backspace'||k==='e'){e.preventDefault();s.set({planarPaint:{...p,mode:p.target,erase:!p.erase}});return}
      }
      const edit = editActionFor(e)
      if (edit) {
        e.preventDefault()
        const definition = EDIT_ACTIONS.find(a => a.id === edit)!
        if ('selection' in definition && !s.selection.length) return
        if ('repeat' in definition && definition.repeat) {
          if (repeating !== e.code) { finishRepeat(); s.snapshot(); repeating = e.code }
          runEditAction(edit, e.shiftKey, true)
        } else if (!e.repeat) { finishRepeat(); runEditAction(edit, e.shiftKey) }
        return
      }
      if (e.key.startsWith('Arrow') && !ctrl && !e.altKey && s.selection.length) {
        e.preventDefault()
        if (repeating !== e.code) { finishRepeat(); s.snapshot(); repeating = e.code }
        const step = e.shiftKey ? .05 : .01
        s.live(moveShapes(s.doc, s.selection, { x: e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0, y: e.key === 'ArrowDown' ? -step : e.key === 'ArrowUp' ? step : 0 }), true)
        return
      }
      finishRepeat()
      if (ctrl && k === 'z') { e.preventDefault(); e.shiftKey ? s.redoAct() : s.undoAct(); return }
      if (ctrl && k === 'y') { e.preventDefault(); s.redoAct(); return }
      if (ctrl && k === 's') { e.preventDefault(); saveCurrent(); return }
      if (ctrl && k === 'd') { e.preventDefault(); if (s.selection.length) { const r = duplicateShapes(s.doc, s.selection, { x: 0.06, y: -0.06 }); s.commit(r.doc, r.ids) } return }
      if (ctrl && k === 'c') { if (s.selection.length) { e.preventDefault(); copySelection() } return }
      if (ctrl && k === 'x') { if (s.selection.length) { e.preventDefault(); cutSelection() } return }
      if (ctrl && k === 'v') { if (hasClip()) { e.preventDefault(); pasteClip() } return }
      if (ctrl && k === 'a') { e.preventDefault(); s.setTool('select'); s.select(s.doc.shapes.map(x => x.id)); return }
      if (ctrl) return
      if (e.altKey && e.key !== 'Alt') return
      if (e.key === 'Delete' || e.key === 'Backspace') { if (s.selection.length) { s.commit(deleteShapes(s.doc, s.selection), []); sfx('delete') } return }
      if (e.key === 'Escape' && (s.preview || s.selection.length || s.tool !== 'select')) {
        e.preventDefault()
        if (s.preview) s.set({ preview: undefined }); else if (s.selection.length) s.select([]); else s.setTool('select')
        return
      }
      if (e.key === 'Alt') { e.preventDefault(); s.set({ showLabels: s.tool !== 'select' && !(s.tool === 'rotate' && s.rotationPhase === 'select') }); return }
      if (k === 'v') { s.setTool('select'); return }
      if (k === 'g') { e.preventDefault(); s.setTool('paint'); return }
      if (k === 'f') { e.preventDefault(); if (e.shiftKey) s.set({ fitSelection: s.fitSelection + 1 }); else setFitTick(x => x + 1); return }
      if (k === 'k' || k === 'm') { e.preventDefault(); if (!e.repeat) s.set({ commandMenu: k === 'm' ? 'mirror' : 'all' }); return }
      if (k === ',' || k === '.') { e.preventDefault(); if (!e.repeat) cycleToolVariant(k === ',' ? -1 : 1); return }
      const prim = R.primitives.all().find(p => p.hotkey?.toLowerCase() === k)
      if (prim && game.isUnlocked('prim', prim.id)) { s.setTool(prim.id); sfx('tap') }
    }
    const onUp = (e: KeyboardEvent) => { if (e.code === repeating) finishRepeat(); if (e.key === 'Alt') useStudio.getState().set({ showLabels: false }) }
    const onBlur = () => { finishRepeat(); useStudio.getState().set({ showLabels: false }) }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onUp)
    window.addEventListener('blur', onBlur)
    return () => { finishRepeat(); window.removeEventListener('keydown', onKey); window.removeEventListener('keyup', onUp); window.removeEventListener('blur', onBlur) }
  }, [])

  const dirty = isDirty(st)
  const missingReferences = st.doc.shapes.filter(s => s.prim === 'sub' && `d${s.p.did}` !== st.designId && !game.state.designs[`d${s.p.did}`])
  const exists = !!(st.designId && game.state.designs[st.designId])
  const clean = () => {
    const s = useStudio.getState()
    const r = cleanOverlaps(s.doc)
    const n = r.replacements.size
    if (n) {
      runEditAction('clean')
      sfx('delete')
    }
    useUI.getState().toast({ tone: n ? 'gold' : 'plain', titleKey: n ? 'studio.cleanup.done' : 'studio.cleanup.none', params: { n } })
  }
  const folderPicker = game.state.designFolders.length > 0 && <label className="st-folder">
    <Icon name="folder" size={15} />
    <select className="field" aria-label={t('studio.folder')} value={exists ? game.state.designs[st.designId!].folderId ?? '' : draftFolder(st.draftFolderId) ?? 'ask'}
      onKeyDown={e => {
        e.stopPropagation()
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveCurrent() }
      }} onChange={e => {
        const id = e.target.value
        if (exists) game.moveDesign(st.designId!, id || undefined)
        else st.set({ draftFolderId: id === 'ask' ? undefined : id })
      }}>
      {!exists && <option value="ask">{t('studio.folder.ask')}</option>}
      <option value="">{t('bp.folder.unfiled')}</option>
      {game.state.designFolders.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
    </select>
  </label>
  const secondary = <>
          <Tip label={t('studio.solve')} target={{ id: 'solve', section: 'gate' }} content={t('studio.solve.help') + (dependenciesReady ? '' : '\n' + t('studio.solve.dependencies'))}>
            <button type="button" className={`btn sm ${solveEnabled ? 'active' : 'ghost'}`} role="switch" aria-checked={solveEnabled}
              aria-label={t('studio.solve')} onClick={() => st.set({ solveEnabled: !solveEnabled })}>
              <Icon name="power" size={15} />{t(solveEnabled ? 'studio.solve.on' : 'studio.solve.off')}
            </button>
          </Tip>
          <Tip content={<TipBody title={t('studio.cleanup')} body={t('studio.cleanup.help')} target={{ id: 'console-transform', section: 'wiki.console-transform.cleanup.0' }} />}>
            <button className="btn ghost sm studio-cleanup" aria-label={t('studio.cleanup')} disabled={st.doc.shapes.length < 2} onClick={clean}>
              <Icon name="cleanup" size={15} /><span className="studio-cleanup-label">{t('studio.cleanup')}</span>
            </button>
          </Tip>
          {exists && <Tip content={t('share.title')}><button className="btn ghost icon" onClick={() => setModal({ kind: 'share', designId: st.designId! })}><Icon name="share" /></button></Tip>}
          <Tip content={<TipBody title={t('studio.copyDesign')} body={t('studio.copyDesign.help')} />}><button aria-label={t('studio.copyDesign')} className="btn ghost icon" disabled={!hasDrawing(st.doc)} onClick={copyStudioDesign}><Icon name="duplicate" /></button></Tip>
          {exists && <Tip content={t('bp.delete.title')}><button aria-label={t('bp.delete.title')} className="btn ghost icon danger" onClick={() => deleteStudioDesign(st.designId!)}><Icon name="trash" /></button></Tip>}
  </>
  return (
    // Derive this from the same tool state as Toolbar. A descendant :has()
    // would invalidate the whole editor when hover overlays add/remove SVG nodes.
    <div className="view studio" data-panel-layout="studio" data-paint-mode={st.tool === 'paint'} style={panelStyle}>
      <div className="studio-top" ref={topRef}>
        {!mobile && <>
        <DesignMenu onPick={id => useUI.getState().openStudio(id)} />
        <InsertMenu />
        <InscriptionMenu analysis={analysis} />
        <span className="st-sep" />
        </>}
        <input className="st-name serif" value={st.name} spellCheck={false} maxLength={24}
          onChange={e => st.set({ name: e.target.value })} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur() }} />
        <Tip content={t(dirty ? 'studio.state.dirty' : exists ? 'studio.state.saved' : 'studio.state.new')}>
          <span className={`st-dot ${dirty ? 'dirty' : exists ? 'saved' : ''}`} />
        </Tip>
        {!mobile && folderPicker}
        {exists && game.instancesOf(st.designId!) > 0 && (
          <Tip content={t('studio.instances.help')}><span className="chip">{t('studio.instances', { n: game.instancesOf(st.designId!) })}</span></Tip>
        )}
        <span className="spacer" />
        <div className="studio-controls">
          {!mobile && secondary}
          <Tip content={<>{t('studio.undo')} <span className="kbd">Ctrl Z</span></>}><button data-guide="undo" data-studio-action="undo" className="btn ghost icon" disabled={!st.undo.length} onClick={st.undoAct}><Icon name="undo" /></button></Tip>
          <Tip content={<>{t('studio.redo')} <span className="kbd">Ctrl ⇧ Z</span></>}><button data-studio-action="redo" className="btn ghost icon" disabled={!st.redo.length} onClick={st.redoAct}><Icon name="redo" /></button></Tip>
          <Tip content={<>{t('studio.fit')} <span className="kbd">F</span></>}><button data-studio-action="fit" className="btn ghost icon" onClick={() => setFitTick(x => x + 1)}><Icon name="fit" /></button></Tip>
          {mobile && <details className="studio-more"><summary className="btn ghost icon" aria-label={t('touch.more')}><Icon name="chevronDown" /></summary>
            <div className="studio-more-body panel">
              {folderPicker}
              <button type="button" className="btn sm" data-studio-action="commands" aria-haspopup="dialog" onClick={e => {
                const menu = e.currentTarget.closest('details')
                if (menu) { menu.open = false; menu.querySelector('summary')?.focus({ preventScroll: true }) }
                setCommandOpen(true)
              }}><Icon name="command" size={15} />{t('studio.cmd.title')}</button>
              <DesignMenu onPick={id => useUI.getState().openStudio(id)} /><InsertMenu /><InscriptionMenu analysis={analysis} />{secondary}
            </div>
          </details>}
          <Tip content={<>{t(exists ? 'studio.save' : 'studio.saveNew')} <span className="kbd">Ctrl S</span></>}>
            <button data-guide="save" className="btn primary" disabled={!hasDrawing(st.doc) || (exists && !dirty)} onClick={() => saveCurrent()}>
              <Icon name="save" size={15} />{t(exists ? 'studio.save' : 'studio.saveNew')}
            </button>
          </Tip>
        </div>
      </div>
      {missingReferences.length > 0 && <div className="studio-missing-references" role="status">
        <span>{t('studio.sub.missing.summary', { n: missingReferences.length })}</span>
        {missingReferences.map(s => <button key={s.id} className="btn ghost sm" onClick={() => {
          st.setTool('select'); st.select([s.id]); st.set({ fitSelection: st.fitSelection + 1 })
        }}>{s.name || `#${s.seq}`} · {t('studio.sub.designId', { n: s.p.did })}</button>)}
      </div>}
      {!st.trial && <DependencySolveControl doc={st.doc} designId={st.designId} count={pendingDependencies} />}
      <div className="studio-body">
        <div className="studio-col">
          {st.trial && <TrialBar id={st.trial} res={solving ? trialRes : undefined} pending={pending || !solving} />}
          <div className="studio-stage" data-geometry-pending={result.geometryPending} data-score-pending={pending} data-economy-pending={economic.pending} data-solve-error={!!(result.error || economic.error)}>
            <StudioCanvas key={`canvas:${st.canvasEpoch}`} analysis={result.geometry} inscriptionAnalysis={analysis} fitTick={fitTick} unscored={!solving || analysis.kind === 'processing' && game.hasResearch('r.ink.processing')} />
            <div className="studio-touch-controls">
              <TouchSelection enabled={st.touchMulti} count={st.selection.length} onToggle={() => { st.setTool('select'); st.set({ touchMulti: !st.touchMulti }) }} onAll={() => { st.setTool('select'); st.select(st.doc.shapes.map(s => s.id)) }} onClear={() => st.select([])} />
              {mobile && <button className={`btn ghost ${st.touchPan ? 'on' : ''}`} aria-pressed={st.touchPan} onClick={() => st.set({ touchPan: !st.touchPan })}>{t('touch.pan')}</button>}
            </div>
            <BackgroundWorkStatus key={`work:${nonce}`} pending={solving && (pending || economic.pending) && !economic.error} failed={solving && !!(result.error || economic.error)} />
            <SidePanel id="studio.left" title={t('layout.tools')}><Toolbar paint={economic.economy?.paint}/></SidePanel>
            {st.tool !== 'rotate' && st.tool !== 'paint' && <ActionBar analysis={analysis} economic={economic} />}
            <ConstructionMenu />
            {st.tool !== 'rotate' && st.tool !== 'paint' && <PropsPanel/>}
            <CommandBar onAction={onAction} mobileOpen={commandOpen} onMobileOpenChange={setCommandOpen} />
          </div>
        </div>
        <SidePanel id="studio.right" title={t('studio.analysis')}>{solving ? <AnalysisPanel analysis={analysis} pending={result.geometryPending} qualityPending={pending} economic={economic} compare={compare} /> : (
          <MobileSheet id="studio" peek={<span className="m-peek"><span className="m-peek-title">{t('studio.analysis')}</span><span className="mono dim">{t(solveEnabled ? 'studio.solve.unresolved' : 'studio.solve.off')}</span></span>}>
          <aside className="studio-analysis panel solve-paused" role="status">
            <div className="panel-title">{t('studio.solve')}</div>
            <p>{t('studio.solve.paused')}</p>
            {compare && <p>{t('studio.delta')} · {t('studio.delta.pending')}</p>}
          </aside>
          </MobileSheet>
        )}</SidePanel>
      </div>
    </div>
  )
}

/** Preserve the working draft and unsaved-work guard across editor navigation. */
export function Studio() {
  const nonce=useUI(s=>s.studioNonce),want=useUI(s=>s.studioDesign),resume=useUI(s=>s.studioResume)
  const loaded=useRef(-1)
  useEffect(()=>{
    if(loaded.current===nonce)return
    loaded.current=nonce
    const cur=useStudio.getState()
    if(resume&&cur.savedDoc)return
    if(!resume&&want!==undefined&&cur.designId===want&&cur.savedDoc)return
    if(!resume&&isDirty(cur)&&hasDrawing(cur.doc)) {
      useUI.getState().setModal({kind:'confirm',titleKey:'studio.switch.title',bodyKey:'studio.switch.body',confirmKey:'studio.switch.go',onConfirm:()=>useStudio.getState().load(want)})
      return
    }
    cur.load(want,{resume})
  },[nonce,want,resume])
  return <PlanarStudio/>
}
