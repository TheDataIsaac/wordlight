// Crash recovery for Wordlight. Runs server.mjs and starts it again if it dies, with a growing wait between tries.
// It also notices a server that is still running but no longer answers (stuck in a loop or a deadlock), which would
// otherwise leave the screens frozen until someone used Task Manager: once the server has been up for a while, it asks
// /api/health every few seconds on 127.0.0.1, and ends the server after several answers in a row are missed.
//   - A server that exits with code 0, or any exit after Stop Wordlight, is a stop on purpose and is not restarted.
//   - If something else holds the port, nothing is started and nothing on the port is touched. It keeps checking, and
//     starts Wordlight once the port is free.
//   - The server keeps running if the supervisor itself is closed or killed (OBS keeps its screen).
import http from 'node:http';
import {spawn} from 'node:child_process';
import {appendFile,mkdir,open} from 'node:fs/promises';
import path from 'node:path';
import {addNotice} from '../../notices.mjs';
import {askToQuit,request,claimSupervisor,clearStop,emptyIfHuge,releaseSupervisor,rotateIfLarge,sleep,stopRequested,tailLines,updateState,whoIsThere,writeLog,SERVER_LOG_HARD,SERVER_LOG_MAX} from './shared.mjs';

const HEARTBEAT_MS=30_000;   // refresh the state file and keep server.log bounded (well under STALE_MS=60s)
const HEALTHY_MS=60_000;     // a server that ran this long was not crash-looping, so the wait starts over
const MAX_WAIT_MS=30_000;
const PORT_WAIT_MS=15_000;   // the longest wait between looks while the port is taken; it never gives up
// Hang check: asked every 5 s once the server has run 20 s; 4 missed answers in a row (about 20 s with no reply,
// 3 s allowed for each) end it. Tests pass shorter times in cfg.watch.
const WATCH={everyMs:5_000,graceMs:20_000,misses:4,timeoutMs:3_000};

