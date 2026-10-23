/** Derive additional old-build comparisons and the review tables from saved data. */
import fs from 'node:fs/promises'
import path from 'node:path'
import { gunzipSync } from 'node:zlib'
import { bestChain } from './ley-density-rules.mjs'
import { bestUnified } from './ley-unified-rules.mjs'
const out = path.resolve('docs/reviews/2026-10-23/ley-unified-experiment')
const data = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const old = JSON.parse(gunzipSync(await fs.readFile('docs/reviews/2026-10-23/ley-density-experiment/audit.json.gz')))
const p = data.profiles.find(p => p.id === 'full'), amp = p.amps[0], variant = data.variants.find(v => v.id === 'root')
const rows = data.layouts.filter(l => l.category === 'classic').map(l => {
  const current = bestChain([old.layouts.find(q => q.id === l.id)], p, amp, l.points.length - 1, amp.sourceRatio, { id: 'current' })
  const candidate = bestUnified([l], p, amp, l.points.length - 1, amp.sourceRatio, variant)
  return { id: l.id, current, candidate, newOverCurrent: candidate.value / current.value }
})
await fs.writeFile(path.join(out, 'classic-economy.json'), JSON.stringify({ profile: p.id, amp: amp.id, input: 'actual', rows }, null, 2) + '\n')
console.log(JSON.stringify(rows.map(r => ({ id: r.id, newOverCurrent: r.newOverCurrent }))))
