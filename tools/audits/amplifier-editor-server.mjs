/** Local-only experimental API; not imported by Vite's production entry. */
import {createServer} from 'vite'
import {Worker} from 'node:worker_threads'
const server=await createServer({server:{host:'127.0.0.1',port:5186,strictPort:true},plugins:[{
  name:'amplifier-editor-lab',configureServer(vite){
    vite.middlewares.use('/__amplifier-study',async(req,res)=>{
      res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('Cache-Control','no-store')
      if(req.method!=='POST'){res.statusCode=405;res.end(JSON.stringify({error:'POST required'}));return}
      let worker,timer
      const reply=(status,data)=>{if(res.writableEnded)return;clearTimeout(timer);void worker?.terminate();res.statusCode=status;res.end(JSON.stringify(data))}
      try {
        const chunks=[];let size=0
        for await(const chunk of req){size+=chunk.length;if(size>512*1024)throw new Error('笔迹数据超过本轮验证上限');chunks.push(chunk)}
        const ink=JSON.parse(Buffer.concat(chunks).toString('utf8'))
        if(!Array.isArray(ink.circles)||!Array.isArray(ink.lines)||ink.circles.length+ink.lines.length>600)throw new Error('本轮验证最多接受 600 条圆或线')
        if(![...ink.circles.flatMap(c=>[c.x,c.y,c.r]),...ink.lines.flatMap(l=>[l.a.x,l.a.y,l.b.x,l.b.y])].every(x=>typeof x==='number'&&Number.isFinite(x)&&Math.abs(x)<100))throw new Error('笔迹坐标无效')
        worker=new Worker(new URL('./amplifier-editor-worker.mjs',import.meta.url))
        timer=setTimeout(()=>reply(408,{error:'识别超过 5 秒，已停止。请撤销最近一步或减少笔画后重试；画稿仍在。'}),5000)
        res.on('close',()=>{clearTimeout(timer);void worker?.terminate()})
        worker.once('message',message=>reply(message.ok?200:500,message.ok?message.result:{error:message.error}))
        worker.once('error',error=>reply(500,{error:String(error)}));worker.postMessage(ink)
      }catch(error){reply(400,{error:String(error?.message??error)})}
    })
  }
}]})
await server.listen();server.printUrls()
process.once('SIGINT',async()=>{await server.close();process.exit(0)})
