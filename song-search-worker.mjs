// Song search on its own thread. Searching 15,000 songs takes 5 to 50 ms, and getting ready for the first one 0.4 s;
// on the main thread every slide, tap and screen update would wait for it. This file is both sides: the server calls createSongSearch(); the thread runs the end.
import {Worker,isMainThread,parentPort,workerData} from 'node:worker_threads';
import {createSongStore} from './song-store.mjs';

// store: the server's own song store. It is opened first (it creates or updates the database), and it does the search
// itself if the thread cannot run, so song search always works.
export function createSongSearch({dataDir,store,workerFile=new URL(import.meta.url),restAfter=10*60_000}){
 let worker=null,ready=null,failures=0,closed=false,nextId=0,running=null,restTimer=null;const waiting=[];
 // Nobody has searched for ten minutes: the thread and its song list are let go, and start again with the next search.
 function restLater(){
  clearTimeout(restTimer);
  restTimer=setTimeout(()=>{if(running||waiting.length||!worker)return;const old=worker;worker=null;old.terminate();},restAfter);restTimer.unref();
 }
 function start(){
  const mine=new Worker(workerFile,{workerData:{songSearch:true,dataDir},resourceLimits:{maxYoungGenerationSizeMb:8,maxOldGenerationSizeMb:128}});worker=mine;mine.unref();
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
   running=job;restLater();worker.postMessage({id:job.id,args:job.args});
  }
 }
 return {
  async search(args,signal){
   await (ready??=store.ensureOpen().catch(err=>{ready=null;throw err;}));
   return new Promise((resolve,reject)=>{waiting.push({id:++nextId,args,signal,resolve,reject});next();});
  },
  // Opens the database (running any one-time migration) without booting the worker or loading typo tables until searched.
  async warm(){await store.ensureOpen();},
  // Songs were added or edited: the typo word lists are read again too.
  songsChanged(){worker?.postMessage({invalidate:true});},
  // A song was used or removed: its place in the list is brought up to date before the next search needs it.
  songsMoved(){worker?.postMessage({});},
  async close(){closed=true;clearTimeout(restTimer);const old=worker;worker=null;await old?.terminate();}
 };
}

if(!isMainThread&&workerData?.songSearch){
 const store=createSongStore({dataDir:workerData.dataDir});
 // Opening the song library asks for the whole list first, so the thread is ready by the time a word is typed.
 let idle;
 const prepareSoon=()=>{clearTimeout(idle);idle=setTimeout(()=>store.prepare().then(more=>{if(more)prepareSoon();},()=>{}),60);idle.unref();};
 parentPort.on('message',async({id,args,invalidate})=>{
  prepareSoon();
  if(invalidate)store.invalidate();
  if(!id)return;
  try{parentPort.postMessage({id,found:await store.search(args)});}
  catch(err){parentPort.postMessage({id,error:String(err?.message||err)});}
 });
}
