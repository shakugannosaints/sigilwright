/** Offline data and generated-script checks; browser rendering is a separate verification. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'

const out = path.resolve(process.argv[2] ?? 'docs/reviews/2026-10-23/ley-amplifier-balance')
const audit = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))).toString())
const summary = JSON.parse(await fs.readFile(path.join(out, 'summary.json'), 'utf8'))
const html = await fs.readFile(path.join(out, 'gallery.html'), 'utf8')
assert.equal(audit.results.length, 384)
assert.equal(audit.layouts.length, 246)
assert.equal(summary.actual.length, 96)
assert.deepEqual(summary.checks, audit.checks)
for (const [file, hash] of Object.entries(audit.fingerprints))
  assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'), hash, file)
assert.equal(createHash('sha256').update(await fs.readFile(audit.source)).digest('hex'), audit.sourceSha256)
const layouts = Object.fromEntries(audit.layouts.map(l => [l.id, l]))
const close = (a, b) => assert(Math.abs(a / b - 1) < 1e-8, `${a} vs ${b}`)
for (const row of audit.results) {
  close(row.craftedToPlain, Number(row.winners.crafted.output) / Number(row.winners.plain.output))
  close(row.craftedToDense, Number(row.winners.crafted.output) / Number(row.winners.dense.output))
  for (const [category, w] of Object.entries(row.winners)) {
    const layout = layouts[w.layout]
    assert.equal(layout.points.length, row.nodes)
    assert.equal(layout.lines.length, row.strokes)
    assert.equal(w.groups.flat().length, row.nodes - 1)
    assert.equal(new Set([w.source, ...w.groups.flat()]).size, row.nodes)
    assert.equal(w.groups.length, Math.ceil((row.nodes - 1) / row.depth))
    assert(w.groups.every(g => g.length > 0 && g.length <= row.depth))
    assert.equal(w.rows.length, row.nodes - 1)
    if (category === 'plain') assert(layout.minGap >= .107 && layout.overlappingPoints === 0)
    if (category === 'dense') assert(layout.minGap < .107)
    if (category !== 'crafted') assert(layout.lines.every(l => l.kind === undefined))
    if (row.input === 'actual') close(Number(w.native.output), Number(w.output))
    close(w.amplifierExtensionFactor, Number(w.output) / Number(w.withGeneratorOnly))
  }
  if (row.input === 'actual') {
    const compact = summary.actual.find(r => r.profile === row.profile && r.amplifier === row.amplifier && r.example === row.example && r.depth === row.depth)
    close(compact.craftedToPlain, row.craftedToPlain)
    close(compact.craftedToDense, row.craftedToDense)
  }
}

// Execute only the local generated JS in a VM with a minimal DOM. This checks
// selection and text/SVG generation; CSS layout and browser input remain separate.
class Element {
  constructor(id, body = '') { this.id = id; this.innerHTML = body }
  set innerHTML(value) {
    this.body = value
    const firstOption = value.match(/<option value="([^"]+)"/)
    if (firstOption) this.value = firstOption[1]
  }
  get innerHTML() { return this.body }
}
const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m => [m[1], new Element(m[1])]))
for (const m of html.matchAll(/<select id="([^"]+)">([\s\S]*?)<\/select>/g)) elements[m[1]].innerHTML = m[2]
const document = {
  getElementById: id => { assert(elements[id], id); return elements[id] },
  querySelectorAll: selector => {
    assert.equal(selector, '[data-zoom]')
    const buttons = [...elements.cards.innerHTML.matchAll(/data-zoom="([^"]+)"/g)].map(m => ({ dataset: { zoom: m[1] } }))
    document.buttons = buttons
    return buttons
  },
}
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
assert(script)
const context = vm.createContext({ document })
vm.runInContext(script, context, { timeout: 5000 })
let states = 0, zoomChecks = 0
for (const row of audit.results) {
  for (const id of ['profile', 'amplifier', 'example', 'input']) elements[id].value = row[id]
  elements.example.onchange()
  elements.depth.value = String(row.depth)
  elements.depth.onchange()
  states++
  assert.equal((elements.cards.innerHTML.match(/<article /g) ?? []).length, 3)
  assert.equal((elements.cards.innerHTML.match(/transform="scale\(1,-1\)"/g) ?? []).length, 3)
  assert(!/NaN|Infinity|undefined/.test(elements.cards.innerHTML + elements.chart.innerHTML + elements.summary.innerHTML))
  assert(elements.rows.innerHTML.includes('class="selected"'))
  for (const id of ['crafted', 'plain', 'dense']) {
    document.buttons.find(b => b.dataset.zoom === id).onclick()
    assert(elements.cards.innerHTML.includes(`data-zoom="${id}">全盘`))
    document.buttons.find(b => b.dataset.zoom === id).onclick()
    assert(elements.cards.innerHTML.includes(`data-zoom="${id}">放大`))
    zoomChecks++
  }
}
console.log(JSON.stringify({ dataCases: audit.results.length, galleryStates: states, zoomPairs: zoomChecks,
  sourceFingerprints: Object.keys(audit.fingerprints).length, browserRendering: 'unverified' }))
