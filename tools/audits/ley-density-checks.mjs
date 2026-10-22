/** Data and generated-JavaScript verification, independent of browser rendering. */
import fs from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { applyDensityRule, DENSITY_VARIANTS } from './ley-density-rules.mjs'

const out = path.resolve('docs/reviews/2026-10-23/ley-density-experiment')
const audit = JSON.parse(gunzipSync(await fs.readFile(path.join(out, 'audit.json.gz'))))
const summary = JSON.parse(await fs.readFile(path.join(out, 'summary.json'), 'utf8'))
const html = await fs.readFile(path.join(out, 'gallery.html'), 'utf8')
const layouts = Object.fromEntries(audit.layouts.map(l => [l.id, l]))
const close = (a, b) => assert(Math.abs(a / b - 1) < 1e-8, `${a} vs ${b}`)
assert.equal(audit.results.length, 2304)
assert.equal(audit.layouts.length, 538)
assert.equal(audit.probeResults.length, 240)
assert.equal(audit.holdoutResults.length, 72)
assert.equal(audit.legacyDepthResults.length, 96)
assert.equal(audit.validation.nativeGraphs, 288)
assert.equal(audit.validation.nativeProbeGraphs, 480)
assert.equal(audit.checks.witnessExhausted, 0)
for (const [file, hash] of Object.entries(audit.fingerprints)) assert.equal(createHash('sha256').update(await fs.readFile(file)).digest('hex'), hash, file)
assert.equal(createHash('sha256').update(await fs.readFile(audit.source)).digest('hex'), audit.sourceSha256)
for (const row of audit.results) {
  close(row.craftedToPlain, row.winners.crafted.value / row.winners.plain.value)
  close(row.craftedToDense, row.winners.crafted.value / row.winners.dense.value)
  close(row.denseToPlain, row.winners.dense.value / row.winners.plain.value)
  for (const [category, w] of Object.entries(row.winners)) {
    const l = layouts[w.layout]
    assert.equal(l.points.length, row.nodes); assert.equal(l.lines.length, row.strokes)
    assert.equal(w.groups.flat().length, row.nodes - 1)
    assert.equal(new Set([w.source, ...w.groups.flat()]).size, row.nodes)
    assert.equal(w.groups.length, Math.ceil((row.nodes - 1) / row.depth))
    assert(w.groups.every(g => g.length && g.length <= row.depth))
    if (category === 'dense') assert(l.minGap < .107)
    if (category === 'plain') assert(l.minGap >= .107)
    if (category !== 'crafted') assert(l.lines.every(line => line.kind === undefined))
    if (row.variant === 'soft-6') {
      assert.equal(w.rows.length, row.nodes - 1)
      if (row.input === 'actual') close(Number(w.output), Number(w.nativeOutput))
    }
  }
}
for (const l of audit.layouts) for (const profile of audit.profiles) for (const variant of DENSITY_VARIANTS) {
  const computed = applyDensityRule(l.features[profile.id], variant)
  computed.mul.forEach((n, i) => close(n, l.analysis[profile.id][variant.id].mul[i]))
}
for (const s of summary) {
  const rows = audit.results.filter(r => r.variant === s.id)
  close(s.min, Math.min(...rows.map(r => r.craftedToDense)))
  close(s.max, Math.max(...rows.map(r => r.craftedToDense)))
  assert.equal(s.violations, rows.filter(r => r.craftedToDense < 1 - 1e-9).length)
}
for (const profile of audit.profiles) for (const example of [...new Set(audit.steps.map(r => r.example))]) {
  const steps = audit.steps.filter(r => r.profile === profile.id && r.example === example)
  assert.equal(steps.length, layouts[example].lines.length + 1)
  steps.slice(1).forEach((r, i) => assert(r.outputOverSource >= steps[i].outputOverSource * (1 - 1e-9), `${example}: prefix decrease`))
}
for (const r of audit.probeResults) {
  close(r.probeToCrafted, r.challenger.value / r.crafted.value)
  assert.equal(layouts[r.layout].lines.length, layouts[r.reference].lines.length)
  assert.equal(layouts[r.layout].points.length, layouts[r.reference].points.length)
  for (const plan of [r.challenger, r.crafted]) close(Number(plan.output), Number(plan.nativeOutput))
}
assert(audit.holdoutResults.every(r => r.craftedToDense > 1))
// Explicitly retain the failures discovered in the experiment.
assert(audit.probeResults.some(r => r.variant === 'named-after' && r.probeToCrafted > 30))
assert(audit.legacyDepthResults.some(r => r.craftedToDense > 16))
assert(layouts['classic-desargues'].analysis.full['soft-6'].mul.some((n, i) => n < layouts['classic-desargues'].features.full.old[i] * .3))

