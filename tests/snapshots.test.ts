import { writeFileSync, mkdirSync } from 'node:fs'
import { describe, it } from 'vitest'
import { runSim } from '../tools/simulator/sim'
import { serialize } from '../src/core/save/save'

// Opt-in: SNAPSHOTS=1 npx vitest run tests/snapshots.test.ts → /tmp/sw-snap/<minutes>.json
describe.skipIf(!process.env.SNAPSHOTS)('ui snapshots', () => {
  it('exports simulator states as saves', () => {
    mkdirSync('/tmp/sw-snap', { recursive: true })
    for (const min of (process.env.SNAPSHOTS ?? '').split(',').map(Number).filter(Boolean)) {
      const { game } = runSim({ maxHours: min / 60 })
      game.state.lastSeen = Date.now()
      writeFileSync(`/tmp/sw-snap/${min}.json`, serialize(game.state))
    }
  })
})
