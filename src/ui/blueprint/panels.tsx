import { useDevice } from '../kit/device'
import { openSheet } from '../kit/MobileSheet'
import { noteMenuOpened } from '../kit/touch'
import { openContextMenu } from '../kit/ContextMenu'
import { type DragEvent, useCallback, useEffect, useRef, useState } from 'react'
import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import type { GameState } from '../../core/economy/types'
import { GoalQueue } from '../codex/Projects'
import { GrowthSummary } from '../codex/GrowthSummary'
import { fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { activeSaveSlot, game } from '../runtime'
import { canDrawMenuDoc, keepMenuBitmap } from '../title/menuArtwork'
import { useGameChange, useTicker, useUI, type BuyQty } from '../store'
import { ELEMENT_COLOR, SigilThumb } from '../sigil/render'
import { ELEMENTS } from '../../core/sigil/types'
import { defaultLibraryQuery, queryLibrary, groupLibrary, type LibraryQuery } from './libraryQuery'
import { useLibrarySummaries } from './useLibrarySummaries'
import { Icon } from '../kit/Icon'
import { Help, TermTipBody, Tip, TipBody } from '../kit/Tip'
import { ResGlyph } from '../shell/TopBar'
import { designRates } from '../studio/metrics'
import { sfx } from '../audio/sfx'
import { fmtMul, tidyNums } from '../../core/math/format'
import { useBlueprintDisplay } from './BlueprintDisplay'

export const DND_TYPE = 'application/x-sigil-design'

export function Library({ onPlace }: { onPlace: (designId: string) => void }) {
  useLocale()
  useGameChange()
  const nf = useUI(s => s.settings.numberFormat)
  const openStudio = useUI(s => s.openStudio)
  const setModal = useUI(s => s.setModal)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ id: string; height: number }>()
  const [dropFolder, setDropFolder] = useState<string>()
  const endDrag = () => { setDrag(undefined); setDropFolder(undefined) }
  const [collapsed, setCollapsed] = useState<string[]>([])
  const [folderEdit, setFolderEdit] = useState<{ id?: string; name: string } | null>(null)
  const [selection, setSelection] = useState<{ owner: typeof game; filter: string; ids: Set<string>; anchor?: string } | null>(null)
  const [selectionFilters, setSelectionFilters] = useState(false)
  const selectionToggle = useRef<HTMLButtonElement>(null)
  const folders = game.state.designFolders
  const saveFolder = () => {
    if (!folderEdit?.name.trim()) return
    if (folderEdit.id) game.renameDesignFolder(folderEdit.id, folderEdit.name)
    else game.createDesignFolder(folderEdit.name)
    setFolderEdit(null)
  }
  const display = useBlueprintDisplay(), used = display?.slotsUsed, max = display?.slotsMax ?? game.slotsMax()
  // These checks scan the deployed graph; their result is shared by every row.
  const room = used !== undefined && used < max
  const canAddSigil = game.isUnlocked('node', 'sigil') && room
  const canAddProcessing = game.hasResearch('r.ink.processing') && game.isUnlocked('node', 'ink-dyer') && room
  const mobile = useDevice(d => d.mobile)
  const touch = useDevice(d => d.touch)
  const query = useUI(s => s.libraryQuery)
  const setQuery = useUI(s => s.setLibraryQuery)
  const hasFilters = query.kind !== 'all' || query.elements.length > 0
  const filtered = hasFilters || query.sort !== 'saved'
  const list = useRef<HTMLDivElement>(null)
  const [visibleIds, setVisibleIds] = useState<string[]>([])
  const needsAnalysis = hasFilters || query.sort === 'asc' || query.sort === 'desc'
  const summaries = useLibrarySummaries(game, true, needsAnalysis ? game.state.designOrder : visibleIds)
  const entries = game.state.designOrder.flatMap(id => {
    const design = game.state.designs[id]
    if (!design) return []
    const analysis = summaries.cache.current(game, id)
    const rates = analysis?.kind === 'generator' ? designRates(analysis, game) : undefined
    const rate = ELEMENTS.reduce((sum, e) => sum.add(rates?.[e] ?? 0), new Decimal(0))
    return [{ id, design, analysis, rate, rates }]
  })
  const previews = useUI(s => s.settings.sigilPreviews !== false)
  const skin = useUI(s => s.settings.skin), slot = activeSaveSlot()
  const cover = game.state.designs[game.state.designOrder[game.state.designOrder.length - 1]], coverDoc = cover?.doc
  const keepCover = useCallback((href: string, references: string) => {
    if (cover && cover.doc === coverDoc && !canDrawMenuDoc(coverDoc)) keepMenuBitmap(slot, cover, skin, href, references)
  }, [cover, coverDoc, slot, skin])
  const matches = queryLibrary(entries, query, !previews)
  const groups = groupLibrary(matches, folders, query.sort)
  const rows = groups.flatMap(group => folders.length && collapsed.includes(group.id) ? [] : group.rows)
  const rowsKey = JSON.stringify(rows.map(row => row.id))
  const rowParents = JSON.stringify(rows.map(row => row.design.folderId))
  const selectionFilter = JSON.stringify([query.kind, query.elements])
  const selecting = selection?.owner === game
  const selected = new Set(rows.filter(row => selecting && selection.filter === selectionFilter && selection.ids.has(row.id)).map(row => row.id))
  const allSelected = rows.length > 0 && selected.size === rows.length
  const clearSelection = () => setSelection({ owner: game, filter: selectionFilter, ids: new Set() })
  const finishSelection = () => { setSelection(null); selectionToggle.current?.focus() }
  // A changed filter starts a fresh selection; disappearing rows cannot remain hidden targets.
  useEffect(() => {
    const visible = new Set<string>(JSON.parse(rowsKey))
    setSelection(previous => {
      if (!previous || previous.owner !== game) return null
      if (previous.filter !== selectionFilter) return { owner: game, filter: selectionFilter, ids: new Set() }
      if ([...previous.ids].every(id => visible.has(id))) return previous
      return { ...previous, ids: new Set([...previous.ids].filter(id => visible.has(id))), anchor: undefined }
    })
  }, [rowsKey, selectionFilter, game])
  const toggleSelection = (id: string, range: boolean) => {
    const ids = new Set(selected)
    const from = selecting && selection.filter === selectionFilter ? rows.findIndex(row => row.id === selection.anchor) : -1
    const to = rows.findIndex(row => row.id === id)
    const targets = range && from >= 0 ? rows.slice(Math.min(from, to), Math.max(from, to) + 1).map(row => row.id) : [id]
    const remove = selected.has(id)
    for (const target of targets) { if (remove) ids.delete(target); else ids.add(target) }
    setSelection({ owner: game, filter: selectionFilter, ids, anchor: id })
  }
  const selectAll = (toggle = true) => setSelection({ owner: game, filter: selectionFilter, ids: new Set(toggle && allSelected ? [] : rows.map(row => row.id)) })
  const deleteSelected = () => {
    const ids = [...selected], owner = game
    if (!ids.length) return
    setModal({
      kind: 'confirm', titleKey: 'bp.batch.delete.title', bodyKey: 'bp.batch.delete.body',
      deleteDesignIds: ids, params: { n: ids.length }, confirmKey: 'bp.batch.delete.confirm', danger: true,
      onConfirm: () => {
        if (game !== owner) return
        if (game.deleteDesigns(ids)) {
          sfx('delete'); finishSelection()
          useUI.getState().toast({ tone: 'plain', titleKey: 'bp.batch.deleted', params: { n: ids.length } })
        } else useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' })
      },
    })
  }
  useEffect(() => {
    const root = list.current
    if (!root) return
    const ids: string[] = JSON.parse(rowsKey)
    if (typeof IntersectionObserver === 'undefined') { setVisibleIds(ids); return }
    const visible = new Set<string>()
    const observer = new IntersectionObserver(changes => {
      for (const entry of changes) {
        const id = (entry.target as HTMLElement).dataset.designId!
        if (entry.isIntersecting) visible.add(id)
        else visible.delete(id)
      }
      const next = ids.filter(id => visible.has(id))
      setVisibleIds(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next)
    }, { root, rootMargin: '100px 0px' })
    for (const row of root.querySelectorAll('[data-design-id]')) observer.observe(row)
    return () => observer.disconnect()
  }, [rowsKey, rowParents, folders.length])
  const folderDrop = (groupId: string) => {
    const destination = groupId === 'unfiled' ? undefined : groupId
    return {
      onDragOver(e: DragEvent) {
        const id = drag?.id
        if (!id || game.state.designs[id]?.folderId === destination) return
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropFolder(groupId)
      },
      onDragLeave(e: DragEvent) {
        if (!(e.relatedTarget instanceof Node) || !e.currentTarget.contains(e.relatedTarget)) setDropFolder(undefined)
      },
      onDrop(e: DragEvent) {
        const id = e.dataTransfer.getData(DND_TYPE)
        if (!id || id !== drag?.id) return
        e.preventDefault()
        endDrag()
        if (game.state.designs[id]?.folderId !== destination) game.moveDesign(id, destination)
      },
    }
  }
  const renderRow = ({ id, design: d, analysis: a, rate }: typeof rows[number]) => {
    const moveItems = () => [{ id: undefined, name: t('bp.folder.unfiled') }, ...folders]
      .filter(f => f.id !== d.folderId)
      .map(f => ({ label: t('bp.folder.moveTo', { name: f.name }), icon: 'folder' as const, onSelect: () => game.moveDesign(id, f.id) }))
    const n = game.instancesOf(id)
    // Library rendering reads compact worker summaries. Exact kind and
    // placement checks run on the one drawing the player actually picks.
    const canPlace = !game.designReady(id) ? game.isUnlocked('node', 'sigil')
      : a?.kind==='processing' ? canAddProcessing : a?.kind==='generator'||canAddSigil
    return (
      <div key={id} data-design-id={id} data-search-title={d.name} data-search-kind={t('bp.library')} data-guide={id === rows[0]?.id ? 'lib-first' : undefined} className={`lib-item ${selecting ? 'selectable' : ''} ${selected.has(id) ? 'selected' : ''}`}
        role={selecting ? 'checkbox' : undefined} aria-checked={selecting ? selected.has(id) : undefined} aria-label={selecting ? d.name : undefined} tabIndex={selecting ? 0 : undefined}
        draggable={!mobile && !selecting} onDragStart={e => {
          if (selecting) { e.preventDefault(); return }
          const root = list.current
          if (folders.length && root) setDrag({ id, height: root.scrollHeight > root.clientHeight ? root.offsetTop : 0 })
          e.dataTransfer.setData(DND_TYPE, id)
          e.dataTransfer.effectAllowed = 'copyMove'
        }}
        onDragEnd={endDrag}
        onClick={e => {
          if (selecting) { toggleSelection(id, e.shiftKey); return }
          // Phone: a tap places the design and lowers the drawer so the new node is in view.
          if (!mobile || (e.target as Element).closest('button, input, select') || !canPlace) return
          onPlace(id); openSheet('bp', null)
        }}
        onDoubleClick={() => { if (!selecting) openStudio(id) }}
        onKeyDown={e => {
          if (selecting && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); e.stopPropagation(); toggleSelection(id, e.shiftKey) }
        }}
        onContextMenu={e => {
          e.preventDefault()
          if (selecting) return
          openContextMenu(e.clientX, e.clientY, [
            { label: t('bp.place'), icon: 'plus', disabled: !canPlace, onSelect: () => onPlace(id) },
            { label: t('ctx.edit'), icon: 'studio', hint: t('ctx.dbl'), onSelect: () => openStudio(id) },
            { label: t('ctx.rename'), icon: 'edit', hint: t('ctx.dbl.name'), onSelect: () => setRenaming(id) },
            { label: t('share.title'), icon: 'share', onSelect: () => setModal({ kind: 'share', designId: id }) },
            ...moveItems(),
            'sep',
            { label: t('bp.delete.title'), icon: 'trash', danger: true, onSelect: () => setModal({
              kind: 'confirm', titleKey: 'bp.delete.title', bodyKey: 'bp.delete.body', deleteDesignId: id, params: { name: d.name }, confirmKey: 'bp.delete', danger: true,
              onConfirm: () => { if (game.deleteDesign(id)) sfx('delete'); else useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }) },
            }) },
          ], d.name)
        }}>
        {selecting && <span className="lib-check" aria-hidden="true">{selected.has(id) && <Icon name="check" size={12} />}</span>}
        <SigilThumb doc={d.doc} analysis={a} size={46} className="lib-thumb" onBitmapReady={d === cover ? keepCover : undefined} />
        <div className="lib-meta">
          {renaming === id ? (
            <input className="field" autoFocus defaultValue={d.name} maxLength={24}
              onBlur={e => { game.renameDesign(id, e.target.value); setRenaming(null) }}
              onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null) }} />
          ) : <span className="lib-name serif" onDoubleClick={e => { e.stopPropagation(); if (!selecting) setRenaming(id) }}>{d.name}</span>}
          <span className="lib-sub mono">
            {!game.designReady(id) ? t('studio.solve.unresolved') : !a ? t(previews ? 'analysis.updating' : 'studio.solve.unresolved') : a.kind==='processing'?t('studio.kind.processing'):a.kind === 'amplifier' ? <span className="ley">{fmtMul(a.m)}</span> : <>{fmt(rate, nf, true)}<span className="lib-unit">/s</span></>}
            {n > 0 && <span className="dim"> · ×{n}</span>}
          </span>
        </div>
        {!selecting && <div className="lib-acts">
          <Tip content={t('bp.place')}><button className="btn sm icon ghost" disabled={!canPlace} onClick={() => onPlace(id)}><Icon name="plus" size={14} /></button></Tip>
          <Tip content={t('bp.edit')}><button className="btn sm icon ghost" onClick={() => openStudio(id)}><Icon name="edit" size={14} /></button></Tip>
          {(touch || mobile) && folders.length > 0 && <button className="btn sm icon ghost" aria-label={t('bp.folder.move', { name: d.name })}
            onClick={e => openContextMenu(e.clientX, e.clientY, moveItems(), d.name)}><Icon name="folder" size={14} /></button>}
          <Tip content={t('share.title')}><button className="btn sm icon ghost" onClick={() => setModal({ kind: 'share', designId: id })}><Icon name="share" size={14} /></button></Tip>
          <Tip content={t('bp.delete')}>
            <button className="btn sm icon ghost danger" onClick={() => setModal({
              kind: 'confirm', titleKey: 'bp.delete.title', bodyKey: 'bp.delete.body', deleteDesignId: id, params: { name: d.name }, confirmKey: 'bp.delete', danger: true,
              onConfirm: () => { if (game.deleteDesign(id)) sfx('delete'); else useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }) },
            })}><Icon name="trash" size={14} /></button>
          </Tip>
        </div>}
      </div>
    )
  }
  return (
    <aside className={`bp-library panel ${selecting ? 'is-selecting' : ''}`} aria-busy={summaries.pending} data-library-state={summaries.error ? 'error' : summaries.pending ? 'updating' : 'ready'}
      onDragOver={e => e.stopPropagation()}
      onDrop={e => e.stopPropagation()}
      onKeyDown={e => {
        if (!selecting) return
        e.stopPropagation()
        if (e.key === 'Escape') { e.preventDefault(); finishSelection(); return }
        if ((e.target as Element).closest('input, select, textarea')) return
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); selectAll(false) }
        if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); deleteSelected() }
      }}>
      <div className="panel-title">
        <span>{t('bp.library')}</span>
        {summaries.error ? <button className="btn sm" onClick={summaries.retry}>{t('ui.text.9439b96d51')}</button> : summaries.pending && <span className="dim" style={{fontSize:'.6875rem'}}>{t('ui.text.711389be2e')}</span>}
        <span className="spacer" />
        <Tip content={<TermTipBody id="slot" />}>
          <span className={`chip ${used !== undefined && used >= max ? 'gold' : ''}`}><Icon name="slots" size={12} /> <span className="mono">{used ?? '…'}/{max}</span></span>
        </Tip>
      </div>
      {drag && drag.height > 0 && <div className="lib-destinations scroll" style={{ height: drag.height }}>
        <div className="lib-destination-title">{t('bp.folder.drop')}</div>
        {groups.map(group => <div key={group.id} {...folderDrop(group.id)}
          className={`lib-destination ${dropFolder === group.id ? 'drop-target' : ''}`}
          aria-disabled={group.id === (game.state.designs[drag.id]?.folderId ?? 'unfiled')}>
          <Icon name="folder" size={15} /><span>{group.name || t('bp.folder.unfiled')}</span>
        </div>)}
      </div>}
      <div className="lib-filters">
        {!selecting && <button className="btn sm ghost lib-folder-new" onClick={() => setFolderEdit({ name: '' })}><Icon name="plus" size={14} />{t('bp.folder.new')}</button>}
        {folderEdit && <form className="lib-folder-edit" onSubmit={e => { e.preventDefault(); saveFolder() }}>
          <input className="field" aria-label={t('bp.folder.name')} autoFocus maxLength={24} value={folderEdit.name} placeholder={t('bp.folder.name')} onChange={e => setFolderEdit({ ...folderEdit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setFolderEdit(null) }} />
          <button className="btn sm" type="submit" disabled={!folderEdit.name.trim()}>{t('bp.folder.save')}</button>
          <button className="btn sm ghost" type="button" onClick={() => setFolderEdit(null)}>{t('bp.folder.cancel')}</button>
        </form>}
        {(!selecting || selectionFilters) && <><div className="lib-filter-selects">
          <label><span className="lib-query-label">{t('bp.filter.kind')}</span><select className="field" value={query.kind} onChange={e => setQuery({ kind: e.target.value as LibraryQuery['kind'] })}>
            <option value="all">{t('bp.filter.allKinds')}</option>
            <option value="generator">{t('studio.kind.generator')}</option>
            <option value="amplifier">{t('studio.kind.amplifier')}</option>
            <option value="processing">{t('studio.kind.processing')}</option>
          </select></label>
          <label><span className="lib-query-label">{t('bp.filter.sort')}</span><select className="field" value={query.sort} onChange={e => setQuery({ sort: e.target.value as LibraryQuery['sort'] })}>
            <option value="saved">{t('bp.filter.saved')}</option>
            <option value="recent">{t('bp.filter.recent')}</option>
            <option value="desc">{t(query.kind === 'amplifier' ? 'bp.filter.ampDesc' : query.kind === 'generator' ? 'bp.filter.rateDesc' : 'bp.filter.valueDesc')}</option>
            <option value="asc">{t(query.kind === 'amplifier' ? 'bp.filter.ampAsc' : query.kind === 'generator' ? 'bp.filter.rateAsc' : 'bp.filter.valueAsc')}</option>
          </select></label>
        </div>
        <div className="lib-filter-info">
          <span>{t('bp.filter.elements')}</span>
          <Help title={t('bp.filter.elements')}>{t('bp.filter.help')}</Help>
          <span className="spacer" />
          <button className={`lib-element-all ${query.elements.length === 0 ? 'on' : ''}`} aria-pressed={query.elements.length === 0} onClick={() => setQuery({ elements: [] })}>{t('bp.filter.allElements')}</button>
        </div>
        <div className="lib-elements" role="group" aria-label={t('bp.filter.elements')}>
          {ELEMENTS.map(e => <button key={e} className={`lib-element ${query.elements.includes(e) ? 'on' : ''}`} style={{ color: ELEMENT_COLOR[e] }} aria-pressed={query.elements.includes(e)} aria-label={t('bp.filter.element', { name: t(`res.${e}`) })}
            onClick={() => setQuery({ elements: query.elements.includes(e) ? query.elements.filter(x => x !== e) : [...query.elements, e] })}><span>{t(`res.${e}`)}</span></button>)}
        </div></>}
        <div className="lib-filter-info lib-selection-bar">
          <span aria-live="polite">{needsAnalysis && summaries.pending ? t('analysis.updating') : t('bp.filter.count', { count: matches.length, total: entries.length })}</span>
          <span className="spacer" />
          {filtered && !selecting && <button className="lib-element-all" onClick={() => setQuery(defaultLibraryQuery())}>{t('bp.filter.reset')}</button>}
          {selecting && <button className={`btn sm ghost lib-selection-toggle ${filtered || selectionFilters ? 'active' : ''}`} aria-expanded={selectionFilters} onClick={() => setSelectionFilters(!selectionFilters)}>{t('bp.batch.filters')}</button>}
          <button ref={selectionToggle} className={`btn sm ghost lib-selection-toggle ${selecting ? 'active' : ''}`} disabled={!selecting && !rows.length} aria-pressed={selecting}
            onClick={() => { if (selecting) finishSelection(); else { setRenaming(null); setFolderEdit(null); setSelectionFilters(false); clearSelection() } }}>
            <Icon name={selecting ? 'close' : 'check'} size={13} />{t(selecting ? 'bp.batch.done' : 'bp.batch.select')}
          </button>
        </div>
      </div>
      {selecting && <div className="lib-select-all">
        <button className="lib-select-control" role="checkbox" aria-checked={allSelected ? true : selected.size > 0 ? 'mixed' : false} disabled={!rows.length} onClick={() => selectAll()}>
          <span className="lib-check" aria-hidden="true">{allSelected ? <Icon name="check" size={12} /> : selected.size > 0 ? <span className="lib-check-mixed" /> : null}</span>
          {t('bp.batch.all')}
        </button>
        {!mobile && <span className="lib-select-hint">{t('bp.batch.range')}</span>}
      </div>}
      <div ref={list} className="lib-list scroll">
        {groups.map(group => {
          const open = !collapsed.includes(group.id)
          const unfiled = group.id === 'unfiled'
          const name = unfiled ? t('bp.folder.unfiled') : group.name
          if (!folders.length) return group.rows.map(renderRow)
          return <section key={group.id} className={`lib-group ${dropFolder === group.id ? 'drop-target' : ''}`} {...folderDrop(group.id)}>
            <div className="lib-folder-bar">
              <button className="lib-folder-toggle" aria-expanded={open} title={name}
                onClick={() => setCollapsed(ids => open ? [...ids, group.id] : ids.filter(id => id !== group.id))}>
                <Icon name={open ? 'chevronDown' : 'chevron'} size={14} /><Icon name="folder" size={16} />
                <span>{name}</span><small className="mono">{group.rows.length}</small>
              </button>
              {!unfiled && !selecting && <>
                <button className="btn sm icon ghost" aria-label={t('bp.folder.rename')} onClick={() => setFolderEdit({ id: group.id, name: group.name })}><Icon name="edit" size={14} /></button>
                <button className="btn sm icon ghost" aria-label={t('bp.folder.share')} onClick={() => setModal({ kind: 'share-folder', folderId: group.id })}><Icon name="share" size={14} /></button>
                <button className="btn sm icon ghost danger" aria-label={t('bp.folder.delete')} onClick={() => setModal({ kind: 'confirm', titleKey: 'bp.folder.delete', bodyKey: 'bp.folder.delete.body', params: { name: group.name }, confirmKey: 'bp.folder.delete', onConfirm: () => { game.deleteDesignFolder(group.id); setFolderEdit(null) } })}><Icon name="trash" size={14} /></button>
              </>}
            </div>
            {open && <div className="lib-children">
              {group.rows.map(renderRow)}
              {!group.rows.length && <div className="lib-empty">{t(hasFilters ? summaries.pending ? 'analysis.updating' : 'bp.folder.noMatch' : 'bp.folder.empty')}</div>}
            </div>}
          </section>
        })}
        {!folders.length && game.state.designOrder.length === 0 && <div className="lib-empty serif">{t('flavor.library.empty')}</div>}
        {!folders.length && entries.length > 0 && rows.length === 0 && <div className="lib-empty">{t(summaries.pending ? 'analysis.updating' : 'bp.filter.empty')}</div>}
      </div>
      {selecting ? <div className="lib-foot lib-batch-foot">
        <div className="lib-batch-summary">
          <span aria-live="polite">{t('bp.batch.count', { n: selected.size })}</span>
          <button className="lib-element-all" disabled={!selected.size} onClick={clearSelection}>{t('bp.batch.clear')}</button>
        </div>
        <button className="btn danger" disabled={!selected.size} onClick={deleteSelected}><Icon name="trash" size={15} />{t('bp.batch.delete')}</button>
      </div> : <div className="lib-foot">
        <button className="btn primary" onClick={() => openStudio(undefined)}><Icon name="plus" size={15} />{t('studio.new')}</button>
        <Tip content={t('share.import')}><button className="btn icon" onClick={() => setModal({ kind: 'import-design' })}><Icon name="import" size={15} /></button></Tip>
      </div>}
    </aside>
  )
}

