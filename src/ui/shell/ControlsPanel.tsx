import { R } from '../../core/registry'
import { t } from '../../i18n'
import { desktop } from '../desktop'
import { EDIT_ACTIONS } from '../studio/actions'

type Binding = readonly [input: string, action: string]

const wheelPan: Binding = ['keys.wheel.pan.k', 'keys.wheel.pan']
const wheelZoom: Binding = ['keys.wheel.k', 'keys.zoom']
const canvasWheelZoom: Binding = ['keys.input.wheel / keys.wheel.k', 'keys.zoom']
const horizontalPan: Binding = ['keys.input.shiftWheel', 'keys.action.horizontalPan']
const undo: Binding = ['Ctrl/⌘ + Z / Ctrl/⌘ + Shift + Z / Ctrl/⌘ + Y', 'keys.undo']
const canvasPan: Binding = ['keys.input.canvasPan', 'keys.action.pan']

const groups: Record<string, readonly Binding[]> = {
  'keys.group.common': [
    ['?', 'settings.tab.controls'],
    ['Ctrl/⌘ + F', 'keys.action.search'],
    ['↑ / ↓ / Enter / Esc', 'keys.action.searchResults'],
    ['keys.wheel.k', 'keys.action.readingZoom'],
    ['keys.input.reforge', 'keys.action.reforge'],
    ...(desktop ? [['Esc', 'keys.action.gameMenu'] as const] : []),
    ...(desktop?.steam ? [['Shift + Tab', 'keys.action.steamOverlay'] as const] : []),
  ],
  'nav.studio': [
    ['V', 'keys.s.select'], ['Esc', 'keys.s.esc'], ['Delete / Backspace', 'keys.s.delete'],
    undo, ['Ctrl/⌘ + S', 'keys.s.save'], ['Ctrl/⌘ + A', 'keys.s.all'], ['Ctrl/⌘ + D', 'keys.s.dup'],
    ['Ctrl/⌘ + C / Ctrl/⌘ + X / Ctrl/⌘ + V', 'keys.action.shapeClipboard'],
    ['↑ ↓ ← → / Shift + ↑ ↓ ← →', 'keys.s.nudge'],
    ['keys.input.studioSelection', 'keys.action.studioSelection'],
    ['keys.input.leftDragEmpty', 'keys.action.shapeBox'],
    ['keys.s.cycle.k', 'keys.s.cycle'], ['Alt', 'keys.s.labels'],
    ['F / Shift + F', 'keys.action.studioFit'], canvasPan, ['keys.input.wheel', 'keys.zoom'],
    ...EDIT_ACTIONS.map(({ key, label }) => [key.replace('Shift ', 'Shift + '), label] as const),
    ['Shift + [ / Shift + ]', 'keys.s.fineTurn'],
    ['K', 'keys.s.construct'], ['M', 'keys.s.mirrorMenu'], [', / .', 'keys.s.variants'],
    ['keys.input.shiftDraw', 'keys.action.shiftDraw'], ['Enter / Esc', 'keys.action.rotate'],
  ],
  'keys.group.primitives': R.primitives.all().flatMap(p => p.hotkey ? [[p.hotkey, p.nameKey] as const] : []),
  'keys.group.paint': [
    ['G', 'keys.action.paintMode'], ['B / G / I', 'keys.action.paintTools'],
    ['E / Delete / Backspace', 'keys.action.paintErase'], ['keys.input.altClick', 'keys.action.paintSample'],
  ],
  'studio.cmd.title': [
    ['/', 'keys.action.openConsole'], ['Shift + Enter / Enter', 'keys.s.console'],
    ['Tab', 'keys.action.consoleComplete'], ['↑ / ↓', 'keys.action.consoleHistory'],
    ['Esc', 'keys.action.consoleLeave'],
  ],
  'nav.blueprint': [
    ['Tab', 'keys.b.palette'],
    ['keys.input.rightClickEmpty', 'keys.b.palette'],
    ['keys.b.drag.k', 'keys.b.drag'], ['keys.b.dbl.k', 'keys.b.dbl'], ['keys.b.cut.k', 'keys.b.cut'],
    ['keys.b.ctx.k', 'keys.b.ctx'], ['Delete / Backspace', 'keys.b.delete'],
    ['Ctrl/⌘ + C / Ctrl/⌘ + V', 'keys.b.copy'], ['Ctrl/⌘ + D', 'keys.b.dup'], undo,
    ['keys.input.blueprintMulti', 'keys.action.toggleNodes'], ['keys.b.box.k', 'keys.b.box'],
    ['F', 'keys.action.blueprintFit'], canvasPan, canvasWheelZoom, horizontalPan,
    ['keys.input.shiftUpgrade', 'keys.action.buyMax'],
  ],
  'keys.group.library': [
    ['Ctrl/⌘ + A', 'keys.action.librarySelectAll'],
    ['keys.input.shiftClick', 'keys.action.libraryRange'],
    ['Space / Enter', 'keys.action.libraryToggle'],
    ['Delete / Backspace', 'keys.action.libraryDelete'], ['Esc', 'keys.action.libraryLeave'],
  ],
  'nav.ley': [
    ['V / H', 'keys.action.leyNavigation'],
    ['L / S / T / A', 'keys.action.leyTools'],
    ['keys.input.leftDragEmpty / keys.input.shiftDragEmpty', 'keys.action.leyBox'],
    ['keys.input.shiftClick', 'keys.action.leyMulti'],
    ['keys.input.rightClickLine / Delete / Backspace', 'keys.action.leyDelete'],
    ['Ctrl/⌘ + A', 'keys.action.leyAll'], undo, ['Esc', 'keys.action.leyCancel'],
    wheelPan, wheelZoom,
  ],
  'nav.stars': [
    ['keys.input.leftDrag', 'keys.action.pan'], canvasWheelZoom, horizontalPan,
    ['Space / Enter', 'keys.action.starActivate'],
  ],
  'keys.group.research': [
    ['keys.input.leftDrag / keys.input.middleDrag', 'keys.action.pan'], canvasWheelZoom, horizontalPan,
  ],
  'keys.group.codexEntries': [
    ['keys.input.leftDrag / keys.input.middleDrag', 'keys.action.pan'], wheelPan, wheelZoom,
  ],
  'nav.library': [['keys.wheel.k', 'keys.action.wikiZoom']],
  'nav.album': [['keys.wheel.k', 'keys.action.albumZoom']],
}

export function ControlsPanel() {
  return <div className="controls-guide">
    {Object.entries(groups).map(([title, bindings]) => <section className="controls-group" key={title}>
      <h2 className="controls-heading">{t(title)}</h2>
      <dl className="controls-list">
        {bindings.map(([input, action]) => <div className="controls-row" key={input + action}>
          <dt>{input.split(' / ').flatMap(key => key.startsWith('keys.') ? t(key).split(' / ') : [key])
            .map(key => <kbd className="kbd" key={key}>{key}</kbd>)}</dt>
          <dd>{t(action)}</dd>
        </div>)}
      </dl>
    </section>)}
  </div>
}
