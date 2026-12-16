import { FolderFilter } from '../DesignFolders'
import { SidePanel, usePanelLayout } from '../kit/SidePanel'
import { GlossaryText } from '../kit/Tip'
import { MobileSheet, openSheet, useSheets } from '../kit/MobileSheet'
import { useDevice } from '../kit/device'
import { useMemo, useRef, useState } from 'react'
import { R } from '../../core/registry'
import { fmt, fmtMul, fmtPct, fmtQuality } from '../../core/math/format'
import { useLibrarySummaries } from '../blueprint/useLibrarySummaries'
import { albumCheck, albumMul, albumNextStage, albumSlot, albumSlotsOpen, albumThreshold, endingReached, enshrine, graduationCount, GRADUATION_TASKS, unenshrine } from '../../content/economy/chapter6'
import { BAL } from '../../content/economy/balance'
import { fmtDuration, t, useLocale } from '../../i18n'
import { game, saveNow } from '../runtime'
import { useGameChange, useTicker, useUI } from '../store'
import { Help, Tip, TipBody } from '../kit/Tip'
import { referenceTargetForRule } from '../codex/wikiReference'
import { Icon } from '../kit/Icon'
import { SigilThumb } from '../sigil/render'
import { sfx } from '../audio/sfx'
import { AlbumArtworkDialog, AlbumArtworkImage, AlbumSnapshotButton } from './AlbumArtwork'
import { albumArtwork } from './artwork'
import { ruleDesc } from '../kit/ruleText'
import './album.css'
import { useReadingZoom } from '../kit/readingZoom'

const ruleName = (id: string) => t(R.rules.get(id)?.nameKey ?? id)

function Sig({ ids, hot = [] }: { ids: string[]; hot?: string[] }) {
  useLocale()
  return (
    <div className="al-sig">
      {ids.map(id => (
        <Tip key={id} content={() => <TipBody title={ruleName(id)} body={R.rules.has(id) ? ruleDesc(R.rules.must(id)) : ''} target={R.rules.has(id) ? referenceTargetForRule(id) : undefined} />}>
          <span className={`chip ${hot.includes(id) ? 'clash' : ''}`}><Icon name={R.rules.get(id)?.icon ?? 'codex'} size={12} />{ruleName(id)}</span>
        </Tip>
      ))}
    </div>
  )
}

