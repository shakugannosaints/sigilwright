import { ContextMenuHost, useSuppressNativeMenu } from './kit/ContextMenu'
import { PinPill } from './codex/PinPill'
import { LeyMap } from './ley/LeyMap'
import { Album } from './album/Album'
import { useEffect } from 'react'
import { useUI } from './store'
import { applyOffline, onGameReplaced, onOfflineReport, startLoop, type OfflineReport } from './runtime'
import { BottomNav, TopBar } from './shell/TopBar'
import { Modals, setOfflineReport } from './shell/Modals'
import { Toasts, useGameToasts } from './shell/Toasts'
import { WardRite } from './shell/WardRite'
import { TipLayer } from './kit/Tip'
import { Guide } from './guide/Guide'
import { Title } from './title/Title'
import { Blueprint } from './blueprint/Blueprint'
import { Studio } from './studio/Studio'
import { Codex } from './codex/Codex'
import { Stars } from './stars/Stars'
import { createBackground, type Background } from './bg/background'
import { playTrack, setMusicVolume } from './audio/music'
import { setSfxVolume } from './audio/sfx'
import { useStudio } from './studio/studioStore'
import { installDeviceWatch, useDevice } from './kit/device'
import * as runtime from './runtime'

if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__sw = runtime

let bg: Background | null = null
let pendingReport: OfflineReport | null = null

function showReport(r: OfflineReport): void {
  if (useUI.getState().view === 'title') { pendingReport = r; return }
  setOfflineReport(r)
  useUI.getState().setModal({ kind: 'offline' })
}
const INTENSITY: Record<string, number> = { title: 0.9, blueprint: 0.42, studio: 0.22, codex: 0.4, stars: 0.75 }

function useShellEffects() {
  const view = useUI(s => s.view)
  const settings = useUI(s => s.settings)

  useEffect(() => {
    const canvas = document.getElementById('game') as HTMLCanvasElement | null
    if (canvas && !bg) bg = createBackground(canvas)
    startLoop()
    // Offline progress on boot.
    const r = applyOffline()
    if (r && Object.keys(r.gains).length) showReport(r)
    const off = onGameReplaced(() => useStudio.getState().load(undefined))
    const offR = onOfflineReport(showReport)
    return () => { off(); offR() }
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
}

export function App() {
  useSuppressNativeMenu()
  useShellEffects()
  useGameToasts()
  const view = useUI(s => s.view)
  const mobile = useDevice(d => d.mobile)
  return (
    <div className={`app-root view-${view}`}>
      {view !== 'title' && <TopBar />}
      <main className="app-main">
        {view === 'title' && <Title />}
        {view === 'blueprint' && <Blueprint />}
        {view === 'studio' && <Studio />}
        {view === 'ley' && <LeyMap />}
        {view === 'album' && <Album />}
        {view === 'codex' && <Codex />}
        {view === 'stars' && <Stars />}
      </main>
      {mobile && view !== 'title' && <BottomNav />}
      <Guide />
      <PinPill />
      <Toasts />
      <WardRite />
      <ContextMenuHost />
      <Modals />
      <TipLayer />
    </div>
  )
}
