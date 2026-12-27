// OBS scene sync against a small stand-in for OBS: a real WebSocket server (node:http + RFC 6455 framing) that speaks
// the parts of the OBS v5 protocol Wordlight uses. No real OBS is touched.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {createHash,randomBytes} from 'node:crypto';
import {mkdir,mkdtemp,readFile,readdir,rm,stat,writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {validateObsUrl,cleanObsConfig,sceneForLive,obsAuth,createObsWs,DEFAULT_OBS_URL} from './obs-ws.mjs';

const GUID='258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
function frame(opcode,payload){
 const body=Buffer.from(payload),head=body.length<126?Buffer.from([0x80|opcode,body.length]):Buffer.from([0x80|opcode,126,body.length>>8,body.length&255]);
 return Buffer.concat([head,body]);
}
// Client frames are always masked. Returns the frames found and what is left over.
function readFrames(buffer){
 const frames=[];
 while(buffer.length>=2){
  const opcode=buffer[0]&15;let length=buffer[1]&127,offset=2;
  if(length===126){if(buffer.length<4)break;length=buffer.readUInt16BE(2);offset=4;}
  else if(length===127){if(buffer.length<10)break;length=Number(buffer.readBigUInt64BE(2));offset=10;}
  if(buffer.length<offset+4+length)break;
  const mask=buffer.subarray(offset,offset+4),payload=Buffer.from(buffer.subarray(offset+4,offset+4+length));
  for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];
  frames.push({opcode,payload});buffer=buffer.subarray(offset+4+length);
 }
 return {frames,rest:buffer};
}

// Scenes as OBS lists them in GetSceneList: index 0 is the bottom scene in the OBS window.
async function fakeObs({password='',scenes=['Blank','Words','Songs','Scripture'],notReadyCount=0,eventDelayMs=0,skipSameSceneEvent=false,coalescePick=''}={}){
 const obs={requests:[],connections:0,sockets:new Set(),senders:new Set(),frozen:false,current:scenes.at(-1),scenes,notReadyLeft:notReadyCount,eventDelayMs,skipSameSceneEvent,coalescePick};
 const server=http.createServer((req,res)=>{res.writeHead(404);res.end();});
 server.on('upgrade',(req,socket)=>{
  obs.connections++;obs.sockets.add(socket);socket.on('close',()=>obs.sockets.delete(socket));socket.on('error',()=>{});
  const accept=createHash('sha1').update(req.headers['sec-websocket-key']+GUID).digest('base64');
  const protocol=String(req.headers['sec-websocket-protocol']||'').split(',')[0].trim();
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n'+(protocol?'Sec-WebSocket-Protocol: '+protocol+'\r\n':'')+'\r\n');
  const send=message=>socket.write(frame(1,JSON.stringify(message)));
  obs.senders.add(send);socket.on('close',()=>obs.senders.delete(send));
  const closeWith=code=>{const body=Buffer.alloc(2);body.writeUInt16BE(code);socket.write(frame(8,body));socket.end();};
  const salt=randomBytes(8).toString('base64'),challenge=randomBytes(8).toString('base64');
  send({op:0,d:{obsWebSocketVersion:'5.5.0',rpcVersion:1,...(password?{authentication:{salt,challenge}}:{})}});
  let buffer=Buffer.alloc(0);
  socket.on('data',chunk=>{
   // A frozen OBS keeps its connections open but reads and answers nothing, not even a goodbye.
   if(obs.frozen)return;
   const read=readFrames(Buffer.concat([buffer,chunk]));buffer=read.rest;
   for(const {opcode,payload} of read.frames){
    if(opcode===8){socket.end(frame(8,payload.subarray(0,2)));return;}
    if(opcode!==1)continue;
    const {op,d}=JSON.parse(payload.toString('utf8'));
    if(op===1){
     if(password&&d.authentication!==obsAuth(password,salt,challenge)){closeWith(4009);return;}
     obs.identify=d;send({op:2,d:{negotiatedRpcVersion:1}});
    }else if(op===6){
     obs.requests.push({type:d.requestType,data:d.requestData});
     const reply=(result,responseData,comment,code)=>send({op:7,d:{requestType:d.requestType,requestId:d.requestId,requestStatus:{result,code:code??(result?100:600),...(comment?{comment}:{})},...(responseData?{responseData}:{})}});
     if(obs.notReadyLeft>0){obs.notReadyLeft--;reply(false,null,'OBS is not ready to perform the request.',207);continue;}
     if(d.requestType==='GetSceneList')reply(true,{currentProgramSceneName:obs.current,currentPreviewSceneName:null,scenes:obs.scenes.map((sceneName,sceneIndex)=>({sceneIndex,sceneName}))});
     else if(d.requestType==='SetCurrentProgramScene'){
      if(obs.ignoreSwitches>0){obs.ignoreSwitches--;continue;}
      if(!obs.scenes.includes(d.requestData?.sceneName)){reply(false,null,'No source was found by the name of `'+d.requestData?.sceneName+'`.');continue;}
      const targetScene=d.requestData.sceneName,changedScene=obs.current!==targetScene;
      if(obs.coalescePick&&obs.coalescePick!==targetScene){
       const picked=obs.coalescePick;obs.coalescePick='';obs.current=picked;
       socket.write(Buffer.concat([
        frame(1,JSON.stringify({op:7,d:{requestType:d.requestType,requestId:d.requestId,requestStatus:{result:true,code:100}}})),
        frame(1,JSON.stringify({op:5,d:{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName:targetScene}}})),
        frame(1,JSON.stringify({op:5,d:{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName:picked}}}))
       ]));
       continue;
      }
      obs.current=targetScene;reply(true);
      if(changedScene||!obs.skipSameSceneEvent){
       const emit=()=>{if(!socket.destroyed)send({op:5,d:{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName:targetScene}}});};
       if(obs.eventDelayMs>0)setTimeout(emit,obs.eventDelayMs).unref?.();else emit();
      }
     }else reply(false,null,'Unknown request.');
    }
   }
  });
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 obs.url='ws://127.0.0.1:'+server.address().port;
 obs.switches=()=>obs.requests.filter(r=>r.type==='SetCurrentProgramScene').map(r=>r.data.sceneName);
 // The operator picks a scene in OBS itself.
 obs.pick=sceneName=>{obs.current=sceneName;for(const send of obs.senders)send({op:5,d:{eventType:'CurrentProgramSceneChanged',eventIntent:4,eventData:{sceneName}}});};
 obs.drop=()=>{for(const socket of obs.sockets)socket.destroy();};
 obs.close=()=>{obs.drop();return new Promise(resolve=>server.close(resolve));};
 return obs;
}
async function until(check,ms=4000){
 for(const end=Date.now()+ms;;){if(check())return;if(Date.now()>end)throw new Error('Timed out waiting.');await new Promise(r=>setTimeout(r,10));}
}
const tempDir=()=>mkdtemp(path.join(os.tmpdir(),'wl-obs-'));
const rules={scripture:'Scripture',song:'Songs',text:'Words',blank:'Blank'};
const live=(slide,extra={})=>({blank:false,index:0,slides:slide?[slide]:[],...extra});

