// node native/crates/sigil-core/tests/ley_generate.mjs (repository root)
// Oracle uses actual content registration and the real current TypeScript core.
import { createServer } from 'vite';
import { writeFileSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true, include: [] }, server: { middlewareMode: true }, appType: 'custom' });
try {
  await server.ssrLoadModule('/src/content/index.ts');
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts');
  const core = await server.ssrLoadModule('/src/core/ley/ley.ts');
  const geo = await server.ssrLoadModule('/src/core/ley/geometry.ts');
  const support = await server.ssrLoadModule('/src/core/ley/support.ts');
  const incidence = await server.ssrLoadModule('/src/core/ley/incidence.ts');
  const { SPELLCRAFT_EXAMPLES } = await server.ssrLoadModule('/src/content/ley/spellcraft-examples.ts');
  const encode = value => JSON.parse(JSON.stringify(value, (_k, v) => v instanceof Map ? Object.fromEntries(v) : v));
  const point = (id, x, y = 0, gen = true) => ({ id, x, y, gen });
  const line = (id, a, b, kind) => ({ id, a: { x: a.x, y: a.y }, b: { x: b.x, y: b.y }, ...(kind ? { kind } : {}) });
  const scenes = [{ id: 'empty', points: [], lines: [] }];
  for (const n of [2, 3, 4, 8]) {
    const points = Array.from({ length: n }, (_, i) => point(`p${i}`, -.7 + i * 1.4 / (n - 1)));
    scenes.push({ id: `collinear${n}`, points, lines: [line('old', points[0], points.at(-1))] });
  }
  scenes.push({ id: 'ratio2', points: [point('a', -.6), point('b', -.2), point('c', .6)], lines: [line('ratio', { x: -.8, y: 0 }, { x: .8, y: 0 })] });
  const phi = (1 + Math.sqrt(5)) / 2;
  scenes.push({ id: 'ratioPhi', points: [point('a', -.6), point('b', -.2), point('c', -.2 + .4 * phi)], lines: [line('ratio', { x: -.8, y: 0 }, { x: .8, y: 0 })] });
  const collinear = scenes.find(s => s.id === 'collinear3');
  scenes.push({ id: 'retrace', points: collinear.points, lines: [line('old', point('', -.8), point('', .8)), line('finite', point('', -1), point('', 1), 'segment'), line('left', point('', -.9), point('', .1), 'segment'), line('right', point('', -.1), point('', .9), 'segment')] });
  for (const offset of [0, 0.0000009, 0.0000011, .0575, .114999, .115, .115001]) scenes.push({ id: `occupancy${offset}`, points: [point('a', 0), point('alias', offset), point('b', -.4), point('c', .4)], lines: [line('h', point('', -.8), point('', .8))] });
  for (const tolerance of [.002999, .003, .003001]) scenes.push({ id: `membership${tolerance}`, points: [point('a', -.4), point('b', 0, tolerance), point('c', .4)], lines: [line('h', point('', -.8), point('', .8))] });
  const grid = Array.from({ length: 9 }, (_, i) => point(`p${i}`, (i % 3 - 1) * .4, (Math.floor(i / 3) - 1) * .4));
  const gridPairs = [[0, 2], [3, 5], [6, 8], [0, 6], [1, 7], [2, 8], [0, 8], [2, 6]];
  scenes.push({ id: 'grid', points: grid, lines: gridPairs.map(([a, b], i) => line(`l${i}`, grid[a], grid[b])) });
  scenes.push({ id: 'gridAliasIsolated', points: [...grid, { ...grid[0], id: 'copy' }, point('isolated', .8, .13)], lines: scenes.at(-1).lines });
  scenes.push({ id: 'gridMissingTrack', points: grid, lines: scenes.at(-1).lines.slice(0, -1) });
  // Four physical lines determine a complete quadrilateral witness.
  const quadLines = [line('q0', point('', -.8, -.3), point('', .7, .4)), line('q1', point('', -.7, .4), point('', .8, -.2)), line('q2', point('', -.5, -.7), point('', .2, .8)), line('q3', point('', .55, -.7), point('', -.1, .8))];
  const quadPoints = []; for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const p = core.lineCross(quadLines[a], quadLines[b]); quadPoints.push(point(`p${quadPoints.length}`, p.x, p.y)); }
  scenes.push({ id: 'quad', points: quadPoints, lines: quadLines });
  // Pappus' two base lines and three cross intersections.
  const pa = [point('p0', -.7, -.4), point('p1', -.2, -.4), point('p2', .6, -.4), point('p3', -.55, .4), point('p4', .1, .4), point('p5', .7, .4)];
  for (const [a, b, c, d] of [[1, 5, 2, 4], [0, 5, 2, 3], [0, 4, 1, 3]]) { const p = core.lineCross(line('', pa[a], pa[b]), line('', pa[c], pa[d])); pa.push(point(`p${pa.length}`, p.x, p.y)); }
  const pappusPattern = R.leyNamed.must('pappus').pattern;
  scenes.push({ id: 'pappus', points: pa, lines: pappusPattern.memberships.map((members, i) => line(`p${i}`, pa[members[0]], pa[members[1]])) });
  // Perspective triangles with nonconstant radial scales yield Desargues' axis.
  const da = [point('p0', 0, 0), point('p1', -.4, -.3), point('p2', .25, -.35), point('p3', .1, .4), point('p4', -.68, -.51), point('p5', .5, -.7), point('p6', .13, .52)];
  for (const [a, b, c, d] of [[1, 2, 4, 5], [2, 3, 5, 6], [1, 3, 4, 6]]) { const p = core.lineCross(line('', da[a], da[b]), line('', da[c], da[d])); da.push(point(`p${da.length}`, p.x, p.y)); }
  const dscale = Math.max(...da.map(p => Math.hypot(p.x, p.y))) / .8;
  for (const p of da) { p.x /= dscale; p.y /= dscale; }
  const desarguesPattern = R.leyNamed.must('desargues').pattern;
  scenes.push({ id: 'desargues', points: da, lines: desarguesPattern.memberships.map((members, i) => line(`d${i}`, da[members[0]], da[members[1]])) });
  for (const example of SPELLCRAFT_EXAMPLES) scenes.push({ id: example.id, points: example.points, lines: example.strokes });
  const focus = point('o', 0), seamPoints = [focus, point('a', .5 * Math.cos(-.6), .5 * Math.sin(-.6)), point('b', .5 * Math.cos(.6), .5 * Math.sin(.6))];
  scenes.push({ id: 'arcSeams', points: seamPoints, lines: [geo.makeArc('a', focus, .5, -1, 1), geo.makeArc('b', focus, .5, 0, 1), geo.makeArc('duplicate', focus, .5, -1, 2)] });
  const hub = [point('o', 0)]; const hubLines = [];
  for (let i = 0; i < 5; i++) { const theta = i * Math.PI / 5, p = point(`a${i}`, .5 * Math.cos(theta), .5 * Math.sin(theta)), q = point(`b${i}`, -.5 * Math.cos(theta), -.5 * Math.sin(theta)); hub.push(p, q); hubLines.push(line(`h${i}`, p, q)); }
  scenes.push({ id: 'hub', points: hub, lines: hubLines });
  const fullSpellcraft = { tangent: true, orbit: true, junction: true, strength: 1, familyStrength: { tangent: 1, orbit: 1, junction: 1 }, crossingValue: .5 };
  const contexts = [
    { tol: .003, maxLines: 24, tunes: {}, namedActive: null, spellcraft: null },
    { tol: .003, maxLines: 24, tunes: {}, namedActive: null, spellcraft: fullSpellcraft },
    { tol: .001, maxLines: 24, tunes: { 'ley.line': .9, 'ley.ratio': 1.5, 'ley.cross': 2.2 }, namedActive: [], spellcraft: fullSpellcraft },
    { tol: .2, maxLines: 24, tunes: { 'ley.line': 0, 'ley.ratio': 0, 'ley.cross': .5 }, namedActive: ['quad', 'grid'], spellcraft: { ...fullSpellcraft, strength: 0, crossingValue: 0 } },
    { tol: .003, maxLines: 0, tunes: {}, namedActive: null, spellcraft: fullSpellcraft },
    { tol: .003, maxLines: 1, tunes: {}, namedActive: null, spellcraft: fullSpellcraft },
    { tol: .003, maxLines: 24, tunes: { 'ley.line': -.2, 'ley.ratio': 3.2, 'ley.cross': 3.3 }, namedActive: ['pappus', 'desargues'], spellcraft: { ...fullSpellcraft, orbit: false, strength: 1.09, familyStrength: { tangent: 1.15, orbit: 1.15, junction: 1.25 }, crossingValue: 2.3 } },
  ];
  const rows = [];
  const add = (scene, ctx) => {
    const context = { ...ctx, tune: (key, fallback) => ctx.tunes[key] ?? fallback, ...(ctx.namedActive === null ? { namedActive: undefined } : { namedActive: id => ctx.namedActive.includes(id) }), spellcraft: ctx.spellcraft ?? undefined };
    const expected = encode(core.analyzeLey(scene.points, scene.lines, context, R.leyRules.all(), R.leyNamed.all()));
    const previewExpected = encode(core.analyzeLey(scene.points, scene.lines, { ...context, maxLines: scene.lines.length }, [], []).spellcraft);
    rows.push({ id: scene.id, state: { pos: {}, lines: scene.lines }, points: scene.points, ctx, expected, previewExpected });
  };
  for (const scene of scenes) for (const ctx of contexts) add(scene, ctx);
  for (const e of SPELLCRAFT_EXAMPLES) for (const angle of [.37, 2.1, 4.9]) for (const sign of [-1, 1]) {
    const transform = p => ({ x: p.x * Math.cos(angle) - sign * p.y * Math.sin(angle), y: p.x * Math.sin(angle) + sign * p.y * Math.cos(angle) });
    add({ id: `${e.id}:rotate${angle}:sign${sign}`, points: e.points.map((p, i) => ({ ...p, ...transform(p), gen: i === 0 })), lines: e.strokes.map(l => ({ ...l, a: transform(l.a), b: transform(l.b), ...(l.kind === 'arc' ? { bulge: sign * l.bulge } : {}) })) }, contexts[1]);
  }
  const settleRows = [];
  const evidence = (weight, family = 'test', tracks = [0]) => ({ family, weight, tracks, receivers: [0], witnesses: [0, 1] });
  for (const d of [.0575, .115, .4]) for (const proofs of [[evidence(2, 'basic'), evidence(3, 'named.grid'), evidence(1, 'orbit', [1])], [evidence(3, 'first'), evidence(3, 'second')], [{ family: 'full', receivers: [0], witnesses: [0, 1, 2], tracks: [0, 1], weight: 8 }, evidence(3, 'local')]]) {
    const points = [point('a', 0), point('b', d), point('c', -.6)];
    settleRows.push({ points, evidence: proofs, expected: support.settleLey(points, proofs) });
  }
  const incidenceRows = R.leyNamed.all().filter(n => n.pattern).map(n => ({ id: n.id, pattern: n.pattern, pointCount: n.pattern.pointCount, memberships: n.pattern.memberships, expected: incidence.leyWitnesses(n.pattern, n.pattern.pointCount, n.pattern.memberships) }));
  incidenceRows.push({ id: 'denseFalsePositive', pattern: R.leyNamed.must('grid').pattern, pointCount: 9, memberships: Array.from({ length: 8 }, () => grid.map((_, i) => i)), expected: [] });
  const files = ['src/core/ley/ley.ts', 'src/core/ley/geometry.ts', 'src/core/ley/incidence.ts', 'src/core/ley/support.ts', 'src/core/ley/spellcraft.ts', 'src/content/ley/index.ts'];
  const fixture = { source: files.map(path => ({ path, sha256: createHash('sha256').update(readFileSync(path)).digest('hex') })), runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, count: rows.length, rows, settleRows, incidenceRows };
  writeFileSync(new URL('ley_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
  console.log(`Wrote ${rows.length} complete ley cases, ${settleRows.length} atom settlements, ${incidenceRows.length} exact incidence cases`);
} finally { await server.close(); }
