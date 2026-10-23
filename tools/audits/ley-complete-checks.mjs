import fs from 'node:fs/promises'
import path from 'node:path'
import vm from 'node:vm'
import assert from 'node:assert/strict'
import ts from 'typescript'
const out = path.resolve('docs/reviews/2026-10-23/ley-structure-experiment')
const files = ['rules', 'experiment', 'verify', 'gallery', 'checks'].map(name => `tools/audits/ley-complete-${name}.mjs`)
files.push('tools/audits/ley-unified-rules.mjs')
const program = ts.createProgram(files, { allowJs: true, checkJs: true, noEmit: true, noUnusedLocals: true, noUnusedParameters: true,
  skipLibCheck: true, target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.NodeNext, types: ['node'] })
const diagnostics = ts.getPreEmitDiagnostics(program).filter(d => d.file && files.some(f => d.file.fileName.replaceAll('\\', '/').endsWith(f)))
if (diagnostics.length) {
  process.stderr.write(ts.formatDiagnosticsWithColorAndContext(diagnostics, { getCurrentDirectory: () => process.cwd(), getCanonicalFileName: s => s, getNewLine: () => '\n' }))
  process.exitCode = 1
} else {
  const html = await fs.readFile(path.join(out, 'gallery.html'), 'utf8'), script = html.match(/<script>([\s\S]*)<\/script>/)[1]
  const defaults = { profile: 'full', amp: 'reference', input: 'actual', flow: 'native', example: 'orbits-9' }, elements = new Map()
  for (const [, id] of html.matchAll(/id="([^"]+)"/g)) elements.set(id, { value: defaults[id] ?? '', innerHTML: '', textContent: '', addEventListener() {} })
  const context = vm.createContext({ document: { getElementById: id => { assert(elements.has(id), id); return elements.get(id) } } })
  new vm.Script(script).runInContext(context)
  let states = 0
  for (const profile of ['base', 'full']) for (const amp of ['reference', 'optimized']) for (const input of ['actual', 'low', 'capacity', 'saturated']) for (const flow of ['native', 'cumulative']) for (const example of ['beams', 'orbits', 'junctions', 'combined', 'orbits-9', 'orbits-17']) {
    for (const [key, value] of Object.entries({ profile, amp, input, flow, example })) elements.get(key).value = value
    const row = vm.runInContext('render()', context)
    assert.equal(row.example, example); assert.equal(row.profile, profile); assert.equal(row.variant, `whole/${flow}`)
    for (const [id, count] of [['normal', 4], ['comparison', 3], ['core', 6]]) {
      const content = elements.get(id).innerHTML
      assert.equal((content.match(/<article>/g) ?? []).length, count)
      assert(!/NaN|Infinity|undefined/.test(content), String(id))
    }
    states++
  }
  const result = { staticAnalysis: { tool: 'TypeScript checkJs + noUnusedLocals + noUnusedParameters', files: files.length, diagnostics: diagnostics.length },
    selectorStates: states, plottedCards: states * 13, scope: 'Offline minimal DOM and JS static analysis; browser layout and pointer interaction separate.' }
  await fs.writeFile(path.join(out, 'offline-checks.json'), JSON.stringify(result, null, 2) + '\n')
  console.log(JSON.stringify(result))
}
