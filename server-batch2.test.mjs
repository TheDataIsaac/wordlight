// Batch 2 routes on the real companion: diagnostics, the projector screen list, backups and restore, OBS scene sync
// settings, the stage's next-verse preview and the stage message from the phone. The companion runs on its own test
// ports with a throwaway data folder; the phone remote listens on 127.0.0.1 only. OBS is never contacted: sync stays
// off and the only address tried is a port nothing listens on.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile,mkdir,readFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {snapshot,DEFAULT} from './dist/core.mjs';
import {createShow} from './dist/library.mjs';
import {BIBLE_BOOKS} from './dist/reference.mjs';

const port=18910,remotePort=18915,local={Origin:'http://127.0.0.1:'+port},remoteOrigin='http://127.0.0.1:'+remotePort;
const cwd=path.dirname(fileURLToPath(import.meta.url));
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let server,dataDir;

function request(targetPort,method,pathname,{headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:JSON.stringify(body);
  const req=http.request({host:'127.0.0.1',port:targetPort,method,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...headers}},res=>{
   let text='';res.on('data',c=>text+=c);res.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,body:json});});
  });
  req.on('error',reject);if(data)req.write(data);req.end();
 });
}
const api=(method,p,body,headers=local)=>request(port,method,p,{body,headers});
function stream(targetPort,pathname,headers={}){
 return new Promise((resolve,reject)=>{
  const req=http.get({host:'127.0.0.1',port:targetPort,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...headers}},res=>{
   const messages=[];let buffer='';
   res.on('data',c=>{buffer+=c;let i;while((i=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,i);buffer=buffer.slice(i+2);const line=block.split('\n').find(l=>l.startsWith('data: '));if(line)messages.push(JSON.parse(line.slice(6)));}});
   resolve({status:res.statusCode,messages,close:()=>req.destroy()});
  });
  req.on('error',reject);
 });
}
async function until(check,ms=4000){for(let i=0;i<ms/20;i++){if(await check())return true;await wait(20);}return false;}

// A Bible installed in the data folder: every verse says where it is, so the next verse is easy to check.
async function installBible(id,abbreviation,word){
 const folder=path.join(dataDir,'bibles',id);await mkdir(folder,{recursive:true});
 await writeFile(path.join(folder,'manifest.json'),JSON.stringify({id,abbreviation,name:abbreviation,credit:'',installedAt:1,verses:1}));
 for(const book of BIBLE_BOOKS){
  const chapters=Array.from({length:book.chapters},(_,c)=>Array.from({length:book.id==='JHN'&&c===2?36:3},(_,v)=>word+' '+book.id+' '+(c+1)+':'+(v+1)));
  await writeFile(path.join(folder,book.id+'.json'),JSON.stringify(chapters));
 }
}
const library=show=>({format:'wordlight-library',version:1,activeShowId:show.id,shows:[show]});

before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-batch2-test-'));
 const showA=createShow('Show A');
 await writeFile(path.join(dataDir,'session.json'),JSON.stringify({library:library(showA),draft:showA.draft}));
 await installBible('kjv','KJV','English');
 await installBible('oycb','OYCB','Yoruba');
 // A log line with a password in it, so the report can be checked for redaction.
 await mkdir(path.join(dataDir,'logs'),{recursive:true});
 await writeFile(path.join(dataDir,'logs','wordlight.log'),'Started\npassword=sample-secret-value\nReady\n');
 const seeds=path.join(dataDir,'no-seeds');await mkdir(seeds);
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(remotePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_BIBLE_SEEDS:seeds,WORDLIGHT_FREESHOW_INDEX:path.join(dataDir,'none.json')},stdio:'ignore'});
 assert.ok(await until(async()=>{try{return (await request(port,'GET','/api/health')).status===200;}catch{return false;}},8000),'companion did not start');
});
after(async()=>{server.kill();await new Promise(r=>server.once('exit',r));await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});});

