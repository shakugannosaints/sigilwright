/** Independently import the funded replay and verify its economic checkpoint. */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, resolve } from 'node:path'
import { createServer } from 'vite'

const input = resolve(process.argv[2] ?? 'docs/reviews/2026-10-12/ink-stage-extreme/extreme.json')
const output = resolve(process.argv[3] ?? dirname(input) + '/save-import.json')
const report = JSON.parse(readFileSync(input, 'utf8'))
const code = readFileSync(input.replace(/\.json$/, '-save.txt'), 'utf8').trim()
const sha = value => createHash('sha256').update(value).digest('hex')
const server = await createServer({ configFile: false, cacheDir: 'F:/temp/codex/ink-extreme/verify-vite',
  server: { middlewareMode: true, hmr: false, ws: false, watch: null }, appType: 'custom' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { importSave, unpack } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { analyzeProcessing } = await server.ssrLoadModule('/src/core/ink/processing.ts')
  const { FUSIONS, emptyDoc } = await server.ssrLoadModule('/src/core/sigil/types.ts')
  assert.equal(report.complete, true)
  assert.equal(sha(unpack('SW1.', code)), report.finalSaveHash)
  if (report.strategy.extremeInput) {
    const siblingInput = resolve(dirname(input), basename(report.strategy.extremeInput))
    const candidatePath = existsSync(siblingInput) ? siblingInput : resolve(report.strategy.extremeInput)
    const candidateInput = JSON.parse(readFileSync(candidatePath, 'utf8'))
    assert.equal(sha(JSON.stringify(candidateInput)), report.strategy.inputHash)
  }
  for (const [path, expected] of Object.entries(report.sourceHashes))
    assert.equal(sha(readFileSync(path)), expected, `Changed executed source: ${path}`)

  const g = new Game(importSave(code)), last = report.checkpoints.at(-1)
  assert.equal(last.seconds, report.seconds)
  assert.equal(g.state.blueprint.nodes.filter(n => n.type === 'ink-source').length, 1)
  assert.ok(g.slotsUsed() <= g.slotsMax())
  for (const [id, amount] of Object.entries(last.wallet)) assert.ok(g.state.res[id].eq(amount), `Wallet ${id}`)
  for (const [id, amount] of Object.entries(last.rates))
    assert.ok(g.rate(id).sub(amount).abs().lte(g.rate(id).abs().mul(1e-6).max(1e-8)), `Rate ${id}`)

  const inkStudies = R.research.all().filter(r => r.branch === 'ink'), payments = new Set(), bill = {}
  assert.equal(report.receipts.length, inkStudies.reduce((n, r) => n + (r.levels ?? 1), 0))
  for (const r of inkStudies) assert.equal(g.researchLevel(r.id), r.levels ?? 1, `Study ${r.id}`)
  for (const receipt of report.receipts) {
    const key = receipt.id + ':' + receipt.level
    assert.ok(!payments.has(key)); payments.add(key)
    const cost = g.researchCostAt(receipt.id, receipt.level - 1)
    assert.deepEqual(Object.keys(receipt.cost).sort(), Object.keys(cost).sort())
    for (const [id, n] of Object.entries(cost)) {
      assert.ok(n.eq(receipt.cost[id]), `Current quote ${key}/${id}`)
      if (id.startsWith('ink.')) bill[id] = (bill[id] ?? 0) + n.toNumber()
    }
  }
  const raw = bill['ink.raw'], basic = ['fire','earth','water','wind'].reduce((n, id) => n + (bill['ink.'+id] ?? 0), 0)
  const secondary = ['steam','magma','thunder','dust'].reduce((n, id) => n + (bill['ink.'+id] ?? 0), 0)
  const quoted = {}
  for (const r of inkStudies) for (let level=0;level<(r.levels??1);level++)
    for (const [id,n] of Object.entries(g.researchCostAt(r.id,level)))
      if (id.startsWith('ink.')) quoted[id]=(quoted[id]??0)+n.toNumber()
  assert.deepEqual(bill, quoted)

  const processing = g.state.blueprint.nodes.filter(n => ['ink-dyer','ink-mixer'].includes(n.type)).map(n => {
    assert.ok(n.design && g.designReady(n.design), `Assigned apparatus ${n.id}`)
    const doc = g.state.designs[n.design].doc, recipe = n.id.replace('audit-ink-', '')
    const a = analyzeProcessing(doc, recipe, g.ctx())
    assert.equal(a.kind, 'processing'); assert.equal(a.warning, undefined); assert.ok(a.eta >= .999999)
    const created = report.constructions.find(r => r.did === n.design)
    return {node:n.id,design:n.design,template:created?.template,recipe,E:a.factor,Y:a.yield,
      load:a.load,bill:g.inkEditBill(emptyDoc(),doc),phase:a.phase}
  })
  const rawSource = g.productionFor().devices.get(g.state.blueprint.nodes.find(n => n.type === 'ink-source').id)
  const estimates = processing.filter(p => FUSIONS[p.recipe]).map(p => {
    const [one,two] = FUSIONS[p.recipe].map(id => processing.find(p => p.recipe === id).Y)
    return {recipe:p.recipe,rawPerUnit:(1/one+1/two)/(2*p.Y)}
  })
  const result = {kind:'Native SW1 import; no time advancement and no resource grants. Raw snapshot SHA and semantic economic fields verified separately.',
    seconds:report.seconds,hours:report.seconds/3600,rawSnapshotHash:report.finalSaveHash,
    researchLevels:report.receipts.length,researchInkByResource:bill,researchInkGroups:{raw,basic,secondary},
    sources:1,slotsUsed:g.slotsUsed(),slotsMax:g.slotsMax(),mana:g.rate('mana').toString(),
    rawPerMinute:rawSource.rate.mul(60).toString(),processing,estimates,
    resetCounts:Object.fromEntries(['reforge','ascend','unity'].map(layer=>[layer,report.resets.filter(r=>r.layer===layer).length])),
    processingColourPaid:report.constructions.reduce((n,r)=>n+Object.values(r.bill).reduce((s,x)=>s+x,0),0),
    finalUpgrades:g.state.upgrades}
  writeFileSync(output,JSON.stringify(result,null,2)+'\n')
  console.log(JSON.stringify({output,hours:result.hours,researchLevels:result.researchLevels,
    mana:result.mana,rawPerMinute:result.rawPerMinute,processingColourPaid:result.processingColourPaid,resetCounts:result.resetCounts}))
} finally { await server.close() }
