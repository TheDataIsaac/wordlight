// Stage display: what it shows, the operator's message, and who may read it. The companion runs on test ports with a
// throwaway data folder; the phone remote listens on 127.0.0.1 only.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,writeFile,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import http from 'node:http';
import {stageState,cleanStageMessage} from './dist/stage.mjs';
import {newerStage} from './dist/stage-setup.mjs';
import {cleanTextSlide,snapshot,cleanDraft,DEFAULT,THEMES} from './dist/core.mjs';
import {createShow} from './dist/library.mjs';
import {BIBLE_BOOKS} from './dist/reference.mjs';

const song=(section,text)=>({id:'song-'+section,type:'text',song:{entryId:'e',title:'Sample hymn',section},text,title:'Sample hymn · '+section});
const passage=(reference,text,second)=>({id:'passage-'+reference,type:'passage',text,reference,translation:'KJV',...(second?{second:{text:second,translation:'OYCB'}}:{})});

test('The stage shows the slide on screen and the next one, with short names for each',()=>{
 const live={slides:[song('Verse 1','Line one\nLine two'),song('Chorus','Chorus line')],index:0,blank:false,showTitle:'Sunday',timer:{durationMs:60000}};
 const stage=stageState(live);
 assert.deepEqual(stage.current,{label:'Verse 1',text:'Line one\nLine two',second:''});
 assert.equal(stage.next.label,'Chorus');
 assert.equal(stage.position,'1 / 2');
 assert.equal(stageState({...live,index:1}).next,null,'nothing after the last slide');
 const verse=stageState({slides:[passage('John 3:16','English','Yoruba')],index:0});
 assert.deepEqual(verse.current,{label:'John 3:16 · KJV',text:'English',second:'Yoruba'});
 const text=stageState({slides:[{id:'t',type:'text',heading:'Welcome',subtitle:'',text:'Body',title:'Welcome'}],index:0});
 assert.deepEqual([text.current.label,text.current.text],['Welcome','Welcome\nBody']);
 assert.equal(stageState({slides:[],index:0}).current,null);
});

test('Highlighted words on screen are marked on the stage too, in the verse and its second version',()=>{
 const style={theme:'midnight',accent:'',highlights:[{word:'loved',color:'#8fcde8',emphasis:'underline',slideId:'',bold:true,italic:false},{word:'other',color:'#eea0b7',slideId:'elsewhere'}]};
 const verse={...passage('John 3:16','For God so loved the world','Nitori Olorun fe araye, loved'),sourceId:''};
 const stage=stageState({slides:[verse],index:0,style});
 assert.deepEqual(stage.current.segments,[{text:'For God so '},{text:'loved',color:'#8fcde8',ink:'#000000',emphasis:'underline',bold:true,italic:false},{text:' the world'}]);
 assert.deepEqual(stage.current.secondSegments.at(-1),{text:'loved',color:'#8fcde8',ink:'#000000',emphasis:'underline',bold:true,italic:false});
 assert.equal(stage.current.text,'For God so loved the world','the plain words are still sent');
 // A word set on another slide, or no highlighted word at all, sends no segments.
 const plain=stageState({slides:[{...passage('John 3:17','God sent not his Son'),sourceId:''}],index:0,style});
 assert.ok(!('segments' in plain.current)&&!('secondSegments' in plain.current));
 assert.ok(!('segments' in stageState({slides:[verse],index:0}).current),'nothing marked without highlights');
 // Plain words for every slide take the theme's accent. The next slide stays plain.
 const words=stageState({slides:[verse,verse],index:0,style:{theme:'midnight',highlightWords:['world']}});
 assert.equal(words.current.segments.at(-1).color,THEMES.midnight.accent);
 assert.ok(!('segments' in words.next));
});

test('On a single verse with nothing after it, the stage shows the next verse; a next slide in the deck wins',()=>{
 const nextVerse={label:'John 3:17 · KJV',text:'For God sent not his Son',second:'Nitori Olorun ko ran Omo re'};
 const one=stageState({slides:[passage('John 3:16','For God so loved the world')],index:0},null,{nextVerse});
 assert.deepEqual(one.next,{label:'John 3:17 · KJV',text:'For God sent not his Son',second:'Nitori Olorun ko ran Omo re',isNextVerse:true});
 const two=stageState({slides:[passage('John 3:16','A'),passage('John 3:17','B')],index:0},null,{nextVerse});
 assert.equal(two.next.label,'John 3:17 · KJV');assert.equal(two.next.text,'B');assert.ok(!two.next.isNextVerse);
 assert.equal(stageState({slides:[],index:0},null,{nextVerse}).next,null,'nothing on screen, no next verse');
 assert.equal(stageState({slides:[passage('John 3:16','A')],index:0},null,{nextVerse:{label:'x',text:''}}).next,null);
 assert.equal(stageState({slides:[passage('John 3:16','A')],index:0},null,{nextVerse:{label:'x',text:'y'.repeat(4000)}}).next.text.length,3000);
});

