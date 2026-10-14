async (page) => {
 await page.goto('http://127.0.0.1:5184/tests/fixtures/dimension.html');
 await page.getByRole('button',{name:'图元',exact:true}).tap();
 await page.getByRole('button',{name:'球域 #1',exact:true}).tap();
 await page.getByRole('button',{name:'精确参数',exact:true}).tap();
 await page.getByRole('button',{name:'应用配色',exact:true}).tap();
 const colored=await page.evaluate(()=>({undo:window.dimensionFixture.studio.getState().undo.length,paint:window.dimensionFixture.studio.getState().doc.spatial.objects[0].paint,touch:navigator.maxTouchPoints}));
 if(colored.undo!==1||colored.paint[0].color!=='fire'||colored.touch<1)throw new Error('Touch coloring failed');
 await page.waitForFunction(()=>document.querySelector('[data-paint-controls]')?.textContent.includes('配色额度 0.57'));
 await page.locator('[data-paint-controls]').scrollIntoViewIfNeeded();
 await page.screenshot({path:'F:/temp/codex/coating-browser/mobile-paint.png'});
 await page.getByRole('button',{name:'撤销 · Ctrl Z',exact:true}).tap();
 if(await page.evaluate(()=>!!window.dimensionFixture.studio.getState().doc.spatial.objects[0].paint))throw new Error('Touch undo failed');
 await page.getByRole('button',{name:'重做 · Ctrl Shift Z',exact:true}).tap();
 await page.getByRole('button',{name:'精确参数',exact:true}).tap();
 await page.getByRole('button',{name:'观察',exact:true}).tap();
 const before=await page.evaluate(()=>JSON.stringify(window.dimensionFixture.studio.getState().doc));
 const canvas=await page.getByLabel('三维法阵画布',{exact:true}).boundingBox(),c=await page.context().newCDPSession(page),x=canvas.x+canvas.width*.4,y=canvas.y+canvas.height*.6;
 await c.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y},{x:x+55,y:y+15}]});
 await c.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:x-15,y:y+10},{x:x+80,y:y+25}]});
 await c.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
 await c.detach();
 if(before!==await page.evaluate(()=>JSON.stringify(window.dimensionFixture.studio.getState().doc)))throw new Error('Touch navigation painted');
 await page.getByRole('button',{name:'保存',exact:true}).tap();
 await page.waitForFunction(()=>window.dimensionFixture.studio.getState().savedDoc?.spatial?.objects[0].paint?.[0]?.color==='fire');
 return {colored,navigationUnchanged:true,saved:true};
}

