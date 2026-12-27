// The companion must not start empty when session.json is damaged or missing: it loads the newest good backup.
// It also keeps running when the phone remote cannot start, and closes a live stream that stopped reading.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {mkdtemp,mkdir,open,writeFile,readdir,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {DEFAULT,cleanDraft,snapshot} from './dist/core.mjs';
import {cleanLibrary} from './dist/library.mjs';
import {addNotice,readNotices} from './notices.mjs';
import {createObsWs} from './obs-ws.mjs';
import {loadConfig,request,requestStop} from './tools/launcher/shared.mjs';
import {supervise} from './tools/launcher/supervisor.mjs';
const port=18782,remotePort=18842,root=path.dirname(fileURLToPath(import.meta.url));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const lib=title=>({app:'wordlight',library:cleanLibrary(null,cleanDraft({...DEFAULT,title}))});
function startCompanion(dataDir,env={}){
 return spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(remotePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir,...env},stdio:'ignore'});
}
async function readState(){for(let i=0;i<50;i++){try{return await (await fetch('http://127.0.0.1:'+port+'/api/state')).json();}catch{await wait(100);}}throw new Error('companion did not start');}
async function stopCompanion(server){if(server.exitCode===null){server.kill();await new Promise(r=>server.once('exit',r));}}
const post=(pathname,body)=>fetch('http://127.0.0.1:'+port+pathname,{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://127.0.0.1:'+port},body:JSON.stringify(body)});
test('A damaged session is kept aside and the newest readable backup is loaded',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-')),backups=path.join(dataDir,'backups');
 await mkdir(backups);
 await writeFile(path.join(backups,'session-2026-10-01T10-00-00-000Z.json'),JSON.stringify(lib('Older backup')));
 await writeFile(path.join(backups,'session-2026-10-02T10-00-00-000Z.json'),JSON.stringify(lib('Newest good backup')));
 await writeFile(path.join(backups,'session-2026-10-03T10-00-00-000Z.json'),'{also broken');
 await writeFile(path.join(dataDir,'session.json'),'{"library":{"format":"wordlight-library","version":1,"shows":[{"id":"x"');
 const server=spawn(process.execPath,['server.mjs'],{cwd:root,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_DATA_DIR:dataDir},stdio:'ignore'});
 try{
  let state;for(let i=0;i<50&&!state;i++){try{state=await (await fetch('http://127.0.0.1:'+port+'/api/state')).json();}catch{await new Promise(r=>setTimeout(r,100));}}
  assert.equal(state.library.shows[0].draft.title,'Newest good backup');
  const files=await readdir(dataDir);assert.ok(files.some(f=>/^session-damaged-.*\.json$/.test(f)),'damaged file kept');
  const kept=files.find(f=>f.startsWith('session-damaged-'));assert.match(await readFile(path.join(dataDir,kept),'utf8'),/"id":"x"/);
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'session.json'),'utf8')).library.shows[0].draft.title,'Newest good backup');
  // The studio is told, not only the log: one notice for the damaged file, one for the backup that was opened.
  const {notices}=await (await fetch('http://127.0.0.1:'+port+'/api/notices')).json();
  assert.equal(notices.length,2);
  assert.match(notices[0].text,/damaged file was kept as session-damaged-/);
  assert.match(notices[1].text,/opened your shows from the backup made 2 Oct/);
  assert.ok(notices.every(n=>n.level==='warning'&&n.kind==='recovery'));
  // Dismissing one leaves the other, and only the local studio may dismiss.
  assert.equal((await fetch('http://127.0.0.1:'+port+'/api/notices/dismiss',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://evil.example'},body:JSON.stringify({id:notices[0].id})})).status,403);
  const after=await (await fetch('http://127.0.0.1:'+port+'/api/notices/dismiss',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:notices[0].id})})).json();
  assert.deepEqual(after.notices.map(n=>n.id),[notices[1].id]);
 }finally{server.kill();await new Promise(r=>setTimeout(r,200));await rm(dataDir,{recursive:true,force:true});}
});

test('A missing session.json loads the newest backup, and a valid pairing code is not rewritten',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-')),backups=path.join(dataDir,'backups');
 await mkdir(backups);
 await writeFile(path.join(backups,'session-2026-10-01T10-00-00-000Z.json'),JSON.stringify(lib('Older backup')));
 await writeFile(path.join(backups,'session-2026-10-02T10-00-00-000Z.json'),JSON.stringify(lib('Newest good backup')));
 // Spaces that JSON.stringify would drop show whether the file was written again.
 const bridgeText='{ "code": "ABCD-EFGH-JKLM" }';await writeFile(path.join(dataDir,'bridge.json'),bridgeText);
 const server=startCompanion(dataDir);
 try{
  const state=await readState();
  assert.equal(state.library.shows[0].draft.title,'Newest good backup');
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'session.json'),'utf8')).library.shows[0].draft.title,'Newest good backup');
  assert.equal(await readFile(path.join(dataDir,'bridge.json'),'utf8'),bridgeText);
 }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true});}
});

test('The studio and outputs keep running when the phone remote cannot start',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
 let server=startCompanion(dataDir);
 try{
  await readState();
  assert.equal((await post('/api/remote/password',{password:'sample pass 1'})).status,200);
  assert.equal((await post('/api/remote/enabled',{enabled:true})).status,200);
  await stopCompanion(server);
  // Turned on, but with a port the remote cannot listen on.
  server=startCompanion(dataDir,{WORDLIGHT_REMOTE_PORT:'18842.5'});
  await readState();await wait(500);
  assert.equal(server.exitCode,null,'companion still running');
  assert.equal((await (await fetch('http://127.0.0.1:'+port+'/api/health')).json()).app,'wordlight');
 }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true});}
});