test('Only local and private-network OBS addresses are accepted',()=>{
 assert.equal(validateObsUrl('ws://127.0.0.1:4455'),'ws://127.0.0.1:4455');
 assert.equal(validateObsUrl(' wss://localhost:4455/ '),'wss://localhost:4455');
 for(const ok of ['ws://10.0.0.5:4455','ws://172.16.1.2:4455','ws://172.31.255.1:1','ws://192.168.1.20:65535','ws://192.168.1.20'])assert.ok(validateObsUrl(ok));
 for(const bad of ['http://127.0.0.1:4455','ws://example.com:4455','ws://8.8.8.8:4455','ws://172.32.0.1:4455','ws://169.254.169.254/','ws://[::1]:4455',
  'ws://127.0.0.2:4455','ws://user:pw@127.0.0.1:4455','ws://127.0.0.1:4455/path','ws://127.0.0.1:4455/?x=1','ws://127.0.0.1:0','ws://127.0.0.1:70000','ws://0x08080808:4455','not a url',''])
  assert.throws(()=>validateObsUrl(bad),err=>err.status===400,bad);
});
test('Config is cleaned: defaults, length limits and a bad saved address falls back',()=>{
 assert.deepEqual(cleanObsConfig(null),{enabled:false,url:DEFAULT_OBS_URL,password:'',rules:{scripture:'',song:'',text:'',blank:''}});
 const clean=cleanObsConfig({enabled:'yes',url:'ws://8.8.8.8:1',password:'p'.repeat(200),rules:{song:'  Songs  ',text:'x'.repeat(300),scripture:42}});
 assert.equal(clean.enabled,false);assert.equal(clean.url,DEFAULT_OBS_URL);assert.equal(clean.password.length,128);
 assert.equal(clean.rules.song,'Songs');assert.equal(clean.rules.text.length,120);assert.equal(clean.rules.scripture,'');
});
test('The live screen is sorted into scripture, song, text or blank',()=>{
 assert.equal(sceneForLive(null,rules),'Blank');
 assert.equal(sceneForLive(live({type:'passage'},{blank:true}),rules),'Blank');
 assert.equal(sceneForLive(live(null),rules),'Blank');
 assert.equal(sceneForLive(live({type:'passage'}),rules),'Scripture');
 assert.equal(sceneForLive(live({type:'study'}),rules),'Scripture');
 assert.equal(sceneForLive(live({type:'text',song:{entryId:'s1'}}),rules),'Songs');
 assert.equal(sceneForLive(live({type:'text'}),rules),'Words');
 assert.equal(sceneForLive(live({type:'other'}),rules),'');
 assert.equal(sceneForLive(live({type:'passage'}),{...rules,scripture:''}),'');
});

test('Signs in with the OBS password, reads the scenes top-down, and never shows the password',async t=>{
 const obs=await fakeObs({password:'s3cret pass'}),dir=await tempDir(),seen=[];
 const link=createObsWs({dataDir:dir,onStatusChange:s=>seen.push(s)});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 const first=await link.configure({enabled:true,url:obs.url,password:'s3cret pass',rules});
 assert.equal(first.hasPassword,true);
 await until(()=>link.status().connected&&link.status().scenes.length);
 const status=link.status();
 assert.deepEqual(status.scenes,['Scripture','Songs','Words','Blank']);
 assert.equal(status.currentScene,'Scripture');assert.equal(status.lastError,'');
 assert.equal(obs.identify.rpcVersion,1);assert.equal(obs.identify.eventSubscriptions,4);
 for(const s of [status,first,...seen]){assert.equal('password' in s,false);assert.doesNotMatch(JSON.stringify(s),/s3cret/);}
 // The password is kept on disk for the next start, in the data folder only.
 assert.equal(JSON.parse(await readFile(path.join(dir,'obs-ws.json'),'utf8')).password,'s3cret pass');
});

