/** Browser-gesture helpers. Only observation uses evaluate; drawing uses pointer/keyboard/UI. */
import {mkdir,writeFile} from 'node:fs/promises'
import {join} from 'node:path'
export function pilot(page,out) {
  const actions=[],cases=[]
  const point=(x,y)=>page.locator('.studio-canvas svg').first().evaluate((el,p)=>{const m=el.querySelector('g[transform]').getScreenCTM();return {x:m.a*p.x+m.c*p.y+m.e,y:m.b*p.x+m.d*p.y+m.f}},{x,y})
  const tool=async name=>{await page.getByRole('button',{name,exact:true}).click();actions.push({type:'tool',name})}
  const press=async key=>{await page.keyboard.press(key);actions.push({type:'key',key})}
  const drag=async(a,b)=>{const p=await point(...a),q=await point(...b);await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(q.x,q.y,{steps:16});const hint=await page.locator('.studio-canvas svg').first().textContent();await page.mouse.up();actions.push({type:'drag',a,b,hint})}
  const click=async(x,y)=>{const p=await point(x,y);await page.mouse.click(p.x,p.y);actions.push({type:'canvasClick',x,y})}
  const settle=async()=>{await page.locator('[data-testid=amp-state]').waitFor({state:'attached'});return JSON.parse(await page.locator('[data-testid=amp-state]').textContent()).report}
  const read=()=>page.evaluate(()=>window.__amplifierLab.read())
  const save=async(id,note)=>{const report=await settle(),raw=await read();const row={id,note,report,doc:raw.doc,actions:[...actions],operations:raw.operations};cases.push(row);await mkdir(out,{recursive:true});await writeFile(join(out,id+'.json'),JSON.stringify(row,null,2)+'\n');await page.mouse.move(800,30);await page.getByRole('tooltip').waitFor({state:'hidden'});await page.screenshot({path:join(out,id+'.png')});return report}
  const crossings=report=>{
    const points=[],lines=report.doc.lines
    for(let i=0;i<lines.length;i++)for(let j=0;j<i;j++){
      const a=lines[i].a,b=lines[j].a,ux=lines[i].b.x-a.x,uy=lines[i].b.y-a.y,vx=lines[j].b.x-b.x,vy=lines[j].b.y-b.y,den=ux*vy-uy*vx
      if(Math.abs(den)<1e-10)continue
      const dx=b.x-a.x,dy=b.y-a.y,t=(dx*vy-dy*vx)/den,s=(dx*uy-dy*ux)/den
      if(t>1e-5&&t<1-1e-5&&s>1e-5&&s<1-1e-5){const p={x:a.x+t*ux,y:a.y+t*uy};if(!points.some(q=>Math.hypot(q.x-p.x,q.y-p.y)<1e-7))points.push(p)}
    }
    return points
  }
  return {actions,cases,point,tool,press,drag,click,settle,read,save,crossings}
}