export function Album() {
  const reading = useReadingZoom('page.album')
  const panelStyle = usePanelLayout('album')
  useLocale()
  useGameChange()
  useTicker(2)
  const album = game.state.album
  const slots = BAL.ch6.album.slots
  const openSlots = albumSlotsOpen(game)
  const nf = useUI(s => s.settings.numberFormat)
  const mobile = useDevice(d => d.mobile)
  const sheetOpen = useSheets(s => s.open.album === 'main')
  const [pick, setPick] = useState<string | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [rite, setRite] = useState<string | null>(null)
  const [artwork, setArtwork] = useState<string | null>(null)
  const drawingVersion = game.designsKey()
  const [nameFilter, setNameFilter] = useState('')
  const [order, setOrder] = useState<'saved' | 'quality'>('saved')
  const [folder, setFolder] = useState('')
  const [page, setPage] = useState(0)
  const listRef = useRef<HTMLDivElement>(null)
  const requirementsRef = useRef<HTMLUListElement>(null)
  const changePage = (next: number) => { setPage(next); listRef.current?.scrollTo({ top: 0 }) }
  const [slot, setSlot] = useState(() => Array.from({ length: slots }, (_, i) => i).find(i => !albumSlot(album, i)) ?? 0)
  const task = GRADUATION_TASKS[slot]
  const taskName = (i: number) => t(GRADUATION_TASKS[i] ? `album.task.${GRADUATION_TASKS[i].id}` : 'album.task.free')
  const nextStage = albumNextStage(game, slot)
  const recognitions = Object.keys(game.state.flags).filter(id => /^album\.[0-6]\.[1-3]$/.test(id) && game.state.flags[id]).length
  const legacy = album.filter(e => e.slot === undefined)
  const summaries = useLibrarySummaries(game, !mobile || sheetOpen, undefined, { required: true })
  const gens = game.state.designOrder.flatMap(id => {
    const a = summaries.cache.get(id)
    return a?.kind === 'generator' ? [{ id, P: a.P, analysis: a }] : []
  })
  const search = nameFilter.trim().toLocaleLowerCase()
  const candidates = gens.filter(({ id }) => {
    const design = game.state.designs[id]
    return (!folder || (design.folderId ?? 'unfiled') === folder) && design.name.toLocaleLowerCase().includes(search)
  })
  if (order === 'quality') candidates.sort((a, b) => a.P === b.P ? 0 : a.P > b.P ? -1 : 1)
  const pages = Math.max(1, Math.ceil(candidates.length / 24)), currentPage = Math.min(page, pages - 1)
  const visibleCandidates = candidates.slice(currentPage * 24, (currentPage + 1) * 24)
  const check = pick ? albumCheck(game, pick, slot) : null
  const opened = album.find(e => e.id === open)
  const reviewSlot = opened?.slot !== undefined && opened.slot < GRADUATION_TASKS.length && (opened.stage ?? 3) < 3 ? opened.slot : undefined
  const savedCheck = opened && reviewSlot !== undefined ? albumCheck(game, opened.did, reviewSlot) : null
  const mul = albumMul(album)
  const doEnshrine = (did = pick, targetSlot = slot, stage?: number) => {
    if (!did) return
    const name = game.state.designs[did]?.name ?? ''
    if (enshrine(game, did, targetSlot, stage)) {
      saveNow()
      sfx('star')
      // The rite shows the newest entry (a replaced slot keeps its id).
      const e = game.state.album.find(x => x.did === did && Math.abs(x.at - game.state.life.playTime) < 1) ?? game.state.album[game.state.album.length - 1]
      if (e) setRite(e.id)
      useUI.getState().toast({ tone: 'gold', titleKey: 'toast.album', bodyKey: 'toast.album.body', params: { name, m: fmtMul(albumMul(game.state.album)) }, ttl: 7000 })
      setPick(null)
      const next = Array.from({ length: slots }, (_, i) => i).find(i => !albumSlot(game.state.album, i))
      if (open) setSlot(targetSlot)
      else if (next !== undefined) setSlot(next)
    }
  }

  const riteEntry = album.find(e => e.id === rite)
  const artworkEntry = album.find(e => e.id === artwork)
  const selectSlot = (i: number, entryId: string | null) => {
    setSlot(i)
    setOpen(!mobile && open === entryId ? null : entryId)
    if (mobile) openSheet('album')
  }
  const activeCheck = opened ? savedCheck : check
  const requirements = activeCheck ? [
    ...activeCheck.reqs.map(r => ({
      key: r.key, ok: r.ok,
      text: r.key === 'album.req.slot' && !r.ok
        ? t('album.submit.locked', { n: Math.min(activeCheck.slot, GRADUATION_TASKS.length) })
        : t(r.key, { ...r.params, n: typeof r.params.n === 'number' ? fmt(r.params.n) : r.params.n ?? '' }),
    })),
    ...Object.entries(activeCheck.cost).map(([currency, amount]) => ({
      key: currency, ok: game.canAfford({ [currency]: amount }),
      text: t('album.req.material', { currency: t(R.resources.must(currency).nameKey), n: fmt(amount, nf) }),
    })),
  ] : []
  const missing = requirements.find(r => r.key === 'album.req.slot' && !r.ok) ?? requirements.find(r => !r.ok)
  const source = opened?.did ?? pick
  let status = missing ? t('album.submit.unmet', { requirement: missing.text }) : ''
  if (!activeCheck) {
    if (slot >= openSlots) status = t('album.submit.locked', { n: Math.min(slot, GRADUATION_TASKS.length) })
    else if (!source) status = t('album.submit.choose')
    else status = t(game.state.designs[source] ? 'album.submit.solve' : 'album.submit.removed')
  }
  const requirementList = activeCheck && (
    <ul className="al-reqs" ref={requirementsRef} tabIndex={-1} aria-label={t('album.submit.conditions')}>
      {requirements.map(r => (
        <li key={r.key} className={r.ok ? 'ok' : 'missing'}>
          <Icon name={r.ok ? 'check' : 'close'} size={12} />
          <span>{r.ok ? r.text : t('album.submit.unmet', { requirement: r.text })}</span>
        </li>
      ))}
    </ul>
  )
  const freeSubmit = !opened && check?.stage === 3 && !game.state.flags[`album.${slot}.2`] && albumCheck(game, pick!, slot, 2)?.ok && (
    <button className="btn" onClick={() => doEnshrine(pick, slot, 2)}>{t('album.commission.free')}</button>
  )
  const submission = (!opened || reviewSlot !== undefined) && (
    <div className="al-submit">
      {status && <div className="al-submit-feedback">
        <span id="album-submit-status" role="status">{status}</span>
        {mobile && missing && <button className="btn sm ghost" onClick={() => {
          requirementsRef.current?.scrollIntoView({ block: 'start' })
          requirementsRef.current?.focus({ preventScroll: true })
        }}>{t('album.submit.conditions')}</button>}
      </div>}
      <div className="al-submit-actions">
        {freeSubmit}
        <button className="btn primary" disabled={!activeCheck?.ok} aria-describedby={status ? 'album-submit-status' : undefined}
          onClick={() => doEnshrine(source, reviewSlot ?? slot)}>
          {!opened && <Icon name="album" size={14} />}
          {t(opened ? 'album.review.saved' : albumSlot(album, slot) ? 'album.replace' : 'album.enshrine')}
          {(task || reviewSlot !== undefined) && ` · ${t(`album.stage.${activeCheck?.stage ?? nextStage}`)}`}
        </button>
      </div>
    </div>
  )
  const overview = <>
    <div className="panel-title">
      <Icon name="album" size={15} />
      <span>{t('album.title')}</span>
      <span className="spacer" />
      <Help title={t('album.title')} article="album" section="requirements">{t('album.help')}</Help>
    </div>
    <div className="an-head">
      <Tip content={<TipBody title={t('album.mul')} body={t('album.mul.help')} target={{ id: 'album', section: 'album.mul.help' }} />}>
        <div className="an-big al-multiplier"><span>{t('album.mul')}</span><span className="mono">{fmtMul(mul)}</span></div>
      </Tip>
      <div className="an-sub mono">{t('album.slots', { n: album.filter(e => e.slot !== undefined).length, max: openSlots })}</div>
      <div className={`an-sub ${endingReached(album) ? 'gold' : ''}`}>{t('album.goal', { n: graduationCount(album), max: GRADUATION_TASKS.length })}</div>
      <div className="an-sub mono">{t('album.review.progress', { n: recognitions, max: GRADUATION_TASKS.length * 3 })}</div>
      {game.state.flags.ending && !endingReached(album) && <div className="an-sub gold">{t('album.legacy.ending')}</div>}
    </div>
  </>
  return (
    <div className="al-view" data-panel-layout="album" style={panelStyle}>
      {riteEntry && <AlbumRite e={riteEntry} n={(riteEntry.slot ?? album.indexOf(riteEntry)) + 1} onClose={() => setRite(null)} />}
      {artworkEntry && <AlbumArtworkDialog key={artworkEntry.id} entry={artworkEntry} version={drawingVersion} onClose={() => setArtwork(null)} />}
      <div className="al-grid" {...reading}>
        {Array.from({ length: slots }, (_, i) => {
          const e = albumSlot(album, i)
          if (!e) {
            const sealed = i >= openSlots
            return (
              <button key={i} className={`al-slot empty ${sealed ? 'sealed' : ''} ${slot === i && !open ? 'next on' : ''}`} onClick={() => selectSlot(i, null)}>
                <span className="al-no mono">{String(i + 1).padStart(2, '0')}</span>
                <Icon name={GRADUATION_TASKS[i] ? R.rules.get(GRADUATION_TASKS[i].rules[0])?.icon ?? 'album' : 'album'} size={24} />
                <span className="al-name serif">{taskName(i)}</span>
                {GRADUATION_TASKS[i] && <span className="chip">{t(`album.stage.${albumNextStage(game, i)}`)}</span>}
                <span className="al-need mono">P ≥ {fmt(albumThreshold(i, albumNextStage(game, i)), nf)}</span>
                {sealed && (
                  <Tip content={<TipBody title={t('album.slot.sealed')} target={{ id: 'album', section: 'requirements' }} body={t(i < 7 ? 'album.slot.research.help' : 'album.slot.free.help')} />}>
                    <span className="al-need mono"><Icon name={i < 7 ? 'codex' : 'album'} size={12} />{t(i < 7 ? 'album.slot.research' : 'album.slot.free')}</span>
                  </Tip>
                )}
              </button>
            )
          }
          return (
            <button key={e.id} data-search-title={e.name} data-search-text={taskName(i)} className={`al-slot work ${open === e.id ? 'on' : ''} ${e.named.includes('named.yantra') ? 'crown' : ''} ${check?.clash.some(c => c.id === e.id) ? 'clash' : ''}`} onClick={() => selectSlot(i, e.id)}>
              <span className="al-no mono">{String(i + 1).padStart(2, '0')}</span>
              <div className="al-work-head"><span className="al-task-name">{taskName(i)}</span>
                <span className="chip">{t(`album.stage.${e.stage ?? 3}`)}</span></div>
              <div className="al-thumb" aria-hidden><AlbumArtworkImage doc={e.doc} version={drawingVersion} name={e.name} /></div>
              <span className="al-name serif">{e.name}</span>
              <span className="al-p mono">P {fmtQuality(e.P)}</span>
            </button>
          )
        })}
      </div>
      <SidePanel id="album.right" title={t('album.title')}><MobileSheet id="album" peek={<span className="m-peek"><span className="m-peek-title">{t('album.sheet')}</span></span>}><aside className="al-panel panel">
        {!mobile && overview}
        <div className="al-body scroll">
        {mobile && overview}
        <div className="al-assignment">
          <div className="serif">{String(slot + 1).padStart(2, '0')} · {taskName(slot)}</div>
          <div className="an-sub mono">{t(`album.stage.${nextStage}`)} · P ≥ {fmt(albumThreshold(slot, nextStage), nf)}</div>
          {task && <>
            <div className="al-assignment-row"><span className="an-sub"><GlossaryText>{t(`album.task.${task.id}.desc`)}</GlossaryText></span>
              <Help title={t('album.method.share')} article="album" section="requirements">{t('album.method.help', { n: Math.round(BAL.ch6.album.methodShare * 100) })}</Help>
            </div>
            <div className="al-assignment-row"><span className="an-sub gold">{t('album.review.reward', { m: BAL.ch6.album.stageOutput, a: BAL.ch6.album.stageAether, s: BAL.ch6.album.stageSeal })}</span>
              <Help title={t(`album.stage.${nextStage}`)} article="album" section="payment">{t('album.review.brief')}</Help>
            </div>
          </>}
        </div>
        {opened ? (
          <div className="al-detail">
            <div className="al-detail-name serif">{opened.name}</div>
            <div className="al-work-meta"><span className="mono">P {fmtQuality(opened.P)}</span> · {t('album.at', { t: fmtDuration(opened.at * 1000) })}</div>
            <button className="al-detail-thumb al-art-open" aria-label={t('album.snapshot.view')} onClick={() => setArtwork(opened.id)}>
              <AlbumArtworkImage doc={opened.doc} version={drawingVersion} name={opened.name} />
              <span className="al-zoom-label"><Icon name="search" size={13} />{t('album.snapshot.view')}</span>
            </button>
            <div className="al-work-actions">
              <button className="btn sm" onClick={() => useUI.getState().setModal({ kind: 'share-album', albumId: opened.id })}><Icon name="share" size={14} />{t('album.share')}</button>
              <AlbumSnapshotButton key={opened.id} entry={opened} version={drawingVersion} />
            </div>
            <div className="al-label">{t('album.sig')}</div>
            <Sig ids={opened.sig} />
            {opened.named.length > 0 && (
              <div className="al-sig">{opened.named.map(n => <span key={n} className="chip gold"><Icon name="star" size={12} /><GlossaryText>{t(R.named.get(n)?.nameKey ?? n)}</GlossaryText></span>)}</div>
            )}
            {opened.methodShare !== undefined && opened.slot !== undefined && opened.slot < GRADUATION_TASKS.length && <div className="an-sub mono">{t('album.method.share')} {fmtPct(opened.methodShare)}</div>}
            {requirementList}
            {savedCheck && game.hasGrant('automation.queue') && (
              <button className="btn sm" onClick={() => game.enqueueGoal({ kind: 'album', id: opened.did, slot: savedCheck.slot, stage: savedCheck.stage })}>
                {t('album.review.queue')}
              </button>
            )}
            <button className="btn sm" onClick={() => setOpen(null)}>{t('album.choose.new')}</button>
            <button className="btn sm" onClick={() => { unenshrine(game, opened.id); saveNow(); setOpen(null) }}><Icon name="trash" size={13} />{t('album.remove')}</button>
          </div>
        ) : (
          <>
            <div className="al-label">{t('album.pick')}</div>
            <div className="al-picker-controls">
              {game.state.designFolders.length > 0 && <label>{t('studio.folder')}<FolderFilter value={folder} onChange={id => { setFolder(id); changePage(0) }} /></label>}
              <label>{t('album.pick.search')}<input className="field" value={nameFilter}
                placeholder={t('album.pick.search.placeholder')} onChange={e => { setNameFilter(e.target.value); changePage(0) }} /></label>
              <label>{t('album.pick.order')}<select className="field" value={order}
                onChange={e => { setOrder(e.target.value as typeof order); changePage(0) }}>
                <option value="saved">{t('bp.filter.saved')}</option>
                <option value="quality">{t('album.pick.quality')}</option>
              </select></label>
            </div>
            <div className="an-sub al-picker-count" aria-live="polite">{t('album.pick.count', { n: candidates.length, total: gens.length })}</div>
            <div className="al-list" ref={listRef} aria-busy={summaries.pending}>
              {summaries.pending && <div className="an-sub" role="status">{t('analysis.updating')}</div>}
              {summaries.error && <button className="btn sm" onClick={summaries.retry}>{t('analysis.retry')}</button>}
              {!summaries.pending && !summaries.error && gens.length === 0 && <div className="an-sub"><GlossaryText>{t('album.empty')}</GlossaryText></div>}
              {!summaries.pending && gens.length > 0 && candidates.length === 0 && <div className="an-sub">{t('album.pick.noMatch')}</div>}
              {visibleCandidates.map(({ id, P, analysis }) => {
                const d = game.state.designs[id]
                const inAlbum = album.some(e => e.did === id)
                return (
                  <button key={id} data-search-title={d.name} className={`al-row ${pick === id ? 'on' : ''}`} onClick={() => setPick(pick === id ? null : id)}>
                    <SigilThumb doc={d.doc} analysis={analysis} size={34} ward={false} />
                    <span className="al-row-name">{d.name}</span>
                    {inAlbum && <Icon name="album" size={12} />}
                    <span className="spacer" />
                    <span className="mono">P {fmtQuality(P)}</span>
                  </button>
                )
              })}
            </div>
            {pages > 1 && <div className="al-picker-pages">
              <button className="btn sm" disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)}>{t('album.pick.previous')}</button>
              <span className="mono">{t('album.pick.page', { n: currentPage + 1, max: pages })}</span>
              <button className="btn sm" disabled={currentPage === pages - 1} onClick={() => changePage(currentPage + 1)}>{t('album.pick.next')}</button>
            </div>}
            {check && (
              <div className="al-check">
                <div className="al-label">{t('album.candidate')}</div>
                <div className="an-sub">{game.state.designs[pick!]?.name}</div>
                <Sig ids={check.sig} />
                {task && <div className="an-sub al-method-value mono">{t('album.method.share')} {fmtPct(check.methodShare)} / {fmtPct(BAL.ch6.album.stageShares[check.stage - 1])}</div>}
                {check.clash.map(c => <div key={c.id} className="an-sub clash">{t('album.clash', { name: c.name })}</div>)}
                {requirementList}
                {task && game.hasGrant('automation.queue') && <button className="btn sm" onClick={() => game.enqueueGoal({ kind: 'album', id: pick!, slot, stage: check.stage })}>{t('album.review.queue')}</button>}
              </div>
            )}
          </>
        )}
        {!mobile && submission}
        {legacy.length > 0 && <div className="al-archive">
          <div className="al-label">{t('album.legacy.title')}</div>
          <Help title={t('album.title')} article="album" section="payment">{t('album.legacy.help')}</Help>
          {legacy.map(e => <button key={e.id} data-search-title={e.name} className={`al-row ${open === e.id ? 'on' : ''}`} onClick={() => setOpen(open === e.id ? null : e.id)}>
            <span className="al-row-name">{e.name}</span><span className="spacer" /><span className="mono">P {fmtQuality(e.P, nf)}</span>
          </button>)}
        </div>}
        </div>
        {mobile && submission}
      </aside></MobileSheet></SidePanel>
    </div>
  )
}

