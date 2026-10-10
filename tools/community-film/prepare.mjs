import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { repo, project, input, generated, dependency, browserPath, dirs, run } from './common.mjs';

await dirs();
const sandbox = { window: {} };
vm.runInNewContext(await fs.readFile(path.join(project, 'timeline.js'), 'utf8'), sandbox);
const scenes = sandbox.window.FILM.scenes.filter(s => s.file);
const submissions = await Promise.all(scenes.map(async s => ({ ...s, code: await fs.readFile(path.join(input, s.file), 'utf8') })));
const { createServer } = await import(pathToFileURL(dependency('vite')).href);
const playwright = await import(pathToFileURL(dependency('playwright')).href);
const { chromium } = playwright.default ?? playwright;
const server = await createServer({ root: repo, server: { host: '127.0.0.1', port: 5186, strictPort: true, open: false } });
let browser;
try {
  await server.listen();
  const html = await server.transformIndexHtml('/__film_export', '<!doctype html><html><head><meta charset="UTF-8"></head><body></body></html>');
  browser = await chromium.launch({ headless: true, executablePath: browserPath });
  const page = await browser.newPage();
  await page.route('**/__film_export', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('http://127.0.0.1:5186/__film_export');
  const assets = await page.evaluate(async submissions => {
    await import('/src/content/index.ts');
    const { importDesignPackage } = await import('/src/core/save/designPackage.ts');
    const { albumArtwork } = await import('/src/ui/album/artwork.tsx');
    const { artworkSvg } = await import('/src/ui/share/export.tsx');
    const { shareStyle } = await import('/src/ui/share/presentation.tsx');
    return submissions.map(s => {
      const bundle = importDesignPackage(s.code.trim());
      const root = bundle.designs.find(d => d.id === bundle.roots[0]);
      const art = albumArtwork(root.doc, id => bundle.designs.find(d => `d${d.id}` === id)?.doc);
      const rootDefinition = art.plan.definitions[0];
      if (rootDefinition.paths.length !== root.doc.shapes.length + 1) throw new Error('Layer indexing must match original shapes: ' + s.file);
      const style = shareStyle(root.name), pixels = s.id === 'lucky' ? 4096 : 2560;
      const layer = (indices, nested = false, inscription = false) => {
        const copy = { ...art, doc: { ...art.doc, ins: inscription ? art.doc.ins : undefined },
          plan: { ...art.plan, roots: nested ? art.plan.roots : art.plan.roots.slice(0, 1),
            definitions: art.plan.definitions.map((d, i) => i ? d : { ...d, paths: d.paths.filter((_, j) => indices.includes(j)) }) } };
        return artworkSvg(copy, pixels, style);
      };
      const all = Array.from({ length: rootDefinition.paths.length }, (_, i) => i);
      const rayIndices = root.doc.shapes.flatMap((shape, i) => shape.prim === 'ray' ? [i + 1] : []);
      const variants = { full: artworkSvg(art, pixels, style) };
      if (s.id === 'simple') {
        variants.ward = layer([0]);
        root.doc.shapes.forEach((shape, i) => { variants[`shape${i}`] = layer([i + 1]); });
      }
      if (s.id === 'nested') variants.outer = layer(all);
      if (s.id === 'hollow' || s.id === 'sun') {
        variants.body = layer(all.filter(i => !rayIndices.includes(i)), true);
        variants.inscription = layer([], false, true);
        for (let group = 0; group < 12; group++) {
          const indices = rayIndices.filter(i => {
            const angle = root.doc.shapes[i - 1].p.a;
            return Math.floor((((angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2) * 12) === group;
          });
          variants[`ray${group}`] = layer(indices);
        }
      }
      return { id: s.id, source: s.file, sourceTitle: root.name, displayTitle: s.displayTitle || null,
        shapes: root.doc.shapes.length, guides: root.doc.shapes.filter(x => x.guide).length,
        primitives: root.doc.shapes.reduce((a, x) => (a[x.prim] = (a[x.prim] || 0) + 1, a), {}),
        definitions: art.plan.definitions.length, radius: art.frame.radius, pixels,
        bounds: root.doc.shapes.map(x => ({ prim: x.prim, p: x.p })), variants };
    });
  }, submissions);
  const manifest = [];
  for (const asset of assets) {
    const directory = path.join(generated, asset.id);
    await fs.mkdir(directory, { recursive: true });
    for (const [name, svg] of Object.entries(asset.variants)) await fs.writeFile(path.join(directory, `${name}.svg`), svg);
    const { variants, ...meta } = asset;
    manifest.push({ ...meta, sourceHash: crypto.createHash('sha256').update(submissions.find(s => s.id === asset.id).code).digest('hex'),
      variants: Object.fromEntries(Object.keys(variants).map(name => [name, `generated/${asset.id}/${name}.svg`])) });
  }
  await fs.writeFile(path.join(generated, 'artworks.json'), JSON.stringify(manifest, null, 2));
  await fs.writeFile(path.join(generated, 'artworks.js'), `window.ARTWORKS = ${JSON.stringify(manifest)};\n`);
  console.log('Exported nine native SVG designs and their animation layers.');
} finally { await browser?.close(); await server.close(); }

await fs.copyFile(path.join(input, '直到.png'), path.join(generated, 'title.png'));
await run('python', ['-B', path.join(project, 'prepare-fonts.py')], { echo: true });
await fs.copyFile(dependency('gsap/dist/gsap.min.js'), path.join(generated, 'gsap.min.js'));
const videoFrames = path.join(generated, 'badapple');
await fs.mkdir(videoFrames, { recursive: true });
await run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '50', '-i', path.join(input, 'bad-apple-full.mp4'),
  '-t', '12', '-an', '-vf', 'fps=10', '-frames:v', '120', '-compression_level', '3', path.join(videoFrames, '%04d.png')]);
const originals = path.join(generated, 'submissions');
await fs.mkdir(originals, { recursive: true });
for (const s of scenes) await fs.copyFile(path.join(input, s.file), path.join(originals, s.file));
await fs.writeFile(path.join(generated, 'provenance.json'), JSON.stringify({
  input, title: '直到.png', badApple: { file: 'bad-apple-full.mp4', start: 50, end: 62, sourceFps: 10, outputHoldFrames: 3 },
  geometry: 'importDesignPackage → albumArtwork → artworkSvg; no game-state or geometry edits',
  renderer: ['src/core/save/designPackage.ts', 'src/ui/album/artwork.tsx', 'src/ui/share/export.tsx'],
  authors: ['时系', '柒彩陆芒星', '小郑', 'FrokKILLET'],
}, null, 2));
console.log('Prepared original title, fonts, GSAP, source submissions and 120 original Bad Apple frames.');
