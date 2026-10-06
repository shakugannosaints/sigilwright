/** Validate historical 0.1.0.2 runs used by the October 2 balance audit.
 * These recorded runs use the former signature gate; current assignments use graduation-audit.mjs. */
import { readFileSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'

const dir = 'docs/reviews/2026-10-02/full-sim/'
const names = ['sub30-dt01-ending', 'sub60-dt01-ending', 'sub180-dt01-ending',
  'sub180-ending', 'sub600-ending', 'sub180-noclone-ending']
const load = name => JSON.parse(readFileSync(`${dir}${name}.json`, 'utf8'))
const rows = names.map(name => {
  const j = load(name)
  if (j.start !== null || !j.ending || j.final.album.length < 7 ||
      !j.final.album.some(e => e.named.includes('named.yantra'))) throw Error(`${name}: invalid ending`)
  for (let i = 0; i < j.final.album.length; i++) {
    const a = j.final.album[i]
    if (a.P < 10 || a.sig.length !== 3) throw Error(`${name}: album quality/signature`)
    for (const b of j.final.album.slice(i + 1))
      if (a.sig.filter(r => b.sig.includes(r)).length > 1) throw Error(`${name}: album conflict`)
  }
  return { name, dt: j.dt, hours: j.hours, stages: j.stages, life: j.final.life,
    firstCurveReset: j.resets.find(r => r.ward === 4 && r.method === 'ascend'), sourceHashes: j.sourceHashes }
})
const original = load('sub180-verify-original'), cached = load('sub180-verify-cached')
const match = Object.fromEntries(['resources', 'upgrades', 'research', 'rates', 'life']
  .map(k => [k, isDeepStrictEqual(original.final[k], cached.final[k])]))
if (Object.values(match).some(v => !v)) throw Error('Cache replay mismatch')
const summary = {
  objective: 'Fastest ending found in bounded template/policy search; no global optimality proof',
  runs: rows, cacheEquivalence: match,
  matchedNoCloneAblation: isDeepStrictEqual(rows[3].sourceHashes, rows[5].sourceHashes),
}
if (!summary.matchedNoCloneAblation) throw Error('Mismatched ablation sources')
writeFileSync(`${dir}summary.json`, JSON.stringify(summary, null, 2))
const stage = (r, n) => r.stages.find(s => s.ward === n).hours.toFixed(3)
const table = '| 策略与步长 | 第三章 / h | 第四章 / h | 第六章 / h | 终章 / h | 累计律印 |\n' +
  '|---|---:|---:|---:|---:|---:|\n' + rows.map(r =>
    `| [${r.name}](full-sim/${r.name}.json)；${r.dt}s | ${stage(r, 3)} | ${stage(r, 4)} | ${stage(r, 6)} | ${r.hours.toFixed(3)} | ${r.life.sealTotal} |`).join('\n')
const report = 'docs/reviews/2026-10-02/full-game-balance-audit.md'
const text = readFileSync(report, 'utf8')
writeFileSync(report, text.replace(/<!-- RESULTS -->|<!-- RESULTS START -->[\s\S]*?<!-- RESULTS END -->/,
  `<!-- RESULTS START -->\n${table}\n<!-- RESULTS END -->`))
console.log(JSON.stringify({ verifiedRuns: rows.length, cacheEquivalence: match,
  bestName: rows[0].name, bestHours: rows[0].hours, firstCurveReset: rows[0].firstCurveReset,
  stages: rows[0].stages, life: rows[0].life }, null, 2))
