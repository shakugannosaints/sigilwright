/** Analytic chapter forecast from paid growth and actual recognition intervals. No campaign replay. */
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import Decimal from 'break_eternity.js'
import { cadenceObservation } from './v3-cadence-audit.mjs'
import { interfaceWorkload } from './v3-interface-workload.mjs'

const mean = values => values.reduce((sum, v) => sum + v, 0) / values.length

export function growthChainProjection(source, prices, graduation, config) {
  const observation = cadenceObservation(source), run = observation.run
  const chapter = run.chapters.find(c => c.ward === 6)
  if (!chapter || graduation.ward !== 6 || Math.abs(graduation.hours - run.hours) > 1e-8)
    throw Error('Checkpoint and actual chapter observation must match')
  if (graduation.endingAlreadyEarned) throw Error('Chapter already ended; use the actual completion result')
  const levels = config.researchLevels, count = config.workCount, stages = config.stageCount
  const perLevel = Math.pow(config.researchEffect, config.researchEffectSteps / levels)
  const last = source.snapshots.at(-1), knownLevels = last.researchLevels ?? {}
  const paid = (source.purchases ?? []).filter(p => p.ward === 6 && /^r\.album\./.test(p.id))
  let completedLevels = 0, knownRemainingPriceLevels = 0
  for (let slot = 0; slot < count; slot++) for (let stage = 1; stage <= stages; stage++) {
    const id = `r.album.${slot}.${stage}`, level = knownLevels[id] ?? 0
    if (!Number.isInteger(level) || level < 0 || level > levels) throw Error(`Invalid paid level: ${id}`)
    completedLevels += level
    knownRemainingPriceLevels += (prices[id] ?? []).slice(level, levels).filter(Boolean).length
  }
  for (const p of paid) {
    const quote = prices[p.id]?.[p.level - 1]
    if (!quote || Object.keys(quote).length !== Object.keys(p.cost).length || Object.entries(p.cost)
      .some(([currency, amount]) => !new Decimal(amount).eq(quote[currency])))
      throw Error(`Paid bill differs from observation: ${p.id}:${p.level}`)
  }
  const awards = (source.capabilities ?? []).filter(c => c.ward === 6 && c.kind === 'certified-work')
  let previous = chapter.hours * 3600, previousCount = 0
  const intervals = awards.map(c => {
    const awarded = c.album.reduce((n, [, stage]) => n + stage, 0), gained = awarded - previousCount
    if (gained !== 1 || c.t <= previous) throw Error('Expected distinct chronological recognition stages')
    const row = { fromHours: previous / 3600, toHours: c.t / 3600, hours: (c.t - previous) / 3600,
      recognition: awarded, nominalHours: levels * config.growthSeconds / 3600 }
    previous = c.t; previousCount = awarded; return row
  })
  if (intervals.length !== graduation.recognitions || intervals.length < 7) throw Error('Insufficient matching actual recognition history')
  const split = 5, fittedHours = mean(intervals.slice(0, split).map(c => c.hours))
  const holdout = intervals.slice(split).map(c => ({ ...c, predictedHours: fittedHours,
    relativeError: Math.abs(c.hours - fittedHours) / c.hours }))
  const holdoutActual = holdout.reduce((n, c) => n + c.hours, 0)
  const backtest = { boundary: 'First five recognitions fit the effective funding fraction; later actual recognitions are held out. This checks this chapter prefix, not a future simulation or fine/coarse integration agreement.',
    fittedRecognitions: split, heldOutRecognitions: holdout.length, fittedHoursPerRecognition: fittedHours,
    aggregateRelativeError: Math.abs(fittedHours * holdout.length - holdoutActual) / holdoutActual,
    maximumIntervalRelativeError: Math.max(...holdout.map(c => c.relativeError)), rows: holdout }
  const remainingLevels = count * stages * levels - completedLevels
  const remainingRecognitions = count * stages - graduation.recognitions
  const recent = intervals.slice(-3).map(c => c.hours / levels)
  const assumedHoursPerLevel = mean(recent)
  const scenario = hoursPerLevel => ({ hoursPerLevel, remainingHours: remainingLevels * hoursPerLevel,
    completionHours: run.hours + remainingLevels * hoursPerLevel,
    chapterHours: run.hours - chapter.hours + remainingLevels * hoursPerLevel })
  const base = scenario(assumedHoursPerLevel)
  const lower = scenario(Math.min(...intervals.map(c => c.hours / levels)))
  const nominal = scenario(config.growthSeconds / 3600)
  const nextWork = graduation.works.find(work => !work.graduated)
  const nextResearch = nextWork?.pendingResearch[0]
  const nextRecognition = nextResearch ? { research: nextResearch.id,
    remainingResearchLevels: levels - nextResearch.level,
    hours: run.hours + (levels - nextResearch.level) * assumedHoursPerLevel } : null
  const viRun = { ...run, freshSave: false, chapters: [chapter] }
  for (const key of ['purchases', 'configurations', 'capabilities', 'resets'])
    viRun[key] = (run[key] ?? []).filter(row => row.t >= chapter.hours * 3600 && row.t <= run.hours * 3600)
  const workload = interfaceWorkload(viRun, config.starSkies)
  const chapterWork = workload.chapters[0]
  return { kind: 'partial-analytic-forecast', cohort: 'skilled', endingVerified: false,
    boundary: 'Existing skilled construction catalogue. Direct reward factors and nominal funding are exact rule calculations; the completion forecast uses backtested effective funding intervals. Missing future bills and new policy events are not treated as observed.',
    actual: { checkpointHours: run.hours, chapterEntryHours: chapter.hours, chapterHours: run.hours - chapter.hours,
      recognitions: graduation.recognitions, graduatedWorks: graduation.graduatedWorks,
      completedLevels, paidPurchaseRecords: paid.length, billsMatched: true },
    chain: { totalLevels: count * stages * levels, remainingLevels, remainingRecognitions, knownRemainingPriceLevels,
      unobservedFuturePriceLevels: remainingLevels - knownRemainingPriceLevels,
      perLevelDirectMultiplier: perLevel,
      perCompletedResearchDirectMultiplier: Math.pow(perLevel, levels),
      perResearchAndRecognition: { output: Math.pow(perLevel, levels) * config.stageOutput,
        aether: Math.pow(perLevel, levels) * config.stageAether, seals: Math.pow(perLevel, levels) * config.stageSeal },
      remainingDirectMultipliers: { output: new Decimal(perLevel).pow(remainingLevels).mul(Decimal.pow(config.stageOutput, remainingRecognitions)).toString(),
        aether: new Decimal(perLevel).pow(remainingLevels).mul(Decimal.pow(config.stageAether, remainingRecognitions)).toString(),
        seals: new Decimal(perLevel).pow(remainingLevels).mul(Decimal.pow(config.stageSeal, remainingRecognitions)).toString() },
      excludesFromDirectFactors: ['Further ordinary/crown/permanent purchases', 'Changes in geometric quality and amplification saturation', 'Album log-quality multiplier'] },
    formula: { sharedChainFunding: 'sum(max(0, cost[currency] - stock[currency]) / purePhaseIncome[currency])',
      amplifierDelivery: 'nextFlow = flow + (gain - 1) * min(flow, throughput)',
      nominalBillPerCurrency: 'purePhaseIncome * growthSeconds / numberOfRequiredCurrencies',
      nominalSecondsPerResearchLevel: config.growthSeconds, nominalFullChapterHours: count * stages * levels * config.growthSeconds / 3600,
      note: 'The seven-minute demand is an offline price design scale. It is neither an in-game time gate nor a guaranteed future waiting interval. Income growth, inventory and auxiliary investments explain deviations.' },
    backtest, forecast: { method: 'Recent three completed recognitions, normalized by internal levels, then summed over unpaid levels.',
      point: base, nextRecognition, scenarios: { fastestObservedPrefix: lower, nominalPriceScale: nominal },
      envelopeIsHardBound: false, backtestWithinTenPercent: backtest.maximumIntervalRelativeError <= .1,
      independentGeometry: graduation.candidateGeometry ?? null },
    operations: { observed: chapterWork, fiveMinutePeak: workload.windows.fiveMinutes.maximum,
      fiveMinuteMedian: workload.windows.fiveMinutes.median, fiveMinuteP95: workload.windows.fiveMinutes.p95,
      remainingResearchDirectionsIncludingCurrent: remainingRecognitions, remainingSubmissions: remainingRecognitions,
      repeatedInternalLevelsRequireManualPurchases: !graduation.candidateGeometry?.researchQueue?.enabled,
      projectedRemainingDecisionGroups: Math.round(chapterWork.groupsPerHour * base.remainingHours),
      projectedChapterDecisionGroups: Math.round(chapterWork.groupsPerHour * base.chapterHours),
      boundary: 'Existing interface grouping applied to observed decisions; continuation uses the same average policy load. These are decisions, not clicks or drawing minutes. Future bursts are not inferred from an average.' },
    intervals, assumptions: [
      'Use the existing skilled construction family; no additional extreme search.',
      'Continue the observed investment, restoration and resource allocation policy.',
      'Future research bills retain comparable fixed growth-demand scaling.',
      'Existing saved candidates qualify geometrically; required research and awards still need payment and submission.',
      'No new stalls from unobserved future prices or future policy decisions. Full fixed-price acceptance remains separate.',
    ] }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [input, priceInput, graduationInput, output] = process.argv.slice(2)
  if (!input || !priceInput || !graduationInput || !output) throw Error('v3-growth-chain.mjs <progress.json[.gz]> <prices.json[.gz]> <graduation.json> <output.json>')
  const reads = path => { const raw = readFileSync(path), plain = path.endsWith('.gz') ? gunzipSync(raw) : raw
    return { data: JSON.parse(plain), path: resolve(path), sha256: createHash('sha256').update(plain).digest('hex') } }
  const inputs = [input, priceInput, graduationInput].map(reads)
  const { simulationLoader } = await import('../simulator/loader.mjs')
  const server = await simulationLoader()
  try {
    await server.ssrLoadModule('/src/content/index.ts')
    const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
    const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
    const { PACING_TARGET } = await server.ssrLoadModule('/tools/simulator/pacing-target.ts')
    const a = BAL.ch6.album
    const config = { workCount: a.ending, stageCount: a.stageRatios.length, researchLevels: a.researchLevels,
      researchEffect: a.researchEffect, researchEffectSteps: a.researchEffectSteps,
      stageOutput: a.stageOutput, stageAether: a.stageAether, stageSeal: a.stageSeal,
      growthSeconds: PACING_TARGET.growthSeconds[5], starSkies: Object.fromEntries(R.stars.all().map(s => [s.id, s.sky ?? 'I'])) }
    const result = growthChainProjection(...inputs.map(i => i.data), config)
    result.inputs = inputs.map(({ data, ...identity }) => identity)
    result.config = config
    result.sourceHashes = Object.fromEntries(['src/content/economy/chapter6.ts', 'src/content/economy/balance.ts',
      'tools/simulator/pacing-target.ts', 'tools/audits/v3-growth-chain.mjs', 'tools/audits/v3-graduation-progress.mjs']
      .map(path => [path, createHash('sha256').update(readFileSync(path)).digest('hex')]))
    writeFileSync(output, JSON.stringify(result, null, 2))
    console.log(JSON.stringify({ actual: result.actual, chain: result.chain, backtest: result.backtest,
      forecast: result.forecast.point, scenarios: result.forecast.scenarios, operations: result.operations }, null, 2))
  } finally { await server.close() }
}
