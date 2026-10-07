/** Deterministic finite-drawing attacks; stdout includes share codes for independent reproduction. */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'vite'

const v = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  const { namedAttacks } = await v.ssrLoadModule('/tests/fixtures/named-attacks.ts')
  const { analyze, defaultContext } = await v.ssrLoadModule('/src/core/sigil/analyze.ts')
  const { exportDesign } = await v.ssrLoadModule('/src/core/save/save.ts')
  const ctx = defaultContext({ wardTier: 6, capacity: 2000, precision: .005, symCap: 60 })
  const cases = namedAttacks().map(({ doc, ...attack }) => {
    const a = analyze(doc, ctx), accepted = a.named.some(n => n.id === attack.id)
    return { ...attack, accepted, pass: accepted === attack.expected, active: a.features.active.length,
      names: a.named.map(n => n.id), share: exportDesign(attack.key, doc) }
  })
  const hashes = Object.fromEntries(['src/content/named/curios.ts', 'src/content/named/index.ts', 'src/content/named/gauss.ts',
    'tests/fixtures/named-attacks.ts', 'tools/audits/named-adversarial.mjs'].map(path =>
      [path, createHash('sha256').update(readFileSync(path)).digest('hex')]))
  console.log(JSON.stringify({ revision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), hashes,
    boundary: 'Finite editable drawings and geometric recognition. Tool admission and reward effects are checked by named-adversarial.test.ts; no arbitrary analysis or state injection is used as a gameplay exploit.',
    context: { wardTier: 6, precision: .005, capacity: 2000, symCap: 60 },
    cases: cases.length, failures: cases.filter(c => !c.pass).length, results: cases }, null, 2))
} finally { await v.close() }