test('Diagnostics report readiness, memory, version, Bibles and backups, with secrets hidden, to the local studio only',async()=>{
 assert.equal((await api('GET','/api/diagnostics',undefined,{Origin:'https://evil.example'})).status,403);
 const r=await api('GET','/api/diagnostics');
 assert.equal(r.status,200);
 const d=r.body,version=JSON.parse(await readFile(path.join(cwd,'package.json'),'utf8')).version;
 assert.equal(d.app.version,version);assert.equal(d.app.port,port);
 assert.ok(d.system.memoryMB>0&&d.system.totalMemoryMB>0);
 assert.deepEqual(d.readiness.map(c=>c.id),['companion','bibles','outputs','disk','backups','remote','obsWs']);
 assert.equal(d.content.bibles,2,'only the installed Bibles are counted');
 assert.equal(d.readiness.find(c=>c.id==='bibles').status,'ok');
 assert.equal(d.content.showCount,1);assert.equal(d.content.activeTitle,'Show A');
 assert.equal(typeof d.backups.count,'number');
 assert.equal(d.services.obsWs.enabled,false);assert.equal(d.services.remote.enabled,false);
 assert.equal(typeof d.report,'string');
 assert.match(d.report,/Wordlight diagnostics/);
 assert.ok(!d.report.includes('sample-secret-value'),'the password in the log is hidden');
 assert.match(d.report,/password=\[hidden\]/);
 // Not reachable through the hosted bridge either.
 assert.equal((await api('GET','/api/bridge/diagnostics')).status,404);
});

test('The projector screen list answers the local studio with the screens and the chosen one',async()=>{
 assert.equal((await api('GET','/api/projector/screens',undefined,{Origin:'https://evil.example'})).status,403);
 assert.equal((await api('POST','/api/projector/screens',{})).status,405);
 const r=await api('GET','/api/projector/screens');
 assert.equal(r.status,200,JSON.stringify(r.body));
 assert.ok(Array.isArray(r.body.screens));assert.equal(r.body.preferred,'');
 assert.equal((await api('POST','/api/settings',{projectorDisplay:'DISPLAY2'})).status,200);
 assert.equal((await api('GET','/api/projector/screens')).body.preferred,'DISPLAY2');
 await api('POST','/api/settings',{projectorDisplay:''});
 // Open, close and reload still need POST.
 assert.equal((await api('GET','/api/projector/open')).status,405);
});

test('Backups are listed, and restoring one brings its shows back after keeping a copy of the current ones',async()=>{
 const before=(await api('GET','/api/state')).body;
 assert.equal(before.library.shows[0].draft.title,'Show A');
 // Saving Show B keeps a copy of the session with Show A first.
 const showB=createShow('Show B');
 const saved=await api('POST','/api/state',{library:library(showB),baseSavedAt:before.library.savedAt||0,writeId:'w1'});
 assert.equal(saved.status,200,JSON.stringify(saved.body));
 assert.equal((await api('GET','/api/state')).body.library.shows[0].draft.title,'Show B');
 assert.equal((await api('GET','/api/backups',undefined,{Origin:'https://evil.example'})).status,403);
 const listed=await api('GET','/api/backups');
 assert.equal(listed.status,200);
 assert.equal(listed.body.backups.length,1);
 const backupA=listed.body.backups[0];
 assert.equal(backupA.activeTitle,'Show A');assert.equal(backupA.readable,true);assert.equal(backupA.showCount,1);
 // Bad names never reach the file system.
 for(const name of ['../session.json','..\\session.json','session-../../x.json','',42])
  assert.equal((await api('POST','/api/backups/restore',{name})).status,400,String(name));
 assert.equal((await api('POST','/api/backups/restore',{name:'session-2000-01-01T00-00-00-000Z.json'})).status,404);
 assert.equal((await api('POST','/api/backups/restore',{name:backupA.name},{Origin:'https://evil.example'})).status,403);
 const replacedSavedAt=Number((await api('GET','/api/state')).body.library.savedAt||0);
 const studio=await stream(port,'/api/events');
 try{
  const restored=await api('POST','/api/backups/restore',{name:backupA.name});
  assert.equal(restored.status,200,JSON.stringify(restored.body));
  assert.equal(restored.body.ok,true);assert.equal(restored.body.name,backupA.name);
  assert.equal(restored.body.showCount,1);assert.equal(restored.body.activeTitle,'Show A');
  const after=(await api('GET','/api/state')).body;
  assert.equal(after.library.shows[0].draft.title,'Show A');assert.equal(after.draft.title,'Show A');
  assert.equal(after.library.savedAt,restored.body.savedAt);
  assert.ok(restored.body.savedAt>replacedSavedAt,'the restore is newer than the save it replaced');
  assert.ok(await until(()=>studio.messages.some(m=>m.libraryRestored===true&&m.savedAt===restored.body.savedAt)),'open studios are told');
  // The shows that were replaced (Show B) were kept first, even though the last backup was moments ago.
  const backups=(await api('GET','/api/backups')).body.backups;
  assert.equal(backups.length,2);
  assert.equal(backups[0].activeTitle,'Show B');assert.equal(backups[1].name,backupA.name);
  const onDisk=JSON.parse(await readFile(path.join(dataDir,'session.json'),'utf8'));
  assert.equal(onDisk.library.shows[0].draft.title,'Show A');
  // A tab still working from the replaced library is told it is out of date instead of saving over the restore.
  assert.equal((await api('POST','/api/state',{library:library(showB),baseSavedAt:replacedSavedAt,writeId:'w2'})).status,409);
 }finally{studio.close();}
 assert.ok((await readdir(path.join(dataDir,'backups'))).every(n=>/^session-.*\.json$/.test(n)));
});

