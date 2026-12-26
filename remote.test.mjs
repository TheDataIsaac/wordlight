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
// Opens an event stream and collects its messages. named also keeps each message's event name ('message' if none).
function stream(targetPort,pathname,headers={}){
 return new Promise((resolve,reject)=>{
  const req=http.get({host:'127.0.0.1',port:targetPort,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...headers}},res=>{
   const messages=[],named=[];let buffer='';
   const ended=new Promise(done=>res.on('close',done));
   res.on('data',c=>{buffer+=c;let i;while((i=buffer.indexOf('\n\n'))>=0){const block=buffer.slice(0,i);buffer=buffer.slice(i+2);const lines=block.split('\n'),line=lines.find(l=>l.startsWith('data: '));if(line){const data=JSON.parse(line.slice(6));messages.push(data);named.push({event:lines.find(l=>l.startsWith('event: '))?.slice(7)||'message',data,raw:block});}}});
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
 assert.deepEqual(repeat.body,first.body);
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

test('A damaged or tampered password file leaves the remote off until a new password is set',async()=>{
 await stopServer();
 const file=path.join(dataDir,'remote.json'),good=JSON.parse(await readFile(file,'utf8'));
 assert.equal(good.enabled,true);
 for(const bad of [{...good.password,hash:''},{...good.password,N:2},{...good.password,salt:'AAAA'},{algorithm:'scrypt'}]){
  assert.equal(validStoredPassword(bad),false);assert.equal(await checkPassword('',bad),false);assert.equal(await checkPassword(password,bad),false);
 }
 await writeFile(file,JSON.stringify({...good,password:{...good.password,hash:''}}));
 await startServer();
 let s=(await admin('GET','status')).body;
 assert.equal(s.enabled,false);assert.equal(s.hasPassword,false);assert.match(s.error,/damaged/);
 assert.equal(await portOpen(remotePort),false);
 await stopServer();
 await writeFile(file,'{not json');
 await startServer();
 s=(await admin('GET','status')).body;assert.equal(s.hasPassword,false);assert.match(s.error,/damaged/);
 assert.equal((await admin('POST','password',{password})).status,200);
 s=(await admin('POST','enabled',{enabled:true})).body;assert.equal(s.running,true);assert.equal(s.error,'');
 // A restart with a good file starts the remote again by itself.
 await stopServer();await startServer();
 assert.ok(await until(()=>portOpen(remotePort)));
 await login();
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
 // Two at a time, the most password checks the remote runs at once; their saves still overlap.
 for(let round=0;round<3;round++)await Promise.all([login(),login()]);
 const file=path.join(dataDir,'remote-sessions.json');
 const saved=async()=>{try{return Object.keys(JSON.parse(await readFile(file,'utf8'))).length;}catch{return 0;}};
 assert.ok(await until(async()=>await saved()>=6+1),'every sign-in is in the file');
 await wait(200);
 assert.deepEqual((await readdir(dataDir)).filter(n=>n.startsWith('remote-sessions.json.')),[],'no temporary files are left');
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
async function remoteWith(stageControl,remotePortHere){
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-remote-stage-'));
 await writeFile(path.join(dir,'remote.json'),JSON.stringify({version:1,enabled:true,password:await hashPassword(password)}));
 let st={library:{shows:[]},live:{...snapshot(fixture.service.draft,'text-w'),blank:false,timer:cleanTimer({durationMs:60000}),showTitle:'Sample service'}};
 const made=createRemote({getState:()=>st,commitLive:async change=>{const next=change(st);if(next){st={...st,live:next};made.liveChanged(next);}},dataDir:dir,root:cwd,localOrigins:()=>[],
  bible:{},findSongs:async()=>({items:[],total:0,offset:0}),readSong:async()=>{throw new Error('none');},settings:{get:()=>({}),change:async()=>({})},stage:()=>({message:stageControl?.get()||null}),
  stageControl,port:remotePortHere,bind:'127.0.0.1'});
 await made.start();
 const host='127.0.0.1:'+remotePortHere,origin='http://'+host;
 const signIn=await request(remotePortHere,'POST','/remote/api/login',{body:{password},headers:{Origin:origin}});
 const cookie=signIn.headers['set-cookie'][0].split(';')[0];
 const send=body=>request(remotePortHere,'POST','/remote/api/command',{body:{id:'stage-'+(++commandCount)+'-'+Date.now(),...body},headers:{Origin:origin,Cookie:cookie}});
 const liveNow=async()=>(await request(remotePortHere,'GET','/remote/api/live',{headers:{Cookie:cookie}})).body;
 return {send,liveNow,cookie,state:()=>st,async stop(){await made.close();await rm(dir,{recursive:true,force:true});}};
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
 const showsEvents=()=>phone.named.filter(e=>e.event==='shows');
 // Commands that change the screen send the live summary only, as before.
 assert.equal((await command(cookie,{action:'blank',blank:true})).status,200);
 assert.ok(await until(()=>phone.named.some(e=>e.data.blank===true)));
 assert.equal((await command(cookie,{action:'blank',blank:false})).status,200);
 assert.ok(await until(()=>phone.named.at(-1).data.blank===false));
 await wait(100);
 assert.equal(showsEvents().length,0,'no shows event for a screen change');
 assert.ok(phone.named.every(e=>e.event==='message'));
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
 assert.ok(await until(()=>phone.named.at(-1).event==='message'&&phone.named.at(-1).data.blank===true));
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
 let known={live:null,sessionId:'',pastSessionId:'',outputsRev:0};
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
 const document={documentElement:new El(),activeElement:null,hidden:false,getElementById:el,createElement:()=>new El(),createTextNode:text=>text,addEventListener(){},querySelector:q=>q==='.live'?card:null,querySelectorAll:()=>[]};
 const page={el,card,stream:null,replies:[]};
 class EventSource{static CLOSED=2;constructor(){this.readyState=1;page.stream=this;}addEventListener(){}close(){this.readyState=2;}}
 const answer=(status,data)=>({status,json:async()=>data});
 const fetch=async url=>url==='/remote/api/live'?answer(200,first):url==='/remote/api/command'?new Promise((done,fail)=>page.replies.push(Object.assign((status,data)=>done(answer(status,data)),{drop:()=>fail(new TypeError('Failed to fetch'))}))):answer(503,{});
 const store={getItem:()=>null,setItem(){}},timeout=(fn,ms)=>{const t=setTimeout(fn,ms);t.unref();return t;};
 const names={document,window:{addEventListener(){}},localStorage:store,EventSource,fetch,confirm:()=>false,setTimeout:timeout,setInterval:()=>0,timerSigned:()=>0,timerState:()=>'',formatTimer:()=>'',highlightRanges:()=>[]};
 const source=(await pageSource()).replace(/^import .*$/gm,'');
 new Function(...Object.keys(names),source)(...Object.values(names));
 page.push=data=>page.stream.onmessage({data:JSON.stringify(data)});
 page.label=()=>el('liveLabel').textContent;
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
 // Three tries with no answer: the last known screen is no longer called live, and a new stream is opened.
 page.push(at(103));assert.equal(page.label(),'LIVE');
 const old=page.stream;page.el('next').click();
 for(let i=0;i<3;i++){assert.ok(await until(()=>page.replies.length));assert.equal(page.label(),'LIVE');page.replies.shift().drop();}
 assert.ok(await until(()=>page.label()==='LAST KNOWN'));
 assert.equal(page.el('connection').textContent,'Reconnecting…');assert.match(page.el('message').textContent,/Could not reach Wordlight/);
 assert.notEqual(page.stream,old);assert.equal(old.readyState,2,'the old stream is closed');
 page.stream.onopen();page.push(at(103));assert.equal(page.label(),'LIVE');assert.equal(page.el('connection').textContent,'Connected');
});
