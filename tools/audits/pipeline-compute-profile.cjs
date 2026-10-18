async page => {
  // Sample the unified entry's Workers directly. Runtime.evaluate on a busy
  // diagnostic pass can wait for that pass instead of starting the profile.
  await page.goto(new URL('/tests/fixtures/pipeline-stress.html', page.url()).href);
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false);
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(() => window.pipelineStress.prepare('segments', 900));
  await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady, undefined, { timeout: 60000 });
  await page.evaluate(() => window.pipelineStress.edit(1));
  await page.waitForTimeout(10000);
  const browser = await page.context().browser().newBrowserCDPSession(), pending = new Map(); let seq = 0;
  browser.on('Target.receivedMessageFromTarget', event => {
    const reply = JSON.parse(event.message), job = pending.get(`${event.sessionId}:${reply.id}`);
    if (job) { pending.delete(`${event.sessionId}:${reply.id}`); reply.error ? job.reject(reply.error) : job.resolve(reply.result); }
  });
  const send = (sessionId, method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq; pending.set(`${sessionId}:${id}`, { resolve, reject });
    browser.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(reject);
  });
  const targets = (await browser.send('Target.getTargets')).targetInfos.filter(t => t.type === 'worker' && t.url.includes('compute.worker'));
  const active = [];
  for (const target of targets) {
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
    await send(sessionId, 'Profiler.enable'); await send(sessionId, 'Profiler.start'); active.push({ sessionId, url: target.url });
  }
  await page.waitForTimeout(8000);
  const profiles = [];
  for (const target of active) {
    profiles.push({ phase: `worker-${profiles.length}`, profile: (await send(target.sessionId, 'Profiler.stop')).profile });
    await browser.send('Target.detachFromTarget', { sessionId: target.sessionId });
  }
  await browser.detach();
  return { kind: 'compute-profile', count: 900, settled: false, opened: {}, profiles,
    stages: profiles.map((p, i) => ({ name: p.phase, at: i * 10000, ticks: 0, playTime: 0 })),
    final: { at: profiles.length * 10000, ticks: 0, playTime: 0, main: [], telemetry: { errors: [], workers: [], longtasks: [], frames: [], calls: [] } } };
}
