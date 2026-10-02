/** Aggregate unfunded campaign runs and fail visibly when calibration misses its budget. */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { basename, resolve } from 'node:path'
import Decimal from 'break_eternity.js'

const [output, ...inputs] = process.argv.slice(2)
if (!output || inputs.length < 3) throw new Error('node tools/simulator/report.mjs <output-directory> <ordinary.json> <skilled.json> <extreme.json> [fine.json]')
const out = resolve(output); mkdirSync(`${out}/data`, { recursive: true })
const runs = inputs.map(path => ({ path, data: JSON.parse(readFileSync(path, 'utf8')) }))
const skilled = runs.find(r => r.data.cohort === 'skilled')?.data
const fine = runs.filter(r => r.data.cohort === 'skilled').at(-1)?.data
const hash = r => createHash('sha256').update(JSON.stringify(r.sourceHashes)).digest('hex')
const percent = (a, b) => Math.abs(a - b) / Math.max(1e-12, Math.abs(a))
const quantile = (values, p) => [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * p) - 1)] ?? null
const checks = []
const check = (name, passed, detail) => checks.push({ name, passed, detail })
const unique = runs.slice(0, 3)
check('三类新档实际毕业', unique.length === 3 && new Set(unique.map(r => r.data.cohort)).size === 3 && unique.every(r => r.data.freshSave && !r.data.tuning && r.data.ending), unique.map(r => `${r.data.cohort}: ${r.data.termination}`).join('; '))
check('熟练策略 180–220 小时', skilled?.hours >= 180 && skilled.hours <= 220, skilled?.hours)
check('同一规则与策略源码', runs.every(r => hash(r.data) === hash(skilled)), hash(skilled))
check('单章占比 ≤35%', skilled?.chapters.every(c => c.duration <= skilled.hours * .35), skilled?.chapters.map(c => c.duration / skilled.hours))
check('章节基准跃迁 ≥100 倍', skilled?.transitions.length === 5 && skilled.transitions.every(t => new Decimal(t.previousPeakRatio).gte(100)), skilled?.transitions)
const comparisons = []
if (fine && fine !== skilled && fine.dt < skilled.dt) {
  check('快速/精细总时差 ≤5%', percent(skilled.hours, fine.hours) <= .05, percent(skilled.hours, fine.hours))
  check('快速/精细各章时差 ≤10%', skilled.chapters.every((c, i) => percent(c.duration, fine.chapters[i].duration) <= .1), skilled.chapters.map((c, i) => percent(c.duration, fine.chapters[i].duration)))
  const byTime = new Map(fine.snapshots.map(s => [`${s.hours.toFixed(6)}:${s.ward}`, s]))
  for (const s of skilled.snapshots) {
    const f = byTime.get(`${s.hours.toFixed(6)}:${s.ward}`)
    if (!f || JSON.stringify(s.growth) !== JSON.stringify(f.growth) || JSON.stringify(s.research) !== JSON.stringify(f.research) || JSON.stringify(s.researchLevels) !== JSON.stringify(f.researchLevels)) continue
    for (const id of ['mana', 'insight', 'aether', 'crown', 'seal']) comparisons.push({ hours: s.hours, id,
      error: new Decimal(s.resources[id] ?? 0).sub(f.resources[id] ?? 0).abs().div(new Decimal(s.resources[id] ?? 0).max(1)).toNumber() })
  }
  check('相同事件状态资源差 ≤1%', comparisons.length >= skilled.snapshots.length * 4 && comparisons.every(c => c.error <= .01), { comparisons: comparisons.length, max: Math.max(0, ...comparisons.map(c => c.error)) })
} else check('完整精细流程对照', false, 'missing fine run')
const unities = skilled.resets.filter(r => r.method === 'unify')
const recoveries = unities.filter(r => r.recovery !== undefined && !r.overlappingCycles)
const fractions = recoveries.flatMap(r => { const next = unities.find(u => u.t > r.t); return next ? [r.recovery / (next.t - r.t)] : [] })
check('首次归一恢复 ≤15 分钟', unities[0]?.recovery <= 900, unities[0])
const forcePurchases = (skilled.growthPurchases ?? []).filter(p => p.id === 'u.law.force' && p.level === p.oldLevel + 1 && new Decimal(p.before).gt(0))
check('同构筑永久生产档位 ×3–10', forcePurchases.length > 0 && forcePurchases.every(p => new Decimal(p.ratio).gte(3) && new Decimal(p.ratio).lte(10)), { purchases: forcePurchases.length, min: Math.min(...forcePurchases.map(p => Number(p.ratio))), max: Math.max(...forcePurchases.map(p => Number(p.ratio))) })
check('第五章实际购买地镜及线路', skilled.purchases.some(p => p.id === 'rw.lens' && p.ward === 5) && skilled.purchases.some(p => p.id === 'rw.lines' && p.ward === 5), skilled.purchases.filter(p => ['rw.lens', 'rw.lines'].includes(p.id)).map(p => ({ id: p.id, hours: p.t / 3600, ward: p.ward, level: p.level })))
const summary = { generatedAt: new Date().toISOString(), checks, runs: runs.map(r => ({ cohort: r.data.cohort, dt: r.data.dt, hours: r.data.hours, ending: r.data.ending, chapters: r.data.chapters, operations: r.data.operationCounts, rulesHash: hash(r.data) })),
  recovery: { total: unities.length, observed: recoveries.length, overlapping: unities.filter(r => r.overlappingCycles).length, missing: unities.filter(r => r.recovery === undefined).length,
    median: quantile(recoveries.map(r => r.recovery), .5), p95: quantile(recoveries.map(r => r.recovery), .95), max: Math.max(0, ...recoveries.map(r => r.recovery)),
    fractionsMedian: quantile(fractions, .5), fractionsP95: quantile(fractions, .95), fractionsMax: Math.max(0, ...fractions) }, comparisons }
