// Regenerate from repository root: node native/crates/sigil-core/tests/number_generate.mjs
// Independent oracle: installed and lockfile-pinned break_eternity.js 2.1.3.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const Decimal = require('break_eternity.js');
const component = x => Number.isFinite(x) ? x : String(x);
const encoded = d => [d.sign, d.layer, d.mag].map(component);
const values = [
  '0', '1', '-1', '2', '-2', '0.1', '-0.1', '1.5', '-1.5',
  '9e15', '8.999999999999999e15', '1e-16', '-1e-16',
  '1e-7', '1e-307', '1e-308', '5e-324', '1e-1000', '-2e-3000',
  '2.5e1000', '-2.5e1000', '1e9000000000000000',
  'ee20', '-ee20', 'ee-20', '-ee-20', 'eee30', 'eee-30',
  '(e^6)42', '-(e^6)42', '(e^20)-100', '2ee20', '1e2e3',
  '10^40', 'Infinity', '-Infinity', 'NaN',
  '1e54.8276', '1e-54.8276', '1e.5', '1e-.5', '1e354.8276',
];
const unary = ['log10', 'pow10', 'sqrt', 'floor', 'ceil'];
const binary = ['add', 'sub', 'mul', 'div', 'pow'];
const rows = [];
for (const a of values) {
  const d = new Decimal(a);
  rows.push({ op: 'parse', a, value: encoded(d) });
  for (const op of unary) rows.push({ op, a, value: encoded(d[op]()) });
  for (const b of values) {
    const other = new Decimal(b);
    for (const op of binary) rows.push({ op, a, b, value: encoded(d[op](other)) });
    if (!d.isNan() && !other.isNan()) rows.push({ op: 'cmp', a, b, value: d.cmp(other) });
  }
}
// Deterministic coverage between canonical boundaries with mixed signs/layers.
let seed = 0x51_61_1;
const rand = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 2 ** 32; };
for (let i = 0; i < 256; i++) {
  const build = () => `${rand() < .3 ? '-' : ''}${'e'.repeat(1 + Math.floor(rand() * 4))}${rand() < .3 ? '-' : ''}${16 + rand() * 2000}`;
  const a = build(), b = build(), d = new Decimal(a), other = new Decimal(b);
  for (const op of binary) rows.push({ op, a, b, value: encoded(d[op](other)) });
}
const fixture = { oracle: 'break_eternity.js@2.1.3', runtime: { node: process.versions.node, v8: process.versions.v8, platform: process.platform, arch: process.arch }, count: rows.length, rows };
writeFileSync(new URL('number_vectors.json', import.meta.url), JSON.stringify(fixture) + '\n');
console.log(`Wrote ${rows.length} differential number vectors`);