test('A wrong password is a plain message and the link stays off',async t=>{
 const obs=await fakeObs({password:'right'}),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,password:'wrong'});
 await until(()=>link.status().lastError);
 assert.equal(link.status().lastError,'Wrong OBS WebSocket password.');assert.equal(link.status().connected,false);
 // A fixed password starts a fresh link straight away.
 await link.configure({password:'right'});
 await until(()=>link.status().connected);assert.equal(link.status().lastError,'');
});

test('Live changes switch OBS scenes, and a scene that is already showing is not sent again',async t=>{
 const obs=await fakeObs(),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected&&link.status().currentScene==='Scripture');
 link.liveChanged(live({type:'passage'}));                    // already on Scripture: nothing sent
 link.liveChanged(live({type:'text',song:{entryId:'a'}}));
 link.liveChanged(live({type:'text',song:{entryId:'a'}}));      // same target while the first switch is in flight
 await until(()=>link.status().currentScene==='Songs');
 link.liveChanged(live({type:'text'}));
 await until(()=>link.status().currentScene==='Words');
 link.liveChanged({blank:true,slides:[],index:0});
 await until(()=>link.status().currentScene==='Blank');
 link.liveChanged({blank:true,slides:[],index:0});
 link.liveChanged(live({type:'other'}));                        // no rule: OBS is left alone
 await new Promise(r=>setTimeout(r,100));
 assert.deepEqual(obs.switches(),['Songs','Words','Blank']);
 // A scene name OBS does not have is reported, not thrown.
 await link.configure({rules:{scripture:'Missing scene'}});
 assert.doesNotThrow(()=>link.liveChanged(live({type:'passage'})));
 await until(()=>link.status().lastError);
 assert.match(link.status().lastError,/OBS could not switch to "Missing scene"/);
});

test('Nothing is sent while sync is off, and OBS changing scene by hand is followed',async t=>{
 const obs=await fakeObs(),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 link.liveChanged(live({type:'text'}));
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected&&link.status().currentScene);
 obs.pick('Words');
 await until(()=>link.status().currentScene==='Words');
 await link.switchScene('Songs');
 assert.equal(link.status().currentScene,'Songs');
 await link.configure({enabled:false});
 link.liveChanged(live({type:'text'}));
 await new Promise(r=>setTimeout(r,50));
 assert.deepEqual(obs.switches(),['Songs']);assert.equal(link.status().connected,false);
});

test('Manual scene switch: answers with the new scene, 400 for no name, 409 when OBS is not connected',async t=>{
 const obs=await fakeObs(),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await assert.rejects(link.switchScene('Songs'),err=>err.status===409);
 await link.configure({enabled:true,url:obs.url});
 await until(()=>link.status().connected);
 await assert.rejects(link.switchScene('  '),err=>err.status===400);
 assert.deepEqual(await link.switchScene('Words'),{ok:true,currentScene:'Words'});
 assert.equal(obs.current,'Words');
 await assert.rejects(link.switchScene('Nope'),err=>err.status===502&&/No source was found/.test(err.message));
});

test('A scene that must not go live is refused, by hand, as a rule and as a standby screen',async t=>{
 const obs=await fakeObs({scenes:['INPUT - Camera 1','OVERLAY - Graphics','ENGINE - Wordlight NDI Outputs','CLEAN - Program','──── CAMERAS ────','Camera 1','Songs','Standby']}),dir=await tempDir();
 const link=createObsWs({dataDir:dir});t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.start();await link.configure({enabled:true,url:obs.url,rules:{song:'Songs'}});await until(()=>link.status().connected);
 for(const scene of ['INPUT - Camera 1','overlay - graphics','ENGINE - Wordlight NDI Outputs','CLEAN - Program','──── CAMERAS ────','Raw (do not take live)'])
  await assert.rejects(link.switchScene(scene),err=>err.status===400&&err.message.includes(scene)&&/must not go live/.test(err.message),scene);
 await assert.rejects(link.configure({rules:{text:'INPUT - Camera 1'}}),/must not go live/);
 assert.equal(link.status().rules.text,'','the refused rule was not saved');
 // Starting on a blocked scene in OBS, going to standby, and revealing a slide never returns OBS to the blocked scene.
 obs.pick('INPUT - Camera 1');await until(()=>link.status().currentScene==='INPUT - Camera 1');
 link.liveChanged(live({type:'text'},{blank:true,standby:{obsScene:'Standby'}}));
 await until(()=>obs.current==='Standby');
 link.liveChanged(live({type:'text'},{blank:false}));
 await new Promise(r=>setTimeout(r,50));
 assert.equal(obs.current,'Standby','leaving standby never returns to INPUT - Camera 1');
 link.liveChanged(live({type:'text'},{blank:true,standby:{obsScene:'CLEAN - Program'}}));
 await link.switchScene('Camera 1');
 assert.deepEqual(obs.switches(),['Standby','Camera 1'],'only finished scenes reached OBS');
});
test('Test checks an address and password without saving them',async t=>{
 const obs=await fakeObs({password:'pw'}),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 assert.deepEqual(await link.test({url:obs.url,password:'pw'}),{ok:true,scenes:['Scripture','Songs','Words','Blank'],currentScene:'Scripture'});
 await assert.rejects(stat(path.join(dir,'obs-ws.json')),{code:'ENOENT'});
 assert.equal(link.status().enabled,false);assert.equal(link.status().url,DEFAULT_OBS_URL);
 await assert.rejects(link.test({url:obs.url,password:'nope'}),err=>err.status===502&&err.message==='Wrong OBS WebSocket password.');
 await assert.rejects(link.test({url:obs.url}),err=>err.status===502&&/needs a WebSocket password/.test(err.message));
 await assert.rejects(link.test({url:'ws://8.8.8.8:4455'}),err=>err.status===400);
 // A port where nothing is listening.
 const spare=http.createServer();await new Promise(r=>spare.listen(0,'127.0.0.1',r));const port=spare.address().port;await new Promise(r=>spare.close(r));
 await assert.rejects(link.test({url:'ws://127.0.0.1:'+port}),err=>err.status===502&&/Could not reach OBS WebSocket/.test(err.message));
});

