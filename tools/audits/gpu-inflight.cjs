async page => {
  const url = new URL(page.url()).searchParams.get('worker');
  if (!url) throw new Error('Set worker to the compiled nested.worker URL');
  const response = await page.request.get(url);
  if (!response.ok()) throw new Error('Compiled worker unavailable');
  await page.addInitScript(source => {
    const prefix = `(()=>{const post=self.postMessage.bind(self),contexts=[],original=OffscreenCanvas.prototype.getContext;let job=-1;self.addEventListener('message',e=>{if(e.data?.kind==='render')job=e.data.id});OffscreenCanvas.prototype.getContext=function(type,options){const gl=original.call(this,type,options);if(type!=='webgl2'||!gl)return gl;const syncs=new Set(),queries=new Set(),record={syncs,queries,maxSyncs:0,maxQueries:0};contexts.push(record);for(const [create,remove,set,max]of[['fenceSync','deleteSync',syncs,'maxSyncs'],['createQuery','deleteQuery',queries,'maxQueries']]){const make=gl[create].bind(gl),drop=gl[remove].bind(gl);gl[create]=(...args)=>{const item=make(...args);if(item){set.add(item);record[max]=Math.max(record[max],set.size);if(create==='fenceSync')post({kind:'gpu-probe',id:-1,event:'submit',job})}return item};gl[remove]=item=>{set.delete(item);return drop(item)}}return gl};self.postMessage=(message,...rest)=>{if(message.kind==='disposed')for(const r of contexts)post({kind:'gpu-probe',id:-1,event:'released',syncs:r.syncs.size,queries:r.queries.size,maxSyncs:r.maxSyncs,maxQueries:r.maxQueries});return post(message,...rest)}})();\n`;
    const replacement = URL.createObjectURL(new Blob([prefix, source], { type: 'text/javascript' })), Native = window.Worker;
    window.Worker = class extends Native { constructor(url, options) { super(String(url).includes('nested.worker-') ? replacement : url, options) } };
  }, await response.text());
  await page.goto(page.url());
  return page.evaluate(() => window.gpuRapidCancel());
}
