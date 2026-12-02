import { GlossaryText } from '../kit/Tip'
import { EDIT_ACTIONS } from '../studio/actions'
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import { APP_VERSION, SOURCE_REPOSITORY } from '../about'
import { R } from '../../core/registry'
import { visibleNamed } from '../../core/sigil/named-visibility'
import { fmt } from '../../core/math/format'
import { exportSave } from '../../core/save/save'
import { readSaveCodeInBackground, SAVE_FILE_ACCEPT, readTextFile } from '../saveLoader'
import { buildDesignPackage, DesignPackageError, designDependencies, exportDesignPackage, readDesignShare } from '../../core/save/designPackage'
import { Game } from '../../core/economy/game'
import { fmtDuration, t, useLocale } from '../../i18n'
import { activeSaveSlot, canPlaySave, game, isWeeklyWorkshop, onGameReplaced, replaceGamePersisted, saveNow, saveSlotName, type OfflineReport } from '../runtime'
import { FONT_SCALES, useUI, useTicker, type Settings, type SettingsTab } from '../store'
import { SKINS } from '../skin'
import { Icon } from '../kit/Icon'
import { useReadingZoom } from '../kit/readingZoom'
import { Help } from '../kit/Tip'
import { ResGlyph } from './TopBar'
import { sfx } from '../audio/sfx'
import { SaveSlotsPanel } from './SaveSlots'
import { SaveRecoveryPanel } from './SaveRecovery'
import { SaveCompatibilityPanel } from './SaveCompatibility'
import { SpeedrunPanel } from './Speedrun'
import { PrestigeForecast } from './PrestigeForecast'
import { useShellDisplay } from './ShellDisplay'
import { FileShareButton, copyText } from '../kit/FileShareButton'
import { detectTouch } from '../kit/device'
import { downloadText } from '../kit/download'
import { importDesignInBackground, type ImportProgress } from '../studio/designImport'
import { DesignShare } from '../share/DesignShare'
import { desktop } from '../desktop'
import { editingText } from '../studio/actions'

const Weekly = lazy(() => import('../weekly/WeeklyPanel').then(m => ({ default: m.WeeklyPanel })))
const ReleaseNotes = lazy(() => import('../title/ReleaseNotes').then(m => ({default:m.ReleaseNotes})))

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
export function Shell({ title, children, onClose, wide, className = '', acknowledgeOnly = false }: { title: ReactNode; children: ReactNode; onClose: () => void; wide?: boolean; className?: string; acknowledgeOnly?: boolean }) {
  const reading = useReadingZoom('dialog')
  useLocale()
  const box = useRef<HTMLDivElement>(null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => {
    const back = document.activeElement as HTMLElement | null
    const el = box.current
    if (el) {
      // first control in the body, else the dialog itself (the close button is a last resort)
      const body = el.querySelector<HTMLElement>('.modal-body [data-autofocus]') ?? el.querySelector<HTMLElement>(`.modal-body ${FOCUSABLE.split(', ').join(', .modal-body ')}`)
      ;(detectTouch() ? el : body ?? el).focus({ preventScroll: true })
    }
    return () => { if (back && document.contains(back)) back.focus({ preventScroll: true }) }
  }, [])
  const onKey = (e: React.KeyboardEvent) => {
    // keep keyboard input inside the dialog: nothing behind it reacts
    e.stopPropagation()
    if (e.key === 'Escape') { e.preventDefault(); if (!acknowledgeOnly) closeRef.current(); return }
    if (e.key !== 'Tab' || !box.current) return
    const items = [...box.current.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(x => x.offsetParent !== null)
    if (!items.length) { e.preventDefault(); return }
    const first = items[0], last = items[items.length - 1]
    const cur = document.activeElement
    if (e.shiftKey && (cur === first || cur === box.current)) { e.preventDefault(); last.focus() }
    else if (!e.shiftKey && cur === last) { e.preventDefault(); first.focus() }
  }
  return (
    <div className="modal-back" onPointerDown={e => { if (!acknowledgeOnly && e.target === e.currentTarget) onClose() }} onKeyDown={onKey}>
      <div ref={box} tabIndex={-1} className={`modal panel ${wide ? 'wide' : ''} ${className}`} role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : undefined} {...reading}>
        <div className="modal-head">
          <span className="serif modal-title">{title}</span>
          <span className="spacer" />
          {!acknowledgeOnly && <button className="btn ghost icon" onClick={onClose} aria-label={t('common.close')}><Icon name="close" /></button>}
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  )
}
function Slider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <div className="slider">
      <input type="range" aria-label={label} min={0} max={1} step={0.01} value={value} onChange={e => onChange(Number(e.target.value))} style={{ ['--v' as string]: `${value * 100}%` }} />
      <span className="mono dim">{Math.round(value * 100)}</span>
    </div>
  )
}

function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return <button type="button" role="switch" aria-checked={on} aria-label={label} className={`toggle ${on ? 'on' : ''}`} onClick={() => { onChange(!on); sfx('toggle') }}><i /></button>
}

function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { v: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg">
      {options.map(o => <button key={String(o.v)} className={o.v === value ? 'on' : ''} onClick={() => { onChange(o.v); sfx('tap') }}>{o.label}</button>)}
    </div>
  )
}

