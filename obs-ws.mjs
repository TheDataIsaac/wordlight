// Optional link to OBS through its built-in WebSocket server (OBS 28 and newer, protocol v5). When it is on, OBS
// switches scene by itself as the live screen changes: one scene for scripture, one for songs, one for text slides
// and one for a blank screen. The operator names the scenes; an empty name means "leave OBS alone" for that kind.
// It talks only to OBS on this computer or the local network, and the password never leaves the server.
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,unlink} from 'node:fs/promises';
import path from 'node:path';
import {renameRetry} from './tools/launcher/update.mjs';

export const DEFAULT_OBS_URL='ws://127.0.0.1:4455';
const CONFIG_FILE='obs-ws.json',REQUEST_MS=5000,MAX_SCENES=200,MAX_MESSAGE=1_000_000;
const RULE_KINDS=['scripture','song','text','blank'];
// OBS event subscription bit for scene events (EventSubscription.Scenes = 1 << 2).
const SCENE_EVENTS=4;
// OBS closes with 4009 (AuthenticationFailed) when the password is wrong or missing.
const WRONG_PASSWORD=4009;
const REACH_ERROR='Could not reach OBS WebSocket. Check OBS Tools > WebSocket Server Settings.';

const fail=(status,message)=>Object.assign(new Error(message),{status});
const str=(value,max)=>typeof value==='string'?value.trim().slice(0,max):'';

// Only OBS on this computer or a private network address: a saved URL must never make the server open
// connections to the internet or to other services on behalf of whoever can reach the settings.
export function validateObsUrl(raw){
 let url;try{url=new URL(String(raw||'').trim());}catch{throw fail(400,'The OBS address is not a valid ws:// address.');}
 if(url.protocol!=='ws:'&&url.protocol!=='wss:')throw fail(400,'The OBS address must start with ws:// or wss://.');
 if(url.username||url.password)throw fail(400,'Put the OBS password in the password box, not in the address.');
 if(url.pathname!=='/'||url.search||url.hash)throw fail(400,'The OBS address should be just the computer and port, such as ws://127.0.0.1:4455.');
 // URL() has already turned forms like 0x7f.1 into dotted numbers, so this check sees the real address.
 const host=url.hostname,ip=/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(host)?.slice(1).map(Number);
 const allowed=host==='localhost'||host==='127.0.0.1'||(ip&&(ip[0]===10||(ip[0]===172&&ip[1]>=16&&ip[1]<=31)||(ip[0]===192&&ip[1]===168)));
 if(!allowed)throw fail(400,'OBS must be on this computer (127.0.0.1) or on the local network (10.x, 172.16-31.x or 192.168.x).');
 // An empty port means the default for ws (80) or wss (443), which is a valid port.
 const port=url.port?Number(url.port):url.protocol==='wss:'?443:80;
 if(!Number.isInteger(port)||port<1||port>65535)throw fail(400,'The OBS port must be a number from 1 to 65535.');
 return url.protocol+'//'+url.host;
}

// A saved file that is damaged or edited by hand still gives a working (switched off) config.
export function cleanObsConfig(raw){
 let url=DEFAULT_OBS_URL;
 try{if(raw?.url)url=validateObsUrl(raw.url);}catch{}
 const rules={};
 for(const kind of RULE_KINDS)rules[kind]=str(raw?.rules?.[kind],120);
 return {enabled:raw?.enabled===true,url,password:typeof raw?.password==='string'?raw.password.slice(0,128):'',rules};
}

// Which scene the live screen belongs in. An empty string means no rule applies, so OBS is left as it is.
export function sceneForLive(live,rules){
 const pick=kind=>str(rules?.[kind],120);
 const standbyObs=live&&!live.blankBlack?str(live.standby?.obsScene,120):'';
 if(!live||live.blank)return standbyObs||pick('blank');
 const slide=live.slides?.[live.index];
 if(!slide)return standbyObs||pick('blank');
 if(slide.song)return pick('song');
 if(slide.type==='passage'||slide.type==='study')return pick('scripture');
 if(slide.type==='text')return pick('text');
 return '';
}

