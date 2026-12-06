import { useLocale } from '../i18n'
import { ContextMenuHost, useSuppressNativeMenu } from './kit/ContextMenu'
import { PinPill } from './codex/PinPill'
import { lazy, Suspense, useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { ELEMENT_COLORS } from '../core/elements'
import { R } from '../core/registry'
import { useUI } from './store'
import { initializeSaves, onGameReplaced, onOfflineReport, onSaveFailure, startLoop, type OfflineReport } from './runtime'
import { BottomNav, TopBar } from './shell/TopBar'
import { ResourceBar } from './shell/ResourceBar'
import { ShellDisplayProvider } from './shell/ShellDisplay'
import { useShellBounds } from './shell/useShellBounds'
import { Modals, setOfflineReport } from './shell/Modals'
import { Toasts, useGameToasts } from './shell/Toasts'
import { WardRite } from './shell/WardRite'
import { TipLayer, useTipStore } from './kit/Tip'
import { Guide } from './guide/Guide'
import { Title } from './title/Title'
import { EntryLanding, useEntryMotion } from './title/entryMotion'
import { Studio } from './studio/Studio'
import { createBackground, type Background } from './bg/background'
import { SkinContext } from './skin'
import { installSkinCursors } from './styles/skinCursors'
import { playTrack, setMusicVolume } from './audio/music'
import { setSfxVolume } from './audio/sfx'
import { detectLowPower, installDeviceWatch, useDevice } from './kit/device'
import * as runtime from './runtime'
import { usePerformanceMonitor } from './performanceMonitor'
import { DisplayActivity } from './kit/DisplayActivity'
import { SaveStatusBar } from './shell/SaveStatus'
import { EntryProgress } from './shell/EntryProgress'
import { getEntryProgress, onEntryProgress } from './runtime'
import { t } from '../i18n'
import { PageSearch } from './kit/PageSearch'
import { useReadingWheel } from './kit/readingZoom'
import { onlinePreparationFor } from './onlinePreparationClient'
import { desktop } from './desktop'

let blueprintModule: Promise<typeof import('./blueprint/Blueprint')> | undefined
const loadBlueprint = () => blueprintModule ??= import('./blueprint/Blueprint')
const Blueprint = lazy(() => loadBlueprint().then(({ Blueprint }) => ({ default: Blueprint })))
const LeyMap = lazy(() => import('./ley/LeyMap').then(({ LeyMap }) => ({ default: LeyMap })))
const Album = lazy(() => import('./album/Album').then(({ Album }) => ({ default: Album })))
const Codex = lazy(() => import('./codex/Codex').then(({ Codex }) => ({ default: Codex })))
const Calculations = lazy(() => import('./codex/Calculations').then(({ Calculations }) => ({ default: Calculations })))
const WeeklyNavigation = lazy(() => import('./weekly/WeeklyNavigation').then(m => ({ default: m.WeeklyNavigation })))
const Stars = lazy(() => import('./stars/Stars').then(({ Stars }) => ({ default: Stars })))

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sw = runtime

let bg: Background | null = null
let pendingReport: OfflineReport | null = null

function showReport(r: OfflineReport): void {
  if (useUI.getState().view === 'title') { pendingReport = r; return }
  setOfflineReport(r)
  useUI.getState().setModal({ kind: 'offline' })
}
/** Without input for this long, ambient motion pauses (resumes on the next input). */
const IDLE_MS = 90_000
const INTENSITY: Record<string, number> = { title: 0.9, blueprint: 0.42, studio: 0.22, codex: 0.4, stars: 0.75 }

function useShellEffects() {
  const view = useUI(s => s.view)
  const settings = useUI(s => s.settings)

  useLayoutEffect(() => {
    document.documentElement.dataset.cursor = settings.cursorStyle
    if (settings.cursorStyle === 'sigil' && settings.skin !== 'default') return installSkinCursors()
  }, [settings.cursorStyle, settings.skin])

  useLayoutEffect(() => {
    // CSS fallbacks cover standalone drawings; the live UI uses the pigment model.
    for (const [id,color] of Object.entries(ELEMENT_COLORS)) document.documentElement.style.setProperty(`--${id}`, R.resources.get(id)?.color ?? color)
  }, [])

  useEffect(() => {
    startLoop()
    // Read first; deferred entry later publishes the completed offline report.
    const offR = onOfflineReport(showReport)
    const saves = initializeSaves()
    if (desktop?.steam && location.hash === '#weekly') {
      const url = new URL(location.href)
      url.hash = ''
      history.replaceState(history.state, '', url)
      void saves.then(() => {
        if (runtime.canPlaySave()) useUI.getState().setModal({ kind: 'weekly' })
      })
    }
    const offSave=onSaveFailure(()=>useUI.getState().toast({tone:'plain',titleKey:'settings.slots.storage'}))
    const offReplace = onGameReplaced(scope => {
      if (scope !== 'workshop') { pendingReport = null; setOfflineReport(null) }
      useTipStore.getState().clear()
    })
    return () => { offR(); offReplace(); offSave() }
  }, [])

  useEffect(() => {
    if (!runtime.isWeeklyWorkshop() && view !== 'title' && pendingReport) { const r = pendingReport; pendingReport = null; showReport(r) }
  }, [view])

  useEffect(() => {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null
    if (canvas && settings.skin === 'default') bg = createBackground(canvas)
    return () => { bg?.dispose(); bg = null }
  }, [settings.skin])
  useEffect(() => { bg?.setIntensity(INTENSITY[view] ?? 0.4) }, [view, settings.skin])
  useEffect(() => { if (view === 'stars') playTrack('stars'); else if (view !== 'title') playTrack('workshop') }, [view])
  useEffect(() => {
    bg?.setMotion(!settings.reduceMotion)
    setMusicVolume(settings.music)
    setSfxVolume(settings.sfx)
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale))
    document.documentElement.style.setProperty('--font-scale', String(settings.fontScale))
    document.documentElement.style.setProperty('--entry-scale', String(settings.fontScale))
    document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion)
    document.documentElement.toggleAttribute('data-entry-still', settings.reduceMotion)
    useDevice.getState().setPref(settings.layout)
  }, [settings])
  useEffect(() => installDeviceWatch(), [])
  const mobile = useDevice(s => s.mobile)
  useEffect(() => {
    const saver = settings.perf === 'saver' || (settings.perf === 'auto' && (mobile || detectLowPower()))
    document.documentElement.classList.toggle('power-saver', saver)
    bg?.setStatic(saver)
    if (saver) return
    // Idle quieting: a page left open without input holds still until the player returns.
    let timer = 0, idle = false
    const quiet = (on: boolean) => { idle = on; document.documentElement.classList.toggle('idle-still', on); bg?.setStatic(on) }
    const wake = () => { if (idle) quiet(false); window.clearTimeout(timer); timer = window.setTimeout(() => quiet(true), IDLE_MS) }
    const evs = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart'] as const
    for (const e of evs) window.addEventListener(e, wake, { passive: true })
    wake()
    return () => { for (const e of evs) window.removeEventListener(e, wake); window.clearTimeout(timer); if (idle) quiet(false) }
  }, [settings.perf, mobile, settings.skin])
}

