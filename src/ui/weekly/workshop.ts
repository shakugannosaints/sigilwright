import { t } from '../../i18n'
import { isLaunchTrial, WeeklyGame, type WeeklyTrial } from '../../core/economy/weekly'
import type { DesignPackage } from '../../core/save/designPackage'
import { exportSave, importSave } from '../../core/save/save'
import { enterWeeklyWorkshop, isWeeklyWorkshop, leaveWeeklyWorkshop, saveNow } from '../runtime'
import { useUI, type View } from '../store'

const draftKey = 'sigilwright.weekly-draft.v2'
let draft: WeeklyGame | undefined
let returnView: View

function draftStorageError(error: unknown) {
  console.error('[weekly draft]', error)
  queueMicrotask(() => useUI.getState().toast({ tone: 'plain', titleKey: 'weekly.draftStorage' }))
}

export function weeklyDraft(trial: WeeklyTrial): WeeklyGame {
  if (draft?.trial.id === trial.id) return draft
  const owner = new WeeklyGame(trial)
  try {
    const raw = localStorage.getItem(draftKey)
    const id = raw?.split('\n', 1)[0]
    if (raw && id && (id === trial.id || isLaunchTrial(trial) && id === trial.id.replace('.weekly.v5.', '.weekly.v6.'))) {
      const { designs, designOrder, designFolders, studioDraft, nextId } = importSave(raw.slice(id.length + 1))
      Object.assign(owner.state, { designs, designOrder, designFolders, studioDraft, nextId })
    }
  } catch (error) { draftStorageError(error) }
  if (!isWeeklyWorkshop()) draft = owner
  return owner
}

function saveDraft(owner: WeeklyGame): boolean {
  try {
    localStorage.setItem(draftKey, owner.trial.id + '\n' + exportSave(owner.state))
    return true
  } catch (error) {
    draftStorageError(error)
    return false
  }
}

export async function openWeeklyWorkshop(trial: WeeklyTrial, reference?: DesignPackage): Promise<boolean> {
  if (isWeeklyWorkshop() && draft?.trial.id !== trial.id) closeWeeklyWorkshop()
  const owner = weeklyDraft(trial)
  if (!isWeeklyWorkshop()) {
    returnView = useUI.getState().view
    if (!await enterWeeklyWorkshop(owner, () => saveDraft(owner))) return false
  }
  const ui = useUI.getState()
  ui.setModal(null)
  if (reference) {
    const name = t('weekly.reference')
    const { roots: [root] } = owner.importDesignBundle({ ...reference,
      name: reference.name || name, designs: reference.designs.map(d => ({ ...d, name: d.name || name })) })
    ui.openStudio(root)
    saveNow()
  } else ui.resumeStudio()
  return true
}

export function closeWeeklyWorkshop() {
  if (!leaveWeeklyWorkshop()) return
  if (returnView === 'studio') useUI.getState().resumeStudio()
  else useUI.getState().setView(returnView)
}