test('A live stream that stops reading is closed instead of filling memory, and a new one gets the latest screen',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
 const server=startCompanion(dataDir);
 try{
  await readState();
  let closed=false;
  const stalled=await new Promise((resolve,reject)=>{const req=http.get('http://127.0.0.1:'+port+'/api/events?view=output',res=>{res.pause();res.on('error',()=>{});res.on('close',()=>closed=true);resolve({req,res});});req.on('error',()=>{});});
  // About 4 MB per screen; the stalled page reads none of them.
  const live=n=>({...snapshot(cleanDraft(DEFAULT)),slides:[{type:'text',text:'Screen '+n+' '+'x'.repeat(4e6)}],index:0,blank:false,updated:Date.now()+n*1000});
  for(let n=1;n<=12;n++){assert.equal((await post('/api/state',{live:live(n)})).status,200);await wait(50);}
  // A paused page cannot notice its stream ending. Reading again drains what was already sent: a stream the companion
  // closed then ends, while one it kept would stay open.
  stalled.res.resume();
  for(let i=0;i<100&&!closed;i++)await wait(50);
  assert.ok(closed,'stalled stream closed');stalled.req.destroy();
  const latest=await new Promise((resolve,reject)=>{const req=http.get('http://127.0.0.1:'+port+'/api/events?view=output',res=>{let text='';res.on('data',c=>{text+=c;const i=text.indexOf('\n\n');if(i>=0){req.destroy();resolve(JSON.parse(text.slice(text.indexOf('data: ')+6,i)).live);}});});req.on('error',reject);});
  assert.match(latest.slides[0].text,/^Screen \d+ /);
  assert.equal((await (await fetch('http://127.0.0.1:'+port+'/api/health')).json()).app,'wordlight');
 }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true});}
});

test('At start the newer screen wins: the one saved on its own in live.json, or the one in session.json',async()=>{
 const live=(updated,text)=>({...snapshot(cleanDraft({...DEFAULT,passage:text})),blank:false,updated});
 for(const [sessionAt,liveAt,expected] of [[1000,2000,'from live.json'],[3000,2000,'from session.json']]){
  const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
  await writeFile(path.join(dataDir,'session.json'),JSON.stringify({...lib('Show'),live:live(sessionAt,'from session.json')}));
  await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:live(liveAt,'from live.json')}));
  const server=startCompanion(dataDir);
  try{
   const state=await readState();
   assert.equal(state.live.slides[0].text,expected);
   assert.equal(state.library.shows[0].draft.title,'Show','the shows still come from session.json');
  }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
 }
});

test('Backups keep the newest 20 copies and the newest of each of the last 14 days',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-')),backups=path.join(dataDir,'backups');
 await mkdir(backups);
 const stamp=d=>'session-'+d.toISOString().replace(/[:.]/g,'-')+'.json';
 const day=24*60*60*1000,now=Date.now(),todayStart=new Date(now).setUTCHours(0,0,0,0);
 // Two copies on each of the 20 days before today, and 25 from earlier today. Counted from
 // midnight UTC, so a run just after midnight can't put today's copies on yesterday.
 for(let d=1;d<=20;d++)for(const h of [9,11])await writeFile(path.join(backups,stamp(new Date(todayStart-d*day+h*3600000))),JSON.stringify(lib('Day '+d)));
 for(let i=25;i>=1;i--)await writeFile(path.join(backups,stamp(new Date(todayStart+26-i))),JSON.stringify(lib('Today '+i)));
 await writeFile(path.join(dataDir,'session.json'),JSON.stringify(lib('Current')));
 const server=startCompanion(dataDir);
 try{
  const state=await readState();
  // One library save: session.json is copied to backups/ first, then the old copies are trimmed.
  assert.equal((await post('/api/state',{library:{...state.library,savedAt:Date.now()},baseSavedAt:state.library.savedAt||0})).status,200);
  await wait(300);
  const names=(await readdir(backups)).filter(f=>f.startsWith('session-')).sort();
  const days=new Set(names.map(n=>n.slice(8,18)));
  assert.equal(days.size,14,'one or more copies from each of the last 14 days');
  assert.ok(names.length>=20+13&&names.length<=20+14,'the newest 20 plus one per older day, got '+names.length);
  assert.ok(!names.some(n=>n.slice(8,18)===new Date(now-20*day).toISOString().slice(0,10)),'copies older than 14 days are gone');
 }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});

test('A library save the disk refuses is answered 500, and the shows stay as they were',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
 await writeFile(path.join(dataDir,'session.json'),JSON.stringify(lib('Current')));
 const server=startCompanion(dataDir);
 try{
  const state=await readState();
  // A folder where the temporary session file goes makes the save fail, as a locked or full disk would.
  await mkdir(path.join(dataDir,'session.tmp'));
  const library={...state.library,savedAt:Date.now()};library.shows[0].draft.title='Not saved';
  const r=await post('/api/state',{library,baseSavedAt:state.library.savedAt||0});
  assert.equal(r.status,500);assert.match((await r.json()).error,/could not be saved to disk/);
  assert.equal((await readState()).library.shows[0].draft.title,'Current');
  assert.equal((await post('/api/state',{live:{schema:1}})).status,400,'a bad request is still 400');
 }finally{await stopCompanion(server);await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});

test('Notices added at the same moment are all kept, and no temporary file is left',async()=>{
 const dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
 try{
  await Promise.all([0,1,2,3,4].map(i=>addNotice(dataDir,{kind:'update',text:'Notice '+i})));
  assert.deepEqual((await readNotices(dataDir)).map(n=>n.text).sort(),['Notice 0','Notice 1','Notice 2','Notice 3','Notice 4']);
  assert.deepEqual((await readdir(dataDir)).filter(n=>n.endsWith('.tmp')),[]);
 }finally{await rm(dataDir,{recursive:true,force:true});}
});

const tempData=()=>mkdtemp(path.join(tmpdir(),'wordlight-recovery-test-'));
const removeData=dir=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});
const liveNow=async()=>(await readState()).live;
const noticeTexts=async()=>(await (await fetch('http://127.0.0.1:'+port+'/api/notices')).json()).notices.map(n=>n.text);
const showing=(text,updated=1000)=>({...snapshot(cleanDraft({...DEFAULT,passage:text})),blank:false,updated});
async function until(check,what,ms=5000){for(const end=Date.now()+ms;Date.now()<end;){if(await check().catch(()=>false))return;await wait(50);}assert.fail('Timed out: '+what);}

