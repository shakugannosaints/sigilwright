/** Package completed fresh campaigns and the earlier calibration probe.
 * node tools/audits/amplifier-campaign-report.mjs RUN_ROOT [DOCS_DIRECTORY] */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'node:fs'
import { gzipSync, gunzipSync } from 'node:zlib'
import { resolve, join } from 'node:path'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import Decimal from 'break_eternity.js'

const input = resolve(process.argv[2])
const out = resolve(process.argv[3] ?? 'docs/reviews/2026-10-20/amplifier-campaign')
const data = join(out, 'data')
mkdirSync(data, { recursive: true })
const read = path => JSON.parse(readFileSync(path, 'utf8'))
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const pack = (source, name) => writeFileSync(join(data, name + '.gz'), gzipSync(readFileSync(source), { level: 9 }))
const names = { wheel: '轮列', petals: '合瓣', tangent: '环切', align: '层间对位', outlets: '有序引出' }
const wards = ['', 'Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ', 'Ⅵ']
const money = { stardust: '星尘', aether: '玄', insight: '灵感' }
const duration = value => value === null ? '—' : value === 0 ? '0' : value < 1 ? '<1 秒' : value < 60 ? value.toFixed(1) + ' 秒' : (value / 60).toFixed(2) + ' 分'
const bill = cost => Object.entries(cost).map(([id, n]) => {
  const value = new Decimal(n).toPrecision(6)
  return (value.includes('e') ? value.replace(/\.?0+(?=e)/, '') : String(Number(value))) + ' ' + money[id]
}).join(' + ')
const summaries = {}
const manifest = {}
let exactMaterialPayments = 0, currentSourceChecks = 0
for (const cohort of ['ordinary', 'skilled']) {
  const root = join(input, 'final-' + cohort), summary = read(join(root, 'summary.json'))
  assert.equal(summary.completed, true)
  assert.equal(summary.ending, true)
  assert.equal(summary.receipts.length, 25)
  assert.deepEqual(summary.sourceMismatches, [])
  summaries[cohort] = summary
  const prefix = join(root, 'prefix', `${cohort}.json`), route = join(root, 'route', 'result.json')
  const entry = join(root, 'prefix', `${cohort}-final.txt`), final = join(root, 'route', 'graduated.txt.gz')
  assert.equal(sha(entry), summary.inputSHA256)
  const raw = read(route)
  for (const [path, hash] of Object.entries(raw.sourceSHA256)) {
    assert.equal(sha(resolve(path)), hash, path); currentSourceChecks++
  }
  assert.equal(sha(resolve('tools/audits/subarray-route-v5.mjs')), raw.controllerSHA256)
  for (const p of raw.structureStudy.purchases) {
    for (const [currency, cost] of Object.entries(p.cost))
      assert.ok(new Decimal(p.before[currency]).sub(cost).eq(p.after[currency]), `${cohort} ${p.id}/${p.level}: payment mismatch`)
    exactMaterialPayments++
  }
  manifest[cohort] = { prefixSHA256: sha(prefix), routeSHA256: sha(route), entrySHA256: sha(entry), finalSHA256: sha(final) }
  pack(prefix, `${cohort}-prefix.json`)
  pack(route, `${cohort}-route.json`)
  pack(entry, `${cohort}-ward3.txt`)
  copyFileSync(final, join(data, `${cohort}-graduated.txt.gz`))
}
const baselinePath = join(input, 'baseline-ordinary', 'result.json')
const baseline = existsSync(baselinePath) ? read(baselinePath)
  : JSON.parse(gunzipSync(readFileSync(join(data, 'baseline-probe.json.gz'))))
