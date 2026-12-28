// Phone remote: starts the real companion on test ports with a throwaway data folder and synthetic shows.
// The remote listens on 127.0.0.1 here (WORDLIGHT_REMOTE_BIND) so tests never open a network port.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {THEMES,cleanDraft,cleanTextSlide,snapshot,validLive,referenceSize,lowerReferenceSize} from './dist/core.mjs';
import {createShow,addScene,activeShow,switchScene} from './dist/library.mjs';
import {cleanTimer} from './dist/timer.mjs';
import {createRemote,createLoginLimiter,createCommandLog,lanAddresses,hostAllowed,liveSummary,checkPassword,hashPassword,validStoredPassword} from './remote-server.mjs';
import {phoneReference,createBibleLookup,wordsOnLive,toggleWord,clearWords,slideVersion} from './remote-content.mjs';
import {newSong,editSong} from './dist/songs.mjs';
import {rsEcc,formatBits,qrMatrix,qrSvg} from './dist/qr.mjs';

const port=18828,remotePort=18829,remoteHost='127.0.0.1:'+remotePort,remoteOrigin='http://'+remoteHost;
const cwd=path.dirname(fileURLToPath(import.meta.url));
let server,dataDir,password='sample pass 1';
const wait=ms=>new Promise(r=>setTimeout(r,ms));

function request(targetPort,method,pathname,{headers={},body,raw}={}){
 return new Promise((resolve,reject)=>{
  const data=raw!==undefined?raw:body===undefined?undefined:JSON.stringify(body);
  const req=http.request({host:'127.0.0.1',port:targetPort,method,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...(data!==undefined&&raw===undefined?{'Content-Type':'application/json'}:{}),...(data!==undefined?{'Content-Length':Buffer.byteLength(data)}:{}),...headers}},res=>{
   let text='';res.on('data',c=>text+=c);res.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,body:json,text});});
  });
  req.on('error',reject);if(data!==undefined)req.write(data);req.end();
 });
}
const admin=(method,p,body,headers={})=>request(port,method,'/api/remote/'+p,{body,headers:{Origin:'http://127.0.0.1:'+port,...headers}});
const remote=(method,p,{body,cookie,headers={}}={})=>request(remotePort,method,p,{body,headers:{...(method==='POST'?{Origin:remoteOrigin}:{}),...(cookie?{Cookie:cookie}:{}),...headers}});
const state=async()=>(await request(port,'GET','/api/state')).body;
async function login(pass=password){
 const r=await remote('POST','/remote/api/login',{body:{password:pass}});
 assert.equal(r.status,200,JSON.stringify(r.body));
 return r.headers['set-cookie'][0].split(';')[0];
}
let commandCount=0;
const command=(cookie,body,id='cmd-'+(++commandCount)+'-'+Date.now())=>remote('POST','/remote/api/command',{cookie,body:{id,...body}});
// Opens an event stream and collects its messages, without the pings that come every 3 seconds. named keeps those too, and
// each message's event name ('message' if none).
function stream(targetPort,pathname,headers={}){
 return new Promise((resolve,reject)=>{
  const req=http.get({host:'127.0.0.1',port:targetPort,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...headers}},res=>{
   const messages=[],named=[];let buffer='';
   const ended=new Promise(done=>res.on('close',done));
   res.on('data',c=>{buffer+=c;let i;while((i=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,i);buffer=buffer.slice(i+2);const lines=block.split('\n'),line=lines.find(l=>l.startsWith('data: '));if(line){const data=JSON.parse(line.slice(6)),event=lines.find(l=>l.startsWith('event: '))?.slice(7)||'message';if(event!=='ping')messages.push(data);named.push({event,data,raw:block});}}});
   resolve({status:res.statusCode,messages,named,ended,close:()=>req.destroy()});
  });
  req.on('error',reject);
 });
}
async function until(check,ms=2000){for(let i=0;i<ms/20;i++){if(await check())return true;await wait(20);}return false;}
const portOpen=targetPort=>new Promise(resolve=>{const req=http.get({host:'127.0.0.1',port:targetPort,path:'/remote',headers:{Host:'127.0.0.1:'+targetPort}},res=>{res.resume();resolve(true);});req.on('error',()=>resolve(false));});

async function startServer(){
 server=spawn(process.execPath,['server.mjs'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(remotePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir},stdio:'ignore'});
 assert.ok(await until(async()=>{try{return (await request(port,'GET','/api/remote/status')).status===200;}catch{return false;}},5000),'companion did not start');
}
async function stopServer(){server.kill();await new Promise(r=>server.once('exit',r));}

// Synthetic fixture: two shows; the first has two scenes. Live shows scene 1, slide 1, with a timer and lower third set.
const slide=(id,heading,body)=>cleanTextSlide({id,heading,body});
const sampleSong=()=>editSong(newSong('Sample hymn'),{title:'Sample hymn',lyrics:['[Verse 1]','Sample first line','','[Chorus]','Sample chorus line'].join(String.fromCharCode(10)),arrangement:'Verse 1, Chorus'});
let fixture;
before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-remote-test-'));
 const service=createShow('Sample service');service.draft.textSlides=[slide('w','Welcome','Sample welcome text'),slide('a','Announcements','Sample notice one'),slide('c','Closing','Sample closing words')];
 const sermon=addScene(service,'Sermon');sermon.draft.textSlides=[slide('s1','Point one','Sample point one'),slide('s2','Point two','Sample point two '+'long text '.repeat(200))];
 const other=createShow('Sample evening');other.draft.textSlides=[slide('e','Evening','Sample evening text')];
 const library={format:'wordlight-library',version:1,activeShowId:service.id,shows:[service,other]};
 const live={...snapshot(service.draft,'text-w'),blank:false,timer:cleanTimer({durationMs:120000}),lowerThird:{height:280},showId:service.id,showTitle:'Sample service',sceneId:service.activeSceneId,sceneName:'Scene 1'};
 assert.ok(validLive(live));
 fixture={service,sermon,other};
 await mkdir(dataDir,{recursive:true});await writeFile(path.join(dataDir,'session.json'),JSON.stringify({app:'wordlight',library,live}));
 // A small installed Bible: John 3 and the start of John 4, with the verse numbers the steps need.
 const kjv=path.join(dataDir,'bibles','kjv'),chapter3=Array.from({length:17},(_,i)=>'Sample verse '+(i+1));
 chapter3[15]='Sample verse sixteen';chapter3[16]='Sample verse seventeen';
 await mkdir(kjv,{recursive:true});
 await writeFile(path.join(kjv,'manifest.json'),JSON.stringify({abbreviation:'KJV',credit:'',installedAt:1,verses:18}));
 await writeFile(path.join(kjv,'JHN.json'),JSON.stringify([[],[],chapter3,['Sample verse four one']]));
 // The first and last verses of the Bible, for stepping past either end.
 await writeFile(path.join(kjv,'GEN.json'),JSON.stringify([['Sample verse one','Sample verse two']]));
 await writeFile(path.join(kjv,'REV.json'),JSON.stringify(Array.from({length:22},(_,c)=>c===21?Array.from({length:21},(_,v)=>'Sample verse '+(v+1)):['Sample verse'])));
 await startServer();
});
after(async()=>{await stopServer();await rm(dataDir,{recursive:true,force:true});});

test('The remote is off by default: no password, nothing listening, and it cannot be turned on without a password',async()=>{
 const s=(await admin('GET','status')).body;
 assert.equal(s.enabled,false);assert.equal(s.hasPassword,false);assert.equal(s.running,false);
 assert.equal(await portOpen(remotePort),false);
 assert.equal((await admin('POST','enabled',{enabled:true})).status,409);
 assert.equal(await portOpen(remotePort),false);
});

test('Remote settings answer only the local studio',async()=>{
 assert.equal((await admin('GET','status',undefined,{Origin:'https://evil.example'})).status,403);
 assert.equal((await admin('POST','password',{password:'evil password'},{Origin:'https://studio.example.org'})).status,403);
 assert.equal((await request(port,'GET','/api/remote/status',{headers:{Host:'192.168.1.20:'+port}})).status,403);
 assert.equal((await request(port,'POST','/api/remote/password',{raw:'password=evilpassword',headers:{'Content-Type':'application/x-www-form-urlencoded'}})).status,415);
 assert.equal((await admin('GET','status')).body.hasPassword,false);
});

test('The password is stored only as a salted scrypt hash and is never returned',async()=>{
 assert.equal((await admin('POST','password',{password:'short'})).status,400);
 const first=await admin('POST','password',{password});
 assert.equal(first.status,200);assert.equal(first.body.hasPassword,true);
 assert.ok(!first.text.includes(password));assert.ok(!/hash|salt/i.test(first.text));
 const saved=JSON.parse(await readFile(path.join(dataDir,'remote.json'),'utf8'));
 assert.ok(!JSON.stringify(saved).includes(password));
 assert.equal(saved.password.algorithm,'scrypt');assert.ok(validStoredPassword(saved.password));
 assert.equal(Buffer.from(saved.password.salt,'base64').length,16);
 assert.equal(saved.enabled,false);
 // Setting it again uses a new salt.
 await admin('POST','password',{password});
 const again=JSON.parse(await readFile(path.join(dataDir,'remote.json'),'utf8'));
 assert.notEqual(again.password.salt,saved.password.salt);assert.notEqual(again.password.hash,saved.password.hash);
 // The password file is outside dist/ and the session file has no remote settings.
 assert.ok(!(await readFile(path.join(dataDir,'session.json'),'utf8')).includes('scrypt'));
});

test('Turning it on serves only the remote page; the page itself holds no show data',async()=>{
 const on=await admin('POST','enabled',{enabled:true});
 assert.equal(on.status,200);assert.equal(on.body.running,true);assert.ok(on.body.urls.length>=1);
 assert.ok(on.body.urls.every(u=>/^http:\/\/[\d.]+:18829\/remote$/.test(u.url)));
 const page=await remote('GET','/remote');
 assert.equal(page.status,200);assert.match(page.headers['content-security-policy'],/default-src 'none'/);
 assert.equal(page.headers['x-frame-options'],'DENY');
 assert.ok(!page.text.includes('Sample'));
 for(const file of ['/remote.mjs','/remote.css'])assert.equal((await remote('GET',file)).status,200,file);
});

test('Without signing in, nothing can be read or changed, and no studio route exists on the remote port',async()=>{
 for(const p of ['/remote/api/live','/remote/api/shows','/remote/api/slides','/remote/api/events'])assert.equal((await remote('GET',p)).status,401,p);
 assert.equal((await remote('POST','/remote/api/command',{body:{id:'unsigned-1',action:'blank',blank:true}})).status,401);
 for(const p of ['/api/state','/api/events','/api/remote/status','/api/songs','/api/assets','/api/bible/status','/api/bridge/code','/index.html','/app.js','/qr.mjs','/remote-setup.mjs','/remote/../api/state'])assert.equal((await remote('GET',p)).status,404,p);
 assert.equal((await remote('POST','/api/remote/password',{body:{password:'takeover pass'}})).status,404);
 assert.equal((await remote('POST','/api/state',{body:{live:null}})).status,404);
 // DNS rebinding: a request naming another host is refused.
 assert.equal((await remote('GET','/remote',{headers:{Host:'evil.example:'+remotePort}})).status,403);
 assert.equal((await state()).live.blank,false);
});

test('Sign-in needs JSON from the remote page itself and sets an HttpOnly SameSite cookie',async()=>{
 assert.equal((await request(remotePort,'POST','/remote/api/login',{raw:'password='+encodeURIComponent(password),headers:{Origin:remoteOrigin,'Content-Type':'application/x-www-form-urlencoded'}})).status,415);
 assert.equal((await request(remotePort,'POST','/remote/api/login',{body:{password}})).status,403,'missing Origin');
 assert.equal((await remote('POST','/remote/api/login',{body:{password},headers:{Origin:'https://evil.example'}})).status,403);
 assert.equal((await remote('POST','/remote/api/login',{body:{password},headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
 assert.equal((await remote('POST','/remote/api/login',{body:{password:'wrong password'}})).status,401);
 const ok=await remote('POST','/remote/api/login',{body:{password}});
 assert.equal(ok.status,200);
 const cookie=ok.headers['set-cookie'][0];
 assert.match(cookie,/^wordlight_remote=[A-Za-z0-9_-]{40,};/);assert.match(cookie,/HttpOnly/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/Max-Age=2592000/);
 assert.deepEqual(ok.body,{ok:true});
 assert.equal((await remote('GET','/remote/api/live',{cookie:cookie.split(';')[0]})).status,200);
});

test('Browsing shows, scenes and slides never changes the studio preview or the screen; replies stay small',async t=>{
 const cookie=await login(),before=await state();
 const shows=await remote('GET','/remote/api/shows',{cookie});
 assert.equal(shows.status,200);
 assert.deepEqual(shows.body.shows.map(s=>s.title),['Sample service','Sample evening']);
 assert.deepEqual(shows.body.shows[0].scenes.map(s=>s.name),['Scene 1','Sermon']);
 assert.ok(!('draft' in shows.body.shows[0])&&!shows.text.includes('Sample welcome text'));
 const slides=await remote('GET','/remote/api/slides?show='+fixture.service.id+'&scene='+fixture.sermon.id,{cookie});
 // The long second slide continues on three more pages.
 assert.equal(slides.status,200);assert.equal(slides.body.total,5);
 assert.deepEqual(slides.body.slides.map(s=>s.id),['text-s1','text-s2','text-s2-page-1','text-s2-page-2','text-s2-page-3']);
 assert.ok(slides.body.slides[1].text.length<=120);
 assert.equal((await remote('GET','/remote/api/slides?show=nope',{cookie})).status,404);
 const live=await remote('GET','/remote/api/live',{cookie});
 assert.equal(live.body.current.id,'text-w');assert.equal(live.body.next.title,'Announcements');
 const after=await state();
 assert.equal(JSON.stringify(after.library),JSON.stringify(before.library));assert.equal(JSON.stringify(after.live),JSON.stringify(before.live));
 t.diagnostic('bytes: live '+live.text.length+', shows '+shows.text.length+', slides page '+slides.text.length);
});

test('Send to live uses the chosen scene, keeps timer and lower third, and reaches OBS outputs and phones',async()=>{
 const cookie=await login(),before=await state();
 const output=await stream(port,'/api/events?view=output'),phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.equal(phone.status,200);
 assert.ok(await until(()=>output.messages.length===1&&phone.messages.length===1));
 const r=await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.sermon.id,slideId:'text-s2'});
 assert.equal(r.status,200,JSON.stringify(r.body));
 const now=(await state()).live;
 assert.equal(now.sceneId,fixture.sermon.id);assert.equal(now.sceneName,'Sermon');assert.equal(now.slides[now.index].id,'text-s2');assert.equal(now.blank,false);
 assert.deepEqual(now.timer,before.live.timer);assert.equal(now.lowerThird.height,280);
 assert.ok(now.updated>before.live.updated);
 // The studio's own library, active scene and preview are untouched.
 assert.equal(JSON.stringify((await state()).library),JSON.stringify(before.library));
 assert.ok(await until(()=>output.messages.length===2&&phone.messages.length===2));
 assert.equal(output.messages[1].live.updated,now.updated);
 assert.equal(phone.messages[1].updated,now.updated);assert.equal(phone.messages[1].current.id,'text-s2');
 assert.ok(phone.messages[1].current.text.length<=600);
 assert.equal((await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.sermon.id,slideId:'text-missing'})).status,404);
 assert.equal((await command(cookie,{action:'send',showId:fixture.other.id,sceneId:'not-a-scene',slideId:'text-e'})).status,404);
 output.close();phone.close();
});

