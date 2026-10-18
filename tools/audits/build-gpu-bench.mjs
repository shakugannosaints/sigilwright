import { build } from 'vite'
import assert from 'node:assert/strict'
import { isAbsolute, join } from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'

const outDir = process.argv[2]
assert.ok(outDir && isAbsolute(outDir), 'Usage: node tools/audits/build-gpu-bench.mjs <absolute temporary output directory>')
const sources = ['src/core/economy/cost.ts', 'src/core/economy/game.ts', 'src/ui/sigil/gpu-painter.ts', 'src/ui/sigil/gpu-schedule.ts', 'src/ui/sigil/gpu-path.ts', 'src/ui/sigil/nested.worker.ts', 'src/ui/sigil/tile-cache.ts',
  'src/ui/sigil/tile-client.ts', 'src/ui/sigil/tile-plan.ts', 'src/ui/sigil/render.tsx', 'src/ui/sigil/TiledNested.tsx', 'tests/fixtures/pipeline-stress.tsx',
  'src/core/save/save.ts', 'src/ui/runtime.ts', 'src/ui/onlinePreparation.ts', 'src/ui/onlinePreparationClient.ts', 'src/ui/onlinePreparation.worker.ts',
  'src/ui/studio/testCode.ts', 'src/ui/studio/testCode.worker.ts', 'src/ui/studio/Tools.tsx', 'src/ui/compute.worker.ts',
  'src/content/testing/albumPresets.ts', 'src/ui/studio/StudioCanvas.tsx', 'src/ui/studio/studioStore.ts', 'src/ui/studio/camera.ts',
  'src/ui/studio/Studio.tsx', 'src/ui/studio/paint.css'].filter(file => fs.existsSync(file))
const hashes = Object.fromEntries(sources.map(file => [file, createHash('sha256').update(fs.readFileSync(file, 'utf8').replace(/\r\n/g, '\n')).digest('hex')]))
await build({ build: { outDir, sourcemap: true, emptyOutDir: false, rolldownOptions: {
  input: ['tests/fixtures/pipeline-stress.html', 'tests/fixtures/tiled-repaint.html', 'tests/fixtures/gpu-compare.html'],
} } })
fs.writeFileSync(join(outDir, 'source-sha256.json'), JSON.stringify(hashes, null, 2) + '\n')
