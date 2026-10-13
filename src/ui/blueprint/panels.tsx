import { useDevice } from '../kit/device'
import { openSheet } from '../kit/MobileSheet'
import { noteMenuOpened } from '../kit/touch'
import { openContextMenu } from '../kit/ContextMenu'
import { useEffect, useRef, useState } from 'react'
import Decimal from 'break_eternity.js'
import { R } from '../../core/registry'
import type { GameState } from '../../core/economy/types'
import { GoalQueue } from '../codex/Projects'
import { GrowthSummary } from '../codex/GrowthSummary'
import { fmt } from '../../core/math/format'
import { t, useLocale } from '../../i18n'
import { game } from '../runtime'
import { useGameChange, useTicker, useUI, type BuyQty } from '../store'
import { ELEMENT_COLOR, SigilThumb } from '../sigil/render'
import { ELEMENTS } from '../../core/sigil/types'
import { defaultLibraryQuery, queryLibrary, scopeLibrary, type LibraryQuery } from './libraryQuery'
import { useLibrarySummaries } from './useLibrarySummaries'
import { Icon } from '../kit/Icon'
import { Help, Tip, TipBody } from '../kit/Tip'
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
  const [folder, setFolder] = useState('all')
  const [folderEdit, setFolderEdit] = useState<{ id?: string; name: string } | null>(null)
  const folders = game.state.designFolders
  const scope = folder === 'all' || folder === 'unfiled' || folders.some(f => f.id === folder) ? folder : 'all'
  const currentFolder = folders.find(f => f.id === scope)
  const saveFolder = () => {
    if (!folderEdit?.name.trim()) return
    if (folderEdit.id) game.renameDesignFolder(folderEdit.id, folderEdit.name)
    else setFolder(game.createDesignFolder(folderEdit.name))
    setFolderEdit(null)
  }
  const display = useBlueprintDisplay(), used = display?.slotsUsed, max = display?.slotsMax ?? game.slotsMax()
  // These checks scan the deployed graph; their result is shared by every row.
  const room = used !== undefined && used < max
  const canAddSigil = game.isUnlocked('node', 'sigil') && room
  const canAddProcessing = game.hasResearch('r.ink.processing') && game.isUnlocked('node', 'ink-dyer') && room
  const mobile = useDevice(d => d.mobile)
  const query = useUI(s => s.libraryQuery)
  const setQuery = useUI(s => s.setLibraryQuery)
  const filtered = query.kind !== 'all' || query.elements.length > 0 || query.sort !== 'saved'
  const list = useRef<HTMLDivElement>(null)
  const [visibleIds, setVisibleIds] = useState<string[]>([])
  const scopedIds = scopeLibrary(game.state.designOrder.flatMap(id => {
    const design = game.state.designs[id]
    return design ? [{ id, design }] : []
  }), scope).map(row => row.id)
  const summaries = useLibrarySummaries(game, true, filtered ? scopedIds : visibleIds)
  const entries = scopeLibrary(game.state.designOrder.flatMap(id => {
    const design = game.state.designs[id]
    if (!design) return []
    const analysis = summaries.cache.current(game, id)
    const rates = analysis?.kind === 'generator' ? designRates(analysis, game) : undefined
    const rate = ELEMENTS.reduce((sum, e) => sum.add(rates?.[e] ?? 0), new Decimal(0))
    return [{ id, design, analysis, rate, rates }]
  }), scope)
  const previews = useUI(s => s.settings.sigilPreviews !== false)
  const folderName=(f:{id?:string;name:string})=>f.name==='毕业示例'&&Number(f.id?.slice(1))===game.state.flags['dimension.exampleFolder']?t('spatial.examples'):f.name
  const rows = queryLibrary(entries, query, !previews)
  const rowsKey = JSON.stringify(rows.map(row => row.id))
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
  }, [rowsKey])
  return (
    <aside className="bp-library panel" aria-busy={summaries.pending} data-library-state={summaries.error ? 'error' : summaries.pending ? 'updating' : 'ready'}>
      <div className="panel-title">
        <span>{t('bp.library')}</span>
        {summaries.error ? <button className="btn sm" onClick={summaries.retry}>{t('ui.text.9439b96d51')}</button> : summaries.pending && <span className="dim" style={{fontSize:'.6875rem'}}>{t('ui.text.711389be2e')}</span>}
        <span className="spacer" />
        <Tip content={<TipBody title={t('bp.slots')} body={t('bp.slots.help')} />}>
          <span className={`chip ${used !== undefined && used >= max ? 'gold' : ''}`}><Icon name="slots" size={12} /> <span className="mono">{used ?? '…'}/{max}</span></span>
        </Tip>
      </div>
      <div className="lib-filters">
        <div className="lib-folder-bar">
          <select aria-label={t('bp.folder.scope')} className="field" value={scope} onChange={e => { setFolder(e.target.value); setFolderEdit(null) }}>
            <option value="all">{t('bp.folder.all')}</option>
            <option value="unfiled">{t('bp.folder.unfiled')}</option>
            {folders.map(f => <option key={f.id} value={f.id}>{folderName(f)} ({game.state.designOrder.filter(id => game.state.designs[id]?.folderId === f.id).length})</option>)}
          </select>
          <Tip content={t('bp.folder.new')}><button className="btn sm icon ghost" aria-label={t('bp.folder.new')} onClick={() => setFolderEdit({ name: '' })}><Icon name="plus" size={14} /></button></Tip>
          {currentFolder && <>
            <button className="btn sm icon ghost" aria-label={t('bp.folder.rename')} onClick={() => setFolderEdit({ id: currentFolder.id, name: currentFolder.name })}><Icon name="edit" size={14} /></button>
            <button className="btn sm icon ghost" aria-label={t('bp.folder.share')} onClick={() => setModal({ kind: 'share-folder', folderId: currentFolder.id })}><Icon name="share" size={14} /></button>
            <button className="btn sm icon ghost danger" aria-label={t('bp.folder.delete')} onClick={() => setModal({ kind: 'confirm', titleKey: 'bp.folder.delete', bodyKey: 'bp.folder.delete.body', params: { name: currentFolder.name }, confirmKey: 'bp.folder.delete', onConfirm: () => { game.deleteDesignFolder(currentFolder.id); setFolder('unfiled'); setFolderEdit(null) } })}><Icon name="trash" size={14} /></button>
          </>}
        </div>
        {folderEdit && <form className="lib-folder-edit" onSubmit={e => { e.preventDefault(); saveFolder() }}>
          <input className="field" aria-label={t('bp.folder.name')} autoFocus maxLength={24} value={folderEdit.name} placeholder={t('bp.folder.name')} onChange={e => setFolderEdit({ ...folderEdit, name: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setFolderEdit(null) }} />
          <button className="btn sm" type="submit" disabled={!folderEdit.name.trim()}>{t('bp.folder.save')}</button>
          <button className="btn sm ghost" type="button" onClick={() => setFolderEdit(null)}>{t('bp.folder.cancel')}</button>
        </form>}
        <div className="lib-filter-selects">
          <label>{t('bp.filter.kind')}<select className="field" value={query.kind} onChange={e => setQuery({ kind: e.target.value as LibraryQuery['kind'] })}>
            <option value="all">{t('bp.filter.allKinds')}</option>
            <option value="generator">{t('studio.kind.generator')}</option>
            <option value="amplifier">{t('studio.kind.amplifier')}</option>
            <option value="processing">{t('studio.kind.processing')}</option>
          </select></label>
          <label>{t('bp.filter.sort')}<select className="field" value={query.sort} onChange={e => setQuery({ sort: e.target.value as LibraryQuery['sort'] })}>
            <option value="saved">{t('bp.filter.saved')}</option>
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
            onClick={() => setQuery({ elements: query.elements.includes(e) ? query.elements.filter(x => x !== e) : [...query.elements, e] })}>{t(`res.${e}`)}</button>)}
        </div>
        <div className="lib-filter-info">
          <span aria-live="polite">{filtered && summaries.pending ? t('analysis.updating') : t('bp.filter.count', { count: rows.length, total: entries.length })}</span>
          <span className="spacer" />
          {filtered && <button className="lib-element-all" onClick={() => setQuery(defaultLibraryQuery())}>{t('bp.filter.reset')}</button>}
        </div>
      </div>
      <div ref={list} className="lib-list scroll">
        {rows.map(({ id, design: d, analysis: a, rate }, i) => {
          const n = game.instancesOf(id)
          // Library rendering reads compact worker summaries. Exact kind and
          // placement checks run on the one drawing the player actually picks.
          const canPlace = !game.designReady(id) ? game.isUnlocked('node', 'sigil')
            : a?.kind==='processing' ? canAddProcessing : a?.kind==='generator'||canAddSigil
          return (
            <div key={id} data-design-id={id} data-search-title={d.name} data-search-kind={t('bp.library')} data-guide={i === 0 ? 'lib-first' : undefined} className="lib-item" draggable={!mobile} onDragStart={e => { e.dataTransfer.setData(DND_TYPE, id); e.dataTransfer.effectAllowed = 'copy' }}
              onClick={e => {
                // Phone: a tap places the design and lowers the drawer so the new node is in view.
                if (!mobile || (e.target as Element).closest('button, input, select') || !canPlace) return
                onPlace(id); openSheet('bp', null)
              }}
              onDoubleClick={() => openStudio(id)}
              onContextMenu={e => {
                e.preventDefault()
                openContextMenu(e.clientX, e.clientY, [
                  { label: t('bp.place'), icon: 'plus', disabled: !canPlace, onSelect: () => onPlace(id) },
                  { label: t('ctx.edit'), icon: 'studio', hint: t('ctx.dbl'), onSelect: () => openStudio(id) },
                  { label: t('ctx.rename'), icon: 'edit', hint: t('ctx.dbl.name'), onSelect: () => setRenaming(id) },
                  { label: t('share.title'), icon: 'share', onSelect: () => setModal({ kind: 'share', designId: id }) },
                  ...[{ id: undefined, name: t('bp.folder.unfiled') }, ...folders].filter(f => f.id !== d.folderId).map(f => ({ label: t('bp.folder.moveTo', { name: folderName(f) }), icon: 'import' as const, onSelect: () => game.moveDesign(id, f.id) })),
                  'sep',
                  { label: t('bp.delete.title'), icon: 'trash', danger: true, onSelect: () => setModal({
                    kind: 'confirm', titleKey: 'bp.delete.title', bodyKey: 'bp.delete.body', params: { name: d.name }, confirmKey: 'bp.delete', danger: true,
                    onConfirm: () => { if (game.deleteDesign(id)) sfx('delete'); else useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }) },
                  }) },
                ], d.name)
              }}>
              <SigilThumb doc={d.doc} analysis={a} size={46} />
              <div className="lib-meta">
                {renaming === id ? (
                  <input className="field" autoFocus defaultValue={d.name} maxLength={24}
                    onBlur={e => { game.renameDesign(id, e.target.value); setRenaming(null) }}
                    onKeyDown={e => { e.stopPropagation(); if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') setRenaming(null) }} />
                ) : <span className="lib-name serif" onDoubleClick={e => { e.stopPropagation(); setRenaming(id) }}>{d.name}</span>}
                <span className="lib-sub mono">
                  {!game.designReady(id) ? t('studio.solve.unresolved') : !a ? t(previews ? 'analysis.updating' : 'studio.solve.unresolved') : a.kind==='processing'?t('studio.kind.processing'):a.kind === 'amplifier' ? <span className="ley">{fmtMul(a.m)}</span> : <>{fmt(rate, nf, true)}/s</>}
                  {n > 0 && <span className="dim"> · ×{n}</span>}
                </span>
                <select className="lib-folder-move field" aria-label={t('bp.folder.move', { name: d.name })} value={d.folderId ?? ''} onDoubleClick={e => e.stopPropagation()} onChange={e => game.moveDesign(id, e.target.value || undefined)}>
                  <option value="">{t('bp.folder.unfiled')}</option>
                  {folders.map(f => <option key={f.id} value={f.id}>{folderName(f)}</option>)}
                </select>
              </div>
              <div className="lib-acts">
                <Tip content={t('bp.place')}><button className="btn sm icon ghost" disabled={!canPlace} onClick={() => onPlace(id)}><Icon name="plus" size={14} /></button></Tip>
                <Tip content={t('bp.edit')}><button className="btn sm icon ghost" onClick={() => openStudio(id)}><Icon name="edit" size={14} /></button></Tip>
                <Tip content={t('share.title')}><button className="btn sm icon ghost" onClick={() => setModal({ kind: 'share', designId: id })}><Icon name="share" size={14} /></button></Tip>
                <Tip content={t('bp.delete')}>
                  <button className="btn sm icon ghost danger" onClick={() => setModal({
                    kind: 'confirm', titleKey: 'bp.delete.title', bodyKey: 'bp.delete.body', params: { name: d.name }, confirmKey: 'bp.delete', danger: true,
                    onConfirm: () => { if (game.deleteDesign(id)) sfx('delete'); else useUI.getState().toast({ tone: 'plain', titleKey: 'ink.insufficient' }) },
                  })}><Icon name="trash" size={14} /></button>
                </Tip>
              </div>
            </div>
          )
        })}
        {game.state.designOrder.length === 0 && <div className="lib-empty serif">{t('flavor.library.empty')}</div>}
        {entries.length > 0 && rows.length === 0 && <div className="lib-empty">{t(summaries.pending ? 'analysis.updating' : 'bp.filter.empty')}</div>}
        {game.state.designOrder.length > 0 && entries.length === 0 && <div className="lib-empty">{t('bp.folder.empty')}</div>}
      </div>
      <div className="lib-foot">
        <button className="btn primary" onClick={() => openStudio(undefined)}><Icon name="plus" size={15} />{t('studio.new')}</button>
        <Tip content={t('share.import')}><button className="btn icon" onClick={() => setModal({ kind: 'import-design' })}><Icon name="import" size={15} /></button></Tip>
      </div>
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
      <Tip content={<TipBody title={t(u.nameKey)} body={t(u.descKey)} extra={<div className="dim" style={{ marginTop: 6 }}>{t('up.shiftHint')}</div>} />}>
        <div className="up-main">
          <span className="up-ico"><Icon name={u.icon} size={16} /></span>
          <div className="up-text">
            <span className="up-name">{t(u.nameKey)} <span className="up-lv mono">{L > 0 ? t('codex.lv', { l: L }) : ''}</span></span>
            <span className="up-eff mono">{maxed ? tidyNums(show.cur, nf) : <>{tidyNums(show.cur, nf)} <span className="dim">→</span> {tidyNums(after, nf)}</>}</span>
            {locked && u.lockedKey && <span className="dim">{t(u.lockedKey)}</span>}
          </div>
        </div>
      </Tip>
      {fam && <FamiliarButton id={fam.id} />}
      {qty === 'target' && game.hasGrant('automation.queue') && <Tip content={<TipBody title={queueLabel} body={t('up.qty.queue.help')} />}>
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
    <Tip content={<TipBody title={t(f.nameKey)} body={t(f.descKey)} extra={pause ? <div className="dim">{t(pause)}</div> : undefined} />}>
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
    <Tip content={<TipBody title={t(labelKey)} body={t(`${labelKey}.help`)} />}>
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
      <Tip content={<TipBody title={t('up.qty')} body={t('up.qty.help')} />}>
        <div className="seg">
          {QTYS.filter(q => q !== 'milestone' || game.state.life.reforges > 0).map(q => <button key={q} className={qty === q ? 'on' : ''} onClick={() => { setSettings({ buyQty: q }); sfx('toggle') }}>{q === 'max' ? t('up.qty.max') : q === 'milestone' ? t('ui.text.972d25d089') : q === 'target' ? t('up.qty.target') : `×${q}`}</button>)}
        </div>
      </Tip>
      <span className="spacer" />
      {capped.length > 0 && (
        <Tip content={<TipBody title={t('up.fill')} body={t('up.fill.help')} />}>
          <button className="btn small" onClick={() => { if (game.buyCapped(ids)) sfx('buy') }}><Icon name="check" size={13} />{t('up.fill')}</button>
        </Tip>
      )}
      {qty === 'target' && <label className="up-buy-target">
        <span>{t('up.qty.level')}</span>
        <input className="field mono" aria-label={t('up.qty.level')} type="text" inputMode="numeric" value={level}
          onChange={e => setSettings({ buyLevel: e.target.value })} />
        <span className="dim">{t('up.qty.target.help')}</span>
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
      <div className="up-list scroll">
        {groups[cur].map(u => <UpgradeRow key={u.id} id={u.id} />)}
      </div>
      <BuyBar ids={groups[cur].map(u => u.id)} />
      {fams.length > 0 && (
        <div className="up-fams">
          <span className="eyebrow">{t('up.familiars')} <Help>{t('up.familiars.help')}</Help></span>
          {fams.map(f => <FamiliarButton key={f.id} id={f.id} wide />)}
          {game.hasGrant('familiar.clock') && <FamiliarOption option="clockProtectAscend" labelKey="fam.clock.protectAscend" />}
          {game.hasGrant('familiar.scribe') && <FamiliarOption option="scribeOnlyKnown" labelKey="fam.scribe.onlyKnown" />}
          <GrowthSummary /><AutomationTargets />
        </div>
      )}
    </aside>
  )
}
