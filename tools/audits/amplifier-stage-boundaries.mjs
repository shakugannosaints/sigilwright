/** Recheck recorded campaign receipts against the previous chapter's economy.
 * node tools/audits/amplifier-stage-boundaries.mjs [CAMPAIGN_REPORT_DIRECTORY]
 * This is a diagnostic over completed runs, not a new campaign or optimal search.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import Decimal from 'break_eternity.js'

const root = resolve(process.argv[2] ?? 'docs/reviews/2026-10-20/amplifier-campaign')
const summary = JSON.parse(readFileSync(join(root, 'summary.json'), 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const names = { wheel: '轮列', petals: '合瓣', tangent: '环切', align: '层间对位', outlets: '有序引出' }
const cohorts = { ordinary: '普通', skilled: '优化' }
const wards = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ']
const duration = seconds => seconds < 60 ? `${seconds.toFixed(1)} 秒` : `${(seconds / 60).toFixed(2)} 分`
const results = {}
let sourceChecks = 0

for (const cohort of Object.keys(cohorts)) {
  const unpack = kind => {
    const bytes = gunzipSync(readFileSync(join(root, 'data', `${cohort}-${kind}.json.gz`)))
    assert.equal(sha(bytes), summary.manifest[cohort][`${kind}SHA256`], `${cohort}/${kind} archive`)
    return JSON.parse(bytes)
  }
  const prefix = unpack('prefix'), route = unpack('route')
  assert.equal(route.completed, true)
  assert.equal(route.ending, true)
  assert.equal(route.structureStudyPolicy, 'open')
  for (const [file, hash] of Object.entries(route.sourceSHA256)) {
    assert.equal(sha(readFileSync(resolve(file))), hash, `Campaign source changed: ${file}`)
    sourceChecks++
  }
  assert.equal(sha(readFileSync('tools/audits/subarray-route-v5.mjs')), route.controllerSHA256)
  const envelopes = {}
  const sample = (ward, field, currency, value, label, t) => {
    if (!['aether', 'insight'].includes(currency)) return
    if (value === undefined || value === null) return
    const n = new Decimal(value)
    assert.ok(n.gte(0) && n.isFinite(), `${label}/${currency}: invalid economic sample`)
    const stage = envelopes[ward] ??= { rates: {}, stocks: {} }
    const prior = stage[field][currency]
    if (!prior || n.gt(prior.value)) stage[field][currency] = { value: n.toString(), label, t }
  }
  const mapSample = (row, field, values, label, t) => {
    // Event "wallet" can also be one scalar; never enumerate a numeric string.
    if (!values || typeof values !== 'object' || Array.isArray(values)) return
    for (const [currency, value] of Object.entries(values)) sample(row.ward, field, currency, value, label, t)
  }
  for (const row of prefix.snapshots) {
    mapSample(row, 'rates', row.rates, 'prefix snapshot', row.hours * 3600)
    mapSample(row, 'stocks', row.resources, 'prefix snapshot', row.hours * 3600)
  }
  for (const row of prefix.purchases) mapSample(row, 'stocks', row.stocks, row.id, row.t)
  for (const row of [...route.checkpoints, ...route.structureStudy.milestones]) {
    mapSample(row, 'rates', row.rates, row.label, row.t)
    mapSample(row, 'stocks', row.wallet, row.label, row.t)
  }
  for (const row of route.structureStudy.observations) {
    sample(row.ward, 'rates', row.currency, row.rate, row.label, row.t)
    sample(row.ward, 'stocks', row.currency, row.wallet, row.label, row.t)
  }
  for (const row of route.events) {
    if (row.kind === 'fund') sample(row.ward, 'rates', row.currency, row.rate, row.label, row.t)
    for (const field of ['wallet', 'resources', 'before'])
      mapSample(row, 'stocks', row[field], row.label ?? row.id ?? row.kind, row.t)
  }
  const receipts = route.structureStudy.purchases.map(p => {
    assert.equal(Object.keys(p.cost).length, 1)
    const previous = envelopes[p.ward - 1]
    assert.ok(previous, `Missing previous chapter samples: ${cohort}/${p.ward - 1}`)
    const cost = new Decimal(p.cost[p.currency])
    const stock = new Decimal(previous.stocks[p.currency]?.value ?? 0)
    const rate = new Decimal(previous.rates[p.currency]?.value ?? 0)
    const shortage = cost.sub(stock).max(0)
    const seconds = shortage.eq(0) ? '0' : rate.gt(0) ? shortage.div(rate).toString() : null
    return {
      id: p.id, level: p.level, ward: p.ward, currency: p.currency, cost: cost.toString(),
      paidAt: p.paidAt, label: p.label, actualFundingSeconds: p.seconds,
      previousChapter: p.ward - 1, previousPeakStock: stock.toString(), previousPeakRate: rate.toString(),
      previousStockFraction: stock.div(cost).toString(), coveredByPreviousPeakStock: shortage.eq(0),
      frozenPreviousChapterSeconds: seconds,
      previousProductionObserved: rate.gt(0),
    }
  })
  assert.equal(receipts.length, 22, 'Three introductory Stardust purchases belong to the prefix')
  const batches = Object.values(route.structureStudy.purchases.reduce((groups, p) => {
    const key = `${p.ward}:${p.label}`
    const group = groups[key] ??= { ward: p.ward, label: p.label, count: 0, seconds: 0 }
    group.count++; group.seconds += p.seconds
    return groups
  }, {}))
  const entries = route.events.filter(e => e.kind === 'chapter-entry').map(e => ({
    ward: e.ward, t: e.t,
    structureBills: e.ready.filter(r => Object.keys(names).some(law => r.id === `r.amp.${law}`)),
  }))
  const longestMainlineTicks = route.events
    .filter(e => e.kind === 'fund' && !Object.keys(names).some(law => e.label?.startsWith(`r.amp.${law}.`)))
    .sort((a, b) => b.advanced - a.advanced).slice(0, 3)
    .map(e => ({ label: e.label, ward: e.ward, currency: e.currency, seconds: e.advanced }))
  results[cohort] = {
    receipts, envelopes, batches, entries, longestMainlineTicks,
    maxIndividualFundingSeconds: Math.max(...receipts.map(p => p.actualFundingSeconds)),
    maxBatchFundingSeconds: Math.max(...batches.map(b => b.seconds)),
  }
}

const receipts = Object.values(results).flatMap(r => r.receipts)
const finite = receipts.filter(p => p.frozenPreviousChapterSeconds !== null)
const entryBills = Object.values(results).flatMap(r => r.entries.flatMap(e => e.structureBills))
const report = {
  method: {
    source: 'Two completed, paid campaigns; archived observations only, no new simulation or price changes.',
    previousChapterEnvelope: 'Combine independently observed peak stock and peak production from the previous chapter. They need not coexist; this deliberately favors carryover within the recorded samples. It does not bound unsearched builds or unrecorded states.',
    frozenSeconds: 'max(0, bill - observed previous peak stock) / observed previous peak rate; no future investment, reset or chapter multiplier. Null means no production observed and stock insufficient.',
    exclusions: 'Six introductory Stardust purchases are excluded: prestige currency is not a constant production stream.',
    waits: 'The purchase controller defers frozen shortages above 600 seconds. Max purchased wait alone cannot prove absence of a time wall. Batch sums include sequential purchases even when the route does not use every law.',
  },
  validation: {
    sourceChecks, archiveChecks: 4, materialReceipts: receipts.length,
    coveredByPreviousPeakStock: receipts.filter(p => p.coveredByPreviousPeakStock).length,
    noPreviousProductionObserved: receipts.length - finite.length,
    chapterEntryBillCount: entryBills.length,
    affordableAtChapterEntry: entryBills.filter(b => b.affordable).length,
    shortestFrozenPreviousChapterSeconds: finite.reduce((best, p) => Decimal.min(best, p.frozenPreviousChapterSeconds), new Decimal(Infinity)).toString(),
  },
  results,
}
writeFileSync(join(root, 'stage-boundaries.json'), JSON.stringify(report, null, 2) + '\n')
const groups = [
  ['基础三项 2 级、后两项 1 级', p => p.ward === 3],
  ['后两项 2 级', p => p.ward === 4 && p.level === 2],
  ['全部 3 级', p => p.ward === 4 && p.level === 3],
  ['后两项 4 级', p => p.ward === 5 && ['r.amp.align', 'r.amp.outlets'].includes(p.id)],
  ['基础三项 4 级', p => p.ward === 5 && !['r.amp.align', 'r.amp.outlets'].includes(p.id)],
  ['全部 5 级', p => p.ward === 6],
]
const md = [
  '# 增幅阵律：阶段边界与等待复核', '',
  '平衡目标是让玩家用更好的构筑缩短总时间，不维持固定通关时长。需要避免新增必须硬等的瓶颈，以及旧阶段的存量／产能直接覆盖下一阶段的关键购买。完成当前阶段的构筑突破后，购买迅速变便宜属于预期奖励。', '',
  '本页重新计算已有两条完整战役的记录，没有改价，也没有重新运行战役。金额使用实际收据，产速使用原生结算记录。', '',
  '## 上一章能否直接支付', '',
  '同时取上一章记录到的最高库存和最高产速，即使二者并未同时存在，也一起用于反算。这是偏向“旧阶段可买”的诊断；它只覆盖已采样路线，不能证明未搜索到的极限构筑也无法提前购买。没有把升章自身的倍率算进旧阶段。', '',
  `${receipts.length} 次材料购买中，上一章记录到的最高库存可直接支付 ${report.validation.coveredByPreviousPeakStock} 次。${report.validation.noPreviousProductionObserved} 次购买在上一章记录中没有对应产出（本轮均为Ⅲ章玄购买）。其余 ${finite.length} 次冻结旧阶段产能后的筹资最短仍约 ${Number(report.validation.shortestFrozenPreviousChapterSeconds).toExponential(2)} 秒；这不是要求玩家等待，而是说明需要本阶段的成长。`, '',
  '| 购买组 | 实际购买阶段 | 旧阶段存量直接支付 | 本阶段实际筹资范围（两条路线） |',
  '| --- | --- | --- | --- |',
  ...groups.map(([name, filter]) => {
    const rows = receipts.filter(filter)
    assert.ok(rows.length)
    return `| ${name} | ${wards[rows[0].ward]} | ${rows.filter(p => p.coveredByPreviousPeakStock).length}/${rows.length} | ${duration(Math.min(...rows.map(p => p.actualFundingSeconds)))}～${duration(Math.max(...rows.map(p => p.actualFundingSeconds)))} |`
  }),
  '',
  `两条路线在Ⅳ、Ⅴ、Ⅵ章刚进入时，共记录 ${entryBills.length} 个阵律下一档报价，其中 ${report.validation.affordableAtChapterEntry} 个能用携带库存直接购买。5 级是在Ⅵ章终阶调谐后购买；前一章的产能并未覆盖它们。因此不能仅因终局只需几秒或几分钟，就把这些价格重新抬高。`, '',
  '## 不能只看单项最长等待', '',
  '| 路线 | 单项最长筹资 | 同节点连续研究筹资最长 |',
  '| --- | --- | --- |',
  ...Object.entries(results).map(([cohort, r]) => `| ${cohorts[cohort]} | ${duration(r.maxIndividualFundingSeconds)} | ${duration(r.maxBatchFundingSeconds)} |`),
  '',
  '采购器只主动筹资预计缺口不超过 10 分钟的等级，所以“单项不足 10 分钟”包含策略筛选，不能作为独立的无卡点证明。批量买齐会连续筹资约 22.75／24.74 分钟；这份路线会购买当前构筑未使用的分支，不能把全收集等待当成主线强制门槛。更合理的判断是新研究是否必须购买、是否需要停下主线、以及本阶段可用的构筑／投资能否缩短等待。', '',
  '现有路线中仍有既有主线的长筹资：普通路线的 `r.amp.14` 和 `r.amp.eff.5` 各约 70.40 分钟；优化路线对应的最后筹资段约 20.25 分钟。这里记录的是单段生产结算，尚未证明它们由新阵律引入，也不是全部玩家的最低等待。应把这类长段与新五条阵律的购买费用分开定位。', '',
  '本次证据支持保留当前五条阵律价格，不为恢复旧版总时长而涨价。后续修改以具体阶段的阻塞或跨阶段购买能力为依据；章节边界检查仍不能替代章内每次关键能力突破的检查。', '',
  '## 复现', '',
  '`node tools/audits/amplifier-stage-boundaries.mjs`', '',
  `[机器可读结果](stage-boundaries.json)记录每张收据的旧阶段库存／产速、样本来源和连续筹资组。核对 ${sourceChecks} 个源码指纹、4 份归档及两份控制器指纹；六次入门星尘购买不套用线性产速公式。`, '',
]
writeFileSync(join(root, 'stage-boundaries.md'), md.join('\n'))
console.log(JSON.stringify(report.validation))