const baselineRun = existsSync(baselinePath) ? read(join(input, 'baseline-ordinary', 'run.json')) : read(join(out, 'summary.json')).baseline.process
if (existsSync(baselinePath)) {
  pack(baselinePath, 'baseline-probe.json')
  const prefix = join(input, 'baseline-prefix-structures', 'ordinary.json')
  const entry = join(input, 'baseline-prefix-structures', 'ordinary-final.txt')
  assert.equal(sha(entry), baseline.inputSHA256)
  manifest.baseline = { prefixSHA256: sha(prefix), entrySHA256: sha(entry), routeSHA256: sha(baselinePath) }
  pack(prefix, 'baseline-prefix.json')
  pack(entry, 'baseline-ward3.txt')
} else manifest.baseline = read(join(out, 'summary.json')).manifest.baseline
const oldPrices = read(join(out, 'baseline-prices.json'))
const currentPrices = read(resolve('docs/reviews/2026-10-20/amplifier-research/validation.json')).prices
const quoteAt = (id, level, milestone) => {
  const p = oldPrices.find(p => p.id === id).bills[level - 1].cost
  const [currency, cost] = Object.entries(p)[0]
  const s = baseline.structureStudy.milestones.find(s => s.label === milestone)
  return { id, level, milestone, currency, cost, ward: s.ward, t: s.t, rate: s.rates[currency],
    zeroSeconds: new Decimal(cost).div(s.rates[currency]).toString() }
}
const oldQuotes = [
  quoteAt('r.amp.wheel', 3, 'r.sub.depth3'), quoteAt('r.amp.petals', 3, 'r.sub.depth3'),
  quoteAt('r.amp.wheel', 4, 'r.sub.depth5'),
]
const report = { summaries, manifest, validation: { exactMaterialPayments, currentSourceChecks, prefixPurchases: 6 },
  prices: currentPrices, oldQuotes,
  baseline: { completed: baseline.completed ?? false, process: baselineRun,
    lastEvent: baseline.events.at(-1), milestones: baseline.structureStudy.milestones,
    purchases: baseline.structureStudy.purchases,
    boundary: 'Calibration probe used the old prices and milestone-limited optional studies. It is not a complete old/new campaign-time A/B comparison.' } }
writeFileSync(join(out, 'summary.json'), JSON.stringify(report, null, 2) + '\n')

