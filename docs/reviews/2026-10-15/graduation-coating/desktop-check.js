async (page) => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:5184/tests/fixtures/dimension.html');
 await page.getByRole('button',{name:'球域 #1',exact:true}).click();
 await page.getByRole('button',{name:'应用配色',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('[data-paint-controls]')?.textContent.includes('配色额度 0.57'));
 await page.screenshot({path:'F:/temp/codex/coating-browser/desktop-final.png'});
 await page.keyboard.press('Control+z');
 const undo=await page.evaluate(()=>window.dimensionFixture.studio.getState().undo.length);
 if(undo!==0)throw new Error('Desktop undo failed');
 await page.keyboard.press('Control+Shift+z');
 await page.evaluate(()=>{const f=window.dimensionFixture,g=f.game(),id=g.state.designOrder.find(id=>g.state.designs[id].name==='炎面');f.studio.getState().load(id);f.studio.getState().select([f.studio.getState().doc.shapes[0].id]);});
 await page.getByRole('spinbutton',{name:'起点（%）',exact:true}).fill('25');
 await page.getByRole('spinbutton',{name:'终点（%）',exact:true}).fill('75');
 await page.getByRole('spinbutton',{name:'着色强度',exact:true}).fill('60');
 await page.getByRole('button',{name:'应用配色',exact:true}).click();
 await page.getByRole('button',{name:'保存',exact:true}).click();
 await page.waitForFunction(()=>Math.abs((window.dimensionFixture.studio.getState().savedDoc?.shapes[0].paint?.[0]?.from??0)-.25)<1e-10);
 await page.waitForFunction(()=>document.querySelector('[data-paint-controls]')?.textContent.includes('配色额度'));
 await page.screenshot({path:'F:/temp/codex/coating-browser/desktop-planar-final.png'});
 const output=await page.evaluate(()=>{const f=window.dimensionFixture,s=f.studio.getState();return f.game().economicForDesign(s.designId).total.toString();});
 await page.evaluate(()=>{const f=window.dimensionFixture;f.ui.setState(s=>({settings:{...s.settings,sigilPreviews:false}}));});
 const disabled=await page.evaluate(()=>{const f=window.dimensionFixture,s=f.studio.getState();return {output:f.game().economicForDesign(s.designId).total.toString(),editor:!!document.querySelector('[data-paint-controls]')};});
 if(output!==disabled.output||!disabled.editor)throw new Error('Preview policy changed production');
 await page.getByRole('button',{name:'研究',exact:true}).first().click();
 await page.getByRole('button',{name:'染色支线',exact:true}).click();
 await page.getByRole('button',{name:/^同色成核精研/}).click();
 await page.getByRole('button',{name:'核对当前作品的下一级收益',exact:true}).click();
 await page.waitForFunction(()=>document.querySelector('.paint-refinement')?.textContent.includes('实际增长'));
 const marginal=await page.locator('.paint-refinement').innerText();
 await page.screenshot({path:'F:/temp/codex/coating-browser/desktop-refinement-final.png'});
 if(errors.length)throw new Error(errors.join('\n'));
 return {desktopUndo:true,partialPaintSaved:true,previewsOffProductionUnchanged:true,marginal,pageErrors:errors};
}

