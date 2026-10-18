async page => {
  const target = new URL('/tests/fixtures/pipeline-stress.html', page.url()).href, rows = [];
  for (const mode of ['reply', 'runtime']) {
    await page.goto(target);
    const command = page.getByRole('textbox', { name: '指令栏', exact: true });
    await command.fill('whosyourdaddy'); await command.press('Enter');
    await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false);
    if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
    await page.evaluate(mode => {
      const h = window.pipelineStress, original = h.game.analyzeDoc.bind(h.game), NativeWorker = window.Worker;
      window.failureAudit = { mode, injected: 0, foregroundSolves: 0 };
      h.game.analyzeDoc = (...args) => { if (args[0].shapes.length >= 120) window.failureAudit.foregroundSolves++; return original(...args); };
      window.Worker = class extends NativeWorker {
        constructor(url, options) { super(url, options); this.role = options?.name; }
        postMessage(message, options) {
          if (this.role === 'analysis' && message.doc?.shapes.length >= 120 && !window.failureAudit.injected) {
            window.failureAudit.injected++;
            queueMicrotask(() => this.dispatchEvent(mode === 'reply'
              ? new MessageEvent('message', { data: { type: 'error', id: message.id, message: 'Injected solve failure' } })
              : new ErrorEvent('error', { message: 'Injected Worker failure', cancelable: true })));
          } else super.postMessage(message, options);
        }
      };
    }, mode);
    await page.evaluate(() => window.pipelineStress.prepare('segments', 120));
    await page.getByText('分析未完成，请重试。', { exact: true }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(400);
    const failed = await page.evaluate(() => ({ ...window.failureAudit, ready: window.pipelineStress.useStudio.getState().solveReady }));
    if (failed.ready || failed.foregroundSolves || failed.injected !== 1) throw new Error(JSON.stringify(failed));
    if (mode === 'reply') {
      await page.evaluate(() => window.pipelineStress.useStudio.getState().set({ solveEnabled: false }));
      await page.waitForTimeout(100);
      await page.evaluate(() => window.pipelineStress.useStudio.getState().set({ solveEnabled: true }));
    } else await page.evaluate(() => window.pipelineStress.edit(1));
    await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady, undefined, { timeout: 45000 });
    const recovered = await page.evaluate(() => ({ ...window.failureAudit, ready: window.pipelineStress.useStudio.getState().solveReady }));
    if (recovered.foregroundSolves) throw new Error(JSON.stringify(recovered));
    rows.push({ mode, failed, recovered });
  }
  return rows;
}
