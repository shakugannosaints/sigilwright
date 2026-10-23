// From repository root: node native/crates/sigil-core/tests/export_geometry_oracle.mjs
// Executes the actual TypeScript primitive and construction definitions via Vite.
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const root = fileURLToPath(new URL('../../../../', import.meta.url));
const sourceFiles = ['src/content/primitives/shapes.ts', 'src/content/primitives/lines.ts',
  'src/content/primitives/curves.ts', 'src/content/primitives/itri.ts', 'src/content/primitives/sub.ts',
  'src/content/constructs/index.ts', 'src/core/math/vec.ts', 'src/core/sigil/xf.ts'];
const server = await createServer({ root, configFile: false, appType: 'custom',
  optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false } });
try {
  for (const source of sourceFiles.slice(0, 6)) await server.ssrLoadModule('/' + source);
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts');
  const primitiveRows = [];
  const bindingRows = [];
  let seq = 1;
  const shape = (prim, p) => ({ id: `s${seq}`, seq: seq++, prim, p });
  const add = (label, s) => {
    const g = R.primitives.must(s.prim).geom(s.p);
    primitiveRows.push({ label, shape: s, expected: {
      family: g.family, curves: g.curves, vertices: g.vertices, anchor_points: g.anchorPoints,
      center: g.center ?? null, radius: g.radius ?? null, sides: g.sides ?? null,
      size: g.size, extent: g.extent, star_inner: g.star?.inner ?? null,
      arc:g.arc ?? null, curve:g.curve ?? null, star:g.star ?? null, snaps:g.snaps,
    } });
    return s;
  };
  const c = { cx: 0.13, cy: -0.21 };
  const centered = { ...c, R: 0.63, rot: 0.37 };
  const bases = [
    add('circle', shape('circle', { ...c, r: 0.72 })),
    add('sub', shape('sub', { ...c, r: 0.52, rot: -0.24, did: 4 })),
    ...['tri', 'square', 'pent', 'hex'].map(prim => add(prim, shape(prim, { ...centered }))),
    add('itri', shape('itri', { ax: -0.13, ay: 0.29, rot: -0.8, h: 0.61, w: 0.27 })),
    add('segment', shape('segment', { x1: -0.7, y1: 0.3, x2: 0.5, y2: -0.6 })),
    add('ray', shape('ray', { x: -0.2, y: 0.4, a: 1.27 })),
    add('arc', shape('arc', { x1: -0.4, y1: 0.3, x2: 0.5, y2: -0.3, h: -0.27 })),
    add('star', shape('star', { ...centered, n: 7, k: 3 })),
    add('rose', shape('rose', { ...centered, n: 6 })),
    add('cycloid', shape('cycloid', { ...centered, n: 5 })),
    add('spiral', shape('spiral', { ...centered, q: 6, w: 1 })),
  ];
  for (const n of [3, 4, 5, 6, 8, 10, 12]) {
    add(`rose n=${n}`, shape('rose', { ...centered, n }));
    add(`cycloid n=${n}`, shape('cycloid', { ...centered, n }));
  }
  for (const [n, k] of [[5, 2], [7, 2], [7, 3], [8, 3]]) add(`star ${n}/${k}`, shape('star', { ...centered, n, k }));
  for (const q of [2, 6, 12]) for (const w of [1, -1]) add(`spiral ${q} ${w}`, shape('spiral', { ...centered, q, w }));
  for (const h of [0, 1e-14, -1e-14, 1e-10, -1e-10, 0.1, -0.1, 0.5, -0.5, 3, -3, 1e8, -1e8]) {
    add(`arc h=${h}`, shape('arc', { x1: -0.5, y1: 0, x2: 0.5, y2: 0, h }));
  }
  add('arc zero chord', shape('arc', { x1: 0.2, y1: -0.3, x2: 0.2, y2: -0.3, h: 0.4 }));
  const bind = (src, construct, args, target = src.prim) => {
    const derived = R.constructs.must(construct).derive(src, args, target);
    derived.p = R.primitives.must(derived.prim).normalize?.(derived.p) ?? derived.p;
    const bound = { id: `s${seq}`, seq: seq++, prim: target, p: { futureParameter: 3 }, bind: { construct, source: src.id, args } };
    bindingRows.push({ label: `${construct} ${src.prim}`, doc: { shapes: [src, bound], nextSeq: seq },
      expected: { ...bound, ...derived } });
  };
  for (const src of bases) {
    bind(src, 'rotate', { angle: 0.79, px: 0.2, py: -0.3 });
    bind(src, 'mirror', { axis: 0.62 });
  }
  for (const src of bases.filter(s => ['tri', 'square', 'pent', 'hex', 'star', 'itri'].includes(s.prim))) {
    bind(src, 'incircle', {}, 'circle');
    bind(src, 'circumcircle', {}, 'circle');
  }
  bind(bases[0], 'ring', { f: 1.2 }, 'circle');
  bind(bases[2], 'ring', { f: 1.3 }, 'circle');
  bind(bases[0], 'inscribe', { rot: 0.8 }, 'tri');
  bind(bases[0], 'orbit', { phase: 0.3, i: 2, n: 6 }, 'circle');
  bind(shape('itri', { ax: 0, ay: 0, rot: 0.2, h: .001, w: .002 }), 'rotate', { angle: .4 }, 'itri');
  const fixture = {
    oracle: 'repository TypeScript primitive definitions',
    source_commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
    source_sha256: Object.fromEntries(sourceFiles.map(path => [path, createHash('sha256').update(readFileSync(new URL('../../../../' + path, import.meta.url))).digest('hex')])),
    primitives: primitiveRows, bindings: bindingRows,
  };
  writeFileSync(new URL('geometry_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
  console.log(`Wrote ${primitiveRows.length} primitive and ${bindingRows.length} construction oracle vectors`);
} finally { await server.close(); }