test('OBS scene sync starts off, refuses bad addresses and never sends its password back',async()=>{
 const studio=await stream(port,'/api/events');
 try{
  assert.ok(await until(()=>studio.messages.length>0));
  assert.equal(studio.messages[0].obs.enabled,false,'the studio learns the OBS status when it connects');
  assert.equal((await api('GET','/api/obs/status',undefined,{Origin:'https://evil.example'})).status,403);
  assert.equal((await api('POST','/api/obs/config',{url:'ws://127.0.0.1:18919'},{Origin:'https://evil.example'})).status,403);
  const first=await api('GET','/api/obs/status');
  assert.equal(first.status,200);assert.equal(first.body.enabled,false);assert.equal(first.body.connected,false);assert.equal(first.body.hasPassword,false);
  assert.equal((await api('POST','/api/obs/config',{url:'http://example.com'})).status,400);
  assert.equal((await api('POST','/api/obs/config',{url:'ws://8.8.8.8:4455'})).status,400,'only this computer or the local network');
  assert.equal((await api('POST','/api/obs/config',{url:'ws://127.0.0.1:18919',password:'x'.repeat(5000)})).status,413);
  const set=await api('POST','/api/obs/config',{url:'ws://127.0.0.1:18919',password:'sample obs pass',enabled:false,rules:{scripture:'Bible'}});
  assert.equal(set.status,200,JSON.stringify(set.body));
  assert.equal(set.body.url,'ws://127.0.0.1:18919');assert.equal(set.body.hasPassword,true);assert.equal(set.body.rules.scripture,'Bible');
  assert.ok(!JSON.stringify(set.body).includes('sample obs pass'));
  const status=(await api('GET','/api/obs/status')).body;
  assert.ok(!('password' in status));assert.equal(status.hasPassword,true);assert.equal(status.enabled,false);
  assert.ok(await until(()=>studio.messages.some(m=>m.obs?.url==='ws://127.0.0.1:18919')),'open studios hear the change');
  assert.ok(studio.messages.every(m=>!JSON.stringify(m).includes('sample obs pass')));
  // Not connected: switching a scene is refused, and a test against a port with nothing on it fails cleanly.
  assert.equal((await api('POST','/api/obs/scene',{scene:'Bible'})).status,409);
  assert.equal((await api('POST','/api/obs/scene',{})).status,400);
  assert.equal((await api('POST','/api/obs/test',{url:'ws://127.0.0.1:18919'})).status,502);
  assert.equal((await api('POST','/api/obs/test',{url:'ftp://127.0.0.1'})).status,400);
  assert.equal((await api('GET','/api/bridge/obs/status')).status,404,'not on the hosted bridge');
 }finally{studio.close();}
});

