async page => {
  // playwright-cli run-code --filename=tools/audits/pipeline-stress.cjs
  // Open the fixture with ?case=pan|ordinary|segments|circles|curves|paint|nested|library|blueprint&count=N.
  const target = page.url(), params = new URL(target).searchParams;
  const kind = params.get('case') || 'pan', count = Number(params.get('count') || 0);
  const profile = params.get('profile') === 'true', profiles = [], stages = [];
  await page.goto(target);
  await page.waitForFunction(() => window.pipelineStress?.useStudio.getState().name === '压力测试起点');
  const client = await page.context().newCDPSession(page);
  await client.send('Profiler.enable');
  await client.send('Profiler.setSamplingInterval', { interval: 1000 });
  const mark = async name => {
    if (profile && stages.length) profiles.push({ phase: stages.at(-1).name, profile: (await client.send('Profiler.stop')).profile });
    stages.push(await page.evaluate(name => { const h = window.pipelineStress; h.phase(name); return { name, at: performance.now(), ticks: h.status().ticks, playTime: h.game.state.life.playTime }; }, name));
    if (profile) await client.send('Profiler.start');
  };
  await mark('cheat');
  const command = page.getByRole('textbox', { name: '指令栏', exact: true });
  await command.fill('whosyourdaddy'); await command.press('Enter');
  await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false &&
    !document.querySelector('.cmdbar textarea')?.readOnly && Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
  if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
  await mark('open');
  await page.evaluate(async ({ kind, count }) => { await window.pipelineStress.prepare(kind, count); }, { kind, count });
  const isLibrary = ['library', 'blueprint'].includes(kind);
  let settled = true;
  try {
    if (isLibrary) await page.locator('.react-flow__node').first().waitFor({ timeout: 45000 });
    else await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady &&
      !document.querySelector('[data-nested-renderer][data-state="pending"], [data-nested-renderer][data-state="refining"]'), undefined, { timeout: 45000 });
  } catch { settled = false; }
  const opened = await page.evaluate(() => { const h = window.pipelineStress, a = h.drawing(); return { ready: h.useStudio.getState().solveReady,
    shapes: h.useStudio.getState().doc.shapes.length, points: a?.features.points.length, cores: a?.cores.length, quality: a?.total,
    painting: h.status().painting, playTime: h.game.state.life.playTime }; });
  await mark('idle');
  await page.waitForTimeout(3500);
  if (!isLibrary && settled) {
    await mark('camera');
    const bounds = await page.locator('.studio-canvas').boundingBox({ timeout: 5000 }).catch(() => null);
    if (bounds) {
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, i < 6 ? -70 : 70); await page.waitForTimeout(55); }
      for (let i = 0; i < 20; i++) await page.mouse.move(bounds.x + bounds.width * (.3 + .4 * i / 20), bounds.y + bounds.height * (.4 + .1 * Math.sin(i)));
    }
    await page.waitForTimeout(900);
    await mark('edit');
    for (let i = 1; i <= 8; i++) { await page.evaluate(i => window.pipelineStress.edit(i), i); await page.waitForTimeout(100); }
    try { await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady, undefined, { timeout: 45000 }); } catch { settled = false; }
    await page.waitForTimeout(800);
  } else if (isLibrary) {
    await mark('scroll');
    const library = page.locator('.blueprint-library').first();
    if (await library.count()) await library.evaluate(el => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(1500);
  }
  if (profile) profiles.push({ phase: stages.at(-1).name, profile: (await client.send('Profiler.stop')).profile });
  const final = await page.evaluate(() => window.pipelineStress.status());
  await client.detach();
  return { kind, count, profile, settled, stages, opened, final, profiles, browser: await page.context().browser().version(), viewport: page.viewportSize() };
}
