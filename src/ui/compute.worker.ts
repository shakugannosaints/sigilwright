import { installAnalysisWorker } from './studio/analysis.worker'
import { installEconomyWorker } from './studio/economy.worker'
import { installHintsWorker } from './studio/hints.worker'
import { installImportWorker } from './studio/import.worker'
import { installDependencyWorker } from './studio/dependencies.worker'
import { installCurveWorker } from './stars/curve.worker'
import { installRecoveryWorker } from './shell/recovery.worker'
import { installSaveLoadWorker } from './saveLoad.worker'
import { installLibraryWorker } from './blueprint/library.worker'
import { installBlueprintWorker } from './blueprint/blueprint.worker'
import { installShellWorker } from './shell/shell.worker'
import { installPaintFacesWorker } from './studio/paintFaces.worker'
import { installOnlinePreparationWorker } from './onlinePreparation.worker'
import { installTestCodeWorker } from './studio/testCode.worker'
import { installRecommendationWorker } from './codex/recommendation.worker'

// One bundled runtime, separate Worker instances. Select the original handler
// synchronously so the first queued request needs no extra handshake or replay.
const installers = {
  analysis: installAnalysisWorker,
  economy: installEconomyWorker,
  hints: installHintsWorker,
  import: installImportWorker,
  dependencies: installDependencyWorker,
  curve: installCurveWorker,
  recovery: installRecoveryWorker,
  saveLoad: installSaveLoadWorker,
  library: installLibraryWorker,
  blueprint: installBlueprintWorker,
  shell: installShellWorker,
  paintFaces: installPaintFacesWorker,
  online: installOnlinePreparationWorker,
  testCode: installTestCodeWorker,
  recommendation: installRecommendationWorker,
}
const role = self.name
if (!Object.prototype.hasOwnProperty.call(installers, role)) throw new Error(`Unknown compute Worker: ${role}`)
installers[role as keyof typeof installers]()