function UpgradeRow({ id }: { id: string }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const u = R.upgrades.must(id)
  const L = game.state.upgrades[id] ?? 0
  const maxed = game.upgradeMaxed(id)
  const locked = !maxed && L >= (u.levelCap?.(game.state) ?? Infinity)
  const qty = useUI(s => s.settings.buyQty)
  const targetText = useUI(s => s.settings.buyLevel)
  const target = Number(targetText)
  const validTarget = /^\d+$/.test(targetText) && Number.isSafeInteger(target) && target >= 1
  const targetReached = qty === 'target' && validTarget && L >= target
  const invalidTarget = qty === 'target' && !validTarget
  const plan = qty === 1 ? null : game.upgradeBulk(id, qty === 'target' ? validTarget ? Math.max(0, target - L) : 0 : qty)
  const cost = plan && plan.k > 0 ? plan.cost : game.upgradeCost(id)
  const afford = game.upgradeReady(id) && !targetReached && !invalidTarget && game.canAfford({ [u.currency]: cost })
  const show = u.show(L)
  const after = targetReached || invalidTarget ? show.cur : plan && plan.k > 1 ? u.show(L + plan.k - 1).next : show.next
  const fam = R.familiars.all().find(f => f.upgrade === id && game.hasGrant(f.grant))
  const goalLevel = Math.min(target, u.max ?? Number.MAX_SAFE_INTEGER)
  const queueLabel = validTarget ? t('up.qty.queue', { name: t(u.nameKey), level: goalLevel }) : t('up.qty.enter')
  const queued = game.state.automation.queue.some(g => g.kind === 'upgrade' && g.id === id && g.level === goalLevel)
  const buy = (e: React.MouseEvent) => {
    const n = e.shiftKey || qty === 'max' ? game.buyUpgradeN(id, game.upgradeBulk(id, 'max').k)
      : afford ? game.buyUpgradeN(id, plan ? plan.k : 1) : 0
    if (n) sfx('buy')
  }
  // Touch: a long press on the price buys repeatedly, like Shift + click.
  const buyMany = (e: React.MouseEvent) => {
    e.preventDefault()
    if (!(e.nativeEvent as MouseEvent & { swLongPress?: boolean }).swLongPress) return
    noteMenuOpened()
    if (game.buyUpgradeN(id, game.upgradeBulk(id, 'max').k)) sfx('buy')
  }
  return (
    <div data-search-title={t(u.nameKey)} data-search-text={t(u.descKey)} data-guide={`upg-${id}`} className={`up-row ${afford && !maxed ? 'afford' : ''} ${maxed ? 'maxed' : ''}`}>
      <Tip content={<TipBody title={t(u.nameKey)} body={t(u.descKey)} target={{ id: 'upgrade-reference', section: 'upgrade-' + u.id }} extra={<div className="dim" style={{ marginTop: 6 }}>{t('up.shiftHint')}</div>} />}>
        <div className="up-main">
          <span className="up-ico"><Icon name={u.icon} size={16} /></span>
          <div className="up-text">
            <span className="up-name">{t(u.nameKey)} <span className="up-lv mono">{L > 0 ? t('codex.lv', { l: L }) : ''}</span></span>
            <span className="up-eff mono">{tidyNums(show.cur, nf)}{!maxed && <> <span>→</span> <strong>{tidyNums(after, nf)}</strong></>}</span>
            {locked && u.lockedKey && <span className="dim">{t(u.lockedKey)}</span>}
          </div>
        </div>
      </Tip>
      {fam && <FamiliarButton id={fam.id} />}
      {qty === 'target' && game.hasGrant('automation.queue') && <Tip content={<TipBody title={queueLabel} body={t('up.qty.queue.help')} target={{ id: 'automation', section: 'goals' }} />}>
        <button className="up-fam" disabled={invalidTarget || targetReached || maxed || queued} aria-label={queueLabel}
          onClick={() => { game.enqueueGoal({ kind: 'upgrade', id, level: goalLevel }); sfx('toggle') }}>
          <Icon name={queued ? 'check' : 'plus'} size={13} />
        </button>
      </Tip>}
      <button className="up-cost" disabled={maxed || !afford} onClick={buy} onContextMenu={buyMany} aria-label={maxed ? t('up.maxed') : targetReached ? t('up.qty.reached') : invalidTarget ? t('up.qty.enter') : undefined}>
        {maxed ? <Icon name="check" size={14} /> : targetReached ? t('up.qty.reached') : invalidTarget ? t('up.qty.enter') : <>{plan && plan.k > 1 && <span className="up-qty mono">×{plan.k}</span>}<ResGlyph id={u.currency} size={14} /><span className="mono">{fmt(cost, nf)}</span></>}
      </button>
    </div>
  )
}