test('Saved settings come back on start, the password is kept unless cleared, and a dropped link reconnects',async t=>{
 const obs=await fakeObs({password:'pw'}),dir=await tempDir();
 const first=createObsWs({dataDir:dir});
 await first.configure({enabled:true,url:obs.url,password:'pw',rules});
 await until(()=>first.status().connected);first.close();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.start();
 await until(()=>link.status().connected);
 assert.deepEqual(link.status().rules,rules);
 await link.configure({rules:{song:'Songs'}});
 assert.equal(JSON.parse(await readFile(path.join(dir,'obs-ws.json'),'utf8')).password,'pw');
 const before=obs.connections;
 obs.drop();
 await until(()=>!link.status().connected);
 assert.match(link.status().lastError,/Lost the connection to OBS/);
 await until(()=>link.status().connected,6000);
 assert.ok(obs.connections>before);
 await link.configure({password:''});
 assert.equal(link.status().hasPassword,false);
 assert.equal(JSON.parse(await readFile(path.join(dir,'obs-ws.json'),'utf8')).password,'');
});

test('Standby OBS scene overrides blank rule unless blacked out, and autoPaused holds OBS on camera',async t=>{
 const standby={id:'sb-1',label:'Praise & Worship',assetId:'0123456789abcdef',obsScene:'Section · Praise'};
 assert.equal(sceneForLive(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}),rules),'Section · Praise');
 assert.equal(sceneForLive(live(null,{blank:true,standby}),rules),'Section · Praise');
 assert.equal(sceneForLive(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}),rules),'Blank');
 assert.equal(sceneForLive(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}),rules),'Songs');

 const obs=await fakeObs({scenes:['Scripture','Songs','Words','Blank','Section · Praise','Section · Word','Camera 1']}),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected);

 // Hiding drops OBS straight to the active standby section scene, and switching sections while hidden updates OBS.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Section · Word');

 // Pausing auto-switch keeps OBS on Camera 1 while manual switches still work.
 assert.equal(link.setAutoPaused(true).autoPaused,true);
 await link.switchScene('Camera 1');
 assert.equal(obs.current,'Camera 1');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await new Promise(r=>setTimeout(r,80));
 assert.equal(obs.current,'Camera 1','paused auto-switch never leaves the camera');

 // Resuming auto-switch lets liveChanged drive OBS again.
 assert.equal(link.setAutoPaused(false).autoPaused,false);
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');

 // With empty slide rules, standby remembers the scene before standby and restores it on reveal (unless changed manually in OBS).
 await link.configure({rules:{scripture:'',song:'',text:'',blank:''}});
 await link.switchScene('Scripture');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Section · Word');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Scripture');

 // If the operator moves OBS to Camera 1 manually while on standby, revealing a slide leaves Camera 1 alone.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 obs.pick('Camera 1');
 await until(()=>link.status().currentScene==='Camera 1');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await new Promise(r=>setTimeout(r,80));
 assert.equal(obs.current,'Camera 1','manual OBS change while hidden cancels standby restore');

 // R8 + R11: failed standby-to-standby switch and failed manual switch keep the return scene intact.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Missing Scene'}}));
 await until(()=>/Missing Scene/.test(link.status().lastError));
 await assert.rejects(link.switchScene('Deleted Scene'),err=>err.status===502);
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // R10: rapid hide + reveal before OBS replies still ends back on Camera 1.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1'&&obs.switches().at(-1)==='Camera 1');

 // R9 + N3: dropping OBS clears return state on reconnect if OBS moved to another scene, and uses the new scene cleanly.
 await link.switchScene('Scripture');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 obs.drop();
 await until(()=>!link.status().connected);
 obs.current='Camera 1';
 await until(()=>link.status().connected&&link.status().currentScene==='Camera 1',6000);
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // Claude R1 / Neon N8: leaving standby for blackout or image-only standby with no blank rule restores returnScene instead of stranding on Praise.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 await until(()=>obs.current==='Camera 1');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby:{...standby,obsScene:''}}));
 await until(()=>obs.current==='Camera 1');

 // Claude R2: with a blank rule and empty slide rules, Camera -> Praise -> Blank -> Praise -> Reveal and Camera -> Praise -> Blank -> Reveal both restore Camera 1.
 await link.configure({rules:{scripture:'',song:'',text:'',blank:'Blank'}});
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 await until(()=>obs.current==='Blank');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');
 // Direct blackout -> reveal also restores Camera 1.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 await until(()=>obs.current==='Blank');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // Neon N1: rapid standby-to-standby switch preserves returnScene even if first event arrives after second request starts.
 await link.configure({rules:{scripture:'',song:'',text:'',blank:''}});
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Section · Word');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Camera 1');

 // Neon N2: a failed manual switch while an auto switch is in flight never wedges switchingTo.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await assert.rejects(link.switchScene('Nonexistent'),err=>err.status===502);
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // Claude R8: a brief OBS socket drop while OBS stays on standby still restores returnScene after reconnect.
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 obs.drop();
 await until(()=>!link.status().connected);
 await until(()=>link.status().connected&&link.status().currentScene==='Section · Praise',6000);
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // Claude R9 + R13: a manual switch followed immediately by an automatic hide does not wipe restore and returns to the manual scene.
 const manualP=link.switchScene('Scripture');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await manualP;
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Scripture');
 await link.switchScene('Camera 1');

 // Claude R10 + Neon N13 (0 ms): Blank -> immediate Praise -> Reveal restores Camera 1, and Scripture -> immediate Praise -> Reveal restores Scripture.
 await link.configure({rules:{scripture:'Scripture',song:'',text:'',blank:'Blank'}});
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');
 link.liveChanged(live({type:'passage'}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Scripture');
 await link.switchScene('Camera 1');

 // Claude R10: settled Blank -> Praise -> Reveal restores Camera 1, and manual Praise -> Word -> Reveal returns to Praise.
 await link.configure({rules:{scripture:'',song:'',text:'',blank:'Blank'}});
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 await until(()=>obs.current==='Blank');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby}));
 await until(()=>obs.current==='Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');
 await link.configure({rules:{scripture:'',song:'',text:'',blank:''}});
 await link.switchScene('Section · Praise');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Section · Word');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby:{...standby,obsScene:'Section · Word'}}));
 await until(()=>obs.current==='Section · Praise');
});

