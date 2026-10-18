async page => {
 const cases=[];
 for(const legacy of [false,true]){
  await page.goto(new URL('/tests/fixtures/player-pan.html',page.url()).href);
  await page.getByRole('textbox',{name:'指令栏',exact:true}).fill('whosyourdaddy');await page.getByRole('textbox',{name:'指令栏',exact:true}).press('Enter');
  await page.waitForFunction(()=>window.panReview.useUI.getState().settings.sigilPreviews===false);if(await page.getByRole('button',{name:'继续打磨',exact:true}).count())await page.getByRole('button',{name:'继续打磨',exact:true}).click();
  await page.evaluate(legacy=>{const h=window.panReview;if(legacy){for(const d of Object.values(h.game.state.designs))delete d.unresolved;h.game.invalidate();h.useUI.getState().setSettings({sigilPreviews:true});h.useStudio.getState().set({solveEnabled:true})}window.panTicks=0;window.panLong=[];window.panTimer=setInterval(()=>window.panTicks++,100);new PerformanceObserver(xs=>{for(const x of xs.getEntries())window.panLong.push(x.duration)}).observe({entryTypes:['longtask']});},legacy);
  await page.getByRole('button',{name:'导入并打开玩家磐',exact:true}).click();
  await page.waitForFunction(()=>!!window.panReview?.root);
  await page.waitForFunction(()=>window.panReview.useStudio.getState().name==='磐'&&window.panReview.useStudio.getState().solveReady);
  const editor=await page.evaluate(()=>({ticks:window.panTicks,events:window.panReview.events.filter(e=>typeof e[0]==='string'),ready:window.panReview.useStudio.getState().solveReady}));
  await page.getByRole('button',{name:'放入蓝图',exact:true}).first().click();
  await page.locator('.react-flow__node').first().waitFor();
  const blueprint=await page.evaluate(()=>{const h=window.panReview,g=h.game;return {nodes:g.state.blueprint.nodes.length,panNodes:g.state.blueprint.nodes.filter(n=>n.design===h.root),quality:g.analysisFor(h.root)?.total,economic:g.economicForDesign(h.root)?.total.toString(),ticks:window.panTicks,long:window.panLong}});
  await page.getByRole('button',{name:'返回磐工坊',exact:true}).click();
  await page.waitForFunction(()=>window.panReview.useStudio.getState().solveReady);
  cases.push({legacy,editor,blueprint});
 }
 await page.evaluate(()=>clearInterval(window.panTimer));
 return cases;
}
