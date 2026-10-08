// Fails the build when the shipped bundle grows past the budget, so starter projects stay fast
// to load on mobile networks. JS/CSS are measured gzipped (what the CDN sends); fonts are already
// compressed woff2 and budgeted separately because CJK coverage is large. Music under dist/audio is
// streamed on demand after the first gesture (preload = none), so it has its own budget and stays
// outside the initial transfer.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const MB = 1024 * 1024
// The exact core-overlap predicates add about 15 KiB across the independent
// solver Workers. Keep that explicit allowance; the total transfer cap stays.
// The saved/draft change inspector and retained hit evidence add ~3 KiB in total,
// including independent solver Workers. Keep its allowance explicit and bounded.
// Persisted font sizes and the matching research/ley text layout have a 1 KiB allowance.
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
const mb = n => `${(n / MB).toFixed(2)} MB`
console.log(`bundle (gzip): js ${mb(js)} / fonts ${mb(fonts)} / initial transfer ${mb(transfer)} / streamed audio ${mb(audio)}`)
const over = Object.entries({ js, fonts, transfer, audio }).filter(([k, v]) => v > BUDGET[k])
if (over.length) {
  for (const [k, v] of over) console.error(`over budget: ${k} ${mb(v)} > ${mb(BUDGET[k])}`)
  process.exit(1)
}
