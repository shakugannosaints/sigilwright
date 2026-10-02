/** Fresh-save full-game audit. No injected unlocks/resources, real Game.tick and purchases. */
import { createServer } from 'vite'
import { mkdirSync, writeFileSync, readFileSync, readdirSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { resolve } from 'node:path'
const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom',
  plugins: process.env.AUDIT_CACHE === '0' ? [] : [{ name: 'audit-exact-cluster-index', transform(code, id) {
    if (!id.replaceAll('\\', '/').endsWith('/src/core/geometry/intersect.ts')) return
    return code.replace(/export function clusterPoints(?:<T>)?\(/, 'export function clusterPointsOriginal(') +
      '\nexport { clusterPointsFast as clusterPoints } from "../../../tools/simulator/fast-cluster"\n'
  } }],
})
const name = process.argv[2] ?? 'expert180'
const dt = Number(process.env.AUDIT_DT ?? 5)
const hours = Number(process.env.AUDIT_H ?? 400)
const out = resolve(process.env.AUDIT_OUT ?? 'docs/reviews/2026-10-02/rebalance-sim')
mkdirSync(out, { recursive: true })
try {
  const sources = ['sim.ts', 'expert-policy.ts', 'extreme-designs.ts', 'sub-search.ts', 'fast-sub-cache.ts', 'fast-cluster.ts', 'pacing-target.ts', 'full-audit.mjs']
  const ruleSources = ['src/core', 'src/content'].flatMap(root => readdirSync(root, { recursive: true }).filter(p => /\.ts$/.test(p)).map(p => `${root}/${p.replaceAll('\\', '/')}`))
  const hashes = Object.fromEntries([...sources.map(p=>`tools/simulator/${p}`),...ruleSources].map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')]))
  const { runSim } = await server.ssrLoadModule('/tools/simulator/sim.ts')
  const { PACING_TARGET, pacingVerdict } = await server.ssrLoadModule('/tools/simulator/pacing-target.ts')
  const { EXPERT_BUILDERS, expertPolicy } = await server.ssrLoadModule('/tools/simulator/expert-policy.ts')
  const { EXTREME_BUILDERS } = await server.ssrLoadModule('/tools/simulator/extreme-designs.ts')
  const { subSearch } = await server.ssrLoadModule('/tools/simulator/sub-search.ts')
  const { serialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { installFastSubCache } = await server.ssrLoadModule('/tools/simulator/fast-sub-cache.ts')
  if (process.env.AUDIT_CACHE !== '0') installFastSubCache()
  const resets = []
  for (const method of ['ascend', 'unify']) {
    const original = Game.prototype[method]
    Game.prototype[method] = function (...args) {
      resets.push({ method, hours: this.state.life.playTime / 3600, ward: this.state.ward,
        runMana: this.state.run.manaTotal.toString(), curveP: this.bestCurveP(), curveFactor: this.crownCurveFactor(),
        gain: (method === 'ascend' ? this.ascendGain() : this.unityGain()).toString(),
        beforeCrowns: this.state.life.crownTotal.toString(), beforeSeals: this.state.life.sealTotal.toString() })
      return original.apply(this, args)
    }
  }
  const expert = !name.startsWith('legacy')
  const interval = Number(name.match(/\d+/)?.[0] ?? 180)
  const bank = name.includes('bank30') ? 0.3 : name.includes('bank3') ? 0.03 : 0.1
  const decideEvery = Number(process.env.AUDIT_DECIDE ?? 30)
  const evalEvery = Number(process.env.AUDIT_EVAL ?? 300)
  const opts = { peakAscend: name.includes('peakasc'), starFirst: name.includes('starfirst'), skipUpgrades: name.includes('noamp') ? ['u.ampT', 'u.dust'] : [], investTools: name.includes('invest'), firstAscTarget: Number(process.env.AUDIT_FIRST_ASC ?? 16), ascendCap: Number(process.env.AUDIT_ASC_CAP ?? 30), unityCap: Number(process.env.AUDIT_UNITY_CAP ?? 8), maxHours: hours, dt, decideEvery, evalEvery, stopAtEnding: true,
    ...(process.env.AUDIT_START ? { start: readFileSync(process.env.AUDIT_START, 'utf8') } : {}),
    expert, ...(expert ? { goalAware: !name.includes('fixed'), reforgeSeconds: name.includes('adaptive') ? undefined : interval, builders: name.includes('plain') ? [] : [...EXPERT_BUILDERS, ...(!name.includes('competent') && (name.startsWith('extreme') || name.startsWith('sub')) ? EXTREME_BUILDERS : [])],
      ...(name.startsWith('sub') ? { search: subSearch({ clones: !name.includes('noclone'), feedback: !name.includes('nofeedback') }) } : {}),
      onDecide: expertPolicy({ bank, amplifiers: !name.includes('noamp'), mixedSupply: !name.includes('plain'), allocate: name.includes('allocate') }),
      ascendRatio: name.includes('slowasc') ? 1 : 0.5, unityRatio: name.includes('fastunity') ? 0.1 : 0.35 } : {}) }
  let next = 0, lastWard = 0
  const stages = [], snapshots = []
  const started = Date.now()
  opts.onTick = g => {
    if (g.state.ward !== lastWard) {
      lastWard = g.state.ward
      const t = g.state.life.playTime / 3600
      stages.push({ ward: lastWard, hours: t, crowns: g.state.life.crownTotal.toString(), seals: g.state.life.sealTotal.toString() })
      writeFileSync(`${out}/${name}-ward${lastWard}.txt`, serialize(g.state))
      console.log(`${name} ward${lastWard} ${t.toFixed(3)}h wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
    }
    if (g.state.life.playTime >= next) {
      next = g.state.life.playTime + 3600
      const row = { hours: g.state.life.playTime / 3600, ward: g.state.ward, manaRate: g.rate('mana').toString(),
        runMana: g.state.run.manaTotal.toString(), dust: g.state.life.stardustTotal.toString(),
        crown: g.state.life.crownTotal.toString(), seal: g.state.life.sealTotal.toString(),
        upgrades: { ...g.state.upgrades }, reforges: g.state.life.reforges,
        ascensions: g.state.life.ascensions, unities: g.state.life.unities, album: g.state.album.length }
      snapshots.push(row)
      console.log(`${name} ${row.hours.toFixed(1)}h w${row.ward} mana/s=${row.manaRate} seal=${row.seal} album=${row.album} wall=${((Date.now() - started) / 1000).toFixed(1)}s`)
      writeFileSync(`${out}/${name}-progress.json`, JSON.stringify({ name, dt, decideEvery, evalEvery, peakAscend: opts.peakAscend, starFirst: opts.starFirst, ascendCap: opts.ascendCap, unityCap: opts.unityCap, skipUpgrades: opts.skipUpgrades, maxHours: hours, start: process.env.AUDIT_START ?? null, sourceHashes: hashes, stages, snapshots }, null, 2))
      writeFileSync(`${out}/${name}-checkpoint.txt`, serialize(g.state))
    }
  }
  const r = runSim(opts), g = r.game
  const cohort = name.includes('competent') ? 'competent' : expert ? 'extreme' : 'basic'
  const result = { name, cohort, pacingTarget: PACING_TARGET, pacingVerdict: pacingVerdict(g.state.life.playTime / 3600, Boolean(g.state.flags.ending), cohort), dt, decideEvery, evalEvery, maxHours: hours, peakAscend: opts.peakAscend, starFirst: opts.starFirst, ascendCap: opts.ascendCap, unityCap: opts.unityCap, skipUpgrades: opts.skipUpgrades, firstAscTarget: opts.firstAscTarget, investTools: opts.investTools, reforgeSeconds: opts.reforgeSeconds ?? null, start: process.env.AUDIT_START ?? null, sourceHashes: hashes, resets, method: 'Fresh Game unless start is specified; finite design pool and heuristic purchase/reset policy; no proof of global optimality.',
    ending: Boolean(g.state.flags.ending), hours: g.state.life.playTime / 3600, wallSeconds: (Date.now() - started) / 1000,
    stages, snapshots, events: r.events, samples: r.samples,
    final: { ward: g.state.ward, resources: g.state.res, upgrades: g.state.upgrades, stars: g.state.stars,
      album: g.state.album, life: g.state.life, research: g.state.research, rates: g.produce } }
  writeFileSync(`${out}/${name}.json`, JSON.stringify(result, null, 2))
  writeFileSync(`${out}/${name}-final.txt`, serialize(g.state))
  console.log(`DONE ${name} ending=${result.ending} ${result.hours.toFixed(3)}h wall=${result.wallSeconds.toFixed(1)}s`)
} finally { await server.close() }