test('Next and previous: a resent command id is applied once and a stale screen is refused',async()=>{
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 let live=(await state()).live;
 const first=await command(cookie,{action:'next',base:live.updated},'retry-next-0001');
 assert.equal(first.status,200);assert.equal(first.body.live.index,1);
 // The same id again (a network retry) answers the same and does not move a second time.
 const repeat=await command(cookie,{action:'next',base:live.updated},'retry-next-0001');
 const answer=({body})=>({...body,live:{...body.live,serverNow:0}});// The clock in a repeated answer is the clock of now.
 assert.deepEqual(answer(repeat),answer(first));assert.ok(repeat.body.live.serverNow>=first.body.live.serverNow);
 assert.equal((await state()).live.index,1);
 // A new tap carrying the old screen is refused instead of jumping.
 const stale=await command(cookie,{action:'next',base:live.updated});
 assert.equal(stale.status,409);assert.equal(stale.body.live.index,1);
 assert.equal((await state()).live.index,1);
 live=(await state()).live;
 assert.equal((await command(cookie,{action:'previous',base:live.updated})).body.live.index,0);
 live=(await state()).live;
 assert.equal((await command(cookie,{action:'previous',base:live.updated})).body.live.index,0,'stays on the first slide');
 assert.equal((await command(cookie,{action:'next'},'short')).status,400,'id too short');
 assert.equal((await command(cookie,{action:'jump'})).status,400);
});

test('A send repeated after a network gap goes through on the same screen and is refused once the screen has moved on',async()=>{
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 const seen=(await state()).live.updated;
 assert.equal((await command(cookie,{action:'text',heading:'Sample repeated heading',body:'Sample repeated text',seen})).status,200);
 // The screen changed after the tap (here by that first send), so a send still carrying the old screen is late.
 const moved=(await state()).live;
 const late=await command(cookie,{action:'text',heading:'Sample late heading',body:'Sample late text',seen});
 assert.equal(late.status,409);assert.match(late.body.error,/reconnecting/);
 assert.equal((await state()).live.updated,moved.updated,'the newer screen stayed');
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
});
test('Phones stay signed in when Wordlight is stopped and started again',async()=>{
 const cookie=await login(),gone=new Promise(r=>server.once('exit',r));
 assert.equal((await request(port,'POST','/api/app/quit',{body:{},headers:{Origin:'http://127.0.0.1:'+port}})).status,200);
 await gone;await startServer();
 assert.ok(await until(()=>portOpen(remotePort),3000),'the remote came back');
 assert.equal((await remote('GET','/remote/api/live',{cookie})).status,200,'the same phone is still signed in');
});
test('Hide/show and the countdown go through the same live state',async()=>{
 const cookie=await login();
 assert.equal((await command(cookie,{action:'blank',blank:true})).status,200);
 assert.equal((await state()).live.blank,true);
 assert.equal((await command(cookie,{action:'blank'})).status,400);
 assert.equal((await command(cookie,{action:'blank',blank:false})).status,200);
 assert.equal((await state()).live.blank,false);
 assert.equal((await command(cookie,{action:'timer',timer:'start'})).status,200);
 let t=(await state()).live.timer;assert.equal(t.running,true);assert.ok(t.startedAt>0);
 await wait(30);
 assert.equal((await command(cookie,{action:'timer',timer:'pause'})).body.live.timer.running,false);
 t=(await state()).live.timer;assert.equal(t.running,false);assert.ok(t.valueMs<120000);
 await command(cookie,{action:'timer',timer:'reset'});
 t=(await state()).live.timer;assert.equal(t.valueMs,120000);assert.equal(t.mode,'countdown');
 assert.equal((await command(cookie,{action:'timer',timer:'explode'})).status,400,'only the known timer actions');
 assert.equal((await command(cookie,{action:'timer',timer:'show'})).body.live.timer.visible,true);
 assert.equal((await command(cookie,{action:'timer',timer:'hide'})).body.live.timer.visible,false);
 // Counting down to a time of day, on the laptop's clock; the phone gets what it needs to show it.
 const until=await command(cookie,{action:'timer-set',mode:'until',until:'23:59'});
 assert.equal(until.status,200);
 t=(await state()).live.timer;assert.equal(t.mode,'until');assert.equal(t.untilTime,'23:59');assert.ok(t.targetAt>0);
 assert.equal(until.body.live.timer.targetAt,t.targetAt,'the phone summary carries the target time');
 assert.equal((await command(cookie,{action:'timer-set',mode:'until',until:'9am'})).status,400,'a time must look like 10:00');
 assert.equal((await command(cookie,{action:'timer-set',mode:'countdown',minutes:2})).status,200);
 assert.equal((await command(cookie,{action:'timer',timer:'start'})).status,200);
});

test('Closing the phone or losing the connection leaves the screen alone; a reconnect gets the latest screen',async()=>{
 const cookie=await login(),before=(await state()).live;
 const phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.ok(await until(()=>phone.messages.length===1));
 phone.close();await wait(150);
 const after=(await state()).live;
 assert.equal(after.updated,before.updated);assert.equal(after.blank,false);assert.equal(after.timer.running,true);
 // Meanwhile the studio changes the screen; the next connection starts with it.
 await request(port,'POST','/api/state',{body:{live:{...after,index:2,updated:Date.now()+5}},headers:{Origin:'http://127.0.0.1:'+port}});
 const again=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.ok(await until(()=>again.messages.length===1));
 assert.equal(again.messages[0].index,2);assert.equal(again.messages[0].updated,(await state()).live.updated);
 again.close();
});

test('A phone reference can skip the colon, and bare numbers mean the verse on screen',()=>{
 assert.equal(phoneReference('John 3 16').reference,'John 3:16');
 assert.equal(phoneReference('1 cor 13 4 7').reference,'1 Corinthians 13:4-7');
 assert.equal(phoneReference('1 John 3 16-18').reference,'1 John 3:16-18');
 assert.equal(phoneReference('Psalm 23').reference,'Psalms 23');
 const onScreen={bookId:'JHN',chapter:3,verse:16};
 assert.equal(phoneReference('17',onScreen).reference,'John 3:17');
 assert.equal(phoneReference('14-16',onScreen).reference,'John 3:14-16');
 assert.equal(phoneReference('4:2',onScreen).reference,'John 4:2');
 assert.equal(phoneReference('4 2',onScreen).reference,'John 4:2');
 assert.throws(()=>phoneReference('17'),/book name/);
 assert.throws(()=>phoneReference('Zzz 3 16'),/Book not found/);
});

test('An online Bible is looked up on the laptop and kept; a failure is reported, never replaced',async()=>{
 let calls=0,reachable=true;
 const verses=[{book_id:'JHN',book_name:'John',chapter:3,verse:16,text:'Online words'}];
 const request=async url=>{calls++;assert.match(url,/^https:\/\/bible-api\.com\/John%203%3A16\?translation=web/);if(!reachable)throw new Error('offline');return new Response(JSON.stringify({verses}));};
 const lookup=createBibleLookup({bibles:{installed:async()=>false,list:async()=>[]},apiBible:{status:async()=>({ready:false})},request});
 const found=phoneReference('John 3 16');
 assert.equal((await lookup.passage('web',found)).text,'Online words');
 await lookup.passage('web',found);assert.equal(calls,1,'the second lookup comes from the laptop');
 await assert.rejects(lookup.passage('nope',found),/Choose a Bible version/);
 reachable=false;
 const other=createBibleLookup({bibles:{installed:async()=>false,list:async()=>[]},apiBible:{status:async()=>({ready:false})},request});
 await assert.rejects(other.passage('web',found),/needs the internet/);
 assert.equal((await lookup.versions()).length,8);
});

test('A called verse goes live from the phone, keeps the look and timer, and steps by verse past its end',async()=>{
 const cookie=await login(),before=(await state()).live;
 const output=await stream(port,'/api/events?view=output');
 assert.ok(await until(()=>output.messages.length===1));
 for(const p of ['/remote/api/screen','/remote/api/bible/books','/remote/api/bible/versions','/remote/api/bible/look?q=John+3+16&version=kjv','/remote/api/songs','/remote/api/song?id=x'])assert.equal((await remote('GET',p)).status,401,p);
 const versions=(await remote('GET','/remote/api/bible/versions',{cookie})).body.versions;
 assert.deepEqual([versions[0].id,versions[0].installed],['kjv',true]);
 assert.equal((await remote('GET','/remote/api/bible/books',{cookie})).body.books.length,66);
 const look=await remote('GET','/remote/api/bible/look?q=John+3+16-17&version=kjv',{cookie});
 assert.equal(look.status,200,JSON.stringify(look.body));
 assert.equal(look.body.reference,'John 3:16-17');assert.equal(look.body.total,2);assert.equal(look.body.verses[1].text,'Sample verse seventeen');
 assert.equal((await state()).live.updated,before.updated,'a preview never changes the screen');
 assert.equal((await remote('GET','/remote/api/bible/look?q=Zzz+3+16&version=kjv',{cookie})).status,400);
 const sent=await command(cookie,{action:'bible',reference:'John 3 16',version:'kjv'});
 assert.equal(sent.status,200,JSON.stringify(sent.body));
 assert.equal(sent.body.live.current.title,'John 3:16');assert.equal(sent.body.live.verseSteps,true);assert.equal(sent.body.live.version,'kjv');
 let now=(await state()).live;
 assert.ok(validLive(now));assert.equal(now.slides[0].text,'Sample verse sixteen');assert.equal(now.slides[0].translation,'KJV');
 assert.equal(now.style.theme,before.style.theme);assert.deepEqual(now.lowerThird,before.lowerThird);assert.equal(now.timer.durationMs,before.timer.durationMs);assert.equal(now.blank,false);
 assert.ok(await until(()=>output.messages.at(-1).live.updated===now.updated),'the output has the verse');
 // Next runs off the end of the verses on screen into the following verse, then over the chapter end, and back.
 const step=async action=>{const r=await command(cookie,{action,base:(await state()).live.updated});assert.equal(r.status,200,JSON.stringify(r.body));return r.body.live.current.title;};
 assert.equal(await step('next'),'John 3:17');
 assert.equal(await step('next'),'John 4:1');
 assert.equal(await step('previous'),'John 3:17');
 // Bare numbers use the verse on screen.
 assert.equal((await remote('GET','/remote/api/bible/look?q=16&version=kjv',{cookie})).body.reference,'John 3:16');
 assert.equal((await command(cookie,{action:'bible',reference:'16',version:'kjv'})).body.live.current.title,'John 3:16');
 assert.equal((await command(cookie,{action:'bible',reference:'John 3:99',version:'kjv'})).status,404);
 assert.equal((await command(cookie,{action:'bible',reference:'John 3:16',version:'nope'})).status,400);
 assert.equal((await state()).live.slides[0].reference,'John 3:16','a failed lookup leaves the screen alone');
 output.close();
});

test('Words highlighted in the studio stay highlighted on verses from the phone, with no word-study slides',async()=>{
 const cookie=await login(),{draft}=await state(),headers={Origin:'http://127.0.0.1:'+port};
 const notes=[{id:'word',word:'verse',color:'#1e6594',emphasis:'highlight'},{id:'slide',word:'Sample',color:'#8b5b31',emphasis:'underline',slideId:'a-text-slide'}];
 await request(port,'POST','/api/state',{body:{draft:{...draft,notes}},headers});
 const highlighted=async()=>{const {live}=await state();assert.equal(live.slides.length,1,'the highlight adds no slides');return live.style.highlights.map(h=>[h.word,h.color,h.emphasis]);};
 const wanted=[['verse','#1e6594','highlight']];
 assert.equal((await command(cookie,{action:'bible',reference:'John 3 16',version:'kjv'})).status,200);
 assert.deepEqual(await highlighted(),wanted);
 assert.equal((await command(cookie,{action:'next',base:(await state()).live.updated})).body.live.current.title,'John 3:17');
 assert.deepEqual(await highlighted(),wanted,'stepping to the next verse keeps them');
 await request(port,'POST','/api/state',{body:{draft},headers});
 assert.equal((await command(cookie,{action:'bible',reference:'John 3 16',version:'kjv'})).status,200);
 assert.deepEqual(await highlighted(),[]);
});

test('The Bible reference look set in the studio stays on verses from the phone, and sizes stay in range',async()=>{
 assert.equal(referenceSize(500),90);assert.equal(referenceSize(undefined),58);assert.equal(lowerReferenceSize(1),18);assert.equal(lowerReferenceSize('44'),44);
 const cookie=await login(),{draft}=await state(),headers={Origin:'http://127.0.0.1:'+port};
 const look=cleanDraft({...draft,referenceSize:60,lowerReferenceSize:44,referenceColor:'#112233'});
 await request(port,'POST','/api/state',{body:{live:{...snapshot(look),updated:Date.now()+5}},headers});
 assert.equal((await command(cookie,{action:'bible',reference:'John 3 16',version:'kjv'})).status,200);
 const {style}=(await state()).live;
 assert.deepEqual([style.referenceSize,style.lowerReferenceSize,style.referenceColor],[60,44,'#112233']);
});

test('A word changed in the studio reaches the verse on screen straight away, and removing it clears it',async()=>{
 const cookie=await login(),{draft}=await state(),headers={Origin:'http://127.0.0.1:'+port};
 assert.equal((await command(cookie,{action:'bible',reference:'John 3 16',version:'kjv'})).status,200);
 const sent=(await state()).live,output=await stream(port,'/api/events?view=output');
 assert.ok(await until(()=>output.messages.length===1));
 const shown=()=>output.messages.at(-1).live.style.highlights.map(h=>h.word).join();
 await request(port,'POST','/api/state',{body:{draft:{...draft,notes:[{id:'word',word:'verse',color:'#1e6594',emphasis:'highlight'}]}},headers});
 assert.ok(await until(()=>shown()==='verse'),'the output has the word');
 const now=(await state()).live;
 assert.ok(now.updated>sent.updated);assert.deepEqual(now.slides,sent.slides,'only the highlight changed');assert.equal(now.index,sent.index);
 assert.equal((await command(cookie,{action:'next',base:now.updated})).status,200,'the phone carries on from the new screen');
 assert.deepEqual((await state()).live.style.highlightWords,['verse']);
 await request(port,'POST','/api/state',{body:{draft},headers});
 assert.ok(await until(()=>shown()===''),'removing the word clears it');
 output.close();
});

test('Only that item or a phone verse takes a new word; moving between items leaves the screen alone',async()=>{
 const before=structuredClone((await state()).library),show=activeShow(before),other=addScene(show,'Other');
 const screen=snapshot(show.draft),phone={...screen,showId:'',bibleVersion:'kjv'},item={...screen,showId:show.id,sceneId:show.activeSceneId},elsewhere={...screen,showId:'another',sceneId:'another'};
 const after=structuredClone(before),word={id:'word',word:'verse',color:'#1e6594',emphasis:'highlight'},oneSlide={id:'slide',word:'Sample',color:'#8b5b31',emphasis:'underline',slideId:'a-text-slide'};
 activeShow(after).draft.notes=[word,oneSlide];
 const words=live=>live.style.highlights.map(h=>h.word);
 assert.deepEqual(words(wordsOnLive(phone,before,after)),['verse'],'one slide\'s formatting stays off a phone verse');
 assert.deepEqual(words(wordsOnLive(item,before,after)),['verse','Sample']);
 assert.equal(wordsOnLive(elsewhere,before,after),elsewhere);
 assert.equal(wordsOnLive(phone,before,structuredClone(before)),phone,'no change, no new screen');
 const moved=structuredClone(after);switchScene(activeShow(moved),other.id);
 assert.equal(wordsOnLive(phone,after,moved),phone);assert.equal(wordsOnLive(item,after,moved),item);
});