test('The message is one tidy line of at most 200 characters, and an empty one clears it',()=>{
 assert.equal(cleanStageMessage('  5   minutes\nleft '),'5 minutes left');
 assert.equal(cleanStageMessage('x'.repeat(300)).length,200);
 assert.equal(cleanStageMessage(null),'');
 assert.equal(stageState({slides:[],index:0},{text:'Wrap up',at:5}).message.text,'Wrap up');
 assert.equal(stageState({slides:[],index:0},null).message,null);
 assert.equal(stageState({slides:[],index:0},{text:'Wrap up',at:5,hidden:true}).message,null,'a hidden message is not sent');
 assert.equal(stageState({slides:[],index:0}).nextLines,2,'two lines of the next slide by default');
 assert.equal(stageState({slides:[],index:0},null,{nextLines:0}).nextLines,0);
 assert.equal(stageState({slides:[],index:0},null,{nextLines:7}).nextLines,2);
});

test('In the stage dialog a slow look never replaces the answer to a newer message, nor one from a run that has ended',()=>{
 const shown={sessionId:'b',stageRev:4},ended=new Set(['a']);
 assert.equal(newerStage(null,{sessionId:'a',stageRev:1}),true,'the first answer');
 assert.equal(newerStage(shown,{sessionId:'b',stageRev:3},ended),false,'asked before the newer message');
 assert.equal(newerStage(shown,{sessionId:'b',stageRev:4},ended),true,'the same message, perhaps with another screen connected');
 assert.equal(newerStage(shown,{sessionId:'b',stageRev:5},ended),true);
 assert.equal(newerStage(shown,{sessionId:'c',stageRev:0},ended),true,'a restart counts from the start');
 assert.equal(newerStage(shown,{sessionId:'a',stageRev:9},ended),false,'a run that has ended');
 assert.equal(newerStage(shown,{message:null},ended),true,'an older companion sends no numbers');
});

// ---- The real companion ----
const port=18880,remotePort=18885,remoteOrigin='http://127.0.0.1:'+remotePort;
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
async function until(check,ms=3000){for(let i=0;i<ms/20;i++){if(await check())return true;await wait(20);}return false;}

before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-stage-test-'));
 const show=createShow('Sample service');show.draft.textSlides=[cleanTextSlide({id:'a',heading:'Welcome',body:'Sample welcome'}),cleanTextSlide({id:'b',heading:'Notices',body:'Sample notice'})];
 const live={...snapshot(show.draft,'text-a'),blank:false,showId:show.id,showTitle:'Sample service'};
 await writeFile(path.join(dataDir,'session.json'),JSON.stringify({library:{format:'wordlight-library',version:1,activeShowId:show.id,shows:[show]},draft:show.draft,live}));
 // One installed version, so the verse search route has something to search.
 const folder=path.join(dataDir,'bibles','kjv');await mkdir(folder,{recursive:true});
 await writeFile(path.join(folder,'manifest.json'),JSON.stringify({id:'kjv',abbreviation:'KJV',name:'King James Version',credit:'',installedAt:1,verses:1}));
 for(const book of BIBLE_BOOKS){
  const chapters=Array.from({length:book.chapters},()=>['Filler words.']);
  if(book.id==='JHN')chapters[10]=[...Array(34).fill('Filler words.'),'Jesus wept.'];
  await writeFile(path.join(folder,book.id+'.json'),JSON.stringify(chapters));
 }
 server=spawn(process.execPath,['server.mjs'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(remotePort),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_FREESHOW_INDEX:path.join(dataDir,'none.json')},stdio:'ignore'});
 assert.ok(await until(async()=>{try{return (await request(port,'GET','/api/health')).status===200;}catch{return false;}},6000),'companion did not start');
});
after(async()=>{server.kill();await new Promise(r=>server.once('exit',r));await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});});

