/** Script/data checks with a minimal DOM; browser layout is a separate scope. */
import fs from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'
const out = path.resolve('docs/reviews/2026-10-23/ley-unified-experiment')
const html = await fs.readFile(path.join(out, 'gallery.html'), 'utf8')
const script = html.match(/<script>([\s\S]*)<\/script>/)[1]
const elements = new Map(), defaults = { profile: 'full', amp: 'reference', input: 'actual', depth: '16' }
for (const [, id] of html.matchAll(/id="([^"]+)"/g)) elements.set(id, { value: defaults[id] ?? '', innerHTML: '', textContent: '', addEventListener() {} })
const context = vm.createContext({ document: { getElementById: id => { assert(elements.has(id), id); return elements.get(id) } } })
new vm.Script(script).runInContext(context)
const rows = vm.runInContext('D.rows', context)
for (const row of rows) {
  for (const key of ['example', 'profile', 'amp', 'input', 'variant', 'depth']) elements.get(key).value = String(row[key])
  const result = vm.runInContext('render()', context)
  assert.equal(result.example, row.example); assert.equal(result.variant, row.variant); assert.equal(result.depth, row.depth)
  assert.equal((elements.get('cards').innerHTML.match(/<article>/g) ?? []).length, 3)
  assert.equal((elements.get('cards').innerHTML.match(/<svg /g) ?? []).length, 3)
  assert(!/NaN|Infinity|undefined/.test(elements.get('cards').innerHTML))
}
assert.equal((elements.get('core').innerHTML.match(/<article>/g) ?? []).length, 6)
const controls = [...elements.keys()].filter(k => ['example', 'variant', 'depth', 'profile', 'amp', 'input'].includes(k))
const checks = { selectorStates: rows.length, drawingStates: rows.length * 3, coreComparisons: 6, controls: controls.length,
  scriptSyntax: 'passed', evidence: 'Minimal DOM evaluation; no browser rendering or pointer test.' }
await fs.writeFile(path.join(out, 'offline-checks.json'), JSON.stringify(checks, null, 2) + '\n')
console.log(JSON.stringify(checks))
