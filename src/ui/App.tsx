import { useLocale } from '../i18n'
import { ContextMenuHost, useSuppressNativeMenu } from './kit/ContextMenu'
import { PinPill } from './codex/PinPill'
import { LeyMap } from './ley/LeyMap'
import { Album } from './album/Album'
import { useEffect, useLayoutEffect, useSyncExternalStore } from 'react'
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
import { Blueprint } from './blueprint/Blueprint'
import { SpatialWorld } from './spatial/SpatialWorld'
import { Studio } from './studio/Studio'
import { Codex } from './codex/Codex'
import { Stars } from './stars/Stars'
import { createBackground, type Background } from './bg/background'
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
import { Calculations } from './codex/Calculations'
import { useReadingWheel } from './kit/readingZoom'
import { DimensionTransition, getDimensionTransition, subscribeDimensionTransition } from './spatial/DimensionTransition'

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sw = runtime

let bg: Background | null = null
let pendingReport: OfflineReport | null = null

function showReport(r: OfflineReport): void {
  if (useUI.getState().view === 'title'||getDimensionTransition()) { pendingReport = r; return }
  setOfflineReport(r)
  useUI.getState().setModal({ kind: 'offline' })
}
/** Without input for this long, ambient motion pauses (resumes on the next input). */
const IDLE_MS = 90_000
const INTENSITY: Record<string, number> = { title: 0.9, blueprint: 0.42, studio: 0.22, codex: 0.4, stars: 0.75 }

function useShellEffects() {
  const view = useUI(s => s.view)
  const settings = useUI(s => s.settings)
  const arrival=useSyncExternalStore(subscribeDimensionTransition,getDimensionTransition)

  useLayoutEffect(() => {
    document.documentElement.dataset.cursor = settings.cursorStyle
  }, [settings.cursorStyle])

  useLayoutEffect(() => {
    // CSS fallbacks cover standalone drawings; the live UI uses the pigment model.
    for (const [id,color] of Object.entries(ELEMENT_COLORS)) document.documentElement.style.setProperty(`--${id}`, R.resources.get(id)?.color ?? color)
  }, [])

  useEffect(() => {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null
    if (canvas && !bg) bg = createBackground(canvas)
    startLoop()
    // Read first; deferred entry later publishes the completed offline report.
    const offR = onOfflineReport(showReport)
    void initializeSaves()
    const offSave=onSaveFailure(()=>useUI.getState().toast({tone:'plain',titleKey:'settings.slots.storage'}))
    const offReplace = onGameReplaced(() => { pendingReport = null; setOfflineReport(null); useTipStore.getState().clear() })
    return () => { offR(); offReplace(); offSave() }
  }, [])

  useEffect(() => {
    if (view !== 'title' && !arrival && pendingReport) { const r = pendingReport; pendingReport = null; showReport(r) }
  }, [view,arrival])

  useEffect(() => { bg?.setIntensity(INTENSITY[view] ?? 0.4) }, [view])
  useEffect(() => { if (view === 'stars') playTrack('stars'); else if (view !== 'title') playTrack('workshop') }, [view])
  useEffect(() => {
    bg?.setMotion(!settings.reduceMotion)
    setMusicVolume(settings.music)
    setSfxVolume(settings.sfx)
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale))
    document.documentElement.style.setProperty('--font-scale', String(settings.fontScale))
    document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion)
    useDevice.getState().setPref(settings.layout)
  }, [settings])
  useEffect(() => installDeviceWatch(), [])
  const mobile = useDevice(s => s.mobile)
  useEffect(() => {
    const saver = !!arrival || settings.perf === 'saver' || (settings.perf === 'auto' && (mobile || detectLowPower()))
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
  }, [settings.perf, mobile,arrival])
}

export function App() {
  const locale = useLocale()
  useEffect(() => { useTipStore.getState().clear() }, [locale])
  usePerformanceMonitor()
  useSuppressNativeMenu()
  useReadingWheel()
  useShellEffects()
  useGameToasts()
  const view = useUI(s => s.view)
  const gameNonce = useUI(s => s.gameNonce)
  const mobile = useDevice(d => d.mobile)
  const modal = useUI(s => s.modal)
  const inkTransition = useUI(s => s.inkTransition)
  const dimensionTransition=useSyncExternalStore(subscribeDimensionTransition,getDimensionTransition)
  const cinematic=inkTransition||!!dimensionTransition
  const progress=useSyncExternalStore(onEntryProgress,getEntryProgress)
  useShellBounds(`${view}:${!!progress}:${mobile}`)
  return (
    <ShellDisplayProvider enabled={view !== 'title' && !progress && !cinematic}><div className={`app-root view-${view}`} inert={cinematic} aria-hidden={cinematic || undefined}>
      {view !== 'title'&&!progress && <><TopBar /><ResourceBar /></>}
      <SaveStatusBar />
      <main className="app-main" key={`view-${gameNonce}`}>
        {progress?<div className="entry-placeholder"><span className="serif">{t('game.title')}</span><span>{t('save.entry.title')}</span></div>:<DisplayActivity active={!modal && !cinematic}>
        {view === 'title' && <Title />}
        {view === 'blueprint' && <Blueprint />}
        {view === 'studio' && <Studio />}
         {view === 'world' && <SpatialWorld />}
        {view === 'ley' && <LeyMap />}
        {view === 'album' && <Album />}
        {view === 'codex' && <Codex />}
        {view === 'library' && <div className="library-view"><Calculations /></div>}
        {view === 'stars' && <Stars />}
        </DisplayActivity>}
      </main>
      {mobile && !progress && view !== 'title' && <BottomNav />}
      {view !== 'title' && !progress && <Guide key={`guide-${gameNonce}`} />}
      {!progress&&<PinPill />}
      <Toasts />
      {!progress&&<WardRite key={`ward-${gameNonce}`} />}
      <ContextMenuHost key={`context-${gameNonce}`} />
      {progress?<EntryProgress progress={progress}/>:<Modals />}
      {!progress&&<PageSearch />}
      <TipLayer />
    </div><DimensionTransition/></ShellDisplayProvider>
  )
}