// OBS v5 authentication: base64(sha256(base64(sha256(password + salt)) + challenge)).
export function obsAuth(password,salt,challenge){
 const secret=createHash('sha256').update(password+salt).digest('base64');
 return createHash('sha256').update(secret+challenge).digest('base64');
}

function closeMessage(code,{identified,authNeeded,password,timedOut}){
 if(code===WRONG_PASSWORD)return authNeeded&&!password?'OBS needs a WebSocket password. Enter it in Wordlight.':'Wrong OBS WebSocket password.';
 if(timedOut)return 'OBS did not answer. Check that the address points to OBS WebSocket.';
 if(identified)return 'Lost the connection to OBS. Wordlight will keep trying.';
 return REACH_ERROR;
}

// One connection to OBS: says hello, signs in, then carries requests and events. `ready` settles when OBS has
// accepted the sign-in, or rejects with a plain message. Used both by the lasting link and by the Test button.
function openObs({url,password,WebSocketImpl,onEvent=()=>{},onClose=()=>{}}){
 const ws=new WebSocketImpl(url,'obswebsocket.json'),pending=new Map();
 const flags={identified:false,authNeeded:false,password,timedOut:false};
 let nextId=0,closedByUs=false,settle;
 const ready=new Promise((resolve,reject)=>{settle={resolve,reject};});
 ready.catch(()=>{});
 // Something that answers but is not OBS would otherwise leave the link "connecting" for ever.
 const helloTimer=setTimeout(()=>{flags.timedOut=true;try{ws.close();}catch{}},REQUEST_MS);helloTimer.unref?.();
 const send=message=>ws.send(JSON.stringify(message));
 ws.onmessage=event=>{
  if(typeof event.data!=='string'||event.data.length>MAX_MESSAGE)return;
  let message;try{message=JSON.parse(event.data);}catch{return;}
  const d=message?.d||{};
  if(message.op===0){
   const identify={rpcVersion:1,eventSubscriptions:SCENE_EVENTS};
   if(d.authentication){flags.authNeeded=true;identify.authentication=obsAuth(password,String(d.authentication.salt),String(d.authentication.challenge));}
   send({op:1,d:identify});
  }else if(message.op===2){flags.identified=true;clearTimeout(helloTimer);settle.resolve();}
  else if(message.op===5)onEvent(String(d.eventType||''),d.eventData||{});
  else if(message.op===7){
   const waiting=pending.get(d.requestId);if(!waiting)return;
   pending.delete(d.requestId);clearTimeout(waiting.timer);
   if(d.requestStatus?.result)waiting.resolve(d.responseData||{});
   else waiting.reject(fail(502,str(d.requestStatus?.comment,300)||'OBS refused '+d.requestType+'.'));
  }
 };
 // The close event always follows an error, so all the clean-up happens there.
 ws.onerror=()=>{};
 ws.onclose=event=>{
  clearTimeout(helloTimer);
  const message=closeMessage(event.code,flags);
  for(const waiting of pending.values()){clearTimeout(waiting.timer);waiting.reject(fail(409,'OBS is not connected.'));}
  pending.clear();
  settle.reject(fail(502,message));
  onClose({code:event.code,message,closedByUs});
 };
 return {
  ready,
  request(requestType,requestData){
   if(!flags.identified||ws.readyState!==1)return Promise.reject(fail(409,'OBS is not connected.'));
   const requestId=String(++nextId);
   return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(requestId);reject(fail(502,'OBS did not answer '+requestType+' in time.'));},REQUEST_MS);timer.unref?.();
    pending.set(requestId,{resolve,reject,timer});
    send({op:6,d:{requestType,requestId,...(requestData?{requestData}:{})}});
   });
  },
  close(){closedByUs=true;try{ws.close();}catch{}}
 };
}

const sceneNames=data=>(Array.isArray(data?.scenes)?data.scenes:[]).slice(0,MAX_SCENES).map(s=>str(s?.sceneName,200)).filter(Boolean).reverse();

