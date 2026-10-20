/** Explicit endgame fixture: current research caps on an earned post-graduation economy. */
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'

export async function endgameProfile(server, root) {
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts')
  const { deserialize } = await server.ssrLoadModule('/src/core/save/save.ts')
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts')
  const { PAINT_STARS, applyPaintStar } = await server.ssrLoadModule('/src/core/paint/stars.ts')
  const { BAL } = await server.ssrLoadModule('/src/content/economy/balance.ts')
  const source = 'docs/reviews/2026-10-17/planar-color-calibration/data/optimized-post-final.txt.gz'
  const bytes = readFileSync(`${root}/${source}`)
  const game = new Game(deserialize(gunzipSync(bytes).toString()))
  const research = R.research.all().filter(r => !r.disabled && !r.retired && r.branch !== 'ink')
  const previousResearch = new Set(game.state.research)
  game.state.research = [...new Set([...game.state.research, ...research.map(r => r.id)])]
  game.state.researchHistory = [...new Set([...game.state.researchHistory, ...game.state.research])]
  for (const r of research) game.state.researchLv[r.id] = r.levels ?? 1
  for (const r of R.rules.all()) game.state.rules[r.id] = 'mastered'
  const boundedUpgrades = {}
  for (const u of R.upgrades.all()) if (Number.isFinite(u.max) && u.visible(game.state)) {
    const cap = Math.min(u.max, u.levelCap?.(game.state) ?? Infinity)
    if (cap > (game.state.upgrades[u.id] ?? 0)) {
      boundedUpgrades[u.id] = { before: game.state.upgrades[u.id] ?? 0, after: cap }
      game.state.upgrades[u.id] = cap
    }
  }
  // Keep the actual paid unbounded levels, prestige history and non-paint stars.
  // Current maximum paint rights matter for the separate coating sensitivity.
  for (const star of PAINT_STARS) applyPaintStar(game.state, star.id)
  game.invalidate()
  const context = game.ctx()
  for (const r of research) assert.equal(game.state.researchLv[r.id], r.levels ?? 1)
  const summary = {
    source, sourceSha256: createHash('sha256').update(bytes).digest('hex'),
    basis: 'Earned post-graduation optimized checkpoint, migrated by current deserialize. All current ordinary-world research and visible bounded upgrades set to registered caps, respecting legacy levelCap; all current paint stars enabled. Paid unbounded upgrades and reset history retained. Synthetic research-complete comparison, not a new paid playthrough. Ink-world research belongs to a separate mode.',
    researchCount: research.length, addedResearch: research.filter(r => !previousResearch.has(r.id)).map(r => r.id),
    researchLevels: Object.fromEntries(research.map(r => [r.id, r.levels ?? 1])),
    upgrades: game.state.upgrades, boundedUpgrades, paintStars: PAINT_STARS.length,
    capacity: context.capacity, precision: context.precision, symCap: context.symCap,
    junctionCap: context.junctionCap, wardTier: context.wardTier, inscription: context.ins,
    tuning: Object.fromEntries([
      ['amp.k', .3], ['amp.T', 2], ['ld.anchor.mul', BAL.rules.anchor.base], ['gl.rotation.k', BAL.rules.rotation.base],
      ['gl.junction.per', .015], ['gl.lead.amp', .5], ['gl.lead.gen', .04],
    ].map(([k, fallback]) => [k, context.tune(k, fallback)])),
    stats: Object.fromEntries(['output.mul', 'ampT.mul', 'amp.chain', 'amp.efficiency', 'amp.fullDepth', 'amp.follow', 'fire.mul', 'k']
      .map(k => [k, game.stats.getD(k).toString()])),
  }
  return { game, context, summary }
}
