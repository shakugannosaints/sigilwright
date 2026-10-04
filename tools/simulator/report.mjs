/** Audit fixed campaigns: pacing is required, duration budgets are descriptive references. */
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { basename, resolve } from 'node:path'
import Decimal from 'break_eternity.js'
import { pacingWorkload } from './pacing-workload.mjs'
import { interfaceWorkload } from '../audits/v3-interface-workload.mjs'
import { simulationLoader } from './loader.mjs'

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
const check = (name, passed, detail) => checks.push({ name, passed, status: passed === null ? 'unverified' : passed ? 'passed' : 'failed', detail })
const references = []
const reference = (name, withinReference, detail) => references.push({ name, withinReference, status: 'reference', detail })
const unique = runs.slice(0, 3)
const admissible = r => r.freshSave && !r.tuning && !r.priceDesign && !r.priceMap && r.generativeSearch && r.economyVersion === 3
check('三类固定规则无注资新档实际毕业', unique.length === 3 && new Set(unique.map(r => r.data.cohort)).size === 3 && unique.every(r => admissible(r.data) && r.data.ending), unique.map(r => `${r.data.cohort}: ${r.data.termination}; acceptance=${admissible(r.data)}`).join('; '))
reference('熟练策略原 180–220 小时参考区间', skilled?.hours >= 180 && skilled.hours <= 220, skilled?.hours)
check('同一规则与策略源码', runs.every(r => hash(r.data) === hash(skilled)), hash(skilled))
const sourceDrift = Object.entries(skilled.sourceHashes).flatMap(([path, expected]) => {
  try { return createHash('sha256').update(readFileSync(path)).digest('hex') === expected ? [] : [path] }
  catch { return [path] }
})
check('实测规则与当前工作区一致', sourceDrift.length === 0, sourceDrift)
reference('单章原占比 35% 参考线', skilled?.chapters.every(c => c.duration <= skilled.hours * .35), skilled?.chapters.map(c => c.duration / skilled.hours))
const budgets = [2, 18, 30, 40, 50, 60]
reference('原章节预算与 20% 偏差参考线', skilled.chapters.length === 6 && skilled.chapters.every(c => percent(budgets[c.ward - 1], c.duration) <= .2), skilled.chapters.map(c => ({ ward: c.ward, hours: c.duration, budget: budgets[c.ward - 1], deviation: percent(budgets[c.ward - 1], c.duration) })))
reference('首次重铸原 20–40 分钟参考区间', skilled.resets.find(r => r.method === 'reforge')?.t >= 1200 && skilled.resets.find(r => r.method === 'reforge')?.t <= 2400, skilled.resets.find(r => r.method === 'reforge')?.t)
check('章节基准跃迁 ≥100 倍', skilled?.transitions.length === 5 && skilled.transitions.every(t => new Decimal(t.previousPeakRatio).gte(100)), skilled?.transitions)
const comparisons = []
if (fine && fine !== skilled && fine.dt < skilled.dt) {
  check('精细流程为固定规则无注资新档', admissible(fine) && fine.ending, fine.termination)
  check('快速/精细总时差 ≤5%', percent(skilled.hours, fine.hours) <= .05, percent(skilled.hours, fine.hours))
  check('快速/精细各章时差 ≤10%', skilled.chapters.every((c, i) => percent(c.duration, fine.chapters[i].duration) <= .1), skilled.chapters.map((c, i) => percent(c.duration, fine.chapters[i].duration)))
  const byTime = new Map(fine.snapshots.map(s => [`${s.hours.toFixed(6)}:${s.ward}`, s]))
  for (const s of skilled.snapshots) {
    const f = byTime.get(`${s.hours.toFixed(6)}:${s.ward}`)
    if (!f || !s.eventState || s.eventState !== f.eventState) continue
    for (const id of ['mana', 'insight', 'aether', 'crown', 'seal']) comparisons.push({ hours: s.hours, id,
      error: new Decimal(s.resources[id] ?? 0).sub(f.resources[id] ?? 0).abs().div(new Decimal(s.resources[id] ?? 0).max(1)).toNumber() })
  }
  check('相同事件状态资源差 ≤1%', comparisons.length >= skilled.snapshots.length * 4 && comparisons.every(c => c.error <= .01), { comparisons: comparisons.length, max: Math.max(0, ...comparisons.map(c => c.error)) })
} else check('完整精细流程对照', null, 'missing fine run')
const policyInputs = JSON.parse(process.env.SIM_POLICIES ?? '[]')
const policyRuns = policyInputs.map(path => ({ path, data: JSON.parse(readFileSync(path, 'utf8')) }))
if (policyRuns.length) check('重置策略比较使用相同源码', policyRuns.every(r => hash(r.data) === hash(skilled)), policyRuns.map(r => r.data.strategy.resetPolicy))
check('三种重置策略完整流程', policyRuns.length >= 2 ? policyRuns.every(r => admissible(r.data) && r.data.ending) : null, policyRuns.map(r => ({ policy: r.data.strategy.resetPolicy, hours: r.data.hours, termination: r.data.termination })))
const policySummary = [{ data: skilled }, ...policyRuns].map(({ data: r }) => {
  const common = r.snapshots.find(s => Math.abs(s.hours - 30.008333333333333) < 1e-6)
  const last = r.snapshots.at(-1)
  return { policy: r.strategy.resetPolicy, hours: r.hours, ending: r.ending, termination: r.termination,
    ascensions: r.final.life.ascensions, unities: r.final.life.unities, commonHours: common?.hours,
    commonManaRate: common?.rates.mana, commonAether: common?.resources.aether, lastWard: last.ward,
    operations: r.operationCounts ?? null }
})
const unities = skilled.resets.filter(r => r.method === 'unify')
const recoveries = unities.filter(r => r.recovery !== undefined && !r.overlappingCycles)
const fractions = recoveries.flatMap(r => { const next = unities.find(u => u.t > r.t); return next ? [r.recovery / (next.t - r.t)] : [] })
check('首次归一同构筑恢复 ≤15 分钟', unities[0]?.fixedRecovery <= 900, unities[0])
const cycles = unities.map((row, i) => {
  const next = unities[i + 1]
  const bought = skilled.purchases.filter(p => p.unitySerial === row.unitySerial && ['buyUpgrade', 'buyUpgradeN'].includes(p.method) && p.id.startsWith('u.law.'))
  const force = bought.filter(p => p.id === 'u.law.force').reduce((sum, p) => sum + (p.levels ?? 1), 0)
  const referenceBefore=new Decimal(row.referenceBefore??row.before)
  const rateRatio = row.fixedRecoveredRate && referenceBefore.gt(0) ? new Decimal(row.fixedRecoveredRate).div(referenceBefore).toNumber() : null
  const crownRatio = row.fixedCrownRate && new Decimal(row.beforeCrownRate ?? 0).gt(0) ? new Decimal(row.fixedCrownRate).div(row.beforeCrownRate).toNumber() : null
  // A work can be certified in the same decision immediately after unity;
  // its real ×4 reward belongs to that combined burst, not to one growth tier.
  const workRewards = skilled.events.filter(e => e.what.startsWith('album ') && e.t >= row.t && e.t <= row.t + (row.fixedRecovery ?? 0))
  return { ...row, bought: bought.map(p => ({ id: p.id, level: p.level, cost: p.cost })),
    forceLevels: force, workRewards, normal: i > 0 && force === 1 && !workRewards.length, fixedRatio: rateRatio, fixedCrownRatio: crownRatio,
    recoveryFraction: next && row.fixedRecovery !== undefined ? row.fixedRecovery / (next.t - row.t) : null }
})
const normal = cycles.filter(c => c.normal)
const normalCovered = normal.length >= 10 && [4, 5, 6].every(ward => normal.some(c => c.ward === ward))
check('至少十轮正常归一，覆盖 IV–VI', normalCovered ? true : null, { normal: normal.length, wards: [...new Set(normal.map(c => c.ward))], total: cycles.length })
const sampled = predicate => normal.some(c => !predicate(c)) ? false : normalCovered ? true : null
check('正常归一能购买永久成长', sampled(c => c.growthFunded && c.forceLevels >= 1), { normal: normal.length, total: cycles.length })
check('成熟正常归一同构筑恢复 ≤5 分钟', sampled(c => c.fixedRecovery !== undefined && c.fixedRecovery <= 300 && !c.fixedOverlappingCycles), normal.map(c => ({ hours: c.t / 3600, seconds: c.fixedRecovery, overlapping: c.fixedOverlappingCycles })))
check('正常归一恢复占周期 ≤10%', sampled(c => c.recoveryFraction === null || c.recoveryFraction <= .1), normal.map(c => c.recoveryFraction))
check('正常归一同构筑恢复产量 ×3–10', sampled(c => c.fixedRatio !== null && c.fixedRatio >= 3 && c.fixedRatio <= 10), normal.map(c => c.fixedRatio))
check('正常归一的冠冕获取速度同步改善', sampled(c => c.fixedCrownRatio !== null && c.fixedCrownRatio >= 1.1), normal.map(c => c.fixedCrownRatio))
const stagnant = cycles.map(c => c.normal && (c.fixedRatio ?? 0) < 1.1 && (c.fixedCrownRatio ?? 0) < 1.1)
check('没有连续三轮正常归一双重停滞', stagnant.some((s, i) => s && stagnant[i + 1] && stagnant[i + 2]) ? false : normalCovered ? true : null, stagnant)
const purchasedStars = new Set()
const valuableRows = (skilled.valuablePurchases ?? []).filter(p => {
  if (p.method !== 'lightStar') return true
  if (purchasedStars.has(p.id)) return false
  purchasedStars.add(p.id); return true
})
const valuable = [...new Set(valuableRows.map(p => p.t))].sort((a, b) => a - b)
const valuableGaps = valuable.slice(1).map((t, i) => t - valuable[i])
const bottlenecks = valuableGaps.map((seconds, i) => ({ seconds, from: valuable[i] / 3600, to: valuable[i + 1] / 3600,
  next: valuableRows.filter(p => p.t === valuable[i + 1]).map(p => ({ id: p.id, ward: p.ward, level: p.level, cost: p.cost })) }))
  .sort((a, b) => b.seconds - a.seconds).slice(0, 12)