test('A single verse on screen shows the next verse on stage, from the installed Bibles, with its second version',async()=>{
 const stage=await stream(port,'/stage/events');
 try{
  const current=(await api('GET','/api/state?only=live')).body.live;
  const verse={id:'passage-JHN-3-16',type:'passage',text:'English JHN 3:16',reference:'John 3:16',translation:'KJV',versePoint:{bookId:'JHN',chapter:3,verse:16},title:'John 3:16',second:{text:'Yoruba JHN 3:16',translation:'OYCB'}};
  const live={...snapshot(DEFAULT),slides:[verse],index:0,blank:false,updated:Number(current.updated||0)+1000};
  assert.equal((await api('POST','/api/state',{live})).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.next?.isNextVerse===true),'the stage hears the next verse');
  const next=stage.messages.at(-1).next;
  assert.equal(next.label,'John 3:17 · KJV');
  assert.equal(next.text,'English JHN 3:17');
  assert.equal(next.second,'Yoruba JHN 3:17');
  assert.equal(stage.messages.at(-1).current.label,'John 3:16 · KJV');
  // A newer screen with something after it in the deck shows that slide, not the looked-up verse.
  const two={...live,slides:[verse,{...verse,id:'passage-JHN-3-17',text:'Deck verse',reference:'John 3:17',versePoint:{bookId:'JHN',chapter:3,verse:17}}],updated:live.updated+1000};
  assert.equal((await api('POST','/api/state',{live:two})).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.updated===two.updated));
  assert.equal(stage.messages.at(-1).next.text,'Deck verse');assert.ok(!stage.messages.at(-1).next.isNextVerse);
  // The end of a chapter moves on to the next chapter.
  const last={...live,slides:[{...verse,id:'passage-JHN-3-36',text:'English JHN 3:36',reference:'John 3:36',versePoint:{bookId:'JHN',chapter:3,verse:36},second:undefined}],updated:two.updated+1000};
  assert.equal((await api('POST','/api/state',{live:last})).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.updated===last.updated&&stage.messages.at(-1)?.next?.isNextVerse));
  assert.equal(stage.messages.at(-1).next.text,'English JHN 4:1');assert.equal(stage.messages.at(-1).next.second,'');
 }finally{stage.close();}
});

test('A signed-in phone sets, hides and clears the stage message, and the studio and stage screens follow',async()=>{
 const admin=(p,body)=>api('POST','/api/remote/'+p,body);
 assert.equal((await admin('password',{password:'sample pass 2'})).status,200);
 assert.equal((await admin('enabled',{enabled:true})).status,200);
 assert.ok(await until(async()=>{try{return (await request(remotePort,'GET','/remote')).status===200;}catch{return false;}}));
 const login=await request(remotePort,'POST','/remote/api/login',{body:{password:'sample pass 2'},headers:{Origin:remoteOrigin}});
 assert.equal(login.status,200);
 const cookie=login.headers['set-cookie'][0].split(';')[0];
 const command=(body,id)=>request(remotePort,'POST','/remote/api/command',{body:{id,...body},headers:{Origin:remoteOrigin,Cookie:cookie}});
 const stage=await stream(port,'/stage/events');
 try{
  assert.equal((await request(remotePort,'POST','/remote/api/command',{body:{id:'stage-unsigned-1',action:'stage',message:'x'},headers:{Origin:remoteOrigin}})).status,401);
  const set=await command({action:'stage',message:'  Five   minutes  '},'stage-set-0001');
  assert.equal(set.status,200,JSON.stringify(set.body));
  assert.ok(await until(()=>stage.messages.at(-1)?.message?.text==='Five minutes'),'the stage hears the phone');
  const read=(await api('GET','/api/stage')).body;
  assert.equal(read.message.text,'Five minutes');assert.equal(read.message.hidden,false);assert.equal(read.screens,1);
  assert.equal((await command({action:'stage',hidden:true},'stage-hide-0001')).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.message===null),'hidden');
  assert.equal((await api('GET','/api/stage')).body.message.hidden,true,'kept for showing again');
  assert.equal((await command({action:'stage',hidden:false},'stage-show-0001')).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.message?.text==='Five minutes'),'shown again');
  assert.equal((await command({action:'stage',message:''},'stage-clear-0001')).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.message===null),'cleared');
  assert.equal((await api('GET','/api/stage')).body.message,null);
  assert.equal((await command({action:'stage'},'stage-bad-0001')).status,400);
  // The studio's own route still works and the phone remote has no admin routes.
  assert.equal((await api('POST','/api/stage',{message:'From the studio'})).status,200);
  assert.ok(await until(()=>stage.messages.at(-1)?.message?.text==='From the studio'));
  for(const p of ['/api/diagnostics','/api/backups','/api/obs/status','/api/projector/screens'])
   assert.equal((await request(remotePort,'GET',p,{headers:{Cookie:cookie}})).status,404,p);
 }finally{stage.close();await admin('enabled',{enabled:false});}
});
