// From repository root: node native/crates/sigil-core/tests/graph_generate.mjs
// Oracle loads the actual TS core through Vite SSR, including runtime Symbol depths.
import { createServer } from 'vite';
import Decimal from 'break_eternity.js';
import { writeFileSync } from 'node:fs';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
try {
  const g = await server.ssrLoadModule('/src/core/graph/types.ts');
  const routing = await server.ssrLoadModule('/src/core/graph/solve.ts');
  const { ELEMENTS } = await server.ssrLoadModule('/src/core/sigil/types.ts');
  const amount = x => typeof x === 'string' ? new Decimal(x) : x;
  const channels = spec => Object.assign(g.zeroFlow(), Object.fromEntries(Object.entries(spec).map(([k, v]) => [k, amount(v)])));
  const flow = spec => g.layeredFlow(new Map(spec.map(([depth, values]) => [depth, channels(values)])));
  const atom = value => typeof value === 'number' ? { small: value } : { layered: [value.sign, value.layer, value.mag].map(x => Number.isFinite(x) ? x : String(x)) };
  const encodeChannels = values => ELEMENTS.map(e => atom(values[e]));
  const encode = value => ({ channels: encodeChannels(value), layers: [...g.flowDepths(value)].map(([n, f]) => [n, encodeChannels(f)]) });
  const inputs = [
    [[0, {}]], [[0, { fire: 10, water: 20, steam: 3 }]],
    [[0, { fire: 100 }], [3, { fire: 100 }]],
    [[2, { fire: 30 }], [0, { water: 10 }]],
    [[4, { fire: 200 }]], [[0, { fire: '1e400', water: 3 }], [3, { fire: '1e400', water: '1e-400' }]],
    [[1, { fire: 'ee20', water: '1e-1000' }]],
    [[3, { fire: 10, earth: 12 }], [0, { water: 25 }], [1, { fire: 7, earth: 6, water: 3 }]],
    [[0, { fire: 0, water: 0 }], [4, { fire: 0 }]],
    [[7, { fire: 1e-300, water: 1e-300 }]],
  ];
  let seed = 0xF10A;
  const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
  for (let i = 0; i < 48; i++) {
    const spec = [];
    for (let depth = 0; depth < 5; depth++) {
      if (random() < .3) continue;
      const values = {};
      for (const e of ['fire', 'water', 'earth', 'wind', 'steam']) {
        if (random() < .3) continue;
        values[e] = random() < .2 ? `1e${(random() * 2000 - 1000).toFixed(4)}` : Math.floor(random() * 200);
      }
      spec.push([depth, values]);
    }
    inputs.push(spec);
  }
  const rows = [];
  for (const input of inputs) {
    const f = flow(input);
    rows.push({ op: 'identity', input, expected: encode(f) });
    rows.push({ op: 'add', input, other: inputs[3], expected: encode(g.addFlow(f, flow(inputs[3]))) });
    for (const scale of [.4, '1e-400', '1e1000']) rows.push({ op: 'scale', input, scale, expected: encode(g.scaleFlow(f, amount(scale))) });
    for (const element of ['fire', 'water', 'aether']) rows.push({ op: 'pick', input, element, expected: encode(g.elementFlow(f, element)) });
    for (const multiplier of [2, '1e1000']) rows.push({ op: 'fuse', input, multiplier, expected: encode(g.fuseFlow(f, 'fire', 'water', 'steam', new Decimal(multiplier))) });
    const ingredients = [{ element: 'fire', amount: 2 }, { element: 'water', amount: 3 }, { element: 'earth', amount: 1 }];
    rows.push({ op: 'recipe', input, ingredients, expected: encode(g.fuseRecipeFlow(f, ingredients, 'fireEarthWater', new Decimal(3))) });
    for (const limit of [0, 1, 4, 16]) {
      const attenuation = { efficiency: .5, fullDepth: 3 };
      const result = g.amplifyFlow(f, limit, eligible => g.addFlow(g.scaleFlow(eligible, 3), channels({ fire: 40 })), attenuation);
      rows.push({ op: 'amplify', input, limit, attenuation, expected: encode(result.flow), eligible: encodeChannels(result.eligible), blocked: encodeChannels(result.blocked), depth: result.depth });
    }
  }
  const routes = [];
  for (const edges of [[], [['a', 'b'], ['b', 'c']], [['a', 'b'], ['b', 'a'], ['b', 'c']], [['a', 'c'], ['b', 'c'], ['c', 'd'], ['missing', 'b']], [['a', 'b'], ['a', 'b']], [['a', 'a']]]) {
    const bp = { nodes: ['d', 'c', 'b', 'a', 'e'].map(id => ({ id, type: 'test', x: 0, y: 0 })), links: edges.map(([from, to], i) => ({ id: `l${i}`, from, to, fromPort: 'out', toPort: 'in' })) };
    const cycles = [];
    for (const from of ['a', 'b', 'c', 'missing']) for (const to of ['a', 'b', 'd', 'missing']) cycles.push({ from, to, result: routing.wouldCycle(bp, from, to) });
    routes.push({ bp, order: routing.topoOrder(bp).map(n => n.id), cycles });
  }
  const fixture = { source: 'src/core/graph/types.ts + solve.ts', runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, elements: ELEMENTS, count: rows.length, rows, routes };
  writeFileSync(new URL('graph_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
  console.log(`Wrote ${rows.length} flow vectors and ${routes.length} routing cases from actual TS core`);
} finally { await server.close(); }