function Row({ label, children }: { label: ReactNode; children: ReactNode }) {
  const id = useId()
  return <div className="set-row"><span className="set-label" id={id}>{label}</span><span className="set-ctrl" role="group" aria-labelledby={id}>{children}</span></div>
}

function SettingsModal({ onClose, initialTab = 'general', savesOnly = false }: { onClose: () => void; initialTab?: SettingsTab; savesOnly?: boolean }) {
  useLocale()
  const s = useUI(x => x.settings)
  const set = useUI(x => x.setSettings)
  const setModal = useUI(x => x.setModal)
  const setView = useUI(x => x.setView)
  const toast = useUI(x => x.toast)
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const [fullscreen, setFullscreen] = useState(false)
  useEffect(() => { void desktop?.isFullscreen().then(setFullscreen) }, [])
  useEffect(() => { setTab(initialTab) }, [initialTab])
  const content = useRef<HTMLDivElement>(null)
  useEffect(() => { content.current?.scrollTo({ top: 0 }) }, [tab])
  const tabs: SettingsTab[] = ['general', 'visuals', 'play', 'save', 'stats', 'about', ...(game.state.speedrun ? ['speedrun' as const] : [])]
  const [exportText, setExportText] = useState('')
  const [importText, setImportText] = useState('')
  const [importErr, setImportErr] = useState<false | 'invalid' | 'read'>(false)
  const exportField = useRef<HTMLTextAreaElement>(null)
  const [readingFile, setReadingFile] = useState(false)
  const importFile = useRef<HTMLInputElement>(null)
  const mounted = useRef(true)
  useEffect(() => { mounted.current = true; return () => { mounted.current = false } }, [])
  const makeExport = () => {
    saveNow()
    const text = exportSave(game.state)
    setExportText(text)
    return text
  }
  const downloadSave = () => {
    downloadText(makeExport(), `sigilwright-save-${activeSaveSlot()}-${Date.now()}.txt`)
  }
  const requestImport = async (text: string) => {
    setReadingFile(true)
    setImportErr(false)
    const slot = activeSaveSlot()
    try {
      const st = await readSaveCodeInBackground(text.trim())
      if (!mounted.current) return
      if (activeSaveSlot() !== slot) { setImportErr('read'); return }
      setModal({ kind: 'confirm', titleKey: 'settings.import.confirm', bodyKey: 'settings.import.confirm.body', params: { name: saveSlotName() || t('settings.slots.default', { n: activeSaveSlot() }) }, confirmKey: 'settings.import.do', onConfirm: async () => {
        const ok = await replaceGamePersisted(new Game(st))
        if (ok) { game.recordAction('import'); saveNow() }
        toast({ tone: ok ? 'gold' : 'plain', titleKey: ok ? 'settings.import.done' : 'settings.slots.storage' })
      } })
    } catch { if (mounted.current) setModal({kind:'save-compatibility',raw:text}) }
    finally { if (mounted.current) setReadingFile(false) }
  }
  const loadFile = async (file: File) => {
    setReadingFile(true)
    setImportErr(false)
    try {
      const text = await readTextFile(file)
      if (!mounted.current) return
      setImportText(text)
      await requestImport(text)
    } catch { if (mounted.current) setImportErr('read') }
    finally { if (mounted.current) setReadingFile(false) }
  }
  const nf = s.numberFormat
  const L = game.state.life
  const p = (k: Partial<Settings>) => set(k)
  return (
    <Shell title={t(savesOnly ? 'settings.slots.title' : 'settings.title')} onClose={onClose} wide className="settings-modal">
      <div className={`set-layout${savesOnly ? ' set-layout-single' : ''}`}>
        {!savesOnly && <>
        <nav className="set-tabs set-nav" role="tablist" aria-label={t('settings.category')} aria-orientation="vertical" onKeyDown={event => {
          if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
          event.preventDefault()
          const index = tabs.indexOf(tab)
          const next = tabs[event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowDown' ? 1 : -1) + tabs.length) % tabs.length]
          setTab(next); document.getElementById('settings-tab-' + next)?.focus()
        }}>
          {tabs.map(k => <button type="button" role="tab" key={k} id={'settings-tab-' + k} aria-selected={tab === k} aria-controls="settings-panel" tabIndex={tab === k ? 0 : -1} data-settings-tab={k} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{t(`settings.tab.${k}`)}</button>)}
        </nav>
        <label className="set-category"><span>{t('settings.category')}</span><select className="field" aria-label={t('settings.category')} value={tab} onChange={event => setTab(event.target.value as SettingsTab)}>
          {tabs.map(k => <option key={k} value={k}>{t(`settings.tab.${k}`)}</option>)}
        </select></label></>}
        <div className="set-content" id="settings-panel" role="tabpanel" aria-label={t(`settings.tab.${tab}`)} data-settings-panel={tab} ref={content}>
      {tab === 'speedrun' && <SpeedrunPanel />}
      {tab === 'general' && (
        <div className="set-sec">
          <div className="eyebrow">{t('settings.display')}</div>
          {desktop && <Row label={t('desktop.display')}><select className="field" aria-label={t('desktop.display')} value={fullscreen ? 'fullscreen' : 'window'} onChange={e => { void desktop?.fullscreen(e.currentTarget.value === 'fullscreen').then(setFullscreen) }}>
            <option value="window">{t('desktop.window')}</option><option value="fullscreen">{t('desktop.fullscreen')}</option>
          </select></Row>}
          <Row label={t('settings.skin')}>
            <div className="skin-options" role="group" aria-label={t('settings.skin')}>
              {SKINS.map(skin => <button key={skin} type="button" data-choice={skin} aria-pressed={s.skin === skin} onClick={() => p({ skin })}>
                <i aria-hidden="true" />{t(`settings.skin.${skin}`)}
              </button>)}
            </div>
          </Row>
          <Row label={t('settings.layout')}><Seg value={s.layout} options={(['auto', 'desktop', 'mobile'] as const).map(v => ({ v, label: t(`settings.layout.${v}`) }))} onChange={v => p({ layout: v })} /></Row>
          <Row label={t('settings.uiScale')}><Seg value={s.uiScale} options={[0.9, 1, 1.1, 1.25].map(v => ({ v, label: `${Math.round(v * 100)}%` }))} onChange={v => p({ uiScale: v })} /></Row>
          <Row label={t('settings.cursor')}><Seg value={s.cursorStyle} options={[{ v: 'sigil', label: t('settings.cursor.sigil') }, { v: 'system', label: t('settings.cursor.system') }]} onChange={v => p({ cursorStyle: v })} /></Row>
          <Row label={t('settings.fontScale')}>
            <select className="field set-font-size" aria-label={t('settings.fontScale')} value={s.fontScale} onChange={e => p({ fontScale: Number(e.target.value) })}>
              {FONT_SCALES.map(v => <option key={v} value={v}>{Math.round(v * 100)}%</option>)}
            </select>
          </Row>
          <Row label={<>{t('settings.readingZoom')} <Help>{t('settings.readingZoom.help')}</Help></>}>
            <button className="btn sm" onClick={() => p({ readingZoom: {} })}>{t('settings.readingZoom.reset')}</button>
          </Row>
          <Row label={t('settings.numberFormat')}>
            <Seg value={s.numberFormat} options={[{ v: 'standard', label: t('settings.nf.standard') }, { v: 'scientific', label: t('settings.nf.scientific') }, { v: 'chinese', label: t('settings.nf.chinese') }]} onChange={v => p({ numberFormat: v })} />
          </Row>
        </div>
      )}
      {tab === 'visuals' && <div className="set-sec">
        <div className="eyebrow">{t('settings.previews')}</div>
        <Row label={<>{t('settings.sigilPreviews')} <Help article="solve" section="previews">{t('settings.sigilPreviews.help')}</Help></>}><Toggle label={t('settings.sigilPreviews')} on={s.sigilPreviews !== false} onChange={v => p({ sigilPreviews: v })} /></Row>
        <Row label={<>{t('settings.wikiPreviews')} <Help article="solve" section="previews">{t('settings.wikiPreviews.help')}</Help></>}><Toggle label={t('settings.wikiPreviews')} on={s.wikiPreviews !== false} onChange={v => p({ wikiPreviews: v })} /></Row>
        <div className="eyebrow">{t('settings.performance')}</div>
        <Row label={<>{t('settings.perf')} <Help>{t('settings.perf.help')}</Help></>}><Seg value={s.perf} options={(['auto', 'full', 'saver'] as const).map(v => ({ v, label: t(`settings.perf.${v}`) }))} onChange={v => p({ perf: v })} /></Row>
        <Row label={t('settings.reduceMotion')}><Toggle label={t('settings.reduceMotion')} on={s.reduceMotion} onChange={v => p({ reduceMotion: v })} /></Row>
        <Row label={t('settings.performanceWarnings')}><Toggle label={t('settings.performanceWarnings')} on={s.performanceWarnings} onChange={v => p({ performanceWarnings: v })} /></Row>
      </div>}
      {tab === 'play' && <div className="set-sec">
        <div className="eyebrow">{t('settings.audio')}</div>
        <Row label={t('settings.music')}><Slider label={t('settings.music')} value={s.music} onChange={v => p({ music: v })} /></Row>
        <Row label={t('settings.sfx')}><Slider label={t('settings.sfx')} value={s.sfx} onChange={v => p({ sfx: v })} /></Row>
        <Row label={t('settings.geometrySound')}><Toggle label={t('settings.geometrySound')} on={s.geometrySound} onChange={v => p({ geometrySound: v })} /></Row>
        <div className="eyebrow">{t('settings.guide.section')}</div>
        <Row label={t('settings.guide')}><Toggle label={t('settings.guide')} on={s.guide} onChange={v => p({ guide: v })} /></Row>
        <Row label={t('settings.guide.restart')}><button className="btn sm" disabled={!game.state.guide.done.length} onClick={() => { game.state.guide.done = []; p({ guide: true }); game.bus.emit('change', undefined) }}>{t('settings.guide.restart.go')}</button></Row>
        <div className="eyebrow">{t('settings.prompts')}</div>
        <Row label={t('settings.promptKindChange')}><Toggle label={t('settings.promptKindChange')} on={s.promptKindChange} onChange={v => p({ promptKindChange: v })} /></Row>
        <Row label={t('keys.title')}><button className="btn sm" onClick={() => useUI.getState().setModal({ kind: 'keys' })}>{t('keys.open')} <span className="kbd">?</span></button></Row>
      </div>}
      {tab === 'save' && (
        <div className="set-sec">
          <SaveSlotsPanel transfers={<>
            <input ref={importFile} type="file" accept={SAVE_FILE_ACCEPT} hidden onChange={e => {
              const file = e.currentTarget.files?.[0]
              e.currentTarget.value = ''
              if (file) void loadFile(file)
            }} />
            <button className="btn" disabled={readingFile} onClick={() => importFile.current?.click()}><Icon name="import" size={14} />{t(readingFile ? 'settings.import.reading' : 'settings.import.file')}</button>
            {importErr === 'read' && <span className="warn" role="alert">{t('settings.import.file.bad')}</span>}
          <details className="save-transfer"><summary>{t('desktop.transfer')}</summary>
          <div className="eyebrow">{t('settings.export')}</div>
          <div className="set-code">
            <textarea ref={exportField} className="field code" readOnly value={exportText} placeholder={t('settings.export.placeholder')} onFocus={e => e.target.select()} />
            <div className="set-code-acts">
              <button className="btn" disabled={!canPlaySave()} onClick={() => { const c = makeExport(); void copyText(c, exportField.current).then(ok => { if (mounted.current) toast({ tone: 'plain', titleKey: ok ? 'settings.export.done' : 'share.copy.failed' }) }) }}><Icon name="export" size={14} />{t('settings.export.do')}</button>
              <button className="btn" disabled={!canPlaySave()} onClick={downloadSave}><Icon name="export" size={14} />{t('settings.export.file')}</button>
              {!desktop && <FileShareButton blob={exportText ? new Blob([exportText], { type: 'text/plain' }) : undefined} filename={`sigilwright-save-${activeSaveSlot()}.txt`} />}
            </div>
          </div>
          <div className="eyebrow">{t('settings.import')}</div>
          <div className="set-code">
            <textarea className={`field code ${importErr ? 'bad' : ''}`} disabled={readingFile} value={importText} placeholder={t('settings.import.placeholder')} onChange={e => { setImportText(e.target.value); setImportErr(false) }} />
            <div className="set-code-acts">
              <button className="btn" disabled={readingFile || !importText.trim()} onClick={() => requestImport(importText)}><Icon name="import" size={14} />{t('settings.import.do')}</button>
              {importErr === 'invalid' && <span className="warn" role="alert">{t('settings.import.bad')}</span>}
            </div>
          </div>
          </details></>} />
        </div>
      )}
      {tab === 'stats' && (
        <div className="set-sec stats">
          <Row label={t('stats.playTime')}><span className="mono">{fmtDuration(L.playTime * 1000)}</span></Row>
          <Row label={t('stats.runTime')}><span className="mono">{fmtDuration(game.state.run.time * 1000)}</span></Row>
          <Row label={t('stats.reforges')}><span className="mono">{L.reforges}</span></Row>
          {L.fastestReforge > 0 && <Row label={t('stats.fastest')}><span className="mono">{fmtDuration(L.fastestReforge * 1000)}</span></Row>}
          <Row label={t('stats.manaTotal')}><span className="mono">{fmt(L.manaTotal, nf)}</span></Row>
          <Row label={t('stats.stardustTotal')}><span className="mono">{fmt(L.stardustTotal, nf)}</span></Row>
          <Row label={t('stats.shapes')}><span className="mono">{L.shapesPlaced}</span></Row>
          <Row label={t('stats.designs')}><span className="mono">{game.state.designOrder.length}</span></Row>
          <Row label={t('stats.rules')}><span className="mono">{R.rules.all().filter(r => r.id !== 'ld.settle' && game.state.rules[r.id] === 'mastered').length} / {R.rules.all().filter(r => r.id !== 'ld.settle').length}</span></Row>
          <Row label={t('stats.named')}><span className="mono">{visibleNamed({ ...game.state.namedDiscoveries, ...game.state.named }).filter(n => game.namedCollected(n.id)).length} / {visibleNamed({ ...game.state.namedDiscoveries, ...game.state.named }).length}</span></Row>
          <p className="set-flavor serif">{t('flavor.stats')}</p>
        </div>
      )}
      {tab === 'about' && (
        <div className="set-sec about">
          <div className="about-head">
            <div className="about-name serif">{t('game.title')}</div>
            <div className="about-sub mono faint">SIGILWRIGHT · {APP_VERSION}</div>
          </div>
          <Row label={t('about.dev')}><span className="serif">{t('about.dev.name')}</span></Row>
          <Row label={t('about.made')}><span>{t('about.made.who')}</span></Row>
          <Row label={t('about.tech')}><span className="mono dim">{t('about.tech.list')}</span></Row>
          <Row label={t('about.source')}><a href={SOURCE_REPOSITORY} target="_blank" rel="noreferrer" className="about-url">GitHub</a></Row>
          <p className="set-flavor serif">{t('flavor.about')}</p>
        </div>
      )}
        </div>
      </div>
      {!savesOnly && <div className="set-footer"><button className="btn" onClick={() => { saveNow(); onClose(); setView('title') }}><Icon name="moon" size={14} />{t('settings.toTitle')}</button></div>}
    </Shell>
  )
}

export let offlineReport: OfflineReport | null = null
export const setOfflineReport = (r: OfflineReport | null) => { offlineReport = r }

function OfflineModal({ onClose }: { onClose: () => void }) {
  useLocale()
  const nf = useUI(s => s.settings.numberFormat)
  const r = offlineReport
  if (!r) return null
  return (
    <Shell title={t('offline.title')} onClose={onClose}>
      <p className="off-time"><GlossaryText><span className="mono">{fmtDuration(r.seconds * 1000)}</span>{r.capped && <span className="dim"> · {t('offline.capped')}</span>}</GlossaryText></p>
      {!!r.skippedSeconds&&<p className="dim">{t('offline.skipped',{time:fmtDuration(r.skippedSeconds*1000)})}</p>}
      <div className="off-gains">
        {Object.entries(r.gains).map(([k, v]) => (
          <div key={k} className="off-row"><ResGlyph id={k} size={18} /><span>{t(`res.${k}`)}</span><span className="spacer" /><span className="mono">+{fmt(v, nf)}</span></div>
        ))}
      </div>
      <p className="set-flavor serif">{t('flavor.offline')}</p>
      <div className="modal-acts"><button className="btn primary" onClick={onClose}>{t('offline.ok')}</button></div>
    </Shell>
  )
}

function ShareModal({ designId, folderId, onClose }: { designId?: string; folderId?: string; onClose: () => void }) {
  const locale = useLocale()
  const result = useMemo(() => {
    const d = designId ? game.state.designs[designId] : undefined
    const folder = game.state.designFolders.find(f => f.id === folderId)
    const name = d?.name ?? folder?.name ?? ''
    try {
      if (!d && !folder) throw new DesignPackageError('missing', designId ?? folderId)
      const roots = designId ? [designId] : game.state.designOrder.filter(id => game.state.designs[id]?.folderId === folderId)
      const bundle = buildDesignPackage(game.state, roots, name, designId ? 'design' : 'folder')
      return { name, code: exportDesignPackage(bundle), roots: bundle.roots.length, dependencies: bundle.designs.length - bundle.roots.length }
    } catch (e) {
      return { name, code: '', error: e instanceof DesignPackageError ? t(`share.error.${e.reason}`, { name: e.designName }) : t('share.import.bad') }
    }
  }, [designId, folderId, locale])
  const [copied, setCopied] = useState(false)
  const [copyFailed, setCopyFailed] = useState(false)
  const copyField = useRef<HTMLTextAreaElement>(null)
  return (
    <Shell title={t(folderId ? 'bp.folder.share' : 'share.title')} onClose={onClose}>
      <p className="serif">{result.name}</p>
      {result.error ? <p className="warn" role="alert">{result.error}</p> : <div className="an-eyebrow-row"><span className="mono">{t('share.package.summary', { count: result.roots ?? 0, dependencies: result.dependencies ?? 0 })}</span><Help title={t('share.title')} article="sharing" section="code">{t('share.package.brief')}</Help></div>}
      {copyFailed && <p className="warn" role="alert">{t('share.copy.failed')}</p>}
      <textarea ref={copyField} className="field code" aria-label={t('share.code')} readOnly value={result.code} onFocus={e => e.target.select()} />
      <div className="modal-acts">
        <button className="btn" disabled={!result.code} onClick={() => downloadText(result.code, `sigilwright-${folderId ? 'folder' : 'design'}-${Date.now()}.txt`)}><Icon name="export" size={14} />{t('share.export.file')}</button>
        <button className="btn primary" disabled={!result.code} onClick={() => { void copyText(result.code, copyField.current).then(ok => { setCopied(ok); setCopyFailed(!ok) }) }}>
          <Icon name={copied ? 'check' : 'copy'} size={14} />{t(copied ? 'share.copied' : 'share.copy')}
        </button>
      </div>
    </Shell>
  )
}

function ImportDesignModal({ onClose }: { onClose: () => void }) {
  useLocale()
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)
  const [error, setError] = useState('')
  const [legacyApproved, setLegacyApproved] = useState(false)
  const [readingFile, setReadingFile] = useState(false)
  const [progress, setProgress] = useState<ImportProgress>()
  const importJob = useRef<AbortController | undefined>(undefined)
  const importFile = useRef<HTMLInputElement>(null)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    const off = onGameReplaced(() => importJob.current?.abort())
    return () => { off(); mounted.current = false; importJob.current?.abort() }
  }, [])
  const toast = useUI(s => s.toast)
  const importText = async (code: string, approved = false) => {
    if (importJob.current) return
    try {
      const r = readDesignShare(code.trim())
      if ('bundle' in r) {
        const job = new AbortController(); importJob.current = job
        setProgress({ index: 1, total: r.bundle.designs.length, phase: 'geometry' })
        const imported = await importDesignInBackground(game, r.bundle, job.signal, setProgress)
        if (!mounted.current) return
        toast({ tone: 'gold', titleKey: 'share.package.done', params: { name: r.bundle.name, count: imported.count } })
      } else {
        if (designDependencies(r.legacy.doc).length && !approved) { setLegacyApproved(true); return }
        const job = new AbortController(); importJob.current = job
        setProgress({ index: 1, total: 1, phase: 'geometry' })
        await importDesignInBackground(game, { legacy: r.legacy }, job.signal, setProgress)
        if (!mounted.current) return
        toast({ tone: 'gold', titleKey: 'share.import.done', params: { name: r.legacy.name } })
      }
      sfx('save')
      onClose()
    } catch (e) { if (mounted.current && !(e instanceof DOMException && e.name === 'AbortError')) {
      setBad(true); setError(e instanceof DesignPackageError ? t(`share.error.${e.reason}`, { name: e.designName }) : t(e instanceof Error && e.message === 'ink.insufficient' ? 'ink.insufficient' : 'share.import.failed'))
    } } finally { importJob.current = undefined; if (mounted.current) setProgress(undefined) }
  }
  const loadFile = async (file: File) => {
    setReadingFile(true)
    setBad(false)
    setError('')
    setLegacyApproved(false)
    try {
      const code = await readTextFile(file)
      if (!mounted.current) return
      setText(code)
      await importText(code)
    } catch { if (mounted.current) { setBad(true); setError(t('settings.import.file.bad')) } }
    finally { if (mounted.current) setReadingFile(false) }
  }
  return (
    <Shell title={t('share.import')} onClose={onClose}>
      <textarea className={`field code ${bad ? 'bad' : ''}`} disabled={readingFile || !!progress} aria-label={t('share.code')} value={text} placeholder={t('share.import.placeholder')} onChange={e => { setText(e.target.value); setBad(false); setError(''); setLegacyApproved(false) }} />
      <input ref={importFile} type="file" accept=".txt,text/plain" hidden onChange={e => {
        const file = e.currentTarget.files?.[0]
        e.currentTarget.value = ''
        if (file) void loadFile(file)
      }} />
      {legacyApproved && <p className="warn" role="alert">{t('share.legacy.sub')}</p>}
      {progress && <p role="status" aria-live="polite">{t(`share.import.${progress.phase}`, { n: progress.index, total: progress.total })}</p>}
      <div className="modal-acts">
        {bad && <span className="warn" role="alert">{error || t('share.import.bad')}</span>}
        <button className="btn" disabled={readingFile || !!progress} onClick={() => importFile.current?.click()}><Icon name="import" size={14} />{t(readingFile ? 'settings.import.reading' : 'share.import.file')}</button>
        <button className="btn primary" disabled={readingFile || !!progress || !text.trim()} onClick={() => void importText(text, legacyApproved)}><Icon name="import" size={14} />{t(legacyApproved ? 'share.legacy.confirm' : 'share.import.do')}</button>
      </div>
    </Shell>
  )
}

