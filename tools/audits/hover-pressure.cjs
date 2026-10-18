async page => {
  const url = page.url(), params = new URL(url).searchParams, kind = params.get('case') || 'nested';
  const diagnosticOnly = params.has('trace'), isolation = params.get('isolate');
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.goto(url);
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
    await frames();
  };
  await ready();
  const bounds = await page.locator('.studio-canvas').boundingBox();
  if (!bounds) throw new Error('Missing canvas');
  const x = bounds.x + bounds.width * .58, y = bounds.y + bounds.height * .43;
  await page.mouse.move(x, y); await ready(); await page.waitForTimeout(500);
  if (isolation === 'cursor') await page.addStyleTag({ content: '.studio-canvas { cursor: default !important }' });
  if (isolation === 'has') await page.evaluate(() => {
    for (const sheet of document.styleSheets) for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
      const rule = sheet.cssRules[i];
      if (rule instanceof CSSStyleRule && rule.selectorText.includes(':has(')) sheet.deleteRule(i);
    }
  });
  if (isolation && !diagnosticOnly) throw new Error('Isolation is diagnostic only');
  await page.evaluate(() => {
    const h = window.pipelineStress, rows = [], mutations = [];
    h.hoverAudit = { rows, mutations };
    h.useStudio.subscribe((s, old) => { if (s.hoverShape !== old.hoverShape) rows.push({ at: performance.now(), shape: s.hoverShape }); });
    const label = el => el.tagName + (el.className?.baseVal ?? el.className ? '.' + String(el.className?.baseVal ?? el.className).replace(/\s+/g, '.') : '') +
      (el.dataset?.studioLayer ? '[layer=' + el.dataset.studioLayer + ']' : '');
    new MutationObserver(records => {
      const at = performance.now();
      for (const r of records) mutations.push({ at, target: label(r.target.nodeType === 1 ? r.target : r.target.parentElement),
        type: r.type, attr: r.attributeName, added: r.addedNodes.length, removed: r.removedNodes.length });
    }).observe(document.querySelector('.view.studio'), { subtree: true, attributes: true, characterData: true, childList: true });
  });
  const original = await page.evaluate(() => ({ doc: JSON.stringify(window.pipelineStress.useStudio.getState().doc), painting: window.pipelineStress.status().painting }));
  const client = await page.context().newCDPSession(page);
  await client.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await client.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value]));
  const events = [], stages = [];
  let categories = [];
  if (diagnosticOnly) {
    categories = ['devtools.timeline', 'blink.user_timing', 'disabled-by-default-devtools.timeline.invalidationTracking', 'disabled-by-default-blink.invalidation'];
    client.on('Tracing.dataCollected', e => events.push(...e.value));
    await client.send('Tracing.start', { categories: categories.join(','), transferMode: 'ReportEvents' });
  }
  const mark = async name => {
    const state = await page.evaluate(name => { const h = window.pipelineStress; h.phase(name); performance.mark('hover-audit-' + name);
      return { name, at: performance.now(), ticks: h.status().ticks, playTime: h.game.state.life.playTime, counts: { ...h.status().telemetry.counts } }; }, name);
    return { ...state, metrics: await metrics() };
  };
  const run = async (name, action) => { const start = await mark(name); await action(); const end = await mark(name + ':end'); stages.push({ ...start, end }); };
  await run('idle', () => page.waitForTimeout(1600));
  await run('hover', async () => {
    for (let i = 0; i < 96; i++) await page.mouse.move(bounds.x + bounds.width * (.3 + .4 * (i % 32) / 32), y + 15 * Math.sin(i));
  });
  await run('settle', async () => { await ready(); await page.waitForTimeout(500); });
  if (diagnosticOnly) {
    const complete = new Promise(resolve => client.once('Tracing.tracingComplete', resolve));
    await client.send('Tracing.end'); await complete;
  }
  await client.detach();
  const final = await page.evaluate(() => { const h = window.pipelineStress; return { ...h.status(), audit: h.hoverAudit,
    docUnchanged: JSON.stringify(h.useStudio.getState().doc), view: h.useStudio.getState().planarView }; });
  if (original.doc !== final.docUnchanged || final.telemetry.errors.length) throw new Error('Hover changed drawing or raised errors');
  const stats = values => { const xs = values.slice().sort((a, b) => a - b); return { count: xs.length, p50: xs[Math.floor(xs.length * .5)] ?? 0,
    p95: xs[Math.floor(xs.length * .95)] ?? 0, p99: xs[Math.floor(xs.length * .99)] ?? 0, max: xs.at(-1) ?? 0, over25: xs.filter(x => x > 25).length, over50: xs.filter(x => x > 50).length }; };
  return { kind, browser: await page.context().browser().version(), viewport: page.viewportSize(), profiler: false, diagnosticOnly, isolation,
    originalPainting: original.painting, unchanged: true, errors: final.telemetry.errors, view: final.view,
    stages: stages.map(s => {
      const inside = x => x.at >= s.at && x.at < s.end.at, mutations = final.audit.mutations.filter(inside), counts = {};
      for (const r of mutations) { const k = `${r.target} ${r.attr ?? r.type}`; counts[k] = (counts[k] ?? 0) + 1; }
      return { name: s.name, at: s.at, endAt: s.end.at, wallMs: s.end.at - s.at, ticks: s.end.ticks - s.ticks, gameSeconds: s.end.playTime - s.playTime,
        frames: stats(final.telemetry.frames.filter(x => inside(x) && x.at - x.ms >= s.at).map(x => x.ms)),
        longtasks: stats(final.telemetry.longtasks.filter(inside).map(x => x.ms)),
        inputs: final.telemetry.cameraInputs.filter(inside).length, hoverChanges: final.audit.rows.filter(inside).length,
        analyzeDoc: (s.end.counts.analyzeDoc ?? 0) - (s.counts.analyzeDoc ?? 0),
        metrics: Object.fromEntries(['LayoutCount', 'RecalcStyleCount', 'LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration'].map(k => [k, s.end.metrics[k] - s.metrics[k]])),
        mutations: Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 20) };
    }), ...(diagnosticOnly ? { categories, traceEvents: events } : {}) };
}
