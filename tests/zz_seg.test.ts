import { it } from 'vitest'
import { readFileSync, writeFileSync } from 'node:fs'
import { runSim } from '../tools/simulator/sim'
import { serialize } from '../src/core/save/save'
// Segmented simulation: SEG_START=<fixture> SEG_H=<hours> [SEG_DUMP=<file>] [SEG_EVERY=<s>]
it.runIf(Boolean(process.env.SEG_START))('segment sim', () => {
  const r = runSim({ start: readFileSync(process.env.SEG_START!, 'utf8'), maxHours: Number(process.env.SEG_H ?? 5), dt: Number(process.env.SEG_DT ?? 4), decideEvery: Number(process.env.SEG_EVERY ?? 20) })
  const g = r.game
  if (process.env.SEG_DUMP) writeFileSync(process.env.SEG_DUMP, serialize(g.state))
  for (const e of r.events.filter(e => !/^research r\.d\.|^trial |^reforge/.test(e.what))) console.log(`${(e.t / 3600).toFixed(2)}h ${e.what}`)
  for (const x of r.samples) console.log('S', x)
  console.log('END', (g.state.life.playTime / 3600).toFixed(1), 'h ward', g.state.ward, 'stars', g.state.stars.length, 'dust', g.state.res.stardust.toExponential(2), 'crownTot', g.state.life.crownTotal.toString(), 'runMana', g.state.run.manaTotal.toExponential(2), 'bestP', g.bestDesignP().toFixed(2), 'insight', g.state.res.insight.toExponential(2), 'aether', g.state.res.aether.toExponential(2))
}, 3_600_000)
