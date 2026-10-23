import fs from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import ts from 'typescript'

const out = path.resolve('docs/reviews/2026-10-23/ley-crowding-sweep')
const files = ['rules', 'sweep', 'verify', 'report', 'checks'].map(s => `tools/audits/ley-crowding-${s}.mjs`)
const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, noUnusedLocals: true, noUnusedParameters: true,
  skipLibCheck: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext, types: ['node'] })
const diagnostics = ts.getPreEmitDiagnostics(program).filter(d => d.file && files.some(f => d.file.fileName.replaceAll('\\', '/').endsWith(f)))
if (diagnostics.length) {
  process.stderr.write(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCurrentDirectory: () => process.cwd(), getCanonicalFileName: s => s, getNewLine: () => '\n' }))
  process.exitCode = 1
} else {
  const html = await fs.readFile(path.join(out, 'gallery.html'), 'utf8'), script = html.match(/<script>([\s\S]*)<\/script>/)[1]
  const defaults = { profile: 'full', amp: 'reference', input: 'actual', example: 'orbits-9', variant: 'r115-p35', depth: 'full' }, elements = new Map()
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) elements.set(id, { value: defaults[id] ?? '', innerHTML: '', textContent: '', addEventListener() {} })
  const context = vm.createContext({ document: { getElementById: id => { assert(elements.has(id), id); return elements.get(id) } } })
  new vm.Script(script).runInContext(context)
  const variants = JSON.parse(await fs.readFile(path.join(out, 'summary.json'), 'utf8')).variants.map(v => v.id)
  const sizes = { beams: 4, orbits: 10, junctions: 4, combined: 6, 'orbits-9': 9, 'orbits-17': 17 }
  let states = 0
  for (const variant of variants) for (const profile of ['base', 'middle', 'full']) for (const amp of ['reference', 'optimized']) {
    for (const input of ['actual', 'low', 'capacity', 'saturated']) for (const example of Object.keys(sizes)) for (const depth of ['full', '1', '2', '4', '8', '16']) {
      for (const [key, value] of Object.entries({ profile, amp, input, example, variant, depth })) elements.get(key).value = value
      const row = vm.runInContext('render()', context)
      assert.equal(row.profile, profile); assert.equal(row.example, example); assert.equal(row.variant, variant)
      assert.equal(row.depth, depth === 'full' ? sizes[example] - 1 : Math.min(Number(depth), sizes[example] - 1))
      for (const [id, count] of [['comparison', 3], ['core', 6]]) {
        const content = elements.get(id).innerHTML
        assert.equal((content.match(/<article>/g) ?? []).length, count)
      }
      for (const id of ['normal', 'comparison', 'chains', 'core', 'spacing']) assert(!/NaN|Infinity|undefined/.test(elements.get(id).innerHTML), id)
      assert.equal((elements.get('normal').innerHTML.match(/<tr>/g) ?? []).length, 5)
      assert.equal((elements.get('spacing').innerHTML.match(/<tr>/g) ?? []).length, 9)
      states++
    }
  }
  const result = { staticAnalysis: { tool: 'TypeScript checkJs + noUnusedLocals + noUnusedParameters', files: files.length, diagnostics: diagnostics.length },
    selectorStates: states, scope: 'Offline DOM execution for all six controls. Graphical browser interaction has separate coverage.' }
  await fs.writeFile(path.join(out, 'offline-checks.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
}
