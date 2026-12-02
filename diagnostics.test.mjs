// Diagnostics, pre-service checks and backup restore, against a throwaway data folder.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {redactSecrets,readRecentLogs,listBackups,readBackupForRestore,buildDiagnostics} from './diagnostics.mjs';
import {createShow} from './dist/library.mjs';

async function dataFolder(t){
 const dir=await mkdtemp(path.join(os.tmpdir(),'wl-diag-'));
 t.after(()=>rm(dir,{recursive:true,force:true}));
 return dir;
}
function library(...titles){
 const shows=titles.map(title=>createShow(title));
 return {format:'wordlight-library',version:1,activeShowId:shows.at(-1).id,shows};
}
async function writeBackup(dir,name,content){
 await mkdir(path.join(dir,'backups'),{recursive:true});
 await writeFile(path.join(dir,'backups',name),typeof content==='string'?content:JSON.stringify(content));
}

test('Secrets are masked and the rest of the line is kept',()=>{
 const cases=[
  ['GET /api Authorization: Bearer abc.DEF-123_xyz','GET /api Authorization: [hidden]'],
  ['token sent as Bearer eyJhbGciOi.payload.sig','token sent as Bearer [hidden]'],
  ['Pair with code K7QX-M2PA-9ZTB on the phone','Pair with code [code hidden] on the phone'],
  ['{"password":"hunter2","hasPassword":true}','{"password":"[hidden]","hasPassword":true}'],
  ['apiKey=abc123 next','apiKey=[hidden] next'],
  ['api_key: "sk-live" token=xyz; cookie: a=1; b=2','api_key: "[hidden]" token=[hidden]; cookie: [hidden]'],
  ['GET /bibles?key=deadbeef&q=john','GET /bibles?key=[hidden]&q=john'],
  ['using key 0123456789abcdef0123456789abcdef now','using key [key hidden] now'],
  ['openai '+'sk-'+'proj-ABCDEFGHIJKLMNOPQRST1234','openai [key hidden]'],
  ['google '+'AI'+'zaSyA1234567890abcdefghijklmnopqrstuv','google [key hidden]']
 ];
 for(const [input,wanted] of cases)assert.equal(redactSecrets(input),wanted,input);
 // Ordinary log text, dates, versions and git hashes are left alone.
 const plain='2026-11-16 10:23 Wordlight 1.3.1 build 3f9c2a1b4d5e6f708192a3b4c5d6e7f8091a2b3c started; session.json saved';
 assert.equal(redactSecrets(plain),plain);
 assert.equal(redactSecrets(undefined),'');
});

test('Recent logs: the last lines of each log, capped, with secrets masked; missing logs give an empty list',async t=>{
 const dir=await dataFolder(t);
 assert.deepEqual(await readRecentLogs(dir),[]);
 await mkdir(path.join(dir,'logs'));
 const lines=Array.from({length:100},(_,i)=>'line '+i);
 await writeFile(path.join(dir,'logs','wordlight.log'),lines.join('\r\n')+'\r\npassword=letmein\r\n');
 // A log far bigger than 64 KB is read only from its end.
 await writeFile(path.join(dir,'logs','supervisor.log'),'x'.repeat(300*1024)+'\nfirst kept\nlast line\n');
 const logs=await readRecentLogs(dir,5);
 assert.deepEqual(logs.map(l=>l.file),['wordlight.log','supervisor.log']);
 assert.deepEqual(logs[0].lines,['line 96','line 97','line 98','line 99','password=[hidden]']);
 assert.deepEqual(logs[1].lines.slice(-2),['first kept','last line']);
 assert.ok(logs[1].lines.every(line=>line.length<=500));
 assert.equal((await readRecentLogs(dir)).find(l=>l.file==='wordlight.log').lines.length,40);
});

