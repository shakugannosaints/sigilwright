import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
import assert from 'node:assert/strict';
const temp = process.env.SW_VERIFY_DIR ?? (process.platform === 'win32' ? 'F:/temp/codex/sigilwright-solve-browser' : '/tmp/sigilwright-solve-browser');
mkdirSync(temp, { recursive: true });
process.env.TEMP = process.env.TMP = temp;
const browser = await chromium.launch({ channel: process.env.SW_BROWSER_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined), headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    const Native = Worker;
    const gate = { blocked: true, requests: [], queued: [], active: [],
      flushMatch(match) { const kept = []; for (const job of this.queued.splice(0)) { if (!job.entry.dead && job.entry.url.includes(match)) job.send(); else kept.push(job); } this.queued = kept; },
      flush() { this.blocked = false; for (const job of this.queued.splice(0)) if (!job.entry.dead) job.send(); },
    };
    window.solveWorkers = gate;
    window.Worker = class extends Native {
      constructor(url, opts) { super(url, opts); this.entry = { url: String(url), dead: false }; gate.active.push(this.entry); }
      postMessage(request, transfer) {
        gate.requests.push({ url: this.entry.url, shapes: request.doc?.shapes?.length });
        const send = () => super.postMessage(request, transfer ?? []);
        if (gate.blocked && /analysis\.worker|economy\.worker|hints\.worker|library\.worker/.test(this.entry.url)) gate.queued.push({ entry: this.entry, send }); else send();
      }
      terminate() { this.entry.dead = true; super.terminate(); }
    };
  });
  const toggle = page.getByRole('switch', { name: '解算', exact: true });
  await page.goto(process.env.SW_VERIFY_URL ?? 'http://127.0.0.1:3000/tests/fixtures/studio-solve.html');
  await toggle.waitFor(); await toggle.click();
  await page.evaluate(() => { window.solveHarness.resetCounts(); window.solveHarness.draw(); });
  await page.waitForTimeout(700);
  let r = await page.evaluate(() => ({ ...window.solveHarness.report(), jobs: window.solveWorkers.requests.filter(j => /analysis\.worker|economy\.worker|hints\.worker|library\.worker/.test(j.url)).length }));
  assert.equal(r.geometry, 0); assert.equal(r.curve, 0); assert.equal(r.discoveries, 0); assert.equal(r.jobs, 0); assert.equal(r.shapes, 100);
  await page.evaluate(() => { window.solveHarness.saveCurrent(); window.solveHarness.stage(); });
  await page.waitForTimeout(200);
  r = await page.evaluate(() => ({ ...window.solveHarness.report(), jobs: window.solveWorkers.requests.filter(j => /analysis\.worker|economy\.worker|hints\.worker|library\.worker/.test(j.url)).length }));
  assert.equal(r.unresolved, true); assert.equal(r.slots, 0); assert.equal(r.nodes[0].enabled, false); assert.equal(r.geometry, 0); assert.equal(r.jobs, 0);
  await page.reload(); await toggle.waitFor();
  assert.equal(await toggle.getAttribute('aria-checked'), 'false');
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.unresolved, true); assert.equal(r.nodes[0].enabled, false);
  await toggle.click(); await page.waitForFunction(() => window.solveWorkers.requests.some(j => /analysis\.worker|economy\.worker|hints\.worker|library\.worker/.test(j.url)));
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.unresolved, true); assert.equal(r.ready, false); assert.equal(r.nodes[0].enabled, false);
  await toggle.click(); await page.waitForTimeout(150);
  assert.equal(await page.evaluate(() => window.solveWorkers.active.filter(w => !w.dead && /analysis\.worker|economy\.worker|hints\.worker|library\.worker/.test(w.url)).length), 0);
  await toggle.click(); await page.waitForTimeout(150); await page.evaluate(() => window.solveWorkers.flush());
  await page.waitForFunction(() => window.solveHarness.report().unresolved === false, null, { timeout: 30000 });
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.nodes[0].enabled, false); assert.equal(r.slots, 0);
  await page.getByRole('button', { name: '切换页面', exact: true }).click();
  await page.getByRole('switch').waitFor(); assert.equal(await page.getByRole('switch').getAttribute('aria-checked'), 'false');
  await page.getByRole('switch').click(); await page.waitForFunction(() => window.solveHarness.report().slots === 1);
  await page.getByRole('button', { name: '切换页面', exact: true }).click(); await toggle.waitFor();
  await toggle.click(); await page.evaluate(() => { window.solveWorkers.blocked = true; window.solveHarness.drawNested(); window.solveHarness.saveCurrent(); });
  await toggle.click(); await page.waitForFunction(() => window.solveWorkers.queued.some(j => !j.entry.dead && j.entry.url.includes('economy.worker')));
  await page.evaluate(() => window.solveWorkers.flushMatch('analysis.worker'));
  await page.waitForFunction(() => !!window.solveHarness.game.draftAnalysis(window.solveHarness.useStudio.getState().doc, window.solveHarness.useStudio.getState().designId));
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.unresolved, true); assert.equal(r.ready, false);
  await page.evaluate(() => window.solveWorkers.flush()); await page.waitForFunction(() => window.solveHarness.report().unresolved === false, null, { timeout: 30000 });
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.nodes[0].enabled, false);
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
  const box = await toggle.boundingBox(); assert(box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844, JSON.stringify(box));
  await toggle.click();
  await page.evaluate(() => { window.solveWorkers.blocked = true; window.solveHarness.drawNested(); window.solveHarness.saveCurrent(); });
  await toggle.click();
  await page.waitForFunction(() => window.solveWorkers.queued.some(j => !j.entry.dead && j.entry.url.includes('economy.worker')));
  await page.evaluate(() => window.solveWorkers.flushMatch('analysis.worker'));
  await page.waitForFunction(() => !!window.solveHarness.game.draftAnalysis(window.solveHarness.useStudio.getState().doc, window.solveHarness.useStudio.getState().designId));
  r = await page.evaluate(() => window.solveHarness.report()); assert.equal(r.unresolved, true); assert.equal(r.ready, false);
  await page.evaluate(() => window.solveWorkers.flush());
  await page.waitForFunction(() => window.solveHarness.report().unresolved === false, null, { timeout: 30000 });
  await toggle.click(); await page.waitForTimeout(600);
  const stage = await page.locator('.studio-stage').boundingBox(); assert(stage && stage.width >= 350, JSON.stringify(stage));
  await page.screenshot({ path: `${temp}/mobile.png` });
  await page.setViewportSize({ width: 1440, height: 1000 }); await page.waitForTimeout(600); await page.screenshot({ path: `${temp}/desktop.png` });
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ status: 'passed', pausedDrawing: 100, cancellation: true, reload: true, manualActivation: true, nestedCompletionGate: true, mobileSwitch: box, errors }));
} finally { await browser.close(); }

