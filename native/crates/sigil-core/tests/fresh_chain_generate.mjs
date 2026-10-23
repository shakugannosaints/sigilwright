// From repository root: node native/crates/sigil-core/tests/fresh_chain_generate.mjs
// Actual fresh Game -> analyzeDoc -> sigil/fire link -> condenser -> settlement.
import { createServer } from 'vite';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../../', import.meta.url));
const server = await createServer({ root, configFile: false, optimizeDeps: { noDiscovery: true, include: [] },
  server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  await server.ssrLoadModule('/src/content/index.ts');
  const { Game } = await server.ssrLoadModule('/src/core/economy/game.ts');
  const radii = [.01, .05, .119999998, .119999999, .1199999995, .12, .120000001, .3, .6, .999, 1];
  const rotations = [-2 * Math.PI, -Math.PI, -.79, 0, .13, .79, Math.PI / 2, Math.PI, 2 * Math.PI];
  const rows = [];
  for (const R of radii) for (const rot of rotations) for (const guide of [false, true]) {
    const doc = { nextSeq: 2, shapes: [{ id: 's1', seq: 1, prim: 'tri', p: { cx: 0, cy: 0, R, rot }, ...(guide ? { guide: true } : {}) }] };
    const g = new Game();
    g.state.designs = { d1: { id: 'd1', name: '原生单链对照', doc, rev: 1, history: [], created: 0, updated: 0 } };
    g.state.designOrder = ['d1'];
    g.state.blueprint = { nodes: [{ id: 'n1', type: 'condenser', x: 0, y: 0 },
      { id: 'n2', type: 'sigil', design: 'd1', x: 1, y: 0 }],
      links: [{ id: 'l1', from: 'n2', fromPort: 'fire', to: 'n1', toPort: 'in' }] };
    const analysis = g.analyzeDoc(doc);
    const seconds = [0, .1, .5, 1, 10, 60, 600, 1e6][rows.length % 8];
    const manaRate = g.rate('mana').toString();
    g.settleAtCurrentRates(seconds);
    rows.push({ label: `R=${R} rot=${rot} guide=${guide}`, doc, seconds, expected: {
      active: analysis.shapesActive === 1,
      geometric_fire: analysis.output.fire,
      geometric_total: analysis.total,
      global_multiplier: analysis.factors.global,
      mana_per_second: manaRate,
      mana_gain: g.state.res.mana.toString(),
      eta: analysis.eta,
      capacity: g.stats.get('capacity'), precision: g.precision(),
    } });
  }
  const sources = ['src/content/rules/cores.ts', 'src/content/rules/structure.ts', 'src/content/rules/global.ts', 'src/core/sigil/features.ts',
    'src/core/sigil/analyze.ts', 'src/content/economy/nodes.ts', 'src/content/economy/resources.ts', 'src/core/economy/game.ts'];
  const result = { oracle: 'actual repository fresh Game with one triangle and condenser',
    source_commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    source_sha256: Object.fromEntries(sources.map(path => [path, createHash('sha256').update(readFileSync(new URL('../../../../' + path, import.meta.url))).digest('hex')])),
    settlement: 'Game.settleAtCurrentRates: fixed fresh rates, no automatic purchases', rows };
  writeFileSync(new URL('fresh_chain_vectors.json', import.meta.url), JSON.stringify(result) + '\n');
  console.log(`Wrote ${rows.length} fresh Game production-chain vectors`);
} finally { await server.close(); }