writeFileSync(`${out}/data/acceptance.json`, JSON.stringify(summary, null, 2))
for (const { path, data: r } of runs) writeFileSync(`${out}/data/${basename(path)}.gz`, gzipSync(JSON.stringify(r), { level: 9 }))
const csv = rows => rows.map(row => row.map(v => JSON.stringify(v ?? '')).join(',')).join('\n') + '\n'
writeFileSync(`${out}/data/growth.csv`, csv([['hours', 'ward', 'mana', 'insight', 'aether', 'crown', 'seal'], ...skilled.snapshots.map(s => [s.hours, s.ward, ...['mana', 'insight', 'aether', 'crown', 'seal'].map(id => s.resources[id])])]))
writeFileSync(`${out}/data/resets.csv`, csv([['type', 'seconds', 'ward', 'gain', 'beforeMana', 'afterMana', 'recoverySeconds', 'overlappingCycles'], ...skilled.resets.map(r => [r.method, r.t, r.ward, r.gain, r.before, r.after, r.recovery, r.overlappingCycles])]))
writeFileSync(`${out}/data/research.csv`, csv([['seconds', 'ward', 'id', 'level', 'aetherCost', 'aetherRate'], ...skilled.purchases.filter(p => p.method === 'research').map(p => [p.t, p.ward, p.id, p.level, p.cost?.aether, p.researchRates?.aether])]))
const rows = unique.map(({ data: r }) => `| ${r.cohort} | ${r.chapters.map(c => c.duration.toFixed(2)).join(' | ')} | ${r.hours.toFixed(2)} | ${r.termination} |`)
const lines = [
  '# 经济 v2 新档校准', '',
  '真实 Game API、固定构筑集合、30 秒策略决策、共享半秒自动化时钟。绘图在经济模拟中瞬时完成；操作计数另报，人工绘图耗时没有伪装为测量结果。候选价格和续档诊断不纳入本表。', '',
  '| 策略 | I | II | III | IV | V | VI | 总小时 | 终止原因 |', '|---|---:|---:|---:|---:|---:|---:|---:|---|', ...rows, '',
  '## 验收检查', '', '| 检查 | 结果 |', '|---|---|', ...checks.map(c => `| ${c.name} | ${c.passed ? '通过' : '未通过'} |`), '',
  '## 重置与操作', '',
  `归一共 ${unities.length} 次；${recoveries.length} 次在下一次归一前观察到恢复，${summary.recovery.overlapping} 次恢复跨越了其他归一，${summary.recovery.missing} 次在毕业前未观察到恢复。`, '',
  `未重叠的恢复：中位 ${summary.recovery.median} 秒，P95 ${summary.recovery.p95} 秒，最大 ${summary.recovery.max} 秒。恢复占后续周期比例：中位 ${summary.recovery.fractionsMedian}，P95 ${summary.recovery.fractionsP95}，最大 ${summary.recovery.fractionsMax}。短周期与一次购买多档的情况完整保存在原始记录中。`, '',
  '永久生产档位的同构筑即时增长由真实购买前后产量核对；整轮恢复后可能同时包含其他投资、构筑和作品奖励，不能把这两者混为同一倍率。', '',
  ...unique.map(({ data: r }) => `${r.cohort} 操作模型：${JSON.stringify(r.operationCounts)}。`), '',
  '计数包含策略提交的构筑与地脉变化，以及按同一时刻、同一货币合并的手动购买组；候选构筑搜索调用不算玩家绘图动作。自动购买级数独立报告。这是操作模型，不是实测真人点击数。', '',
  '## 可复现数据', '',
  '`data/acceptance.json` 包含数值与源码哈希；`growth.csv` 是五种货币的增长序列，`resets.csv` 包含每次实际结算及恢复，`research.csv` 记录研修级数与玄质价格/产量。各 `.json.gz` 保留构筑事件、策略、购买和完整资源数据。', '',
  '有限合法构筑搜索不证明全局最优。极限策略的更短时间是允许的；熟练策略的预算通过不能替代真人对绘图、配置与界面节奏的验证。', '',
]
writeFileSync(`${out}/calibration.md`, lines.join('\n'))
console.log(JSON.stringify({ hours: skilled.hours, checks: checks.map(c => [c.name, c.passed]), recovery: summary.recovery }, null, 2))
if (checks.some(c => !c.passed)) process.exitCode = 1
