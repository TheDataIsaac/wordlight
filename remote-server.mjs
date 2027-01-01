// @ts-check
// Phone remote: a second, opt-in web server for phones on the same Wi-Fi or Ethernet network.
// It is off until the operator sets a password and turns it on in the local studio. It serves only the remote page
// and the remote APIs: read the live screen, browse shows, look up Bibles and songs, and change the screen through
// commitLive (the same save-and-broadcast path the studio uses). Lookups run here on the laptop (remote-content.mjs);
// the phone receives short summaries. Editing shows, files, keys, settings and OBS stay on the loopback-only
// companion. Settings live in <data>/remote.json and can only be changed from the loopback companion through
// handleAdmin.
//
// Contract with server.mjs:
// - getState() returns the companion's current state ({library, live, ...}); it is only read here.
// - commitLive(change,{deferSave:true}) runs change(state) in the companion's session queue, where no other change to the
//   state can happen in between. change returns the new live screen, or nothing to leave the screen alone. commitLive
//   then broadcasts it, which calls liveChanged(), and answers {live,saved}: saved is a promise for the disk write, which
//   goes on after the answer. A commitLive that saves before it answers returns anything else. If it throws, nothing
//   changed. Commands therefore read the screen and decide the next one inside change, and answer with getState().live
//   afterwards.
// - getRevs() (optional) returns {stageRev,cameraOnlyRev}, which go up whenever the stage message or Camera only changes.
//   Without it this file counts the changes it sees.
// - stageControl (optional) is the studio's stage message: get() returns it ({text, hidden, at} or null) and
//   set({message, hidden}) changes it the way the studio's /api/stage does and tells the studio's own stage screens.
//   This file then updates its stage screens and phones. Without it, the phone cannot change the stage message.
// - onNotice(text) (optional) tells the operator, in the studio, about something found while nobody was looking.
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import {readFile,writeFile,rename,copyFile,mkdir,unlink,stat} from 'node:fs/promises';
import {brotliCompressSync,gzipSync,constants as zc} from 'node:zlib';
import {scrypt,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
import {snapshot,deckFor,validLive,THEMES,cleanStandby,freshSince} from './dist/core.mjs';
import {sceneDraft,MAIN_SCENE} from './dist/library.mjs';
import {cleanTimer,changeTimer,timerSummary,nextOccurrence} from './dist/timer.mjs';
import {cleanLowerThird} from './dist/lowerthird.mjs';
import {cleanGraphics,tickerShowing,tickerEndsAt,GRAPHICS_KINDS} from './dist/graphics.mjs';
import {savedIsOn,switchSaved} from './dist/saved-graphics.mjs';
import {songSlides} from './dist/songs.mjs';
import {versesReference} from './dist/scripture.mjs';
import {parseReference} from './dist/reference.mjs';
import {stripMarkdown,markdownBlocksPlain} from './dist/markdown.mjs';
import {phoneReference,bibleBooks,bibleScreen,songScreen,textScreen,slideVersion,toggleWord,clearWords} from './remote-content.mjs';

export const REMOTE_PORT=18766;
// The bundled offline fonts in dist/, which fonts.css loads. server.mjs serves the same list to the studio and outputs.
export const FONT_FILES=['sans','serif','serif-italic'].flatMap(face=>['latin','ext','vi'].map(part=>'wl-'+face+'-'+part+'.woff2'));
// Thirty days from the last use: a phone used every Sunday, or left open through a long service, is never asked for the
// password again, and one that is put away signs itself out. Each use moves the end on; the file is written at most
// every ten minutes for that, and the phone's cookie is given its new date once a day.
const SESSION_MS=30*24*60*60*1000,RENEW_SAVE_MS=10*60*1000,COOKIE_RENEW_MS=24*60*60*1000;
const SECOND_WAIT_MS=2000,MAX_SESSIONS=20,MAX_STREAMS=10,MAX_QUEUE=4,MAX_BACK=10,PAGE=100,LOOKUP_LIMIT_MS=15000;
const SCRYPT={N:16384,r:8,p:1,keylen:32};
const COOKIE='wordlight_remote';

// ---- Passwords: scrypt with a random salt; only the salt and hash are stored ----
function derive(password,salt,params){
 return new Promise((resolve,reject)=>scrypt(password,salt,params.keylen,{N:params.N,r:params.r,p:params.p,maxmem:64*1024*1024},(err,key)=>err?reject(err):resolve(key)));
}
export function passwordProblem(password){
 if(typeof password!=='string')return 'Enter a password.';
 if(password.length<8)return 'Use at least 8 characters.';
 if(password.length>128)return 'Use at most 128 characters.';
 return '';
}
export async function hashPassword(password){
 const salt=randomBytes(16),key=await derive(password,salt,SCRYPT);
 return {algorithm:'scrypt',...SCRYPT,salt:salt.toString('base64'),hash:key.toString('base64')};
}
// A stored hash is used only if it has exactly the settings hashPassword writes. Anything else (an empty hash,
// other scrypt costs, a short salt) is treated as no password, so a damaged file can never accept any password.
export function validStoredPassword(stored){
 if(!stored||typeof stored!=='object'||stored.algorithm!=='scrypt')return false;
 if(stored.N!==SCRYPT.N||stored.r!==SCRYPT.r||stored.p!==SCRYPT.p||stored.keylen!==SCRYPT.keylen)return false;
 const b64=/^[A-Za-z0-9+/]+={0,2}$/;
 if(typeof stored.salt!=='string'||typeof stored.hash!=='string'||!b64.test(stored.salt)||!b64.test(stored.hash))return false;
 return Buffer.from(stored.salt,'base64').length===16&&Buffer.from(stored.hash,'base64').length===SCRYPT.keylen;
}
export async function checkPassword(password,stored){
 if(typeof password!=='string'||password.length>128||!validStoredPassword(stored))return false;
 const expected=Buffer.from(stored.hash,'base64');
 const key=await derive(password,Buffer.from(stored.salt,'base64'),SCRYPT);
 return key.length===SCRYPT.keylen&&timingSafeEqual(key,expected);
}

// ---- Network addresses: physical Wi-Fi/Ethernet private IPv4 only; VPN and virtual adapters are not listed ----
const VIRTUAL=/tailscale|zerotier|hamachi|wireguard|openvpn|vpn|\bwg\d|\btun|\btap|utun|virtual|vmware|vbox|hyper-v|vethernet|docker|wsl|loopback|pseudo|bluetooth|npcap/i;
function privateIPv4(ip){
 const p=String(ip).split('.').map(Number);
 return p.length===4&&(p[0]===10||(p[0]===172&&p[1]>=16&&p[1]<=31)||(p[0]===192&&p[1]===168));
}
export function lanAddresses(interfaces=os.networkInterfaces()){
 const list=[];
 for(const [name,addresses] of Object.entries(interfaces||{})){
  if(VIRTUAL.test(name))continue;
  // Node 18.0 to 18.3 give the family as the number 4.
  for(const a of /** @type {any[]} */(addresses||[]))if(!a.internal&&(a.family==='IPv4'||a.family===4)&&privateIPv4(a.address))list.push({name,address:a.address});
 }
 const rank=name=>/wi-?fi|wlan|wireless/i.test(name)?0:/ethernet|^en|^eth/i.test(name)?1:2;
 return list.sort((a,b)=>rank(a.name)-rank(b.name));
}
// DNS-rebinding guard: the Host header must name this server by one of its own addresses.
export function hostAllowed(host,port,addresses){
 const match=/^([a-z0-9.-]+):(\d+)$/i.exec(String(host||''));
 if(!match||Number(match[2])!==port)return false;
 const name=match[1].toLowerCase();
 return name==='127.0.0.1'||name==='localhost'||addresses.includes(name);
}

// ---- Bounded helpers ----
// Failed sign-ins per address: 5 failures lock that address for the rest of a 10-minute window. Across all addresses,
// at most 30 failures a minute are checked. The table never holds more than maxEntries addresses.
export function createLoginLimiter({perAddress=5,windowMs=600000,globalPerMinute=30,maxEntries=500}={}){
 const failures=new Map();let globalStart=0,globalCount=0;
 const prune=now=>{for(const [ip,f] of failures)if(now-f.first>windowMs)failures.delete(ip);};
 return {
  blocked(ip,now=Date.now()){
   if(now-globalStart>60000){globalStart=now;globalCount=0;}
   if(globalCount>=globalPerMinute)return 60000-(now-globalStart);
   const f=failures.get(ip);if(!f||now-f.first>windowMs)return 0;
   return f.count>=perAddress?windowMs-(now-f.first):0;
  },
  fail(ip,now=Date.now()){
   globalCount++;
   let f=failures.get(ip);
   if(!f||now-f.first>windowMs){
    failures.delete(ip);
    if(failures.size>=maxEntries)prune(now);
    if(failures.size>=maxEntries)failures.delete(failures.keys().next().value);
    f={first:now,count:0};failures.set(ip,f);
   }
   f.count++;
  },
  succeed(ip){failures.delete(ip);},
  clear(){failures.clear();globalCount=0;},
  get size(){return failures.size;}
 };
}
// Remembers the result of each recent command id, so a phone that resends after a network drop gets the first
// answer instead of a second change. Oldest entries are dropped first.
export function createCommandLog(limit=200){
 const results=new Map();
 return {
  get:key=>results.get(key),
  set(key,value){results.delete(key);results.set(key,value);while(results.size>limit)results.delete(results.keys().next().value);},
  delete:key=>results.delete(key),
  get size(){return results.size;}
 };
}

// ---- What the phone receives: only the live slide, its neighbours' titles and the timer ----
const clip=(v,n)=>{const s=typeof v==='string'?v:'';return s.length>n?s.slice(0,n-1)+'…':s;};
// A text slide written in Markdown keeps that choice in its format. The phone gets its words without the markers
// (**, ##, >), so it never has to read Markdown or show HTML.
const isMarkdown=slide=>slide?.markdown===true||slide?.format?.markdown===true;
const rawTitle=slide=>slide?.title||slide?.heading||slide?.reference||'';
const plainTitle=slide=>isMarkdown(slide)?stripMarkdown(rawTitle(slide),{bullet:'',join:' '}):rawTitle(slide);
const plainText=slide=>isMarkdown(slide)?stripMarkdown(slide.text):slide?.text;
const brief=(slide,chars)=>slide?{id:String(slide.id||''),title:clip(plainTitle(slide),120),text:clip(plainText(slide),chars)}:null;
// Headings, bullets and quotes of the live slide as plain text, so the phone can lay them out with text nodes only.
// At most 12 blocks and 600 characters in all.
const BLOCK_CHARS=600;
function liveBlocks(slide){
 const blocks=[];let left=BLOCK_CHARS;
 for(const b of markdownBlocksPlain(slide.text,12,240)){
  if(left<=0)break;
  const text=clip(b.text,left);left-=text.length;
  blocks.push(b.n?{kind:b.t,text,n:b.n}:{kind:b.t,text});
 }
 return blocks;
}
function graphicsSummary(raw,timer){
 let g;try{g=cleanGraphics(raw);}catch{g=cleanGraphics();}
 return {logo:{visible:g.logo.visible,ready:!!g.logo.assetId},timer:{visible:g.timer.visible,ready:true,offObs:g.timer.visible&&timer.onObs===false&&!g.timer.savedId&&!g.timer.onScreen},background:{visible:g.background.visible,ready:g.background.kind==='color'||!!g.background.assetId},card:{visible:g.card.visible,ready:true,title:g.card.title,subtitle:g.card.subtitle},
  // A ticker that has run all its passes counts as off.
  ticker:{visible:tickerShowing(g.ticker),ready:true,text:g.ticker.text,passes:g.ticker.passes,savedId:tickerShowing(g.ticker)?g.ticker.savedId:'',leftMs:tickerShowing(g.ticker)&&g.ticker.passes?Math.max(0,tickerEndsAt(g.ticker)-Date.now()):null},
  // The saved graphics that are on, by id.
  on:GRAPHICS_KINDS.filter(kind=>g[kind].visible&&g[kind].savedId&&savedIsOn({id:g[kind].savedId,kind},{graphics:g,timer})).map(kind=>g[kind].savedId)};
}
// Identifies a slide by its id and its words: pasted text reuses ids such as passage-0 from one passage to the next.
const slideTag=s=>s?s.id+':'+createHash('sha256').update(String(s.text)).digest('hex').slice(0,12):'';
// Tells one deck from another by every slide in it, so an edit in the middle is noticed too. Worked out once per deck.
const deckTags=new WeakMap();
function deckTag(slides){
 let tag=deckTags.get(slides);
 if(!tag){
  const hash=createHash('sha256');for(const s of slides)hash.update(JSON.stringify([s?.id,plainTitle(s),plainText(s)]));
  tag=hash.digest('hex');deckTags.set(slides,tag);
 }
 return tag;
}
// The nearest slide in one direction that shows a Bible verse, so a word study or text slide in between is never where
// Prev or Next verse lands. -1 when this deck has no more verses that way.
function verseIndex(live,delta){
 const slides=Array.isArray(live?.slides)?live.slides:[];
 for(let i=(Number.isInteger(live?.index)?live.index:0)+delta;i>=0&&i<slides.length;i+=delta)if(slides[i]?.versePoint)return i;
 return -1;
}
/** @param {WL.LiveState} live */
export function liveSummary(live){
 const slides=Array.isArray(live?.slides)?live.slides:[],index=Number.isInteger(live?.index)?live.index:0,t=cleanTimer(live?.timer);
 const slide=slides[index],version=slide?.versePoint?slideVersion(live,slide):'';
 const rawTheme=slide?.format?.theme||live?.style?.theme||'';
 const sb=cleanStandby(live?.standby),prevVerse=verseIndex(live,-1),nextVerse=verseIndex(live,1);
 return {
  updated:Number(live?.updated)||0,deck:deckTag(slides),blank:!!live?.blank,blankBlack:!!(live?.blank&&live?.blankBlack),clearText:!!(!live?.blank&&live?.clearText),
  standby:{id:sb.id,label:clip(sb.label,60),hasGraphic:!!sb.assetId,hasObs:!!sb.obsScene},
  showId:live?.showId||'',showTitle:clip(live?.showTitle,100),
  sceneId:live?.showId?live.sceneId||MAIN_SCENE:'',sceneName:clip(live?.sceneName,80),index,count:slides.length,
  current:slide?{...brief(slide,600),...(isMarkdown(slide)?{blocks:liveBlocks(slide)}:{})}:null,previous:brief(slides[index-1],140),next:brief(slides[index+1],140),
  theme:clip(THEMES[rawTheme]?.name||rawTheme,40),
  timer:timerSummary(t),
  // Past the verses in this deck, a verse on screen steps on through its Bible version (see prepare).
  currentIsVerse:!!slide?.versePoint,hasPrevVerse:prevVerse>=0||!!version,hasNextVerse:nextVerse>=0||!!version,nextVerseTitle:nextVerse>=0?clip(plainTitle(slides[nextVerse]),120):'',
  version,verseSteps:!!version,versePoint:slide?.versePoint||null,lowerThird:cleanLowerThird(live?.lowerThird).visible,graphics:graphicsSummary(live?.graphics,t),words:(Array.isArray(live?.style?.highlights)?live.style.highlights:[]).slice(0,30).map(h=>clip(h.word,60)),
  serverNow:Date.now()
 };
}
// The song store's short preview of a song: its first lines, the chorus and the order of its sections.
function songPreview(p){
 const order=Array.isArray(p?.order)?p.order.filter(x=>typeof x==='string'&&x).slice(0,6).map(x=>clip(x,20)):[];
 return {first:clip(p?.first,90),second:clip(p?.second,90),chorus:clip(p?.chorus,90),order};
}
function showList(library){
 const shows=(library?.shows||[]).map(s=>({id:s.id,title:clip(s.draft?.title,100)||'Untitled show',activeSceneId:s.activeSceneId,scenes:(s.scenes||[]).map(c=>({id:c.id,name:clip(c.name,80)}))}));
 return {activeShowId:library?.activeShowId||'',shows};
}

// Windows refuses a read or rename for a moment while another program (an antivirus scan, an indexer) holds the file, so
// it is tried again a few times over about 1.5 s, as the companion's other files are.
async function retryBusy(work){
 for(let attempt=0;;attempt++){
  try{return await work();}
  catch(err){if(attempt>=4||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;await new Promise(r=>setTimeout(r,150*(attempt+1)));}
 }
}
// Written all the way to the disk before it is renamed into place, or a power cut could leave the new name on an empty
// file. A drive that cannot flush still gets a normal write.
async function writeFlushed(file,text){
 try{await writeFile(file,text,{encoding:'utf8',flush:true});}
 catch(err){if(!['EINVAL','ENOSYS','ENOTSUP'].includes(err.code))throw err;await writeFile(file,text,'utf8');}
}
// Replaces a file in one step: it holds the old text or the new, never half of one. A failed write leaves nothing behind.
async function writeAtomic(file,text){
 const tmp=file+'.'+process.pid+'.'+Date.now()+'.'+randomBytes(4).toString('hex')+'.tmp';
 try{await writeFlushed(tmp,text);await retryBusy(()=>rename(tmp,file));}catch(err){await unlink(tmp).catch(()=>{});throw err;}
}
// Settings the phone page offers. The rest, such as Check first, stay with the laptop.
// Changes made on the laptop alone, with nothing to look up online. They are never turned away because lookups are waiting.
const URGENT=new Set(['next','previous','verse','goto','blank','blackout','clear-text','camera-only','lower-third','standby','word','clearWords','mark','stage','timer','timer-set','graphics','graphics-saved','back']);
// Answered as soon as every output has the change, without waiting for the disk.
const SAFETY=new Set(['blank','blackout','clear-text']);
const PHONE_SETTINGS=['linesPerSlide','hideRepeatMarks','allCaps','songFooter','phoneTap','secondVersion'],STREAM_UNREAD_BYTES=1e6;
export function createRemote({getState,getViewers=null,commitLive,dataDir,root,localOrigins,bible,findSongs,readSong,settings,stage=()=>null,stageControl=null,cameraOnly=null,markMoment=null,getRevs=null,onStageConnect=null,onNotice=/** @type {(text:string)=>any} */(()=>{}),heartbeatMs=3000,port=Number(process.env.WORDLIGHT_REMOTE_PORT)||REMOTE_PORT,bind=process.env.WORDLIGHT_REMOTE_BIND==='127.0.0.1'?'127.0.0.1':'0.0.0.0'}){
 const configFile=path.join(dataDir,'remote.json'),configPrevFile=path.join(dataDir,'remote.prev.json'),sessionFile=path.join(dataDir,'remote-sessions.json');
 let config={version:1,enabled:false,password:null};
 // configGood: remote.json is known to hold usable settings, so it is worth keeping when it is replaced.
 let server=null,error='',configProblem='',configGood=false,generation=0;
 const sessions=new Map(),streams=new Set(),stageStreams=new Set(),limiter=createLoginLimiter(),commands=createCommandLog();
 // Screens that phone content replaced, newest last, so Back returns to the sermon slide after a called verse.
 const screensBefore=[];
 // The stage message goes with the live summary so phones show what the preacher or singers can read.
 function stageMessageSummary(){const m=stageControl?.get?.();return m&&typeof m.text==='string'?{text:clip(m.text,200),hidden:!!m.hidden}:null;}
 // Where the screen can be seen now: full screens (projector, window, OBS), OBS lower thirds and OBS graphics. Null when
 // the caller does not count them, so the phone makes no claim either way.
 function outputsSummary(){
  const v=getViewers?.();if(!v)return null;
  const projector=v.projector||0,windowCount=v.window||0,obsFull=Math.max(0,(v.output||0)-projector-windowCount);
  const screen=projector+windowCount+obsFull,obsLower=v.lower||0,obsGraphics=v.graphics||0;
  return {screen,obsLower,obsGraphics,total:screen+obsLower+obsGraphics};
 }
 // Outputs open and close without the slide changing, so they have their own revision. It goes up whenever the counts are
 // seen to differ, on a read as well as on a push, so a phone can tell an older answer from a newer one. A new sessionId
 // tells phones that Wordlight restarted and the revisions count from the start again.
 const sessionId=randomBytes(8).toString('hex');
 let outputsRev=1,outputsSeen=JSON.stringify(outputsSummary());
 function outputsNow(){
  const outputs=outputsSummary(),text=JSON.stringify(outputs);
  if(text!==outputsSeen){outputsSeen=text;outputsRev++;}
  return {outputs,outputsRev,sessionId};
 }
 // The stage message and Camera only also change without the slide changing, so each has its own revision too.
 let stageRev=0,stageSeen,cameraOnlyRev=0,cameraSeen;
 function sideNow(){
  const stageMessage=stageMessageSummary(),text=JSON.stringify(stageMessage),camera=!!cameraOnly?.get?.();
  if(text!==stageSeen){stageSeen=text;stageRev++;}
  if(camera!==cameraSeen){cameraSeen=camera;cameraOnlyRev++;}
  const revs=getRevs?.();
  return {stageMessage,stageRev:revs?.stageRev??stageRev,cameraOnly:camera,cameraOnlyRev:revs?.cameraOnlyRev??cameraOnlyRev};
 }
 function summary(live){const before=screensBefore.at(-1);return {...liveSummary(live),...outputsNow(),...sideNow(),backTo:before?clip(before.slides[before.index]?.title||before.showTitle,60)||'the last screen':''};}
 let checking=0,queue=Promise.resolve(),queued=0;

 function notify(text){console.error(text);try{Promise.resolve(onNotice(text)).catch(()=>{});}catch{}}
 // The settings in a file, or null when it is damaged: not JSON, not settings, or a malformed password. A file that cannot
 // be read at all throws.
 async function readConfig(file){
  const text=await retryBusy(()=>readFile(file,'utf8'));
  let saved=null;try{saved=JSON.parse(text);}catch{}
  if(!saved||typeof saved!=='object'||Array.isArray(saved)||saved.password!=null&&!validStoredPassword(saved.password))return null;
  return {version:1,enabled:saved.enabled===true&&!!saved.password,password:saved.password||null};
 }
 // A missing file means "never set up". Damaged settings are moved aside and the copy in remote.prev.json is used. With no
 // good copy, or a file that cannot be read, the remote stays off with no password until a new one is set (fail closed).
 async function loadConfig(){
  let found;
  try{found=await readConfig(configFile);}
  catch(err){
   if(err.code==='ENOENT')return;
   configProblem='The phone remote settings could not be read. Set a new password to use the remote.';
   notify('The phone remote settings could not be read when Wordlight started, so the phone remote is off. Restart Wordlight, or set a new password in Phone remote.');return;
  }
  if(found)configGood=true;
  else{
   const name='remote-damaged-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';
   const kept=await retryBusy(()=>rename(configFile,path.join(dataDir,name))).then(()=>' The damaged file was kept as '+name+'.',()=>'');
   found=await readConfig(configPrevFile).catch(()=>null);
   if(!found){
    configProblem='The phone remote settings file is damaged. Set a new password to use the remote.';
    notify('The phone remote settings were damaged when Wordlight started, so the phone remote is off. Set a new password in Phone remote to use it again.'+kept);return;
   }
   configGood=await writeAtomic(configFile,JSON.stringify(found)).then(()=>true,()=>false);
   notify('The phone remote settings were damaged when Wordlight started, so the saved copy is in use. The phone remote is '+(found.enabled?'on':'off')+'. Check Phone remote.'+kept);
  }
  config=found;
  // Phones stay signed in across a restart. Only a hash of each token is kept, so the file cannot be used to sign in.
  // Older files hold only the expiry time; newer ones also the device and address shown in the studio.
  try{const now=Date.now();for(const [key,saved] of Object.entries(JSON.parse(await retryBusy(()=>readFile(sessionFile,'utf8'))))){const s=typeof saved==='object'&&saved?saved:{expires:saved};if(/^[a-f0-9]{64}$/.test(key)&&Number(s.expires)>now&&config.password)sessions.set(key,{expires:Number(s.expires),savedExpires:Number(s.expires),device:clip(s.device,40),address:clip(s.address,60),signedInAt:Number(s.signedInAt)||0,cookieAt:Number(s.cookieAt)||Number(s.signedInAt)||0,lastSeen:Number(s.lastSeen)||0});}}catch{}
 }
 // Saves run one at a time and each writes a temporary file that then replaces the old one, so two phones signing in
 // or out at once can never leave a half-written or mixed file. Each save writes the sessions as they are on its turn.
 let sessionSaves=Promise.resolve();
 function saveSessions(){
  sessionSaves=sessionSaves.then(async()=>{
   const text=JSON.stringify(Object.fromEntries([...sessions].map(([key,s])=>[key,{expires:s.expires,device:s.device,address:s.address,signedInAt:s.signedInAt,cookieAt:s.cookieAt,lastSeen:s.lastSeen}])));
   await writeAtomic(sessionFile,text);
  }).catch(()=>{});
  return sessionSaves;
 }
 const loaded=loadConfig();
 async function saveConfig(next){
  await mkdir(dataDir,{recursive:true});
  // The good file about to be replaced is kept as remote.prev.json until the new one is known to be on the disk.
  if(configGood)await retryBusy(()=>copyFile(configFile,configPrevFile)).catch(()=>{});
  await writeAtomic(configFile,JSON.stringify(next));
  config=next;configGood=true;configProblem='';
 }
 // Once a save is in place, the copy becomes the same as it. Otherwise a damaged remote.json could bring back an old password,
 // or turn the remote on again after it was turned off. A copy that cannot be brought up to date is removed.
 async function updateConfigCopy(){await writeAtomic(configPrevFile,JSON.stringify(config)).catch(()=>unlink(configPrevFile).catch(()=>{}));}
 // Ends every phone session and live stream. Used by password change, sign-out-all and turning the remote off.
 function revokeAll(){generation++;sessions.clear();saveSessions();limiter.clear();for(const s of [...streams,...stageStreams])s.res.end();streams.clear();stageStreams.clear();}
 // An open live stream stays only while its session exists, has not expired and was made after the last revoke.
 function streamValid(stream){const s=sessions.get(stream.key);return !!s&&s.expires>=Date.now()&&stream.generation===generation;}
 // Every word to an open stream goes through here. One that is over, or belongs to a phone that was signed out, is dropped
 // instead. So is one that stopped reading, or every screen would pile up here; it reconnects to the latest screen.
 function writeTo(set,stream,message){
  const {res}=stream,over=res.writableEnded||res.destroyed,stuck=res.writableLength>STREAM_UNREAD_BYTES;
  if(!over&&!stuck&&streamValid(stream)){res.write(message);return true;}
  set.delete(stream);clearInterval(stream.heartbeat);
  if(!over){if(stuck)res.destroy();else res.end();}
  return false;
 }
 // Each use of a session starts its thirty days again.
 function renew(session,now=Date.now()){
  session.lastSeen=now;session.expires=now+SESSION_MS;
  if(session.expires-session.savedExpires>=RENEW_SAVE_MS){session.savedExpires=session.expires;saveSessions();}
 }
 // The heartbeat of an open stream. A connected phone or stage screen counts as in use, so it is never signed out in
 // the middle of a service. Each ping names the screen on now (updated, hidden, black, words cleared) and the outputs
 // revision, so a phone can tell that what it shows is current, not only that the line is open. A phone behind on the
 // outputs is sent them first, or the ping would only tell it that it is out of date.
 function keepAlive(set,stream){
  const live=getState()?.live;
  if(set===streams&&stream.outputsRev!==outputsNow().outputsRev)sendLive(live,[stream]);
  const ping={u:Number(live?.updated||0),b:!!live?.blank,k:!!(live?.blank&&live?.blankBlack),c:!!(!live?.blank&&live?.clearText),o:outputsRev};
  if(writeTo(set,stream,'event: ping\ndata: '+JSON.stringify(ping)+'\n\n'))renew(sessions.get(stream.key));
 }
 // A phone that reconnects on flaky Wi-Fi replaces its own old stream, which may be dead but not yet noticed, so
 // reconnects never use up the places other phones need. Its browser is told to wait 30 s before trying the old
 // stream again, so two tabs open on one phone take turns slowly instead of every 3 s.
 function replaceOwnStream(set,key){
  for(const s of set)if(s.key===key){set.delete(s);clearInterval(s.heartbeat);if(!s.res.destroyed&&!s.res.writableEnded)s.res.end('retry: 30000\n\n');}
 }

 const tokenKey=token=>createHash('sha256').update(token).digest('hex');
 const cookieFor=(token,seconds)=>COOKIE+'='+token+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds;
 function sessionFor(req,res){
  const cookie=String(req.headers.cookie||'').split(';').map(c=>c.trim()).find(c=>c.startsWith(COOKIE+'='));
  if(!cookie)return null;
  const token=cookie.slice(COOKIE.length+1),key=tokenKey(token),session=sessions.get(key),now=Date.now();
  if(!session)return null;
  if(session.expires<now){sessions.delete(key);return null;}
  renew(session,now);
  // The browser drops the cookie on the date it was given, so the phone's own token goes back to it with a new date.
  if(now-session.cookieAt>=COOKIE_RENEW_MS){session.cookieAt=now;res.setHeader('Set-Cookie',cookieFor(token,SESSION_MS/1000));saveSessions();}
  return {key,...session};
 }
 function newSession(req){
  const token=randomBytes(32).toString('base64url'),now=Date.now();
  // With every place taken, the phone unused for longest makes room, never one that is in use.
  if(sessions.size>=MAX_SESSIONS)sessions.delete([...sessions].reduce((a,b)=>b[1].lastSeen<a[1].lastSeen?b:a)[0]);
  sessions.set(tokenKey(token),{expires:now+SESSION_MS,savedExpires:now+SESSION_MS,cookieAt:now,device:deviceName(req.headers['user-agent']),address:String(req.socket.remoteAddress||'').replace(/^::ffff:/,''),signedInAt:now,lastSeen:now});saveSessions();
  return token;
 }
 // A short name for a phone in the studio's list, from its browser's description of itself.
 function deviceName(agent=''){
  const a=String(agent);
  return /iPhone/.test(a)?'iPhone':/iPad/.test(a)?'iPad':/Android/.test(a)?(/Mobile/.test(a)?'Android phone':'Android tablet'):/Windows/.test(a)?'Windows computer':/Macintosh/.test(a)?'Mac':/Linux/.test(a)?'Linux computer':'Phone or tablet';
 }
 // Signs out one phone: its session and any live or stage stream it has open.
 function signOutOne(id){
  for(const key of [...sessions.keys()])if(key.startsWith(id)){sessions.delete(key);for(const set of [streams,stageStreams])for(const s of set)if(s.key===key){s.res.end();set.delete(s);}}
  saveSessions();
 }

 const baseHeaders={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Cache-Control':'no-store'};
 function send(res,code,data,extra={}){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8',...baseHeaders,...extra});res.end(JSON.stringify(data));}
 async function readBody(req,limit=2048){
  // A multi-byte letter can arrive split across two chunks; setEncoding joins it again.
  req.setEncoding('utf8');
  let body='';for await(const part of req){body+=part;if(body.length>limit)throw Object.assign(new Error('The request is too large.'),{status:413});}
  try{return JSON.parse(body);}catch{throw Object.assign(new Error('Invalid JSON.'),{status:400});}
 }
 // Changes must be JSON from the remote page itself: same origin, and not from another site.
 function mutationProblem(req){
  if(req.method!=='POST')return [405,'Method not allowed.'];
  if(!String(req.headers['content-type']||'').startsWith('application/json'))return [415,'JSON is required.'];
  if(req.headers.origin!=='http://'+req.headers.host)return [403,'This request must come from the remote page.'];
  const site=req.headers['sec-fetch-site'];if(site&&site!=='same-origin')return [403,'This request must come from the remote page.'];
  return null;
 }

 // ---- Commands ----
 function conflict(message,live){return {status:409,body:{error:message,live:summary(live)}};}
 const done=(extra={})=>({status:200,body:{ok:true,live:summary(getState().live),...extra}});
 async function markCommand(body,stillSignedIn){
  if(!stillSignedIn())return {status:401,body:{error:'Sign in first.'}};
  if(!markMoment)return {status:501,body:{error:'This Wordlight cannot mark moments from a phone.'}};
  try{return done({marker:await markMoment(typeof body.label==='string'?body.label.slice(0,160):'')});}
  catch{return {status:500,body:{error:'Could not mark this moment.'}};}
 }
 async function cameraOnlyCommand(body,stillSignedIn){
  if(!stillSignedIn())return {status:401,body:{error:'Sign in first.'}};
  if(!cameraOnly?.toggle)return {status:501,body:{error:'Camera only is not available.'}};
  try{const r=await cameraOnly.toggle(typeof body.on==='boolean'?body.on:null);return done({cameraOnly:r.cameraOnly,restored:r.restored,changed:r.changed});}
  catch{return {status:500,body:{error:'Could not toggle camera only.'}};}
 }
 // One command's turn in the line. It ends when the screen has changed, not when the disk has it: finish() gives the
 // answer, and may wait for a slow save, but the line has moved on by then, so a Hide is never held up by one.
 async function execute(body,ready,stillSignedIn){
  if(body.action==='stage'){const answer=changeStageMessage(body,stillSignedIn);return {finish:()=>answer};}
  // These two are the companion's own work: a mark is written to the service log before it answers, and Camera only answers
  // once the outputs have it. They start here, in their turn, and the companion's own queue keeps the changes to the screen
  // in order from there, so the line never waits for them.
  if(body.action==='mark'||body.action==='camera-only'){const answer=body.action==='mark'?markCommand(body,stillSignedIn):cameraOnlyCommand(body,stillSignedIn);return {finish:()=>answer,saved:answer};}
  let answer,committed;const before=[...screensBefore];
  // Checked inside the line for the screen, so signing out wins over a command that was still waiting its turn.
  try{committed=await commitLive(state=>{answer=stillSignedIn()?decide(body,state,ready):{status:401,body:{error:'Sign in first.'}};return answer.next;},{deferSave:true,hides:hides(body)||body.action==='standby'&&body.hideNow===true});}
  catch{screensBefore.splice(0,Infinity,...before);return {finish:()=>({status:500,body:{error:'The companion could not save the screen. Nothing changed.'}})};}
  if(!answer.next)return {finish:()=>answer};
  // The screen has changed whatever the disk does, so a failed save is not a failed command: the companion keeps trying
  // it and tells the studio.
  const saved=typeof committed?.saved?.then==='function'?committed.saved.then(()=>{},()=>{}):null;
  if(!saved||SAFETY.has(body.action)){const now=done();return {finish:()=>now,saved};}
  return {finish:()=>saved.then(()=>done()),saved};
 }
 // The message on the stage screen: {message} sets it ("" clears it), {hidden} alone hides or shows it again,
 // and {flash:true} flashes the stage screen to catch attention. It never touches the live slides.
 function changeStageMessage(body,stillSignedIn){
  if(!stillSignedIn())return {status:401,body:{error:'Sign in first.'}};
  if(!stageControl?.set)return {status:501,body:{error:'This Wordlight cannot change the stage message from a phone.'}};
  if(body.flash===true){
   try{stageControl.set({flash:true});}catch{return {status:500,body:{error:'Could not flash the stage screen.'}};}
   stageChanged();
   return done();
  }
  const hiding=body.message===undefined;
  if(hiding?typeof body.hidden!=='boolean':typeof body.message!=='string')return {status:400,body:{error:'Type a message, or choose hide or show.'}};
  try{stageControl.set(hiding?{hidden:body.hidden}:{message:body.message.slice(0,200)});}
  catch{return {status:500,body:{error:'The stage message could not be changed.'}};}
  stageChanged();
  return done();
 }
 // The second version chosen in Settings goes with a verse from the phone, as it does in the studio. If it is slow or
 // fails, the verse goes alone: the wait is at most 2 s, and never more than the time the phone's lookup has left.
 async function withSecond(version,data,started){
  const key=settings.get().secondVersion,reference=data&&versesReference(data.verses);
  const wait=Math.min(SECOND_WAIT_MS,LOOKUP_LIMIT_MS-1000-(Date.now()-started));
  if(!key||key===version||!reference||wait<=0)return data;
  try{
   const second=await Promise.race([bible.passage(key,parseReference(reference)),new Promise((_,reject)=>setTimeout(()=>reject(new Error('slow')),wait))]);
   return {...data,second:{...aoDetails(key,second),translation:key}};
  }catch{return data;}
 }
 // An AO version carries the short label and the licence credit saved with its pin in the studio, so a verse from the
 // phone shows the same credit as one sent from the studio.
 function aoDetails(version,data){
  if(!data||!version.startsWith('ao:'))return data;
  const pin=(settings.get()?.pinnedVersions||[]).find(p=>p?.key===version);
  return {...data,label:pin?.label||version.slice(3),attribution:pin?.credit||'',source:{provider:'AO Bible API',bibleId:version.slice(3),fetchedAt:Date.now()}};
 }
 // Slow work happens here, before a command joins the line: the Bible text, a song, or the neighbouring verse when
 // Next, Previous or a verse step runs off the end of the verses on screen. decide() then only builds the screen.
 // The verse the phone had on its screen when "16" was typed there ({bookId,chapter,verse}), so a short reference means
 // that passage even if another one has come up since. Null means the phone showed no verse, so a book name is needed.
 // Only a phone page from before this was sent leaves it out; there it means the verse on screen now.
 function phoneContext(raw,live){
  if(raw===undefined)return live.slides[live.index]?.versePoint;
  if(raw===null)return null;
  const number=v=>Number.isInteger(v)&&v>0&&v<=200;
  if(!bibleBooks().some(b=>b.id===raw.bookId)||!number(raw.chapter)||!number(raw.verse))throw Object.assign(new Error('Add the book name, such as John 3:16.'),{status:400});
  return {bookId:raw.bookId,chapter:raw.chapter,verse:raw.verse};
 }
 // Which way a command steps: 1, -1, or 0 when it is not a step. Next and Previous go slide by slide; {action:'verse',
 // delta} goes verse by verse.
 function stepOf(body){return body.action==='next'?1:body.action==='previous'?-1:body.action==='verse'&&(body.delta===1||body.delta===-1)?body.delta:0;}
 async function prepare(body,started=Date.now()){
  const live=getState().live,slide=live.slides[live.index],waited=value=>({...value,screen:screenNow(live)});
  if(body.action==='bible'){
   const version=String(body.version||'');
   return waited({version,data:await withSecond(version,aoDetails(version,await bible.passage(version,phoneReference(body.reference,phoneContext(body.context,live)))),started)});
  }
  if(body.action==='song'){const {song,modified}=await readSong(String(body.songId||''));return waited({song,modified});}
  const delta=stepOf(body);
  if(delta){
   const edge=body.action==='verse'?verseIndex(live,delta)<0:delta>0?live.index>=live.slides.length-1:live.index===0,version=slideVersion(live,slide);
   if(edge&&slide?.versePoint&&version&&freshSince(live,body.base)){
    // No verse before Genesis 1:1 or after Revelation 22:21 (in this translation): the phone is told, not left guessing.
    const verse=aoDetails(version,await bible.adjacent(version,slide.versePoint,delta));
    return verse?{version,verse:await withSecond(version,verse,started)}:{endOfBible:true};
   }
  }
  return {};
 }
 // What the audience is reading: hidden or not, which slide, and every slide of the deck.
 const screenNow=live=>JSON.stringify([!!live.blank,!!(live.blank&&live.blankBlack),!!(!live.blank&&live.clearText),live.index,live.showId||'',live.sceneId||'',live.showTitle||'',live.slides.map(slideTag)]);
 // New content keeps the timer, lower third, graphics and standby graphic that are on air.
 function onAir(screen,live){return {...screen,timer:cleanTimer(live.timer),lowerThird:cleanLowerThird(live.lowerThird),graphics:live.graphics,standby:cleanStandby(live.standby),blankBlack:false,clearText:false};}
 // Whether the part the phone chose is still at that place in the song. Parts that share a name ("Verse", with no
 // number) but not their words cannot be told apart by it, so in an edited song those are chosen again.
 function sameSongPart(song,body,modified){
  const parts=songSlides(song,'phone').filter(s=>s.page===0),part=parts.find(s=>s.position===body.position);
  // The phone was given the name cut to 60 letters, or to 40 in a search result.
  if(!part||![60,40].some(n=>clip(part.section,n)===body.section))return false;
  const edited=body.modified!==undefined&&modified!==undefined&&Number(body.modified)!==Number(modified);
  return !edited||!parts.some(s=>s.section===part.section&&s.text!==part.text);
 }
 // Hiding a screen that is blacked out leaves it black. A late Hide must not swap the Blackout for the standby picture or
 // OBS scene; only Show screen, turning Blackout off, or new content ends it.
 const hidden=live=>({blank:true,blankBlack:!!(live.blank&&live.blankBlack)});
 const hides=body=>body.action==='blank'&&body.blank===true||body.action==='blackout'&&body.black===true||body.action==='clear-text'&&body.clear===true;
 // The next screen for a command, as {next}, or the answer that refuses it. Runs inside commitLive.
 /**
  * @param {WL.PhoneCommand} body
  * @param {WL.ServerState} state
  * @param {any} ready what prepare() found for a command that needs a lookup
  */
 function decide(body,state,ready){
  const live=state.live,now=Date.now();let next,remember=false;
  // Anything put on or taken off the screen while the text was loading wins, such as Hide or a send from the studio,
  // however short the wait. A timer change or a lit word leaves the same content on screen, so the send goes ahead.
  if(ready.screen!==undefined&&screenNow(live)!==ready.screen)return conflict('The screen changed while that was loading. Check it and send again.',live);
  // A send says which screen the phone saw at the tap. If other slides or a Hide have come since, the late send is
  // refused rather than put over them. Hiding the screen is never refused, whatever the phone saw.
  if(body.seen!==undefined&&!hides(body)&&!freshSince(live,body.seen))return conflict('The screen changed first, perhaps while the phone was reconnecting. Check it and send again.',live);
  if(body.action==='next'||body.action==='previous'||body.action==='verse'){
   const delta=stepOf(body);if(!delta)return {status:400,body:{error:'Choose the next or the previous verse.'}};
   // The phone sends the screen it saw, so a repeated or late tap never moves past a change made elsewhere. A timer or
   // lower third changed since does not count: the slides are the same.
   if(!freshSince(live,body.base))return conflict('The screen changed. Check it and tap again.',live);
   if(!live.slides.length)return conflict('Nothing is on screen yet.',live);
   if(ready.endOfBible)return conflict('You are at the '+(delta>0?'last':'first')+' verse in this translation.',live);
   const index=body.action==='verse'?verseIndex(live,delta):Math.max(0,Math.min(live.slides.length-1,live.index+delta));
   if(index<0&&!ready.verse)return conflict('There is no '+(delta>0?'next':'previous')+' verse to show.',live);
   if(ready.verse){
    next={...onAir(bibleScreen(live,ready.verse,ready.version,state.draft?.notes),live),blank:live.blank,blankBlack:!!(live.blank&&live.blankBlack),clearText:false};
    // Stepping out of a deck from the studio keeps a way back to it; stepping verse by verse does not add up.
    remember=!live.bibleVersion;
   }else next={...live,index,clearText:false};
  }else if(body.action==='goto'){
   if(!freshSince(live,body.base))return conflict('The screen changed. Check it and tap again.',live);
   if(!Number.isInteger(body.index)||!live.slides[body.index]||(body.slideId&&slideTag(live.slides[body.index])!==body.slideId))return conflict('That slide is no longer on screen.',live);
   next={...live,index:body.index,blank:false,blankBlack:false,clearText:false};
  }else if(body.action==='word'){
   if(Number(body.base)!==Number(live.updated||0))return conflict('The screen changed. Check it and tap again.',live);
   const word=typeof body.word==='string'?body.word.trim().slice(0,200):'';
   if(!word)return {status:400,body:{error:'Choose a word.'}};
   next=toggleWord(live,word);
  }else if(body.action==='clearWords'){
   if(Number(body.base)!==Number(live.updated||0))return conflict('The screen changed. Check it and tap again.',live);
   next=clearWords(live);
  }else if(body.action==='bible'){
   next=onAir(bibleScreen(live,ready.data,ready.version,state.draft?.notes),live);remember=true;
  }else if(body.action==='song'){
   if(!Number.isInteger(body.position)||body.position<0)return {status:400,body:{error:'Choose a part of the song.'}};
   let song=ready.song;
   // A song can have more than one arrangement (layout) saved in the studio; the phone may choose one of them.
   if(body.arrangement!==undefined){
    if(typeof body.arrangement!=='string'||!song.arrangements?.some(a=>a.id===body.arrangement))return {status:400,body:{error:'That arrangement is no longer in this song.'}};
    song={...song,arrangementId:body.arrangement};
   }
   if(body.section!==undefined&&!sameSongPart(song,body,ready.modified))return conflict('This song was edited. Open it again to pick the right part.',live);
   try{next=onAir(songScreen(live,song,body.position,typeof body.line==='string'?body.line.slice(0,300):''),live);}catch(err){return {status:err.status||400,body:{error:err.message}};}
   remember=true;
  }else if(body.action==='text'){
   const heading=typeof body.heading==='string'?body.heading.trim().slice(0,400):'',text=typeof body.body==='string'?body.body.trim().slice(0,5000):'';
   if(!heading&&!text)return {status:400,body:{error:'Type something to put on screen.'}};
   next=onAir(textScreen(live,heading,text),live);remember=true;
  }else if(body.action==='back'){
   if(!freshSince(live,body.base))return conflict('The screen changed. Check it and tap again.',live);
   const screen=screensBefore.at(-1);if(!screen)return conflict('There is no earlier screen to go back to.',live);
   next={...onAir(screen,live),blank:false};
  }else if(body.action==='blank'){
   if(typeof body.blank!=='boolean')return {status:400,body:{error:'Choose hide or show.'}};
   next={...live,...(body.blank?hidden(live):{blank:false,blankBlack:false}),clearText:false};
  }else if(body.action==='clear-text'){
   if(typeof body.clear!=='boolean')return {status:400,body:{error:'Choose clear words on or off.'}};
   if(live.blank||!live.slides.length)return conflict('The screen is hidden. Show the screen first.',live);
   next={...live,clearText:body.clear};
  }else if(body.action==='blackout'){
   if(typeof body.black!=='boolean')return {status:400,body:{error:'Choose blackout on or off.'}};
   if(body.black)next={...live,blank:true,blankBlack:true,clearText:false};
   else{const sb=cleanStandby(live.standby);next={...live,blank:!!(sb.assetId||sb.obsScene),blankBlack:false,clearText:false};}
  }else if(body.action==='standby'){
   if(typeof body.presetId!=='string')return {status:400,body:{error:'Choose a standby screen.'}};
   const presetId=body.presetId.trim();
   let standby=cleanStandby(null);
   if(presetId){
    const preset=(settings.get()?.standbyPresets||[]).find(p=>p.id===presetId);
    if(!preset)return {status:404,body:{error:'That standby screen is no longer saved.'}};
    standby=cleanStandby({id:preset.id,label:preset.name,assetId:preset.assetId,obsScene:preset.obsScene});
   }
   next={...live,standby,...(body.hideNow===true?hidden(live):{})};
  }else if(body.action==='timer'){
   if(!['start','pause','reset','show','hide'].includes(body.timer))return {status:400,body:{error:'Unknown timer action.'}};
   next={...live,timer:changeTimer(cleanTimer(live.timer),body.timer,now)};
  }else if(body.action==='timer-set'){
   const mode=['stopwatch','until'].includes(body.mode)?body.mode:'countdown';
   if(mode==='until'){
    // Count down to a time of day ("10:00"), on this computer's clock.
    const untilTime=String(body.until||'');
    if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(untilTime))return {status:400,body:{error:'Enter a time such as 10:00.'}};
    next={...live,timer:cleanTimer({...cleanTimer(live.timer),mode,untilTime,targetAt:nextOccurrence(untilTime,now)})};
   }else{
    const minutes=Number(body.minutes);
    if(!Number.isFinite(minutes)||minutes<1/60||minutes>1440)return {status:400,body:{error:'Enter from 1 second to 1,440 minutes.'}};
    next={...live,timer:changeTimer({...cleanTimer(live.timer),mode,durationMs:Math.round(minutes*60000)},'reset',now)};
   }
  }else if(body.action==='lower-third'){
   if(typeof body.visible!=='boolean')return {status:400,body:{error:'Choose on or off.'}};
   next={...live,lowerThird:cleanLowerThird({...live.lowerThird,visible:body.visible,autoHidden:false})};
  }else if(body.action==='graphics'){
   const element=body.element;
   if(!['logo','timer','background','card','ticker'].includes(element)||typeof body.visible!=='boolean')return {status:400,body:{error:'Unknown graphics action.'}};
   // A ticker from the phone keeps the look set on the laptop (speed, times, colour, where it shows) and starts now.
   const air=cleanGraphics(live.graphics),words=element==='card'&&body.visible?{title:String(body.title??''),subtitle:String(body.subtitle??'')}:element==='ticker'&&body.visible?{text:String(body.text??''),startedAt:now}:{};
   let graphics;try{graphics=cleanGraphics({...air,[element]:{...air[element],...words,visible:body.visible,savedId:''}});}catch(err){return {status:400,body:{error:err.message}};}
   if(body.visible&&!graphics[element].visible)return {status:400,body:{error:element==='card'?'Type a title or subtitle first.':element==='ticker'?'Type the words for the ticker first.':'Choose the image in the local studio first.'}};
   next={...live,graphics};
  }else if(body.action==='graphics-saved'){
   const item=(settings.get()?.savedGraphics||[]).find(g=>g.id===body.graphic);
   if(!item||typeof body.visible!=='boolean')return {status:404,body:{error:'That graphic is no longer saved.'}};
   try{next={...live,...switchSaved(item,live,body.visible,now)};}catch(err){return {status:400,body:{error:err.message}};}
  }else if(body.action==='send'){
   const show=state.library.shows.find(s=>s.id===body.showId),draft=show&&sceneDraft(show,String(body.sceneId||''));
   if(!draft)return {status:404,body:{error:'That show or scene is no longer there.'}};
   if(!deckFor(draft).some(s=>s.id===body.slideId))return {status:404,body:{error:'That slide is no longer in this scene.'}};
   const scene=show.scenes.find(s=>s.id===body.sceneId);
   next=onAir({...snapshot(draft,body.slideId),showId:show.id,showTitle:show.draft.title,sceneId:scene.id,sceneName:scene.name},live);remember=true;
  }else return {status:400,body:{error:'Unknown command.'}};
  next.updated=Math.max(now,Number(live.updated||0)+1);
  if(!validLive(next))return {status:500,body:{error:'The new screen was not valid, so nothing changed.'}};
  if(body.action==='back')screensBefore.pop();
  if(remember){screensBefore.push(live);if(screensBefore.length>MAX_BACK)screensBefore.shift();}
  return {next};
 }
 // A result as it is sent, with the outputs, stage message, Camera only and clock of now: a repeated command gets the
 // first result, and these may have changed since.
 const withNow=result=>result.body?.live?{...result,body:{...result.body,live:{...result.body.live,...outputsNow(),...sideNow(),serverNow:Date.now()}}}:result;
 // Saves still going on after their turn, so quitting can wait for them.
 const saves=new Set();
 function trackSave(turn){if(turn.saved){const save=turn.saved;saves.add(save);save.finally(()=>saves.delete(save));}return turn;}
 // Commands take their turn one at a time, at most MAX_QUEUE waiting. A repeated id returns the first result.
 function command(session,body){
  if(typeof body?.id!=='string'||!/^[A-Za-z0-9_-]{8,64}$/.test(body.id))return Promise.resolve({status:400,body:{error:'Missing command id.'}});
  const key=session.key+':'+body.id,seen=commands.get(key);if(seen)return seen.then(withNow);
  if(queued>=MAX_QUEUE&&!URGENT.has(body.action))return Promise.resolve({status:429,body:{error:'Too many commands at once. Wait a moment.'}});
  queued++;
  // A lookup finishes before the command joins the line, so a slow online Bible never holds up Next or Hide.
  const started=Date.now(),signedIn=generation,stillSignedIn=()=>generation===signedIn&&sessions.has(session.key);
  const failed={status:500,body:{error:'The command failed. Nothing changed.'}};
  const run=prepare(body,started).then(ready=>{
   // The phone has given up by now, so a late verse must not appear on screen out of nowhere.
   if(Date.now()-started>LOOKUP_LIMIT_MS)return {finish:()=>({status:504,body:{error:'That took too long, so nothing changed.'}})};
   // A phone signed out while its verse was loading has no say any more.
   const turn=queue.then(()=>execute(body,ready,stillSignedIn)).then(trackSave).catch(()=>({finish:()=>failed}));
   queue=turn;return turn;
  }).catch(err=>({finish:()=>({status:err.status||400,body:{error:err.message||'That did not work.'}})})).then(turn=>{
   // Out of the line now, though its save may still be going on.
   queued--;return turn.finish();
  }).catch(()=>failed).then(result=>{
   // A failed save or lookup may be retried with the same id.
   if(result.status>=500)commands.delete(key);
   return result;
  });
  commands.set(key,run);return run.then(withNow);
 }

 // ---- Remote server (LAN) ----
 const fileCache=new Map();
 async function loadStatic(name){
  const filePath=path.join(root,'dist',name);
  const now=Date.now(),cached=fileCache.get(name);
  if(cached&&now-cached.checkedAt<2000)return cached;
  const info=await stat(filePath),stamp=info.mtimeMs+':'+info.size;
  if(cached&&cached.stamp===stamp){cached.checkedAt=now;return cached;}
  const raw=await readFile(filePath);
  const entry={stamp,checkedAt:now,etag:'"'+stamp+'"',raw,gz:null,br:null};
  fileCache.set(name,entry);return entry;
 }
 async function serveFile(req,res,name,type,method){
  try{
   const entry=await loadStatic(name);
   const csp="default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
   const common={'Content-Type':type,...baseHeaders,'Cache-Control':'no-cache','ETag':entry.etag,'Vary':'Accept-Encoding','Content-Security-Policy':csp};
   if(req.headers['if-none-match']===entry.etag){res.writeHead(304,common);res.end();return;}
   // WOFF2 is already compressed, so fonts go out as they are.
   const enc=type==='font/woff2'?'':String(req.headers['accept-encoding']||'');
   const [body,encoding]=enc.includes('br')?[entry.br||=brotliCompressSync(entry.raw,{params:{[zc.BROTLI_PARAM_QUALITY]:5}}),'br']:enc.includes('gzip')?[entry.gz||=gzipSync(entry.raw,{level:6}),'gzip']:[entry.raw,''];
   res.writeHead(200,{...common,'Content-Length':body.length,...(encoding?{'Content-Encoding':encoding}:{})});res.end(method==='HEAD'?undefined:body);
  }catch{send(res,404,{error:'Not found'});}
 }
 const files={'/remote':['remote.html','text/html; charset=utf-8'],'/remote.mjs':['remote.mjs','text/javascript; charset=utf-8'],'/remote.css':['remote.css','text/css; charset=utf-8'],
  // The stage display for a tablet facing the singers or the preacher. It reads only, after the same sign-in.
  '/remote/stage':['stage.html','text/html; charset=utf-8'],'/remote/stage.css':['stage.css','text/css; charset=utf-8'],'/remote/stage-page.mjs':['stage-page.mjs','text/javascript; charset=utf-8'],
  '/remote/timer.mjs':['timer.mjs','text/javascript; charset=utf-8'],'/remote/fit.mjs':['fit.mjs','text/javascript; charset=utf-8'],'/remote/phonetic.mjs':['phonetic.mjs','text/javascript; charset=utf-8']};
 // Pages link fonts.css relatively: /remote asks for /fonts.css, and /remote/stage for /remote/fonts.css.
 for(const base of ['/','/remote/']){
  files[base+'fonts.css']=['fonts.css','text/css; charset=utf-8'];
  for(const name of FONT_FILES)files[base+name]=[name,'font/woff2'];
 }
 let cachedLan=[],cachedLanAt=0;
 function ownLanAddresses(){
  const now=Date.now();
  if(now-cachedLanAt>10000){cachedLan=lanAddresses().map(a=>a.address);cachedLanAt=now;}
  return cachedLan;
 }
 // Shows or drafts saved in the studio: phones hear a small named event and reload their Shows list. It carries no
 // show data, only a counter, and it is sent only for saves, never for a change to the screen.
 let showsVersion=0;
 function showsChanged(){
  showsVersion++;
  if(!streams.size)return;
  const message='event: shows\ndata: '+JSON.stringify({showsVersion})+'\n\n';
  for(const s of streams)writeTo(streams,s,message);
 }
 function settingsChanged(){for(const s of streams)writeTo(streams,s,'event: settings\ndata: 1\n\n');}
 async function handle(req,res){
  const own=bind==='127.0.0.1'?[]:ownLanAddresses(),local=String(req.socket.localAddress||'').replace(/^::ffff:/,'');
  if(!hostAllowed(req.headers.host,port,own)||!(local==='127.0.0.1'||own.includes(local))){send(res,403,{error:'Use the address shown in Wordlight.'});return;}
  let url;try{url=new URL(req.url,'http://'+req.headers.host);}catch{send(res,400,{error:'Invalid URL'});return;}
  const p=url.pathname;
  if((req.method==='GET'||req.method==='HEAD')&&files[p]){await serveFile(req,res,...files[p],req.method);return;}
  if(req.method==='GET'&&(p==='/'||p==='/remote/')){res.writeHead(302,{Location:'/remote',...baseHeaders});res.end();return;}
  if(!p.startsWith('/remote/api/')){send(res,404,{error:'Not found'});return;}
  const ip=String(req.socket.remoteAddress||'');
  if(p==='/remote/api/login'){
   const problem=mutationProblem(req);if(problem){send(res,problem[0],{error:problem[1]});return;}
   const wait=limiter.blocked(ip);if(wait){send(res,429,{error:'Too many wrong passwords. Try again in '+Math.ceil(wait/60000)+' min.'},{'Retry-After':String(Math.ceil(wait/1000))});return;}
   if(checking>=2){send(res,429,{error:'Busy. Try again in a moment.'});return;}
   let body;try{body=await readBody(req);}catch(err){send(res,err.status,{error:err.message});return;}
   // Checked again now the body has arrived: many slow requests can pass the check above together. Nothing awaits between
   // this check and taking the slot, so at most two passwords are worked on at once.
   const waited=limiter.blocked(ip);if(waited){send(res,429,{error:'Too many wrong passwords. Try again in '+Math.ceil(waited/60000)+' min.'},{'Retry-After':String(Math.ceil(waited/1000))});return;}
   if(checking>=2){send(res,429,{error:'Busy. Try again in a moment.'});return;}
   const stored=config.password,started=generation;
   checking++;let ok=false;try{ok=!!stored&&await checkPassword(body?.password,stored);}catch{}finally{checking--;}
   if(!ok){limiter.fail(ip);send(res,401,{error:'Wrong password.'});return;}
   // The password may have changed, or the remote been turned off, while this one was being checked.
   if(started!==generation||config.password!==stored||!server){send(res,401,{error:'The password changed. Try again.'});return;}
   limiter.succeed(ip);
   const token=newSession(req);
   send(res,200,{ok:true},{'Set-Cookie':cookieFor(token,SESSION_MS/1000)});return;
  }
  const session=sessionFor(req,res);
  if(!session){send(res,401,{error:'Sign in first.'});return;}
  if(p==='/remote/api/logout'){
   const problem=mutationProblem(req);if(problem){send(res,problem[0],{error:problem[1]});return;}
   sessions.delete(session.key);saveSessions();for(const set of [streams,stageStreams])for(const s of set)if(s.key===session.key){s.res.end();set.delete(s);}
   send(res,200,{ok:true},{'Set-Cookie':cookieFor('',0)});return;
  }
  if(p==='/remote/api/command'){
   const problem=mutationProblem(req);if(problem){send(res,problem[0],{error:problem[1]});return;}
   let body;try{body=await readBody(req,8000);}catch(err){send(res,err.status,{error:err.message});return;}
   const result=await command(session,body);send(res,result.status,result.body);return;
  }
  const phoneSettings=cur=>{const s=cur&&typeof cur==='object'?cur:{};return {...s,standbyPresets:Array.isArray(s.standbyPresets)?s.standbyPresets.map(x=>({id:x.id,name:x.name})):[],savedGraphics:(s.savedGraphics||[]).map(x=>({id:x.id,name:x.name}))};};
  if(p==='/remote/api/settings'&&req.method==='POST'){
   const problem=mutationProblem(req);if(problem){send(res,problem[0],{error:problem[1]});return;}
   let body;try{body=await readBody(req,2000);}catch(err){send(res,err.status,{error:err.message});return;}
   const allowed=Object.fromEntries(Object.entries(body&&typeof body==='object'?body:{}).filter(([key])=>PHONE_SETTINGS.includes(key)));
   try{send(res,200,phoneSettings(await settings.change(allowed)));}catch{send(res,500,{error:'The settings could not be saved.'});}return;
  }
  if(req.method!=='GET'){send(res,405,{error:'Method not allowed.'});return;}
  if(p==='/remote/api/settings'){send(res,200,phoneSettings(settings.get()));return;}
  const state=getState();
  if(p==='/remote/api/live'){send(res,200,summary(state.live));return;}
  if(p==='/remote/api/shows'){send(res,200,showList(state.library));return;}
  if(p==='/remote/api/slides'){
   const show=state.library.shows.find(s=>s.id===url.searchParams.get('show')),sceneId=url.searchParams.get('scene')||show?.activeSceneId,draft=show&&sceneDraft(show,sceneId);
   if(!draft){send(res,404,{error:'That show or scene is no longer there.'});return;}
   const deck=deckFor(draft),offset=Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0));
   send(res,200,{showId:show.id,sceneId,total:deck.length,offset,slides:deck.slice(offset,offset+PAGE).map(s=>({id:s.id,title:clip(plainTitle(s),80),text:clip(plainText(s),120)}))});return;
  }
  // Every slide of the deck on screen, including a deck the hosted studio sent.
  if(p==='/remote/api/screen'){
   const offset=Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0)),slides=state.live.slides;
   send(res,200,{total:slides.length,offset,slides:slides.slice(offset,offset+PAGE).map(s=>({id:slideTag(s),title:clip(plainTitle(s),80),text:clip(plainText(s),120)}))});return;
  }
  if(p==='/remote/api/bible/books'){send(res,200,{books:bibleBooks()});return;}
  try{
   // Versions pinned in the studio come first, as in the studio's Bible panel.
   if(p==='/remote/api/bible/versions'){send(res,200,{versions:await bible.versions(settings.get()?.pinnedVersions||[])});return;}
   if(p==='/remote/api/bible/search'){
    const found=await bible.search(String(url.searchParams.get('q')||'').slice(0,200));
    send(res,200,{searched:found.searched,results:found.results.slice(0,12).map(r=>({reference:r.reference,translation:r.translation,text:clip(r.text,200),exact:r.exact}))});return;
   }
   if(p==='/remote/api/bible/look'){
    // context is the verse on the phone's screen, as JHN.3.16, or empty when it shows no verse.
    const sent=url.searchParams.get('context'),[bookId,chapter,verse]=(sent||'').split('.'),context=sent===null?undefined:sent?{bookId,chapter:Number(chapter),verse:Number(verse)}:null;
    const version=url.searchParams.get('version')||'',found=phoneReference(url.searchParams.get('q'),phoneContext(context,state.live)),data=await bible.passage(version,found);
    send(res,200,{reference:found.reference,version:version.replace(/^ao:/,'').toUpperCase(),total:data.verses.length,verses:data.verses.slice(0,20).map(v=>({chapter:v.chapter,verse:v.verse,text:clip(v.text,300)}))});return;
   }
   if(p==='/remote/api/songs'){
    const found=await findSongs(String(url.searchParams.get('q')||'').slice(0,100),Math.max(0,Math.floor(Number(url.searchParams.get('offset'))||0)),url.searchParams.get('catalog')!=='0');
    send(res,200,{total:found.total,offset:found.offset,...(found.catalog?{catalog:true}:{}),...(found.catalogPending?{catalogPending:true}:{}),...(found.catalogError?{catalogError:clip(found.catalogError,200)}:{}),songs:found.items.map(s=>({id:s.id,name:clip(s.name,100),category:clip(s.artist||s.category,60),status:s.status||'',
     ...(s.source==='catalog'?{source:'catalog'}:{}),
     ...(s.match?{match:s.match}:{}),
     // A catalog names the part that matched without its words, so Send still opens that part.
     ...(Number.isInteger(s.position)&&s.position>=0?{position:s.position}:{}),...(s.section?{section:clip(s.section,40)}:{}),
     ...(s.line?{line:clip(s.line,90),fullLine:clip(s.line,300),...(s.nextLine?{nextLine:clip(s.nextLine,90)}:{})}:{}),
     ...(s.preview?{preview:songPreview(s.preview)}:{})}))});return;
   }
   if(p==='/remote/api/song'){
    const {song:saved,modified}=await readSong(url.searchParams.get('id')||''),arrangement=url.searchParams.get('arrangement');
    if(arrangement!==null&&!saved.arrangements?.some(a=>a.id===arrangement)){send(res,400,{error:'That arrangement is no longer in this song.'});return;}
    const song=arrangement===null?saved:{...saved,arrangementId:arrangement},list=song.arrangements||[];
    // The first two lines of each part, so the operator can tell the parts apart before sending one.
    const firstLines=text=>String(text||'').split('\n').slice(0,2).join('\n');
    send(res,200,{title:clip(song.title,100),...(modified!==undefined?{modified}:{}),parts:songSlides(song,'phone').filter(s=>s.page===0).map(s=>({position:s.position,section:clip(s.section,60),text:clip(firstLines(s.text),140)})),
     ...(list.length>1?{arrangements:list.slice(0,20).map(a=>({id:clip(a.id,100),name:clip(a.name,80)})),activeArrangement:song.arrangementId||list[0].id}:{})});return;
   }
  }catch(err){send(res,err.status||400,{error:err.message||'That did not work.'});return;}
  if(p==='/remote/api/stage'){
   replaceOwnStream(stageStreams,session.key);
   if(streams.size+stageStreams.size>=MAX_STREAMS){send(res,503,{error:'Too many phones and stage screens are connected.'});return;}
   res.writeHead(200,{'Content-Type':'text/event-stream',...baseHeaders,'Cache-Control':'no-cache','Connection':'keep-alive'});
   req.socket.setKeepAlive?.(true,15000);
   res.write('retry: 3000\n\ndata: '+JSON.stringify(stage())+'\n\n');
   const stream={res,key:session.key,generation};stageStreams.add(stream);
   onStageConnect?.();
   const heartbeat=stream.heartbeat=setInterval(()=>keepAlive(stageStreams,stream),heartbeatMs);
   req.on('close',()=>{clearInterval(heartbeat);stageStreams.delete(stream);});return;
  }
  if(p==='/remote/api/events'){
   replaceOwnStream(streams,session.key);
   if(streams.size+stageStreams.size>=MAX_STREAMS){send(res,503,{error:'Too many phones are connected.'});return;}
   res.writeHead(200,{'Content-Type':'text/event-stream',...baseHeaders,'Cache-Control':'no-cache','Connection':'keep-alive'});
   // TCP keepalive notices a phone that vanished from the network (Wi-Fi dropped, screen locked) sooner.
   req.socket.setKeepAlive?.(true,15000);
   const snap=summary(state.live);
   res.write('retry: 3000\n\ndata: '+JSON.stringify(snap)+'\n\n');
   const stream={res,key:session.key,generation,outputsRev:snap.outputsRev};streams.add(stream);
   // The keepalive also ends the stream once its session has expired or been revoked.
   // It is sent as a named event so the page can tell a quiet stream from a dead one.
   const heartbeat=stream.heartbeat=setInterval(()=>keepAlive(streams,stream),heartbeatMs);
   req.on('close',()=>{clearInterval(heartbeat);streams.delete(stream);});return;
  }
  send(res,404,{error:'Not found'});
 }

 function start(){
  if(server||!config.enabled||!config.password)return Promise.resolve();
  error='';
  return new Promise((/** @type {(value?:any)=>void} */resolve)=>{
   const s=http.createServer((req,res)=>{
    // A phone that goes away in the middle of an answer is an everyday event, not an error.
    req.on('error',()=>{});res.on('error',()=>{});
    handle(req,res).catch(()=>{if(!res.headersSent)send(res,500,{error:'The remote hit an error. Try again.'});else res.end();});});
   s.on('clientError',(/** @type {WL.CodedError} */err,socket)=>{if(socket.writable&&err.code!=='ECONNRESET')socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');else socket.destroy();});
   s.on('error',(/** @type {WL.CodedError} */err)=>{error=err.code==='EADDRINUSE'?'Port '+port+' is already in use, so the phone remote could not start.':'The phone remote could not start: '+err.message;if(server===s)server=null;resolve();});
   s.listen(port,bind,()=>{server=s;console.log('Phone remote is on, port '+port+'.');resolve();});
  });
 }
 // Wordlight quitting or restarting: phones keep their sign-in, so a restart in a service does not ask for the password.
 // A command still waiting at that moment is dropped (the generation moves on), as it is when a phone is signed out.
 function close(){
  generation++;for(const s of [...streams,...stageStreams])s.res.end();streams.clear();stageStreams.clear();
  if(!server)return Promise.resolve();
  const s=server;server=null;
  return new Promise((/** @type {(value?:any)=>void} */resolve)=>{s.close(()=>resolve());s.closeAllConnections?.();});
 }
 // Turning the remote off signs every phone out as well.
 function stop(){revokeAll();return close();}

 // ---- Loopback-only settings, called from the main companion's /api/remote/* routes ----
 function status(){
  const urls=bind==='127.0.0.1'?[{name:'This computer',address:'127.0.0.1'}]:lanAddresses();
  const connected=new Set([...streams,...stageStreams].map(s=>s.key));
  // Each signed-in phone, most recently used first. The id is the start of the session's hash, enough to sign it out.
  const signedIn=[...sessions].filter(([,s])=>s.expires>Date.now()).sort((a,b)=>(b[1].lastSeen||0)-(a[1].lastSeen||0)).map(([key,s])=>({id:key.slice(0,16),device:s.device||'Phone or tablet',address:s.address||'',signedInAt:s.signedInAt||0,lastSeen:s.lastSeen||0,connected:connected.has(key)}));
  return {enabled:config.enabled,hasPassword:!!config.password,running:!!server,port,error:configProblem||error,phones:streams.size,signedIn,urls:urls.map(a=>({name:a.name,url:'http://'+a.address+':'+port+'/remote'}))};
 }
 async function handleAdmin(req,res,url){
  await loaded;
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){send(res,403,{error:'Phone remote settings are only available in the local studio.'});return;}
  if(url.pathname==='/api/remote/status'&&req.method==='GET'){send(res,200,status());return;}
  if(req.method!=='POST'){send(res,405,{error:'Method not allowed.'});return;}
  if(!String(req.headers['content-type']||'').startsWith('application/json')){send(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readBody(req);}catch(err){send(res,err.status,{error:err.message});return;}
  try{
   if(url.pathname==='/api/remote/password'){
    const problem=passwordProblem(body?.password);if(problem){send(res,400,{error:problem});return;}
    await saveConfig({...config,password:await hashPassword(body.password)});
    revokeAll();await updateConfigCopy();send(res,200,status());return;
   }
   if(url.pathname==='/api/remote/enabled'){
    if(typeof body?.enabled!=='boolean'){send(res,400,{error:'Choose on or off.'});return;}
    if(body.enabled&&!config.password){send(res,409,{error:'Set a password first.'});return;}
    await saveConfig({...config,enabled:body.enabled});
    if(body.enabled)await start();else await stop();
    await updateConfigCopy();
    send(res,200,status());return;
   }
   if(url.pathname==='/api/remote/signout'){
    // {id} signs out one phone; no id signs out every phone.
    if(body?.id!==undefined){if(!/^[a-f0-9]{16}$/.test(String(body.id))){send(res,400,{error:'Unknown phone.'});return;}signOutOne(String(body.id));}else revokeAll();
    send(res,200,status());return;
   }
  }catch{send(res,500,{error:'The phone remote settings could not be saved.'});return;}
  send(res,404,{error:'Not found'});
 }
 // Every stage screen gets the new stage state; one that stopped reading is closed and reconnects.
 function stageScreensChanged(){
  if(!stageStreams.size)return;
  const message='data: '+JSON.stringify(stage())+'\n\n';
  for(const s of stageStreams)writeTo(stageStreams,s,message);
 }
 // A new stage message also reaches the phones, so the message box on each phone shows what the stage shows.
 function stageChanged(){
  stageScreensChanged();
  if(stageControl)phonesChanged(getState()?.live);
 }
 // An output page opened or closed. Phones hear of it only when the counts they show are different, so a studio tab
 // opening sends nothing. The revision is compared for each phone: one that connected or got a new screen since the change
 // already has the counts, so only the phones still behind are sent them.
 function outputsChanged(){
  outputsNow();
  const behind=[...streams].filter(s=>s.outputsRev!==outputsRev);
  if(behind.length)sendLive(getState()?.live,behind);
 }
 function liveChanged(live){
  stageScreensChanged();
  phonesChanged(live);
 }
 function phonesChanged(live){
  if(streams.size)sendLive(live,streams);
 }
 function sendLive(live,targets){
  const snap=summary(live),message='data: '+JSON.stringify(snap)+'\n\n';
  for(const s of targets)if(writeTo(streams,s,message))s.outputsRev=snap.outputsRev;
 }
 return {
  async start(){await loaded;await start();},
  handleAdmin,liveChanged,stageChanged,stageScreensChanged,showsChanged,settingsChanged,outputsChanged,close,
  stageScreens:()=>stageStreams.size,
  // Settles when every command already queued has finished and its screen is saved (used when Wordlight quits).
  idle:async()=>{await queue.catch(()=>{});await Promise.all([...saves,sessionSaves]);}
 };
}