test('Back returns to the slide before the called verse, and Slides jumps anywhere in the deck on screen',async()=>{
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-a'});
 const sermon=(await state()).live;
 const list=await remote('GET','/remote/api/screen',{cookie});
 assert.equal(list.body.total,3);assert.equal(list.body.slides[2].title,'Closing');
 assert.equal((await command(cookie,{action:'goto',index:2,base:sermon.updated})).body.live.index,2);
 const moved=(await state()).live;
 assert.equal((await command(cookie,{action:'goto',index:0,base:sermon.updated})).status,409,'a stale tap is refused');
 assert.equal((await command(cookie,{action:'goto',index:9,base:moved.updated})).status,409);
 const verse=await command(cookie,{action:'bible',reference:'John 3:16',version:'kjv'});
 assert.equal(verse.body.live.backTo,'Closing','Back names the slide it returns to');
 await command(cookie,{action:'timer',timer:'pause'});
 const goBack=async()=>command(cookie,{action:'back',base:(await state()).live.updated});
 assert.equal((await command(cookie,{action:'back',base:1})).status,409,'a stale tap is refused');
 const back=await goBack();
 assert.equal(back.status,200,JSON.stringify(back.body));
 const now=(await state()).live;
 assert.equal(now.slides[now.index].id,moved.slides[2].id);assert.equal(now.showId,moved.showId);assert.equal(now.blank,false);
 assert.equal(now.timer.running,false,'Back keeps the timer as it is now');
 while((await remote('GET','/remote/api/live',{cookie})).body.backTo)await goBack();
 assert.equal((await goBack()).status,409);
 // Next off the end of a deck the studio sent keeps a way back to that deck, and verse steps after it do not add up.
 const verse17={id:'passage-JHN-3-17',type:'passage',text:'Studio verse',reference:'John 3:17',translation:'KJV',versePoint:{bookId:'JHN',chapter:3,verse:17},title:'John 3:17'};
 await request(port,'POST','/api/state',{body:{live:{...now,bibleVersion:undefined,slides:[verse17],index:0,showTitle:'Studio deck',updated:Date.now()+5}},headers:{Origin:'http://127.0.0.1:'+port}});
 const stepped=await command(cookie,{action:'next',base:(await state()).live.updated});
 assert.equal(stepped.body.live.current.title,'John 4:1');assert.equal(stepped.body.live.backTo,'John 3:17');
 await command(cookie,{action:'previous',base:(await state()).live.updated});
 assert.equal((await goBack()).body.live.current.text,'Studio verse');
 assert.equal((await remote('GET','/remote/api/live',{cookie})).body.backTo,'','one Back returns to the studio deck');
});

test('Songs, text, the timer and graphics all work from the phone',async()=>{
 const cookie=await login();
 const saved=await request(port,'POST','/api/songs/library',{body:{song:sampleSong()},headers:{Origin:'http://127.0.0.1:'+port}});
 assert.ok([200,201].includes(saved.status),JSON.stringify(saved.body));
 const found=await remote('GET','/remote/api/songs?q=sample+hymn',{cookie});
 assert.equal(found.body.songs.length,1);
 const song=await remote('GET','/remote/api/song?id='+encodeURIComponent(found.body.songs[0].id),{cookie});
 assert.equal(song.body.title,'Sample hymn');assert.deepEqual(song.body.parts.map(p=>p.section),['Verse 1','Chorus']);
 const live=await command(cookie,{action:'song',songId:found.body.songs[0].id,position:1});
 assert.equal(live.status,200,JSON.stringify(live.body));assert.equal(live.body.live.current.title,'Sample hymn · Chorus');
 assert.ok(validLive((await state()).live));
 assert.equal((await command(cookie,{action:'song',songId:found.body.songs[0].id,position:7})).status,404);
 assert.equal((await command(cookie,{action:'song',songId:'missing',position:0})).status,404);

 assert.equal((await command(cookie,{action:'text'})).status,400);
 const text=await command(cookie,{action:'text',heading:'Sample notice',body:'Sample body'});
 assert.equal(text.body.live.current.title,'Sample notice');
 assert.ok(validLive((await state()).live));

 const timer=await command(cookie,{action:'timer-set',minutes:10,mode:'countdown'});
 assert.equal(timer.body.live.timer.durationMs,600000);assert.equal(timer.body.live.timer.running,false);
 assert.equal((await command(cookie,{action:'timer-set',minutes:0})).status,400);

 assert.equal((await command(cookie,{action:'lower-third',visible:false})).body.live.lowerThird,false);
 assert.equal((await command(cookie,{action:'lower-third'})).status,400);
 assert.equal((await command(cookie,{action:'lower-third',visible:true})).body.live.lowerThird,true);
 assert.equal((await command(cookie,{action:'graphics',element:'logo',visible:true})).status,400,'no logo chosen yet');
 assert.equal((await command(cookie,{action:'graphics',element:'card',visible:true})).status,400,'an empty card');
 assert.equal((await command(cookie,{action:'graphics',element:'stage',visible:true})).status,400);
 const card=await command(cookie,{action:'graphics',element:'card',visible:true,title:'Sample speaker',subtitle:''});
 assert.equal(card.body.live.graphics.card.visible,true);assert.equal(card.body.live.graphics.card.title,'Sample speaker');
 assert.equal((await state()).live.graphics.card.title,'Sample speaker');
 assert.equal((await command(cookie,{action:'graphics',element:'card',visible:false})).body.live.graphics.card.visible,false);
 assert.equal((await command(cookie,{action:'graphics',element:'background',visible:true})).body.live.graphics.background.visible,true);
 assert.equal((await command(cookie,{action:'graphics',element:'background',visible:false})).status,200);
 // A quick ticker from the phone: it starts scrolling now and keeps the look set on the laptop.
 assert.equal((await command(cookie,{action:'graphics',element:'ticker',visible:true,text:'  '})).status,400,'a ticker needs words');
 const sentAt=Date.now(),ticker=await command(cookie,{action:'graphics',element:'ticker',visible:true,text:'Please see the ushers at the gate'});
 assert.equal(ticker.status,200);
 assert.deepEqual({visible:ticker.body.live.graphics.ticker.visible,text:ticker.body.live.graphics.ticker.text,passes:ticker.body.live.graphics.ticker.passes},{visible:true,text:'Please see the ushers at the gate',passes:3});
 assert.ok(ticker.body.live.graphics.ticker.leftMs>0,'the phone is told how long it has left');
 const tickerOnAir=(await state()).live.graphics.ticker;
 assert.ok(tickerOnAir.startedAt>=sentAt-5&&tickerOnAir.startedAt<=Date.now(),'it starts from the right edge now');
 assert.equal(tickerOnAir.onObs,true);assert.equal(tickerOnAir.onScreen,false,'in OBS, not on the projector');
 assert.equal((await command(cookie,{action:'graphics',element:'ticker',visible:false})).body.live.graphics.ticker.visible,false);
 // Saved graphics: the phone gets their names only, and one tap switches each on or off.
 assert.equal((await request(port,'POST','/api/settings',{headers:{Origin:'http://127.0.0.1:'+port},body:{savedGraphics:[{id:'white',name:'White screen',kind:'background',look:{color:'#ffffff'}},{id:'title',name:'Sermon title',kind:'card',look:{}},{id:'count',name:'Countdown',kind:'timer',look:{minutes:20}}]}})).status,200);
 assert.deepEqual((await remote('GET','/remote/api/settings',{cookie})).body.savedGraphics,[{id:'white',name:'White screen'},{id:'title',name:'Sermon title'},{id:'count',name:'Countdown'}]);
 assert.deepEqual((await command(cookie,{action:'graphics-saved',graphic:'white',visible:true})).body.live.graphics.on,['white']);
 const counting=(await command(cookie,{action:'graphics-saved',graphic:'count',visible:true})).body.live;
 assert.deepEqual(counting.graphics.on,['white','count']);assert.equal(counting.timer.running,true);assert.equal(counting.timer.durationMs,1200000);
 assert.equal((await command(cookie,{action:'graphics-saved',graphic:'title',visible:true})).status,400,'no words typed yet');
 assert.equal((await command(cookie,{action:'graphics-saved',graphic:'gone',visible:true})).status,404);
 assert.deepEqual((await command(cookie,{action:'graphics-saved',graphic:'white',visible:false})).body.live.graphics.on,['count']);
 // A saved countdown shows even with the timer kept off OBS; the plain Timer button afterwards does not.
 const origin={Origin:'http://127.0.0.1:'+port},before=(await state()).live;
 assert.equal((await request(port,'POST','/api/state',{headers:origin,body:{live:{...before,updated:before.updated+1,timer:{...before.timer,onObs:false}}}})).status,200);
 assert.equal((await command(cookie,{action:'graphics',element:'logo',visible:false})).body.live.graphics.timer.offObs,false);
 await command(cookie,{action:'graphics',element:'timer',visible:false});
 const plain=(await command(cookie,{action:'graphics',element:'timer',visible:true})).body.live.graphics;
 assert.deepEqual(plain.on,[]);assert.equal(plain.timer.offObs,true);
 await command(cookie,{action:'graphics',element:'timer',visible:false});
 assert.equal((await request(port,'POST','/api/settings',{headers:{Origin:'http://127.0.0.1:'+port},body:{savedGraphics:[]}})).status,200);
});

test('Changing the password, signing out and turning off end sessions, including open live streams',async()=>{
 const a=await login();
 const open=await stream(remotePort,'/remote/api/events',{Cookie:a});
 assert.ok(await until(()=>open.messages.length===1));
 password='another pass 2';
 assert.equal((await admin('POST','password',{password})).status,200);
 await Promise.race([open.ended,wait(1000).then(()=>assert.fail('stream stayed open'))]);
 assert.equal((await remote('GET','/remote/api/live',{cookie:a})).status,401);
 assert.equal((await remote('POST','/remote/api/login',{body:{password:'sample pass 1'}})).status,401);
 const b=await login();
 assert.equal((await admin('POST','signout',{})).status,200);
 assert.equal((await remote('GET','/remote/api/live',{cookie:b})).status,401);
 const c=await login();
 assert.equal((await remote('POST','/remote/api/logout',{cookie:c,body:{}})).status,200);
 assert.equal((await remote('GET','/remote/api/live',{cookie:c})).status,401);
 const d=await login();
 assert.equal((await admin('POST','enabled',{enabled:false})).body.running,false);
 assert.equal(await portOpen(remotePort),false);
 assert.equal((await admin('POST','enabled',{enabled:true})).body.running,true);
 assert.equal((await remote('GET','/remote/api/live',{cookie:d})).status,401);
 // Turning the remote off or on never touched the screen.
 assert.equal((await state()).live.blank,false);
});

test('Many commands at once are answered or refused, never left growing',async()=>{
 const cookie=await login();
 const results=await Promise.all([...Array(12)].map((_,i)=>command(cookie,{action:'blank',blank:i%2===0})));
 assert.ok(results.every(r=>r.status===200||r.status===429),results.map(r=>r.status).join());
 assert.equal((await command(cookie,{action:'blank',blank:false})).status,200);
 assert.equal((await state()).live.blank,false);
});

test('A damaged or tampered password file, with no good copy, leaves the remote off until a new password is set',async()=>{
 await stopServer();
 const file=path.join(dataDir,'remote.json'),copy=path.join(dataDir,'remote.prev.json'),good=JSON.parse(await readFile(file,'utf8'));
 assert.equal(good.enabled,true);
 for(const bad of [{...good.password,hash:''},{...good.password,N:2},{...good.password,salt:'AAAA'},{algorithm:'scrypt'}]){
  assert.equal(validStoredPassword(bad),false);assert.equal(await checkPassword('',bad),false);assert.equal(await checkPassword(password,bad),false);
 }
 // The copy is tampered with too, then gone altogether.
 for(const target of [file,copy])await writeFile(target,JSON.stringify({...good,password:{...good.password,hash:''}}));
 await startServer();
 let s=(await admin('GET','status')).body;
 assert.equal(s.enabled,false);assert.equal(s.hasPassword,false);assert.match(s.error,/damaged/);
 assert.equal(await portOpen(remotePort),false);
 await stopServer();
 await rm(copy);await writeFile(file,'{not json');
 await startServer();
 s=(await admin('GET','status')).body;assert.equal(s.hasPassword,false);assert.match(s.error,/damaged/);
 assert.equal((await admin('POST','password',{password})).status,200);
 s=(await admin('POST','enabled',{enabled:true})).body;assert.equal(s.running,true);assert.equal(s.error,'');
 // A restart with a good file starts the remote again by itself.
 await stopServer();await startServer();
 assert.ok(await until(()=>portOpen(remotePort)));
 await login();
});

test('A damaged settings file is replaced by its copy, which never brings back an old password or turns the remote on again',async()=>{
 const file=path.join(dataDir,'remote.json'),copy=path.join(dataDir,'remote.prev.json'),old=password;
 const damage=async()=>{await stopServer();assert.equal(await readFile(copy,'utf8'),await readFile(file,'utf8'),'the copy is up to date');await writeFile(file,'');await startServer();};
 password='newer pass 3';assert.equal((await admin('POST','password',{password})).status,200);
 await damage();
 assert.ok(await until(()=>portOpen(remotePort)),'on again by itself');
 assert.equal((await remote('POST','/remote/api/login',{body:{password:old}})).status,401);await login();
 assert.equal((await admin('POST','enabled',{enabled:false})).status,200);
 await damage();
 const s=(await admin('GET','status')).body;assert.deepEqual([s.enabled,s.hasPassword,s.running,s.error],[false,true,false,'']);
 assert.equal((await admin('POST','enabled',{enabled:true})).body.running,true);
});

test('A damaged settings file is kept aside, the copy is used when there is a good one, and the operator is told',async()=>{
 const good=JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}),tampered=JSON.stringify({version:1,enabled:true,password:{...JSON.parse(good).password,N:2}});
 for(const [text,copy,recovered] of [['{not json',good,true],['',good,true],['[]',good,true],[tampered,good,true],['{not json',null,false],['{not json',tampered,false]]){
  const dir=await mkdtemp(path.join(tmpdir(),'wordlight-remote-damaged-')),name=JSON.stringify([text.slice(0,20),!!copy,recovered]),notices=[];
  await writeFile(path.join(dir,'remote.json'),text);if(copy)await writeFile(path.join(dir,'remote.prev.json'),copy);
  const open=()=>createRemote({getState:()=>({}),dataDir:dir,root:cwd,localOrigins:()=>[],onNotice:said=>notices.push(said),port:18836,bind:'127.0.0.1'});
  const status=async made=>{let body;await made.handleAdmin({method:'GET',headers:{}},{writeHead(){},end(sent){body=JSON.parse(sent);}},new URL('http://127.0.0.1/api/remote/status'));return body;};
  const made=open();let again;
  try{
   await made.start();
   const s=await status(made);assert.deepEqual([s.running,s.hasPassword],[recovered,recovered],name);
   if(recovered)assert.equal(s.error,'',name);else assert.match(s.error,/damaged/,name);
   const kept=(await readdir(dir)).filter(n=>/^remote-damaged-.*\.json$/.test(n));
   assert.equal(kept.length,1,name);assert.equal(await readFile(path.join(dir,kept[0]),'utf8'),text,name);
   assert.equal(notices.length,1,name);assert.ok(notices[0].includes(kept[0]),name);assert.match(notices[0],recovered?/saved copy is in use/:/Set a new password/,name);
   assert.deepEqual((await readdir(dir)).filter(n=>n.endsWith('.tmp')),[],name);
   if(recovered){
    // The next start finds a good file and has nothing to say.
    await made.close();again=open();await again.start();assert.equal((await status(again)).running,true,name);assert.equal(notices.length,1,name);
   }
  }finally{await made.close();await again?.close();await rm(dir,{recursive:true,force:true});}
 }
 // One that is there but cannot be read (here a folder in its place) is left alone, and a missing one means never set up.
 for(const folder of [true,false]){
  const dir=await mkdtemp(path.join(tmpdir(),'wordlight-remote-damaged-')),notices=[];
  await writeFile(path.join(dir,'remote.prev.json'),good);if(folder)await mkdir(path.join(dir,'remote.json'));
  const made=createRemote({getState:()=>({}),dataDir:dir,root:cwd,localOrigins:()=>[],onNotice:said=>{notices.push(said);throw new Error('a notice that fails stops nothing');},port:18836,bind:'127.0.0.1'});
  try{
   await made.start();assert.equal(await portOpen(18836),false);assert.equal(notices.length,folder?1:0);
   assert.deepEqual((await readdir(dir)).sort(),folder?['remote.json','remote.prev.json']:['remote.prev.json']);
  }finally{await made.close();await rm(dir,{recursive:true,force:true});}
 }
});

