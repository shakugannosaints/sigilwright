import { it } from 'vitest'
import { runSim } from '../tools/simulator/sim'
import { writeFileSync } from 'node:fs'
import { serialize } from '../src/core/save/save'
it.runIf(Boolean(process.env.SIM_H))('long sim', () => {
  const H = Number(process.env.SIM_H ?? 20)
  const r = runSim({ maxHours: H, dt: 2, naive: Boolean(process.env.SIM_NAIVE) })
  const g = r.game
  if (process.env.SIM_DUMP) writeFileSync(process.env.SIM_DUMP, serialize(g.state))
  const keep = r.events.filter(e => !/^rule |^research r\.d\.|^trial /.test(e.what) || /^rule (core\.inter|st\.cham|st\.chain|gl\.conc|dv\.conf)/.test(e.what))
  if (process.env.SIM_EV) for (const e of keep) console.log(`${(e.t / 3600).toFixed(2)}h ${e.what}`)
  for (const x of r.samples) console.log('S', x)
  for (const e of r.events.filter(e => /^ward|^ascend/.test(e.what))) console.log(`${(e.t / 3600).toFixed(2)}h ${e.what}`)
  console.log('END', (g.state.life.playTime / 3600).toFixed(1), 'h ward', g.state.ward, 'stars', g.state.stars.length, 'dust', g.state.res.stardust.toString(), 'crown', g.state.res.crown.toString(), 'runMana', g.state.run.manaTotal.toExponential(2), 'bestP', g.bestDesignP().toFixed(2))
  console.log('trials', JSON.stringify(g.state.trials))
}, 3_600_000)
