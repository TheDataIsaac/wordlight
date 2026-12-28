// What must hold in a live service: a connected phone is never signed out, a late press never undoes a newer screen,
// a timer or lower third never holds up the slides, and every timer counts by the companion's clock. The companion runs
// on test ports with a throwaway data folder. The studio and phone pages themselves are in reliability-browser.test.mjs.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import http from 'node:http';
import {existsSync} from 'node:fs';
import {mkdtemp,mkdir,open,readFile,rm,writeFile} from 'node:fs/promises';
import {DatabaseSync} from 'node:sqlite';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT,snapshot,noteLive,freshSince,liveOpParts,lateHide} from './dist/core.mjs';
import {cleanTimer,changeTimer,settleTimer,clockDifference,nextOccurrence,timerSigned,formatTimer} from './dist/timer.mjs';
import {newSong,editSong} from './dist/songs.mjs';
import {createRemote,hashPassword,liveSummary} from './remote-server.mjs';
import {createSongStore} from './song-store.mjs';
import {createBibleSearch} from './bible-search.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18980,phonePort=18981,password='sample pass 1';
const MINUTE=60000,DAY=24*60*MINUTE,wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,what){for(let i=0;i<200;i++){if(await check())return;await wait(20);}assert.fail('Timed out waiting for '+what);}
const folder=()=>mkdtemp(path.join(tmpdir(),'wordlight-reliability-'));
const remove=dir=>rm(dir,{recursive:true,force:true,maxRetries:10,retryDelay:200});
function request(target,method,pathname,{body,cookie}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:JSON.stringify(body),origin='http://127.0.0.1:'+target;
  const req=http.request({host:'127.0.0.1',port:target,method,path:pathname,agent:false,headers:{...(method==='POST'?{Origin:origin}:{}),...(data!==undefined?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...(cookie?{Cookie:cookie}:{})}},res=>{
   let text='';res.on('data',c=>text+=c);res.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,body:json});});
  });
  req.on('error',reject);req.end(data);
 });
}
function openStream(target,pathname,cookie){
 return new Promise((resolve,reject)=>{
  const req=http.get({host:'127.0.0.1',port:target,path:pathname,agent:false,headers:cookie?{Cookie:cookie}:{}},res=>{
   const s={status:res.statusCode,open:true,text:'',close:()=>req.destroy()};res.on('data',c=>s.text+=c);res.on('close',()=>{s.open=false;});resolve(s);
  });
  req.on('error',reject);
 });
}
const words=(text,i)=>({id:'t'+i,type:'text',title:text,text});
const slides=['one','two','three','four'].map(words);