const manualConfigurations=(skilled.configurations??[]).filter(p=>!p.automated)
const changes = [...new Set([...manualConfigurations, ...(skilled.capabilities ?? [])].map(p => p.t))].sort((a, b) => a - b)
const changeGaps = changes.slice(1).map((t, i) => t - changes[i])
// Report every one-minute sliding window, including chapter entry/exit. Small
// routing weight changes and repeated restoration do not count as new content.
const meaningfulConfigurations = manualConfigurations.filter((row, i, all) => {
  const previous = all[i - 1]
  return !previous || ['design', 'mainAmplifiers', 'aetherAmplifiers', 'aetherSlots', 'leySites'].some(k => row[k] !== previous[k])
    || Math.abs((row.leyMultiplier ?? 1) / (previous.leyMultiplier ?? 1) - 1) >= .05
})
const opportunities = [...new Set([...meaningfulConfigurations, ...(skilled.capabilities ?? [])].map(p => p.t))].sort((a, b) => a - b)
const inclusiveGaps = times => { const bounds = [0, ...times, skilled.hours * 3600]; return bounds.slice(1).map((t, i) => t - bounds[i]) }
const emptyGaps = inclusiveGaps([...new Set([...valuable, ...opportunities])].sort((a,b) => a-b))
const windowStats = (times, seconds) => skilled.chapters.map(c => {
  let windows = 0, occupied = 0, cursor = 0
  for (let t = c.hours * 3600; t + seconds <= (c.hours + c.duration) * 3600; t += 60) {
    while (cursor < times.length && times[cursor] < t) cursor++
    windows++; if (cursor < times.length && times[cursor] <= t + seconds) occupied++
  }
  return { ward: c.ward, seconds, windows, occupied, coverage: windows ? occupied / windows : null }
})
const slidingWindows = { growth10m: windowStats(valuable, 600), opportunity30m: windowStats(opportunities, 1800), capability4h: windowStats((skilled.capabilities ?? []).map(p => p.t).sort((a,b)=>a-b), 14400) }
const workload = pacingWorkload(skilled)
const interfaceServer = await simulationLoader()
let interfaceEstimate
try {
  await interfaceServer.ssrLoadModule('/src/content/index.ts')
  const { R } = await interfaceServer.ssrLoadModule('/src/core/registry/index.ts')
  interfaceEstimate = interfaceWorkload(skilled, Object.fromEntries(R.stars.all().map(s => [s.id, s.sky ?? 'I'])))
} finally { await interfaceServer.close() }
check('手动负担包含重置分类', workload.configurationsRecorded && workload.resetsClassified, workload.completeness)
check('没有六十分钟成长与优化同时空白', Math.max(0, ...emptyGaps) <= 3600, { maximum: Math.max(0, ...emptyGaps), meaningfulConfigurations: meaningfulConfigurations.length })
check('有价值购买的最长间隔 ≤60 分钟', valuable.length > 0 && Math.max(0, ...valuableGaps) <= 3600, { median: quantile(valuableGaps, .5), p95: quantile(valuableGaps, .95), maximum: Math.max(0, ...valuableGaps) })
check('构筑配置或能力变化的最长间隔 ≤4 小时', changes.length > 0 && Math.max(0, ...changeGaps) <= 14400, { changes: changes.length, maximum: Math.max(0, ...changeGaps) })
const forcePurchases = (skilled.growthPurchases ?? []).filter(p => p.id === 'u.law.force' && p.level === p.oldLevel + 1 && new Decimal(p.before).gt(0))
check('同构筑永久生产档位 ×3–10', forcePurchases.length > 0 && forcePurchases.every(p => new Decimal(p.ratio).gte(3) && new Decimal(p.ratio).lte(10)), { purchases: forcePurchases.length, min: Math.min(...forcePurchases.map(p => Number(p.ratio))), max: Math.max(...forcePurchases.map(p => Number(p.ratio))) })
check('第五章实际购买地镜及线路', skilled.purchases.some(p => p.id === 'rw.lens' && p.ward === 5) && skilled.purchases.some(p => p.id === 'rw.lines' && p.ward === 5), skilled.purchases.filter(p => ['rw.lens', 'rw.lines'].includes(p.id)).map(p => ({ id: p.id, hours: p.t / 3600, ward: p.ward, level: p.level })))
const sixth = skilled.chapters.find(c => c.ward === 6), reviews = skilled.events.filter(e => e.what.startsWith('album '))
check('第六章二十一个作品认可', reviews.length === 21 && new Set(reviews.map(e => e.what)).size === 21, reviews)
check('作品奖励分布于第六章流程', sixth ? [0, 1, 2, 3].every(quarter => reviews.some(e => Math.min(3, Math.floor((e.t / 3600 - sixth.hours) / Math.max(sixth.duration, 1e-9) * 4)) === quarter)) : null, reviews.map(e => e.t / 3600))
const summary = { generatedAt: new Date().toISOString(), durationPolicy: 'reference-only; prioritize meaningful growth, opportunities and distributed manual work', sourceHashes: skilled.sourceHashes, checks, references, runs: runs.map(r => ({ cohort: r.data.cohort, dt: r.data.dt, hours: r.data.hours, ending: r.data.ending, chapters: r.data.chapters, operations: r.data.operationCounts, rulesHash: hash(r.data) })),
  recovery: { total: unities.length, observed: recoveries.length, overlapping: unities.filter(r => r.overlappingCycles).length, missing: unities.filter(r => r.recovery === undefined).length,
    median: quantile(recoveries.map(r => r.recovery), .5), p95: quantile(recoveries.map(r => r.recovery), .95), max: Math.max(0, ...recoveries.map(r => r.recovery)),
    fractionsMedian: quantile(fractions, .5), fractionsP95: quantile(fractions, .95), fractionsMax: Math.max(0, ...fractions) },
  cycles, cadence: { valuable: valuable.length, valuableGaps, configurations: (skilled.configurations ?? []).length, meaningfulConfigurations: meaningfulConfigurations.length, capabilities: (skilled.capabilities ?? []).length, changeGaps, emptyGaps, slidingWindows, workload, interfaceEstimate },
  bottlenecks, unusedMechanisms: unique.map(({ data: r }) => ({ cohort: r.cohort, mechanisms: r.unavailableMechanisms })), policySummary, comparisons }
