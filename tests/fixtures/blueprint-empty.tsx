import { createRoot } from 'react-dom/client'
import { useEffect } from 'react'
import '../../src/content'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'
import '../../src/ui/styles/materials.css'

const { App } = await import('../../src/ui/App')
const { useUI } = await import('../../src/ui/store')
useUI.setState(s => ({ settings: { ...s.settings, guide: true, reduceMotion: true, geometrySound: false, music: 0, sfx: 0 } }))
function Fixture() {
  useEffect(() => {
    if (!new URLSearchParams(location.search).has('blueprint')) return;
    // Let App install device detection, as it does before a player leaves the title.
    const timer = window.setTimeout(() => useUI.getState().setView('blueprint'), 100)
    return () => window.clearTimeout(timer)
  }, [])
  return <App />
}
const root = createRoot(document.getElementById('root')!)
root.render(<Fixture />)
if (import.meta.hot) import.meta.hot.dispose(() => root.unmount())