export function App() {
  const locale = useLocale()
  useEffect(() => { useTipStore.getState().clear() }, [locale])
  usePerformanceMonitor()
  useSuppressNativeMenu()
  useReadingWheel()
  useShellEffects()
  useGameToasts()
  const skin = useUI(s => s.settings.skin)
  const view = useUI(s => s.view)
  const gameNonce = useUI(s => s.gameNonce)
  const mobile = useDevice(d => d.mobile)
  const modal = useUI(s => s.modal)
  const inkTransition = useUI(s => s.inkTransition)
  const cinematic=inkTransition
  const weekly = runtime.isWeeklyWorkshop()
  const progress=useSyncExternalStore(onEntryProgress,getEntryProgress)
  const preparing=progress!==null
  const entry = useEntryMotion(view, preparing, progress?.phase === 'error')
  const preparingBlueprint = view === 'blueprint' && progress !== null && progress.phase !== 'error'
  useEffect(() => {
    // Continue from a save can download the view in parallel with offline preparation.
    if (preparingBlueprint) void loadBlueprint().catch(() => {}) // The lazy render reports a failed import.
  }, [preparingBlueprint])
  const online=onlinePreparationFor(runtime.game)
  const onlineError=useSyncExternalStore(online.subscribe,online.error)
  useShellBounds(`${view}:${!!progress}:${mobile}`)
  return (
    <SkinContext.Provider value={skin}><ShellDisplayProvider enabled={!weekly && view !== 'title' && !progress && !cinematic && !entry.arrival}><div className={`app-root view-${view}`} inert={cinematic || !!entry.arrival} aria-hidden={cinematic || undefined}>
      {weekly ? <Suspense fallback={null}><WeeklyNavigation /></Suspense>
        : view !== 'title' && !progress && <><TopBar /><ResourceBar /></>}
      {!weekly && !progress && <SaveStatusBar />}
      {!weekly && onlineError && <div className="save-health warn" role="alert"><span>{t('game.prepare.failed')}</span><button className="btn ghost sm" onClick={online.retry}>{t('save.retry')}</button></div>}
      <main className="app-main" key={view === 'title' ? `title-${runtime.activeSaveSlot()}` : `view-${gameNonce}`}>
        {!progress && <DisplayActivity active={!modal && !cinematic && !entry.arrival}>
          <Suspense fallback={entry.arrival
            ? createPortal(<div className="entry-arrival-status" role="status">{t('nav.loading')}</div>, document.body)
            : <div className="entry-placeholder" role="status">{t('nav.loading')}</div>}>
            {view === 'title' && <Title onDepart={entry.begin} />}
            {view === 'blueprint' && <Blueprint />}
            {view === 'studio' && <Studio />}
            {view === 'ley' && <LeyMap />}
            {view === 'album' && <Album />}
            {view === 'codex' && <Codex />}
            {view === 'library' && <div className="library-view"><Calculations /></div>}
            {view === 'stars' && <Stars />}
            {entry.arrival && <EntryLanding destination={entry.arrival} finish={entry.finish} />}
          </Suspense>
        </DisplayActivity>}
      </main>
      {!weekly && mobile && !progress && view !== 'title' && <BottomNav />}
      {!weekly && view !== 'title' && !progress && <Guide key={`guide-${gameNonce}`} deferTip={!!entry.arrival} />}
      {!progress&&<PinPill />}
      <Toasts />
      {!weekly && !progress&&<WardRite key={`ward-${gameNonce}`} />}
      <ContextMenuHost key={`context-${gameNonce}`} />
      {progress?<EntryProgress progress={progress}/>:!entry.arrival && <Modals />}
      {!progress && !entry.arrival && <PageSearch />}
      {!entry.arrival && <TipLayer />}
    </div></ShellDisplayProvider></SkinContext.Provider>
  )
}
