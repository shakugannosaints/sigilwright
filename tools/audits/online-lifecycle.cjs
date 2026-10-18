async page => {
  const base = new URL('/tests/fixtures/pipeline-stress.html', page.url()).href;
  await page.addInitScript(() => {
    const Native = window.Worker, fault = new URL(location.href).searchParams.get('fault');
    let failed = false;
    window.Worker = class extends Native {
      constructor(url, options) {
        const inject = !failed && (fault === 'online' && options?.name === 'online' || fault === 'testcode' && options?.name === 'testCode');
        if (inject) { failed = true; url = URL.createObjectURL(new Blob(["throw new Error('injected preparation failure')"], { type: 'text/javascript' })); }
        super(url, options);
      }
    };
  });
  const ready = async fault => {
    await page.goto(base + '?fault=' + fault);
    await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
    await page.evaluate(() => window.pipelineStress.useUI.getState().setSettings({ sigilPreviews: true }));
  };
  const start = async () => {
    const command = page.getByRole('textbox', { name: '指令栏', exact: true });
    await command.fill('whosyourdaddy'); await command.press('Enter');
    await page.waitForFunction(() => window.pipelineStress.status().telemetry.workers.some(w => w.name === 'testCode' && w.posts.length));
  };
  const complete = () => page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly &&
    !window.pipelineStress.useUI.getState().settings.sigilPreviews && Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'), undefined, { timeout: 45000 });
  const status = () => page.evaluate(() => {
    const h = window.pipelineStress;
    return { designs: h.game.state.designOrder.length, playTime: h.game.state.life.playTime,
      previews: h.useUI.getState().settings.sigilPreviews, flag: h.game.state.flags['audit.edit'],
      workers: h.status().telemetry.workers.map(w => ({ name: w.name, posts: w.posts.length, stopped: !!w.stopped })), errors: h.status().telemetry.errors };
  });
  await ready('none'); await start();
  await page.getByRole('button', { name: '停止', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly);
  const cancelled = await status();
  if (cancelled.designs !== 1 || !cancelled.previews || cancelled.workers.filter(w => w.name === 'testCode').some(w => !w.stopped)) throw new Error('Cancelled test code changed state or leaked its Worker');

  await ready('testcode'); await start();
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly);
  const failed = await status();
  if (failed.designs !== 1 || !failed.previews || failed.workers.filter(w => w.name === 'testCode').some(w => !w.stopped)) throw new Error('Failed test code changed state or retried synchronously');

  await ready('none'); await start();
  await page.evaluate(() => { const g = window.pipelineStress.game; g.state.flags['audit.edit'] = 1; g.invalidate(); });
  await complete(); const edited = await status();
  if (edited.flag !== 1 || edited.workers.filter(w => w.name === 'testCode').length !== 2) throw new Error('Prepared code overwrote an edit or did not rebase once');

  await ready('online'); await start(); await complete();
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.getByRole('alert').filter({ hasText: '生产准备失败' }).waitFor();
  const paused = await status(); await page.waitForTimeout(300); const waiting = await status();
  if (waiting.playTime !== paused.playTime || !paused.workers.find(w => w.name === 'online' && w.stopped)) throw new Error('Failed preparation settled time or kept the failed Worker');
  await page.getByRole('button', { name: '重试', exact: true }).click();
  await page.waitForFunction(time => window.pipelineStress.game.state.life.playTime > time + .2, paused.playTime, { timeout: 45000 });
  const resumed = await status();
  if (resumed.designs !== paused.designs || resumed.workers.filter(w => w.name === 'online').length !== 2) throw new Error('Retry did not recover the current save');
  return { cancelled, failed, edited, paused, resumed };
}
