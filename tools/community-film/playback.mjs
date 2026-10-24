/* Play the encoded deliverable, not the source canvas, in an isolated browser. */
import fs from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { output, filmName, film, dependency, browserPath, dirs, serve, closeServer } from './common.mjs';

await dirs();
const phone = process.argv.includes('--phone');
const { server, url } = await serve();
const pw = await import(pathToFileURL(dependency('playwright')).href);
const browser = await (pw.default ?? pw).chromium.launch({ headless: true, executablePath: browserPath });
try {
  const page = await browser.newPage({ viewport: phone ? { width: 640, height: 360 } : { width: 1920, height: 1080 } });
  const encoded = await fs.readFile(path.join(output, `${filmName}.mp4`));
  await page.route('**/encoded-film.mp4', async route => {
    const range = route.request().headers().range;
    if (range) {
      const match = /bytes=(\d+)-(\d*)/.exec(range), start = Number(match[1]), end = match[2] ? Math.min(Number(match[2]), encoded.length - 1) : encoded.length - 1;
      await route.fulfill({ status: 206, contentType: 'video/mp4', headers: { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes ${start}-${end}/${encoded.length}` }, body: encoded.subarray(start, end + 1) });
    } else await route.fulfill({ contentType: 'video/mp4', body: encoded });
  });
  await page.route('**/encoded-review', route => route.fulfill({ contentType: 'text/html', body:
    '<!doctype html><html><head><style>html,body{margin:0;background:#000;width:100%;height:100%;overflow:hidden}video{display:block;width:100vw;height:100vh;object-fit:contain}</style></head><body><video id="video" playsinline muted src="encoded-film.mp4"></video></body></html>' }));
  await page.goto(url + 'encoded-review');
  await page.evaluate(async () => { await document.getElementById('video').play(); });
  const review = path.join(output, '验收', phone ? '手机全片播放' : '成片播放'); await fs.mkdir(review, { recursive: true });
  const samples = [];
  let nextLog = 25;
  const times = [...new Set([...film.scenes.flatMap(s => s.review), film.duration - 1])].filter(t => t > 0 && t <= film.duration - 1).sort((a, b) => a - b);
  for (const t of times) {
    await page.waitForFunction(t => document.getElementById('video').currentTime >= t, t, { timeout: 20000 });
    await page.screenshot({ path: path.join(review, `playback-${t.toFixed(1)}.png`) });
    const sample = await page.evaluate(() => { const video = document.getElementById('video'); return { t: video.currentTime, state: video.readyState, error: video.error?.message || null }; });
    samples.push(sample); assert.equal(sample.error, null);
    if (t >= nextLog || t === times.at(-1)) { console.log(`Encoded playback reviewed through ${sample.t.toFixed(1)}s`); nextLog += 25; }
  }
  await page.waitForFunction(() => document.getElementById('video').ended, null, { timeout: 10000 });
  const result = await page.evaluate(() => {
    const video = document.getElementById('video');
    const q = video.getVideoPlaybackQuality();
    return { duration: video.duration, ended: video.ended, width: video.videoWidth, height: video.videoHeight,
      decodedFrames: q.totalVideoFrames, droppedFrames: q.droppedVideoFrames, error: video.error?.message || null };
  });
  assert.equal(result.ended, true); assert.equal(result.error, null); assert.equal(result.duration, film.duration);
  await fs.writeFile(path.join(output, '验收', phone ? 'encoded-playback-phone.json' : 'encoded-playback.json'), JSON.stringify({ ...result, phone, samples, audioPlaybackMuted: true,
    audioValidation: 'Final AAC loudness/true-peak and master waveform correlation are measured separately.' }, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); await closeServer(server); }
