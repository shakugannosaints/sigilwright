import { fmt } from '../../core/math/format'
import { game } from '../runtime'
import { useUI } from '../store'
import { sfx } from '../audio/sfx'

/** Shared entry: reset stays in the current view and uses the standard confirmation. */
export function requestReforge(): void {
  if (!game.canReforge()) return
  const ui = useUI.getState()
  ui.setModal({ kind: 'confirm', prestige: 'reforge', titleKey: 'reforge.confirm.title', bodyKey: 'reforge.confirm.body', params: { n: fmt(game.reforgeGain(), ui.settings.numberFormat) }, confirmKey: 'reforge.confirm.go',
    onConfirm: () => { if (game.reforge().gt(0)) sfx('reforge') },
  })
}
