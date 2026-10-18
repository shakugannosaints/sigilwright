async page => {
  const target = new URL('/tests/fixtures/pipeline-stress.html', page.url()).href, rows = [];
  for (const kind of ['pan', 'nested']) {
    await page.goto(target);
    const command = page.getByRole('textbox', { name: '指令栏', exact: true });
    await command.fill('whosyourdaddy'); await command.press('Enter');
    await page.waitForFunction(() => window.pipelineStress.useUI.getState().settings.sigilPreviews === false &&
      !document.querySelector('.cmdbar textarea')?.readOnly && Object.values(window.pipelineStress.game.state.designs).some(d => d.name === '毕业·炎生成阵'));
    if (await page.getByRole('button', { name: '继续打磨', exact: true }).count()) await page.getByRole('button', { name: '继续打磨', exact: true }).click();
    await page.evaluate(kind => window.pipelineStress.prepare(kind), kind);
    await page.waitForFunction(() => window.pipelineStress.useStudio.getState().solveReady, undefined, { timeout: 45000 });
    const before = await page.evaluate(() => {
      const h = window.pipelineStress, g = h.game, id = h.useStudio.getState().designId;
      if (!id || !g.designReady(id)) throw new Error('The deployed source is unresolved');
      const condenser = g.state.blueprint.nodes.find(n => n.type === 'condenser');
      // Isolated fixture setup: one real source feeding the ordinary condenser.
      g.state.blueprint = { ...g.state.blueprint, nodes: [condenser, { id: 'stress-source', type: 'sigil', x: 0, y: 0, design: id, cfg: { combined: 1 } }],
        links: [{ id: 'stress-delivery', from: 'stress-source', fromPort: 'out', to: condenser.id, toPort: 'in' }] };
      g.state.ley.lines = []; g.invalidate('flow'); h.phase('production'); h.useUI.getState().setView('blueprint');
      return { at: performance.now(), playTime: g.state.life.playTime, ticks: h.status().ticks, id };
    });
    await page.waitForFunction(before => { const g = window.pipelineStress.game; return !!g.peekFlow() && g.state.life.playTime >= before.playTime + 3; }, before, { timeout: 45000 });
    const after = await page.evaluate(before => {
      const h = window.pipelineStress, g = h.game, s = h.status();
      return { playTime: g.state.life.playTime, ticks: s.ticks, manaRate: g.rate('mana').toString(), positive: g.rate('mana').gt(0),
        ready: g.designReady(before.id), node: g.state.blueprint.nodes.find(n => n.id === 'stress-source'),
        longtasks: s.telemetry.longtasks.filter(x => x.at >= before.at), errors: s.telemetry.errors };
    }, before);
    if (!after.positive || !after.ready || after.ticks <= before.ticks || after.errors.length) throw new Error(JSON.stringify(after));
    rows.push({ kind, before, after });
  }
  return rows;
}
