async page => {
  await page.goto(new URL('/tests/fixtures/pipeline-stress.html', page.url()).href);
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false);
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(() => window.pipelineStress.prepare('nested'));
  await page.waitForFunction(() => document.querySelectorAll('[data-nested-renderer]').length >= 2);
  await page.waitForTimeout(300);
  const browser = await page.context().browser().newBrowserCDPSession(), pending = new Map(); let seq = 0;
  browser.on('Target.receivedMessageFromTarget', event => {
    const reply = JSON.parse(event.message), key = `${event.sessionId}:${reply.id}`, job = pending.get(key);
    if (job) { pending.delete(key); reply.error ? job.reject(reply.error) : job.resolve(reply.result); }
  });
  const send = (sessionId, method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq, key = `${sessionId}:${id}`;
    pending.set(key, { resolve, reject });
    browser.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(reject);
  });
  const targets = (await browser.send('Target.getTargets')).targetInfos.filter(t => t.type === 'worker' && t.url.includes('nested.worker'));
  const active = [];
  for (const target of targets) {
    const { sessionId } = await browser.send('Target.attachToTarget', { targetId: target.targetId, flatten: false });
    await send(sessionId, 'Profiler.enable'); await send(sessionId, 'Profiler.start'); active.push({ sessionId, url: target.url });
  }
  await page.waitForTimeout(5000);
  const results = [];
  for (const target of active) {
    const { profile } = await send(target.sessionId, 'Profiler.stop'), nodes = new Map(profile.nodes.map(n => [n.id, n])), totals = new Map();
    for (let i = 0; i < (profile.samples?.length ?? 0); i++) {
      const f = nodes.get(profile.samples[i]).callFrame, key = `${f.functionName} ${f.lineNumber + 1}:${f.columnNumber + 1}`;
      totals.set(key, (totals.get(key) ?? 0) + (profile.timeDeltas[i] ?? 1000) / 1000);
    }
    results.push({ url: target.url, hot: [...totals].sort((a, b) => b[1] - a[1]).slice(0, 20) });
    await browser.send('Target.detachFromTarget', { sessionId: target.sessionId });
  }
  await browser.detach(); return results;
}
