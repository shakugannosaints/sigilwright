import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import vm from 'node:vm';

export const project = path.dirname(fileURLToPath(import.meta.url));
export const repo = path.resolve(project, '../..');
export const input = process.env.SW_FILM_INPUT || 'D:/downloads/法阵工学';
export const output = path.resolve(process.env.SW_FILM_OUTPUT || path.join(input, '宣传片成片', '70秒修订版'));
export const generated = path.join(project, 'generated');
export const scratch = path.resolve(process.env.SW_FILM_TEMP || `F:/temp/codex/sigilwright-film-${process.pid}`);
// Process-local only: Playwright also creates its profiles from the parent Node temp directory.
process.env.TEMP = scratch; process.env.TMP = scratch; process.env.TMPDIR = scratch;
export const browserPath = process.env.SW_FILM_BROWSER || [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
].find(existsSync);
export const filmName = '直到法阵变成一块大饼-玩家投稿集锦';
// Rendering, audio and verification share the editable browser timeline.
const timelineContext = { window: {} };
vm.runInNewContext(readFileSync(path.join(project, 'timeline.js'), 'utf8'), timelineContext, { timeout: 1000 });
export const film = JSON.parse(JSON.stringify(timelineContext.window.FILM));
const require = createRequire(import.meta.url);
export function dependency(name) {
  try { return require.resolve(name); } catch (error) {
    if (process.env.SW_FILM_RUNTIME) return createRequire(path.join(path.resolve(process.env.SW_FILM_RUNTIME), 'package.json')).resolve(name);
    throw new Error(`Missing ${name}. Install the film dependencies or set SW_FILM_RUNTIME.`, { cause: error });
  }
}
export async function dirs() {
  await Promise.all([output, generated, scratch].map(p => fs.mkdir(p, { recursive: true })));
}
export async function run(exe, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(exe, args, { cwd: project, windowsHide: true,
      env: { ...process.env, TEMP: scratch, TMP: scratch, TMPDIR: scratch, ...options.env }, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.on('data', d => { stdout += d; if (options.echo) process.stdout.write(d); });
    child.stderr.on('data', d => { stderr += d; if (options.echo) process.stderr.write(d); });
    const timer = options.timeout ? setTimeout(() => child.kill(), options.timeout) : null;
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0 || options.allowFailure) resolve({ code, stdout, stderr });
      else reject(new Error(`${exe} exited ${code}\n${stderr.slice(-5000)}\n${stdout.slice(-1000)}`));
    });
  });
}
export async function serve() {
  const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css',
    '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.wav': 'audio/wav' };
  const server = http.createServer(async (req, res) => {
    try {
      const request = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(project, '.' + (request === '/' ? '/index.html' : request));
      if (!file.startsWith(project + path.sep)) { res.writeHead(403); res.end(); return; }
      const data = await fs.readFile(file);
      const headers = { 'Content-Type': mime[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store', 'Accept-Ranges': 'bytes' };
      // WAV duration and scrubbing require a known response length and byte ranges.
      if (req.headers.range) {
        const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
        const start = range?.[1] ? Number(range[1]) : Math.max(0, data.length - Number(range?.[2]));
        const end = range?.[1] && range?.[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
        if (!range || !(range[1] || range[2]) || !Number.isSafeInteger(start) || start >= data.length || end < start) {
          res.writeHead(416, { ...headers, 'Content-Range': `bytes */${data.length}` }); res.end(); return;
        }
        const chunk = data.subarray(start, end + 1);
        res.writeHead(206, { ...headers, 'Content-Length': chunk.length, 'Content-Range': `bytes ${start}-${end}/${data.length}` });
        res.end(chunk); return;
      }
      res.writeHead(200, { ...headers, 'Content-Length': data.length });
      res.end(data);
    } catch { res.writeHead(404); res.end('Not found'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return { server, url: `http://127.0.0.1:${server.address().port}/` };
}
export const closeServer = server => new Promise(resolve => server.close(resolve));