// Returns an exit code: 0 stopped on purpose (or another supervisor is already running), 4 the data or log folder could not
// be written.
export async function supervise(cfg){
 const log=text=>writeLog(cfg,'supervisor',text);
 let claimed;
 try{claimed=await claimSupervisor(cfg,{pid:process.pid,port:cfg.port,child:0,restarts:0,started:Date.now()});}
 catch(err){console.error('Wordlight could not write to its data folder '+cfg.dataDir+': '+err.message);return 4;}
 if(!claimed){
  await log('Another supervisor is already running for '+cfg.dataDir+'. This one is exiting.');
  return 0;
 }
 await clearStop(cfg);
 // The data folder exists (the lock is in it); the log folder is made here, before the server's output file is opened.
 try{await mkdir(cfg.logDir,{recursive:true});}
 catch(err){
  console.error('Wordlight could not create its log folder '+cfg.logDir+': '+err.message);
  await releaseSupervisor(cfg);return 4;
 }
 await log('Supervisor started (pid '+process.pid+') for port '+cfg.port+', data folder '+cfg.dataDir+'.');
 let child=null,stopping=false,restarts=0;
 const shouldStop=async()=>stopping||await stopRequested(cfg);
 // Waits, but wakes up early when a stop is requested.
 async function pause(ms){
  for(const end=Date.now()+ms;Date.now()<end&&!await shouldStop();)await sleep(Math.min(500,end-Date.now()));
 }
 // Ends a server. Elsewhere than Windows, one too stuck to act on the first signal is ended outright three seconds later.
 function endServer(server){
  server.kill();
  if(process.platform!=='win32')setTimeout(()=>{if(child===server)server.kill('SIGKILL');},3000).unref();
 }
 // Ctrl+C in a foreground window: let the server finish its saves, and kill it only if it does not quit in 10 seconds.
 const onSignal=()=>{
  stopping=true;
  if(!child)return;
  askToQuit(cfg);
  setTimeout(()=>{if(child)endServer(child);},10_000).unref();
 };
 for(const signal of ['SIGINT','SIGTERM','SIGBREAK'])process.on(signal,onSignal);
 const heartbeat=setInterval(async()=>{
  if(!await updateState(cfg,{child:child?.pid||0,restarts}).catch(()=>true)){
   await log('Another supervisor took over the state file. This one is exiting; the server is left running.');
   process.exit(0);
  }
  if(await emptyIfHuge(cfg.serverLog,SERVER_LOG_HARD))await log('server.log passed '+SERVER_LOG_HARD/1e6+' MB while the server ran, so it was emptied.');
 },HEARTBEAT_MS);

 const watch={...WATCH,...cfg.watch};let misses=0,childStartedAt=0,hung=false,asking=false;
 const watchAgent=new http.Agent({keepAlive:true,maxSockets:2});
 const watchdog=setInterval(async()=>{
  // One question at a time, so a slow answer is never counted twice.
  if(asking)return;
  asking=true;try{await checkServer();}finally{asking=false;}
 },watch.everyMs);
 async function checkServer(){
  const watched=child;
  if(!watched?.pid||Date.now()-childStartedAt<watch.graceMs||await shouldStop()){misses=0;return;}
  const answer=await request(cfg,'GET','/api/health',watch.timeoutMs,watchAgent);
  if(child!==watched||await shouldStop())return;
  if(answer.body?.app==='wordlight'){misses=0;return;}
  if(++misses<watch.misses)return;
  misses=0;
  await log('Server (pid '+watched.pid+') is running but has not answered for about '+Math.round(watch.misses*watch.everyMs/1000)+' s ('+(answer.error||'status '+answer.status)+'). Ending it so it starts again.');
  hung=true;
  endServer(watched);
 }

 // One server run. Resolves when the process ends or cannot be started.
 async function runServer(){
  let file;
  try{
   await rotateIfLarge(cfg.serverLog,SERVER_LOG_MAX);
   await appendFile(cfg.serverLog,'--- '+new Date().toISOString()+' starting server ---\n');
   file=await open(cfg.serverLog,'a');
  }catch(err){
   // Reported like a crash: it is logged, and the supervisor tries again after the usual wait.
   return {code:-1,reason:'the server log could not be opened: '+err.message};
  }
  const ended=new Promise(resolve=>{
   // The server writes straight into server.log. A pipe to this process would break the server if the supervisor died.
   childStartedAt=Date.now();
   try{child=spawn(cfg.node,[path.join(cfg.root,'server.mjs')],{cwd:cfg.root,detached:true,windowsHide:true,stdio:['ignore',file.fd,file.fd],env:{...process.env,WORDLIGHT_PORT:String(cfg.port),WORDLIGHT_DATA_DIR:cfg.dataDir}});}
   catch(err){resolve({code:-1,reason:err.message});return;}
   child.once('error',err=>resolve({code:-1,reason:err.message}));
   child.once('exit',(code,signal)=>resolve({code,reason:signal?'signal '+signal:'code '+code}));
  });
  await file.close();
  if(child?.pid){await log('Started server (pid '+child.pid+') on port '+cfg.port+'.');await updateState(cfg,{child:child.pid,restarts}).catch(()=>{});}
  const result=await ended;
  child=null;await updateState(cfg,{child:0}).catch(()=>{});
  return result;
 }

 const portWaitMax=cfg.portWaitMs||PORT_WAIT_MS;
 let wait=1000,portTries=0;
 try{
  while(!await shouldStop()){
   const there=await whoIsThere(cfg);
   if(there.kind!=='nothing'){
    // supervisor.json says why nothing is running, for anyone who looks.
    if(!portTries)await updateState(cfg,{waiting:'port-in-use'}).catch(()=>{});
    // The first few looks are logged, then about one every five minutes, so a port held for days does not fill the log.
    wait=Math.min(wait,portWaitMax);
    if(++portTries<=5||portTries%20===0)await log('Port '+cfg.port+' is taken ('+(there.why||'a Wordlight is running there')+'). Not starting; trying again in '+wait/1000+' s (try '+portTries+').');
    await pause(wait);wait=Math.min(wait*2,portWaitMax);continue;
   }
   if(portTries){portTries=0;wait=1000;await updateState(cfg,{waiting:undefined}).catch(()=>{});}
   const startedAt=Date.now(),result=await runServer(),ranMs=Date.now()-startedAt;
   if(result.code===0||await shouldStop()){await log('Server stopped on purpose ('+result.reason+'). Supervisor exiting.');break;}
   restarts++;
   if(ranMs>=HEALTHY_MS)wait=1000;
   const tail=await tailLines(cfg.serverLog,3);
   await log('Server stopped unexpectedly ('+result.reason+') after '+Math.round(ranMs/1000)+' s. Restart '+restarts+' in '+wait/1000+' s.'+(tail?' Last server output:\n'+tail:''));
   // The studio says so once the server is back, so the operator knows why the screens paused.
   const at=new Date().toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
   await addNotice(cfg.dataDir,{kind:'recovery',level:'warning',text:'Wordlight '+(hung?'stopped responding':'stopped unexpectedly')+' at '+at+' and was started again by itself. The screens kept their last slide meanwhile.'}).catch(()=>{});
   hung=false;
   await pause(wait);wait=Math.min(wait*2,MAX_WAIT_MS);
  }
 }finally{
  clearInterval(heartbeat);clearInterval(watchdog);watchAgent.destroy();
  for(const signal of ['SIGINT','SIGTERM','SIGBREAK'])process.off(signal,onSignal);
  await releaseSupervisor(cfg);await clearStop(cfg);
 }
 return 0;
}