/** Both upgrade-row and standalone familiars share the same preference and pause controls. */
function FamiliarButton({ id, wide = false }: { id: string; wide?: boolean }) {
  useLocale()
  const f = R.familiars.must(id)
  const on = game.familiarEnabled(id)
  const pause = game.familiarPauseReason(id)
  return (
    <Tip content={<TipBody title={t(f.nameKey)} body={t(f.descKey)} target={{ id: 'automation', section: 'familiar-' + f.id }} extra={pause ? <div className="dim">{t(pause)}</div> : undefined} />}>
      <button className={`up-fam ${wide ? 'wide' : ''} ${on ? 'on' : ''} ${pause ? 'paused' : ''}`} aria-label={t(f.nameKey)} aria-pressed={on}
        onClick={() => { game.setFamiliarEnabled(id, !on); sfx('toggle') }}>
        <Icon name="moon" size={13} />
        {wide && <span>{t(f.nameKey)}</span>}
        {wide && pause && <span className="up-fam-status">{t(pause)}</span>}
      </button>
    </Tip>
  )
}

function FamiliarOption({ option, labelKey }: { option: 'clockProtectAscend' | 'scribeOnlyKnown'; labelKey: string }) {
  useLocale()
  return (
    <Tip content={<TipBody title={t(labelKey)} body={t(`${labelKey}.help`)} target={{ id: 'automation', section: option === 'clockProtectAscend' ? 'familiar-fam.clock' : 'familiar-fam.scribe' }} />}>
      <label className="up-fam-option">
        <input type="checkbox" checked={game.state.automation[option]}
          onChange={e => { game.setAutomation({ [option]: e.target.checked }); sfx('toggle') }} />
        <span>{t(labelKey)}</span>
      </label>
    </Tip>
  )
}

