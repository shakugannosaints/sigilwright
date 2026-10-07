import { useLocale } from '../i18n'
import { ContextMenuHost, useSuppressNativeMenu } from './kit/ContextMenu'
import { PinPill } from './codex/PinPill'
import { LeyMap } from './ley/LeyMap'
import { Album } from './album/Album'
import { useEffect } from 'react'
import { useUI } from './store'
import { applyOffline, initializeSaves, onGameReplaced, onOfflineReport, onSaveFailure, startLoop, type OfflineReport } from './runtime'
import { BottomNav, TopBar } from './shell/TopBar'
import { Modals, setOfflineReport } from './shell/Modals'
import { Toasts, useGameToasts } from './shell/Toasts'
import { WardRite } from './shell/WardRite'
import { TipLayer, useTipStore } from './kit/Tip'
import { Guide } from './guide/Guide'
import { Title } from './title/Title'
import { Blueprint } from './blueprint/Blueprint'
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
import { PageSearch } from './kit/PageSearch'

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

  useEffect(() => {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null
    if (canvas && !bg) bg = createBackground(canvas)
    startLoop()
    // Offline progress on boot.
    let mounted = true
    void initializeSaves().then(() => {
      if (!mounted) return
      const r = applyOffline()
      if (r && Object.keys(r.gains).length) showReport(r)
    })
    const offR = onOfflineReport(showReport)
    const offSave=onSaveFailure(()=>useUI.getState().toast({tone:'plain',titleKey:'settings.slots.storage'}))
    const offReplace = onGameReplaced(() => { pendingReport = null; setOfflineReport(null); useTipStore.getState().clear() })
    return () => { mounted = false; offR(); offReplace(); offSave() }
  }, [])

  useEffect(() => {
    if (view !== 'title' && pendingReport) { const r = pendingReport; pendingReport = null; showReport(r) }
  }, [view])

  useEffect(() => { bg?.setIntensity(INTENSITY[view] ?? 0.4) }, [view])
  useEffect(() => { if (view === 'stars') playTrack('stars'); else if (view !== 'title') playTrack('workshop') }, [view])
  useEffect(() => {
    bg?.setMotion(!settings.reduceMotion)
    setMusicVolume(settings.music)
    setSfxVolume(settings.sfx)
    document.documentElement.style.setProperty('--ui-scale', String(settings.uiScale))
    document.documentElement.classList.toggle('reduce-motion', settings.reduceMotion)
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
  }, [settings.perf, mobile])
}

export function App() {
  const locale = useLocale()
  useEffect(() => { useTipStore.getState().clear() }, [locale])
  usePerformanceMonitor()
  useSuppressNativeMenu()
  useShellEffects()
  useGameToasts()
  const view = useUI(s => s.view)
  const gameNonce = useUI(s => s.gameNonce)
  const mobile = useDevice(d => d.mobile)
  const modal = useUI(s => s.modal)
  return (
    <div className={`app-root view-${view}`}>
      {view !== 'title' && <TopBar />}
      <SaveStatusBar />
      <main className="app-main" key={`view-${gameNonce}`}>
        <DisplayActivity active={!modal}>
        {view === 'title' && <Title />}
        {view === 'blueprint' && <Blueprint />}
        {view === 'studio' && <Studio />}
        {view === 'ley' && <LeyMap />}
        {view === 'album' && <Album />}
        {view === 'codex' && <Codex />}
        {view === 'stars' && <Stars />}
        </DisplayActivity>
      </main>
      {mobile && view !== 'title' && <BottomNav />}
      <Guide key={`guide-${gameNonce}`} />
      <PinPill />
      <Toasts />
      <WardRite key={`ward-${gameNonce}`} />
      <ContextMenuHost key={`context-${gameNonce}`} />
      <Modals />
      <PageSearch />
      <TipLayer />
    </div>
  )
}