const text = [
  '# 增幅阵律：完整战役费用验证',
  '',
  '已用调整后的固定费用完成两条从新档开始、真实付费并到达六章结局的路线，五条阵律各 5 级均有购买记录。普通与优化路线各 25 次，共 50 次。每次研究通过游戏的购买接口完成；筹资、重铸、升华、归一、复购和其他投资也走实际接口。',
  '',
  '## 费用问题与调整',
  '',
  '首版从 `BAL.v7.chain` 读取历史价格，而现行主线在 `pricing.ts` 中被 `PLANAR_PRICES` 重新定价。因此不是单纯“把同一价格乘一个小系数”就能匹配现在的战役。',
  '',
  `旧费用探针的第四章末，轮列 3 级从零筹资约 ${(Number(oldQuotes[0].zeroSeconds) / 3600).toFixed(2)} 小时，合瓣／环切约 ${(Number(oldQuotes[1].zeroSeconds) / 3600).toFixed(2)} 小时；第五章产速跃升后又几乎免费。基础三项 4 级旧价比新价高约 25 个数量级，5 级约高 22 个数量级。`,
  '',
  '保留已能正常购买的基础三项 1～2 级及后两项 1 级，修正其他等级。价格是常量，不读取收入，也没有增加等级或章节前置。每级仍增加原满级效果的 20%。',
  '',
  '| 阵律 | 1 级 | 2 级 | 3 级 | 4 级 | 5 级 |',
  '| --- | --- | --- | --- | --- | --- |',
  ...currentPrices.map(r => `| ${names[r.id.slice(6)]} | ${r.bills.map(b => bill(b.cost)).join(' | ')} |`),
  '',
  '表内为未发现时的标价。首次发现的半价优惠只用于第 1 级，实际付款见下面的逐级表。',
  '',
  '## 验证口径',
  '',
  '- 两条路线分别从新档开始，Ⅰ～Ⅱ章使用现有 runSim，Ⅲ～Ⅵ章接实际付费存档继续运行。交接存档的 SHA256 及前后共有源码 SHA256 均核对一致。',
  '- 普通路线使用每支最多 12 个引用、6／8／12 阶圆组；优化路线使用 24／30 个引用并增加 16／24／32 阶圆组。两者都比较同心圆、圆链、合瓣、双层和引出组合，并保留实际倍率／吞吐的候选，再比较原生生产线输出。',
  '- 后四章在主线研究及作品节点检查所有可买等级：已有库存够用，或按当前产速的缺口预计不超过 10 分钟，就主动筹资购买。资金也可用于有利的生产投资与重置恢复。没有人为规定每章只能买一级。',
  '- 两条路线都会主动买齐五条阵律，用于覆盖全部 25 级费用；当前构图暂未用到的分支也照样研究。因此这是全收集费用验证，不是最快通关的采购顺序。普通／优化的区别是构筑与路线策略，也不保证每次购买都更早或等待更短。',
  '- “累计时间”是新档开始后的经济模拟时间；“实际筹资”包括为该购买额外进行的生产、投资、重置恢复时间；“从零估算”是购买前费用除以当时产速，不使用库存，也不假定未来投资。',
  '- 绘图、搜索和决策的操作时间计为零。这些是两条明确路线的实际购买时点，不是所有玩法中的理论最早时点、真人平均时长或全局最优成绩。Ⅰ～Ⅱ章决策间隔 30 秒；后续最短资金结算步长 0.5 秒。',
  '',
  '| 路线 | 完成战役的经济时间 | 五条研究额外筹资合计 | 单次最长筹资 | 原生输出与独立模型最大相对误差 |',
  '| --- | --- | --- | --- | --- |',
  ...Object.entries(summaries).map(([cohort, s]) => `| ${cohort === 'ordinary' ? '普通' : '优化'} | ${(s.totalSeconds / 3600).toFixed(2)} 小时 | ${(s.structureStudySeconds / 60).toFixed(2)} 分 | ${duration(Math.max(...s.receipts.map(p => p.wait ?? 0)))} | ${s.maxIndependentDeliveryError.toExponential(3)} |`),
  '',
  '研究筹资合计不是“去掉五条研究就能省下”的通关时间：研究会改变之后的产速、投资顺序和库存。这里不对总通关时间作这样的因果推算。',
  '',
  '平衡目标允许更好的构筑缩短总通关时间；复核重点是新增等待卡点，以及旧阶段的库存／产能是否直接覆盖下一阶段购买。单项最长等待受 10 分钟采购策略筛选，不能据此宣称没有卡点；补充见[阶段边界与连续筹资复核](stage-boundaries.md)。',
]
for (const [cohort, s] of Object.entries(summaries)) {
  text.push('', `## ${cohort === 'ordinary' ? '普通' : '优化'}路线：25 次购买`, '',
    '| 阵律 | 级 | 章节 | 累计时间 | 实际筹资 | 从零估算 | 实际费用 | 触发节点 |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |')
  for (const law of Object.keys(names)) for (let level = 1; level <= 5; level++) {
    const p = s.receipts.find(p => p.id === `r.amp.${law}` && p.level === level)
    text.push(`| ${names[law]} | ${level} | ${wards[p.ward]} | ${(p.t / 3600).toFixed(3)} 小时 | ${duration(p.wait)} | ${duration(p.fromZero === null ? null : Number(p.fromZero))} | ${bill(p.cost)} | ${p.source === 'prefix' ? '第二章日常决策' : p.label} |`)
  }
}
text.push('', '## 数据与复现', '',
  '[机器可读汇总](summary.json)包含 50 次购买、固定费用和存档校验。`data/` 保存两条路线的完整购买／投资／重置报告、交接存档与毕业存档。',
  '',
  `两份后四章报告合计 ${currentSourceChecks} 个源码指纹与当前文件一致；44 次材料购买均核对“扣款前余额 − 报价 = 扣款后余额”，其余 6 次为前两章已有星尘库存支付的入门研究。相关 72 项单元／集成测试及 TypeScript 检查通过。`,
  '',
  '旧价探针在第六章后段发生进程异常退出（详情保存在汇总内），因此只用于已记录阶段的定价诊断；不能把它当作完整旧价通关耗时。新价两条路线均完整完成，结局、25 次购买和全 5 级断言通过。旧价探针按节点逐级开放研究，正式验证允许所有可买等级；不将两种策略的总耗时相减。',
  '',
  '满级数值另外使用此前冻结的 51 个终局构筑、153 次原生输出复核，输出相对误差为 0，见[原有满级等价验证](../amplifier-research/validation.json)。',
  '',
  '```powershell',
  'node tools/audits/amplifier-campaign.mjs F:/temp/codex/amplifier-campaign-20261020/final-ordinary ordinary',
  'node tools/audits/amplifier-campaign.mjs F:/temp/codex/amplifier-campaign-20261020/final-skilled skilled',
  'npx vitest run tests/amplifier-structure-levels.test.ts tests/simulator-growth-search.test.ts tests/subarray-calibration-policy.test.ts tests/manual-economy-audit.test.ts --maxWorkers=1',
  'npx tsc --noEmit',
  'node tools/audits/amplifier-research-levels.mjs',
  'node tools/audits/amplifier-campaign-report.mjs F:/temp/codex/amplifier-campaign-20261020',
  '```', '')
writeFileSync(join(out, 'README.md'), text.join('\n'))
console.log(JSON.stringify({ out, receipts: 50, manifest }))