function ConfirmModal({ m, onClose }: { m: Extract<NonNullable<ReturnType<typeof useUI.getState>['modal']>, { kind: 'confirm' }>; onClose: () => void }) {
  useLocale()
  useTicker(4)
  const [quiet, setQuiet] = useState(false)
  const setSettings = useUI(x => x.setSettings)
  const nf = useUI(x => x.settings.numberFormat)
  const curves = useShellDisplay()
  const preview = m.prestige ? curves.display?.forecasts[m.prestige] : undefined
  const params = preview ? { ...m.params, n: fmt(preview.gain, nf) } : m.params
  const can = !m.prestige || !!preview && (m.prestige === 'reforge' ? curves.display?.reforge?.can : m.prestige === 'ascend' ? curves.display?.ascend?.can : curves.display?.unity?.can)
  const deleteIds = m.deleteDesignIds ?? (m.deleteDesignId ? [m.deleteDesignId] : [])
  const dependents = deleteIds.length ? game.designDependents(deleteIds) : []
  const deletedDesigns = m.deleteDesignIds?.flatMap(id => game.state.designs[id] ? [game.state.designs[id]] : [])
  const instances = m.deleteDesignIds ? game.state.blueprint.nodes.filter(n => n.design && deleteIds.includes(n.design)).length : 0
  return (
    <Shell title={t(m.titleKey, m.params)} onClose={onClose}>
      <p className="confirm-body"><GlossaryText>{t(m.bodyKey, params)}</GlossaryText></p>
      {deletedDesigns && <div className="confirm-designs">
        <ul>{deletedDesigns.map(d => <li key={d.id}>{d.name}</li>)}</ul>
        {instances > 0 && <p><Icon name="blueprint" size={14} />{t('bp.batch.delete.instances', { n: instances })}</p>}
      </div>}
      {dependents.length > 0 && <details className="confirm-dependencies">
        <summary>{t(m.deleteDesignIds ? 'bp.batch.delete.dependencies' : 'bp.delete.dependencies', { n: dependents.length })}</summary>
        <p>{t('bp.delete.dependencies.help')}</p>
        <ul>{dependents.map(d => <li key={d.id}><button className="btn ghost sm" onClick={() => {
          onClose(); useUI.getState().openStudio(d.id)
        }}>{t('bp.delete.dependent', { name: d.name, n: d.count })}</button></li>)}</ul>
      </details>}
      {m.prestige && <PrestigeForecast layer={m.prestige} />}
      <div className="modal-acts">
        {m.suppress && (
          <label className="check" onClick={() => { setQuiet(!quiet); sfx('toggle') }}>
            <i className={quiet ? 'on' : ''} />{t('confirm.quiet')}
            <Help>{t('confirm.quiet.help')}</Help>
          </label>
        )}
        <button className="btn ghost" onClick={onClose}>{t('common.back')}</button>
        <button className={`btn ${m.danger ? 'danger' : 'primary'}`} disabled={!can} onClick={() => { if (m.suppress && quiet) setSettings({ [m.suppress]: false }); onClose(); m.onConfirm() }}>{t(m.confirmKey, params)}</button>
      </div>
    </Shell>
  )
}

