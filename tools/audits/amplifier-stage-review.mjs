/** Summarize stage-local searches, optimistic carryover budgets and paid waits.
 * node tools/audits/amplifier-stage-review.mjs RUN_ROOT [REPORT_DIRECTORY]
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { resolve, join, dirname } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { simulationLoader } from '../simulator/loader.mjs'

const runRoot = resolve(process.argv[2])
const out = resolve(process.argv[3] ?? 'docs/reviews/2026-10-21/amplifier-stage-extreme')
mkdirSync(join(out, 'data'), { recursive: true })
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
// Git on Windows may restore an otherwise identical text source with CRLF.
// Checkpoint/receipt bytes remain strict; only source line endings may differ.
const validateSource = (file, hash) => {
  const bytes = readFileSync(file), lf = bytes.toString('utf8').replaceAll('\r\n', '\n')
  assert.ok([sha(bytes), sha(lf), sha(lf.replaceAll('\n', '\r\n'))].includes(hash), file)
}
const archive = (path, name) => {
  const bytes = readFileSync(path)
  writeFileSync(join(out, 'data', name + (name.endsWith('.gz') ? '' : '.gz')),
    path.endsWith('.gz') ? bytes : gzipSync(bytes, { level: 9 }))
}
const capture = read(join(runRoot, 'capture', 'result.json'))
assert.equal(capture.completed, true); assert.equal(capture.ending, true)
const baseline = read('docs/reviews/2026-10-20/amplifier-campaign/summary.json')
assert.ok(Math.abs(capture.totalPlayTime - baseline.summaries.ordinary.totalSeconds) < 1e-6,
  'Instrumented reference campaign changed economic time')
const prefix = JSON.parse(gunzipSync(readFileSync('docs/reviews/2026-10-20/amplifier-campaign/data/ordinary-prefix.json.gz')))
const paid = read(join(runRoot, 'payments', 'result.json'))
assert.equal(paid.completed, true)
const server = await simulationLoader({ cacheDir: join(runRoot, 'review-vite'), paintDetails: 'summary' })
try {
  await server.ssrLoadModule('/src/content/index.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const names = { wheel: '轮列', petals: '合瓣', tangent: '环切', align: '层间对位', outlets: '有序引出' }
  const maxStock = {}
  function stock(ward, map) {
    if (!map || typeof map !== 'object' || Array.isArray(map)) return
    const stage = maxStock[ward] ??= {}
    for (const [c, v] of Object.entries(map)) {
      const number = Number(v)
      if (Number.isFinite(number) && number >= 0 && number > Number(stage[c] ?? 0)) stage[c] = String(v)
    }
  }
  for (const row of prefix.snapshots) stock(row.ward, row.resources)
  for (const row of prefix.purchases) stock(row.ward, row.stocks)
  for (const row of capture.events) for (const field of ['wallet', 'resources', 'before']) stock(row.ward, row[field])
  for (const row of capture.structureStudy.milestones) stock(row.ward, row.wallet)
  const stages = [], searches = [], refinements = [], manifest = []
  const validateSearch = path => {
    const search = read(path)
    assert.equal(search.completed, true); assert.equal(search.quick, false)
    assert.equal(sha(readFileSync(search.input)), search.inputSHA256)
    // Validate the implementation actually recorded by each worker, including
    // the local untracked search script, against the current checkout.
    for (const [file, hash] of Object.entries(search.sourceSHA256)) validateSource(file, hash)
    for (const row of Object.values(search.comparisons)) {
      assert.ok(row.winner.error < 1e-8 && row.winner.independentError < 1e-8)
    }
    searches.push(search)
    const folder = dirname(path), lineage = []
    let checkpointFolder = folder, comparisons = search.comparisons
    for (const label of ['dense', 'harmony']) {
      const nextFolder = join(folder, label), nextPath = join(nextFolder, 'result.json')
      if (!existsSync(nextPath)) continue
      const next = read(nextPath)
      assert.equal(next.completed, true)
      assert.equal(next.inputResultSHA256, sha(readFileSync(join(checkpointFolder, 'result.json'))))
      for (const [currency, hash] of Object.entries(next.checkpoints))
        assert.equal(sha(readFileSync(join(checkpointFolder, `${currency}.txt.gz`))), hash)
      for (const [file, hash] of Object.entries(next.sourceSHA256)) validateSource(file, hash)
      for (const row of Object.values(next.comparisons)) assert.ok(row.winner.error < 1e-8 && row.winner.independentError < 1e-8)
      refinements.push(next); lineage.push({ label, folder: nextFolder })
      checkpointFolder = nextFolder; comparisons = next.comparisons
    }
    return { ...search, comparisons, checkpointFolder, lineage }
  }
  const archiveSearch = (folder, name, search) => {
    archive(search.input, `${name}-input.txt.gz`)
    for (const variant of [{ label: 'base', folder }, ...search.lineage]) {
      archive(join(variant.folder, 'result.json'), `${name}-${variant.label}-search.json.gz`)
      for (const currency of Object.keys(search.comparisons)) {
        const file = join(variant.folder, `${currency}.txt.gz`), filename = `${name}-${variant.label}-${currency}.txt.gz`
        archive(file, filename)
        manifest.push({ name: filename, sha256: sha(readFileSync(file)) })
      }
    }
  }
  for (let ward = 1; ward <= 5; ward++) {
    const folder = join(runRoot, 'stages', `chapter${ward}`)
    const search = validateSearch(join(folder, 'result.json')), bytes = readFileSync(search.input)
    const g = new Game(deserialize((search.input.endsWith('.gz') ? gunzipSync(bytes) : bytes).toString()))
    const D = g.state.res.mana.constructor
    assert.equal(g.state.ward, ward)
    const bills = []
    if (ward === 1) {
      for (const p of prefix.purchases.filter(p => p.ward === 2 && p.id.startsWith('r.')))
        bills.push({ id: p.id, level: p.level, cost: p.cost, source: 'paid-prefix-receipt' })
    } else {
      for (const e of capture.events.filter(e => e.ward === ward + 1 && e.kind === 'research'))
        bills.push({ id: e.id, cost: e.cost ?? g.researchCost(e.id), source: e.cost ? 'paid-route-quote' : 'registered-quote-at-old-discovery-state' })
      for (const e of capture.events.filter(e => e.ward === ward + 1 && e.kind === 'commission'))
        bills.push({ id: `work.${e.slot}`, cost: capture.costs[`work.${e.slot}`], source: 'paid-commission-quote' })
      for (const e of capture.structureStudy.purchases.filter(e => e.ward === ward + 1))
        bills.push({ id: e.id, level: e.level, cost: e.cost, source: 'paid-structure-receipt' })
    }
    const totals = {}, rates = Object.fromEntries(Object.entries(search.comparisons).map(([c, v]) => [c, v.winner.rate]))
    for (const bill of bills) {
      let zero = new D(0), previousPeak = new D(0), unproduced = [], stockCovered = true
      for (const [c, value] of Object.entries(bill.cost)) {
        totals[c] = (totals[c] ?? new D(0)).add(value)
        const need = new D(value).sub(maxStock[ward]?.[c] ?? 0).max(0)
        if (need.gt(0)) stockCovered = false
        if (!['mana', 'insight', 'aether'].includes(c)) continue
        const rate = new D(rates[c] ?? 0)
        if (!rate.gt(0)) { if (need.gt(0)) unproduced.push(c); continue }
        zero = zero.max(new D(value).div(rate))
        previousPeak = previousPeak.max(need.div(rate))
      }
      Object.assign(bill, { peakStockCovered: stockCovered, frozenZeroSeconds: zero.toString(),
        frozenPeakStockSeconds: previousPeak.toString(), unproduced })
    }
    let optimistic = new D(0), serial = new D(0)
    const unproduced = [], ignoredCurrencies = []
    for (const [c, cost] of Object.entries(totals)) {
      const need = cost.sub(maxStock[ward]?.[c] ?? 0).max(0)
      if (!['mana', 'insight', 'aether'].includes(c)) { ignoredCurrencies.push(c); continue }
      const rate = new D(rates[c] ?? 0)
      if (need.gt(0) && !rate.gt(0)) unproduced.push(c)
      else if (need.gt(0)) {
        optimistic = optimistic.max(need.div(rate))
        serial = serial.add(need.div(rate))
      }
    }
    const structureBills = bills.filter(b => Object.keys(names).some(law => b.id === `r.amp.${law}`))
    stages.push({ ward, nextWard: ward + 1, inputSHA256: search.inputSHA256, context: search.context, rates, observedPeakStock: maxStock[ward],
      bills, totals, optimisticFrozenBundleSeconds: optimistic.toString(), serialFrozenBundleSeconds: serial.toString(), unproduced, ignoredCurrencies,
      structureBillCount: structureBills.length, structureBillsCoveredByPeakStock: structureBills.filter(b => b.peakStockCovered).length })
    archiveSearch(folder, `chapter${ward}`, search)
  }
  for (const row of paid.rows) {
    const folder = join(runRoot, 'funding', row.id)
    const search = validateSearch(join(folder, 'result.json'))
    archiveSearch(folder, row.id, search)
    archive(join(runRoot, 'payments', `${row.id}-paid.txt.gz`), `${row.id}-paid.txt.gz`)
  }
  archive(join(runRoot, 'capture', 'result.json'), 'reference-capture.json')
  archive(join(runRoot, 'payments', 'result.json'), 'payments.json')
  const counters = [...searches, ...refinements].reduce((sum, s) => Object.fromEntries(Object.keys(sum).map(k => [k, sum[k] + (s.counters[k] ?? 0)])),
    { generatorCandidates: 0, amplifierCandidates: 0, chainChoices: 0, lockedRejected: 0, nativeConfigurations: 0 })
  const materialLaws = stages.flatMap(s => s.bills.filter(b => Object.keys(names).some(law => b.id === `r.amp.${law}`)
    && Object.keys(b.cost).some(c => ['mana', 'insight', 'aether'].includes(c))).map(b => ({ ...b, ward: s.ward, nextWard: s.nextWard })))
  const fastCarryover = stages.flatMap(s => s.bills.filter(b => !b.unproduced.length
    && Object.keys(b.cost).every(c => ['mana', 'insight', 'aether'].includes(c))
    && Number(b.frozenZeroSeconds) <= 600).map(b => ({ ...b, ward: s.ward, nextWard: s.nextWard })))
  assert.equal(materialLaws.length, 22)
  assert.ok(materialLaws.every(b => !b.peakStockCovered))
  assert.ok(stages.every(s => s.unproduced.length || Number(s.optimisticFrozenBundleSeconds) > 600))
  const report = { completed: true, stages, payments: paid.rows, counters, manifest,
    materialLaws, fastCarryover,
    referenceTotalSeconds: capture.totalPlayTime,
    stageChecks: paid.stageChecks,
    maximumNativeRelativeError: Math.max(...paid.stageChecks.map(s => s.error), ...paid.rows.map(r => r.nativeCheck.error)),
    maximumModelRelativeError: Math.max(...[...searches, ...refinements].flatMap(s => Object.values(s.comparisons).flatMap(c => [c.winner.error, c.winner.independentError]))),
    feeDecision: {
      changed: false, amplifierStructurePrices: 'retain',
      reason: 'None of the 22 next-stage material amplifier-law receipts is covered by observed old-stage stock; old-stage delivery cannot trivialize these receipts or the complete next-stage reference bundle. Long reference waits are substantially construction-dependent. Some Chapter VI Aether-only bills are cheap using Chapter V extreme output, but their Insight prerequisites and other graduation costs remain unmet.',
      remainingWait: 'The best searched second-depth funding wait remains about 14 minutes. This is neither a proven minimum nor evidence of a new compulsory amplifier-law wall.',
    },
    boundary: 'Frozen paid capabilities, prices and economic upgrades. Stage carryover combines observed peak stock with searched old-stage rates and ignores non-material currencies, favoring carryover. Bundle quotes follow the reference route, not every possible purchase. Finite geometry/generator beam/mixed-chain greedy search is not a global optimum or a new complete campaign.' }
  writeFileSync(join(out, 'summary.json'), JSON.stringify(report, null, 2) + '\n')
  const minutes = v => v < 60 ? `${v > 0 && v < .01 ? v.toExponential(3) : v.toFixed(2)} 秒` : `${(v / 60).toFixed(2)} 分`
  const ratio = v => v < 1e5 ? v.toFixed(2) : v.toExponential(3)
  const labels = { 'r.sub.depth2': '子阵第二层', 'r.sub.depth3': '子阵第三层', 'r.sub.full': '完整传递',
    'r.amp.14': '第 14 段增幅链', 'r.amp.eff.5': '增幅链效率 5', 'work.3': '第 4 件毕业作品', 'work.5': '第 6 件毕业作品' }
  const md = [
    '# 各阶段极限构筑：跨阶段购买与长等待验证', '',
    '结论：保留五条增幅阵律的现行费用。本轮没有找到旧阶段产能买穿下一章参考采购的构筑；多项长筹资可通过当时合法的构筑显著缩短。不过，部分第六章玄账单可用第五章极限产能快速备款，不能把结论扩大成“每一张账单都具有独立的阶段隔离”。', '',
    '本轮直接加载五个升章前的真实付费存档，以及七个长筹资段开始前的付费存档。搜索期间保留当时研究、等级、升级、星图、精度、铭文、配色、子阵深度和设施数量；不授予终局研究或资源。', '',
    `累计评估 ${counters.generatorCandidates} 个生成阵／存量阵图候选、${counters.amplifierCandidates} 个增幅阵组合、${counters.chainChoices} 次链路选择。每个阶段独立搜索；重复组合计入次数。候选覆盖密集圆组、相切／重叠／双层、同心圆对照、铭文分配、配色、生成阵引用数量／半径／深度及混合增幅链；另补查至 256 个引用和匹配四种比例的和声框架、承载铭文。`, '',
    '游戏允许超载，并按真实承载和平方效率惩罚结算，因此保留轻微超载候选；没有把超载阵按满效率计入。未解锁图元会被拒绝。候选最后接回原生生产图，并与独立结算模型核对。', '',
    '| 升章前状态 | 基础承载 | 阵位 | 当前生产子阵层数 | 铭文槽 |',
    '| --- | --- | --- | --- | --- |',
    ...stages.map(s => `| 第 ${s.ward} 章 | ${s.context.capacity} | ${s.context.slots} | ${s.context.research.includes('r.sub') ? s.context.depth : '未解锁'} | ${s.context.inscription?.slots ?? 0} |`),
    '',
    '第四、五章的 4／6 层来自当时已经付费并完成的能力奖励，按真实生产层数计算。这里冻结的是这些已付进度的经济参数，寻找更强构筑；没有把所有尚未购买、理论上可继续投资的研究免费点满，也没有证明整套投资顺序最优。', '',
    '## 冻结旧阶段能力，能否覆盖下一阶段', '',
    '下表把旧章记录到的最高库存与本轮最佳产速同时使用，即使它们并未同时存在。按币种累计下一章参考路线的研究和作品费用，库存只扣一次；还假定每种材料都能同时获得各自最优产速，取各币筹资时间的最大值；其他未搜索的材料／重置币费用视作免费。因此这是有利于提前购买的估计。冻结期间不使用升章倍率、下一章研究或未来投资。', '',
    '| 阶段边界 | 下一章参考采购的冻结筹资 | 旧章未产出的必要材料 | 新阵律账单可被旧库存覆盖 |',
    '| --- | --- | --- | --- |',
    ...stages.map(s => `| ${s.ward} → ${s.nextWard} | ${Number(s.optimisticFrozenBundleSeconds).toExponential(3)} 秒 | ${s.unproduced.join('、') || '无'} | ${s.structureBillsCoveredByPeakStock}/${s.structureBillCount} |`),
    '',
    '这些大数不是玩家应当等待的时间，而是旧阶段数值不足以完成下一阶段采购的证据。进入新阶段并利用新能力以后才应重新估算。单项入门或旧分支补课可以很便宜；整章是否仍需要新的成长，要看后续关键费用及货币来源。', '',
    `五条新阵律共有 ${materialLaws.length} 张跨阶段材料账单，旧章观察到的最高库存直接覆盖 ${materialLaws.filter(b => b.peakStockCovered).length} 张；其中 ${materialLaws.filter(b => b.unproduced.length).length} 张在旧章尚无对应材料产出。其余账单中最短的冻结筹资仍为 ${Math.min(...materialLaws.filter(b => !b.unproduced.length).map(b => Number(b.frozenPeakStockSeconds))).toExponential(3)} 秒。入门星尘按真实重铸获得，没有套用线性材料产速。`, '',
    '第一章峰值星尘确实足够覆盖第二章三项入门费（40／80／80 星尘）。本轮保留这三笔随解锁可买的入门价格；它们只给出 1 级能力，没有使后续材料升级或第二章主线采购一起变便宜。', '',
    '### 局部可提前备款的项目', '',
    '| 旧阶段 → 购买阶段 | 项目 | 冻结旧产能从零筹资 |',
    '| --- | --- | --- |',
    ...fastCarryover.map(b => `| ${b.ward} → ${b.nextWard} | ${b.id}${b.level ? ` · ${b.level} 级` : ''} | ${minutes(Number(b.frozenZeroSeconds))} |`),
    '',
    '其中第五章极限玄产线可约 0.001 秒备齐第二件作品、38.62 秒备齐第四件作品、3.84 分钟备齐第 15 段链的玄材料。第二件作品属于进入第六章即开放的前三个题目；第四件作品须先完成前三件，第 15 段链须先买前面的链级。旧第五章悟性产能支付第六章的等腰研究仍约 4.35e7 秒，支付第一件作品约 2.49e10 秒，整章也远不能买齐。这里确认的是玄材料存在局部提前储备空间，不能声称全章每个项目都依赖新玄产线。', '',
    '本轮不为消除这些局部便宜项统一抬价：这会把同章构筑效率差异重新变成等待压力，也没有修复整章买穿的必要。若以后把设计目标收紧为“每个币种、每个项目都必须依赖当章成长”，需要单独重校第六章的玄委托及其前置，不能从本轮结果直接推导五条新阵律应涨价。', '',
    '## 长筹资段：同存档实付复跑', '',
    '| 节点 | 原配置筹资 | 极限候选筹资 | 产能改善 |',
    '| --- | --- | --- | --- |',
    ...paid.rows.map(r => `| ${labels[r.id]} | ${minutes(r.variants.original.advanced)} | ${minutes(r.variants.extreme.advanced)} | ${ratio(r.rateSpeedup)} 倍 |`),
    '',
    '每项都从同一节点分别加载原配置与搜索胜出配置，核对研究／升级／库存相同，用无模拟转换插件、完整染色明细的正式模块 tick 生产，再调用真实 research／enshrine 接口付款。小于半秒的需求按本轮付款器的 0.5 秒最小推进实付，不是游戏强制等待。比较的是支援投资结束后的最后筹资段，不包含之前的投资和重置恢复，也不能直接累加为新的总通关时间。', '',
    '第三章第二层子阵仍保留约 14 分钟筹资，是本轮七项中最长的剩余段；它已经比原配置缩短约 61%，但没有证明不能继续通过其他几何或投资缩短。它属于既有子阵研究，本轮没有发现由新增五条阵律导致的必经等待墙，故不据此削价。', '',
    '## 验证与边界', '',
    `带捕获的参考路线仍以 ${(capture.totalPlayTime / 3600).toFixed(5)} 小时完成，和此前普通路线一致；新加的捕获不改变经济轨迹。${paid.rows.length * 2} 次原生实付校验通过。五个阶段的 ${paid.stageChecks.length} 个币种胜出方案及七个筹资方案全部另用正式模块核验，最大搜索输出与正式输出相对误差 ${report.maximumNativeRelativeError.toExponential(3)}；独立配送模型最大误差 ${report.maximumModelRelativeError.toExponential(3)}。完整阶段报价和分币种缺口见 [summary.json](summary.json)。`, '',
    '这是有限候选搜索，不是数学上的全局极限。生成阵逐层保留有限候选，混合链按当前输出选择，尚未穷举所有几何、混合元素、网络拓扑和投资顺序。更高难度构筑允许缩短总时间，不以恢复旧版总时长为调价目标。', '',
    '复现顺序：带 `--capture-stage-boundaries --capture-funding=...` 的 `subarray-route-v5.mjs`；`amplifier-stage-extreme-suite.mjs RUN_ROOT stages --prefix=PAID_PREFIX`；同脚本的 `funding` 组；对第三至第五章及七个筹资目录分别运行 `amplifier-stage-dense.mjs SEARCH_DIRECTORY`、`amplifier-stage-harmony.mjs SEARCH_DIRECTORY`；`amplifier-stage-payments.mjs RUN_ROOT`；`amplifier-stage-review.mjs RUN_ROOT`。归档数据含每轮输入、候选摘要、胜出存档和真实付款结果，`*.txt.gz` 为 CLI 原生 JSON。', '',
  ]
  writeFileSync(join(out, 'README.md'), md.join('\n'))
  console.log(JSON.stringify({ out, counters, nativePurchases: paid.rows.length * 2, stages: stages.length }))
} finally { await server.close() }