export function createObsWs({dataDir,WebSocketImpl=globalThis.WebSocket,onStatusChange=()=>{}}){
 const file=path.join(dataDir,CONFIG_FILE);
 let config=cleanObsConfig(null),loaded=null,writes=Promise.resolve();
 let session=null,connected=false,connecting=false,currentScene='',scenes=[],lastError='',switchingTo='';
 let reconnectTimer=null,attempt=0,stopped=false,autoPaused=false,returnScene='',standbySwitchedTo='',switchSeq=0;

 function status(){return {enabled:config.enabled,autoPaused,url:config.url,hasPassword:!!config.password,connected,connecting,currentScene,scenes:[...scenes],rules:{...config.rules},lastError};}
 function changed(){try{onStatusChange(status());}catch{}}
 // A missing or damaged file means OBS sync is off, never a crash at start.
 function load(){
  loaded??=readFile(file,'utf8').then(text=>{config=cleanObsConfig(JSON.parse(text));},()=>{});
  return loaded;
 }
 function save(next){
  writes=writes.catch(()=>{}).then(async()=>{
   await mkdir(dataDir,{recursive:true});
   const tmp=file+'.'+process.pid+'.'+Date.now()+'.tmp';
   try{await writeFile(tmp,JSON.stringify(next),'utf8');await renameRetry(tmp,file);}
   catch(err){await unlink(tmp).catch(()=>{});throw fail(500,'The OBS settings could not be saved.');}
  });
  return writes;
 }

 async function refreshScenes(){
  const link=session;
  try{
   const data=await link.request('GetSceneList');
   if(link!==session)return;
   scenes=sceneNames(data);currentScene=str(data.currentProgramSceneName,200);
   if(standbySwitchedTo&&currentScene!==standbySwitchedTo&&currentScene!==switchingTo){returnScene='';standbySwitchedTo='';}
   changed();
  }catch(err){if(link===session&&connected){lastError='Could not read the OBS scene list: '+err.message;changed();}}
 }
 function onEvent(type,data){
  if(type==='CurrentProgramSceneChanged'){
   currentScene=str(data.sceneName,200);
   if(standbySwitchedTo&&currentScene!==standbySwitchedTo&&currentScene!==switchingTo){returnScene='';standbySwitchedTo='';}
   changed();
  }
  else if(type==='SceneListChanged')refreshScenes();
 }
 function scheduleReconnect(){
  if(reconnectTimer||stopped||!config.enabled)return;
  const delay=Math.min(30000,2000*2**attempt);attempt++;
  reconnectTimer=setTimeout(()=>{reconnectTimer=null;connect();},delay);reconnectTimer.unref?.();
 }
 function connect(){
  if(session||stopped||!config.enabled)return;
  connecting=true;changed();
  let link;
  try{
   link=openObs({url:config.url,password:config.password,WebSocketImpl,onEvent:(type,data)=>{if(link===session)onEvent(type,data);},
    onClose:({code,message,closedByUs})=>{
     if(link!==session)return;
     session=null;connected=false;connecting=false;switchingTo='';
     if(!closedByUs)lastError=message;
     changed();
     // Trying a wrong password again cannot work; a new password from configure() starts a fresh link.
     if(code!==WRONG_PASSWORD)scheduleReconnect();
    }});
  }catch{connecting=false;lastError=REACH_ERROR;changed();scheduleReconnect();return;}
  session=link;
  link.ready.then(()=>{
   if(link!==session)return;
   connected=true;connecting=false;lastError='';attempt=0;changed();
   refreshScenes();
  },()=>{});
 }
 function disconnect(){
  clearTimeout(reconnectTimer);reconnectTimer=null;
  const link=session;session=null;connected=false;connecting=false;switchingTo='';returnScene='';standbySwitchedTo='';
  link?.close();
 }

 return {
  status,
  async start(){
   stopped=false;await load();
   if(config.enabled)connect();
   return status();
  },
  async configure(patch={}){
   await load();
   const next={...config,rules:{...config.rules}};
   if(patch.url!==undefined)next.url=validateObsUrl(patch.url);
   if(patch.enabled!==undefined)next.enabled=patch.enabled===true;
   // No password in the request keeps the saved one; an empty string clears it.
   if(patch.password!==undefined){
    if(typeof patch.password!=='string'||patch.password.length>128)throw fail(400,'The OBS password can be up to 128 characters.');
    next.password=patch.password;
   }
   if(patch.rules&&typeof patch.rules==='object')for(const kind of RULE_KINDS)if(patch.rules[kind]!==undefined)next.rules[kind]=str(patch.rules[kind],120);
   const clean=cleanObsConfig(next);
   await save(clean);
   const relink=clean.enabled!==config.enabled||clean.url!==config.url||clean.password!==config.password;
   config=clean;
   if(relink){
    disconnect();attempt=0;lastError='';
    if(!config.enabled){currentScene='';scenes=[];}
    if(config.enabled&&!stopped)connect();
   }
   changed();
   return status();
  },
  // Called on every live change. It never waits and never throws, so the live screen is never held up by OBS.
  liveChanged(live){
   if(!config.enabled||autoPaused||!connected||!session)return;
   const isHidden=!live||live.blank||!live.slides?.[live.index];
   const standbyScene=isHidden&&!live?.blankBlack?str(live?.standby?.obsScene,120):'';
   let target=sceneForLive(live,config.rules);
   let nextStandby=standbySwitchedTo,nextReturn=returnScene;
   if(standbyScene&&target===standbyScene){
    if(!standbySwitchedTo){
     const baseScene=switchingTo||currentScene;
     if(baseScene&&baseScene!==target)nextReturn=baseScene;
    }
    nextStandby=target;
   }else if(!isHidden&&!target&&returnScene&&standbySwitchedTo&&(currentScene===standbySwitchedTo||switchingTo===standbySwitchedTo)){
    // No explicit slide rule is set, and OBS is still on the standby scene we switched to: return to the scene before standby.
    target=returnScene;nextReturn='';nextStandby='';
   }else if(target){
    nextReturn='';nextStandby='';
   }
   if(!target||target===(switchingTo||currentScene)){
    standbySwitchedTo=nextStandby;returnScene=nextReturn;
    return;
   }
   const prevStandby=standbySwitchedTo,prevReturn=returnScene,seq=++switchSeq;
   standbySwitchedTo=nextStandby;returnScene=nextReturn;
   const link=session;switchingTo=target;
   link.request('SetCurrentProgramScene',{sceneName:target}).then(()=>{
    if(link!==session||seq!==switchSeq)return;
    currentScene=target;changed();
   },err=>{
    if(link!==session)return;
    if(seq===switchSeq){standbySwitchedTo=prevStandby;returnScene=prevReturn;}
    lastError='OBS could not switch to "'+target+'": '+err.message;changed();
   }).finally(()=>{if(seq===switchSeq&&switchingTo===target)switchingTo='';});
  },
  setAutoPaused(paused){
   autoPaused=!!paused;
   changed();
   return status();
  },
  async switchScene(sceneName){
   const name=str(sceneName,200);
   if(!name)throw fail(400,'Choose an OBS scene.');
   if(!connected||!session)throw fail(409,'OBS is not connected.');
   const link=session,seq=++switchSeq;
   await link.request('SetCurrentProgramScene',{sceneName:name});
   if(link===session&&seq===switchSeq){currentScene=name;returnScene='';standbySwitchedTo='';switchingTo='';changed();}
   return {ok:true,currentScene:name};
  },
  // Tries an address and password without saving them, so the operator can check before switching sync on.
  async test(override={}){
   await load();
   const url=override.url!==undefined?validateObsUrl(override.url):config.url;
   const password=typeof override.password==='string'?override.password.slice(0,128):config.password;
   let link;
   try{link=openObs({url,password,WebSocketImpl});}catch{throw fail(502,REACH_ERROR);}
   try{
    await link.ready;
    const data=await link.request('GetSceneList');
    return {ok:true,scenes:sceneNames(data),currentScene:str(data.currentProgramSceneName,200)};
   }catch(err){throw fail(err.status===400?400:502,err.message);}
   finally{link.close();}
  },
  close(){stopped=true;disconnect();}
 };
}