function EndingModal({ onClose }: { onClose: () => void }) {
  useLocale()
  const s = game.state
  return (
    <Shell title={t('ending.title')} onClose={onClose}>
      <div className="ending">
        <svg className="ending-mark" viewBox="-1 -1 2 2" aria-hidden>
          <circle r={0.96} />
          <path d="M0 -0.82L0.62 0.36H-0.62Z" />
          <path d="M0 0.82L-0.62 -0.36H0.62Z" />
          <circle r={0.06} />
        </svg>
        <p><GlossaryText>{t('ending.body')}</GlossaryText></p>
        <div className="ending-stats mono">
          <span>{t('ending.time', { t: fmtDuration(s.life.playTime * 1000) })}</span>
          <span>{t('ending.works', { n: s.album.length })}</span>
        </div>
      </div>
      <div className="modal-acts"><button className="btn primary" onClick={onClose}>{t('ending.continue')}</button></div>
    </Shell>
  )
}

const KEYS: Record<'studio' | 'blueprint', [string, string][]> = {
  studio: [
    ['V', 'keys.s.select'], ['keys.s.hotkey.k', 'keys.s.hotkey'], ['Esc', 'keys.s.esc'], ['Delete', 'keys.s.delete'],
    ['Ctrl Z / Ctrl Y', 'keys.undo'], ['Ctrl S', 'keys.s.save'], ['Ctrl D', 'keys.s.dup'], ['Ctrl A', 'keys.s.all'],
    ['↑ ↓ ← →', 'keys.s.nudge'], ['Shift', 'keys.s.shift'], ['keys.s.cycle.k', 'keys.s.cycle'], ['Alt', 'keys.s.labels'],
    ['F', 'keys.s.fit'], ['keys.pan.k', 'keys.pan'], ['keys.wheel.pan.k', 'keys.wheel.pan'], ['keys.wheel.k', 'keys.zoom'],
    ...EDIT_ACTIONS.map(a => [a.key, a.label] as [string, string]),
    ['Shift [ / Shift ]', 'keys.s.fineTurn'], ['Shift F', 'keys.s.fitSelection'],
    ['K', 'keys.s.construct'], ['M', 'keys.s.mirrorMenu'], [', / .', 'keys.s.variants'],
    ['/', 'studio.cmd.title'], ['Shift Enter / Enter', 'keys.s.console'],
  ],
  blueprint: [
    ['Tab', 'keys.b.palette'], ['keys.b.drag.k', 'keys.b.drag'], ['keys.b.dbl.k', 'keys.b.dbl'], ['keys.b.cut.k', 'keys.b.cut'], ['keys.b.ctx.k', 'keys.b.ctx'],
    ['Delete', 'keys.b.delete'], ['Ctrl C / Ctrl V', 'keys.b.copy'], ['Ctrl D', 'keys.b.dup'], ['Ctrl Z / Ctrl Y', 'keys.undo'],
    ['Shift', 'keys.b.multi'], ['keys.b.box.k', 'keys.b.box'], ['keys.pan.k', 'keys.pan'], ['keys.wheel.pan.k', 'keys.wheel.pan'], ['keys.wheel.k', 'keys.zoom'],
  ],
}
function KeysModal({ onClose }: { onClose: () => void }) {
  useLocale()
  const view = useUI(s => s.view)
  const [tab, setTab] = useState<'studio' | 'blueprint'>(view === 'blueprint' ? 'blueprint' : 'studio')
  const label = (k: string) => (k.startsWith('keys.') ? t(k) : k)
  return (
    <Shell title={t('keys.title')} onClose={onClose} wide>
      <div className="tabs keys-tabs">
        {(['studio', 'blueprint'] as const).map(k => <button key={k} data-autofocus={tab === k ? '' : undefined} className={`tab ${tab === k ? 'on' : ''}`} onClick={() => setTab(k)}>{t(`keys.tab.${k}`)}</button>)}
      </div>
      <div className="keys-list">
        {KEYS[tab].map(([k, d]) => (
          <div key={k + d} className="keys-row">
            <span className="keys-k">{label(k).split(' / ').map((x, i) => <span key={i} className="kbd">{x}</span>)}</span>
            <span className="keys-d">{t(d)}</span>
          </div>
        ))}
      </div>
    </Shell>
  )
}

