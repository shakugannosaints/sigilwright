import {parentPort} from 'node:worker_threads'
import {inspectInk} from './amplifier-editor-recognition.mjs'
parentPort.on('message',ink=>{try{parentPort.postMessage({ok:true,result:inspectInk(ink)})}catch(error){parentPort.postMessage({ok:false,error:String(error?.stack??error)})}})
