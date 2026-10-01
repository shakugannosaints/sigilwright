import { it } from 'vitest'
import { writeFileSync } from 'node:fs'
import { runSim } from '../tools/simulator/sim'
import { serialize } from '../src/core/save/save'

it.runIf(process.env.CH2)('make a ch2-end save', () => {
  let last = '', lastT = -1e9, done = false
  runSim({ maxHours: 80, onTick: g => {
    if (done) return
    if (g.state.life.ascensions >= 1) { done = true; writeFileSync('/tmp/ch2end.txt', last); console.log('ASCEND at h', (g.state.life.playTime / 3600).toFixed(2)); throw new Error('stop') }
    if (g.state.life.playTime - lastT >= 600) { last = serialize(g.state); lastT = g.state.life.playTime }
  } })
}, 3_600_000)
