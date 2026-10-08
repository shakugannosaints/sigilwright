// Fails the build when the shipped bundle grows past the budget, so starter projects stay fast
// to load on mobile networks. JS/CSS are measured gzipped (what the CDN sends); fonts are already
// compressed woff2 and budgeted separately because CJK coverage is large. Music under dist/audio is
// streamed on demand after the first gesture (preload = none), so it has its own budget and stays
// outside the initial transfer.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gzipSync } from 'node:zlib'

const MB = 1024 * 1024
// Keep the existing caps. Compute Workers share one shipped runtime while their
// threads and state remain independent; counting every JS asset exposes duplication.
const BUDGET = { js: 2.02 * MB + 5 * 1024, fonts: 2.2 * MB, transfer: 4.4 * MB, audio: 6.0 * MB }
const walk = dir => readdirSync(dir).flatMap(name => {
  const p = join(dir, name)
  return statSync(p).isDirectory() ? walk(p) : [p]
})
const files = walk('dist').map(path => {
  const raw = readFileSync(path)
  const text = /\.(js|css|html|json|svg)$/.test(path)
  return { path, size: raw.length, wire: text ? gzipSync(raw).length : raw.length }
})
const sum = pred => files.filter(pred).reduce((n, f) => n + f.wire, 0)
const js = sum(f => f.path.endsWith('.js'))
const fonts = sum(f => f.path.endsWith('.woff2'))
const isAudio = f => /[\\/]audio[\\/]/.test(f.path)
const audio = sum(isAudio)
const transfer = sum(f => !f.path.endsWith('.txt') && !isAudio(f))
const mb = n => `${(n / MB).toFixed(2)} MiB`
const kb = n => `${(n / 1024).toFixed(1)} KiB`
console.log(`bundle (gzip): js ${mb(js)} / fonts ${mb(fonts)} / initial transfer ${mb(transfer)} / streamed audio ${mb(audio)}`)
console.log(`JS budget: ${kb(js)} / ${kb(BUDGET.js)} (${(100 * js / BUDGET.js).toFixed(1)}%); ${kb(BUDGET.js - js)} remaining`)
console.log(`Worker JS: ${kb(sum(f => /\.worker-[^/\\]+\.js$/.test(f.path)))}`)
for (const f of files.filter(f => f.path.endsWith('.js')).sort((a, b) => b.wire - a.wire).slice(0, 5)) {
  console.log(`  ${kb(f.wire).padStart(12)} gzip / ${kb(f.size).padStart(12)} raw  ${relative('dist', f.path).replaceAll('\\', '/')}`)
}
const over = Object.entries({ js, fonts, transfer, audio }).filter(([k, v]) => v > BUDGET[k])
if (over.length) {
  for (const [k, v] of over) console.error(`over budget: ${k} ${kb(v)} > ${kb(BUDGET[k])} (excess ${kb(v - BUDGET[k])})`)
  process.exit(1)
}
