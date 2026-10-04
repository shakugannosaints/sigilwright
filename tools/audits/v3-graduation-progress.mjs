/** Read actual graduation rules and a saved checkpoint without advancing its clock. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { simulationLoader } from '../simulator/loader.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')

export async function graduationProgress(path, { checkQuality = false } = {}) {
  const bytes = readFileSync(path), plain = path.endsWith('.gz') ? gunzipSync(bytes) : bytes
  const server = await simulationLoader()
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
    const { endingReached, graduationCount, albumSlot, GRADUATION_TASKS } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
    const state = deserialize(plain.toString('utf8'))
    const works = GRADUATION_TASKS.map((task, slot) => {
      const entry = albumSlot(state.album, slot)
      const stage = entry ? entry.stage ?? 3 : 0
      return { slot, method: task.id, stage, graduated: stage >= 3,
        awardedStages: [1, 2, 3].filter(n => state.flags[`album.${slot}.${n}`]),
        pendingResearch: [1, 2, 3].filter(n => n > stage).map(n => ({ id: `r.album.${slot}.${n}`,
          level: state.researchLv[`r.album.${slot}.${n}`] ?? 0 })),
        ...(task.named ? { requiredNamed: task.named, namedPresent: entry?.named.includes(task.named) ?? false } : {}) }
    })
    let candidateGeometry
    if (checkQuality) {
      const { Game, designP } = await server.ssrLoadModule('/src/core/economy/game.ts')
      const { serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
      const { albumMethodShare, albumThreshold } = await server.ssrLoadModule('/src/content/economy/chapter6.ts')
      const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
      const g = new Game(state), before = serialize(g.state)
      const rows = GRADUATION_TASKS.map((task, slot) => {
        const candidates = g.state.designOrder.filter(id => g.state.designs[id].name === `alb-GRAD-${slot}`)
        return { slot, method: task.id, candidates: candidates.map(id => {
          const a = g.analysisFor(id), P = a ? designP(a) : 0
          const share = a ? albumMethodShare(a, task.rules) : 0
          const need = albumThreshold(slot, 3), needShare = BAL.ch6.album.stageShares[2]
          const namedPresent = !task.named || a?.named.some(n => n.id === task.named) || false
          return { id, P, need, share, needShare, namedPresent,
            finalGeometryQualified: a?.kind === 'generator' && P >= need && share + 1e-10 >= needShare && namedPresent }
        }) }
      })
      if (serialize(g.state) !== before) throw Error('Geometry check altered the saved state')
      candidateGeometry = { boundary: 'Final-grade geometry only, at the checkpoint paid drawing budget. Required research, prior recognitions and slot opening remain unpaid; this does not submit works or certify graduation.',
        capacity: g.ctx().capacity, precision: g.ctx().precision, stateUnchanged: true,
        researchQueue: { authorized: g.hasGrant('automation.queue'), enabled: g.familiarEnabled('fam.queue') }, rows }
    }
    return { boundary: 'Read-only checkpoint diagnostic using the actual game graduation functions. Recognition counts are distinct from graduated works; no clock advance, grants or price overrides.',
      checkpoint: { path: resolve(path), sha256: hash(plain), bytes: plain.length },
      rule: { path: 'src/content/economy/chapter6.ts', sha256: hash(readFileSync('src/content/economy/chapter6.ts')) },
      hours: state.life.playTime / 3600, ward: state.ward, economyVersion: state.economyVersion,
      recognitions: works.reduce((n, work) => n + work.awardedStages.length, 0),
      graduatedWorks: graduationCount(state.album), requiredWorks: GRADUATION_TASKS.length,
      endingAlreadyEarned: Boolean(state.flags.ending), endingReachedFromWorks: endingReached(state.album),
      works, remainingWorks: works.filter(work => !work.graduated).map(work => work.method),
      optionalFreeWorksIncluded: false, ...(candidateGeometry ? { candidateGeometry } : {}) }
  } finally { await server.close() }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, output, option] = process.argv.slice(2)
  if (!input || !output) throw Error('v3-graduation-progress.mjs <checkpoint.txt[.gz]> <output.json>')
  if (option && option !== '--quality') throw Error('Unknown option')
  const result = await graduationProgress(input, { checkQuality: option === '--quality' })
  writeFileSync(output, JSON.stringify(result, null, 2))
  console.log(JSON.stringify({ hours: result.hours, recognitions: result.recognitions,
    graduatedWorks: result.graduatedWorks, requiredWorks: result.requiredWorks,
    ending: result.endingAlreadyEarned, remainingWorks: result.remainingWorks }))
}
