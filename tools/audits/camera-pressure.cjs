async page => {
  const target = page.url(), kind = new URL(target).searchParams.get('case') || 'nested';
  await page.goto(target);
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly &&
    Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(kind => window.pipelineStress.prepare(kind), kind);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const ready = async () => {
    await frames();
    await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady && document.querySelector('[data-nested-renderer][data-state="ready"]') &&
      !document.querySelector('[data-nested-renderer][data-state="pending"], [data-nested-renderer][data-state="refining"]'), undefined, { timeout: 45000 });
    // Worker done precedes canvas presentation. Keep the next rendering updates
    // in the refinement phase rather than charging them to the following input.
    await frames();
  };
  await ready();
  const canvas = page.locator('.studio-canvas'), bounds = await canvas.boundingBox();
  if (!bounds) throw new Error('Missing canvas');
  const x = bounds.x + bounds.width * .58, y = bounds.y + bounds.height * .43;
  await page.mouse.move(x, y); await page.waitForTimeout(500);
  const original = await page.evaluate(() => ({ doc: JSON.stringify(window.pipelineStress.useStudio.getState().doc),
    painting: window.pipelineStress.status().painting }));
  const stages = [];
  const mark = name => page.evaluate(name => { const h = window.pipelineStress; h.phase(name); return { name, at: performance.now(), ticks: h.status().ticks,
    playTime: h.game.state.life.playTime, counts: { ...h.status().telemetry.counts } }; }, name);
  const run = async (name, action) => { const start = await mark(name); await action(); const end = await mark(name + ':end'); stages.push({ ...start, end }); };
  await run('idle', () => page.waitForTimeout(1600));
  await run('wheel-native', async () => {
    for (let i = 0; i < 30; i++) { await page.mouse.wheel(0, i < 20 ? -20 : 20); await page.waitForTimeout(16); }
  });
  await run('wheel-refine', ready);
  // A separately labelled high-rate stream exercises per-frame coalescing;
  // native wheel above remains the primary browser-input comparison.
  await run('wheel-burst', () => page.evaluate(async ({ x, y }) => {
    const el = document.querySelector('.studio-canvas');
    for (let i = 0; i < 160; i++) {
      el.dispatchEvent(new WheelEvent('wheel', { bubbles: true, cancelable: true, clientX: x, clientY: y, deltaY: i < 100 ? -2 : 2 }));
      await new Promise(resolve => setTimeout(resolve, 8));
    }
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  }, { x, y }));
  await run('burst-refine', ready);
  await run('hover', async () => { for (let i = 0; i < 36; i++) await page.mouse.move(bounds.x + bounds.width * (.3 + .4 * i / 36), y + 12 * Math.sin(i)); });
  await page.mouse.move(x, y); await ready();
  await run('pan', async () => {
    await page.mouse.down({ button: 'middle' });
    for (let i = 1; i <= 30; i++) await page.mouse.move(x + 2 * i, y + i);
    await page.mouse.up({ button: 'middle' });
  });
  await run('pan-refine', ready);
  await page.waitForTimeout(500);
  const final = await page.evaluate(() => { const h = window.pipelineStress; return { ...h.status(), docUnchanged: JSON.stringify(h.useStudio.getState().doc),
    view: h.useStudio.getState().planarView }; });
  if (original.doc !== final.docUnchanged || final.telemetry.errors.length) throw new Error('Camera changed drawing or raised errors');
  const stats = values => { const xs = values.slice().sort((a, b) => a - b); return { count: xs.length, p50: xs[Math.floor(xs.length * .5)] ?? 0,
    p95: xs[Math.floor(xs.length * .95)] ?? 0, p99: xs[Math.floor(xs.length * .99)] ?? 0, max: xs.at(-1) ?? 0, over25: xs.filter(x => x > 25).length, over50: xs.filter(x => x > 50).length }; };
  return { kind, browser: await page.context().browser().version(), viewport: page.viewportSize(), profiler: false, originalPainting: original.painting,
    unchanged: true, errors: final.telemetry.errors, view: final.view,
    stages: stages.map(s => {
      const inside = x => x.at >= s.at && x.at < s.end.at;
      const inputs = final.telemetry.cameraInputs.filter(inside), commits = final.telemetry.cameraCommits.filter(inside);
      const latencies = inputs.filter(x => x.type === 'wheel').flatMap(input => { const commit = final.telemetry.cameraCommits.find(c => c.at >= input.at); return commit ? [commit.at - input.at] : []; });
      return { name: s.name, wallMs: s.end.at - s.at, ticks: s.end.ticks - s.ticks, gameSeconds: s.end.playTime - s.playTime,
        frames: stats(final.telemetry.frames.filter(x => inside(x) && x.at - x.ms >= s.at).map(x => x.ms)),
        longtasks: stats(final.telemetry.longtasks.filter(inside).map(x => x.ms)), cameraLatency: stats(latencies), inputs: inputs.length,
        wheelInputs: inputs.filter(x => x.type === 'wheel').length, commits: commits.length,
        writes: final.telemetry.cameraWrites.filter(inside).length, analyzeDoc: (s.end.counts.analyzeDoc ?? 0) - (s.counts.analyzeDoc ?? 0) };
    }) };
}