test('Backups are listed newest first; a damaged one is marked, not fatal; other files are ignored',async t=>{
 const dir=await dataFolder(t);
 assert.deepEqual(await listBackups(dir),[]);
 await writeBackup(dir,'session-2026-11-16T10-23-45-123Z.json',{library:library('Sunday service')});
 await writeBackup(dir,'session-2026-11-20T08-00-00-000Z.json','{"library": broken');
 await writeBackup(dir,'session-2026-11-18T09-30-00-000Z.json',{library:library('Bible study','Midweek')});
 await writeBackup(dir,'session-2026-11-17T09-30-00-000Z.json',{draft:{schema:1,passage:'',title:'Old single show'}});
 await writeBackup(dir,'notes.txt','not a backup');
 await mkdir(path.join(dir,'backups','before-update-1.3.0-1'),{recursive:true});
 const list=await listBackups(dir);
 assert.deepEqual(list.map(b=>b.name),['session-2026-11-20T08-00-00-000Z.json','session-2026-11-18T09-30-00-000Z.json','session-2026-11-17T09-30-00-000Z.json','session-2026-11-16T10-23-45-123Z.json']);
 assert.equal(list[0].readable,false);assert.equal(list[0].showCount,0);
 assert.deepEqual({show:list[1].showCount,title:list[1].activeTitle,readable:list[1].readable},{show:2,title:'Midweek',readable:true});
 assert.equal(list[2].activeTitle,'Old single show');
 assert.equal(list[3].timestamp,Date.parse('2026-11-16T10:23:45.123Z'));
 assert.match(list[3].timeLabel,/16 Nov 2026/);
 assert.ok(list.every(b=>b.bytes>0));
});

test('Restore reads only a backup by plain name: bad names 400, missing 404, damaged 422',async t=>{
 const dir=await dataFolder(t);
 await writeBackup(dir,'session-2026-11-18T09-30-00-000Z.json',{library:library('Bible study','Midweek'),live:{blank:true}});
 await writeBackup(dir,'session-2026-11-19T09-30-00-000Z.json','not json');
 await writeBackup(dir,'session-2026-11-21T09-30-00-000Z.json',{library:{format:'something else'}});
 await writeBackup(dir,'session-2026-11-22T09-30-00-000Z.json',{live:{blank:true}});
 await writeFile(path.join(dir,'session.json'),JSON.stringify({library:library('Current')}));
 for(const bad of ['../session.json','..\\session.json','session-../../x.json','backups/session-1.json','session-1.json/','session.json','session-1.txt','session-a b.json','',null,42,'session-'+'a'.repeat(300)+'.json'])
  await assert.rejects(readBackupForRestore(dir,bad),err=>err.status===400,String(bad));
 await assert.rejects(readBackupForRestore(dir,'session-2026-01-01T00-00-00-000Z.json'),err=>err.status===404);
 await assert.rejects(readBackupForRestore(dir,'session-2026-11-19T09-30-00-000Z.json'),err=>err.status===422&&/damaged/.test(err.message));
 await assert.rejects(readBackupForRestore(dir,'session-2026-11-21T09-30-00-000Z.json'),err=>err.status===422&&/not a Wordlight show library/.test(err.message));
 await assert.rejects(readBackupForRestore(dir,'session-2026-11-22T09-30-00-000Z.json'),err=>err.status===422&&/no shows/.test(err.message));
 const restored=await readBackupForRestore(dir,'session-2026-11-18T09-30-00-000Z.json');
 assert.equal(restored.name,'session-2026-11-18T09-30-00-000Z.json');
 assert.equal(restored.showCount,2);assert.equal(restored.activeTitle,'Midweek');
 assert.equal(restored.library.format,'wordlight-library');assert.deepEqual(restored.library.shows.map(s=>s.draft.title),['Bible study','Midweek']);
});

