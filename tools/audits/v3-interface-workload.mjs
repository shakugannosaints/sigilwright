/** Interpret recorded decisions using existing UI batches; never measured clicks. */
import { pacingWorkload } from '../simulator/pacing-workload.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { cadenceObservation } from './v3-cadence-audit.mjs'

export function interfaceWorkload(run, skies) {
  const unknownStars = new Set()
  const purchases = (run.purchases ?? []).map(p => {
    if (['buyUpgrade', 'buyUpgradeN'].includes(p.method)) return { ...p, method: 'upgradeButton' }
    if (p.method !== 'lightStar') return p
    const sky = skies[p.id]
    if (sky === undefined) unknownStars.add(p.id)
    return { ...p, method: 'lightAllSky', id: sky ?? `unknown:${p.id}` }
  })
  const workload = pacingWorkload({ ...run, purchases })
  return { ...workload,
    boundary: 'Estimated interface decision groups with existing batch controls. Not measured clicks, drawing time, or an upper/lower bound on human actions. No simulation events are removed.',
    assumptions: [
      'Repeated purchases of the same upgrade at the same decision time use its quantity/maximum button; different upgrade rows remain separate.',
      'Stars in the same sky at the same decision time use the visible light-all button. Interleaved purchases are not replayed, so exact affordability/order equivalence is unverified.',
      'Each manual research direction, reset and configuration decision is still counted. A configuration may require many drawing and routing actions.',
      'Automatic actions and unclassified resets retain the original audit classification. This model does not include navigation or initial automation setup.',
    ], unknownStars: [...unknownStars].sort(),
    apiDecisions: pacingWorkload(run),
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, output] = process.argv.slice(2)
  if (!input || !output) throw Error('v3-interface-workload.mjs <campaign.json> <output.json>')
  const { simulationLoader } = await import('../simulator/loader.mjs')
  const server = await simulationLoader()
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const bytes = readFileSync(input), observation = cadenceObservation(JSON.parse(bytes)), run = observation.run
    const result = interfaceWorkload(run, Object.fromEntries(R.stars.all().map(s => [s.id, s.sky ?? 'I'])))
    result.input = { path: resolve(input), sha256: createHash('sha256').update(bytes).digest('hex') }
    result.observation = { completeReport: observation.completeReport, fromHours: observation.fromHours,
      toHours: run.hours, excludedEvents: observation.excluded }
    result.uiSources = Object.fromEntries(['src/ui/stars/Stars.tsx', 'src/ui/blueprint/panels.tsx', 'tools/audits/v3-interface-workload.mjs']
      .map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
    writeFileSync(output, JSON.stringify(result, null, 2))
    console.log(JSON.stringify({ chapters: result.chapters, fiveMinutes: result.windows.fiveMinutes.maximum, unknownStars: result.unknownStars }))
  } finally { await server.close() }
}