class Element {
  constructor(id, body = '') { this.id = id; this.innerHTML = body }
  set innerHTML(value) { this.body = value; const first = value.match(/<option value="([^"]+)"/); if (first) this.value = first[1] }
  get innerHTML() { return this.body }
}
const elements = Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m => [m[1], new Element(m[1])]))
for (const m of html.matchAll(/<select id="([^"]+)">([\s\S]*?)<\/select>/g)) elements[m[1]].innerHTML = m[2]
elements.step.value = 8
const document = {
  getElementById: id => { assert(elements[id], id); return elements[id] },
  querySelectorAll: selector => {
    assert.equal(selector, '[data-zoom]')
    const buttons = [...elements.cards.innerHTML.matchAll(/data-zoom="([^"]+)"/g)].map(m => ({ dataset: { zoom: m[1] } }))
    document.buttons = buttons; return buttons
  },
}
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1]
assert(script)
vm.runInContext(script, vm.createContext({ document }), { timeout: 5000 })
let galleryStates = 0, zoomPairs = 0, stepStates = 0, probeStates = 0
const finiteText = ids => ids.forEach(id => assert(!/NaN|Infinity|undefined/.test(elements[id].innerHTML), id))
for (const row of audit.results) {
  for (const id of ['variant', 'profile', 'amplifier', 'example', 'input']) elements[id].value = row[id]
  elements.example.onchange(); elements.depth.value = String(row.depth); elements.depth.onchange(); galleryStates++
  assert.equal((elements.cards.innerHTML.match(/<article /g) ?? []).length, 3)
  assert.equal((elements.cards.innerHTML.match(/transform="scale\(1,-1\)"/g) ?? []).length, 3)
  finiteText(['cards', 'chart', 'summary', 'stepNumbers', 'probeSummary', 'probePictures'])
  assert(elements.rows.innerHTML.includes('class="selected"'))
  for (const id of ['crafted', 'plain', 'dense']) {
    document.buttons.find(b => b.dataset.zoom === id).onclick()
    assert(elements.cards.innerHTML.includes(`data-zoom="${id}">全盘`))
    document.buttons.find(b => b.dataset.zoom === id).onclick()
    assert(elements.cards.innerHTML.includes(`data-zoom="${id}">放大`)); zoomPairs++
  }
}
for (const r of audit.steps) {
  elements.profile.value = r.profile; elements.example.value = r.example; elements.example.onchange()
  elements.step.value = r.step; elements.step.oninput(); stepStates++
  assert.equal((elements.stepPicture.innerHTML.match(/<path /g) ?? []).length, r.step)
  finiteText(['stepNumbers', 'stepPicture'])
}
for (const r of audit.probeResults) {
  for (const id of ['profile', 'amplifier']) elements[id].value = r[id]
  elements.probe.value = r.layout; elements.probeRule.value = r.variant; elements.probe.onchange(); probeStates++
  finiteText(['probeSummary', 'probePictures'])
  assert.equal((elements.probePictures.innerHTML.match(/<svg /g) ?? []).length, 2)
}
const checks = { dataCases: audit.results.length, galleryStates, zoomPairs, stepStates, probeStates, browserRendering: 'unverified' }
await fs.writeFile(path.join(out, 'offline-checks.json'), JSON.stringify(checks, null, 2) + '\n')
console.log(JSON.stringify(checks))