test('Diagnostics: readiness checks, service summaries without private details, and a pasteable report',async t=>{
 const dir=await dataFolder(t);
 await mkdir(path.join(dir,'logs'));
 await writeFile(path.join(dir,'logs','wordlight.log'),'started\nremote pairing code K7QX-M2PA-9ZTB\n');
 await writeBackup(dir,'session-2026-11-18T09-30-00-000Z.json',{library:library('Sunday')});
 const base={version:'1.3.1',build:'abc123',preview:false,dataDir:dir,port:18765,uptimeSeconds:3720,songCount:12,library:library('Sunday','Evening'),
  live:{blank:false,index:0,slides:[{type:'passage'}]},
  updateStatus:{newer:true,latest:{version:'1.4.0'},checkError:''},
  listenState:{installed:true,listening:false,error:'',phrases:['private words from the sermon']}};
 const good=await buildDiagnostics({...base,bibles:[{id:'kjv'},{id:'web'}],viewers:{output:2,projector:1,studio:1},stageScreens:1,
  remoteStatus:{enabled:true,running:true,phones:2,signedIn:[{address:'192.168.1.9',device:'Pastor phone'}],urls:[]},
  obsStatus:{enabled:true,connected:true,currentScene:'Scripture',scenes:['Scripture','Songs'],lastError:''}});
 for(const key of ['generatedAt','app','system','screens','content','services','disk','backups','readiness','logs','report'])assert.ok(key in good,key);
 const by=id=>good.readiness.find(c=>c.id===id);
 assert.deepEqual(good.readiness.map(c=>c.id),['companion','bibles','outputs','disk','backups','remote','obsWs']);
 assert.equal(by('companion').status,'ok');assert.match(by('companion').detail,/1\.3\.1.*1 h 2 min.*MB/);
 assert.equal(by('bibles').status,'ok');
 assert.equal(by('outputs').status,'ok');assert.match(by('outputs').detail,/projector open, 1 output view\(s\), 1 stage screen\(s\), OBS connected/);
 assert.equal(by('backups').status,'ok');assert.equal(good.backups.count,1);
 assert.equal(by('remote').status,'ok');assert.equal(by('obsWs').status,'ok');
 // statfs works on Windows, macOS and Linux in Node 24.
 assert.ok(good.disk&&good.disk.freeMB>0);assert.ok(['ok','warn'].includes(by('disk').status));
 assert.equal(good.content.showCount,2);assert.equal(good.content.activeTitle,'Evening');assert.equal(good.content.live,'scripture');
 assert.match(good.report,/^Wordlight diagnostics/);assert.match(good.report,/\[OK\] +Bibles: 2 installed\./);
 assert.match(good.report,/version 1\.4\.0 is available/);
 assert.match(good.report,/remote pairing code \[code hidden\]/);
 const all=JSON.stringify(good);
 assert.doesNotMatch(all,/K7QX-M2PA-9ZTB|private words|Pastor phone|192\.168\.1\.9/);

 const bare=await buildDiagnostics({...base,dataDir:path.join(dir,'missing'),bibles:[],viewers:{},stageScreens:0,
  remoteStatus:{enabled:true,running:false,error:'Port 18766 is in use.'},obsStatus:{enabled:true,connected:false,lastError:'Wrong OBS WebSocket password.'}});
 const check=id=>bare.readiness.find(c=>c.id===id);
 assert.equal(check('bibles').status,'warn');assert.equal(check('outputs').status,'info');
 assert.equal(check('disk').status,'info');assert.equal(bare.disk,null);
 assert.equal(check('backups').status,'info');
 assert.deepEqual([check('remote').status,check('remote').detail],['warn','Port 18766 is in use.']);
 assert.deepEqual([check('obsWs').status,check('obsWs').detail],['warn','Wrong OBS WebSocket password.']);
 assert.match(bare.report,/\[WARN\] Bibles: No Bible is installed/);
 const off=await buildDiagnostics({dataDir:dir});
 assert.equal(off.readiness.find(c=>c.id==='remote').status,'info');assert.equal(off.readiness.find(c=>c.id==='obsWs').status,'info');
 const lowerOnly=await buildDiagnostics({...base,bibles:[{id:'kjv'}],viewers:{output:0,lower:1,graphics:1,studio:1,projector:0,window:0},stageScreens:0});
 assert.equal(lowerOnly.readiness.find(c=>c.id==='outputs').status,'ok');
 assert.match(lowerOnly.readiness.find(c=>c.id==='outputs').detail,/2 output view\(s\)/);
});