function PerformanceWarningModal() {
  useLocale()
  const sample = useUI(s => s.performanceWarning)
  const [suppress, setSuppress] = useState(false)
  if (!sample) return null
  const confirm = () => {
    if (suppress) {
      // Even if browser settings storage is unavailable, acknowledgement must work.
      try { useUI.getState().setSettings({ performanceWarnings: false }) }
      catch { useUI.setState(s => ({ settings: { ...s.settings, performanceWarnings: false } })) }
    }
    useUI.setState({ performanceWarning: null })
  }
  return <Shell title={t('performance.warning.title')} onClose={confirm} acknowledgeOnly>
    <p>{t('performance.warning.body')}</p>
    <p className="dim">{t('performance.warning.measurement', { source: t(`performance.source.${sample.source}`), ms: Math.round(sample.ms) })}</p>
    <p>{t('performance.warning.advice')}</p>
    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input type="checkbox" checked={suppress} onChange={e => setSuppress(e.target.checked)} />{t('performance.warning.suppress')}
    </label>
    <div className="set-foot"><button className="btn gold" data-autofocus onClick={confirm}>{t('performance.warning.confirm')}</button></div>
  </Shell>
}

function SaveRecoveryModal({onClose}:{onClose:()=>void}) {
  const [clearing,setClearing]=useState(false)
  return <Shell title={t('save.recovery.title')} onClose={onClose} acknowledgeOnly={clearing}><SaveRecoveryPanel key={activeSaveSlot()} onClose={onClose} onClearing={setClearing}/></Shell>
}

