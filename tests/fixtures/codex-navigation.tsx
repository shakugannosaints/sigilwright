import { createRoot, type Root } from 'react-dom/client'
import Decimal from 'break_eternity.js'
import { App } from '../../src/ui/App'
import { Game } from '../../src/core/economy/game'
import { R } from '../../src/core/registry'
import { setLocale } from '../../src/i18n'
import { initializeSaves, replaceGame } from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import '../../src/ui/styles/base.css'
import '../../src/ui/styles/shell.css'
import '../../src/ui/styles/studio.css'
import '../../src/ui/styles/blueprint.css'
import '../../src/ui/styles/views.css'
import '../../src/ui/styles/mobile.css'

await initializeSaves()
const params = new URLSearchParams(location.search)
const late = params.get('case') === 'late'
const g = new Game()
g.state.flags.altar = 1
g.state.flags.started = 1
g.state.res.insight = new Decimal(late ? '1e100' : 200)
if (late) {
  g.state.ward = 6
  g.state.life.reforges = 1
  g.state.research = R.research.all().filter(r => !r.disabled && !r.retired && (r.levels ?? 1) === 1).map(r => r.id)
  if (params.has('pending')) g.state.research = g.state.research.filter(id => id !== params.get('pending'))
  for (const rule of R.rules.all()) g.state.rules[rule.id] = 'mastered'
} else {
  const order = R.guide.must('g.projects').order
  g.state.guide.done = R.guide.all().filter(step => step.order < order).map(step => step.id)
}
g.invalidate(); replaceGame(g)
useUI.setState(s => ({ view: 'codex', codexFocus: params.get('focus') ?? undefined,
  settings: { ...s.settings, fontScale: Number(params.get('font') ?? 1), uiScale: Number(params.get('zoom') ?? 1), locale: params.get('locale') === 'en' ? 'en-US' : 'zh-CN',
    guide: !late, perf: 'saver', reduceMotion: true, performanceWarnings: false, music: 0, sfx: 0 } }))
setLocale(useUI.getState().settings.locale)
const root = (import.meta.hot?.data.root as Root | undefined) ?? createRoot(document.getElementById('ui')!)
if (import.meta.hot) import.meta.hot.data.root = root
root.render(<App />)