test('OBS NotReady (207) on startup retries scene sync, and delayed CurrentProgramSceneChanged events keep standby restore',async t=>{
 // Claude R12 + Neon N12: OBS answers 207 NotReady to the first GetSceneList while loading scenes, then becomes ready.
 const standby={id:'sb-1',label:'Praise & Worship',assetId:'0123456789abcdef',obsScene:'Section · Praise'};
 const obs=await fakeObs({scenes:['Blank','Songs','Scripture','Section · Praise','Section · Word','Camera 1'],notReadyCount:1,eventDelayMs:20}),dir=await tempDir();
 const link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules:{scripture:'',song:'Songs',text:'',blank:'Blank'}});
 await until(()=>link.status().connected&&link.status().scenes.length===6&&link.status().lastError==='',4000);
 link.liveChanged(live({type:'text',song:{entryId:'s1'}}));
 await until(()=>obs.current==='Songs');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:true,standby}));
 await until(()=>obs.current==='Blank');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,blankBlack:false,standby}));
 await until(()=>obs.current==='Section · Praise');

 // Neon N13/N15 + Claude R15 (op:7 before op:5 by 20ms): no sleep after switchScene, A->B->A standby, and non-hidden->standby all keep returnScene intact.
 await link.configure({rules:{scripture:'Scripture',song:'',text:'',blank:''}});
 await link.switchScene('Camera 1');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby:{...standby,obsScene:'Section · Word'}}));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await new Promise(r=>setTimeout(r,80));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Camera 1');

 // Manual switch resolves on op:7, immediate hide before op:5 arrives still returns to Scripture.
 await link.switchScene('Scripture');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await new Promise(r=>setTimeout(r,80));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Scripture');

 // Non-hidden liveChanged(Scripture), 5ms later (after op:7, before op:5) hide to Praise -> reveal returns to Scripture.
 await link.switchScene('Camera 1');
 await new Promise(r=>setTimeout(r,40));
 link.liveChanged(live({type:'passage'}));
 await new Promise(r=>setTimeout(r,5));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await new Promise(r=>setTimeout(r,80));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Scripture');

 // Concurrent manual switch + immediate hide (without awaiting first) also returns to Scripture.
 await link.switchScene('Camera 1');
 const m=link.switchScene('Scripture');
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await m;
 await new Promise(r=>setTimeout(r,80));
 link.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs.current==='Scripture');

 // Neon N17: intermediate outbound op:5 never rolls currentScene backward while a newer settled switch is pending.
 const obs3=await fakeObs({scenes:['Blank','Songs','Scripture','Section · Praise','Camera 1'],eventDelayMs:40}),dir3=await tempDir();
 const link3=createObsWs({dataDir:dir3});
 t.after(async()=>{link3.close();await obs3.close();await rm(dir3,{recursive:true,force:true});});
 await link3.configure({enabled:true,url:obs3.url,rules:{scripture:'Scripture',song:'',text:'',blank:''}});
 await until(()=>link3.status().connected&&link3.status().currentScene==='Camera 1');
 link3.liveChanged(live({type:'passage'}));
 await new Promise(r=>setTimeout(r,15));
 link3.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:true,standby}));
 await new Promise(r=>setTimeout(r,30)); // op:5('Scripture') has arrived, op:5('Section · Praise') still pending
 link3.liveChanged(live({type:'text',song:{entryId:'s1'}},{blank:false,standby}));
 await until(()=>obs3.current==='Scripture');
 // Non-standby A -> B -> A across the intermediate op:5 gap also switches back to A cleanly.
 await new Promise(r=>setTimeout(r,60));
 await link3.configure({rules:{scripture:'Scripture',song:'Songs',text:'',blank:''}});
 link3.liveChanged(live({type:'text',song:{entryId:'s1'}}));
 await new Promise(r=>setTimeout(r,15));
 link3.liveChanged(live({type:'passage'}));
 await new Promise(r=>setTimeout(r,30));
 link3.liveChanged(live({type:'text',song:{entryId:'s1'}}));
 await until(()=>obs3.current==='Songs');

 // Claude R19: a doubled request for the same scene (where OBS emits no duplicate op:5) still updates currentScene cleanly.
 const obs4=await fakeObs({scenes:['Scripture','Camera 1'],eventDelayMs:40,skipSameSceneEvent:true}),dir4=await tempDir();
 const link4=createObsWs({dataDir:dir4});
 t.after(async()=>{link4.close();await obs4.close();await rm(dir4,{recursive:true,force:true});});
 await link4.configure({enabled:true,url:obs4.url,rules:{scripture:'Scripture',song:'',text:'',blank:''}});
 await until(()=>link4.status().connected&&link4.status().currentScene==='Camera 1');
 setTimeout(()=>obs4.pick('Scripture'),30);
 await new Promise(r=>setTimeout(r,10));
 await link4.switchScene('Camera 1');
 await new Promise(r=>setTimeout(r,10));
 await link4.switchScene('Camera 1');
 await until(()=>link4.status().currentScene==='Camera 1',1000);
 link4.liveChanged(live({type:'passage'}));
 await until(()=>obs4.current==='Scripture');

 // Claude R16 + Neon N16: recovering from initial NotReady via manual switchScene clears lastError and loads scenes.
 const obs2=await fakeObs({scenes:['Blank','Songs','Camera 1'],notReadyCount:1}),dir2=await tempDir();
 const link2=createObsWs({dataDir:dir2});
 t.after(async()=>{link2.close();await obs2.close();await rm(dir2,{recursive:true,force:true});});
 await link2.configure({enabled:true,url:obs2.url,rules:{scripture:'',song:'Songs',text:'',blank:''}});
 await until(()=>link2.status().connected&&/not ready/i.test(link2.status().lastError));
 await link2.switchScene('Songs');
 await until(()=>link2.status().scenes.length===3&&link2.status().lastError==='');

 // Claude C5 + Neon C4: chunked [op:7, op:5, external obs.pick()] never rolls currentScene backward after microtask resume.
 const obs5=await fakeObs({scenes:['Songs','Scripture','Camera 1']}),dir5=await tempDir();
 const link5=createObsWs({dataDir:dir5});
 t.after(async()=>{link5.close();await obs5.close();await rm(dir5,{recursive:true,force:true});});
 await link5.configure({enabled:true,url:obs5.url,rules:{scripture:'Scripture',song:'Songs',text:'',blank:''}});
 await until(()=>link5.status().connected&&link5.status().currentScene==='Camera 1');
 obs5.coalescePick='Scripture';
 const res5=await link5.switchScene('Songs');
 assert.equal(res5.currentScene,'Scripture');
 assert.equal(link5.status().currentScene,'Scripture');
 obs5.coalescePick='Camera 1';
 link5.liveChanged(live({type:'text',song:{entryId:'s1'}}));
 await until(()=>obs5.switches().length===2);
 await new Promise(r=>setTimeout(r,40));
 assert.equal(link5.status().currentScene,'Camera 1');
});

