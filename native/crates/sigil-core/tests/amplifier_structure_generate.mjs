// node native/crates/sigil-core/tests/amplifier_structure_generate.mjs
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  for (const name of ['shapes', 'lines', 'curves', 'itri', 'sub']) await server.ssrLoadModule(`/src/content/primitives/${name}.ts`);
  const { buildFeaturesUncached } = await server.ssrLoadModule('/src/core/sigil/features.ts');
  const { boundaryIndex } = await server.ssrLoadModule('/src/core/geometry/entities.ts');
  const core = await server.ssrLoadModule('/src/core/sigil/amplifier-structure.ts');
  let seq = 1;
  const shape = (prim, p, extra = {}) => ({ id: `s${seq}`, seq: seq++, prim, p, ...extra });
  const circle = (x, y, r) => shape('circle', { cx: x, cy: y, r });
  const wheel = (n = 6, d = .55, r = .275, phase = 0, ports = false, center = { x: 0, y: 0 }) => Array.from({ length: n }, (_, i) => {
    const a = phase + i * Math.PI * 2 / n, c = circle(center.x + d * Math.cos(a), center.y + d * Math.sin(a), r);
    return [c, ...(ports ? [shape('ray', { x: center.x + (d + r) * Math.cos(a), y: center.y + (d + r) * Math.sin(a), a })] : [])];
  }).flat();
  const scenes = [];
  const add = (id, shapes, tol = .001, overrides = {}) => scenes.push({ id, shapes, tol, ...overrides });
  add('empty', []); add('twoCircles', wheel().slice(0, 2));
  for (const n of [3, 4, 5, 6, 7, 8, 10, 12]) add(`tangentWheel${n}`, wheel(n, .45, .45 * Math.sin(Math.PI / n)));
  add('wheel', wheel()); add('petals', wheel(6, .52, .38)); add('miniature', wheel(6, .055, .0275));
  add('incomplete', wheel().slice(1)); add('centralStack', Array.from({ length: 20 }, (_, i) => circle(0, 0, .1 + .04 * i)));
  add('innerOuterFrame', [...wheel(), circle(0, 0, .275), circle(0, 0, .825)]);
  add('wardTangent', wheel(6, 2 / 3, 1 / 3));
  add('localFramed', [...wheel(6, .22, .11, .2, false, { x: .35, y: 0 }), circle(.35, 0, .4)]);
  add('localUnframed', wheel(6, .22, .11, .2, false, { x: .35, y: 0 }));
  const duplicate = wheel(); add('duplicate', [...duplicate, circle(.55, 0, .275)]);
  add('guide', [...wheel(), shape('circle', { cx: .55, cy: 0, r: .1 }, { guide: true })]);
  add('intrudingCircle', [...wheel(), circle(.55, 0, .1)]);
  add('intrudingStroke', [...wheel(), shape('segment', { x1: -.7, y1: 0, x2: .7, y2: 0 })]);
  add('fillerParticipation', [...wheel(), ...Array.from({ length: 12 }, (_, i) => circle(0, 0, .025 + .012 * i))]);
  add('outlets', wheel(6, .55, .275, 0, true)); add('partialOutlets', wheel(6, .55, .275, 0, true).slice(0, -1));
  add('inwardOutlets', wheel(6, .55, .275, 0, true).map(s => s.prim === 'ray' ? { ...s, p: { ...s.p, a: s.p.a + Math.PI } } : s));
  for (const phase of [Math.PI / 6, Math.PI / 8, 0]) add(`twoLayers${phase}`, [...wheel(6, .28, .098), ...wheel(6, .66, .231, phase)]);
  add('wrongLayerRatio', [...wheel(6, .12, .042), ...wheel(6, .66, .231)]);
  add('wrongLayerShape', [...wheel(6, .28, .098), ...wheel(8, .66, .231)]);
  const arcs = [];
  for (const s of wheel()) { const { cx, cy, r } = s.p; for (const h of [r, -r]) arcs.push(shape('arc', { x1: cx - r, y1: cy, x2: cx + r, y2: cy, h })); }
  add('splitCircularPaths', arcs);
  for (const delta of [.0009999, .001, .0010001]) { const shapes = wheel(); shapes[0].p.r += delta; add(`radiusTolerance${delta}`, shapes); }
  for (const delta of [-1e-7, 0, 1e-7]) {
    const r = (Math.sqrt(3) / 2 + .001) / 2.04 + delta;
    add(`clearanceTolerance${delta}`, wheel(6, .5, r));
    const shapes = wheel(); shapes[0].p.cx = .55 * Math.cos(.001 / .55 + delta); shapes[0].p.cy = .55 * Math.sin(.001 / .55 + delta); add(`angularTolerance${delta}`, shapes);
  }
  for (const a of [0, .37, 2.1]) for (const sign of [-1, 1]) {
    const transform = (x, y) => ({ x: x * Math.cos(a) - sign * y * Math.sin(a), y: x * Math.sin(a) + sign * y * Math.cos(a) });
    const base = [...wheel(6, .28, .098, 0, true), ...wheel(6, .66, .231, Math.PI / 6)];
    add(`rotation${a}mirror${sign}`, base.map(s => {
      if (s.prim === 'circle') { const p = transform(s.p.cx, s.p.cy); return { ...s, p: { ...s.p, cx: p.x, cy: p.y } }; }
      const p = transform(s.p.x, s.p.y); return { ...s, p: { x: p.x, y: p.y, a: a + sign * s.p.a } };
    }));
  }
  const reverse = wheel(); add('reverseAndRename', reverse.reverse().map((s, i) => ({ ...s, id: `other:${i}` })));
  add('zeroPhysicalCosts', wheel(), .001, { zeroCosts: true });
  add('unequalAliasCost', [...wheel(), circle(.55, 0, .275), circle(0, 0, .1)], .001, { aliasCost: true });
  // atan2/step is exactly one ULP below .5. Math.round keeps the lower
  // integer, while floor(x + .5) would reject this inclusive alignment limit.
  add('halfPhaseRounding', [...wheel(7, .28, .098), ...wheel(7, .66, .231, .22439947525641377)], .14810365366923306);
  const rows = [];
  for (const scene of scenes) {
    const doc = { shapes: scene.shapes, nextSeq: seq };
    const f = buildFeaturesUncached(doc, { precision: .001 }, scene.tol);
    if (scene.zeroCosts) for (const s of f.shapes) { s.weight = 0; s.load = 0; }
    if (scene.aliasCost) { const last = f.shapes.at(-2); last.weight = 7; last.load = 11; }
    const index = boundaryIndex(f), expected = core.amplifierStructure(f);
    if (scene.id === 'halfPhaseRounding') {
      const [a, b] = expected.wheels, step = Math.PI / a.n, phase = (b.phase - a.phase) / step;
      const distance = Math.abs(phase - Math.round(phase)) * step * b.d;
      const legacy = Math.abs(phase - Math.floor(phase + .5)) * step * b.d;
      if (!(distance <= scene.tol && legacy > scene.tol && expected.proofs.align)) throw new Error('Half-phase regression must distinguish Math.round from floor(x+.5)');
    }
    const ctx = { tol: f.tol, active: f.active.map(({ id, family, geom, weight, load }) => ({ id, family, geom, weight, load })), aliases: Object.fromEntries(f.aliases), byIdCosts: Object.fromEntries([...f.byId].map(([id, s]) => [id, { weight: s.weight, load: s.load }])) };
    const shares = [];
    for (const law of ['wheel', 'petals', 'tangent', 'align', 'outlets']) for (const strength of [0, .2, .4, .6, .8, 1, 1.2]) { const proof = expected.proofs[law], coefficient = core.AMP_STRUCTURE[law]; shares.push({ law, strength, expected: proof ? { ampWeightShare: coefficient.weight * strength * proof.score, ampThroughputShare: coefficient.throughput * strength * proof.score } : null }); }
    rows.push({ id: scene.id, ctx, outlines: index.outlines, expected, shares });
  }
  const files = ['src/core/sigil/amplifier-structure.ts', 'src/content/rules/amplifier.ts', 'src/core/sigil/features.ts', 'src/core/geometry/entities.ts'];
  const fixture = { baseline: 'd1667bb6', sourceHashes: Object.fromEntries(files.map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')])), runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, count: rows.length, rows };
  writeFileSync(new URL('amplifier_structure_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
  console.log(`Wrote ${rows.length} complete amplifier-structure cases and ${rows.length * 35} research-strength shares`);
} finally { await server.close(); }