test('Repeated wrong passwords lock that address for a while',async()=>{
 for(let i=0;i<5;i++)assert.equal((await remote('POST','/remote/api/login',{body:{password:'wrong '+i+' pass'}})).status,401);
 const locked=await remote('POST','/remote/api/login',{body:{password}});
 assert.equal(locked.status,429);assert.ok(Number(locked.headers['retry-after'])>0);
});

test('Helpers: bounded tables, network address choice, host check, trimmed live summary',async()=>{
 const limiter=createLoginLimiter({maxEntries:50,globalPerMinute:1e9});
 for(let i=0;i<1000;i++)limiter.fail('10.0.'+Math.floor(i/250)+'.'+(i%250),1000);
 assert.ok(limiter.size<=50);
 const small=createLoginLimiter({perAddress:2,windowMs:1000,globalPerMinute:1e9});
 small.fail('a',0);assert.equal(small.blocked('a',10),0);small.fail('a',10);assert.ok(small.blocked('a',20)>0);assert.equal(small.blocked('a',2000),0);
 const log=createCommandLog(5);for(let i=0;i<50;i++)log.set('k'+i,i);assert.equal(log.size,5);assert.equal(log.get('k49'),49);assert.equal(log.get('k0'),undefined);
 const found=lanAddresses({
  Tailscale:[{family:'IPv4',address:'100.101.102.103',internal:false}],
  'vEthernet (WSL)':[{family:'IPv4',address:'172.20.0.1',internal:false}],
  'Ethernet 2':[{family:'IPv4',address:'10.0.0.8',internal:false}],
  'Wi-Fi':[{family:'IPv6',address:'fe80::1',internal:false},{family:'IPv4',address:'192.168.1.23',internal:false},{family:'IPv4',address:'169.254.3.4',internal:false}],
  'Loopback Pseudo-Interface 1':[{family:'IPv4',address:'127.0.0.1',internal:true}],
  'ZeroTier One':[{family:'IPv4',address:'10.147.17.5',internal:false}]
 });
 assert.deepEqual(found,[{name:'Wi-Fi',address:'192.168.1.23'},{name:'Ethernet 2',address:'10.0.0.8'}]);
 assert.equal(hostAllowed('192.168.1.23:18766',18766,['192.168.1.23']),true);
 assert.equal(hostAllowed('192.168.1.23:18765',18766,['192.168.1.23']),false);
 assert.equal(hostAllowed('evil.example:18766',18766,['192.168.1.23']),false);
 assert.equal(hostAllowed('100.101.102.103:18766',18766,['192.168.1.23']),false);
 const live={...snapshot({...fixture.service.draft},'text-w'),blank:false};live.slides[0]={...live.slides[0],text:'x'.repeat(5000)};
 const summary=liveSummary(live);
 assert.ok(summary.current.text.length<=600);assert.ok(!('slides' in summary));
 const stored=await hashPassword('helper pass 1');assert.equal(await checkPassword('helper pass 1',stored),true);assert.equal(await checkPassword('helper pass 2',stored),false);
});

test('QR encoder: Reed-Solomon, format bits and layout match the QR standard',()=>{
 // ISO/IEC 18004 example: "HELLO WORLD" at 1-M has these error correction codewords.
 assert.deepEqual(rsEcc([32,91,11,120,209,114,220,77,67,64,236,17,236,17,236,17],10),[196,35,39,119,235,215,231,226,93,23]);
 assert.equal(formatBits(0),0b101010000010010);
 const m=qrMatrix('http://192.168.1.23:18766/remote');
 assert.equal(m.length,29);
 for(const [x,y] of [[0,0],[22,0],[0,22]]){for(let i=0;i<7;i++){assert.equal(m[y][x+i],true);assert.equal(m[y+6][x+i],true);}assert.equal(m[y+1][x+1],false);assert.equal(m[y+3][x+3],true);}
 assert.equal(m[21][8],true,'dark module');
 assert.throws(()=>qrMatrix('x'.repeat(300)));
 assert.match(qrSvg('http://10.0.0.8:18766/remote'),/^<svg [^>]*viewBox="0 0 37 37"/);
});

test('A word tapped on the phone lights up on the slide showing, and a second tap clears it',()=>{
 const live=snapshot(cleanDraft({schema:1,passage:'Sample words here',reference:'Sample 1:1',title:'Sample'}));
 const lit=toggleWord(live,'words');
 assert.deepEqual(lit.style.highlightWords,['words']);assert.equal(lit.style.highlights[0].emphasis,'highlight');assert.ok(validLive(lit));
 const two=toggleWord(lit,'Sample');
 assert.deepEqual(two.style.highlightWords,['words','Sample']);assert.notEqual(two.style.highlights[0].color,two.style.highlights[1].color);
 assert.deepEqual(toggleWord(two,'WORDS').style.highlightWords,['Sample']);
 assert.deepEqual(two.slides,live.slides,'only the look changes');
});

test('The studio lists signed-in phones by device, and can sign out one without the others',async()=>{
 assert.equal((await admin('POST','password',{password})).status,200);assert.equal((await admin('POST','enabled',{enabled:true})).status,200);
 await wait(300);
 const iphone=await remote('POST','/remote/api/login',{body:{password},headers:{'User-Agent':'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'}});
 const android=await remote('POST','/remote/api/login',{body:{password},headers:{'User-Agent':'Mozilla/5.0 (Linux; Android 15) Mobile Safari'}});
 const a=iphone.headers['set-cookie'][0].split(';')[0],b=android.headers['set-cookie'][0].split(';')[0];
 assert.match(iphone.headers['set-cookie'][0],/Max-Age=2592000/,'signed in for 30 days');
 await remote('GET','/remote/api/bible/books',{cookie:a});
 const listed=(await admin('GET','status')).body.signedIn;
 const phone=listed.find(p=>p.device==='iPhone'),other=listed.find(p=>p.device==='Android phone');
 assert.ok(phone&&other,'both phones listed by device');
 assert.equal(phone.address,'127.0.0.1');assert.ok(phone.lastSeen>=phone.signedInAt);
 assert.equal((await admin('POST','signout',{id:'not-a-phone'})).status,400);
 const after=(await admin('POST','signout',{id:phone.id})).body;
 assert.ok(!after.signedIn.some(p=>p.id===phone.id));
 assert.equal((await remote('GET','/remote/api/bible/books',{cookie:a})).status,401,'that phone is signed out');
 assert.equal((await remote('GET','/remote/api/bible/books',{cookie:b})).status,200,'the other phone still works');
});

test('Stepping past Genesis 1:1 or Revelation 22:21 on the phone says so and leaves the screen alone',async()=>{
 const cookie=await login();
 for(const [reference,action,edge,inside] of [['Genesis 1 1','previous',/first verse in this translation/,'Genesis 1:2'],['Revelation 22 21','next',/last verse in this translation/,'Revelation 22:20']]){
  assert.equal((await command(cookie,{action:'bible',reference,version:'kjv'})).status,200);
  const before=(await state()).live;
  const past=await command(cookie,{action,base:before.updated});
  assert.equal(past.status,409);assert.match(past.body.error,edge);assert.ok(past.body.live,'with the screen as it is');
  assert.equal((await state()).live.updated,before.updated,'the screen is not touched');
  const back=await command(cookie,{action:action==='next'?'previous':'next',base:before.updated});
  assert.equal(back.body.live.current.title,inside,'the other way still steps');
 }
});

test('Phones signing in at the same moment are all saved, in one whole sessions file',async()=>{
 const file=path.join(dataDir,'remote-sessions.json');
 const saved=async()=>{try{return Object.keys(JSON.parse(await readFile(file,'utf8'))).length;}catch{return 0;}};
 const temporary=async()=>(await readdir(dataDir)).filter(n=>n.startsWith('remote-sessions.json.'));
 // Earlier tests signed phones in too, so count only the sign-ins added here.
 const before=await saved();
 // Two at a time, the most password checks the remote runs at once; their saves still overlap.
 for(let round=0;round<3;round++)await Promise.all([login(),login()]);
 assert.ok(await until(async()=>await saved()>=before+6,5000),'every sign-in is in the file');
 await until(async()=>(await temporary()).length===0,3000);
 assert.deepEqual(await temporary(),[],'no temporary files are left');
});

test('A phone or stage screen that reconnects replaces its own old stream, so reconnects never fill the places',async()=>{
 const cookie=await login(),other=await login();
 for(const [pathname,count] of [['/remote/api/events',s=>s.phones],['/remote/api/stage',null]]){
  const opened=[];
  for(let i=0;i<15;i++){
   const s=await stream(remotePort,pathname,{Cookie:cookie});
   assert.equal(s.status,200,pathname+' reconnect '+(i+1)+' was let in');
   opened.push(s);
  }
  for(const old of opened.slice(0,-1))await Promise.race([old.ended,wait(1000).then(()=>assert.fail('an old stream stayed open'))]);
  if(count)assert.equal(count((await admin('GET','status')).body),1,'one stream for the one phone');
  // Another phone still gets in beside it.
  const second=await stream(remotePort,pathname,{Cookie:other});
  assert.equal(second.status,200);
  second.close();opened.at(-1).close();
 }
});