export function Modals() {
  useLocale()
  const m = useUI(s => s.modal)
  const performanceWarning = useUI(s => s.performanceWarning)
  const close = () => useUI.getState().setModal(null)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (desktop && e.key === 'Escape' && !e.defaultPrevented && !e.repeat && !e.isComposing && !editingText(e.target)) {
        // The active editor or dialog gets the first chance to consume Escape.
        if (!useUI.getState().modal) window.setTimeout(() => {
          const ui = useUI.getState()
          if (!e.defaultPrevented && !ui.modal && !ui.performanceWarning && !ui.inkTransition && ui.view !== 'title') ui.setModal({ kind: isWeeklyWorkshop() ? 'weekly' : 'game-menu' })
        }, 0)
        return
      }
      if (e.key !== '?' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return
      const tg = e.target as HTMLElement | null
      if (tg && (tg.tagName === 'INPUT' || tg.tagName === 'TEXTAREA' || tg.isContentEditable)) return
      const ui = useUI.getState()
      if (ui.performanceWarning && !ui.modal) return
      if (ui.modal && ui.modal.kind !== 'keys') return
      e.preventDefault()
      ui.setModal(ui.modal ? null : { kind: 'keys' })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
  // Preserve other dialogs and queue the warning until they are acknowledged.
  if (!m) return performanceWarning ? <PerformanceWarningModal /> : null
  if (m.kind === 'keys') return <KeysModal onClose={close} />
  if (m.kind === 'settings') return <SettingsModal onClose={close} initialTab={m.tab} />
  if (m.kind === 'saves') return <SettingsModal key="saves" onClose={close} initialTab="save" savesOnly />
  if (m.kind === 'release-notes') return <Shell title={t('ui.text.4538a730b7')} onClose={close} wide><Suspense fallback={<p role="status">{t('nav.loading')}</p>}><ReleaseNotes /></Suspense></Shell>
  if (m.kind === 'game-menu') return <Shell title={t('desktop.menu')} onClose={close}>
    <div className="desktop-menu">
      <button className="btn primary" onClick={close}>{t('desktop.resume')}</button>
      <button className="btn" onClick={() => useUI.getState().setModal({kind:'saves'})}>{t('settings.slots.title')}</button>
      <button className="btn" onClick={() => useUI.getState().setModal({kind:'settings'})}>{t('settings.title')}</button>
      <button className="btn" onClick={() => { saveNow(); close(); useUI.getState().setView('title') }}>{t('settings.toTitle')}</button>
      <button className="btn ghost" onClick={() => desktop?.quit()}>{t('desktop.quit')}</button>
    </div>
  </Shell>
  if (m.kind === 'save-recovery') return <SaveRecoveryModal onClose={close}/>
  if (m.kind === 'save-compatibility') return <Shell title={t('save.compatibility.title')} onClose={close} wide><SaveCompatibilityPanel raw={m.raw} sourceSlot={m.sourceSlot} onClose={close}/></Shell>
  if (m.kind === 'weekly' && desktop?.steam) return <Shell title={t('weekly.title')} onClose={close} wide className="weekly-modal">
    <Suspense fallback={<p role="status">{t('nav.loading')}</p>}><Weekly steam={desktop.steam} /></Suspense>
  </Shell>
  if (m.kind === 'speedrun') return <Shell title={t('speedrun.name')} onClose={close} wide><SpeedrunPanel /></Shell>
  if (m.kind === 'offline') return <OfflineModal onClose={close} />
  if (m.kind === 'share') return <Shell title={t('share.title')} onClose={close} wide className="share-modal"><DesignShare key={m.designId} target={{ designId: m.designId }} /></Shell>
  if (m.kind === 'share-album') return <Shell title={t('share.title')} onClose={close} wide className="share-modal"><DesignShare key={m.albumId} target={{ albumId: m.albumId }} /></Shell>
  if (m.kind === 'share-folder') return <ShareModal folderId={m.folderId} onClose={close} />
  if (m.kind === 'import-design') return <ImportDesignModal onClose={close} />
  if (m.kind === 'confirm') return <ConfirmModal m={m} onClose={close} />
  if (m.kind === 'ending') return <EndingModal onClose={close} />
  return null
}
