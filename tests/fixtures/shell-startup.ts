import '../../src/main'
import * as runtime from '../../src/ui/runtime'
import { useUI } from '../../src/ui/store'
import { Game } from '../../src/core/economy/game'
import { importSave } from '../../src/core/save/save'
import { R } from '../../src/core/registry'
import * as online from '../../src/ui/shell/shellPreviewClient'
import { summariesFor } from '../../src/ui/blueprint/librarySummaries'
import { analysisSnapshot } from '../../src/ui/sigil/analysisSnapshot'

// Bundled alongside the full App for production-mode audits; no persisted save writes.
Object.assign(window, { shellBenchModules: { runtime, useUI, Game, importSave, R, online, summariesFor, analysisSnapshot,
  libraryWorker: () => new Worker(new URL('../../src/ui/compute.worker.ts', import.meta.url), { type: 'module', name: 'library' }),
} })