// A remote run in this process, so the test can give it the studio's stage message.
// options(studio) can replace what the companion gives it; studio.change() is a change made in the studio.
async function remoteWith(stageControl,remotePortHere,options=()=>({})){
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-remote-stage-'));
 await writeFile(path.join(dir,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 let st={library:{shows:[]},live:{...snapshot(fixture.service.draft,'text-w'),blank:false,timer:cleanTimer({durationMs:60000}),showTitle:'Sample service'}};
 const studio={live:()=>st.live,change(next){st={...st,live:{...st.live,...next,updated:st.live.updated+1}};made.liveChanged(st.live);return st.live;}};
 const made=createRemote({getState:()=>st,commitLive:async change=>{const next=change(st);if(next){st={...st,live:next};made.liveChanged(next);}},dataDir:dir,root:cwd,localOrigins:()=>[],
  bible:{},findSongs:async()=>({items:[],total:0,offset:0}),readSong:async()=>{throw new Error('none');},settings:{get:()=>({}),change:async()=>({})},stage:()=>({message:stageControl?.get()||null}),
  stageControl,port:remotePortHere,bind:'127.0.0.1',...options(studio)});
 await made.start();
 const host='127.0.0.1:'+remotePortHere,origin='http://'+host;
 const signIn=await request(remotePortHere,'POST','/remote/api/login',{body:{password},headers:{Origin:origin}});
 const cookie=signIn.headers['set-cookie'][0].split(';')[0];
 const send=body=>request(remotePortHere,'POST','/remote/api/command',{body:{id:'stage-'+(++commandCount)+'-'+Date.now(),...body},headers:{Origin:origin,Cookie:cookie}});
 const liveNow=async()=>(await request(remotePortHere,'GET','/remote/api/live',{headers:{Cookie:cookie}})).body;
 return {send,liveNow,cookie,studio,state:()=>st,async stop(){await made.close();await made.idle();await rm(dir,{recursive:true,force:true});}};
}

test('The stage message can be set, hidden, shown and cleared from the phone, without touching the screen',async()=>{
 // The same rules as the studio's /api/stage: {hidden} alone hides or shows, {message:""} clears.
 let message=null;
 const stageControl={get:()=>message,set(body){
  if(body.message===undefined&&typeof body.hidden==='boolean'){if(message)message={...message,hidden:body.hidden};}
  else{const text=String(body.message||'').trim();message=text?{text,at:Date.now(),hidden:false}:null;}
  return {message,screens:0};
 }};
 const phone=await remoteWith(stageControl,18831);
 try{
  const before=phone.state().live.updated;
  assert.equal((await phone.liveNow()).stageMessage,null);
  const events=await stream(18831,'/remote/api/events',{Cookie:phone.cookie});
  assert.ok(await until(()=>events.messages.length===1));
  const set=await phone.send({action:'stage',message:'Sample stage words'});
  assert.equal(set.status,200);assert.deepEqual(set.body.live.stageMessage,{text:'Sample stage words',hidden:false});
  assert.ok(await until(()=>events.messages.at(-1)?.stageMessage?.text==='Sample stage words'),'the phone stream hears it');
  assert.equal((await phone.send({action:'stage',hidden:true})).body.live.stageMessage.hidden,true);
  assert.equal((await phone.liveNow()).stageMessage.hidden,true);
  assert.equal((await phone.send({action:'stage',hidden:false})).body.live.stageMessage.hidden,false);
  assert.equal((await phone.send({action:'stage'})).status,400,'needs a message or hide/show');
  assert.equal((await phone.send({action:'stage',message:42})).status,400);
  // A message changed in the studio reaches the phone too.
  message={text:'Sample studio words',at:Date.now(),hidden:false};
  assert.equal((await phone.liveNow()).stageMessage.text,'Sample studio words');
  assert.equal((await phone.send({action:'stage',message:''})).status,200);
  assert.equal((await phone.liveNow()).stageMessage,null);
  assert.equal(phone.state().live.updated,before,'the slides on screen were never changed');
  events.close();
 }finally{await phone.stop();}
 const unwired=await remoteWith(null,18832);
 try{
  assert.equal((await unwired.send({action:'stage',message:'Sample'})).status,501);
  assert.equal((await unwired.liveNow()).stageMessage,null);
 }finally{await unwired.stop();}
});

test('Pinned and AO Bible versions come first on the phone, and AO verses are looked up and stepped online',async()=>{
 const cookie=await login(),studio={Origin:'http://127.0.0.1:'+port};
 const pinned=[{key:'ao:BSB',label:'BSB',name:'Berean Standard Bible'},{key:'kjv',label:'KJV',name:'King James Version'}];
 assert.equal((await request(port,'POST','/api/settings',{body:{pinnedVersions:pinned},headers:studio})).status,200);
 try{
  const list=(await remote('GET','/remote/api/bible/versions',{cookie})).body.versions;
  assert.deepEqual(list.slice(0,2).map(v=>[v.id,v.label,v.pinned,v.installed]),[['ao:BSB','BSB',true,false],['kjv','KJV',true,true]]);
  assert.equal(list.length,9,'the 8 built-in versions plus BSB');
  assert.equal(new Set(list.map(v=>v.id)).size,list.length,'each version once');
  assert.ok(list.slice(2).every(v=>!v.pinned));
  // The phone cannot change the pinned versions.
  await remote('POST','/remote/api/settings',{cookie,body:{pinnedVersions:[]}});
  assert.equal((await request(port,'GET','/api/settings')).body.pinnedVersions.length,2);
 }finally{await request(port,'POST','/api/settings',{body:{pinnedVersions:[]},headers:studio});}

 const urls=[];
 const chapter=(n,count)=>({chapter:{number:n,content:Array.from({length:count},(_,i)=>({type:'verse',number:i+1,text:'Sample AO '+n+':'+(i+1)}))}});
 const fetchAO=async url=>{urls.push(url);const m=url.match(/\/api\/BSB\/JHN\/(\d+)\.simple\.json$/);if(!m)return new Response('{}',{status:404});return new Response(JSON.stringify(chapter(Number(m[1]),Number(m[1])===3?36:54)));};
 const lookup=createBibleLookup({bibles:{installed:async()=>false,list:async()=>[]},apiBible:{status:async()=>({ready:false})},request:fetchAO});
 const rows=await lookup.versions([{key:'ao:BSB',label:'BSB',name:'Berean Standard Bible'},{key:'ao:BSB'},{key:'bad key'},{key:'nkjv',label:'NKJV',name:'New King James Version'}]);
 assert.deepEqual(rows.map(r=>r.id).slice(0,2),['ao:BSB','nkjv']);assert.equal(rows.length,9);
 const found=await lookup.passage('ao:BSB',phoneReference('John 3 16'));
 assert.equal(found.text,'Sample AO 3:16');assert.equal(urls[0],'https://bible.helloao.org/api/BSB/JHN/3.simple.json');
 assert.equal((await lookup.adjacent('ao:BSB',{bookId:'JHN',chapter:3,verse:16},1)).text,'Sample AO 3:17');
 assert.equal((await lookup.adjacent('ao:BSB',{bookId:'JHN',chapter:3,verse:36},1)).reference,'John 4:1','steps into the next chapter');
 assert.equal(urls.filter(u=>u.endsWith('/3.simple.json')).length,1,'chapter 3 was fetched once');
 await assert.rejects(lookup.passage('ao:bad key',phoneReference('John 3 16')),/Choose a Bible version/);
 assert.equal(slideVersion({bibleVersion:'ao:BSB'},{}),'ao:BSB');
 assert.equal(slideVersion({},{translation:'ao:BSB'}),'ao:BSB','capitals kept');
});

test('Saving shows in the studio sends open phones a small shows event; screen changes never send one',async()=>{
 const cookie=await login(),{draft}=await state(),studio={Origin:'http://127.0.0.1:'+port};
 const phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.ok(await until(()=>phone.messages.length===1));
 const heard=()=>phone.named.filter(e=>e.event!=='ping'),showsEvents=()=>phone.named.filter(e=>e.event==='shows');
 // Commands that change the screen send the live summary only, as before.
 assert.equal((await command(cookie,{action:'blank',blank:true})).status,200);
 assert.ok(await until(()=>heard().some(e=>e.data.blank===true)));
 assert.equal((await command(cookie,{action:'blank',blank:false})).status,200);
 assert.ok(await until(()=>heard().at(-1).data.blank===false));
 await wait(100);
 assert.equal(showsEvents().length,0,'no shows event for a screen change');
 assert.ok(heard().every(e=>e.event==='message'));
 // A save in the studio.
 assert.equal((await request(port,'POST','/api/state',{body:{draft},headers:studio})).status,200);
 assert.ok(await until(()=>showsEvents().length===1),'the phone hears the save');
 const first=showsEvents()[0];
 assert.deepEqual(Object.keys(first.data),['showsVersion']);assert.ok(Number.isInteger(first.data.showsVersion)&&first.data.showsVersion>=1);
 assert.ok(first.raw.length<60,'it carries no show data');
 await request(port,'POST','/api/state',{body:{draft},headers:studio});
 assert.ok(await until(()=>showsEvents().length===2));
 assert.ok(showsEvents()[1].data.showsVersion>first.data.showsVersion,'the counter goes up');
 // The live stream still works after it.
 assert.equal((await command(cookie,{action:'blank',blank:true})).status,200);
 assert.ok(await until(()=>heard().at(-1).event==='message'&&heard().at(-1).data.blank===true));
 await command(cookie,{action:'blank',blank:false});
 phone.close();
});

test('Markdown text reaches phones as plain words and tidy blocks, never as HTML',async()=>{
 const cookie=await login();
 const body=['## Sample big idea','- **First** point','- Second *point*','> Sample quote line','Plain closing words'].join(String.fromCharCode(10));
 const sent=await command(cookie,{action:'text',heading:'Sample **notice**',body});
 assert.equal(sent.status,200,JSON.stringify(sent.body));
 const now=(await state()).live;
 assert.equal(now.slides[now.index].format.markdown,true,'text from the phone is Markdown');
 const {current}=sent.body.live;
 assert.equal(current.title,'Sample notice');
 assert.ok(!/\*\*|##|^>/m.test(current.text),current.text);
 assert.match(current.text,/First point/);assert.match(current.text,/Sample quote line/);
 assert.deepEqual(current.blocks.map(b=>b.kind),['h2','li','li','quote','p']);
 assert.deepEqual(current.blocks.map(b=>b.text),['Sample big idea','First point','Second point','Sample quote line','Plain closing words']);
 assert.equal(sent.body.live.theme,THEMES[now.style.theme]?.name||now.style.theme||'','the look on screen goes with the summary');
 assert.ok(!/<\/?(strong|em|mark|code|h\d|blockquote|ul|ol|li|p|div)\b/i.test(JSON.stringify(sent.body)),'no HTML');
 const list=await remote('GET','/remote/api/screen',{cookie});
 assert.ok(list.body.slides.every(s=>!s.text.includes('**')&&!s.title.includes('**')));
 // Blocks go with the live slide only, and a plain slide has none.
 const plain=liveSummary(snapshot(fixture.service.draft,'text-w'));
 assert.ok(!('blocks' in plain.current)&&!('blocks' in plain.next));
 // A long Markdown slide stays small: at most 600 characters of text and of blocks, and 12 blocks.
 const look=snapshot(fixture.service.draft,'text-w'),long={...look,index:0,slides:[{...look.slides[0],format:{...look.slides[0].format,markdown:true},text:Array.from({length:30},(_,i)=>'- **Point** '+i+' '+'word '.repeat(40)).join(String.fromCharCode(10))}]};
 const summary=liveSummary(long);
 assert.ok(summary.current.text.length<=600);assert.ok(!summary.current.text.includes('**'));
 assert.ok(summary.current.blocks.length<=12);
 assert.ok(summary.current.blocks.reduce((n,b)=>n+b.text.length,0)<=600);
});

test('Song search sends short previews, and a song opens with two lines per part and its arrangements',async()=>{
 const cookie=await login(),studio={Origin:'http://127.0.0.1:'+port},nl=String.fromCharCode(10);
 const base=editSong(newSong('Sample anthem'),{title:'Sample anthem',lyrics:['[Verse 1]','Sample anthem opening line','Sample anthem second line','Sample anthem third line','','[Chorus]','Sample anthem chorus line','Sample anthem chorus answer'].join(nl),arrangement:'Verse 1, Chorus'});
 const chorusId=base.sections.find(s=>s.label==='Chorus').id;
 const song={...base,arrangements:[...base.arrangements,{id:'chorus-only',name:'Chorus only',order:[chorusId],hidden:{}}]};
 const saved=await request(port,'POST','/api/songs/library',{body:{song},headers:studio});
 assert.ok([200,201].includes(saved.status),JSON.stringify(saved.body));
 // A lyric match: the line, its section and the line after it, plus the song's preview.
 const found=await remote('GET','/remote/api/songs?q='+encodeURIComponent('anthem opening line'),{cookie});
 const hit=found.body.songs.find(s=>s.name==='Sample anthem');
 assert.ok(hit,JSON.stringify(found.body));
 assert.equal(hit.line,'Sample anthem opening line');assert.equal(hit.section,'Verse 1');assert.equal(hit.nextLine,'Sample anthem second line');assert.equal(hit.position,0);
 assert.deepEqual(hit.preview,{first:'Sample anthem opening line',second:'Sample anthem second line',chorus:'Sample anthem chorus line',order:['Verse 1','Chorus']});
 const chorus=(await remote('GET','/remote/api/songs?q='+encodeURIComponent('anthem chorus answer'),{cookie})).body.songs.find(s=>s.name==='Sample anthem');
 assert.equal(chorus.section,'Chorus');assert.equal(chorus.position,1);assert.ok(!('nextLine' in chorus),'no line after the last one');
 // Browsing with no search words still shows the preview.
 const browsed=(await remote('GET','/remote/api/songs',{cookie})).body.songs.find(s=>s.name==='Sample anthem');
 assert.equal(browsed.preview.chorus,'Sample anthem chorus line');assert.ok(!('line' in browsed));
 for(const s of found.body.songs)assert.ok((s.preview?.order||[]).length<=6&&[s.preview?.first,s.preview?.chorus,s.nextLine].every(t=>!t||t.length<=90));
 // The song: two lines of each part, and its arrangements.
 const opened=await remote('GET','/remote/api/song?id='+encodeURIComponent(hit.id),{cookie});
 assert.equal(opened.status,200,JSON.stringify(opened.body));
 assert.deepEqual(opened.body.parts.map(p=>p.text),['Sample anthem opening line'+nl+'Sample anthem second line','Sample anthem chorus line'+nl+'Sample anthem chorus answer']);
 assert.deepEqual(opened.body.arrangements.map(a=>a.name),[base.arrangements[0].name,'Chorus only']);assert.equal(opened.body.activeArrangement,base.arrangementId);
 const short=await remote('GET','/remote/api/song?id='+encodeURIComponent(hit.id)+'&arrangement=chorus-only',{cookie});
 assert.deepEqual(short.body.parts.map(p=>[p.position,p.section]),[[0,'Chorus']]);assert.equal(short.body.activeArrangement,'chorus-only');
 assert.equal((await remote('GET','/remote/api/song?id='+encodeURIComponent(hit.id)+'&arrangement=nope',{cookie})).status,400);
 // A song with one arrangement lists none.
 const single=(await remote('GET','/remote/api/songs?q=sample+hymn',{cookie})).body.songs[0];
 assert.ok(!('arrangements' in (await remote('GET','/remote/api/song?id='+encodeURIComponent(single.id),{cookie})).body));
 // Sending a part of the chosen arrangement; an arrangement the song does not have is refused.
 const live=await command(cookie,{action:'song',songId:hit.id,position:0,arrangement:'chorus-only'});
 assert.equal(live.status,200,JSON.stringify(live.body));assert.equal(live.body.live.current.title,'Sample anthem · Chorus');
 assert.ok(validLive((await state()).live));
 const before=(await state()).live.updated;
 assert.equal((await command(cookie,{action:'song',songId:hit.id,position:0,arrangement:'nope'})).status,400);
 assert.equal((await command(cookie,{action:'song',songId:hit.id,position:0,arrangement:7})).status,400);
 assert.equal((await state()).live.updated,before,'a refused song leaves the screen alone');
});

test('Clear all lights off every lit word in one tap, and is refused on a stale screen',async()=>{
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 assert.equal((await command(cookie,{action:'word',word:'Sample',base:(await state()).live.updated})).status,200);
 const seen=(await state()).live;
 const lit=await command(cookie,{action:'word',word:'welcome',base:seen.updated});
 assert.deepEqual(lit.body.live.words,['Sample','welcome']);
 const stale=await command(cookie,{action:'clearWords',base:seen.updated});
 assert.equal(stale.status,409);assert.equal((await state()).live.style.highlights.length,2,'a stale tap changes nothing');
 const before=(await state()).live;
 const cleared=await command(cookie,{action:'clearWords',base:before.updated});
 assert.equal(cleared.status,200,JSON.stringify(cleared.body));assert.deepEqual(cleared.body.live.words,[]);
 const now=(await state()).live;
 assert.deepEqual(now.style.highlights,[]);assert.deepEqual(now.style.highlightWords,[]);assert.ok(validLive(now));
 assert.deepEqual(now.slides,before.slides,'only the look changes');assert.equal(now.index,before.index);
 // The helper on its own.
 const screen=snapshot(cleanDraft({schema:1,passage:'Sample words here',reference:'Sample 1:1',title:'Sample'}));
 assert.deepEqual(clearWords(toggleWord(toggleWord(screen,'words'),'here')).style.highlightWords,[]);
});

test('Phone remote selects saved standby presets, toggles blackout safely, and receives settings SSE events',async()=>{
 const cookie=await login(),studio={Origin:'http://127.0.0.1:'+port};
 const phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.ok(await until(()=>phone.messages.length>=1));
 const preset={id:'sb-praise',name:'Praise & Worship',assetId:'0123456789abcdef',obsScene:'Section · Praise'};
 try{
  assert.equal((await request(port,'POST','/api/settings',{body:{standbyPresets:[preset]},headers:studio})).status,200);
  assert.ok(await until(()=>phone.named.some(e=>e.event==='settings')),'studio standby change notifies phones');

  // Phones cannot overwrite standbyPresets via /remote/api/settings, and GET/POST strip assetId/obsScene (Claude R6).
  const phoneCfg=await remote('GET','/remote/api/settings',{cookie});
  assert.deepEqual(phoneCfg.body.standbyPresets,[{id:'sb-praise',name:'Praise & Worship'}]);
  const postCfg=await remote('POST','/remote/api/settings',{cookie,body:{standbyPresets:[]}});
  assert.deepEqual(postCfg.body.standbyPresets,[{id:'sb-praise',name:'Praise & Worship'}]);
  assert.equal((await request(port,'GET','/api/settings')).body.standbyPresets.length,1);

  // Non-string presetId is 400 (Neon N7); unknown preset is 404; saved preset updates live.standby.
  assert.equal((await command(cookie,{action:'standby',presetId:123})).status,400);
  assert.equal((await command(cookie,{action:'standby',presetId:'does-not-exist'})).status,404);
  const picked=await command(cookie,{action:'standby',presetId:'sb-praise'});
  assert.equal(picked.status,200);
  assert.deepEqual(picked.body.live.standby,{id:'sb-praise',label:'Praise & Worship',hasGraphic:true,hasObs:true});
  assert.equal((await state()).live.standby.obsScene,'Section · Praise');

  // Blackout on -> blankBlack true; blackout off -> returns safely to standby (blank true, blankBlack false).
  assert.equal((await command(cookie,{action:'blackout',black:'yes'})).status,400);
  const blk=await command(cookie,{action:'blackout',black:true});
  assert.equal(blk.status,200);assert.equal(blk.body.live.blank,true);assert.equal(blk.body.live.blankBlack,true);
  const unblk=await command(cookie,{action:'blackout',black:false});
  assert.equal(unblk.status,200);assert.equal(unblk.body.live.blank,true);assert.equal(unblk.body.live.blankBlack,false);

  // Clearing standby back to black then un-blackout reveals the slide.
  const clr=await command(cookie,{action:'standby',presetId:''});
  assert.equal(clr.status,200);assert.equal(clr.body.live.standby.hasGraphic,false);
  await command(cookie,{action:'blackout',black:true});
  const rev=await command(cookie,{action:'blackout',black:false});
  assert.equal(rev.status,200);assert.equal(rev.body.live.blank,false);assert.equal(rev.body.live.blankBlack,false);
 }finally{
  phone.close();
  await request(port,'POST','/api/settings',{body:{standbyPresets:[]},headers:studio});
  await command(cookie,{action:'standby',presetId:''});
  await command(cookie,{action:'blank',blank:false});
 }
});

test('A late Hide or standby from the phone never lifts a Blackout; Show screen and Blackout off still do',async()=>{
 const preset={id:'sb-one',name:'Sample standby',assetId:'0123456789abcdef',obsScene:'Sample scene'};
 const phone=await remoteWith(null,18833,()=>({settings:{get:()=>({standbyPresets:[preset]}),change:async()=>({})}}));
 const screen=()=>{const {blank,blankBlack}=phone.state().live;return [blank,!!blankBlack];};
 try{
  const seen=phone.state().live.updated;
  phone.studio.change({blank:true,blankBlack:true});
  // Hide tapped before the Blackout, arriving after it. It is accepted, because hiding always is, but the screen stays black.
  assert.equal((await phone.send({action:'blank',blank:true,seen})).status,200);assert.deepEqual(screen(),[true,true]);
  const picked=await phone.send({action:'standby',presetId:'sb-one',hideNow:true});
  assert.equal(picked.status,200);assert.equal(picked.body.live.blankBlack,true);assert.deepEqual(screen(),[true,true]);
  assert.equal(phone.state().live.standby.id,'sb-one','the standby is chosen, ready for when the Blackout ends');
  // Late reveals are refused; one that saw the Blackout is not.
  for(const late of [{action:'blank',blank:false},{action:'blackout',black:false}]){assert.equal((await phone.send({...late,seen})).status,409);assert.deepEqual(screen(),[true,true]);}
  assert.equal((await phone.send({action:'blackout',black:false,seen:phone.state().live.updated})).status,200);assert.deepEqual(screen(),[true,false],'back to the standby');
  phone.studio.change({blank:true,blankBlack:true});
  assert.equal((await phone.send({action:'blank',blank:false,seen:phone.state().live.updated})).status,200);assert.deepEqual(screen(),[false,false]);
  // With no Blackout, Hide is an ordinary hide.
  assert.equal((await phone.send({action:'blank',blank:true})).status,200);assert.deepEqual(screen(),[true,false]);
 }finally{await phone.stop();}
});

test('A disk that is slow or refuses to save never holds up Hide or Blackout from the phone',{timeout:10000},async()=>{
 let release=[],asked=[],toggled;
 const phone=await remoteWith(null,18834,studio=>({
  commitLive:async(change,options)=>{asked.push(options);const next=change({library:{shows:[]},live:studio.live()});if(!next)return;return {live:studio.change(next),saved:new Promise((done,fail)=>release.push({done,fail}))};},
  cameraOnly:{get:()=>false,toggle:()=>new Promise(done=>{toggled=()=>done({cameraOnly:false,restored:false,changed:false});})}
 }));
 try{
  let answered=0;const waiting=['One','Two','Three','Four','Five'].map(heading=>phone.send({action:'text',heading}).then(r=>{answered++;return r;}));
  assert.ok(await until(()=>release.length===5),'none of them waits in the line for the save before it, and none is turned away');
  const camera=phone.send({action:'camera-only',on:true});assert.ok(await until(()=>toggled));
  for(const body of [{action:'blank',blank:true},{action:'blackout',black:true},{action:'blackout',black:false},{action:'clear-text',clear:true}]){
   const started=Date.now(),r=await phone.send(body);
   assert.equal(r.status,200,JSON.stringify(body));assert.ok(Date.now()-started<500,body.action+' waited for the disk');
  }
  assert.equal(answered,0,'a send is answered once it is saved');assert.ok(asked.every(o=>o?.deferSave===true));
  // The screen did change, so a save that fails later is not reported as nothing changed.
  release.forEach((save,i)=>i%2?save.fail(new Error('locked')):save.done(true));toggled();
  assert.deepEqual((await Promise.all([...waiting,camera])).map(r=>r.status),[200,200,200,200,200,200]);
 }finally{await phone.stop();}
});

test('Every live answer numbers the stage message and Camera only, and a repeated command carries the ones of now',async()=>{
 let message=null,camera=false,revs=null;
 const stageControl={get:()=>message,set(body){message=body.message?{text:body.message,hidden:false}:null;}};
 const phone=await remoteWith(stageControl,18835,()=>({cameraOnly:{get:()=>camera,toggle:async on=>{camera=on;return {cameraOnly:on,restored:!on,changed:true};}},getRevs:()=>revs}));
 try{
  const first=await phone.liveNow();
  assert.ok(Number.isInteger(first.stageRev)&&Number.isInteger(first.cameraOnlyRev));
  assert.deepEqual([(await phone.liveNow()).stageRev,(await phone.liveNow()).cameraOnlyRev],[first.stageRev,first.cameraOnlyRev],'reading changes nothing');
  const id='repeat-side-0001',sent=await phone.send({action:'stage',message:'Sample one',id});
  assert.equal(sent.body.live.stageRev,first.stageRev+1);assert.equal(sent.body.live.cameraOnlyRev,first.cameraOnlyRev);
  const on=await phone.send({action:'camera-only',on:true});
  assert.equal(on.body.live.cameraOnlyRev,first.cameraOnlyRev+1);assert.equal(on.body.live.cameraOnly,true);
  message={text:'Sample two',hidden:false};
  const repeat=(await phone.send({action:'stage',message:'Sample one',id})).body.live;
  assert.equal(repeat.stageMessage.text,'Sample two');assert.equal(repeat.stageRev,first.stageRev+2);assert.equal(repeat.cameraOnly,true);
  const refused=await phone.send({action:'next',base:1});assert.equal(refused.status,409);assert.equal(refused.body.live.stageRev,repeat.stageRev);
  // The companion's own numbers are used when it gives them.
  revs={stageRev:40,cameraOnlyRev:50};
  const given=await phone.liveNow();assert.deepEqual([given.stageRev,given.cameraOnlyRev],[40,50]);
 }finally{await phone.stop();}
});

// A Bible deck as the studio sends it, with a word study after the verses.
const verseSlide=verse=>({id:'passage-JHN-3-'+verse,type:'passage',text:'Studio verse '+verse,reference:'John 3:'+verse,translation:'KJV',versePoint:{bookId:'JHN',chapter:3,verse},title:'John 3:'+verse});
const studySlide={id:'study-loved',type:'study',text:'Sample meaning',reference:'John 3:16',translation:'KJV',title:'Word study: loved',note:{id:'loved',word:'loved'}};
async function studioDeck(slides,index){
 const {live}=await state();
 const r=await request(port,'POST','/api/state',{body:{live:{...live,bibleVersion:undefined,blank:false,clearText:false,slides,index,showTitle:'Studio deck',updated:Math.max(Date.now(),live.updated)+5}},headers:{Origin:'http://127.0.0.1:'+port}});
 assert.equal(r.status,200,JSON.stringify(r.body));
}

test('Next verse skips a word study: to the next verse in the deck, then on to the next one in the Bible',async()=>{
 const cookie=await login(),verse=async delta=>command(cookie,{action:'verse',delta,base:(await state()).live.updated});
 // A study between two verses is passed over both ways.
 await studioDeck([verseSlide(15),studySlide,verseSlide(16)],0);
 const seen=(await remote('GET','/remote/api/live',{cookie})).body;
 assert.deepEqual([seen.currentIsVerse,seen.hasNextVerse,seen.nextVerseTitle,seen.next.title],[true,true,'John 3:16','Word study: loved']);
 assert.equal((await verse(1)).body.live.index,2);
 assert.equal((await verse(-1)).body.live.index,0);
 // After the last verse of the deck the next one is looked up, though a study slide follows.
 await studioDeck([verseSlide(15),verseSlide(16),studySlide],1);
 const over=await verse(1);
 assert.equal(over.status,200,JSON.stringify(over.body));
 assert.equal(over.body.live.current.title,'John 3:17');assert.equal(over.body.live.backTo,'John 3:16');
 assert.equal((await verse(-1)).body.live.current.title,'John 3:16');
 // Refused: no direction, a stale screen, and past the last verse of the Bible.
 const before=(await state()).live;
 assert.equal((await verse(2)).status,400);assert.equal((await verse(undefined)).status,400);
 assert.equal((await command(cookie,{action:'verse',delta:1,base:1})).status,409);
 assert.equal((await state()).live.updated,before.updated);
 await command(cookie,{action:'bible',reference:'Revelation 22 21',version:'kjv'});
 const past=await verse(1);
 assert.equal(past.status,409);assert.match(past.body.error,/last verse in this translation/);
});

test('Next and Previous step slide by slide off a verse, and never look up a verse',async()=>{
 const cookie=await login(),step=async action=>(await command(cookie,{action,base:(await state()).live.updated})).body.live;
 // A verse whose version cannot be looked up here still names its neighbours in the deck, and stops at the ends.
 const own=verse=>({...verseSlide(verse),translation:'Own version'});
 assert.deepEqual((({currentIsVerse,hasPrevVerse,hasNextVerse})=>[currentIsVerse,hasPrevVerse,hasNextVerse])(liveSummary({slides:[own(15),own(16),studySlide],index:1})),[true,true,false]);
 await studioDeck([own(16),studySlide],0);
 const stuck=await command(cookie,{action:'verse',delta:1,base:(await state()).live.updated});
 assert.equal(stuck.status,409);assert.match(stuck.body.error,/no next verse/);
 // From a word study, ordinary steps.
 await studioDeck([verseSlide(16),studySlide,verseSlide(17)],1);
 assert.equal((await remote('GET','/remote/api/live',{cookie})).body.currentIsVerse,false);
 assert.equal((await step('next')).index,2);assert.equal((await step('previous')).index,1);
 // Text slides: one at a time, staying on the first and last.
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 const start=(await remote('GET','/remote/api/live',{cookie})).body;
 assert.deepEqual([start.currentIsVerse,start.hasPrevVerse,start.hasNextVerse,start.nextVerseTitle],[false,false,false,'']);
 assert.equal((await step('next')).index,1);assert.equal((await step('next')).index,2);assert.equal((await step('next')).index,2);
 assert.equal((await step('previous')).index,1);
});

test('The phone calls a slide live only on a live connection, with an open output that shows it',async()=>{
 // The counts from the laptop: an OBS graphics source is open, but nothing that shows the slide.
 const cookie=await login(),outputs=async()=>(await remote('GET','/remote/api/live',{cookie})).body.outputs;
 assert.deepEqual(await outputs(),{screen:0,obsLower:0,obsGraphics:0,total:0});
 const graphics=await stream(port,'/api/events?view=graphics');
 assert.deepEqual(await outputs(),{screen:0,obsLower:0,obsGraphics:1,total:1});
 graphics.close();
 assert.ok(await until(async()=>(await outputs()).total===0));
 // The page's own rule, read from its source, because the page itself needs a browser.
 const source=await readFile(path.join(cwd,'dist','remote.mjs'),'utf8'),rule=source.match(/function airState\([\s\S]*?\r?\n\}/);
 assert.ok(rule);const airState=new Function(rule[0]+';return airState;')();
 const on={count:1,lowerThird:true},counts=(screen,obsLower,total)=>({screen,obsLower,total});
 assert.equal(airState({...on,outputs:counts(1,0,1)},true),'live');
 assert.equal(airState({...on,outputs:counts(0,1,1)},true),'live');
 assert.equal(airState({...on,lowerThird:false,outputs:counts(0,1,1)},true),'unseen');
 assert.equal(airState({...on,outputs:counts(0,0,1)},true),'unseen');
 assert.equal(airState({...on,outputs:counts(0,0,0)},true),'none');
 assert.equal(airState({...on,outputs:null},true),'unknown');
 assert.equal(airState({...on,blank:true,outputs:counts(1,0,1)},true),'hidden');
 assert.equal(airState({...on,clearText:true,outputs:counts(1,0,1)},true),'cleared');
 assert.equal(airState({...on,outputs:counts(1,0,1)},false),'stale','a dropped connection is never live');
});

// ---- Output counts and replies that arrive late or out of order ----
const pageSource=()=>readFile(path.join(cwd,'dist','remote.mjs'),'utf8');
const outputCounts=screen=>({screen,obsLower:0,obsGraphics:0,total:screen});
// The page's own merge and on-air rules, read from its source. take() is what the page does with each summary.
async function phoneRules(){
 const source=await pageSource(),rules=['mergeLive','airState'].map(name=>source.match(new RegExp('function '+name+'\\([\\s\\S]*?\\r?\\n\\}'))?.[0]);
 assert.ok(rules.every(Boolean));
 const {mergeLive,airState}=new Function(rules.join('\n')+';return {mergeLive,airState};')();
 let known={live:null,sessionId:'',retiredSessions:new Set(),outputsRev:0};
 return {take(incoming){known=mergeLive(known,incoming);return known;},air:()=>airState(known.live,true),get live(){return known.live;},get rev(){return known.outputsRev;}};
}
const summaryOf=(updated,outputsRev,screen,extra={})=>({sessionId:'run-one',updated,outputsRev,outputs:outputCounts(screen),count:1,...extra});

test('A late command reply never brings back LIVE after the output closed, on the same slide',async()=>{
 const phone=await phoneRules();
 phone.take(summaryOf(100,1,1));assert.equal(phone.air(),'live');
 phone.take(summaryOf(100,2,0));assert.equal(phone.air(),'none');
 phone.take(summaryOf(100,1,1));assert.equal(phone.air(),'none','same slide, older outputs');
 phone.take(summaryOf(101,1,1));assert.equal(phone.live.updated,101,'a newer slide is taken');
 assert.equal(phone.air(),'none','but not its older outputs');
 // A summary with no revision cannot replace counts that have one.
 const {outputsRev,...plain}=summaryOf(102,0,1);phone.take(plain);
 assert.equal(phone.live.updated,102);assert.equal(phone.air(),'none');assert.equal(phone.rev,2);
});

test('A refusal brings a newer slide but never its older outputs, and never an older slide',async()=>{
 const phone=await phoneRules();
 phone.take(summaryOf(100,1,1));phone.take(summaryOf(100,2,0));
 phone.take(summaryOf(105,1,1,{sceneName:'Newer'}));
 assert.equal(phone.live.sceneName,'Newer');assert.deepEqual(phone.live.outputs,outputCounts(0));assert.equal(phone.air(),'none');
 const late=phone.take(summaryOf(90,1,1,{sceneName:'Saved'}));
 assert.deepEqual([late.slideChanged,late.outputsChanged],[false,false]);
 assert.equal(phone.live.updated,105);assert.equal(phone.live.sceneName,'Newer');assert.equal(phone.air(),'none');
});

// A refusal (409) carries the screen as it was when the laptop answered. The live stream may have brought a newer one since.
test('A refusal that arrives late never undoes a newer Hide, Clear words or Lower third off',async()=>{
 const shown={blank:false,clearText:false,lowerThird:true};
 for(const [name,change,air] of [['Hide',{blank:true},'hidden'],['Clear words',{clearText:true},'cleared'],['Lower third off',{lowerThird:false},'live']]){
  const phone=await phoneRules();
  phone.take(summaryOf(100,1,1,shown));assert.equal(phone.air(),'live',name);
  phone.take(summaryOf(102,1,1,{...shown,...change}));assert.equal(phone.air(),air,name);
  const late=phone.take(summaryOf(101,1,1,shown));
  assert.equal(late.slideChanged,false,name);assert.equal(phone.live.updated,102,name);assert.equal(phone.air(),air,name);
  for(const key of Object.keys(change))assert.equal(phone.live[key],change[key],name);
 }
});

test('A refusal with the same or a newer screen is still taken with the newest outputs, and a restart still starts again',async()=>{
 const phone=await phoneRules();
 phone.take(summaryOf(100,1,1));phone.take(summaryOf(100,3,1));
 phone.take(summaryOf(100,2,0,{sceneName:'Same screen'}));
 assert.equal(phone.live.sceneName,'Same screen');assert.equal(phone.rev,3);assert.equal(phone.air(),'live');
 phone.take(summaryOf(101,2,0,{blank:true}));
 assert.equal(phone.live.updated,101);assert.equal(phone.air(),'hidden');assert.equal(phone.rev,3);assert.deepEqual(phone.live.outputs,outputCounts(1));
 const again=phone.take(summaryOf(90,1,0,{sessionId:'run-two'}));
 assert.equal(again.slideChanged,true);assert.equal(phone.live.updated,90);assert.equal(phone.rev,1);assert.equal(phone.air(),'none');
});

test('When an output reconnects, a late reply never hides LIVE, and newer outputs count on an older slide',async()=>{
 const phone=await phoneRules();
 phone.take(summaryOf(100,1,0));phone.take(summaryOf(100,2,1));assert.equal(phone.air(),'live');
 phone.take(summaryOf(100,1,0));assert.equal(phone.air(),'live');
 phone.take(summaryOf(100,3,0));assert.equal(phone.air(),'none','newer outputs on the same slide');
 const late=phone.take(summaryOf(99,4,1,{sceneName:'Older'}));
 assert.equal(phone.air(),'live','newer outputs on an older slide');
 assert.equal(phone.live.updated,100);assert.equal(phone.live.sceneName,undefined);
 assert.deepEqual([late.slideChanged,late.outputsChanged],[false,true]);
});

test('A restarted Wordlight starts the revisions again, and a late reply from the run before it is dropped',async()=>{
 const phone=await phoneRules(),next={sessionId:'run-two'};
 phone.take(summaryOf(100,9,1));
 phone.take(summaryOf(95,1,0,next));
 assert.equal(phone.live.updated,95,'it may have gone back to its last save');assert.equal(phone.rev,1);assert.equal(phone.air(),'none');
 phone.take(summaryOf(101,10,1));
 assert.equal(phone.live.updated,95);assert.equal(phone.air(),'none');
 phone.take(summaryOf(95,2,1,next));assert.equal(phone.air(),'live');
});

test('A late reply from any earlier run is dropped, however many restarts ago, and only the last 20 are remembered',async()=>{
 const run=(name,updated,screen)=>summaryOf(updated,1,screen,{sessionId:name});
 for(const names of [['A','B'],['A','B','C'],['A','B','C','D']]){
  const phone=await phoneRules(),last=names.at(-1);
  for(const name of names)phone.take(run(name,100,0));
  for(const name of names.slice(0,-1)){
   const late=phone.take({...run(name,500,1),outputsRev:99,stageRev:99,cameraOnlyRev:99});
   assert.deepEqual([late.dropped,late.slideChanged,late.outputsChanged,late.stageChanged,late.cameraChanged],[true,false,false,false,false],names.join()+' then '+name);
   assert.equal(phone.live.sessionId,last);assert.equal(phone.live.updated,100);assert.equal(phone.air(),'none');
  }
  // The run that is on is still heard.
  assert.equal(phone.take(run(last,101,0)).slideChanged,true);
 }
 const phone=await phoneRules();let known;
 for(let i=0;i<=30;i++)known=phone.take(run('run-'+i,100,0));
 assert.deepEqual([...known.retiredSessions],Array.from({length:20},(_,i)=>'run-'+(i+10)));
});

test('A late reply never brings back an older stage message or Camera only, on the same slide',async()=>{
 const phone=await phoneRules(),at=(updated,stageRev,text,cameraOnlyRev,cameraOnly,extra)=>summaryOf(updated,1,1,{stageRev,stageMessage:text?{text,hidden:false}:null,cameraOnlyRev,cameraOnly,...extra});
 const now=()=>[phone.live.stageMessage?.text||'',phone.live.cameraOnly];
 phone.take(at(100,1,'',1,false));assert.deepEqual(now(),['',false]);
 phone.take(at(100,2,'Newer words',2,true));assert.deepEqual(now(),['Newer words',true]);
 phone.take(at(100,1,'',1,false));assert.deepEqual(now(),['Newer words',true],'same slide, older numbers');
 phone.take(at(101,1,'',1,false));assert.equal(phone.live.updated,101);assert.deepEqual(now(),['Newer words',true],'a newer slide, but not what came with it');
 // Each goes by its own number, even when the slide that came with it is older.
 const late=phone.take(at(99,3,'Newest words',1,false));
 assert.deepEqual([late.slideChanged,late.stageChanged,late.cameraChanged],[false,true,false]);
 assert.equal(phone.live.updated,101);assert.deepEqual(now(),['Newest words',true]);
 // A restarted Wordlight counts from the start again.
 phone.take(at(90,1,'',1,false,{sessionId:'run-two'}));assert.deepEqual(now(),['',false]);
 phone.take(at(90,2,'After restart',1,false,{sessionId:'run-two'}));assert.deepEqual(now(),['After restart',false]);
});

test('Every live answer carries the session and outputs revision, and a repeated command gets the outputs open now',async()=>{
 const cookie=await login(),live=async()=>(await remote('GET','/remote/api/live',{cookie})).body;
 assert.ok(await until(async()=>(await live()).outputs.total===0));
 const start=await live(),phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 assert.match(start.sessionId,/^[a-f0-9]{16}$/);assert.ok(Number.isInteger(start.outputsRev)&&start.outputsRev>=1);
 assert.equal((await live()).outputsRev,start.outputsRev,'reading the same counts changes nothing');
 const output=await stream(port,'/api/events?view=output');
 assert.ok(await until(()=>phone.messages.at(-1)?.outputs.screen===1));
 const opened=phone.messages.at(-1);assert.equal(opened.outputsRev,start.outputsRev+1);assert.equal(opened.sessionId,start.sessionId);
 const id='retry-outputs-0001',sent={action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'};
 const first=await command(cookie,sent,id);
 assert.equal(first.status,200);assert.equal(first.body.live.outputs.screen,1);assert.equal(first.body.live.outputsRev,opened.outputsRev);assert.equal(first.body.live.sessionId,start.sessionId);
 output.close();
 // Reading the change first must not swallow the push to the phones.
 assert.ok(await until(async()=>(await live()).outputs.screen===0));
 assert.ok(await until(()=>phone.messages.at(-1).outputs.screen===0));
 const closed=phone.messages.at(-1);assert.equal(closed.outputsRev,opened.outputsRev+1);assert.equal(closed.updated,first.body.live.updated,'the slide did not change');
 const repeat=await command(cookie,sent,id);
 assert.equal(repeat.body.live.updated,first.body.live.updated,'applied once');
 assert.deepEqual(repeat.body.live.outputs,outputCounts(0));assert.equal(repeat.body.live.outputsRev,closed.outputsRev);
 const refused=await command(cookie,{action:'next',base:1});
 assert.equal(refused.status,409);assert.equal(refused.body.live.outputsRev,closed.outputsRev);assert.equal(refused.body.live.sessionId,start.sessionId);
 // On the phone, neither the repeat nor the first answer arriving late brings LIVE back.
 const rules=await phoneRules();rules.take(opened);rules.take(closed);
 for(const reply of [repeat,first]){rules.take(reply.body.live);assert.equal(rules.air(),'none');}
 phone.close();
});

test('A phone that connects just as an output opens gets one screen, with that output, and no second copy of it',async()=>{
 const cookie=await login(),other=await login(),first=await stream(remotePort,'/remote/api/events',{Cookie:other});
 assert.ok(await until(async()=>(await remote('GET','/remote/api/live',{cookie})).body.outputs.total===0));
 await wait(100);const before=first.messages.length;
 // The counts are pushed 40 ms after an output opens. This phone connects before that.
 const output=await stream(port,'/api/events?view=output'),phone=await stream(remotePort,'/remote/api/events',{Cookie:cookie});
 try{
  assert.ok(await until(()=>first.messages.length===before+1),'the phone that was already open is told');
  await wait(200);
  assert.equal(phone.messages.length,1);assert.equal(phone.messages[0].outputs.screen,1);
  assert.equal(first.messages.length,before+1);assert.equal(first.messages.at(-1).outputsRev,phone.messages[0].outputsRev);
 }finally{output.close();phone.close();first.close();}
});

test('A restarted companion has a new session, which the phone takes even with a lower revision',async()=>{
 const cookie=await login(),live=async()=>(await remote('GET','/remote/api/live',{cookie})).body,before=await live(),gone=new Promise(r=>server.once('exit',r));
 assert.equal((await request(port,'POST','/api/app/quit',{body:{},headers:{Origin:'http://127.0.0.1:'+port}})).status,200);
 await gone;await startServer();
 assert.ok(await until(()=>portOpen(remotePort),3000));
 const after=await live();
 assert.notEqual(after.sessionId,before.sessionId);assert.equal(after.outputsRev,1);
 const rules=await phoneRules();rules.take({...before,outputsRev:50,outputs:outputCounts(1)});rules.take(after);
 assert.equal(rules.rev,1);assert.deepEqual(rules.live.outputs,outputCounts(0));
});

// Runs the real page script on stand-in elements, with the test holding the live stream and each command's reply.
async function runPage(first){
 class El{
  constructor(){this.classes=new Set();this.children=[];this.options=[];this.dataset={};this.style={};this.handlers={};this.attributes={};this.textContent='';this.value='';this.hidden=false;this.disabled=false;
   this.classList={add:(...c)=>c.forEach(x=>this.classes.add(x)),remove:(...c)=>c.forEach(x=>this.classes.delete(x)),contains:c=>this.classes.has(c),toggle:(c,on=!this.classes.has(c))=>{if(on)this.classes.add(c);else this.classes.delete(c);return on;}};}
  addEventListener(name,fn){this.handlers[name]=fn;}
  setAttribute(k,v){this.attributes[k]=v;}getAttribute(k){return this.attributes[k]??null;}removeAttribute(k){delete this.attributes[k];}
  append(...c){this.children.push(...c);}after(){}replaceChildren(...c){this.children=c;}
  querySelector(){return new El();}querySelectorAll(){return [];}closest(){return null;}matches(){return false;}
  focus(){}blur(){}scrollIntoView(){}click(){return this.handlers.click?.({target:this});}
 }
 const byId=new Map(),el=id=>{if(!byId.has(id))byId.set(id,new El());return byId.get(id);},card=new El();
 const heard={},listen=(name,fn)=>(heard[name]??=[]).push(fn);
 const document={documentElement:new El(),activeElement:null,hidden:false,getElementById:el,createElement:()=>new El(),createTextNode:text=>text,addEventListener:(name,fn)=>listen(name,fn),querySelector:q=>q==='.live'?card:null,querySelectorAll:()=>[]};
 const page={el,card,stream:null,replies:[],sent:[],asked:[],probes:0,live:first,liveReplies:null,skew:0,mono:0,waits:[],intervals:[],document,fire:name=>(heard[name]||[]).forEach(fn=>fn())};
 class EventSource{static CLOSED=2;constructor(){this.readyState=1;this.on={};page.stream=this;}addEventListener(name,fn){this.on[name]=fn;}close(){this.readyState=2;}}
 const answer=(status,data)=>({status,json:async()=>data});
 const fetch=async(url,options)=>{
  if(url==='/remote/api/live'){
   page.probes++;if(!page.liveReplies)return answer(200,page.live);
   // With liveReplies set, the test holds these answers too.
   return new Promise((done,fail)=>{options.signal.addEventListener('abort',()=>fail(options.signal.reason));page.liveReplies.push(data=>done(answer(200,data)));});
  }
  if(url!=='/remote/api/command'){page.asked.push(url);return answer(503,{});}
  page.sent.push(JSON.parse(options.body));
  return new Promise((done,fail)=>{
   options.signal.addEventListener('abort',()=>fail(options.signal.reason));
   page.replies.push(Object.assign((status,data)=>done(answer(status,data)),{drop:()=>fail(new TypeError('Failed to fetch'))}));
  });
 };
 const store={getItem:()=>null,setItem(){}},timeout=(fn,ms)=>{page.waits.push({ms,run:fn});const t=setTimeout(fn,ms);t.unref();return t;};
 class PageDate extends Date{static now(){return Date.now()+page.skew;}}
 const names={document,Date:PageDate,performance:{now:()=>performance.now()+page.mono},window:{addEventListener:(name,fn)=>listen(name,fn)},localStorage:store,EventSource,fetch,confirm:()=>false,setTimeout:timeout,setInterval:(fn,ms)=>{page.intervals.push({ms,run:fn});return 0;},timerSigned:()=>0,timerState:()=>'',formatTimer:()=>'',highlightRanges:()=>[]};
 const source=(await pageSource()).replace(/^import .*$/gm,'');
 new Function(...Object.keys(names),source)(...Object.values(names));
 page.push=data=>page.stream.onmessage({data:JSON.stringify(data)});
 page.label=()=>el('liveLabel').textContent;
 // A ping as the laptop sends it, naming the screen and outputs of a summary. changes makes it name another.
 page.ping=(on,changes={})=>page.stream.on.ping({data:JSON.stringify({u:on.updated,b:!!on.blank,k:!!on.blankBlack,c:!!on.clearText,o:on.outputsRev,...changes})});
 // Runs out the clock on the newest wait of this length, as if that much time had passed with no answer.
 page.expire=ms=>{const i=page.waits.findLastIndex(w=>w.ms===ms);assert.ok(i>=0,'nothing waits '+ms+' ms');page.waits.splice(i,1)[0].run();return wait(10);};
 assert.ok(await until(()=>page.stream));
 return page;
}

test('On the page, a late reply never paints LIVE over SENT · No output or LAST KNOWN',async()=>{
 // A real answer from the companion, with the revisions and counts each step needs.
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 const real=(await remote('GET','/remote/api/live',{cookie})).body,at=(outputsRev,screen,extra={})=>({...real,sessionId:'run-one',outputsRev,outputs:outputCounts(screen),...extra});
 const page=await runPage(at(1,1)),settle=()=>wait(20);
 assert.equal(page.label(),'LAST KNOWN','an HTTP answer alone is not a live connection');
 page.stream.onopen();page.push(at(1,1));assert.equal(page.label(),'LIVE');
 // The output closes while a command is still waiting for its answer.
 page.el('next').click();page.push(at(2,0));assert.equal(page.label(),'SENT · No output');
 page.replies.shift()(200,{ok:true,live:at(1,1)});await settle();assert.equal(page.label(),'SENT · No output');
 page.el('next').click();page.replies.shift()(409,{error:'Sample refusal',live:at(1,1,{updated:real.updated+1,sceneName:'Newer'})});await settle();
 assert.equal(page.label(),'SENT · No output');
 // The slide is refused as older, but the newer outputs that came with it are painted.
 page.push(at(3,1));assert.equal(page.label(),'LIVE');
 page.el('next').click();page.stream.onerror();assert.equal(page.label(),'LAST KNOWN');assert.ok(page.card.classList.contains('stale'));
 page.replies.shift()(200,{ok:true,live:at(4,1,{updated:real.updated+2})});await settle();
 assert.equal(page.label(),'LAST KNOWN');assert.ok(page.card.classList.contains('stale'));
 // Only a screen on the live stream makes it live again.
 page.stream.onopen();assert.equal(page.label(),'LAST KNOWN');
 page.push(at(4,1,{updated:real.updated+2}));assert.equal(page.label(),'LIVE');
});

test('On the page, a late refusal leaves a newer Hide, Clear words or Lower third off in place, and a laptop that cannot be reached ends LIVE at once',async()=>{
 const cookie=await login();
 await command(cookie,{action:'send',showId:fixture.service.id,sceneId:fixture.service.activeSceneId,slideId:'text-w'});
 const real=(await remote('GET','/remote/api/live',{cookie})).body,at=(updated,extra={})=>({...real,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated,...extra});
 const shown={blank:false,clearText:false,lowerThird:true};
 for(const [change,label,button,text] of [[{blank:true},'HIDDEN','blank','Show screen'],[{clearText:true},'CLEARED','clearText','Show words'],[{lowerThird:false},'LIVE','lowerThird','Lower third: Off']]){
  const phone=await runPage(at(100,shown));phone.stream.onopen();phone.push(at(100,shown));assert.equal(phone.label(),'LIVE');
  phone.el('next').click();phone.push(at(102,{...shown,...change}));assert.equal(phone.label(),label);
  phone.replies.shift()(409,{error:'Sample refusal',live:at(101,shown)});await wait(20);
  assert.equal(phone.label(),label,text);assert.equal(phone.el(button).textContent,text);
 }
 const page=await runPage(at(100));page.stream.onopen();
 // From the first try with no answer the last known screen is no longer called live. After three a new stream is opened.
 page.push(at(103));assert.equal(page.label(),'LIVE');
 const old=page.stream;page.el('next').click();
 for(let i=0;i<3;i++){assert.ok(await until(()=>page.replies.length));assert.equal(page.label(),i?'LAST KNOWN':'LIVE');page.replies.shift().drop();}
 assert.ok(await until(()=>page.el('connection').textContent==='Reconnecting…'));
 assert.equal(page.label(),'LAST KNOWN');assert.match(page.el('message').textContent,/Could not reach Wordlight/);
 assert.notEqual(page.stream,old);assert.equal(old.readyState,2,'the old stream is closed');
 page.stream.onopen();page.push(at(103));assert.equal(page.label(),'LIVE');assert.equal(page.el('connection').textContent,'Connected');
});

test('On the page, a control with no answer for 3.5 seconds ends LIVE at once, and only the answer or a screen brings it back while it waits',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,clearText:false,lowerThird:true,count:3,index:1,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated:100};
 const page=await runPage(at);page.stream.onopen();page.push(at);assert.equal(page.label(),'LIVE');
 const first=page.stream;
 page.el('lowerThird').click();await page.expire(3500);
 assert.equal(page.label(),'LAST KNOWN');assert.ok(!page.el('lowerThird').classList.contains('on'),'nor is the lower third red');
 page.ping(at);assert.equal(page.label(),'LAST KNOWN','a ping cannot say what became of the control');assert.equal(page.probes,1);assert.equal(page.stream,first,'the stream was never given up');
 assert.ok(await until(()=>page.sent.length===2));assert.equal(page.sent[1].id,page.sent[0].id,'the same command again');
 page.replies[1](200,{ok:true,live:at});assert.ok(await until(()=>page.label()==='LIVE'));
 // A screen on the stream does the same, and so does the answer to the next one.
 page.el('blank').click();await page.expire(3500);assert.equal(page.label(),'LAST KNOWN');page.push(at);assert.equal(page.label(),'LIVE');
 assert.ok(await until(()=>page.sent.length===4));page.replies[3](200,{ok:true,live:at});await wait(10);
 page.el('blank').click();await page.expire(3500);assert.equal(page.label(),'LAST KNOWN');
 assert.ok(await until(()=>page.sent.length===6));page.replies[5](200,{ok:true,live:at});assert.ok(await until(()=>page.label()==='LIVE'));
 // An answer that does not say what is on leaves the doubt. Nothing is waiting then, so the next ping settles it.
 page.el('blank').click();await page.expire(3500);assert.ok(await until(()=>page.sent.length===8));page.replies[7](429,{error:'Sample refusal'});await wait(10);
 assert.equal(page.label(),'LAST KNOWN');page.ping(at);assert.equal(page.label(),'LIVE');
});

test('Search on the phone keyboard searches the songs at once, puts the keyboard away and never sends a song',async()=>{
 // The search box is the only field of a form with no submit button, so Search or Enter submits that form and presses nothing.
 const html=await readFile(path.join(cwd,'dist','remote.html'),'utf8'),form=html.match(/<form id="songSearchForm"[\s\S]*?<\/form>/)?.[0]||'';
 assert.match(form,/<input id="songSearch"[^>]*enterkeyhint="search"/);assert.equal(form.match(/<input/g).length,1);
 assert.ok([...form.matchAll(/<button[^>]*>/g)].every(([b])=>b.includes('type="button"')),'no submit button');
 const cookie=await login(),page=await runPage((await remote('GET','/remote/api/live',{cookie})).body),box=page.el('songSearch');
 let blurred=0,prevented=0;box.blur=()=>{blurred++;};
 const searches=()=>page.asked.filter(u=>u.startsWith('/remote/api/songs?')),before=searches().length;
 box.value='sample river';box.handlers.input({target:box});
 page.el('songSearchForm').handlers.submit({preventDefault(){prevented++;}});
 assert.deepEqual(searches().slice(before),['/remote/api/songs?q=sample%20river&catalog=0'],'searched without waiting for the pause in typing');
 assert.equal(prevented,1,'the page is not reloaded');assert.equal(blurred,1);
 await wait(120);
 assert.equal(searches().length,before+1,'the search waiting for the pause was dropped');
 assert.deepEqual(page.sent,[],'nothing was sent to the screen');
});

test('On the page, a ping that names another screen ends LIVE until the laptop has been asked what is on',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,blankBlack:false,clearText:false,standby:{},count:3,index:1,sessionId:'run-one',outputsRev:5,outputs:outputCounts(1),updated:100};
 const page=await runPage(at);page.stream.onopen();page.push(at);page.ping(at);
 assert.equal(page.label(),'LIVE');assert.equal(page.probes,1,'the same screen asks nothing');
 let known=at;
 for(const [name,ping,change,label] of [['a newer screen',{u:200},{updated:200},'LIVE'],['hidden',{b:true},{updated:201,blank:true},'HIDDEN'],['shown',{b:false},{updated:202,blank:false},'LIVE'],
  ['words cleared',{c:true},{updated:203,clearText:true},'CLEARED'],['words back',{c:false},{updated:204,clearText:false},'LIVE'],['black',{b:true,k:true},{updated:205,blank:true,blankBlack:true},'BLACK'],
  ['white again',{b:false,k:false},{updated:206,blank:false,blankBlack:false},'LIVE'],['the output closed',{o:6},{outputsRev:6,outputs:outputCounts(0)},'SENT · No output'],['the output is back',{o:7},{outputsRev:7,outputs:outputCounts(1)},'LIVE']]){
  page.liveReplies=[];const probes=page.probes,next={...known,...change};
  page.ping(known,ping);assert.equal(page.label(),'LAST KNOWN',name);
  page.ping(known,ping);assert.equal(page.probes,probes+1,name+': asked once at a time');assert.equal(page.label(),'LAST KNOWN',name);
  page.liveReplies[0](next);assert.ok(await until(()=>page.label()===label),name+': '+page.label());known=next;
 }
 // No answer leaves the doubt, and the next ping asks again.
 page.liveReplies=[];page.ping(known,{u:300});await page.expire(3500);assert.equal(page.label(),'LAST KNOWN');
 page.ping(known,{u:300});assert.equal(page.liveReplies.length,2);
 // While a control waits, not even this answer brings LIVE back: the control may still change the screen.
 page.el('blank').click();await page.expire(3500);known={...known,updated:300};page.liveReplies[1]?.(known);await wait(10);
 assert.equal(page.label(),'LAST KNOWN');
 assert.ok(await until(()=>page.sent.length===2));page.replies[1](200,{ok:true,live:known});assert.ok(await until(()=>page.label()==='LIVE'));
 // A laptop whose screen is older than the one here cannot be matched, so it is never called live.
 page.liveReplies=null;page.live={...known,updated:250};page.ping(known,{u:250});await wait(10);assert.equal(page.label(),'LAST KNOWN');
 // A ping with nothing to compare settles nothing.
 page.stream.on.ping({data:'1'});page.stream.on.ping({});assert.equal(page.label(),'LAST KNOWN');
 page.push(known);assert.equal(page.label(),'LIVE');
});