const QTYS: BuyQty[] = [1, 10, 100, 'milestone', 'target', 'max']
function AutomationTargets() {
  useLocale()
  const options = game.state.automation
  const upgradeLabel = (id: string) => {
    const u = R.upgrades.must(id)
    const status = game.upgradeMaxed(id) ? t('up.maxed') : !game.upgradeReady(id) ? t('auto.target.locked') : ''
    return `${t(u.nameKey)}${status ? `（${status}）` : ''}`
  }
  const reset = (layer: 'ascend' | 'unity') => {
    const key: keyof GameState['automation'] = layer === 'ascend' ? 'ascendTarget' : 'unityTarget'
    const gainKey = layer === 'ascend' ? 'ascendGain' : 'unityGain'
    const currency = layer === 'ascend' ? 'crown' : 'seal'
    if (!game.hasGrant(`familiar.${layer}`)) return null
    return <div className="up-auto-target" key={layer}>
      <label>{t(`auto.${layer}.target`)}<select value={options[key] as string} onChange={e => game.setAutomation({ [key]: e.target.value })}>
        <option value="">{t('auto.growth')}</option>
        {R.upgrades.all().filter(u => u.currency === currency && (u.id === options[key] || game.upgradeReady(u.id))).map(u =>
          <option key={u.id} value={u.id} disabled={!game.upgradeReady(u.id)}>{upgradeLabel(u.id)}</option>)}
        <option value="gain">{t('auto.gain')}</option>
      </select></label>
      {options[key] === 'gain' && <input aria-label={t('auto.gain')} type="text" value={String(options[gainKey])} onChange={e => { const v = new Decimal(e.target.value); if (v.gte(1) && v.isFinite()) game.setAutomation({ [gainKey]: v.toString() }) }} />}
      {layer === 'unity' && options[key] !== 'gain' && game.familiarEnabled('fam.unity')
        && <span className="dim">{t('ui.text.aff1883a0f')}</span>}
    </div>
  }
  return <div className="up-auto-targets">
    <label className="up-auto-target">{t('auto.protect')}<select value={options.target} onChange={e => game.setAutomation({ target: e.target.value })}>
      <option value="">{t('auto.protect.pinned')}</option>
      {R.research.all().filter(r => r.id === options.target || game.researchReady(r.id)).map(r =>
        <option key={r.id} value={r.id} disabled={!game.researchReady(r.id)}>{t(r.nameKey)}{!game.researchReady(r.id) ? `（${t(game.researchMaxed(r.id) ? 'codex.researched' : 'auto.target.locked')}）` : ''}</option>)}
      {R.upgrades.all().filter(u => u.id === options.target || game.upgradeReady(u.id)).map(u =>
        <option key={u.id} value={u.id} disabled={!game.upgradeReady(u.id)}>{upgradeLabel(u.id)}</option>)}
    </select></label>
    {reset('ascend')}{reset('unity')}
    <GoalQueue />
  </div>
}