test('A Hide pressed while session.json is locked goes up at once, and a failed library save does not bring the slide back',async()=>{
 const dataDir=await tempData();
 await writeFile(path.join(dataDir,'session.json'),JSON.stringify({...lib('Current'),live:showing('On screen')}));
 const server=startCompanion(dataDir);
 let held;
 try{
  const state=await readState(),library=structuredClone(state.library);library.savedAt=Date.now();library.shows[0].draft.title='Edited';
  // Another program (antivirus) has the file open, so replacing it is refused.
  held=await open(path.join(dataDir,'session.json'),'r');
  const saving=post('/api/state',{library,baseSavedAt:state.library.savedAt||0});
  await wait(200);
  const started=Date.now(),hide=await post('/api/state',{base:state.live.updated,liveOp:{blank:true,blankBlack:true}});
  assert.equal(hide.status,200);assert.ok(Date.now()-started<1000,'Hide was answered after '+(Date.now()-started)+' ms');
  assert.equal((await liveNow()).blankBlack,true);
  const saved=await saving,now=await readState();
  if(process.platform==='win32')assert.equal(saved.status,500);
  assert.equal(now.library.shows[0].draft.title,saved.status===200?'Edited':'Current');
  assert.equal(now.live.blank,true);assert.equal(now.live.blankBlack,true,'the screen is still black after the save ended');
  await held.close();held=null;
  // The disk is free again: the save goes through on top of the black screen, and the file before it is kept.
  const again=structuredClone(library);again.savedAt=Date.now()+1;again.shows[0].draft.title='Edited again';
  assert.equal((await post('/api/state',{library:again,baseSavedAt:now.library.savedAt||0})).status,200);
  assert.equal((await readState()).library.shows[0].draft.title,'Edited again');assert.equal((await liveNow()).blankBlack,true);
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'session.prev.json'),'utf8')).library.shows[0].draft.title,now.library.shows[0].draft.title);
 }finally{await held?.close();await stopCompanion(server);await removeData(dataDir);}
});

test('A screen save that is taking too long says so instead of counting as saved',{skip:process.platform!=='win32'&&'only Windows refuses to replace an open file'},async()=>{
 const dataDir=await tempData();
 await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:showing('Start'),marker:1}));await writeFile(path.join(dataDir,'live.ok'),'1');
 const server=startCompanion(dataDir);
 let held;
 try{
  await readState();held=await open(path.join(dataDir,'live.json'),'r');
  // The second change asks for one more save after the first, which together take longer than an answer waits.
  const answers=await Promise.all([post('/api/state',{base:1000,liveOp:{blank:true}}),post('/api/state',{base:1000,liveOp:{blank:true,blankBlack:true}})]);
  for(const answer of answers){const body=await answer.json();assert.equal(body.timedOut,true,JSON.stringify(body));assert.equal(body.saveFailed,false);}
 }finally{await held?.close();await stopCompanion(server);await removeData(dataDir);}
});