test('On the page, after a wake or a new stream, no answer to a control brings LIVE back until the stream delivers',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,clearText:false,count:3,index:1,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated:100};
 const page=await runPage(at),watch=page.intervals.find(i=>i.ms===1500);
 for(const [name,lose,back] of [['wake',()=>{page.skew+=6000;page.fire('visibilitychange');},()=>page.push(at)],['wake, then a ping',()=>{page.skew+=6000;page.fire('online');},()=>page.ping(at)],['silence',()=>{page.skew+=9000;watch.run();},()=>page.push(at)]]){
  page.stream.onopen();page.push(at);assert.equal(page.label(),'LIVE',name);
  const old=page.stream;lose();assert.notEqual(page.stream,old,name);await wait(10);
  assert.equal(page.label(),'LAST KNOWN',name+': the answer to a question is not the stream');
  page.el('lowerThird').click();page.replies.pop()(200,{ok:true,live:at});await wait(10);
  assert.equal(page.label(),'LAST KNOWN',name+': nor is the answer to a control');assert.ok(!page.el('lowerThird').classList.contains('on'),name);
  back();assert.equal(page.label(),'LIVE',name);
 }
});

test('On the page, an answer asked for before a newer screen came is dropped, even from a run never heard of',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at=(sessionId,updated,extra={})=>({...real,blank:false,clearText:false,count:3,index:1,sessionId,outputsRev:1,outputs:outputCounts(1),updated,...extra});
 for(const newer of ['stream','control']){
  const page=await runPage(at('run-one',100));page.stream.onopen();page.push(at('run-one',100));
  // Asked of one run, which is replaced before its answer arrives.
  page.liveReplies=[];page.skew+=6000;page.fire('visibilitychange');assert.equal(page.liveReplies.length,1);
  const next=at('run-three',50,{blank:true});
  if(newer==='stream'){page.stream.onopen();page.push(next);}else{page.el('next').click();page.replies.pop()(200,{ok:true,live:next});await wait(10);}
  assert.equal(page.el('blank').textContent,'Show screen',newer);
  page.liveReplies[0](at('run-two',500));await wait(10);
  assert.equal(page.el('blank').textContent,'Show screen',newer+': the hidden screen stays');
  if(newer==='stream')assert.equal(page.label(),'HIDDEN');
  // One asked for afterwards is taken.
  page.liveReplies=null;page.live=at('run-three',60);page.skew+=6000;page.fire('visibilitychange');await wait(10);
  assert.equal(page.el('blank').textContent,'Hide screen',newer);
 }
});

