// Song search on its own thread. Searching 15,000 songs takes 0.1 to 0.8 s, and on the main thread every slide, tap
// and screen update would wait for it. This file is both sides: the server calls createSongSearch(); the thread runs the end.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createSongStore} from './song-store.mjs';

// store: the server's own song store. It is opened first (it creates or updates the database), and it does the search
// itself if the thread cannot run, so song search always works.
export function createSongSearch({dataDir,store,workerFile=new URL(import.meta.url)}){
 let worker=null,ready=null,failures=0,closed=false,nextId=0,running=null;const waiting=[];
 function start(){
  const mine=new Worker(workerFile,{workerData:{songSearch:true,dataDir}});worker=mine;mine.unref();
  const ended=err=>{
   if(worker!==mine)return;worker=null;
   if(closed)return;
   failures++;console.error('Song search thread stopped: '+(err?.message||err));
   if(running){const job=running;running=null;store.search(job.args).then(job.resolve,job.reject);}
   next();
  };
  mine.on('message',m=>{
   if(!running||m.id!==running.id)return;
   const job=running;running=null;
   // A search the thread could not do is done here instead, which also gives the store's own error message.
   if(m.error)store.search(job.args).then(job.resolve,job.reject);else job.resolve(m.found);
   next();
  });
  mine.on('error',ended);mine.on('exit',code=>ended('exit code '+code));
 }
 function next(){
  while(!running&&waiting.length){
   const job=waiting.shift();
   // The operator has typed on, so nobody is waiting for this answer.
   if(job.signal?.aborted){job.resolve({total:0,items:[]});continue;}
   if(!worker&&failures<3&&!closed)start();
   if(!worker){store.search(job.args).then(job.resolve,job.reject);continue;}
   running=job;worker.postMessage({id:job.id,args:job.args});
  }
 }
 return {
  async search(args,signal){
   await (ready??=store.ensureOpen().catch(err=>{ready=null;throw err;}));
   return new Promise((resolve,reject)=>{waiting.push({id:++nextId,args,signal,resolve,reject});next();});
  },
  // Opens the thread and reads its word lists, so the first search of the service is as quick as the rest.
  async warm(){await store.ensureOpen();if(!worker&&!closed)start();worker?.postMessage({newWords:true});},
  // Songs were added or edited: the word lists used to correct typing mistakes are read again.
  songsChanged(){worker?.postMessage({newWords:true});},
  async close(){closed=true;const old=worker;worker=null;await old?.terminate();}
 };
}

if(!isMainThread&&workerData?.songSearch){
 const store=createSongStore({dataDir:workerData.dataDir});
 parentPort.on('message',async({id,args,newWords})=>{
  if(newWords){await store.warm().catch(()=>{});return;}
  try{parentPort.postMessage({id,found:await store.search(args)});}
  catch(err){parentPort.postMessage({id,error:String(err?.message||err)});}
 });
}