test('The local stage page follows the screen, and only the local studio can set the message',async()=>{
 const local={Origin:'http://127.0.0.1:'+port};
 assert.equal((await request(port,'GET','/stage')).status,200);
 const s=await stream(port,'/stage/events');
 try{
  assert.ok(await until(()=>s.messages.length>0));
  assert.equal(s.messages[0].current.label,'Welcome');
  assert.equal(s.messages[0].next.label,'Notices');
  assert.equal((await request(port,'POST','/api/stage',{body:{message:'x'},headers:{Origin:'https://evil.example'}})).status,403);
  const set=await request(port,'POST','/api/stage',{body:{message:'  5 minutes  '},headers:local});
  assert.equal(set.status,200);assert.equal(set.body.message.text,'5 minutes');assert.equal(set.body.screens,1);
  const looked=(await request(port,'GET','/api/stage')).body;
  assert.ok(set.body.sessionId&&set.body.stageRev>0);assert.deepEqual([looked.sessionId,looked.stageRev],[set.body.sessionId,set.body.stageRev],'the dialog can tell a newer answer from an older one');
  assert.ok(await until(()=>s.messages.at(-1)?.message?.text==='5 minutes'),'the stage hears the message at once');
  // Hide takes it off the stage but keeps it; Show again brings it back.
  const hidden=await request(port,'POST','/api/stage',{body:{hidden:true},headers:local});
  assert.equal(hidden.body.message.text,'5 minutes');assert.equal(hidden.body.message.hidden,true);
  assert.ok(await until(()=>s.messages.at(-1)?.message===null),'the stage no longer shows it');
  await request(port,'POST','/api/stage',{body:{hidden:false},headers:local});
  assert.ok(await until(()=>s.messages.at(-1)?.message?.text==='5 minutes'),'shown again');
  await request(port,'POST','/api/stage',{body:{message:''},headers:local});
  assert.ok(await until(()=>s.messages.at(-1)?.message===null),'an empty message clears it');
  assert.equal((await request(port,'GET','/api/stage')).body.message,null,'and it is gone, not hidden');
  // How much of the next slide shows is a setting, and the stage follows it at once.
  assert.equal((await request(port,'POST','/api/settings',{body:{stageNextLines:1},headers:local})).status,200);
  assert.ok(await until(()=>s.messages.at(-1)?.nextLines===1),'the stage hears the setting');
  await request(port,'POST','/api/settings',{body:{stageNextLines:2},headers:local});
  // The message never reaches the audience outputs.
  const state=(await request(port,'GET','/api/state')).body;
  assert.ok(!JSON.stringify(state.live).includes('5 minutes'));
 }finally{s.close();}
});

test('On the phone remote address the stage display needs the remote sign-in',async()=>{
 const admin=(p,body)=>request(port,'POST','/api/remote/'+p,{body,headers:{Origin:'http://127.0.0.1:'+port}});
 assert.equal((await admin('password',{password:'sample pass 1'})).status,200);
 assert.equal((await admin('enabled',{enabled:true})).status,200);
 assert.ok(await until(async()=>{try{return (await request(remotePort,'GET','/remote/stage')).status===200;}catch{return false;}}));
 assert.equal((await request(remotePort,'GET','/remote/api/stage')).status,401);
 const login=await request(remotePort,'POST','/remote/api/login',{body:{password:'sample pass 1'},headers:{Origin:remoteOrigin}});
 const cookie=login.headers['set-cookie'][0].split(';')[0];
 const s=await stream(remotePort,'/remote/api/stage',{Cookie:cookie});
 try{
  assert.equal(s.status,200);
  assert.ok(await until(()=>s.messages.length>0));
  assert.equal(s.messages[0].current.label,'Welcome');
  await request(port,'POST','/api/stage',{body:{message:'Wrap up'},headers:{Origin:'http://127.0.0.1:'+port}});
  assert.ok(await until(()=>s.messages.at(-1)?.message?.text==='Wrap up'));
  // Signing out every phone also closes stage screens.
  await admin('signout',{});
  assert.equal((await request(remotePort,'GET','/remote/api/stage',{headers:{Cookie:cookie}})).status,401);
 }finally{s.close();}
});

test('Verse search answers in the local studio and on the phone, from the installed Bible',async()=>{
 const local=await request(port,'GET','/api/bibles/search?q='+encodeURIComponent('Jesus wept'));
 assert.equal(local.status,200);
 assert.equal(local.body.results[0].reference,'John 11:35');
 assert.deepEqual(local.body.searched,['KJV']);
 const login=await request(remotePort,'POST','/remote/api/login',{body:{password:'sample pass 1'},headers:{Origin:remoteOrigin}});
 const cookie=login.headers['set-cookie'][0].split(';')[0];
 const phone=await request(remotePort,'GET','/remote/api/bible/search?q=jesus%20wept',{headers:{Cookie:cookie}});
 assert.equal(phone.status,200);
 assert.equal(phone.body.results[0].reference,'John 11:35');
 assert.equal((await request(remotePort,'GET','/remote/api/bible/search?q=jesus%20wept')).status,401);
});

test('Verse listening is off and not downloaded at first, and only the local studio can control it',async()=>{
 const local={Origin:'http://127.0.0.1:'+port};
 const state=(await request(port,'GET','/api/listen')).body;
 assert.equal(state.installed,false);assert.equal(state.listening,false);assert.ok(state.downloadMB>400);
 assert.equal((await request(port,'POST','/api/listen/start',{body:{},headers:{Origin:'https://evil.example'}})).status,403);
 const start=await request(port,'POST','/api/listen/start',{body:{},headers:local});
 assert.equal(start.status,409);assert.match(start.body.error,/Download verse listening first/);
 const audio=await request(port,'POST','/api/listen/audio',{body:{},headers:local});
 assert.equal(audio.status,415,'audio must be raw bytes');
});

test('Output pages can ask for the screen alone, without the library',async()=>{
 const full=(await request(port,'GET','/api/state')).body,only=(await request(port,'GET','/api/state?only=live')).body;
 assert.ok(full.library,'the studio gets the library');
 assert.deepEqual(Object.keys(only).sort(),['app','cameraOnlyRev','live','serverNow','sessionId','stageRev'],'the screen, its session/revisions and this computer’s clock, nothing else');
 assert.equal(only.live.updated,full.live.updated);
});