const song=live({type:'text',song:{entryId:'s1'}}),text=live({type:'text'}),passage=live({type:'passage'});
const pause=ms=>new Promise(r=>setTimeout(r,ms));
test('A frozen OBS is noticed by the keepalive, dropped without its goodbye, and joined again once it answers',async t=>{
 const obs=await fakeObs(),dir=await tempDir();
 const link=createObsWs({dataDir:dir,keepaliveMs:60,requestMs:120,reconnectMs:100});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected);
 await until(()=>obs.requests.filter(r=>r.type==='GetVersion').length>=2);
 assert.equal(link.status().connected,true,'any answer to the keepalive, even a refusal, counts as alive');
 obs.frozen=true;
 await until(()=>!link.status().connected,1500);
 assert.match(link.status().lastError,/OBS stopped answering/);
 obs.frozen=false;
 await until(()=>link.status().connected,6000);
 assert.equal(link.status().lastError,'');
});
test('A switch that OBS never answers is checked at once, long before the next keepalive, and is made when OBS returns',async t=>{
 const obs=await fakeObs(),dir=await tempDir();
 const link=createObsWs({dataDir:dir,keepaliveMs:60_000,requestMs:120,reconnectMs:100});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected);
 link.liveChanged(song);await until(()=>link.status().currentScene==='Songs');
 obs.frozen=true;link.liveChanged(text);
 await until(()=>!link.status().connected,1500);
 obs.frozen=false;
 await until(()=>obs.current==='Words',6000);
 assert.deepEqual(obs.switches(),['Songs','Words']);
});
test('A slide changed while OBS was away is applied on return only if OBS is still on the scene Wordlight chose',async t=>{
 const obs=await fakeObs({scenes:['Blank','Words','Songs','Scripture','Camera 1']}),dir=await tempDir();
 const link=createObsWs({dataDir:dir,reconnectMs:100});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected&&link.status().currentScene==='Camera 1');
 const outage=async change=>{obs.drop();await until(()=>!link.status().connected);change();await until(()=>link.status().connected&&link.status().currentScene,6000);};
 link.liveChanged(song);await until(()=>obs.current==='Songs');
 assert.equal(link.status().sceneMismatch,null);
 // Wordlight chose Songs and nobody touched OBS: the missed change is made.
 await outage(()=>link.liveChanged(text));
 await until(()=>obs.current==='Words'&&link.status().currentScene==='Words');
 // The operator cut to a camera during the outage: OBS stays there, and the studio is told about the difference.
 await outage(()=>{link.liveChanged(passage);obs.current='Camera 1';});
 await pause(100);
 assert.equal(obs.current,'Camera 1');
 assert.deepEqual(link.status().sceneMismatch,{current:'Camera 1',expected:'Scripture'});
 // A cut by hand before the outage is respected too, even back onto the scene Wordlight had chosen earlier.
 link.liveChanged(song);await until(()=>obs.current==='Songs');
 obs.pick('Camera 1');await until(()=>link.status().currentScene==='Camera 1');
 obs.pick('Songs');await until(()=>link.status().currentScene==='Songs');
 await outage(()=>link.liveChanged(text));
 await pause(100);
 assert.equal(obs.current,'Songs');
 assert.deepEqual(link.status().sceneMismatch,{current:'Songs',expected:'Words'});
 // The scene buttons in the studio count as a choice made by hand.
 await link.switchScene('Words');assert.equal(link.status().sceneMismatch,null);
 await outage(()=>link.liveChanged(song));
 await pause(100);
 assert.equal(obs.current,'Words');
 // A paused link never asks for a switch.
 link.setAutoPaused(true);assert.equal(link.status().sceneMismatch,null);await link.idle();
});
test('The studio hears about a mismatch as it comes and goes, even when no switch is sent',async t=>{
 const obs=await fakeObs(),dir=await tempDir(),seen=[];
 const link=createObsWs({dataDir:dir,onStatusChange:s=>seen.push(s.sceneMismatch)});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});
 await until(()=>link.status().connected);
 link.liveChanged(song);await until(()=>link.status().currentScene==='Songs');await pause(30);
 obs.pick('Words');await until(()=>seen.at(-1)!==null);
 assert.deepEqual(seen.at(-1),{current:'Words',expected:'Songs'});
 link.liveChanged(text);                                        // OBS is already on Words
 assert.equal(seen.at(-1),null);
});
test('Pause auto-switch is still on after a restart, for up to 12 hours, and the operator is told',async t=>{
 const obs=await fakeObs(),dir=await tempDir(),stateFile=path.join(dir,'obs-ws-state.json');
 const links=[],start=async()=>{const notices=[],link=createObsWs({dataDir:dir,onNotice:text=>notices.push(text)});links.push(link);await link.start();await until(()=>link.status().connected);return {link,notices};};
 t.after(async()=>{for(const link of links)link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 const first=createObsWs({dataDir:dir});links.push(first);
 await first.configure({enabled:true,url:obs.url,rules});await until(()=>first.status().connected);
 first.setAutoPaused(true);await first.idle();first.close();
 const second=await start();
 assert.equal(second.link.status().autoPaused,true);assert.equal(second.link.status().pauseRestored,true);
 assert.equal(second.notices.length,1);assert.match(second.notices[0],/still paused/);
 second.link.liveChanged(song);await pause(80);assert.deepEqual(obs.switches(),[],'OBS is left alone');
 second.link.setAutoPaused(false);assert.equal(second.link.status().pauseRestored,false);
 await second.link.idle();second.link.close();
 const third=await start();assert.equal(third.link.status().autoPaused,false);assert.deepEqual(third.notices,[]);third.link.close();
 // Last week's pause does not carry over.
 await writeFile(stateFile,JSON.stringify({autoPaused:true,autoPausedAt:Date.now()-13*3600_000}));
 assert.equal((await start()).link.status().autoPaused,false);
});
test('Damaged OBS settings are kept aside and reported; missing ones are a first start',async t=>{
 const dir=await tempDir(),notices=[];
 t.after(()=>rm(dir,{recursive:true,force:true}));
 const make=()=>createObsWs({dataDir:dir,onNotice:text=>notices.push(text)});
 await make().start();assert.deepEqual(notices,[]);
 await writeFile(path.join(dir,'obs-ws.json'),'{"enabled":true,"url":"ws://127.0');
 const link=make();assert.equal((await link.start()).enabled,false);
 const kept=(await readdir(dir)).filter(f=>/^obs-ws-damaged-.*\.json$/.test(f));
 assert.equal(kept.length,1);assert.equal(await readFile(path.join(dir,kept[0]),'utf8'),'{"enabled":true,"url":"ws://127.0');
 assert.equal(notices.length,1);assert.ok(notices[0].includes(kept[0]));
});
test('Damaged OBS settings are replaced by the ones from before the last change',async t=>{
 const obs=await fakeObs(),dir=await tempDir(),notices=[],file=path.join(dir,'obs-ws.json');let link;
 t.after(async()=>{link?.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 const first=createObsWs({dataDir:dir});
 await first.configure({enabled:true,url:obs.url,rules});await first.configure({rules:{song:'Words'}});first.close();
 assert.equal(JSON.parse(await readFile(path.join(dir,'obs-ws.prev.json'),'utf8')).rules.song,'Songs');
 await writeFile(file,'{"enabled":true,"url":"ws://127.0');
 link=createObsWs({dataDir:dir,onNotice:text=>notices.push(text)});
 assert.equal((await link.start()).enabled,true);assert.equal(link.status().rules.song,'Songs');
 assert.equal(notices.length,1);assert.match(notices[0],/before your last change/);
 assert.equal(JSON.parse(await readFile(file,'utf8')).rules.song,'Songs','and they are the saved settings again');
 await until(()=>link.status().connected);
});
test('If it cannot be read whether auto-switch was paused, it is paused: OBS is never taken off a camera',async t=>{
 const obs=await fakeObs(),dir=await tempDir(),stateFile=path.join(dir,'obs-ws-state.json'),links=[];
 t.after(async()=>{for(const link of links)link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 const first=createObsWs({dataDir:dir});links.push(first);await first.configure({enabled:true,url:obs.url,rules});first.close();
 for(const damaged of ['{"autoPau','{}','null','{"autoPaused":true}']){
  await writeFile(stateFile,damaged);
  const notices=[],link=createObsWs({dataDir:dir,onNotice:text=>notices.push(text)});links.push(link);
  await link.start();assert.equal(link.status().autoPaused,true,damaged);assert.equal(link.status().pauseRestored,true);
  assert.equal(notices.length,1);assert.match(notices[0],/so it is paused/);
  await until(()=>link.status().synced);link.liveChanged(song);await pause(40);assert.deepEqual(obs.switches(),[]);
  await link.idle();assert.equal(JSON.parse(await readFile(stateFile,'utf8')).autoPaused,true,'the next start can read it');link.close();
 }
});
test('A pause the disk refuses is reported once and saved as soon as it can be',async t=>{
 const dir=await tempDir(),stateFile=path.join(dir,'obs-ws-state.json'),notices=[];
 // A folder in the file's place refuses the save.
 await mkdir(stateFile);await writeFile(path.join(stateFile,'in-the-way'),'');
 const link=createObsWs({dataDir:dir,onNotice:text=>notices.push(text),saveRetryMs:50});
 t.after(async()=>{link.close();await link.idle();await rm(dir,{recursive:true,force:true});});
 link.setAutoPaused(true);
 await until(()=>notices.length,9000);assert.match(notices[0],/could not be saved to disk/);assert.equal(link.status().lastError,notices[0]);assert.equal(link.status().autoPaused,true);
 await rm(stateFile,{recursive:true});
 await until(()=>link.status().lastError==='',9000);
 assert.equal(JSON.parse(await readFile(stateFile,'utf8')).autoPaused,true);assert.equal(notices.length,1);
});
test('The status says when the scenes have been read, and a switch that works clears the error before it',async t=>{
 const obs=await fakeObs({notReadyCount:1}),dir=await tempDir(),link=createObsWs({dataDir:dir});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules:{...rules,scripture:'Missing scene'}});
 await until(()=>link.status().connected);assert.equal(link.status().synced,false,'connected, but OBS has not named its scenes yet');
 await until(()=>link.status().synced);
 const failed=async()=>{link.liveChanged(passage);await until(()=>/Missing scene/.test(link.status().lastError));};
 await failed();link.liveChanged(song);await until(()=>link.status().currentScene==='Songs');assert.equal(link.status().lastError,'');
 await failed();await link.switchScene('Words');assert.equal(link.status().lastError,'');
 obs.drop();await until(()=>!link.status().connected);assert.equal(link.status().synced,false);
});
test('A scene added in OBS never makes a missed switch happen late',async t=>{
 const obs=await fakeObs(),dir=await tempDir(),link=createObsWs({dataDir:dir,requestMs:80,keepaliveMs:60_000});
 t.after(async()=>{link.close();await obs.close();await rm(dir,{recursive:true,force:true});});
 await link.configure({enabled:true,url:obs.url,rules});await until(()=>link.status().synced);
 link.liveChanged(song);await until(()=>link.status().currentScene==='Songs');await pause(30);
 // OBS misses one request but answers the check after it, so the link stays up and the change stays owed.
 obs.ignoreSwitches=1;link.liveChanged(text);await until(()=>/did not answer/.test(link.status().lastError));
 assert.equal(link.status().connected,true);
 const reads=()=>obs.requests.filter(r=>r.type==='GetSceneList').length,before=reads(),switches=obs.switches().length;
 for(const send of obs.senders)send({op:5,d:{eventType:'SceneListChanged',eventIntent:4,eventData:{scenes:[]}}});
 await until(()=>reads()>before);await pause(60);
 assert.equal(obs.switches().length,switches,'no switch was sent because of the scene list');assert.equal(obs.current,'Songs');
});
