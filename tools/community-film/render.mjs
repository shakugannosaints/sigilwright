import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { project, generated, output, scratch, browserPath, filmName, film, dependency, dirs, serve, closeServer, run } from './common.mjs';

await dirs();
await fs.mkdir(path.join(output, '验收'), { recursive: true });
const totalFrames = Math.round(film.duration * film.fps);
const avatarTime = film.scenes.find(s => s.id === 'lucky').review[1];
const thanksTime = film.scenes.find(s => s.id === 'thanks').review[0];
const { server, url } = await serve();
if (process.argv.includes('--serve')) {
  console.log(`镜头工程预览：${url}?preview`);
  process.on('SIGINT', async () => { await closeServer(server); process.exit(0); });
} else {
  const playwright = await import(pathToFileURL(dependency('playwright')).href);
  const { chromium } = playwright.default ?? playwright;
  const browsers = [], errors = [];
  const page = async () => {
    const browser = await chromium.launch({ headless: true, executablePath: browserPath,
      env: { ...process.env, TEMP: scratch, TMP: scratch },
      args: ['--no-first-run', '--disable-background-networking', '--hide-scrollbars'] });
    browsers.push(browser);
    const p = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
    p.on('pageerror', error => errors.push(String(error)));
    p.on('requestfailed', request => errors.push(request.url() + ': ' + request.failure()?.errorText));
    await p.goto(url + '?record', { waitUntil: 'load' });
    await p.waitForFunction(() => window.__filmReady || window.__filmError, null, { timeout: 60000 });
    assert.equal(await p.evaluate(() => window.__filmError), undefined);
    return p;
  };
  try {
    if (process.argv.includes('--stills')) {
      const p = await page();
      const qa = path.join(output, '验收'); await fs.mkdir(qa, { recursive: true });
      const times = await p.evaluate(() => window.FILM.scenes.flatMap(s => s.review));
      const cells = [];
      for (const time of times) {
        await p.evaluate(t => { window.renderFilm(t); }, time);
        const png = await p.screenshot({ type: 'png' });
        await fs.writeFile(path.join(qa, `frame-${time.toFixed(3)}.png`), png);
        cells.push({ time, png: png.toString('base64') });
      }
      await p.evaluate(t => window.renderFilm(t), avatarTime);
      const a = await p.screenshot();
      await p.evaluate(t => { window.renderFilm(window.FILM.duration - 5); window.renderFilm(2); window.renderFilm(t); }, avatarTime);
      const b = await p.screenshot();
      assert.equal(crypto.createHash('sha256').update(a).digest('hex'), crypto.createHash('sha256').update(b).digest('hex'), 'Non-deterministic seek');
      const stats = await p.evaluate(() => { const canvas = document.getElementById('film'); return { assets: window.__filmAssets.size, scenes: window.FILM.scenes.length,
        titles: window.FILM.scenes.filter(s => s.displayTitle).map(s => s.displayTitle), authors: window.FILM.contributors,
        fonts: ['32px FilmSans', '68px FilmSerif'].map(f => document.fonts.check(f)), canvas: [canvas.width, canvas.height] }; });
      await p.evaluate(() => window.renderCover());
      await p.screenshot({ path: path.join(output, `${filmName}-封面.png`) });
      const sheet = await p.evaluate(async cells => {
        const c = document.createElement('canvas'); c.width = 1440; c.height = Math.ceil(cells.length / 3) * 296;
        const ctx = c.getContext('2d'); ctx.fillStyle = '#202534'; ctx.fillRect(0, 0, c.width, c.height);
        for (let i = 0; i < cells.length; i++) {
          const im = new Image(); im.src = 'data:image/png;base64,' + cells[i].png; await im.decode();
          const x = i % 3 * 480, y = Math.floor(i / 3) * 296; ctx.drawImage(im, x, y, 480, 270);
          ctx.fillStyle = '#e8c47a'; ctx.font = '15px FilmSans'; ctx.fillText(cells[i].time.toFixed(2) + 's', x + 12, y + 289);
        }
        return c.toDataURL('image/jpeg', .9).split(',')[1];
      }, cells);
      await fs.writeFile(path.join(qa, '关键帧总览.jpg'), Buffer.from(sheet, 'base64'));
      await p.evaluate(t => { document.body.classList.remove('recording'); document.getElementById('controls').style.display = 'none'; document.getElementById('composition').style.width = '640px'; document.getElementById('composition').style.height = '360px'; document.body.style.minHeight = '0'; window.renderFilm(t); }, thanksTime);
      await p.setViewportSize({ width: 640, height: 360 });
      await p.screenshot({ path: path.join(qa, '手机尺寸-致谢.png') });
      await p.evaluate(t => window.renderFilm(t), avatarTime);
      await p.screenshot({ path: path.join(qa, '手机尺寸-头像.png') });
      assert.deepEqual(errors, []);
      await fs.writeFile(path.join(qa, 'browser-check.json'), JSON.stringify({ ...stats, times, deterministicSeek: true, errors }, null, 2));
      console.log(JSON.stringify({ ...stats, keyframes: times.length, deterministicSeek: true, errors }));
    } else if (process.argv.includes('--render')) {
      const workers = Math.max(1, Math.min(4, Number(process.env.SW_FILM_WORKERS || 3)));
      const pages = [];
      for (let i = 0; i < workers; i++) pages.push(await page());
      const dest = path.join(output, `${filmName}.mp4`);
      const encoder = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'warning', '-y', '-f', 'image2pipe', '-framerate', String(film.fps), '-vcodec', 'png', '-i', 'pipe:0',
        '-i', path.join(generated, 'master.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p',
        '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-t', String(film.duration), '-movflags', '+faststart', dest],
      { windowsHide: true, stdio: ['pipe', 'ignore', 'pipe'], env: { ...process.env, TEMP: scratch, TMP: scratch } });
      let log = '', failure; encoder.stderr.on('data', d => { log += d; });
      encoder.on('error', e => { failure = e; }); encoder.stdin.on('error', e => { failure = e; });
      const completed = new Promise(resolve => encoder.on('close', resolve));
      const started = performance.now();
      try {
        for (let frame = 0; frame < totalFrames; frame += workers) {
          if (failure) throw failure;
          const pngs = await Promise.all(pages.map(async (p, j) => {
            if (frame + j >= totalFrames) return null;
            await p.evaluate(t => { window.__timelines['community-film'].seek(t, false); }, (frame + j) / film.fps);
            return p.screenshot({ type: 'png', animations: 'disabled' });
          }));
          assert.deepEqual(errors, []);
          for (const png of pngs) if (png) await new Promise((resolve, reject) => encoder.stdin.write(png, error => error ? reject(error) : resolve()));
          if (frame % (workers * film.fps) === 0) console.log(`Render ${Math.min(totalFrames, frame + workers)}/${totalFrames} (${((performance.now() - started) / 1000).toFixed(0)}s)`);
        }
        encoder.stdin.end(); assert.equal(await completed, 0, log);
        await fs.writeFile(path.join(output, '验收', 'render-report.json'), JSON.stringify({ renderer: 'HyperFrames-compatible paused GSAP / native SVG / deterministic Chromium / FFmpeg',
          dimensions: [film.width, film.height], fps: film.fps, frames: totalFrames, duration: film.duration, workers, seconds: (performance.now() - started) / 1000, errors }, null, 2));
        console.log(dest);
      } finally { if (encoder.exitCode === null) encoder.kill(); }
    } else if (process.argv.includes('--hyperframes-check')) {
      const result = await run(process.execPath, [dependency('hyperframes/bin/hyperframes.mjs'), 'check', project, '--no-contrast', '--at', film.scenes.map(s => s.review[Math.floor(s.review.length / 2)]).join(','), '--timeout', '15000', '--json'],
        { timeout: 60000, allowFailure: true, env: { HYPERFRAMES_BROWSER_PATH: browserPath, HYPERFRAMES_TELEMETRY_DISABLED: '1', DO_NOT_TRACK: '1' } });
      await fs.mkdir(path.join(output, '验收'), { recursive: true });
      await fs.writeFile(path.join(output, '验收', 'hyperframes-check.log'), result.stdout + '\n' + result.stderr);
      console.log(JSON.stringify({ code: result.code, stdout: result.stdout.slice(-3500), stderr: result.stderr.slice(-1500) }));
    } else throw new Error('Use --serve, --stills, --render, or --hyperframes-check');
  } finally { await Promise.allSettled(browsers.map(b => b.close())); await closeServer(server); }
}
