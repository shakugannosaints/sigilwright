import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import Decimal from 'break_eternity.js'
import '../../src/content'
import { Game } from '../../src/core/economy/game'
import { game, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { Stars } from '../../src/ui/stars/Stars'
import { TipLayer } from '../../src/ui/kit/Tip'
import { setSfxVolume } from '../../src/ui/audio/sfx'
import { detectLowPower, installDeviceWatch } from '../../src/ui/kit/device'
import { STAR_NOTES, TWINKLE } from '../../src/ui/stars/melody'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

function seed(lit = true) {
  const g = new Game(); g.state.ward = 6; g.state.res.stardust = new Decimal(10000)
  if (lit) g.lightAll('I')
  replaceGame(g); useUI.setState({ view: 'stars', starSky: 'I' })
}
seed()
installDeviceWatch()
document.documentElement.classList.toggle('power-saver', detectLowPower())
setSfxVolume(.4)
Object.assign(window, { starMusicSnapshot: () => JSON.stringify(game.state) })
function Fixture() {
  const [snapshot, setSnapshot] = useState('')
  const [demo, setDemo] = useState(false)
  const preview = async () => {
    if (demo) return
    const owner = game
    setDemo(true)
    try {
      for (const degree of TWINKLE) {
        if (game !== owner) break
        const key = document.querySelector<SVGGElement>(`.st-star.on[data-note="${STAR_NOTES[degree]}"]`)
        if (!key) break
        key.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        await new Promise(resolve => window.setTimeout(resolve, 160))
      }
    } finally { setDemo(false) }
  }
  useEffect(() => {
    const timer = setInterval(() => {
      const tones = (window as unknown as { starMusicTones: number[] }).starMusicTones
      setSnapshot(JSON.stringify({ stars: game.state.stars.length, dust: game.state.res.stardust.toString(), nativeStarts: tones.length, nativeTones: tones.slice(-3) }))
    }, 200)
    return () => clearInterval(timer)
  }, [])
  return <main style={{ display: 'flex', flexDirection: 'column', height: '100dvh' }}>
    <header style={{ padding: 8, fontSize: 10 }}><button onClick={() => seed()}>点亮初天</button><button onClick={() => seed(false)}>未购买初天</button>
      <button onClick={() => useUI.setState(s => ({ settings: { ...s.settings, reduceMotion: !s.settings.reduceMotion } }))}>切换减少动态</button>
      <button disabled={demo} onClick={() => void preview()}>彩蛋预览</button>
      <button onClick={() => document.documentElement.classList.toggle('power-saver')}>切换省电</button>
      <output>{snapshot}</output></header>
    <div style={{ position: 'relative', flex: 1, minHeight: 0 }}><Stars /></div><TipLayer />
  </main>
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