function BuyBar({ ids }: { ids: string[] }) {
  useLocale()
  const qty = useUI(s => s.settings.buyQty)
  const level = useUI(s => s.settings.buyLevel)
  const setSettings = useUI(s => s.setSettings)
  const capped = ids.filter(id => {
    const u = R.upgrades.must(id)
    return u.max !== undefined && game.upgradeReady(id) && game.canAfford({ [u.currency]: game.upgradeCost(id) })
  })
  return (
    <div className="up-buybar">
      <span className="up-buy-label">{t('up.qty')}</span>
      <Tip content={<TipBody title={t('up.qty')} body={t('up.qty.help')} target={{ id: 'pricing', section: 'practice' }} />}>
        <div className="seg" role="group" aria-label={t('up.qty')}>
          {QTYS.filter(q => q !== 'milestone' || game.state.life.reforges > 0).map(q => <button key={q} className={qty === q ? 'on' : ''} aria-pressed={qty === q} onClick={() => { setSettings({ buyQty: q }); sfx('toggle') }}>{q === 'max' ? t('up.qty.max') : q === 'milestone' ? t('ui.text.972d25d089') : q === 'target' ? t('up.qty.target') : `×${q}`}</button>)}
        </div>
      </Tip>
      {capped.length > 0 && (
        <Tip content={<TipBody title={t('up.fill')} body={t('up.fill.help')} target={{ id: 'pricing', section: 'practice' }} />}>
          <button className="btn small" onClick={() => { if (game.buyCapped(ids)) sfx('buy') }}><Icon name="check" size={13} />{t('up.fill')}</button>
        </Tip>
      )}
      {qty === 'target' && <label className="up-buy-target">
        <span>{t('up.qty.level')}</span>
        <input className="field mono" aria-label={t('up.qty.level')} type="text" inputMode="numeric" value={level}
          onChange={e => setSettings({ buyLevel: e.target.value })} />
        <Help title={t('up.qty.target')} article="automation" section="goals">{t('up.qty.target.help')}</Help>
      </label>}
    </div>
  )
}