/** Level-3 feedback: the new work draws itself stroke by stroke, then its plate appears. */
function AlbumRite({ e, n, onClose }: { e: import('../../core/economy/types').AlbumEntry; n: number; onClose: () => void }) {
  useLocale()
  const reduce = useUI(s => s.settings.reduceMotion)
  const nf = useUI(s => s.settings.numberFormat)
  const version = game.designsKey()
  const frame = useMemo(() => albumArtwork(e.doc, id => game.state.designs[id]?.doc).frame, [e.doc, version])
  const strokes = e.doc.shapes.length
  const step = Math.min(180, 2400 / Math.max(1, strokes))
  const plateAt = reduce ? 0 : Math.round(strokes * step + 700)
  return (
    <div className="al-rite" role="dialog" aria-label={e.name} onClick={onClose}>
      <div className="al-rite-work">
        <SigilThumb doc={e.doc} size={300} stroke={1.3} frame={frame} draw={reduce ? undefined : { step }} />
      </div>
      <div className="al-rite-plate" style={{ animationDelay: `${plateAt}ms` }}>
        <div className="al-rite-name serif">{e.name}</div>
        <div className="al-rite-meta mono">{t('album.rite.meta', { p: fmtQuality(e.P, nf), n, h: fmtDuration(e.at * 1000) })}</div>
      </div>
      <button className="btn sm ghost al-rite-close" onClick={onClose}>{t('album.rite.close')}</button>
    </div>
  )
}