let server,dir,cookie;
const state=async()=>(await request(port,'GET','/api/state')).body,live=async()=>(await state()).live;
const post=async body=>(await request(port,'POST','/api/state',{body})).body;
const phone=(action,body={})=>request(phonePort,'POST','/remote/api/command',{cookie,body:{id:'test-'+Math.random().toString(36).slice(2,12),action,...body}});
const get=pathname=>request(phonePort,'GET','/remote/api/'+pathname,{cookie});
// Four slides on screen, the first one up, no timer running.
async function freshScreen(change={}){
 const now=await live(),next={...snapshot(DEFAULT),slides,index:0,timer:cleanTimer({}),lowerThird:now.lowerThird,graphics:now.graphics,...change};
 assert.ok(!(await post({live:next,base:now.updated})).superseded);return live();
}
before(async()=>{
 dir=await folder();
 await mkdir(path.join(dir,'bibles','kjv'),{recursive:true});
 await writeFile(path.join(dir,'bibles','kjv','manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'Test',verses:40}));
 const chapter=n=>Array.from({length:20},(_,i)=>'Sample '+n+':'+(i+1));
 await writeFile(path.join(dir,'bibles','kjv','JHN.json'),JSON.stringify([chapter(1),chapter(2),chapter(3)]));
 await writeFile(path.join(dir,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(phonePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dir,WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 await until(async()=>{try{return (await request(phonePort,'GET','/remote')).status===200;}catch{return false;}},'the companion and the phone remote');
 cookie=(await request(phonePort,'POST','/remote/api/login',{body:{password}})).headers['set-cookie'][0].split(';')[0];
});
after(async()=>{const gone=new Promise(r=>server.once('exit',r));server.kill();await gone;await remove(dir);});

// ---- 1. Phone sessions ----
// A phone remote on its own, with sessions already on disk. Each has the token "token-<n>".
const keyOf=n=>createHash('sha256').update('token-'+n).digest('hex'),cookieOf=n=>'wordlight_remote=token-'+n;
async function remoteWith(sessions,target){
 const home=await folder(),file=path.join(home,'remote-sessions.json');
 await writeFile(path.join(home,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 await writeFile(file,JSON.stringify(Object.fromEntries(sessions.map((s,n)=>[keyOf(n),s]))));
 const st={library:{shows:[]},live:{...snapshot(DEFAULT),slides}};
 const made=createRemote({getState:()=>st,commitLive:async()=>{},dataDir:home,root:cwd,localOrigins:()=>['http://127.0.0.1:'+(target+1)],bible:{},settings:{get:()=>({})},heartbeatMs:30,port:target,bind:'127.0.0.1'});
 await made.start();
 // The studio's side of it, for changing the password and signing phones out.
 const admin=http.createServer((req,res)=>made.handleAdmin(req,res,new URL(req.url,'http://127.0.0.1')));await new Promise(r=>admin.listen(target+1,'127.0.0.1',r));
 return {signedIn:async n=>(await request(target,'GET','/remote/api/live',{cookie:cookieOf(n)})).status===200,
  live:n=>request(target,'GET','/remote/api/live',{cookie:cookieOf(n)}),stream:(n,name='events')=>openStream(target,'/remote/api/'+name,cookieOf(n)),
  admin:(name,body)=>request(target+1,'POST','/api/remote/'+name,{body}),login:()=>request(target,'POST','/remote/api/login',{body:{password}}),
  logout:n=>request(target,'POST','/remote/api/logout',{body:{},cookie:cookieOf(n)}),
  saved:async()=>{await made.idle();return JSON.parse(await readFile(file,'utf8'));},
  stop:async()=>{await made.close();await new Promise(r=>admin.close(r));await made.idle();await remove(home);}};
}
test('Using the phone moves its thirty days on, saves that at most every ten minutes, and dates its cookie again',async()=>{
 const now=Date.now(),remote=await remoteWith([{expires:now+DAY,signedInAt:now-2*DAY,lastSeen:now-DAY}],18982);
 try{
  const first=await remote.live(0);
  assert.equal(first.status,200);assert.match(first.headers['set-cookie'][0],/^wordlight_remote=token-0; HttpOnly; SameSite=Strict; Path=\/; Max-Age=2592000$/);
  const saved=(await remote.saved())[keyOf(0)];
  assert.ok(saved.expires>=now+30*DAY,'thirty days from this use');
  assert.ok(!JSON.stringify(await remote.saved()).includes('token-0'),'the token itself is never written down');
  await wait(20);const second=await remote.live(0);
  assert.equal(second.headers['set-cookie'],undefined,'one new cookie a day is enough');
  assert.equal((await remote.saved())[keyOf(0)].expires,saved.expires,'a second use moments later writes nothing');
 }finally{await remote.stop();}
});
test('A phone or stage screen left open is never signed out, one that was put away is',async t=>{
 const start=Date.now(),session={expires:start+30*DAY,signedInAt:start,lastSeen:start},remote=await remoteWith([session,session,session],18982);
 try{
  const phoneStream=await remote.stream(0),stageStream=await remote.stream(1,'stage');
  t.mock.timers.enable({apis:['Date'],now:start});
  // Only the heartbeats keep these two in use while 58 days go by.
  for(const day of [29,58]){t.mock.timers.setTime(start+day*DAY);const a=phoneStream.text.length,b=stageStream.text.length;await until(()=>phoneStream.text.length>a+40&&stageStream.text.length>b+40,'heartbeats on day '+day);}
  assert.ok(phoneStream.open&&stageStream.open);
  assert.equal(await remote.signedIn(0),true);assert.equal(await remote.signedIn(1),true);
  assert.equal(await remote.signedIn(2),false,'the third was not used for 58 days');
 }finally{t.mock.timers.reset();await remote.stop();}
});
test('Signing out, signing one phone out and a new password still end sessions and streams at once',async()=>{
 const now=Date.now(),session={expires:now+DAY,signedInAt:now,lastSeen:now},remote=await remoteWith([session,session,session],18982);
 try{
  const open=await Promise.all([0,1,2].map(n=>remote.stream(n)));
  await remote.logout(0);await until(()=>!open[0].open,'the signed-out phone to be cut off');assert.equal(await remote.signedIn(0),false);
  await remote.admin('signout',{id:keyOf(1).slice(0,16)});await until(()=>!open[1].open,'the phone signed out from the studio to be cut off');assert.equal(await remote.signedIn(1),false);
  assert.equal(open[2].open,true);
  await remote.admin('password',{password:'another sample pass'});await until(()=>!open[2].open,'the password change to cut every phone off');assert.equal(await remote.signedIn(2),false);
  await wait(100);assert.deepEqual(await remote.saved(),{},'no heartbeat brings a session back');
 }finally{await remote.stop();}
});
test('With every place taken, a new phone takes the place of the one unused for longest',async()=>{
 const now=Date.now(),sessions=Array.from({length:20},(_,n)=>({expires:now+DAY,signedInAt:now,lastSeen:n===7?now-5*DAY:now-MINUTE})),remote=await remoteWith(sessions,18982);
 try{
  assert.equal((await remote.login()).status,200);
  assert.equal(await remote.signedIn(0),true,'the first phone signed in is still in use');assert.equal(await remote.signedIn(7),false);
 }finally{await remote.stop();}
});

// ---- 2 and 3. Late presses, and changes that do not get in each other's way ----
test('The parts of a screen are told apart: a timer leaves the slides fresh, a slide does not',()=>{
 const first={...snapshot(DEFAULT),slides,index:0,timer:cleanTimer({}),updated:100},timed=noteLive(first,{...first,timer:cleanTimer({visible:true}),updated:200}),moved=noteLive(timed,{...timed,index:1,updated:300});
 assert.equal(freshSince(timed,100),true);assert.equal(freshSince(timed,100,['timer']),false);
 assert.equal(freshSince(moved,200),false);assert.equal(freshSince(moved,200,['timer']),true);
 // A Hide on a screen that is hidden already still counts, so a Show pressed before it is refused.
 const hidden={...first,blank:true,updated:400},again=noteLive(hidden,{...hidden,updated:500},{blank:true,blankBlack:false});assert.equal(freshSince(again,400),false);assert.equal(freshSince(again,500),true);
 assert.equal(freshSince(noteLive(hidden,{...hidden,updated:500},{timer:{}}),400),true);
 assert.equal(freshSince(moved,301),false,'a screen that has not happened yet');assert.equal(freshSince(moved,undefined),false);
 assert.equal(freshSince({...moved},299,['timer']),false,'with nothing noted, every part counts as changed');
 assert.deepEqual(liveOpParts({index:2}),['screen']);assert.deepEqual(liveOpParts({timer:{},graphics:{}}),['timer','graphics']);assert.deepEqual(liveOpParts({highlights:{}}),['look','screen']);
});
test('The companion numbers the screens by its own clock, so a fast laptop cannot number them ahead',async()=>{
 const now=await live(),answer=await post({live:{...now,slides,index:0,updated:Date.now()+3*MINUTE},base:now.updated});
 assert.ok(Math.abs(answer.updated-Date.now())<2000);
 const moved=await post({liveOp:{index:1,updated:Date.now()+3*MINUTE},base:answer.updated});
 assert.ok(moved.updated>answer.updated&&Math.abs(moved.updated-Date.now())<2000);
 const slow=await post({liveOp:{index:2,updated:Date.now()-3*MINUTE},base:moved.updated});
 assert.ok(!slow.superseded&&slow.updated>moved.updated,'a slow laptop is not mistaken for a late one');
});
test('A timer or lower third set meanwhile does not hold up the next slide, and both changes stay',async()=>{
 const base=(await freshScreen()).updated;
 assert.ok(!(await post({liveOp:{timer:cleanTimer({visible:true})},base})).superseded);
 const next=await post({liveOp:{index:1},base});
 assert.ok(!next.superseded);assert.equal(next.liveOp.base,next.base);assert.ok(next.base>base,'the answer says another change came first');
 assert.ok(!(await post({liveOp:{lowerThird:{visible:true}},base})).superseded);
 // A whole deck sent from before those two changes keeps them too.
 const start=await freshScreen({lowerThird:{visible:false}});
 await post({liveOp:{timer:cleanTimer({visible:true})},base:start.updated});await post({liveOp:{lowerThird:{visible:true}},base:start.updated});
 assert.ok(!(await post({live:{...start,slides:slides.slice(1)},base:start.updated})).superseded);
 let now=await live();assert.equal(now.slides.length,3);assert.equal(now.timer.visible,true);assert.equal(now.lowerThird.visible,true);
 // The phone: Next, a slide and a send, each from before the timer changed.
 const seen=(await freshScreen({timer:now.timer})).updated;await phone('timer',{timer:'hide'});
 assert.equal((await phone('next',{base:seen})).status,200);
 const again=(await live()).updated;await phone('lower-third',{visible:false});
 assert.equal((await phone('goto',{base:again,index:2})).status,200);
 const third=(await live()).updated;await phone('timer',{timer:'show'});
 assert.equal((await phone('text',{heading:'Sample',seen:third})).status,200);
 now=await live();assert.equal(now.slides[0].heading??now.slides[0].title,'Sample');assert.equal(now.timer.visible,true);
});
test('Two changes to the same thing still conflict, and nothing older undoes a Hide or a slide',async()=>{
 const base=(await freshScreen()).updated,deck={...snapshot(DEFAULT),slides:slides.slice(2),index:0};
 await post({liveOp:{index:1},base});
 for(const late of [{liveOp:{index:2}},{live:deck},{liveOp:{timer:cleanTimer({visible:true}),index:3}}])assert.equal((await post({...late,base})).superseded,true,JSON.stringify(late).slice(0,60));
 const shown=(await live()).updated;await post({liveOp:{timer:cleanTimer({visible:true})},base:shown});
 assert.equal((await post({liveOp:{timer:cleanTimer({durationMs:60000})},base:shown})).superseded,true,'two timers');
 await post({liveOp:{blank:true,blankBlack:true},base:shown});
 assert.equal((await post({live:deck,base:shown})).superseded,true);assert.equal((await post({liveOp:{index:2},base:shown})).superseded,true);
 assert.equal((await post({liveOp:{index:2},base:Date.now()+MINUTE})).superseded,true,'a screen nobody has seen yet');
 const now=await live();assert.equal(now.blankBlack,true);assert.equal(now.index,1);
});
test('Hide and Blackout from the studio always work, even from an old screen; bringing the slide back does not',async()=>{
 for(const [hide,black] of [[{blank:true},false],[{blank:true,blankBlack:false},false],[{blank:true,blankBlack:true},true]])for(const old of ['base','none']){
  const base=(await freshScreen()).updated;await phone('goto',{base,index:2});
  const answer=await post(old==='base'?{liveOp:hide,base}:{liveOp:{...hide,updated:base}});
  assert.ok(!answer.superseded);assert.ok(answer.base>base,'the answer says another change came first');
  const now=await live();assert.deepEqual([now.index,now.blank,now.blankBlack],[2,true,black],'the newer slide, hidden');
 }
 // A late Hide leaves a blackout black, and Shift+B on a screen that was hidden still blacks out one shown since.
 let base=(await freshScreen()).updated;await phone('blackout',{black:true});
 for(const hide of [{blank:true},{blank:true,blankBlack:false}]){assert.ok(!(await post({liveOp:hide,base})).superseded);assert.equal((await live()).blankBlack,true);}
 base=(await freshScreen({blank:true})).updated;await phone('blank',{blank:false});
 assert.ok(!(await post({liveOp:{blankBlack:true},base})).superseded);let now=await live();assert.deepEqual([now.blank,now.blankBlack],[true,true]);
 // Bringing the slide back, or hiding together with another slide, is still refused from an old screen.
 for(const late of [{blank:false},{blank:false,blankBlack:false},{blankBlack:false},{blank:true,index:3}])assert.equal((await post({liveOp:late,base})).superseded,true,JSON.stringify(late));
 now=await live();assert.deepEqual([now.index,now.blank,now.blankBlack],[0,true,true]);
 // Only the hiding is taken from a late press: a timer changed since stays as it is.
 base=(await freshScreen()).updated;await phone('timer',{timer:'show'});await post({liveOp:{blank:true,timer:cleanTimer({})},base});
 now=await live();assert.equal(now.blank,true);assert.equal(now.timer.visible,true);
 assert.equal(lateHide(now,{timer:now.timer},base),null);await freshScreen();
});
test('From the phone, a late send or reveal is refused after a slide or a blackout, and Hide and Blackout always work',async()=>{
 let seen=(await freshScreen()).updated;
 await post({liveOp:{blank:true,blankBlack:true},base:seen});
 for(const [action,body] of [['text',{heading:'Late'}],['bible',{reference:'John 3:2',version:'kjv'}],['blank',{blank:false}],['blackout',{black:false}]]){
  const late=await phone(action,{...body,seen});
  assert.equal(late.status,409,action);assert.match(late.body.error,/screen changed/);assert.equal(late.body.live.blankBlack,true);
 }
 assert.equal((await live()).blankBlack,true);
 assert.equal((await phone('blackout',{black:false,seen:(await live()).updated})).status,200,'the operator who saw the blackout can end it');
 // Whatever the phone had seen, and with no screen named at all, hiding works.
 for(const [action,body] of [['blank',{blank:true}],['blackout',{black:true}]])for(const seen of [1,undefined]){
  await freshScreen();assert.equal((await phone(action,{...body,seen})).status,200);assert.equal((await live()).blank,true);
 }
 await freshScreen();
});

// ---- 4. One clock ----
test('A timer started on a laptop three minutes fast or slow shows 05:00 on the companion at once and counts down',async()=>{
 for(const skew of [3*MINUTE,-3*MINUTE]){
  const base=(await freshScreen()).updated,clientNow=Date.now()+skew;
  const answer=await post({liveOp:{timer:changeTimer(cleanTimer({durationMs:5*MINUTE}),'start',clientNow)},base,clientNow});
  const {timer}=await live(),now=Date.now();
  assert.equal(formatTimer(timerSigned(timer,now)),'05:00','skew '+skew);assert.equal(formatTimer(timerSigned(timer,now+10000)),'04:50');
  assert.deepEqual(answer.liveOp.timer,timer,'the laptop is given the timer as the companion has it');
  // A new colour, sent by a laptop that is out, does not move a timer that is running.
  await post({liveOp:{timer:{...timer,textColor:'#ff0000'}},base:answer.updated,clientNow});
  assert.equal((await live()).timer.startedAt,timer.startedAt);
 }
 // An older studio sends no clock. A start that could not have just happened is put right all the same, whole screens included.
 const before=await freshScreen();
 await post({live:{...before,index:1,timer:changeTimer(before.timer,'start',Date.now()-3*MINUTE)},base:before.updated});
 assert.equal(formatTimer(timerSigned((await live()).timer)),'05:00');
});
test('A time of day is worked out on the companion, and a start keeps only the short time it took to arrive',()=>{
 const now=new Date(2026,11,20,9,0).getTime(),until=cleanTimer({mode:'until',untilTime:'10:00',targetAt:now+DAY});
 assert.equal(settleTimer({},until,undefined,now).targetAt,nextOccurrence('10:00',now));
 const running=cleanTimer({mode:'until',untilTime:'10:00',targetAt:now+123});assert.equal(settleTimer(running,running,undefined,now).targetAt,now+123,'one already counting is left alone');
 const start=at=>cleanTimer({running:true,startedAt:at});
 assert.equal(settleTimer({},start(now+180000),now+180400,now).startedAt,now-400);
 assert.equal(settleTimer({},start(1000),now,now).startedAt,now-5000,'never more than five seconds');
 assert.equal(settleTimer({},start(now-800),undefined,now).startedAt,now-800);assert.equal(settleTimer({},start(now+9000),undefined,now).startedAt,now);
});
test('The companion tells its clock, and a laptop works out how far its own is out',async()=>{
 for(const p of ['/api/state','/api/state?only=live'])assert.ok(Math.abs((await request(port,'GET',p)).body.serverNow-Date.now())<2000);
 const events=await openStream(port,'/api/events');await until(()=>events.text.includes('\n\ndata: ')||/data: .*\n\n/.test(events.text),'the first message');events.close();
 assert.ok(Math.abs(JSON.parse(/data: (.*)\n\n/.exec(events.text)[1]).serverNow-Date.now())<2000);
 // Asked at 1000, answered by 1400. The same clock, one 3 minutes behind and one 3 minutes ahead.
 assert.equal(clockDifference(1200,1000,1400),0);assert.equal(clockDifference(181200,1000,1400),179800);assert.equal(clockDifference(-178800,1000,1400),-179800);
 assert.equal(clockDifference(undefined,1000,1400),0,'an older companion');
});

// ---- 8 and 9. The phone's lists and short references ----
test('An edit in the middle of a deck changes its mark on the phone, and the same deck keeps it',()=>{
 const screen={...snapshot(DEFAULT),slides,index:0},edited={...screen,slides:slides.map((s,i)=>i===1?{...s,text:'two, corrected'}:s)};
 assert.equal(liveSummary({...screen,index:2}).deck,liveSummary(screen).deck);
 assert.equal(liveSummary({...screen,slides:structuredClone(slides)}).deck,liveSummary(screen).deck);
 assert.notEqual(liveSummary(edited).deck,liveSummary(screen).deck);
});
test('A part of a song that moved in an edit is refused, not sent as something else',async()=>{
 const lyrics=(...parts)=>parts.map(([name,text])=>'['+name+']\n'+text).join('\n\n'),save=async(song,expectedModified)=>{const r=await request(port,'POST','/api/songs/library',{body:{song,expectedModified}});assert.ok(r.status<300,JSON.stringify(r.body));return r.body;};
 const made=editSong(newSong('Sample hymn'),{title:'Sample hymn',lyrics:lyrics(['Verse 1','First words'],['Chorus','Sung again']),arrangement:'Verse 1, Chorus'}),{id}=await save(made);
 const opened=(await get('song?id='+id)).body,chorus=opened.parts[1];
 assert.equal(chorus.section,'Chorus');assert.ok(opened.modified>0);
 const send=extra=>phone('song',{songId:id,position:chorus.position,section:chorus.section,modified:opened.modified,...extra});
 assert.equal((await send()).status,200);
 const stored=(await request(port,'GET','/api/songs/item?id='+id)).body;
 await save(editSong(stored.song,{title:'Sample hymn',lyrics:lyrics(['Verse 1','First words'],['Verse 2','Second words'],['Chorus','Sung again']),arrangement:'Verse 1, Verse 2, Chorus'}),stored.modified);
 const base=(await live()).updated,late=await send();
 assert.equal(late.status,409);assert.match(late.body.error,/This song was edited\. Open it again to pick the right part\./);assert.equal((await live()).updated,base,'the screen did not change');
 assert.equal((await send({position:2})).status,200,'the chorus where it is now');
 assert.equal((await send({section:undefined,position:1})).status,200,'an older phone page names no part');
});
test('"16" means the passage the phone was showing, and a verse that makes no sense is refused',async()=>{
 await phone('bible',{reference:'John 1:5',version:'kjv'});
 const context={bookId:'JHN',chapter:3,verse:16};
 assert.deepEqual((await get('live')).body.versePoint,{bookId:'JHN',chapter:1,verse:5});
 assert.equal((await phone('bible',{reference:'2',version:'kjv',context})).body.live.showTitle,'John 3:2');
 await phone('bible',{reference:'John 1:5',version:'kjv'});
 assert.equal((await phone('bible',{reference:'2',version:'kjv'})).body.live.showTitle,'John 1:2','an older phone page sends nothing: the verse on screen');
 // The phone was showing a song or a text, and a passage it never saw has just come up.
 const none=await phone('bible',{reference:'3',version:'kjv',context:null});
 assert.equal(none.status,400);assert.match(none.body.error,/Add the book name, such as John 3:16/);assert.equal((await live()).showTitle,'John 1:2');
 assert.equal((await phone('bible',{reference:'John 1:5',version:'kjv',context:null})).status,200,'a full reference needs no context');
 assert.equal((await get('bible/look?q=3&version=kjv&context=')).status,400);assert.equal((await get('bible/look?q=3&version=kjv')).body.reference,'John 1:3');
 assert.equal((await get('bible/look?q=4&version=kjv&context=JHN.3.16')).body.reference,'John 3:4');
 for(const bad of [{bookId:'XYZ',chapter:3,verse:1},{bookId:'JHN',chapter:'3',verse:1},{bookId:'JHN',chapter:3,verse:0},'JHN'])assert.equal((await phone('bible',{reference:'2',version:'kjv',context:bad})).status,400);
 assert.equal((await get('bible/look?q=4&version=kjv&context=JHN.x')).status,400);
});

// ---- 11. The song library and the verse search ----
test('A song library another program is holding is busy for a moment, not damaged; a broken one still is',async()=>{
 const home=await folder(),file=path.join(home,'songs','songs.db');
 try{
  const first=createSongStore({dataDir:home});assert.equal(await first.count(),0);await first.close();
  const holder=new DatabaseSync(file);holder.exec('PRAGMA locking_mode=EXCLUSIVE; BEGIN EXCLUSIVE');
  const store=createSongStore({dataDir:home});
  await assert.rejects(store.count(),err=>err.status===503&&err.message==='The song library is temporarily busy. Try again in a moment.');
  assert.equal(existsSync(file+'.damaged'),false,'no copy is made of a good library');
  holder.exec('ROLLBACK');holder.close();
  assert.equal(await store.count(),0,'the next request opens it, with no wait');await store.close();
  await rm(file+'-wal',{force:true});await rm(file+'-shm',{force:true});await writeFile(file,'not a database at all, only words');
  const broken=createSongStore({dataDir:home});await assert.rejects(broken.count(),err=>err.status===500&&/damaged/.test(err.message));
  assert.equal(existsSync(file+'.damaged'),true);await broken.close();
 }finally{await remove(home);}
});
test('A Blackout reaches the screen at once while the slide before it is still waiting to be saved',async()=>{
 const shown=await freshScreen();
 // Another program (antivirus, a backup) has the saved screen open, so saving the next slide has to keep trying.
 const held=await open(path.join(dir,'live.json'),'r');
 try{
  const next=post({liveOp:{index:1},base:shown.updated});
  await until(async()=>(await live()).index===1,'the next slide');
  const started=Date.now(),black=post({liveOp:{blank:true,blankBlack:true},base:shown.updated});
  await until(async()=>(await live()).blankBlack===true,'the blackout');
  assert.ok(Date.now()-started<400,'Blackout on screen after '+(Date.now()-started)+' ms');
  await Promise.all([next,black]);
 }finally{await held.close();}
 await until(async()=>JSON.parse(await readFile(path.join(dir,'live.json'),'utf8')).live.blankBlack===true,'the blackout saved');
});
test('A song save while another program holds the library answers busy within seconds, and the server never freezes',{timeout:60000},async()=>{
 const home=await folder(),file=path.join(home,'songs','songs.db'),song=editSong(newSong('Held Song'),{lyrics:'[Verse 1]\nLine one',arrangement:'Verse 1'});
 let holder,tick,store;
 try{
  store=createSongStore({dataDir:home});assert.equal(await store.count(),0);
  holder=new DatabaseSync(file);holder.exec('BEGIN IMMEDIATE');
  // The slides, Hide and the phone run on the same thread: it must keep running while the save waits (before, it
  // stood still for 5 seconds; a busy test machine can add a few hundred milliseconds).
  let longest=0,last=Date.now();tick=setInterval(()=>{const now=Date.now();longest=Math.max(longest,now-last);last=now;},10);
  const started=Date.now();
  await assert.rejects(store.save(song),err=>err.status===503&&/temporarily busy/.test(err.message));
  clearInterval(tick);
  assert.ok(Date.now()-started<4000,'answered in '+(Date.now()-started)+' ms');
  assert.ok(longest<1000,'longest pause '+longest+' ms');
  holder.exec('ROLLBACK');holder.close();holder=null;
  assert.equal((await store.save(song)).code,201,'saved once the other program lets go');
  assert.equal(existsSync(file+'.damaged'),false);
 }finally{clearInterval(tick);holder?.close();await store?.close();await remove(home);}
});
test('A search index is saved even if another program has the old one open for a moment',async()=>{
 const root=await folder(),file=path.join(root,'kjv','search-index.bin');let holder;
 try{
  await mkdir(path.join(root,'kjv'));await writeFile(path.join(root,'kjv','JHN.json'),JSON.stringify([['Sample words to find']]));await writeFile(file,'WLSI2 an older index');
  holder=await open(file,'r');
  const search=createBibleSearch({root,listInstalled:async()=>[{id:'kjv',abbreviation:'KJV',installed:true,installedAt:1}]});
  assert.equal((await search.search('sample words')).results[0].reference,'John 1:1');await wait(250);
  if(process.platform==='win32')assert.equal((await readFile(file,'latin1')).slice(0,5),'WLSI2','Windows does not replace an open file');
  await holder.close();holder=null;
  await until(async()=>(await readFile(file,'latin1')).startsWith('WLSI3'),'the new index');
 }finally{await holder?.close();await remove(root);}
});
test('Verse search names only the Bibles it could really search',async()=>{
 const root=await folder();
 try{
  for(const id of ['good','empty'])await mkdir(path.join(root,id));
  await writeFile(path.join(root,'good','JHN.json'),JSON.stringify([['Sample words to find']]));
  const search=createBibleSearch({root,listInstalled:async()=>['good','empty','missing'].map(id=>({id,abbreviation:id.toUpperCase(),installed:true,installedAt:1}))});
  const found=await search.search('sample words');
  assert.deepEqual(found.searched,['GOOD']);assert.equal(found.results[0].reference,'John 1:1');
 }finally{await remove(root);}
});