writeFileSync(`${out}/data/acceptance.json`, JSON.stringify(summary, null, 2))
for (const { path, data: r } of [...runs, ...policyRuns]) writeFileSync(`${out}/data/${basename(path)}.gz`, gzipSync(JSON.stringify(r), { level: 9 }))
mkdirSync(`${out}/data/checkpoints`, { recursive: true })
const checkpointHashes = {}
for (const { path } of [...runs, ...policyRuns]) {
  const folder = resolve(path, '..'), prefix = basename(path, '.json') + '-'
  for (const file of readdirSync(folder).filter(p => p.startsWith(prefix) && p.endsWith('.txt'))) {
    const bytes = readFileSync(`${folder}/${file}`)
    writeFileSync(`${out}/data/checkpoints/${file}.gz`, gzipSync(bytes, { level: 9 }))
    checkpointHashes[file] = createHash('sha256').update(bytes).digest('hex')
  }
}
writeFileSync(`${out}/data/checkpoints.json`, JSON.stringify(checkpointHashes, null, 2))
const csv = rows => rows.map(row => row.map(v => JSON.stringify(v ?? '')).join(',')).join('\n') + '\n'
writeFileSync(`${out}/data/growth.csv`, csv([['hours', 'ward', 'mana', 'insight', 'aether', 'crown', 'seal'], ...skilled.snapshots.map(s => [s.hours, s.ward, ...['mana', 'insight', 'aether', 'crown', 'seal'].map(id => s.resources[id])])]))
writeFileSync(`${out}/data/resets.csv`, csv([['type', 'seconds', 'ward', 'automated', 'gain', 'beforeMana', 'afterMana', 'actualRecoverySeconds', 'fixedRecoverySeconds', 'overlappingCycles'], ...skilled.resets.map(r => [r.method, r.t, r.ward, r.automated, r.gain, r.before, r.after, r.recovery, r.fixedRecovery, r.fixedOverlappingCycles])]))
writeFileSync(`${out}/data/research.csv`, csv([['seconds', 'ward', 'id', 'level', 'aetherCost', 'aetherRate'], ...skilled.purchases.filter(p => p.method === 'research').map(p => [p.t, p.ward, p.id, p.level, p.cost?.aether, p.researchRates?.aether])]))
writeFileSync(`${out}/data/income.csv`, csv([['hours', 'ward', 'mana', 'insight', 'aether'], ...skilled.snapshots.map(s => [s.hours, s.ward, ...['mana', 'insight', 'aether'].map(id => s.rates[id])])]))
writeFileSync(`${out}/data/pacing.csv`, csv([['hours', 'ward', 'kind', 'id'],
  ...valuableRows.map(p => [p.t / 3600, p.ward, 'purchase', p.id]),
  ...(skilled.capabilities ?? []).map(p => [p.t / 3600, p.ward, 'ability', p.id ?? p.kind]),
  ...(skilled.configurations ?? []).map(p => [p.t / 3600, p.ward, 'configuration', p.blueprint])]))