test('On the page, a slow online Bible leaves LIVE on and the other controls working',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,clearText:false,count:3,index:1,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated:100,stageMessage:null};
 const page=await runPage(at);page.stream.onopen();page.push(at);
 const actions=()=>page.sent.map(b=>b.action),first=page.stream;
 page.el('reference').value='John 3:16';page.el('bibleForm').handlers.submit({preventDefault(){}});
 assert.deepEqual(actions(),['bible']);
 page.el('timerShow').click();page.el('stageFlash').click();page.el('blank').click();page.el('blackout').click();page.el('clearText').click();page.el('lowerThird').click();page.el('cameraOnly').click();
 page.el('markLabel').value='Sample';page.el('markForm').handlers.submit({preventDefault(){}});
 page.el('tickerText').value='Sample ticker';page.el('tickerForm').handlers.submit({preventDefault(){}});
 assert.deepEqual(actions().slice(1),['timer','stage','blank','blackout','clear-text','lower-third','camera-only','mark','graphics']);
 // A second tap on the same control waits its turn, so two timer changes never arrive the wrong way round.
 page.el('timerShow').click();assert.equal(page.sent.length,10);assert.match(page.el('message').textContent,/Still working/);
 for(const reply of page.replies.splice(1))reply(200,{ok:true,live:at});await wait(20);
 page.el('timerShow').click();assert.equal(page.sent.length,11);page.replies.pop()(200,{ok:true,live:at});await wait(20);
 // Three waits of 12 seconds with the live stream still speaking.
 for(let i=0;i<3;i++){assert.ok(await until(()=>page.replies.length===1));await page.expire(12000);page.replies.pop();assert.equal(page.label(),'LIVE');}
 assert.equal(page.stream,first);assert.match(page.el('message').textContent,/took too long/);
 // The same three with nothing at all from the laptop.
 page.el('bibleForm').handlers.submit({preventDefault(){}});page.skew=40000;
 for(let i=0;i<3;i++){assert.ok(await until(()=>page.replies.length===1));await page.expire(12000);page.replies.pop();}
 assert.equal(page.label(),'LAST KNOWN');assert.notEqual(page.stream,first);
});

