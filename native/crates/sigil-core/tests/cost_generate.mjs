// From repository root: node native/crates/sigil-core/tests/cost_generate.mjs
import { createServer } from 'vite';
import Decimal from 'break_eternity.js';
import { writeFileSync } from 'node:fs';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const core = await server.ssrLoadModule('/src/core/economy/cost.ts');
  const encode = d => [d.sign, d.layer, d.mag].map(x => Number.isFinite(x) ? x : String(x));
  const curves = [
    { base: 0, linear: 0 }, { base: 3, linear: 0 },
    { base: 1, linear: Math.log10(2) },
    { base: 12, linear: .02 }, { base: .01, linear: .1 },
    { base: '1e500', linear: .4, quadratic: .02, slopes: [{ level: 10, add: .3 }] },
    { base: 10, linear: .03, quadratic: .003, slopes: [{ level: 8, add: .2 }, { level: 18, add: .4 }] },
    ...['1e400', '1e1000000', 'ee6', 'ee1000', 'eee20', '1e-400'].map(base => ({ base, linear: 2, quadratic: .02 })),
  ];
  const rows = [];
  for (const curve of curves) {
    const price = level => core.curveCost(curve, level);
    for (const level of [0, 1, 7, 8, 9, 10, 11, 17, 18, 19, 123, 1_000_000]) rows.push({ op: 'curve', curve, level, expected: encode(price(level)) });
    for (const start of [0, 13]) for (const count of [0, 1, 20, 750, 2048, 2049, 10000]) {
      const bill = core.sumCosts(price, start, count);
      rows.push({ op: 'sum', curve, start, count, expected: encode(bill) });
      for (const factor of [.99, 1, 1.01]) {
        const have = bill.mul(factor).toString();
        const result = core.affordableCount(price, start, new Decimal(have), count + 25);
        rows.push({ op: 'afford', curve, start, have, room: count + 25, k: result.k, expected: encode(result.cost) });
      }
    }
  }
  for (const curve of [curves[0], curves[1]]) {
    const price = level => core.curveCost(curve, level);
    const result = core.affordableCount(price, 0, new Decimal(30_000_000));
    rows.push({ op: 'afford', curve, start: 0, have: '30000000', room: null, k: result.k, expected: encode(result.cost) });
    rows.push({ op: 'sum', curve, start: 0, count: 1_000_000, expected: encode(core.sumCosts(price, 0, 1_000_000)) });
  }
  writeFileSync(new URL('cost_vectors.json', import.meta.url), JSON.stringify({ source: 'src/core/economy/cost.ts', runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, count: rows.length, rows }) + '\n');
  console.log(`Wrote ${rows.length} cost and purchasing vectors from actual TS core`);
} finally { await server.close(); }