const rows = unique.map(({ data: r }) => `| ${r.cohort} | ${r.chapters.map(c => c.duration.toFixed(2)).join(' | ')} | ${r.hours.toFixed(2)} | ${r.termination} |`)
const lines = [
  '# 经济 v3 新档校准', '',
  '真实 Game API、按实际解锁预算搜索合法构筑、30 秒策略决策、共享半秒自动化时钟。绘图在经济模拟中瞬时完成；操作计数另报，人工绘图耗时没有伪装为测量结果。价格设计、候选调参、续档或未毕业运行不会获得完整验收资格。', '',
  '| 策略 | I | II | III | IV | V | VI | 总小时 | 终止原因 |', '|---|---:|---:|---:|---:|---:|---:|---:|---|', ...rows, '',
  '总时长和原章节预算仅供比较，不决定通过或失败。优先检查有意义的成长、可行动的优化、解锁分布与手动负担；更长或更短的路线仍需通过这些节奏检查。', '',
  '## 时长参考', '', '| 参考 | 实测 |', '|---|---|', ...references.map(r => `| ${r.name} | ${JSON.stringify(r.detail)} |`), '',
  '## 验收检查', '', '| 检查 | 结果 |', '|---|---|', ...checks.map(c => `| ${c.name} | ${c.passed === null ? '未验证' : c.passed ? '通过' : '未通过'} |`), '',
  '## 重置与操作', '',
  `归一共 ${unities.length} 次；${recoveries.length} 次在下一次归一前观察到恢复，${summary.recovery.overlapping} 次恢复跨越了其他归一，${summary.recovery.missing} 次在毕业前未观察到恢复。`, '',
  `未重叠的恢复：中位 ${summary.recovery.median} 秒，P95 ${summary.recovery.p95} 秒，最大 ${summary.recovery.max} 秒。恢复占后续周期比例：中位 ${summary.recovery.fractionsMedian}，P95 ${summary.recovery.fractionsP95}，最大 ${summary.recovery.fractionsMax}。短周期与一次购买多档的情况完整保存在原始记录中。`, '',
  '永久生产档位的同构筑即时增长由真实购买前后产量核对；整轮恢复后可能同时包含其他投资、构筑和作品奖励，不能把这两者混为同一倍率。', '',
  `同构筑恢复单独用归一前的法阵、蓝图与地脉测量，只采用实际已获得的经济状态。正常周期定义为一次购买一档永久生产且恢复期间没有叠加作品首次认可；首次里程碑、多档购买和同期作品奖励的成长爆发另列，原始 ${cycles.length} 轮均保留。正常周期 ${normal.length} 轮，同构筑恢复最大 ${Math.max(0, ...normal.map(c => c.fixedRecovery ?? 0))} 秒。未观测到的恢复不能视为通过。`, '',
  `有价值购买共 ${valuable.length} 个时点，间隔中位 ${quantile(valuableGaps, .5)} 秒，P95 ${quantile(valuableGaps, .95)} 秒，最长 ${Math.max(0, ...valuableGaps)} 秒；实际构筑／配置变化 ${skilled.configurations.length} 次、实际能力或作品认可 ${skilled.capabilities.length} 次，合并后最长间隔 ${Math.max(0, ...changeGaps)} 秒。重复恢复旧等级不算新成长节点。`, '',
  `排除细小分流比例变化后的配置优化 ${meaningfulConfigurations.length} 次。十分钟成长、三十分钟优化和四小时能力窗口的逐章覆盖率保存在 cadence.slidingWindows；包含流程两端的最长双重空白 ${(Math.max(0,...emptyGaps)/60).toFixed(2)} 分钟。覆盖率是实测描述，不以固定时间触发奖励。`, '',
  `手动操作组的五分钟窗口：中位 ${workload.windows.fiveMinutes.median}、P95 ${workload.windows.fiveMinutes.p95}、最高 ${workload.windows.fiveMinutes.maximum}；三十分钟最高 ${workload.windows.thirtyMinutes.maximum}。逐章平均、章入口五分钟与最忙区间保存在 cadence.workload，需结合界面检查这些操作是否易理解、可批量完成。自动购买不算手动负担。`, '',
  ...unique.map(({ data: r }) => `${r.cohort} 操作模型：${JSON.stringify(r.operationCounts)}。`), '',
  `计数包含策略提交的构筑与地脉变化、按同一时刻同一货币合并的手动购买组及手动重置；手动重置 ${workload.resets.manual} 次，自动重置 ${workload.resets.automatic} 次，缺少分类 ${workload.resets.unclassified} 次。统计完整性：${workload.completeness}。候选构筑搜索调用不算玩家绘图动作，自动购买级数独立报告；这是操作模型，不是实测真人点击数。`, '',
  `现有批量按钮的并列估算：升级按实际按钮分开、同一时刻同一星图使用「全部点亮」，五分钟最高 ${interfaceEstimate.windows.fiveMinutes.maximum} 组。原始事件全部保留；没有重放交错资金顺序，也不包含导航、绘图分钟和首次自动化配置，不能作为人类点击上下界。逐章入口与平均负担保存在 cadence.interfaceEstimate。`, '',
  '## 等待与未采用机制', '',
  '| 最长有效购买间隔（分钟） | 区间（小时） | 接下来实际购买 |', '|---:|---|---|',
  ...bottlenecks.slice(0, 8).map(b => `| ${(b.seconds / 60).toFixed(2)} | ${b.from.toFixed(2)}–${b.to.toFixed(2)} | ${b.next.map(p => `${p.id}${p.level ? ` Lv ${p.level}` : ''}`).join('、')} |`), '',
  ...unique.map(({ data: r }) => `${r.cohort} 毕业时可见但未采用的升级：${r.unavailableMechanisms.length ? r.unavailableMechanisms.map(u => `${u.id}（${u.currency} ${u.cost}）`).join('、') : '无'}。`), '',
  '未采用不等于买不起；具体价格保存在验收数据中。重复成长的生产档位和资源档位按真实效果计数，普通生产升级每十级提供倍增。高级目标的资金保护避免廉价下层升级反复吃掉研究资金。有限搜索仍可能漏掉更好的升级顺序，不能把本次路线当作所有构筑的最优证明。', '',
  '## 重置策略比较', '',
  '| 策略 | 实际观察小时 | 终止原因 | 升阶次数 | 归一次数 | 30 小时法力/秒 | 30 小时玄质库存 |', '|---|---:|---|---:|---:|---:|---:|',
  ...policySummary.map(p => `| ${p.policy} | ${p.hours.toFixed(2)} | ${p.termination} | ${p.ascensions} | ${p.unities} | ${p.commonManaRate ?? '—'} | ${p.commonAether ?? '—'} |`), '',
  'growth 围绕下一档成长筹资；peak 达到成长预算后等待收益速率下降；short 在最小收益可结算时就重置。除重置判断外使用相同构筑库、资源分配和决策时钟。', '',
  ...(policySummary.some(p => p.policy === 'short' && !p.ending) ? ['短周期的有界诊断停在反复清除玄质库存、长期不能完成第三章研究的阶段，未推断其完整通关时间；它不属于三类毕业验收样本。', ''] : []),
  '## 可复现数据', '',
  '`data/acceptance.json` 包含数值、源码哈希、等待与未采用机制；`growth.csv` 是五种货币的增长序列，`income.csv` 是三种连续收入，`resets.csv` 包含每次实际结算及恢复，`research.csv` 记录研修级数与玄质价格/产量，`pacing.csv` 记录购买、能力与实际配置。各 `.json.gz` 保留构筑事件、策略、购买和完整资源数据。', '',
  '有限合法构筑搜索不证明全局最优。极限策略的更短时间是允许的；经济模拟不能替代真人对绘图、配置与界面节奏的验证。', '',
]
writeFileSync(`${out}/calibration.md`, lines.join('\n'))
console.log(JSON.stringify({ hours: skilled.hours, checks: checks.map(c => [c.name, c.passed]), recovery: summary.recovery }, null, 2))
if (checks.some(c => c.passed !== true)) process.exitCode = 1