test('On the page, a silent stream is replaced after 8 seconds, and at once when the phone wakes or finds the network',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,clearText:false,count:3,index:1,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated:100};
 const page=await runPage(at),watch=page.intervals.find(i=>i.ms===1500);page.stream.onopen();page.push(at);assert.ok(watch);
 let old=page.stream;const back=()=>{page.stream.onopen();page.push(at);assert.equal(page.label(),'LIVE');old=page.stream;};
 page.skew+=7500;watch.run();assert.equal(page.stream,old,'two missed pings and a little more');
 page.skew+=501;watch.run();assert.notEqual(page.stream,old);assert.equal(old.readyState,2);assert.equal(page.label(),'LAST KNOWN');back();
 for(const [target,event] of [['document','visibilitychange'],['window','online']]){
  page.skew+=4000;page.fire(event);assert.equal(page.stream,old,target+': heard a moment ago');
  page.skew+=2000;const probes=page.probes;page.fire(event);
  assert.notEqual(page.stream,old,event);assert.equal(page.probes,probes+1);assert.equal(page.label(),'LAST KNOWN');back();
 }
 // A ping counts as hearing from the laptop.
 page.skew+=7500;page.ping(at);page.skew+=7500;watch.run();assert.equal(page.stream,old);page.ping(at);
 page.document.hidden=true;page.skew+=60000;page.fire('visibilitychange');watch.run();assert.equal(page.stream,old,'nothing while the phone is asleep');
});

test('On the page, a clock that is put back never hides a silent stream',async()=>{
 const cookie=await login(),real=(await remote('GET','/remote/api/live',{cookie})).body,at={...real,blank:false,clearText:false,count:3,index:1,sessionId:'run-one',outputsRev:1,outputs:outputCounts(1),updated:100};
 const page=await runPage(at),watch=page.intervals.find(i=>i.ms===1500);let old;
 const back=()=>{page.stream.onopen();page.push(at);assert.equal(page.label(),'LIVE');old=page.stream;},replaced=name=>{watch.run();assert.notEqual(page.stream,old,name);assert.equal(page.label(),'LAST KNOWN',name);back();};
 back();
 page.mono+=7500;watch.run();assert.equal(page.stream,old);
 page.mono+=501;replaced('8 seconds by the page timer, with the time of day standing still');
 page.skew-=1500;watch.run();assert.equal(page.stream,old,'a small correction is no reason to start again');
 page.mono+=8001;replaced('8 seconds, less the correction');
 page.skew-=2100;replaced('put back by more than 2 seconds');
 page.skew-=3600000;page.fire('visibilitychange');assert.notEqual(page.stream,old,'the same on waking');back();
 watch.run();assert.equal(page.stream,old,'and once heard from again it is settled');
});

test('An open phone stream is spoken to every three seconds, and each ping names the screen that is on',async()=>{
 assert.match(await readFile(path.join(cwd,'remote-server.mjs'),'utf8'),/heartbeatMs=3000,/);
 const cookie=await login(),open=await stream(remotePort,'/remote/api/events',{Cookie:cookie}),started=Date.now();
 assert.ok(await until(()=>open.named.some(m=>m.event==='ping'),4000));assert.ok(Date.now()-started>=2500);open.close();
 // A quick one, to see it follow the screen and the outputs.
 let viewers={output:0};
 const phone=await remoteWith(null,18837,()=>({heartbeatMs:30,getViewers:()=>viewers}));
 const live=await stream(18837,'/remote/api/events',{Cookie:phone.cookie});
 try{
  const expected=s=>({u:s.updated,b:s.blank,k:s.blankBlack,c:s.clearText,o:s.outputsRev});
  for(const change of [null,{action:'blank',blank:true},{action:'blackout',black:true},{action:'blank',blank:false},{action:'clear-text',clear:true},'outputs']){
   if(change==='outputs')viewers={output:1};else if(change)assert.equal((await phone.send(change)).status,200);
   const now=await phone.liveNow(),want=JSON.stringify(expected(now));
   assert.ok(await until(()=>{const last=live.named.findLast(m=>m.event==='ping');return JSON.stringify(last?.data)===want;}),JSON.stringify(change));
  }
  // Every ping agrees with the screen sent before it on the same stream, so a healthy phone never has to ask.
  let shown;for(const {event,data} of live.named)if(event==='ping')assert.deepEqual(data,expected(shown));else shown=data;
  assert.equal(shown.outputs.screen,1);
 }finally{live.close();await phone.stop();}
});
