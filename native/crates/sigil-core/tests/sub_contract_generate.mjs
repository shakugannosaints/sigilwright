// node native/crates/sigil-core/tests/sub_contract_generate.mjs
import { createServer } from 'vite';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const server = await createServer({ configFile: false, optimizeDeps: { noDiscovery: true }, server: { middlewareMode: true, hmr: false }, appType: 'custom' });
try {
  for (const name of ['shapes', 'lines', 'curves', 'itri', 'sub']) await server.ssrLoadModule(`/src/content/primitives/${name}.ts`);
  await server.ssrLoadModule('/src/content/constructs/index.ts');
  const contract = await server.ssrLoadModule('/src/core/sigil/sub-contract.ts');
  const policy = await server.ssrLoadModule('/src/core/sigil/symmetry-policy.ts');
  const { symmetryGeometry } = await server.ssrLoadModule('/src/core/sigil/symmetry-geometry.ts');
  const { cloneDoc, resolveDoc } = await server.ssrLoadModule('/src/core/sigil/ops.ts');
  const { R } = await server.ssrLoadModule('/src/core/registry/index.ts');
  const encode = n => n === undefined ? null : Number.isFinite(n) ? n : String(n);
  let seq = 1;
  const shape = (prim, p, extra = {}) => ({ id: `s${seq}`, seq: seq++, prim, p, ...extra });
  const circle = (cx = 0, cy = 0, r = .4, extra = {}) => shape('circle', { cx, cy, r }, extra);
  const sub = (did, rot = 0, extra = {}) => shape('sub', { cx: 0, cy: 0, r: .4, rot, did }, extra);
  const doc = (shapes = [], extra = {}) => ({ shapes, nextSeq: seq, ...extra });
  const cloned = value => JSON.parse(JSON.stringify(value));
  const children = [
    { did: 1, identity: 'alias:a', order: 3 }, { did: 2, identity: 'alias:a', order: 3 },
    { did: 3, identity: 'continuous', order: Infinity }, { did: 4, identity: 'other', order: 1 },
    { did: 5, identity: 'alias:a', order: 6 }, { did: 1.5, identity: 'fraction', order: Infinity },
  ];
  const child = did => children.find(c => Object.is(c.did, did) || c.did === did);
  const identity = did => child(did)?.identity ?? `missing:${did}`;
  const rotation = did => child(did)?.order ?? 1;
  const contents = [];
  const content = (id, d) => {
    const shapes = resolveDoc(cloneDoc(d)).shapes.filter(s => !s.guide);
    for (const s of shapes) for (const curve of R.primitives.must(s.prim).geom(s.p).curves) {
      const coords = curve.t === 'circle' ? [curve.c.x, curve.c.y, curve.r] : curve.t === 'ray' ? [curve.o.x, curve.o.y, curve.d.x, curve.d.y] : [curve.a.x, curve.a.y, curve.b.x, curve.b.y];
      if (!coords.every(Number.isFinite)) throw new Error(`Invalid oracle geometry ${id}/${s.prim}`);
    }
    contents.push({ id, doc: d, children: children.map(c => ({ ...c, order: encode(c.order) })), expected: contract.contentKey(d, identity, rotation), order: encode(policy.identityRotationOrder(shapes, identity, rotation)) });
  };
  content('empty', doc());
  content('circle', doc([circle()]));
  content('renamedCircle', doc([circle(0, 0, .4, { id: 'different/名', name: '显示名', ink: { color: 'fire' }, paint: [{ from: 0, to: 1, color: 'water' }], future: { rule: 'r.sub' } })], { purpose: 'amplifier', ins: { text: '测试' }, areaPaint: { fills: [] }, futureRule: 'gl.lead' }));
  content('duplicateCircle', doc([circle(), circle()]));
  content('guideOnly', doc([circle(0, 0, .4, { guide: true })]));
  content('guideAndActive', doc([circle(), circle(.2, .1, .2, { guide: true })]));
  content('reversedSegment', doc([shape('segment', { x1: .6, y1: -.2, x2: -.5, y2: .3 }), shape('segment', { x1: -.5, y1: .3, x2: .6, y2: -.2 })]));
  content('ray', doc([shape('ray', { x: -.12345678949, y: .1234567895, a: -.7 })]));
  for (const prim of ['tri', 'square', 'hex', 'pent', 'star', 'itri', 'rose', 'cycloid', 'spiral', 'arc']) {
    const p = prim === 'itri' ? { ax: .1, ay: -.2, h: .4, w: .3, rot: .27 }
      : prim === 'arc' ? { x1: -.5, y1: -.2, x2: .5, y2: .2, h: .3 }
      : { cx: .1, cy: -.2, R: .4, rot: .27, n: prim === 'star' ? 7 : 6, k: 2, q: 6, w: -1 };
    content(`primitive:${prim}`, doc([shape(prim, p)]));
  }
  for (const [did, rot] of [[1, 0], [2, Math.PI * 2 / 3], [1, -.2], [3, 1e6], [4, -.2], [1.5, .31], [99, .4]]) content(`reference:${did}:${rot}`, doc([sub(did, rot)]));
  content('subParamUtf16', doc([shape('sub', { cx: 0, cy: 0, r: .4, did: 1, rot: Math.PI * 2 / 3, '\u{10000}': 4, '\uE000': 3, a: 2 })]));
  const boundSource = shape('segment', { x1: -.5, y1: -.2, x2: .5, y2: .2 });
  const bound = shape('segment', { x1: 9, y1: 9, x2: 10, y2: 10 }, { bind: { construct: 'rotate', source: boundSource.id, args: { angle: Math.PI / 2, px: 0, py: 0 } }, name: '派生' });
  content('resolvedBinding', doc([boundSource, bound]));
  content('missingBinding', doc([shape('circle', { cx: 0, cy: 0, r: .4 }, { bind: { construct: 'rotate', source: 'missing', args: { angle: 1 } } })]));
  const six = Array.from({ length: 6 }, (_, i) => { const angle = i * Math.PI / 3; const s = sub(i % 2 ? 1 : 2, angle); s.p.cx = .55 * Math.cos(angle); s.p.cy = .55 * Math.sin(angle); s.p.r = .15; return s; });
  content('aliasedOrbit', doc(six));
  content('subContinuous', doc([sub(3, .3)]));
  content('subAsymmetric', doc([sub(4, .3)]));

  const libraries = [];
  const library = (id, entries, queries, bounded = false) => {
    const designs = Object.fromEntries(entries.map(([key, value]) => [key, { doc: value, name: key, future: 'r.sub' }]));
    // A cyclic self-reference forces the exact bounded path while the query
    // documents stay unchanged; the source function itself owns this fallback.
    if (bounded) designs.__cycle = { doc: doc([sub(-777)]) };
    if (bounded) designs['d-777'] = { doc: doc([sub(-777)]) };
    const index = contract.designIdentities(designs);
    const answers = queries.map(({ op, did }) => ({ op, did, expected: op === 'identity' ? index.identity(did) : encode(index.rotationOrder(did)) }));
    libraries.push({ id, entries: Object.entries(designs).map(([key, value]) => [key, value.doc]), queries: answers, bounded });
  };
  library('empty', [], [{ op: 'identity', did: 9 }, { op: 'rotation', did: 9 }]);
  const a = doc([circle()]), aAlias = doc([circle(0, 0, .4, { id: 'alias', name: 'alias' })]);
  const tri = doc([shape('tri', { cx: 0, cy: 0, R: .4, rot: .2 })]);
  library('orderedAcyclic', [['d20', tri], ['d1', a], ['d2', aAlias], ['d3', doc([sub(2, .7)])]], [20, 1, 2, 3, 999].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]));
  library('reorderedAcyclic', [['d3', doc([sub(2, .7)])], ['d2', aAlias], ['d20', tri], ['d1', a]], [3, 2, 20, 1].flatMap(did => [{ op: 'rotation', did }, { op: 'identity', did }]));
  library('guideCycleIsAcyclic', [['d1', doc([sub(1, .1, { guide: true }), circle()])]], [{ op: 'identity', did: 1 }, { op: 'rotation', did: 1 }]);
  library('selfCycle', [['d1', doc([sub(1, .1), circle(0, 0, .2)])]], [1, 999, 1].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]));
  library('selfCycleAlias', [['d2', doc([sub(2, .1), circle(0, 0, .2)])], ['d1', doc([sub(1, .1), circle(0, 0, .2)])]], [2, 1, 2, 1].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]));
  library('mutualCycle', [['d1', doc([sub(2, .2)])], ['d2', doc([sub(1, -.2)])], ['d3', doc([sub(1, Math.PI * 2 + .2)])]], [3, 2, 1, 999].flatMap(did => [{ op: 'rotation', did }, { op: 'identity', did }]));
  library('boundedMissingAliases', [['d1', doc([sub(999)])], ['d2', doc([sub(998)])]], [1, 2, 999, 998].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]), true);
  library('boundedSimple', [['d1', a], ['d2', aAlias], ['d3', doc([sub(1, .7)])]], [3, 2, 1].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]), true);
  const chain = Array.from({ length: 14 }, (_, i) => [`d${i + 1}`, doc(i === 13 ? [circle()] : [sub(i + 2, .1)])]);
  library('finiteChain14', chain, [1, 2, 4, 14].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]));
  library('finiteChain14Bounded', chain, [1, 2, 4, 14].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]), true);
  const longCycle = Array.from({ length: 13 }, (_, i) => [`d${i + 1}`, doc([sub(i === 12 ? 1 : i + 2, .1), ...(i === 11 ? [circle(.2, 0, .05)] : [])])]);
  library('cycleBeyondTerminal', longCycle, [1, 2, 3, 12, 13, 1].flatMap(did => [{ op: 'identity', did }, { op: 'rotation', did }]));

  const canonicals = [];
  const canonical = (id, d, enabled, rows) => {
    const find = did => rows.find(c => c.did === did) ?? { identity: `missing:${did}` };
    const ctx = enabled ? { subIdentity: did => find(did).identity, sub: did => find(did).geometryOrder === undefined ? undefined : { geometry: { shapes: [], order: find(did).geometryOrder } }, subSymmetry: did => find(did).symmetry } : {};
    canonicals.push({ id, doc: d, enabled, children: rows.map(c => ({ ...c, geometryOrder: c.geometryOrder === undefined ? null : encode(c.geometryOrder), symmetry: c.symmetry === undefined ? null : encode(c.symmetry) })), expected: contract.canonicalSubDoc(d, ctx) });
  };
  const canonicalRows = [{ did: 1, identity: 'A', geometryOrder: 3, symmetry: 7 }, { did: 2, identity: 'A', symmetry: 3 }, { did: 3, identity: 'C', geometryOrder: Infinity, symmetry: 1 }, { did: 4, identity: 'D' }];
  const metadataDoc = () => doc([sub(2, .7, { guide: true, name: '前置辅助', future: { rule: 'r.sub' } }), sub(1, Math.PI * 4 + .7, { name: '正文', paint: [{ from: 0, to: 1, color: 'fire' }], ink: { to: 'water' } }), sub(2, -Math.PI * 2 + .7, { bind: { construct: 'rotate', source: 'retained', args: { angle: .7 } } }), sub(3, -1e9), sub(4, -.2)], { purpose: 'amplifier', ins: { text: '印文' }, areaPaint: { fills: [] }, future: ['amp.law.strength', 'r.sub'] });
  canonical('disabled', metadataDoc(), false, canonicalRows);
  canonical('guideAliasesAndMetadata', metadataDoc(), true, canonicalRows);
  const missingRot = sub(4); delete missingRot.p.rot;
  canonical('missingRotation', doc([missingRot]), true, canonicalRows);
  for (const order of [1, 2, 3, 7, Infinity, 0, -1]) for (const rot of [-Math.PI * 2, -.3, 0, .49999999999999994, Math.PI * 2 + .3, 1e16]) canonical(`period:${order}:${rot}`, doc([sub(1, rot)]), true, [{ did: 1, identity: 'A', geometryOrder: order }]);

  const policies = [];
  const policyCase = (id, d, childRows = [], provided = false, override = null) => {
    const shapeDefs = resolveDoc(cloneDoc(d)).shapes;
    const ctx = { sub: did => { const row = childRows.find(c => c.did === did); if (!row) return undefined; const geometry = row.doc ? symmetryGeometry(resolveDoc(cloneDoc(row.doc)).shapes) : { shapes: [], order: row.order, opaque: row.token, ...(row.axis === undefined ? {} : { axis: row.axis }) }; return { sym: row.order, geometry }; } };
    const geometry = provided ? symmetryGeometry(shapeDefs, ctx) : undefined;
    if (geometry && override) Object.assign(geometry, override);
    const f = { src: new Map(shapeDefs.map(s => [s.id, s])), ctx, ...(geometry ? { geometry } : {}) };
    policies.push({ id, doc: d, children: childRows.map(c => ({ ...c, order: encode(c.order) })), provided, override, expected: { globalOrder: encode(policy.globalRotationOrder(f)), globalAxis: encode(policy.globalMirrorAxis(f)), frameOrder: encode(policy.nestFrameRotationOrder(f)) } });
  };
  for (const provided of [false, true]) {
    policyCase(`empty:${provided}`, doc(), [], provided);
    policyCase(`circle:${provided}`, doc([circle()]), [], provided);
    policyCase(`guide:${provided}`, doc([circle(0, 0, .2, { guide: true })]), [], provided);
    policyCase(`ordinaryFrame:${provided}`, doc([shape('hex', { cx: 0, cy: 0, R: .6, rot: .1 }), sub(1, .3)]), [{ did: 1, order: 1, token: 0 }], provided);
    policyCase(`referenceOnly:${provided}`, doc([sub(1, .3)]), [{ did: 1, order: 3, token: 0 }], provided);
    policyCase(`continuousReference:${provided}`, doc([sub(1, .3)]), [{ did: 1, order: Infinity, token: 0, axis: 0 }], provided);
    policyCase(`finiteBody:${provided}`, doc([sub(1, .3)]), [{ did: 1, order: 3, doc: doc([shape('tri', { cx: 0, cy: 0, R: .4, rot: 0 })]) }], provided);
  }
  policyCase('providedFactPrecedence', doc([circle()]), [], true, { order: 7, axis: .37 });

  const qualities = [];
  for (const reference of [0, 1e-300, .1, 1, 100, 1e300, Infinity, -1]) for (const q of [-1, 0, 1e-300, .1, 1, 1.0000000000000002, 100, 1e300, Infinity, NaN]) qualities.push({ q: encode(q), reference: encode(reference), expected: encode(contract.compressSubQuality(q, reference)) });
  const files = ['src/core/sigil/sub-contract.ts', 'src/core/sigil/symmetry-policy.ts', 'src/core/sigil/symmetry-geometry.ts', 'src/core/sigil/ops.ts'];
  const fixture = { baseline: 'd1667bb6', sourceHashes: Object.fromEntries(files.map(p => [p, createHash('sha256').update(readFileSync(p)).digest('hex')])), runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, contents, libraries, canonicals, policies, qualities };
  writeFileSync(new URL('sub_contract_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
  console.log(`Wrote sub-contract oracle: ${contents.length} contents, ${libraries.length} libraries, ${canonicals.length} canonicals, ${policies.length} policies, ${qualities.length} quality boundaries`);
} finally { await server.close(); }
