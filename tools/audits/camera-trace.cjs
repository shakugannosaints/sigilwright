async page => {
  const kind = new URL(page.url()).searchParams.get('case') || 'nested';
  await page.goto(page.url());
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.cmdbar textarea')?.readOnly && Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await page.evaluate(kind => window.pipelineStress.prepare(kind), kind);
  const frames = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  const ready = async () => {
    await frames();
    await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady && document.querySelector('[data-nested-renderer][data-state="ready"]') &&
      !document.querySelector('[data-nested-renderer][data-state="pending"], [data-nested-renderer][data-state="refining"]'), undefined, { timeout: 45000 });
    await frames();
  };
  await ready(); await page.waitForTimeout(500);
  const client = await page.context().newCDPSession(page), events = [];
  const available = (await client.send('Tracing.getCategories')).categories;
  const categories = ['devtools.timeline', 'blink.user_timing', 'cc', 'gpu', 'viz', 'disabled-by-default-devtools.timeline.frame'].filter(c => available.includes(c));
  client.on('Tracing.dataCollected', e => events.push(...e.value));
  await client.send('Tracing.start', { categories: categories.join(','), transferMode: 'ReportEvents' });
  const mark = name => page.evaluate(name => { performance.mark('camera-trace-' + name); window.pipelineStress.phase('trace:' + name); return { name, at: performance.now() }; }, name);
  const stages = [], b = await page.locator('.studio-canvas').boundingBox(), x = b.x + b.width * .58, y = b.y + b.height * .43;
  await page.mouse.move(x, y);
  stages.push(await mark('wheel'));
  for (let i = 0; i < 24; i++) { await page.mouse.wheel(0, i < 16 ? -20 : 20); await page.waitForTimeout(16); }
  stages.push(await mark('refine')); await ready(); await page.waitForTimeout(300);
  stages.push(await mark('hover'));
  for (let i = 0; i < 32; i++) await page.mouse.move(b.x + b.width * (.3 + .4 * i / 32), y + 15 * Math.sin(i));
  stages.push(await mark('end'));
  const complete = new Promise(resolve => client.once('Tracing.tracingComplete', resolve));
  await client.send('Tracing.end'); await complete; await client.detach();
  const telemetry = await page.evaluate(() => window.pipelineStress.status().telemetry);
  return { kind, categories, diagnosticOnly: true, stages, frames: telemetry.frames.filter(f => f.at >= stages[0].at && f.at < stages.at(-1).at),
    errors: telemetry.errors, traceEvents: events };
}
