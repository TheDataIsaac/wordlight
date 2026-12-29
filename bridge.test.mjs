// Starts the real companion server on a test port with a throwaway data folder and checks the hosted-studio bridge.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,readdir,open} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {DEFAULT,snapshot} from './dist/core.mjs';
import {describeViewers} from './dist/bridge.mjs';
import {newSong,editSong} from './dist/songs.mjs';
const port=18781,hosted='https://studio.example.org',base='http://127.0.0.1:'+port;
let server,dataDir,code;
// node's fetch cannot set Host or Origin freely, so use http.request.
function request(method,pathname,{headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:typeof body==='string'?body:JSON.stringify(body);
  const req=http.request({host:'127.0.0.1',port,method,path:pathname,headers:{Host:'127.0.0.1:'+port,...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...headers}},res=>{
   let text='';res.on('data',c=>text+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:text?JSON.parse(text):null}));
  });
  req.on('error',reject);if(data)req.write(data);req.end();
 });
}
const live=(updated,text='Bridge slide')=>({...snapshot({...structuredClone(DEFAULT),passage:text}),blank:false,updated});
// Starts the server on the data folder and waits until it answers with the pairing code.
async function startServer(){
 server=spawn(process.execPath,['server.mjs'],{cwd:path.dirname(fileURLToPath(import.meta.url)),env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_BRIDGE_ORIGINS:hosted,WORDLIGHT_BIBLE_SEEDS:path.join(dataDir,'none'),WORDLIGHT_FREESHOW_DATA:path.join(dataDir,'none'),WORDLIGHT_FREESHOW_INDEX:path.join(dataDir,'none','index.json'),WORDLIGHT_FREESHOW_SHOWS:path.join(dataDir,'none')},stdio:'ignore'});
 code=undefined;
 for(let i=0;i<50;i++){try{const r=await request('GET','/api/bridge/code');if(r.status===200){code=r.body.code;break;}}catch{}await new Promise(r=>setTimeout(r,100));}
}
before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-bridge-test-'));
 await startServer();
 assert.match(code,/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
});
after(async()=>{server.kill();await new Promise(r=>setTimeout(r,200));await rm(dataDir,{recursive:true,force:true,maxRetries:20,retryDelay:250});});
test('Only the local studio can read the pairing code; it is saved in the data folder',async()=>{
 assert.equal((await request('GET','/api/bridge/code',{headers:{Origin:hosted}})).status,403);
 assert.equal((await request('GET','/api/bridge/code',{headers:{Origin:'https://evil.example'}})).status,403);
 assert.equal((await request('GET','/api/bridge/code',{headers:{Origin:base}})).body.code,code);
 assert.equal(JSON.parse(await readFile(path.join(dataDir,'bridge.json'),'utf8')).code,code);
});
test('Preflight answers only the allowed hosted origin, including Private Network Access',async()=>{
 const ok=await request('OPTIONS','/api/bridge/live',{headers:{Origin:hosted,'Access-Control-Request-Method':'POST','Access-Control-Request-Private-Network':'true'}});
 assert.equal(ok.status,204);assert.equal(ok.headers['access-control-allow-origin'],hosted);assert.equal(ok.headers['access-control-allow-private-network'],'true');
 assert.match(ok.headers['access-control-allow-headers'],/Authorization/);
 for(const origin of ['https://evil.example','http://studio.example.org','https://studio.example.org.evil.example','null']){
  const bad=await request('OPTIONS','/api/bridge/live',{headers:{Origin:origin,'Access-Control-Request-Private-Network':'true'}});
  assert.equal(bad.status,403,origin);assert.equal(bad.headers['access-control-allow-origin'],undefined);
 }
});
test('The hosted studio needs the pairing code; wrong origins and DNS-rebinding hosts are refused',async()=>{
 assert.equal((await request('GET','/api/bridge/status',{headers:{Origin:hosted}})).status,401);
 assert.equal((await request('GET','/api/bridge/status',{headers:{Origin:hosted,Authorization:'Bearer AAAA-BBBB-CCCC'}})).status,401);
 const ok=await request('GET','/api/bridge/status',{headers:{Origin:hosted,Authorization:'Bearer '+code}});
 assert.equal(ok.status,200);assert.equal(ok.body.paired,true);assert.equal(ok.headers['access-control-allow-origin'],hosted);
 assert.equal((await request('POST','/api/bridge/live',{headers:{Origin:'https://evil.example',Authorization:'Bearer '+code},body:{live:live(Date.now())}})).status,403);
 assert.equal((await request('GET','/api/bridge/status',{headers:{Host:'evil.example:'+port,Origin:hosted,Authorization:'Bearer '+code}})).status,403);
 // The existing state API still refuses other origins, so a hosted page cannot replace shows.
 assert.equal((await request('POST','/api/state',{headers:{Origin:hosted},body:{library:null}})).status,403);
});
test('Paired live updates reach output streams, are saved, and never replace a newer screen',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 const events=await new Promise(resolve=>{const req=http.get({host:'127.0.0.1',port,path:'/api/events?view=lower',headers:{Host:'127.0.0.1:'+port}},res=>{const seen=[];res.on('data',c=>seen.push(String(c)));resolve({seen,req});});});
 await new Promise(r=>setTimeout(r,100));
 assert.equal((await request('GET','/api/bridge/status',{headers:auth})).body.viewers.lower,1);
 const t=Date.now()+1000,sent=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(t,'From hosted')}});
 assert.equal(sent.status,200);await new Promise(r=>setTimeout(r,150));
 assert.ok(events.seen.join('').includes('From hosted'),'output stream received it');
 // A screen change saves only the screen (live.json), never every show.
 const saved=JSON.parse(await readFile(path.join(dataDir,'live.json'),'utf8'));assert.equal(saved.live.updated,t);
 const stale=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(t-5,'Older')}});
 assert.equal(stale.status,409);assert.equal(stale.body.liveUpdated,t);
 assert.equal((await request('GET','/api/state')).body.live.updated,t,'older state was ignored');
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:{schema:1,slides:[{}],index:0}}})).status,400);
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:'{broken'})).status,400);
 const library=(await request('GET','/api/state')).body.library;
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(t+10),library:{format:'wordlight-library',version:1,shows:[]}}})).status,200);
 assert.deepEqual((await request('GET','/api/state')).body.library,library,'the bridge never changes shows');
 events.req.destroy();
});
test('A connected graphics page is counted and named in the studio status, and uncounted when it closes',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 const open=view=>new Promise(resolve=>{const req=http.get({host:'127.0.0.1',port,path:'/api/events?view='+view,headers:{Host:'127.0.0.1:'+port}},()=>resolve(req));});
 const graphics=await open('graphics');await new Promise(r=>setTimeout(r,100));
 const hostedView=(await request('GET','/api/bridge/status',{headers:auth})).body.viewers,localView=(await request('GET','/api/bridge/code')).body.viewers;
 assert.deepEqual([hostedView.output,hostedView.lower,hostedView.graphics],[0,0,1]);assert.equal(localView.graphics,1);
 assert.equal(describeViewers(hostedView),'1 graphics page connected');assert.equal(describeViewers(localView),'1 graphics page connected');
 graphics.destroy();await new Promise(r=>setTimeout(r,200));
 assert.equal(describeViewers((await request('GET','/api/bridge/code')).body.viewers),'no output pages connected');
});
test('A paired web studio can read the current screen without changing it',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 const before=(await request('GET','/api/state',{headers:{Origin:base}})).body.live;
 const read=await request('GET','/api/bridge/live',{headers:auth});
 assert.equal(read.status,200);assert.equal(read.headers['access-control-allow-origin'],hosted);assert.equal(read.body.live.updated,before.updated);
 assert.equal((await request('GET','/api/state',{headers:{Origin:base}})).body.live.updated,before.updated,'reading changed nothing');
 assert.equal((await request('GET','/api/bridge/live',{headers:{Origin:hosted,Authorization:'Bearer AAAA-BBBB-CCCC'}})).status,401);
});
test('A Hide or Blackout made in the local studio is not undone by a web studio Send from the older screen',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 await request('GET','/api/bridge/live',{headers:auth});
 const start=(await request('GET','/api/state')).body.live.updated;
 const shown=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(start+1000,'Web verse 1')}});
 assert.equal(shown.status,200);
 const blackout=await request('POST','/api/state',{headers:{Origin:base},body:{base:shown.body.liveUpdated,liveOp:{blank:true,blankBlack:true}}});
 assert.equal(blackout.status,200);
 // The web studio had not seen the blackout: its Next is refused and the screen stays black.
 const stale=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(start+2000,'Web verse 2')}});
 assert.equal(stale.status,409);assert.match(stale.body.error,/hidden from another studio/);
 let now=(await request('GET','/api/state')).body.live;
 assert.equal(now.blank,true);assert.equal(now.blankBlack,true);
 // Its next status check shows it the black screen; a Show pressed after that is the operator's choice and goes through.
 assert.equal((await request('GET','/api/bridge/live',{headers:auth})).body.live.blankBlack,true);
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(start+3000,'Web verse 2')}})).status,200);
 now=(await request('GET','/api/state')).body.live;
 assert.equal(now.blank,false);assert.ok(JSON.stringify(now).includes('Web verse 2'));
 // A Hide the web studio made itself is its own to undo.
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:{...live(start+4000,'Web verse 2'),blank:true}}})).status,200);
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(start+5000,'Web verse 3')}})).status,200);
 // Once the web studio has seen a local Hide, switching the lower third while hidden does not make its Show stale.
 const hidden=await request('POST','/api/state',{headers:{Origin:base},body:{base:start+5000,liveOp:{blank:true}}});
 assert.equal(hidden.status,200);
 assert.equal((await request('GET','/api/bridge/live',{headers:auth})).body.live.blank,true);
 for(const visible of [false,true])assert.equal((await request('POST','/api/lower-third',{headers:{Origin:base},body:{visible}})).status,200);
 const later=(await request('GET','/api/state')).body.live.updated;
 assert.ok(later>hidden.body.updated,'the lower third change moved the screen on');
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(later+1000,'Web verse 4')}})).status,200);
 const updated=async()=>(await request('GET','/api/state')).body.live.updated;
 const lowerThirdTwice=async()=>{for(const visible of [false,true])assert.equal((await request('POST','/api/lower-third',{headers:{Origin:base},body:{visible}})).status,200);};
 // A local Hide followed by a lower third change, which the web studio has not seen: its Show is still refused.
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:await updated(),liveOp:{blank:true}}})).status,200);
 await lowerThirdTwice();
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(await updated()+1000,'Web verse 5')}})).status,409);
 // The web studio's own Hide, then a lower third change here: its Show needs no new check.
 await request('GET','/api/bridge/live',{headers:auth});
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:{...live(await updated()+1000,'Web verse 5'),blank:true}}})).status,200);
 await lowerThirdTwice();
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(await updated()+1000,'Web verse 6')}})).status,200);
 // A web studio step made while it shows the screen hidden does not turn a local Blackout into a plain Hide.
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:{...live(await updated()+1000,'Web verse 6'),blank:true}}})).status,200);
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:await updated(),liveOp:{blank:true,blankBlack:true}}})).status,200);
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:{...live(await updated()+1000,'Web verse 7'),blank:true}}})).status,409);
 assert.equal((await request('GET','/api/state')).body.live.blankBlack,true);
});
test('Clear words made in the local studio is not undone by a web studio that has not seen it',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},now=async()=>(await request('GET','/api/state')).body.live;
 await request('GET','/api/bridge/live',{headers:auth});
 const send=async(text,extra={})=>request('POST','/api/bridge/live',{headers:auth,body:{live:{...live((await now()).updated+1000,text),...extra}}});
 assert.equal((await send('Words up')).status,200);
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:(await now()).updated,liveOp:{clearText:true}}})).status,200);
 const stale=await send('Words back');
 assert.equal(stale.status,409);assert.match(stale.body.error,/words were cleared/);assert.equal((await now()).clearText,true);
 // A Send that keeps the words cleared, or hides the screen, undoes nothing.
 assert.equal((await send('Words up',{clearText:true})).status,200);
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:(await now()).updated,liveOp:{clearText:false}}})).status,200);
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:(await now()).updated,liveOp:{clearText:true}}})).status,200);
 assert.equal((await send('Words back')).status,409);
 // Once the web studio has seen the cleared screen, its next slide is the operator's choice.
 assert.equal((await request('GET','/api/bridge/live',{headers:auth})).body.live.clearText,true);
 assert.equal((await send('Words back')).status,200);assert.equal((await now()).clearText,false);
});
test('A web studio whose clock is ten minutes fast does not shut out the others',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 await request('GET','/api/bridge/live',{headers:auth});
 // Earlier tests numbered screens a little ahead of the clock; wait until the clock has passed them.
 for(let i=0;i<150&&(await request('GET','/api/state')).body.live.updated>=Date.now();i++)await new Promise(r=>setTimeout(r,100));
 const fast=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(Date.now()+600_000,'Fast clock')}});
 assert.equal(fast.status,200);assert.ok(fast.body.liveUpdated<=Date.now(),'numbered by this computer');
 await new Promise(r=>setTimeout(r,5));
 const right=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(Date.now(),'Right clock')}});
 assert.equal(right.status,200);assert.ok(right.body.liveUpdated>fast.body.liveUpdated);
 assert.ok(JSON.stringify((await request('GET','/api/state')).body.live).includes('Right clock'));
});
test('With a base, each web studio is judged by the screen it saw itself, not by what another one has read',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},read=async()=>(await request('GET','/api/bridge/live',{headers:auth})).body.live.updated;
 const send=(from,text,at=Date.now()+600_000)=>request('POST','/api/bridge/live',{headers:auth,body:{base:from,live:live(at,text)}});
 const seenByA=await read();
 const black=await request('POST','/api/state',{headers:{Origin:base},body:{base:seenByA,liveOp:{blank:true,blankBlack:true}}});
 assert.equal(black.status,200);
 // Studio B looks at the black screen. That must not let studio A, which has not, take the Blackout off.
 const seenByB=await read();
 const stale=await send(seenByA,'From A');
 assert.equal(stale.status,409);assert.equal(stale.body.liveUpdated,seenByB);
 assert.equal((await request('GET','/api/state')).body.live.blankBlack,true);
 // B did see it, so its Show goes up, even from a slow clock; A's next Send from the old screen is still refused.
 assert.equal((await send(seenByB,'From B',1000)).status,200);
 assert.equal((await send(seenByB,'From A')).status,409);
 // A lower third switched here meanwhile is no reason to refuse the next slide, and it stays as it was set.
 const seen=await read(),visible=false;
 assert.equal((await request('POST','/api/lower-third',{headers:{Origin:base},body:{visible}})).status,200);
 assert.equal((await send(seen,'Next from B')).status,200);
 const now=(await request('GET','/api/state')).body.live;
 assert.ok(JSON.stringify(now).includes('Next from B'));assert.equal(now.lowerThird.visible,visible);
 for(const bad of ['soon',null,-1])assert.equal((await send(bad,'Bad base')).status,409,String(bad));
});
test('A web studio that has not read the screen here yet (base 0) is asked to sync first; its Hide still works',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},now=async()=>(await request('GET','/api/state')).body.live;
 const send=(from,extra={})=>request('POST','/api/bridge/live',{headers:auth,body:{base:from,live:{...live(Date.now(),'Cached deck'),...extra}}});
 await request('POST','/api/state',{headers:{Origin:base},body:{live:live(Date.now(),'Local deck'),base:(await now()).updated}});
 const refused=await send(0);
 assert.equal(refused.status,409);assert.match(refused.body.error,/Syncing with the local app/);assert.ok(JSON.stringify(refused.body.live).includes('Local deck'));
 assert.equal((await now()).blank,false);
 const hide=await send(0,{blank:true});
 assert.equal(hide.status,200);assert.equal(hide.body.hideOnly,true);assert.ok(['pending','retrying'].includes(hide.body.saveState));
 const after=await now();assert.equal(after.blank,true);assert.ok(JSON.stringify(after).includes('Local deck'),'the slides here stay');
});
test('A Hide, Blackout or Clear words from an old web studio screen acts on the slides here and never swaps them',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},now=async()=>(await request('GET','/api/state')).body.live;
 const local=async(text,extra={})=>{const r=await request('POST','/api/state',{headers:{Origin:base},body:{live:{...live(Date.now(),text),...extra},base:(await now()).updated}});assert.equal(r.status,200);return r.body.updated;};
 const send=(extra,from,at=Date.now())=>request('POST','/api/bridge/live',{headers:auth,body:{...(from===undefined?{}:{base:from}),live:{...live(at,'Stale web deck'),...extra}}});
 for(const withBase of [true,false])for(const [extra,expected] of [[{blank:true},[true,false,false]],[{blank:true,blankBlack:true},[true,true,false]],[{clearText:true},[false,false,true]]]){
  const old=await local('Before'),updated=await local('Local sermon');
  const answer=await send(extra,withBase?old:undefined,withBase?Date.now():updated-1),screen=await now(),name=JSON.stringify([withBase,extra]);
  assert.equal(answer.status,200,name);assert.ok(answer.body.liveUpdated>updated,name);assert.equal(answer.body.live.updated,answer.body.liveUpdated);
  assert.deepEqual([screen.blank,!!screen.blankBlack,!!screen.clearText],expected,name);
  assert.ok(JSON.stringify(screen).includes('Local sermon')&&!JSON.stringify(screen).includes('Stale web deck'),name);
 }
 // It never weakens what is already hidden: an old Hide does not turn a Blackout into a Hide, and an old Clear words
 // does not bring a hidden slide back.
 const old=await local('Before');await local('Kept black',{blank:true,blankBlack:true});
 for(const from of [old,0])for(const extra of [{blank:true},{clearText:true}])assert.equal((await send(extra,from)).status,409);
 let screen=await now();assert.deepEqual([screen.blank,screen.blankBlack],[true,true]);
 await local('Kept hidden',{blank:true});assert.equal((await send({clearText:true},old)).status,409);screen=await now();assert.equal(screen.blank,true);
 // Without a base, its next Show from the same old slides is refused too, until it has looked at the screen here.
 const updated=await local('Local again');assert.equal((await send({blank:true},undefined,updated+500)).status,200);
 assert.ok(JSON.stringify(await now()).includes('Local again'));
 assert.equal((await send({},undefined,(await now()).updated+500)).status,409);assert.equal((await now()).blank,true);
 await request('GET','/api/bridge/live',{headers:auth});assert.equal((await send({},undefined,(await now()).updated+500)).status,200);
});
test('A web studio that sends a base never vouches for an older one that does not',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},now=async()=>(await request('GET','/api/state')).body.live;
 const unbased=async text=>request('POST','/api/bridge/live',{headers:auth,body:{live:live((await now()).updated+500,text)}});
 await request('GET','/api/bridge/live',{headers:auth});assert.equal((await unbased('From B')).status,200);
 const black=await request('POST','/api/state',{headers:{Origin:base},body:{base:(await now()).updated,liveOp:{blank:true,blankBlack:true}}});assert.equal(black.status,200);
 // Studio A reads the black screen; studio B, the older kind, has not.
 const seen=(await request('GET','/api/bridge/live?based=1',{headers:auth})).body.live.updated;
 assert.equal((await unbased('B undoes it')).status,409);assert.equal((await now()).blankBlack,true);
 // Neither does a Blackout that A sends itself.
 const show=await request('POST','/api/bridge/live',{headers:auth,body:{base:seen,live:live(Date.now(),'From A')}});
 assert.equal(show.status,200);assert.equal(show.body.saveState,'saved');
 const hide=await request('POST','/api/bridge/live',{headers:auth,body:{base:show.body.liveUpdated,live:{...live(Date.now(),'From A'),blank:true,blankBlack:true}}});
 assert.equal(hide.status,200);assert.equal(hide.body.hideOnly,undefined,'made from the newest screen, so it is taken whole');
 assert.equal((await unbased('B undoes it')).status,409);assert.equal((await now()).blankBlack,true);
 await request('GET','/api/bridge/live',{headers:auth});assert.equal((await unbased('B has looked')).status,200);
});
test('A web studio Hide is answered at once while the saved screen is locked',{skip:process.platform!=='win32'&&'only Windows refuses to replace an open file'},async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code},seen=(await request('GET','/api/bridge/live',{headers:auth})).body.live.updated;
 const held=await open(path.join(dataDir,'live.json'),'r');
 try{
  const started=Date.now(),hide=await request('POST','/api/bridge/live',{headers:auth,body:{base:seen,live:{...live(Date.now(),'B has looked'),blank:true}}});
  assert.equal(hide.status,200);assert.equal(hide.body.saveState,'pending');assert.ok(Date.now()-started<700,'answered after '+(Date.now()-started)+' ms');
 }finally{await held.close();}
});
test('A local Blackout is not held up by a web studio Send that is still waiting to be saved',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 await request('GET','/api/bridge/live',{headers:auth});
 const start=(await request('GET','/api/state')).body.live.updated;
 // Another program (antivirus, a backup) has the saved screen open, so saving the web studio's slide has to keep trying.
 const held=await open(path.join(dataDir,'live.json'),'r');
 try{
  const sent=request('POST','/api/bridge/live',{headers:auth,body:{live:live(start+1000,'Web slow save')}});
  let now;for(let i=0;i<100&&!JSON.stringify(now||'').includes('Web slow save');i++){now=(await request('GET','/api/state')).body.live;await new Promise(r=>setTimeout(r,10));}
  assert.ok(JSON.stringify(now).includes('Web slow save'),'the web slide is on screen while its save waits');
  const started=Date.now();
  const black=request('POST','/api/state',{headers:{Origin:base},body:{base:start+1000,liveOp:{blank:true,blankBlack:true}}});
  for(let i=0;i<100&&!now.blankBlack;i++){now=(await request('GET','/api/state')).body.live;if(!now.blankBlack)await new Promise(r=>setTimeout(r,10));}
  assert.equal(now.blankBlack,true);assert.ok(Date.now()-started<400,'Blackout on screen after '+(Date.now()-started)+' ms');
  assert.equal((await sent).status,200);assert.equal((await black).status,200);
 }finally{await held.close();}
});
test('A Hide from before or right after a restart is not undone by a web studio that has not checked in since',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 const restart=async()=>{server.kill();await new Promise(r=>server.once('exit',r));await startServer();};
 const savedScreen=async()=>JSON.parse(await readFile(path.join(dataDir,'live.json'),'utf8')).live;
 const waitSaved=async check=>{for(let i=0;i<100&&!check(await savedScreen().catch(()=>({})));i++)await new Promise(r=>setTimeout(r,20));assert.ok(check(await savedScreen()),'the screen was saved');};
 // A slide is up and saved when Wordlight restarts.
 await request('GET','/api/bridge/live',{headers:auth});
 let now=(await request('GET','/api/state')).body.live.updated;
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(now+1000,'Before restart')}})).status,200);
 await waitSaved(l=>!l.blank&&JSON.stringify(l).includes('Before restart'));
 await restart();
 // Blackout right after the restart: the web studio was open across it and has not checked in yet.
 now=(await request('GET','/api/state')).body.live.updated;
 assert.equal((await request('POST','/api/state',{headers:{Origin:base},body:{base:now,liveOp:{blank:true,blankBlack:true}}})).status,200);
 now=(await request('GET','/api/state')).body.live.updated;
 let stale=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(now+1000,'Web after restart')}});
 assert.equal(stale.status,409);assert.match(stale.body.error,/hidden from another studio/);
 // The Blackout is saved, and Wordlight restarts again onto the black screen: still refused until the web studio looks.
 await waitSaved(l=>l.blankBlack===true);
 await restart();
 now=(await request('GET','/api/state')).body.live.updated;
 stale=await request('POST','/api/bridge/live',{headers:auth,body:{live:live(now+1000,'Web after second restart')}});
 assert.equal(stale.status,409);assert.equal((await request('GET','/api/state')).body.live.blankBlack,true);
 // Once it has seen the black screen, a Show is the operator's choice and goes through.
 assert.equal((await request('GET','/api/bridge/live',{headers:auth})).body.live.blankBlack,true);
 assert.equal((await request('POST','/api/bridge/live',{headers:auth,body:{live:live(now+2000,'Web after checking')}})).status,200);
});
test('A paired web studio can search, open and save songs and read installed Bibles, and nothing else',async()=>{
 const auth={Origin:hosted,Authorization:'Bearer '+code};
 const saved=await request('POST','/api/bridge/songs/library',{headers:auth,body:{song:editSong(newSong('Bridge Song'),{lyrics:'[Verse 1]\nHello',arrangement:'Verse 1'})}});
 assert.equal(saved.status,201);assert.equal(saved.headers['access-control-allow-origin'],hosted);
 const found=await request('GET','/api/bridge/songs?q=Bridge&source=wordlight&offset=0&limit=50',{headers:auth});
 assert.equal(found.status,200);assert.equal(found.headers['access-control-allow-origin'],hosted);assert.deepEqual(found.body.items.map(s=>s.name),['Bridge Song']);
 assert.equal((await request('GET','/api/bridge/songs/item?id='+saved.body.id,{headers:auth})).body.song.title,'Bridge Song');
 assert.equal((await request('GET','/api/bridge/songs/categories',{headers:auth})).status,200);
 const bibles=await request('GET','/api/bridge/bibles',{headers:auth});
 assert.equal(bibles.status,200);assert.ok(Array.isArray(bibles.body.bibles));
 // NKJV readiness and lookup pass too; the status names where a key comes from, never the key.
 const nkjv=await request('GET','/api/bridge/bible/status',{headers:auth});
 assert.equal(nkjv.status,200);assert.equal(nkjv.body.ready,false);assert.equal(nkjv.body.key,'none');
 const lookup=await request('GET','/api/bridge/bible/nkjv?book=JHN&chapter=3&verse=16',{headers:auth});
 assert.notEqual(lookup.status,404);assert.equal(lookup.headers['access-control-allow-origin'],hosted);
 // Removing, importing, exporting, installing, API keys and image deletion stay in the local studio.
 for(const [method,pathname] of [['DELETE','/api/bridge/songs/library/'+saved.body.id],['POST','/api/bridge/songs/library/import'],['GET','/api/bridge/songs/library/export'],['POST','/api/bridge/bibles/install'],['POST','/api/bridge/bibles/remove'],['POST','/api/bridge/bibles/import'],['POST','/api/bridge/bible/connect'],['POST','/api/bridge/bible/disconnect'],['DELETE','/api/bridge/assets/abc'],['GET','/api/bridge/state']])
  assert.equal((await request(method,pathname,{headers:auth,body:method==='POST'?{}:undefined})).status,404,method+' '+pathname);
 assert.equal((await request('GET','/api/bridge/songs?q=Bridge',{headers:{Origin:hosted,Authorization:'Bearer AAAA-BBBB-CCCC'}})).status,401);
 assert.equal((await request('GET','/api/bridge/songs?q=Bridge',{headers:{Origin:'https://evil.example',Authorization:'Bearer '+code}})).status,403);
 assert.equal((await request('GET','/api/songs?q=Bridge',{headers:{Origin:hosted}})).status,403,'the direct routes still refuse the web studio');
});
test('Rotating the code locks out the old pairing',async()=>{
 const old=code,rotated=await request('POST','/api/bridge/code',{headers:{Origin:base}});
 assert.notEqual(rotated.body.code,old);code=rotated.body.code;
 assert.equal((await request('GET','/api/bridge/status',{headers:{Origin:hosted,Authorization:'Bearer '+old}})).status,401);
 assert.equal((await request('POST','/api/bridge/code',{headers:{Origin:hosted,Authorization:'Bearer '+code}})).status,403);
});
test('The companion keeps a rolling backup of the previous save',async()=>{
 // Two library saves: the second keeps a copy of the first in backups/ before replacing it.
 for(let i=0;i<2;i++){
  const {library}=(await request('GET','/api/state')).body;
  assert.equal((await request('POST','/api/state',{body:{library:{...library,savedAt:Date.now()+i},baseSavedAt:library.savedAt||0}})).status,200);
 }
 const files=await readdir(path.join(dataDir,'backups'));assert.ok(files.some(f=>/^session-.*\.json$/.test(f)));
});
test('The companion serves every module the studio imports',async()=>{
 const imports=new Set();
 for(const file of ['app.js',...(await readdir(new URL('./dist/',import.meta.url))).filter(f=>f.endsWith('.mjs'))]){
  const text=await readFile(new URL('./dist/'+file,import.meta.url),'utf8');
  for(const m of text.matchAll(/from '\.\/([a-z-]+\.mjs)'/g))imports.add(m[1]);
 }
 for(const name of imports){const r=await new Promise((resolve,reject)=>http.get({host:'127.0.0.1',port,path:'/'+name,headers:{Host:'127.0.0.1:'+port}},res=>{res.resume();resolve(res.statusCode);}).on('error',reject));assert.equal(r,200,name);}
 assert.ok(imports.has('bolls.mjs'));
});