export function Upgrades() {
  useLocale()
  useTicker(4)
  useGameChange()
  type G = 'workshop' | 'element' | 'forge' | 'aether' | 'rewrite' | 'crown' | 'law'
  const [tab, setTab] = useState<G>('workshop')
  const visible = R.upgrades.all().filter(u => u.visible(game.state)).sort((a, b) => a.order - b.order)
  const groups: Record<G, typeof visible> = {
    workshop: visible.filter(u => u.group === 'workshop'),
    element: visible.filter(u => u.group === 'element'),
    forge: visible.filter(u => u.group === 'forge'),
    aether: visible.filter(u => u.group === 'aether'),
    rewrite: visible.filter(u => u.group === 'rewrite'),
    crown: visible.filter(u => u.group === 'crown'),
    law: visible.filter(u => u.group === 'law'),
  }
  const tabs = (['workshop', 'element', 'forge', 'aether', 'crown', 'law', 'rewrite'] as G[]).filter(g => g === 'workshop' || groups[g].length > 0)
  const cur: G = tabs.includes(tab) ? tab : 'workshop'
  const fams = R.familiars.all().filter(f => !f.upgrade && game.hasGrant(f.grant))
  return (
    <aside className="bp-upgrades panel">
      <div className="panel-title">
        {tabs.map(g => <button key={g} className={`tab ${cur === g ? 'on' : ''}`} onClick={() => setTab(g)}>{t(`up.tab.${g}`)}</button>)}
        <span className="spacer" />
        <Help title={t(cur === 'workshop' || cur === 'element' ? 'up.title' : `up.tab.${cur}`)}>{t(cur === 'workshop' || cur === 'element' ? 'up.help' : `up.${cur}.help`)}</Help>
      </div>
      <BuyBar ids={groups[cur].map(u => u.id)} />
      <div className="up-list scroll">
        {groups[cur].map(u => <UpgradeRow key={u.id} id={u.id} />)}
      </div>
      {fams.length > 0 && (
        <div className="up-fams">
          <span className="eyebrow">{t('up.familiars')} <Help title={t('up.familiars')} article="automation" section="familiars">{t('up.familiars.help')}</Help></span>
          {fams.map(f => <FamiliarButton key={f.id} id={f.id} wide />)}
          {game.hasGrant('familiar.clock') && <FamiliarOption option="clockProtectAscend" labelKey="fam.clock.protectAscend" />}
          {game.hasGrant('familiar.scribe') && <FamiliarOption option="scribeOnlyKnown" labelKey="fam.scribe.onlyKnown" />}
          <GrowthSummary /><AutomationTargets />
        </div>
      )}
    </aside>
  )
}