test('A live.json that cannot be read starts black, never showing, is kept aside, and is reported once',async()=>{
 for(const damaged of ['{"live":{"schema":1,"blank":true,"sli','{"live":{"schema":1}}']){
  const dataDir=await tempData();
  await writeFile(path.join(dataDir,'session.json'),JSON.stringify({...lib('Show'),live:{...showing('Shown an hour ago',5000),clearText:true}}));
  await writeFile(path.join(dataDir,'live.json'),damaged);
  let server=startCompanion(dataDir);
  try{
   const live=await liveNow();
   assert.deepEqual([live.blank,live.blankBlack,live.clearText],[true,true,false]);
   assert.match(live.slides[0].text,/Shown an hour ago/,'the slides are there to show again');assert.ok(live.updated>5000);
   const kept=(await readdir(dataDir)).filter(f=>/^live-damaged-.*\.json$/.test(f));
   assert.equal(kept.length,1);assert.equal(await readFile(path.join(dataDir,kept[0]),'utf8'),damaged);
   const notices=await noticeTexts();assert.equal(notices.length,1);assert.match(notices[0],/screen is black/);assert.ok(notices[0].includes(kept[0]));
   await until(async()=>JSON.parse(await readFile(path.join(dataDir,'live.json'),'utf8')).live.blankBlack===true,'the black screen is saved');
   await stopCompanion(server);server=startCompanion(dataDir);
   assert.equal((await liveNow()).blankBlack,true);assert.equal((await noticeTexts()).length,1,'not reported again');
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('A damaged session.json opens the copy from just before the last save, not an older backup',async()=>{
 const dataDir=await tempData();
 await mkdir(path.join(dataDir,'backups'));
 await writeFile(path.join(dataDir,'backups','session-2026-10-02T10-00-00-000Z.json'),JSON.stringify(lib('Old backup')));
 await writeFile(path.join(dataDir,'session.prev.json'),JSON.stringify(lib('A minute ago')));
 // What a power cut can leave: the right size, but nothing in it.
 await writeFile(path.join(dataDir,'session.json'),Buffer.alloc(400));
 const server=startCompanion(dataDir);
 try{
  assert.equal((await readState()).library.shows[0].draft.title,'A minute ago');
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'session.json'),'utf8')).library.shows[0].draft.title,'A minute ago');
  const notices=await noticeTexts();assert.equal(notices.length,2);assert.match(notices[1],/copy kept before the last save/);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('Damaged settings are kept aside and the ones from before the last change are used',async()=>{
 const dataDir=await tempData(),file=path.join(dataDir,'settings.json');
 const settingsNow=async()=>(await fetch('http://127.0.0.1:'+port+'/api/settings')).json();
 let server=startCompanion(dataDir);
 try{
  await readState();assert.deepEqual(await noticeTexts(),[],'a first start has nothing to report');
  assert.equal((await post('/api/settings',{allCaps:true})).status,200);
  assert.equal((await post('/api/settings',{songFooter:false})).status,200);
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'settings.prev.json'),'utf8')).allCaps,true);
  await stopCompanion(server);await writeFile(file,'{"allCaps":tr');
  server=startCompanion(dataDir);await readState();
  assert.equal((await settingsNow()).allCaps,true);
  const kept=(await readdir(dataDir)).filter(f=>/^settings-damaged-.*\.json$/.test(f));assert.equal(kept.length,1);
  const notices=await noticeTexts();assert.equal(notices.length,1);assert.ok(notices[0].includes(kept[0]));assert.match(notices[0],/before your last change/);
  assert.equal(JSON.parse(await readFile(file,'utf8')).allCaps,true,'and they are the saved settings again');
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('The stage message and Camera only come back after a crash; last week\'s message does not',async()=>{
 const dataDir=await tempData(),runtime=path.join(dataDir,'runtime-state.json');
 await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:{...showing('Verse'),lowerThird:{visible:true}}}));
 let server=startCompanion(dataDir);
 const stage=async()=>(await fetch('http://127.0.0.1:'+port+'/api/stage')).json();
 const saved=async()=>JSON.parse(await readFile(runtime,'utf8'));
 try{
  const first=await readState();
  assert.match(first.sessionId,/^[0-9a-f]{16}$/);assert.deepEqual([first.stageRev,first.cameraOnlyRev],[0,0]);
  assert.equal((await (await post('/api/stage',{message:'Five minutes left'})).json()).stageRev,1);
  assert.equal((await (await post('/api/stage',{flash:true})).json()).stageRev,1,'a flash is not a new message');
  const camera=await (await post('/api/camera-only',{on:true})).json();
  assert.deepEqual([camera.cameraOnly,camera.cameraOnlyRev,camera.sessionId],[true,1,first.sessionId]);
  assert.equal((await liveNow()).lowerThird.visible,false);
  await until(async()=>{const s=await saved();return s.stageMessage?.text==='Five minutes left'&&s.cameraOnlyRestore?.lowerThird===true;},'the runtime state is saved');
  await stopCompanion(server);server=startCompanion(dataDir);
  const second=await readState();
  assert.notEqual(second.sessionId,first.sessionId);assert.equal(second.cameraOnly,true);
  assert.equal((await stage()).message.text,'Five minutes left');
  const back=await (await post('/api/camera-only',{on:false})).json();
  assert.equal(back.restored,true);assert.equal((await liveNow()).lowerThird.visible,true,'the lower third is back as it was');
  await until(async()=>(await saved()).cameraOnlyRestore===null,'camera only is saved as off');
  await stopCompanion(server);
  const old=await saved();old.stageAt=old.stageMessage.at=Date.now()-5*3600_000;await writeFile(runtime,JSON.stringify(old));
  server=startCompanion(dataDir);await readState();assert.equal((await stage()).message,null);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('The live stream names the server session and both revisions, at the start, on changes and in each ping',async()=>{
 const dataDir=await tempData(),server=startCompanion(dataDir);
 try{
  const {sessionId}=await readState();
  let text='';const req=http.get('http://127.0.0.1:'+port+'/api/events',res=>res.on('data',c=>text+=c));req.on('error',()=>{});
  await until(async()=>text.includes('"cameraOnlyRev":0'),'the first message');
  await post('/api/stage',{message:'Wrap up'});await post('/api/state',{live:showing('Next',Date.now())});
  await until(async()=>/"live":.*"stageRev":1/.test(text),'a change carries the revisions');
  await until(async()=>text.includes('event: ping'),'a ping within about ten seconds',12_000);
  // The ping also carries the number of the screen and whether it is hidden (b), black (k) or has its words cleared (c).
  assert.deepEqual(JSON.parse(/event: ping\ndata: (.*)\n/.exec(text)[1]),{sessionId,stageRev:1,cameraOnlyRev:0,u:(await liveNow()).updated,b:false,k:false,c:false});
  req.destroy();
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('The supervisor keeps waiting for a port that stays taken, and starts Wordlight once it is free',async()=>{
 const dataDir=await tempData(),fakeRoot=await tempData(),blocker=http.createServer((req,res)=>res.end('not wordlight'));
 await new Promise(r=>blocker.listen(0,'127.0.0.1',r));
 const cfg={...loadConfig({WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_PORT:String(blocker.address().port)}),root:fakeRoot,portWaitMs:50};
 await writeFile(path.join(fakeRoot,'server.mjs'),"import fs from 'node:fs';const dir=process.env.WORDLIGHT_DATA_DIR;fs.copyFileSync(dir+'/supervisor.json',dir+'/seen.json');fs.writeFileSync(dir+'/started.txt','1');");
 let ended=false;const running=supervise(cfg).then(code=>{ended=true;return code;});
 try{
  // More looks than the five after which it once gave up for good.
  let looks=0;blocker.on('request',()=>looks++);
  await until(async()=>looks>=8,'eight looks at the port');assert.equal(ended,false);
  assert.equal(JSON.parse(await readFile(cfg.stateFile,'utf8')).waiting,'port-in-use','supervisor.json says why nothing is running');
  blocker.closeAllConnections();await new Promise(r=>blocker.close(r));
  await until(async()=>(await readFile(path.join(dataDir,'started.txt'),'utf8'))==='1','the server is started');
  assert.equal(await running,0);
  assert.equal(JSON.parse(await readFile(path.join(dataDir,'seen.json'),'utf8')).waiting,undefined,'and stops saying so once it runs');
 }finally{if(!ended){await requestStop(cfg);await running;}blocker.closeAllConnections();blocker.close();await removeData(dataDir);await removeData(fakeRoot);}
});

// ---- Nothing hidden comes back by itself, and the newest work is what is recovered ----
// Ends the server as a crash or a power cut would, with nothing finished first.
async function crash(server){if(server.exitCode===null&&server.signalCode===null){const gone=new Promise(r=>server.once('exit',r));server.kill('SIGKILL');await gone;}}
const here=file=>readFile(file).then(()=>true,()=>false);
const savedLive=dataDir=>readFile(path.join(dataDir,'live.json'),'utf8').then(JSON.parse);
const hideNow=async(extra={})=>(await post('/api/state',{base:(await liveNow()).updated,liveOp:{blank:true},...extra})).json();

test('A Hide the full disk could not save, then a crash: the screen starts black, not showing, and says why once',async()=>{
 const dataDir=await tempData(),ok=path.join(dataDir,'live.ok'),blocker=path.join(dataDir,'live.tmp');
 let server=startCompanion(dataDir);
 try{
  await readState();
  const sent=await (await post('/api/state',{live:showing('Private words',Date.now()),base:(await liveNow()).updated})).json();
  assert.equal(sent.saveState,'saved');assert.equal((await savedLive(dataDir)).marker,1);assert.ok(await here(ok),'a save that worked leaves live.ok');
  // A folder where the temporary file goes makes every save fail, as a full disk would.
  await mkdir(blocker);
  const hide=await hideNow();
  assert.equal(hide.saveFailed,true);assert.equal(hide.saveState,'failed');assert.equal(await here(ok),false,'live.json is no longer trusted');
  assert.equal((await savedLive(dataDir)).live.blank,false,'the file on disk still shows the words');
  await crash(server);await rm(blocker,{recursive:true});
  server=startCompanion(dataDir);
  const live=await liveNow();
  assert.deepEqual([live.blank,live.blankBlack,live.clearText],[true,true,false]);assert.match(live.slides[0].text,/Private words/,'the slide is there to show again');
  assert.deepEqual(await noticeTexts(),['The last screen change before Wordlight stopped could not be saved, so the screen starts black. Check the slide, then show it.']);
  await until(async()=>await here(ok)&&(await savedLive(dataDir)).live.blankBlack===true,'the black screen is saved and trusted again');
  await crash(server);server=startCompanion(dataDir);
  assert.equal((await liveNow()).blankBlack,true);assert.equal((await noticeTexts()).length,1,'not reported again');
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('live.ok comes back with the first save that works, and a live.json from before live.ok is taken as it is',async()=>{
 const dataDir=await tempData(),ok=path.join(dataDir,'live.ok'),blocker=path.join(dataDir,'live.tmp');
 await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:showing('From 2.8.0')}));
 let server=startCompanion(dataDir);
 try{
  assert.equal((await liveNow()).blank,false,'an update never blacks out the screen');assert.deepEqual(await noticeTexts(),[]);
  // It is saved again at the start, so live.ok covers the first Hide after the update too.
  await until(()=>here(ok),'live.ok is there from the start');
  await mkdir(blocker);await hideNow();assert.equal(await here(ok),false);await rm(blocker,{recursive:true});
  const shown=await (await post('/api/state',{base:(await liveNow()).updated,liveOp:{blank:false}})).json();
  assert.ok(['saved','retrying'].includes(shown.saveState));
  await until(async()=>await here(ok)&&(await savedLive(dataDir)).live.blank===false,'saved again');
  await crash(server);server=startCompanion(dataDir);
  assert.equal((await liveNow()).blank,false,'what was really on screen comes back');assert.deepEqual(await noticeTexts(),[]);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('A save cut short after live.tmp was written is used; an older one, or a showing one a Hide may have followed, is not, and a damaged one starts black even with live.ok',async()=>{
 const hidden={...showing('Hidden slide',2000),blank:true},text=JSON.stringify({live:hidden,marker:1});
 const shownFile=JSON.stringify({live:showing('Old slide'),marker:1});
 const shown=JSON.stringify({live:showing('Newer slide',2000),marker:1});
 for(const [name,liveJson,tmp,expected,okText] of [
  ['newer',shownFile,text,{blank:true,black:false,words:/Hidden slide/,notices:0}],
  ['newer, and live.json is damaged','{"live":{"sch',text,{blank:true,black:false,words:/Hidden slide/,notices:0}],
  ['older',shownFile,JSON.stringify({live:{...hidden,updated:500},marker:1}),{blank:true,black:true,words:/Old slide/,notices:1}],
  ['showing, without live.ok',shownFile,shown,{blank:true,black:true,words:/Newer slide/,notices:1}],
  ['showing, with live.ok',shownFile,shown,{blank:false,black:false,words:/Newer slide/,notices:0},'1'],
  ['hidden, with live.ok',shownFile,text,{blank:true,black:false,words:/Hidden slide/,notices:0},'1'],
  // The crash came while live.tmp was being written: live.ok still vouches for live.json, but the half file may have been a Hide.
  ['half written, with live.ok',shownFile,text.slice(0,-40),{blank:true,black:true,words:/Old slide/,notices:1,kept:1},'1'],
  ['empty, with live.ok',shownFile,'',{blank:true,black:true,words:/Old slide/,notices:1,kept:1},'1'],
  ['half written, without live.ok',shownFile,text.slice(0,-40),{blank:true,black:true,words:/Old slide/,notices:1,kept:1}],
  ['without blank, with live.ok',shownFile,JSON.stringify({live:{...hidden,blank:undefined}}),{blank:true,black:true,words:/Old slide/,notices:1,kept:1},'1']
 ]){
  const dataDir=await tempData();
  await writeFile(path.join(dataDir,'live.json'),liveJson);await writeFile(path.join(dataDir,'live.tmp'),tmp);
  if(okText)await writeFile(path.join(dataDir,'live.ok'),okText);
  const server=startCompanion(dataDir);
  try{
   const live=await liveNow();
   assert.deepEqual([live.blank,!!live.blankBlack],[expected.blank,expected.black],name);assert.match(live.slides[0].text,expected.words,name);
   const kept=(await readdir(dataDir)).filter(f=>/^live-tmp-damaged-.*\.json$/.test(f)),notices=await noticeTexts();
   assert.equal(notices.length,expected.notices,name);assert.equal(kept.length,expected.kept||0,name);
   if(kept.length){assert.equal(await readFile(path.join(dataDir,kept[0]),'utf8'),tmp);assert.ok(notices[0].includes(kept[0]));}
   await until(async()=>(await savedLive(dataDir)).live.updated===live.updated&&!await here(path.join(dataDir,'live.tmp')),name+': saved as the screen');
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('A Hide while live.json is locked is answered at once with deferSave, and a crash before it is saved keeps it hidden',{skip:process.platform!=='win32'&&'only Windows refuses to replace an open file'},async()=>{
 const dataDir=await tempData();
 await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:showing('Start'),marker:1}));await writeFile(path.join(dataDir,'live.ok'),'1');
 let server=startCompanion(dataDir),held;
 try{
  await readState();held=await open(path.join(dataDir,'live.json'),'r');
  const started=Date.now(),hide=await hideNow({deferSave:true});
  assert.ok(Date.now()-started<700,'answered after '+(Date.now()-started)+' ms');
  assert.deepEqual([hide.saveFailed,hide.saveState,hide.crashSafe,hide.liveOp.blank],[false,'pending',true,true]);
  await until(()=>here(path.join(dataDir,'live.tmp')),'the Hide is written out');await wait(100);
  await crash(server);await held.close();held=null;
  server=startCompanion(dataDir);
  assert.equal((await liveNow()).blank,true);assert.deepEqual(await noticeTexts(),[]);
 }finally{await held?.close();await stopCompanion(server);await removeData(dataDir);}
});

// A module loaded into the companion before it starts: while the file called `stall` is in the data folder, saving the screen (and
// the phones that are signed in) never ends and live.ok cannot be removed, as on a disk that has stopped answering. With `how`
// live.ok cannot be made to say 0 either: 'refuse' turns that down, 'slow' takes 1.5 seconds to remove it.
async function startOnBadDisk(dataDir,prepare=async()=>{},how=''){
 const preload=path.join(dataDir,'bad-disk.mjs');
 await writeFile(preload,`import fs from 'node:fs/promises';import {existsSync} from 'node:fs';import {syncBuiltinESMExports} from 'node:module';
  const {rename,unlink,writeFile}=fs,how=${JSON.stringify(how)},refused=()=>Promise.reject(Object.assign(new Error('refused'),{code:'EPERM'})),bad=()=>existsSync(${JSON.stringify(path.join(dataDir,'stall'))});
  fs.rename=(from,to)=>bad()&&/live\\.json$|remote-sessions\\.json$/.test(String(to))?new Promise(()=>setInterval(()=>{},1000)):rename(from,to);
  fs.unlink=file=>bad()&&String(file).endsWith('live.ok')?how==='slow'?new Promise(r=>setTimeout(r,1500)).then(()=>unlink(file)):refused():unlink(file);
  fs.writeFile=(file,...rest)=>bad()&&how==='refuse'&&String(file).endsWith('live.ok')?refused():writeFile(file,...rest);
  syncBuiltinESMExports();`);
 const server=startCompanion(dataDir,{NODE_OPTIONS:'--import '+pathToFileURL(preload).href});
 await readState();await post('/api/state',{live:showing('FIRST',Date.now()),base:(await liveNow()).updated});
 assert.equal((await readFile(path.join(dataDir,'live.ok'),'utf8')),'1');
 await prepare();await writeFile(path.join(dataDir,'stall'),'');return server;
}
const sendLater=async text=>post('/api/state',{live:showing(text,Date.now()),base:(await liveNow()).updated,deferSave:true});
async function assertStartsBlack(words){
 const live=await liveNow();assert.deepEqual([live.blank,live.blankBlack,live.clearText],[true,true,false]);assert.match(live.slides[0].text,words);
 const notices=await noticeTexts();assert.equal(notices.length,1);assert.match(notices[0],/could not be saved, so the screen starts black/);
}

test('A slide and then a Hide while live.json is locked, and a crash at once: the slide does not come back',{skip:process.platform!=='win32'&&'only Windows refuses to replace an open file'},async()=>{
 for(const press of [{blank:true},{blank:true,blankBlack:true},{clearText:true}]){
  const dataDir=await tempData(),ok=path.join(dataDir,'live.ok');
  await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:showing('FIRST'),marker:1}));await writeFile(ok,'1');
  let server=startCompanion(dataDir),held;
  try{
   await readState();held=await open(path.join(dataDir,'live.json'),'r');
   await sendLater('SECOND');await until(()=>here(path.join(dataDir,'live.tmp')),'SECOND is written out');
   assert.equal(await here(ok),true,'a slide alone leaves live.json good enough to start from');
   const {updated}=await liveNow(),started=Date.now(),hide=await (await post('/api/state',{base:updated,liveOp:press,deferSave:true})).json();
   assert.ok(Date.now()-started<500);assert.equal(hide.saveState,'pending');
   assert.equal(await here(ok),false,'live.ok is gone by the time the press is answered');
   await crash(server);await held.close();held=null;
   assert.match(JSON.parse(await readFile(path.join(dataDir,'live.tmp'),'utf8')).live.slides[0].text,/SECOND/,'the newest file on disk still shows the slide');
   server=startCompanion(dataDir);await assertStartsBlack(/SECOND/);
  }finally{await held?.close();await stopCompanion(server);await removeData(dataDir);}
 }
});

test('A Hide whose save never ends, and then Quit: live.ok says so even if it cannot be removed, and the next start is black',async()=>{
 const dataDir=await tempData();let server=await startOnBadDisk(dataDir);
 try{
  await sendLater('SECOND');
  const started=Date.now();assert.equal((await hideNow({deferSave:true})).saveState,'pending');assert.ok(Date.now()-started<500);
  assert.equal(await readFile(path.join(dataDir,'live.ok'),'utf8'),'0');
  const gone=new Promise(r=>server.once('exit',r));await post('/api/app/quit',{});await gone;
  assert.ok(Date.now()-started<8000,'the saves get six seconds');
  await rm(path.join(dataDir,'stall'));server=startCompanion(dataDir);await assertStartsBlack(/SECOND/);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('A Hide that live.ok could not record is on the outputs at once, but its answer says it is not crash-safe and the studios are warned',async()=>{
 for(const how of ['slow','refuse']){
  const dataDir=await tempData(),server=await startOnBadDisk(dataDir,undefined,how),pages=[];
  const listen=view=>new Promise((resolve,reject)=>{const page={text:'',at:0};page.req=http.get('http://127.0.0.1:'+port+'/api/events?view='+view,res=>{res.on('data',c=>{page.text+=c;if(!page.at&&page.text.includes('"blank":true'))page.at=performance.now();resolve(page);});res.on('error',()=>{});});page.req.on('error',reject);pages.push(page);});
  try{
   const output=await listen('output'),studio=await listen('studio');assert.equal(output.at,0,'the words are showing');
   const {updated}=await liveNow(),started=performance.now();
   const hide=await (await post('/api/state',{base:updated,liveOp:{blank:true},deferSave:true})).json(),answered=performance.now();
   await until(async()=>output.at,'the output is hidden');
   assert.ok(output.at-started<200,how+': hidden after '+(output.at-started)+' ms');
   if(how==='slow'){assert.ok(output.at<answered,'before the answer');assert.ok(answered-started>200,'the marker was waited for');}
   assert.ok(answered-started<1000,how+': answered after '+(answered-started)+' ms');
   assert.deepEqual([hide.ok,hide.liveOp.blank,hide.saveFailed,hide.crashSafe,hide.saveState],[true,true,false,false,'unconfirmed']);
   assert.equal(await readFile(path.join(dataDir,'live.ok'),'utf8'),'1','live.ok still vouches for the words');
   await until(async()=>studio.text.includes('{"saveProblem":true}'),'open studios are warned');
  }finally{for(const page of pages)page.req.destroy();await stopCompanion(server);await removeData(dataDir);}
 }
});

test('Quit ends within about eight seconds even when the phone remote hangs, and does not vouch for a screen it could not save',async()=>{
 const dataDir=await tempData(),password='sample pass 1',phone='http://127.0.0.1:'+remotePort;
 let server=await startOnBadDisk(dataDir,async()=>{await post('/api/remote/password',{password});await post('/api/remote/enabled',{enabled:true});});
 try{
  // A phone signs in, and saving that never ends.
  fetch(phone+'/remote/api/login',{method:'POST',headers:{'Content-Type':'application/json',Origin:phone},body:JSON.stringify({password})}).catch(()=>{});
  await until(async()=>(await readdir(dataDir)).some(f=>/^remote-sessions\.json\..*tmp$/.test(f)),'the sign-in is being saved');
  await sendLater('SECOND');assert.equal(await readFile(path.join(dataDir,'live.ok'),'utf8'),'1');
  const started=Date.now(),gone=new Promise(r=>server.once('exit',r));await post('/api/app/quit',{});await gone;
  const took=Date.now()-started;assert.ok(took>7000&&took<=8500,'ended after '+took+' ms');assert.equal(server.exitCode,0);
  assert.equal(await readFile(path.join(dataDir,'live.ok'),'utf8'),'0');
  await rm(path.join(dataDir,'stall'));server=startCompanion(dataDir);await assertStartsBlack(/SECOND/);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('live.ok vouches for the screen only when it says 1',async()=>{
 for(const [okText,marker,blank] of [['1\n',1,false],['0',1,true],['',1,true],['0',undefined,true]]){
  const dataDir=await tempData();
  await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:showing('Words'),marker}));await writeFile(path.join(dataDir,'live.ok'),okText);
  const server=startCompanion(dataDir);
  try{
   if(blank)await assertStartsBlack(/Words/);else{assert.equal((await liveNow()).blank,false);assert.deepEqual(await noticeTexts(),[]);}
   await until(async()=>(await readFile(path.join(dataDir,'live.ok'),'utf8')).trim()==='1','trusted again once it is saved');
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('OBS settings that could not be read at start are kept aside before a change replaces them, and used if they can be read by then',async()=>{
 for(const readable of [true,false]){
  // A folder with the name of the file cannot be read, as a file locked by another program cannot.
  const dataDir=await tempData(),file=path.join(dataDir,'obs-ws.json'),saved=JSON.stringify({enabled:false,url:'ws://127.0.0.1:4999',password:'secret',rules:{song:'Songs',scripture:'Verses'}});
  await mkdir(file);await writeFile(path.join(file,'inside.txt'),'keep me');
  const notices=[],link=createObsWs({dataDir,onNotice:text=>notices.push(text)});
  try{
   assert.equal((await link.start()).hasPassword,false);assert.equal(notices.length,1);assert.match(notices[0],/could not be read/);
   if(readable){await rm(file,{recursive:true});await writeFile(file,saved);}
   await link.configure({rules:{song:'Words'}});await link.configure({rules:{text:'Text'}});
   const now=JSON.parse(await readFile(file,'utf8')),kept=(await readdir(dataDir)).filter(f=>/^obs-ws-unreadable-.*\.json$/.test(f));
   assert.equal(now.rules.song,'Words');assert.deepEqual([now.password,now.rules.scripture],readable?['secret','Verses']:['','']);
   assert.equal(kept.length,1,'once');assert.equal(await readFile(readable?path.join(dataDir,kept[0]):path.join(dataDir,kept[0],'inside.txt'),'utf8'),readable?saved:'keep me');
  }finally{link.close();await link.idle();await removeData(dataDir);}
 }
});

test('A live.json that does not say whether the screen was hidden starts black',async()=>{
 for(const damaged of [{...showing('No blank'),blank:undefined},{...showing('Blank as text'),blank:'false'},{...showing('No time'),updated:'soon'}]){
  const dataDir=await tempData(),text=JSON.stringify({live:damaged});await writeFile(path.join(dataDir,'live.json'),text);
  const server=startCompanion(dataDir);
  try{
   const live=await liveNow();assert.deepEqual([live.blank,live.blankBlack],[true,true]);
   const kept=(await readdir(dataDir)).filter(f=>/^live-damaged-.*\.json$/.test(f));assert.equal(kept.length,1);assert.equal(await readFile(path.join(dataDir,kept[0]),'utf8'),text);
   assert.match((await noticeTexts())[0],/screen is black/);
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('The newest acknowledged edit survives a damaged session.json, whether it is half a file or valid JSON with no shows',async()=>{
 for(const damage of ['{"library":{"for','{}','null','{"library":{"format":"wordlight-library","version":1,"shows":[]}}']){
  const dataDir=await tempData();let server=startCompanion(dataDir);
  try{
   for(let i=1;i<=3;i++){
    const {library}=await readState(),next=structuredClone(library);next.savedAt=Date.now()+i;next.shows[0].draft.title='Edit '+i;
    assert.equal((await post('/api/state',{library:next,baseSavedAt:library.savedAt||0})).status,200);
   }
   await crash(server);
   const title=async name=>JSON.parse(await readFile(path.join(dataDir,name),'utf8')).library.shows[0].draft.title;
   assert.deepEqual([await title('session.copy.json'),await title('session.prev.json')],['Edit 3','Edit 2']);
   await writeFile(path.join(dataDir,'session.json'),damage);
   server=startCompanion(dataDir);
   assert.equal((await readState()).library.shows[0].draft.title,'Edit 3',damage);
   const kept=(await readdir(dataDir)).filter(f=>/^session-damaged-.*\.json$/.test(f));
   assert.equal(kept.length,1);assert.equal(await readFile(path.join(dataDir,kept[0]),'utf8'),damage);
   const notices=await noticeTexts();assert.equal(notices.length,2);assert.ok(notices[0].includes('kept as '+kept[0]));assert.match(notices[1],/copy kept with your last save/);
   assert.equal(await title('session.json'),'Edit 3');
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('When the copy of the last save is older or damaged, the newest good copy is opened',async()=>{
 const saved=(title,savedAt)=>{const s=lib(title);s.library.savedAt=savedAt;return JSON.stringify(s);};
 for(const [copy,prev,expected] of [[saved('Copy',100),saved('Prev',200),'Prev'],['{}',saved('Prev',200),'Prev'],[saved('Copy',300),saved('Prev',200),'Copy']]){
  const dataDir=await tempData();
  await writeFile(path.join(dataDir,'session.copy.json'),copy);await writeFile(path.join(dataDir,'session.prev.json'),prev);
  const server=startCompanion(dataDir);
  try{assert.equal((await readState()).library.shows[0].draft.title,expected);}finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('Settings the disk would not give up at start are read again, or kept aside, before a change replaces them',async()=>{
 // A folder with the name of the file cannot be read, as a file locked by another program cannot.
 for(const readable of [true,false]){
  const dataDir=await tempData(),file=path.join(dataDir,'settings.json');await mkdir(file);await writeFile(path.join(file,'inside.txt'),'keep me');
  const server=startCompanion(dataDir);
  try{
   await readState();assert.equal((await noticeTexts()).length,1);
   if(readable){await rm(file,{recursive:true});await writeFile(file,JSON.stringify({allCaps:true}));}
   assert.equal((await post('/api/settings',{songFooter:false})).status,200);
   const now=JSON.parse(await readFile(file,'utf8')),kept=(await readdir(dataDir)).filter(f=>/^settings-unreadable-.*\.json$/.test(f));
   assert.equal(now.songFooter,false);assert.equal(now.allCaps===true,readable,'the setting from the file is still there if it could be read');
   assert.equal(kept.length,readable?0:1);if(!readable)assert.equal(await readFile(path.join(dataDir,kept[0],'inside.txt'),'utf8'),'keep me');
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('A damaged runtime-state.json is kept aside and reported, and a stage message the disk refused is saved by itself later',async()=>{
 const dataDir=await tempData(),runtime=path.join(dataDir,'runtime-state.json');await writeFile(runtime,'{"stageMess');
 const server=startCompanion(dataDir);
 try{
  await readState();
  const kept=(await readdir(dataDir)).filter(f=>/^runtime-state-damaged-.*\.json$/.test(f));assert.equal(kept.length,1);assert.equal(await readFile(path.join(dataDir,kept[0]),'utf8'),'{"stageMess');
  assert.ok((await noticeTexts())[0].includes(kept[0]));
  await mkdir(runtime);await writeFile(path.join(runtime,'in-the-way'),'');
  assert.equal((await post('/api/stage',{message:'Two minutes'})).status,200);
  await until(async()=>(await noticeTexts()).some(t=>/stage message and Camera only could not be saved/.test(t)),'the operator is told');
  await rm(runtime,{recursive:true});
  await until(async()=>JSON.parse(await readFile(runtime,'utf8')).stageMessage.text==='Two minutes','saved once the disk works',8000);
 }finally{await stopCompanion(server);await removeData(dataDir);}
});

test('Quit saves a screen that was still waiting for its next try, and never waits for ever on a dead disk',async()=>{
 for(const works of [true,false]){
  const dataDir=await tempData(),blocker=path.join(dataDir,'live.tmp'),server=startCompanion(dataDir);
  try{
   await readState();await post('/api/state',{live:showing('Up',Date.now()),base:(await liveNow()).updated});
   await mkdir(blocker);assert.equal((await hideNow()).saveState,'failed');if(works)await rm(blocker,{recursive:true});
   const started=Date.now(),gone=new Promise(r=>server.once('exit',r));
   assert.equal((await post('/api/app/quit',{})).status,200);await gone;
   assert.ok(Date.now()-started<9000);assert.equal((await savedLive(dataDir)).live.blank,works);assert.equal(await here(path.join(dataDir,'live.ok')),works);
  }finally{await stopCompanion(server);await removeData(dataDir);}
 }
});

test('A lower third that was going to hide by itself still does after a crash',async()=>{
 const dataDir=await tempData();
 await writeFile(path.join(dataDir,'live.json'),JSON.stringify({live:{...showing('Verse'),lowerThird:{visible:true,autoHideSeconds:1}}}));
 const server=startCompanion(dataDir);
 try{await readState();await until(async()=>(await liveNow()).lowerThird.visible===false,'the lower third hides');}
 finally{await stopCompanion(server);await removeData(dataDir);}
});

test('A server that sends its answer a few bytes at a time counts as not answering, and the health check gives up on time',async()=>{
 const slow=http.createServer((req,res)=>{res.writeHead(200);const drip=setInterval(()=>res.write(' '),40);res.on('close',()=>clearInterval(drip));});
 await new Promise(r=>slow.listen(0,'127.0.0.1',r));
 try{
  const started=Date.now(),answer=await request({port:slow.address().port},'GET','/api/health',300);
  assert.equal(answer.error,'timeout');assert.ok(Date.now()-started<1500);
 }finally{slow.closeAllConnections();await new Promise(r=>slow.close(r));}
});
