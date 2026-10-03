/** Convert offline state observations to immutable, continuous fixed price curves. */
import Decimal from 'break_eternity.js'
import { readFileSync, writeFileSync } from 'node:fs'

const complete = process.argv.includes('--complete')
const [output, ...inputs] = process.argv.slice(2).filter(p => p !== '--complete')
if (!output || !inputs.length) throw new Error('compile-prices.mjs <output.ts> <price-map.json> ...')
const records = Object.assign({}, ...inputs.map(p => JSON.parse(readFileSync(p, 'utf8'))))
const result = {}, incomplete = []
for (const [id, rows] of Object.entries(records)) {
  const chapter = /^r\.course\.(\d+)\./.exec(id)?.[1]
  const levels = chapter ? [1, 16, 6, 6, 24][Number(chapter) - 1] : 12
  if (rows.length !== levels || rows.some(x => !x)) { incomplete.push(id); continue }
  result[id] = {}
  for (const currency of Object.keys(rows[0])) {
    const prices = rows.map(r => new Decimal(r[currency]))
    if (prices.some(p => !p.isFinite() || p.lte(0))) throw new Error(`Invalid sample ${id}:${currency}`)
    const rates = prices.slice(1).map((p, i) => p.div(prices[i]).log10().toNumber())
    if (rates.some(r => r < -1e-9 || !Number.isFinite(r))) throw new Error(`Nonmonotone sample ${id}:${currency}`)
    const linear = rates[0] ?? 0, slopes = rates.slice(1).flatMap((r, i) =>
      Math.abs(r - rates[i]) > 1e-12 ? [{ level: i + 1, add: r - rates[i] }] : [])
    result[id][currency] = { base: prices[0].toString(), linear, ...(slopes.length ? { slopes } : {}) }
    // Validate the transformed curve against each original bill, independently.
    for (let i = 0; i < prices.length; i++) {
      const exponent = i * linear + slopes.reduce((s, k) => s + k.add * Math.max(0, i - k.level), 0)
      const reconstructed = prices[0].mul(Decimal.pow(10, exponent))
      if (reconstructed.sub(prices[i]).abs().div(prices[i]).gt('1e-10')) throw new Error(`Curve drift ${id}:${currency}:${i}`)
    }
  }
}
const required = [2, 3, 4, 5].flatMap(chapter => Array.from({ length: [0, 0, 8, 10, 12, 12][chapter] }, (_, i) => `r.course.${chapter}.${i + 1}`))
  .concat(Array.from({ length: 7 }, (_, slot) => [1, 2, 3].map(stage => `r.album.${slot}.${stage}`)).flat())
const missing = required.filter(id => !result[id])
if (complete && (missing.length || incomplete.length)) throw new Error(`Incomplete fixed price table: ${JSON.stringify({ missing, incomplete })}`)
writeFileSync(output, "import type { CostCurve } from '../../core/economy/cost'\n\n" +
  '/** Fixed offline calibration results. Never reads player production or history. */\n' +
  'export const PROJECT_PRICES: Record<string, Record<string, CostCurve>> = {\n' +
  Object.entries(result).map(([id, curves]) => `  ${JSON.stringify(id)}: ${JSON.stringify(curves)},`).join('\n') + '\n}\n')
console.log(JSON.stringify({ curves: Object.keys(result).length, incomplete, missing, complete: !missing.length && !incomplete.length }))
