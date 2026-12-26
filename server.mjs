import http from 'node:http';
import {brotliCompressSync,gzip,gzipSync,constants as zlibConstants} from 'node:zlib';
import {promisify} from 'node:util';
import {readFile,writeFile,mkdir,rename,copyFile,readdir,unlink,stat,rm,open} from 'node:fs/promises';
import os from 'node:os';
import {freeShowToSong,searchSongs,foldText,cleanSong,songToText,asksCatalog,settings,applySettings,cleanSettings} from './dist/songs.mjs';
import {createSongStore,nativeId} from './song-store.mjs';
import {createSongSearch} from './song-search-worker.mjs';
import {createHash} from 'node:crypto';
import {cleanGraphics,GRAPHICS_KINDS,tickerShowing} from './dist/graphics.mjs';
import {settleTimer} from './dist/timer.mjs';
import {cleanLowerThird} from './dist/lowerthird.mjs';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawn} from 'node:child_process';
import {DEFAULT,cleanDraft,snapshot,validLive,applyLiveOp,diffLiveOp,cleanStandby,noteLive,freshSince,liveOpParts,lateHide,sameDeck} from './dist/core.mjs';
import {cleanLibrary,activeShow,backgroundAssetIds} from './dist/library.mjs';
import {createApiBible} from './apibible.mjs';
import {createSongCatalog,catalogId} from './song-catalog.mjs';
import {createBibleLibrary} from './bibles.mjs';
import {createBibleSearch} from './bible-search.mjs';
import {createListener} from './listen.mjs';
import {readNotices,addNotice,dismissNotice} from './notices.mjs';
import {readEasyWorship} from './easyworship.mjs';
import {createRemote,FONT_FILES} from './remote-server.mjs';
import {createBibleLookup,wordsOnLive,slideVersion} from './remote-content.mjs';
import {createProjector} from './projector.mjs';
import {stageState,cleanStageMessage} from './dist/stage.mjs';
import {createUpdater} from './updates.mjs';
import {createObsWs} from './obs-ws.mjs';
import {buildDiagnostics,listBackups,readBackupForRestore} from './diagnostics.mjs';
import {createServiceLog} from './service-log.mjs';
const root=path.dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.WORDLIGHT_PORT)||18765;
const dataDir=process.env.WORDLIGHT_DATA_DIR||path.join(root,'.wordlight-data');
const APP_VERSION=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version||'0';
// A packaged build carries build.json (version and commit); a source checkout reports 'dev'.
// WORDLIGHT_PREVIEW=1 marks a review copy so the studio can label itself; normal starts are not marked.
const APP_PREVIEW=process.env.WORDLIGHT_PREVIEW==='1';
const APP_BUILD=await readFile(path.join(root,'build.json'),'utf8').then(t=>String(JSON.parse(t).build||'dev')).catch(()=>'dev');
const initialLibrary=cleanLibrary(null,DEFAULT);initialLibrary.shows.forEach(s=>s.updated=0);initialLibrary.savedAt=0;
let state={app:'wordlight',library:initialLibrary,draft:activeShow(initialLibrary).draft,live:{...snapshot(DEFAULT),slides:[],index:0,blank:true}};
// A new install starts with nothing on screen (not a hidden sample verse), so the studio says "Nothing sent yet".
let liveFromDisk=false;
function loadSaved(saved){if(saved.library||saved.draft){state.library=cleanLibrary(saved.library,saved.draft);state.draft=activeShow(state.library).draft;}if(validLive(saved.live)){liveFromDisk=true;state.live=saved.live;try{state.live.graphics=cleanGraphics(saved.live.graphics);}catch(err){console.error('Saved graphics settings were not valid and were reset: '+err.message);state.live.graphics=cleanGraphics();}state.live.standby=cleanStandby(saved.live.standby);state.live.blankBlack=!!(saved.live.blank&&saved.live.blankBlack);state.live.clearText=!!(!saved.live.blank&&saved.live.clearText);}}
// Windows can refuse a read or rename for a moment while another program (OneDrive, antivirus, an indexer) holds
// the file. This tries again a few times over about 1.5 s before giving up.
async function retryBusy(work){
 for(let attempt=0;;attempt++){
  try{return await work();}
  catch(err){if(attempt>=4||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;await new Promise(r=>setTimeout(r,150*(attempt+1)));}
 }
}
// When a backup in backups/ was made, in local time (its name, session-2026-11-16T10-23-45-123Z.json, is in UTC).
const backupTime=name=>{const m=/^session-(\d{4}-\d\d-\d\d)T(\d\d)-(\d\d)-(\d\d)/.exec(name);return m?new Date(m[1]+'T'+m[2]+':'+m[3]+':'+m[4]+'Z').toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}):name;};
// A damaged session.json is kept under a new name and the newest readable backup is loaded instead,
// so a bad write never silently starts the companion with an empty library. A missing or unreadable session.json
// also falls back to the newest backup, if there is one.
{
 const file=path.join(dataDir,'session.json');let text=null,readError=null,damaged=false;
 try{text=await retryBusy(()=>readFile(file,'utf8'));}catch(err){readError=err;}
 if(text!==null){try{loadSaved(JSON.parse(text));}catch{damaged=true;}}
 if(damaged){
  const kept=path.join(dataDir,'session-damaged-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json');
  await rename(file,kept).catch(()=>{});console.error('session.json could not be read. It was kept as '+path.basename(kept)+'.');
  await addNotice(dataDir,{kind:'recovery',level:'warning',text:'Your saved shows could not be read when Wordlight started, so the damaged file was kept as '+path.basename(kept)+'. Check your shows.'}).catch(()=>{});
 }
 if(damaged||readError){
  const dir=path.join(dataDir,'backups');let names=[];try{names=(await readdir(dir)).filter(f=>/^session-.*\.json$/.test(f)).sort().reverse();}catch{}
  // A first start has no session.json and no backups: nothing to report.
  if(readError&&names.length)console.error(readError.code==='ENOENT'?'session.json is missing.':'session.json could not be read ('+(readError.code||readError.message)+').');
  for(const name of names){
   try{loadSaved(JSON.parse(await readFile(path.join(dir,name),'utf8')));}catch{continue;}
   // An unreadable (not missing) session.json is left in place: the next save keeps a copy in backups/ first.
   console.error('Loaded the backup '+name+'.');
   await addNotice(dataDir,{kind:'recovery',level:'warning',text:'Wordlight opened your shows from the backup made '+backupTime(name)+'. Changes made after that may be missing.'}).catch(()=>{});
   if(damaged||readError?.code==='ENOENT')await copyFile(path.join(dir,name),file).catch(()=>{});break;
  }
 }
}
// The screen saved on its own after the last library save, if it is newer than the one in session.json (or session.json
// had none: the starting blank screen is stamped with the time Wordlight started, so it is not compared).
try{const saved=JSON.parse(await retryBusy(()=>readFile(path.join(dataDir,'live.json'),'utf8')));if(validLive(saved?.live)&&(!liveFromDisk||Number(saved.live.updated)>Number(state.live.updated||0)))loadSaved({live:saved.live});}catch{}
// Pairing for the hosted studio bridge. The code lives only in this data folder and is shown in the local studio.
// The bridge accepts live screen state, never shows, and only from the configured hosted origins.
// The web-studio bridge is off unless WORDLIGHT_BRIDGE_ORIGINS names the https site allowed to send screens.
const bridgeOrigins=new Set((process.env.WORDLIGHT_BRIDGE_ORIGINS||'').split(',').map(o=>o.trim()).filter(o=>/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(o)));
const newCode=()=>randomBytes(9).toString('base64url').toUpperCase().replace(/[^A-Z0-9]/g,'X').match(/.{4}/g).join('-');
let bridge=null;
try{const saved=JSON.parse(await retryBusy(()=>readFile(path.join(dataDir,'bridge.json'),'utf8')));if(/^[A-Z0-9]{4}(-[A-Z0-9]{4}){2}$/.test(saved.code))bridge=saved;}catch{}
// bridge.json is written only when there is a new code, through a temporary file, so a crash or power cut while
// writing it cannot lose the code a web studio is paired with.
async function saveBridge(next){await mkdir(dataDir,{recursive:true});await writeAtomic(path.join(dataDir,'bridge.json'),JSON.stringify(next));}
if(!bridge){bridge={code:newCode()};await saveBridge(bridge).catch(()=>{});}
const sameCode=value=>{const a=Buffer.from(String(value||'')),b=Buffer.from(bridge.code);return a.length===b.length&&timingSafeEqual(a,b);};
// Output pages that currently hold the live event stream open, by view. This counts connections to the
// companion only; it cannot tell whether OBS or a TV is actually showing them.
const viewers={output:0,lower:0,graphics:0,studio:0,projector:0,window:0};
const clients=new Set(),deltaClients=new Set(),studioClients=new Set();
let viewerTimer=null;
function scheduleViewersPush(){
 if(viewerTimer)return;
 viewerTimer=setTimeout(()=>{
  viewerTimer=null;remote.outputsChanged?.();
  if(!studioClients.size)return;
  const message='data: '+JSON.stringify({viewers:{...viewers}})+'\n\n';
  for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);
 },40);
 viewerTimer.unref?.();
}
let writes=Promise.resolve();
// Before replacing session.json, keep a copy at most every 10 minutes in backups/. Kept: the newest 20, and the newest
// of each of the last 14 days, so a show deleted on Sunday and missed until Wednesday can still be found.
// force skips the 10-minute wait: a restore always keeps the shows it is about to replace.
let lastBackup=0;
async function backup(force=false){
 if(!force&&Date.now()-lastBackup<600000)return;
 const dir=path.join(dataDir,'backups');await mkdir(dir,{recursive:true});
 // No session.json yet (first save): nothing to keep, and the next save tries again. On a forced safety backup
 // before restore, surface real disk/permission errors so the restore stops instead of overwriting without a backup.
 try{await copyFile(path.join(dataDir,'session.json'),path.join(dir,'session-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json'));}catch(err){if(force&&err.code!=='ENOENT')throw err;return;}
 lastBackup=Date.now();
 const names=(await readdir(dir)).filter(f=>/^session-.*\.json$/.test(f)).sort(),keep=new Set(names.slice(-20)),days=new Set();
 for(const name of [...names].reverse()){const day=name.slice(8,18);if(days.size<14&&!days.has(day)){days.add(day);keep.add(name);}}
 for(const f of names)if(!keep.has(f))await unlink(path.join(dir,f)).catch(()=>{});
}
// Changes to the session (studio saves, sends from the web studio and the phone remote) run one at a time, so each
// starts from the last saved state and a failed save can simply put the previous state back.
let stateQueue=Promise.resolve();
// The newest screen the paired web studio has been given or has sent, so its Sends can be checked against it. A screen
// brought back from the last run may be a Hide the web studio never saw, so it counts as unseen until the web studio has
// read it. The new hidden screen of a first start counts as seen, so its first Send is taken.
let bridgeSaw=liveFromDisk?-1:Number(state.live.updated||0);
// The id of the last library save, so a tab whose answer was lost can tell that save was its own.
let lastWriteId='';
const inStateQueue=task=>{const run=stateQueue.then(task,task);stateQueue=run.catch(()=>{});return run;};
// A screen change (the next slide, a verse from the phone) saves only the screen, in live.json, so it never rewrites
// every show. Library saves still write the whole session to session.json. At start the newer screen of the two wins.
function persistLive(){const json=JSON.stringify({live:state.live});writes=writes.catch(()=>{}).then(async()=>{await mkdir(dataDir,{recursive:true});const tmp=path.join(dataDir,'live.tmp');await writeFile(tmp,json,'utf8');await retryBusy(()=>rename(tmp,path.join(dataDir,'live.json')));});return writes;}
function persist(){const json=JSON.stringify(state);writes=writes.catch(()=>{}).then(async()=>{await mkdir(dataDir,{recursive:true});await backup().catch(()=>{});const tmp=path.join(dataDir,'session.tmp');await writeFile(tmp,json,'utf8');await retryBusy(()=>rename(tmp,path.join(dataDir,'session.json')));});return writes;}
function json(res,code,data,extra={}){res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra});res.end(JSON.stringify(data));}
// Async gzip (off the main thread) for JSON from 4 KB to 16 MB: a big show library goes to the second laptop over its
// tunnel at about a twentieth of the size. Larger exports are sent as they are.
const gzipAsync=promisify(gzip);
function pickEncoding(req){const ae=String(req?.headers?.['accept-encoding']||'');if(/\bbr\b/i.test(ae))return 'br';if(/\bgzip\b/i.test(ae))return 'gzip';return '';}
function mergeVary(extra,token){if(!extra?.Vary)return token;const parts=String(extra.Vary).split(',').map(s=>s.trim()).filter(Boolean);if(!parts.some(p=>p.toLowerCase()===token.toLowerCase()))parts.push(token);return parts.join(', ');}
async function jsonFor(req,res,code,data,extra={}){
 const raw=Buffer.from(JSON.stringify(data));
 const wantsGzip=raw.length>=4096&&raw.length<=16_777_216&&/\bgzip\b/i.test(String(req?.headers?.['accept-encoding']||''));
 if(wantsGzip){
  const body=await gzipAsync(raw,{level:4});
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra,'Content-Encoding':'gzip','Content-Length':body.length,'Vary':mergeVary(extra,'Accept-Encoding')});
  res.end(body);return;
 }
 res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Length':raw.length,...extra});
 res.end(raw);
}
const localOrigins=()=>['http://127.0.0.1:'+port,'http://localhost:'+port];
const corsFor=origin=>({'Access-Control-Allow-Origin':origin,'Vary':'Origin'});
// Bytes are joined before they are decoded: a letter split across two network chunks would otherwise be destroyed.
async function readBuffer(req,limit){const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>limit)throw Object.assign(new Error('Too large.'),{status:413});parts.push(part);}return Buffer.concat(parts);}
async function readBytes(req,limit){return (await readBuffer(req,limit)).toString('utf8');}
async function readJSON(req,limit){return JSON.parse(await readBytes(req,limit));}
// A request body written straight to two files, the first `split` bytes to `first` and the rest to `second`, so a large
// upload never sits in memory. Returns the number of bytes received.
async function saveSplitUpload(req,limit,split,first,second){
 const a=await open(first,'w');let b;try{b=await open(second,'w');}catch(err){await a.close();throw err;}let size=0;
 try{
  for await(const part of req){
   const at=size;size+=part.length;if(size>limit)throw Object.assign(new Error('Too large.'),{status:413});
   const toFirst=Math.max(0,Math.min(part.length,split-at));
   if(toFirst)await a.write(part.subarray(0,toFirst));
   if(toFirst<part.length)await b.write(part.subarray(toFirst));
  }
 }finally{await a.close();await b.close();}
 return size;
}
// Read-only FreeShow song library for the local studio. Locations come from FreeShow's own settings
// (overridable for tests). The metadata index is kept in memory and reloaded when shows.json changes; a song's
// .show file is read only when that song is opened. Nothing is ever written to FreeShow.
async function freeShowPaths(){
 const appData=process.env.APPDATA||path.join(os.homedir(),'AppData','Roaming');
 let settings={};try{settings=JSON.parse(await readFile(path.join(appData,'FreeShow','settings.json'),'utf8'));}catch{}
 const data=process.env.WORDLIGHT_FREESHOW_DATA||settings.dataPath||path.join(os.homedir(),'Documents','FreeShow');
 return {index:process.env.WORDLIGHT_FREESHOW_INDEX||path.join(appData,'FreeShow','shows.json'),shows:path.resolve(process.env.WORDLIGHT_FREESHOW_SHOWS||settings.showsPath||path.join(data,'Shows')),categories:path.join(data,'Config','settings_synced.json')};
}
let songLibrary=null;
async function loadSongLibrary(){
 const paths=await freeShowPaths();
 let info;try{info=await stat(paths.index);}catch{throw Object.assign(new Error('No FreeShow song library was found on this computer.'),{status:404});}
 if(songLibrary&&songLibrary.paths.index===paths.index&&songLibrary.mtime===info.mtimeMs)return songLibrary;
 const raw=JSON.parse(await readFile(paths.index,'utf8'));let names={};
 try{const c=JSON.parse(await readFile(paths.categories,'utf8')).categories||{};names=Object.fromEntries(Object.entries(c).map(([id,v])=>[id,typeof v?.name==='string'?v.name:id]));}catch{}
 const list=Object.entries(raw&&typeof raw==='object'?raw:{}).filter(([,e])=>typeof e?.name==='string').map(([id,e])=>({id,name:e.name,category:names[e.category]||String(e.category||''),modified:Number(e.timestamps?.modified)||0,source:'freeshow',folded:foldText(e.name)})).sort((a,b)=>a.name.localeCompare(b.name));
 const categories=[...list.reduce((m,s)=>m.set(s.category,(m.get(s.category)||0)+1),new Map())].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count);
 songLibrary={paths,mtime:info.mtimeMs,list,categories,byId:new Map(list.map(s=>[s.id,s]))};return songLibrary;
}
// Settings shared by the studio and the phone. A change is saved first, then used, then announced to open studios.
const settingsFile=path.join(dataDir,'settings.json');
async function loadSettings(){try{applySettings(JSON.parse(await readFile(settingsFile,'utf8')));}catch(err){applySettings({});if(err.code!=='ENOENT')console.error('settings.json could not be read, so the default settings are in use.');}}
let settingsQueue=Promise.resolve();
function changeSettings(change){
 const run=settingsQueue.then(async()=>{
  const next=cleanSettings({...settings(),...(change&&typeof change==='object'?change:{})});
  await mkdir(dataDir,{recursive:true});await writeAtomic(settingsFile,JSON.stringify(next));
  applySettings(next);
  const message='data: '+JSON.stringify({settings:next})+'\n\n';for(const client of clients)sendEvent(client,message,STUDIO_UNREAD_BYTES);
  // The stage display follows one setting (how much of the next slide it shows); phones follow standby presets & song settings.
  broadcastStage();remote.stageChanged();remote.settingsChanged?.();
  return next;
 });
 settingsQueue=run.catch(()=>{});return run;
}
// Graphics images: stored once in the data folder, named by the hash of their bytes, and served with immutable
// caching so OBS Browser sources (which do not share the studio's browser storage) can load them.
// Only PNG, JPEG and WebP are accepted, checked by their file signature and pixel size; SVG is refused.
const ASSET_LIMITS={bytes:3_000_000,pixels:4096,count:200};
const ASSET_TYPES={png:'image/png',jpg:'image/jpeg',webp:'image/webp'};
const assetDir=path.join(dataDir,'assets'),assetIndexFile=path.join(assetDir,'assets.json');
export function imageInfo(buf){
 if(buf.length>24&&buf.readUInt32BE(0)===0x89504e47&&buf.readUInt32BE(4)===0x0d0a1a0a&&buf.toString('ascii',12,16)==='IHDR')return {type:'png',width:buf.readUInt32BE(16),height:buf.readUInt32BE(20)};
 if(buf.length>4&&buf[0]===0xff&&buf[1]===0xd8){
  for(let p=2;p+9<buf.length;){
   if(buf[p]!==0xff){p++;continue;}
   const marker=buf[p+1];if(marker===0xd8||marker===0x01||(marker>=0xd0&&marker<=0xd7)){p+=2;continue;}
   const len=buf.readUInt16BE(p+2);
   if(marker>=0xc0&&marker<=0xcf&&![0xc4,0xc8,0xcc].includes(marker))return {type:'jpg',width:buf.readUInt16BE(p+7),height:buf.readUInt16BE(p+5)};
   p+=2+len;
  }
  return null;
 }
 if(buf.length>=30&&buf.toString('ascii',0,4)==='RIFF'&&buf.toString('ascii',8,12)==='WEBP'){
  const chunk=buf.toString('ascii',12,16);
  if(chunk==='VP8 ')return {type:'webp',width:buf.readUInt16LE(26)&0x3fff,height:buf.readUInt16LE(28)&0x3fff};
  if(chunk==='VP8L'){const b=buf.subarray(21,25);return {type:'webp',width:1+(b[0]|((b[1]&0x3f)<<8)),height:1+((b[1]>>6)|(b[2]<<2)|((b[3]&0x0f)<<10))};}
  if(chunk==='VP8X')return {type:'webp',width:1+buf.readUIntLE(24,3),height:1+buf.readUIntLE(27,3)};
 }
 return null;
}
let assetQueue=Promise.resolve();
const inAssetQueue=task=>{const run=assetQueue.then(task,task);assetQueue=run.catch(()=>{});return run;};
async function writeAssetIndex(list){const tmp=assetIndexFile+'.'+process.pid+'.'+Date.now()+'.tmp';await writeFile(tmp,JSON.stringify(list));await retryBusy(()=>rename(tmp,assetIndexFile));}
// A missing index is an empty store. A damaged one is kept as assets.json.damaged and reported, never replaced by
// an empty list on the next upload. Rows are checked before any file path is built from them.
async function readAssetIndex(){
 let text;try{text=await readFile(assetIndexFile,'utf8');}catch(err){if(err.code==='ENOENT')return [];throw Object.assign(new Error('The image index could not be read.'),{status:500});}
 let list=null;try{list=JSON.parse(text);}catch{}
 if(!Array.isArray(list)){
  await copyFile(assetIndexFile,assetIndexFile+'.damaged').catch(()=>{});
  throw Object.assign(new Error('The image index (assets/assets.json) is damaged. A copy was kept as assets.json.damaged; restore the index from a backup or move it away to start a new one.'),{status:500});
 }
 return list.filter(a=>a&&typeof a.id==='string'&&/^[a-f0-9]{16}$/.test(a.id)&&Object.hasOwn(ASSET_TYPES,a.type));
}
async function handleAssets(req,res,url,trusted=false){
 try{await handleAssetsInner(req,res,url,trusted);}catch(err){if(!res.headersSent)json(res,err.status||500,{error:err.status?err.message:'The image store could not be used.'});}
}
async function handleAssetsInner(req,res,url,trusted=false){
 const origin=req.headers.origin;if(!trusted&&origin&&!localOrigins().includes(origin)){json(res,403,{error:'Graphics images are only available in the local studio.'});return;}
 const id=url.pathname.slice('/api/assets/'.length);
 // Images removed from the image library are left out of the list but still served by id (see DELETE).
 if(url.pathname==='/api/assets'&&req.method==='GET'){json(res,200,{assets:(await readAssetIndex()).filter(a=>!a.removed),limits:ASSET_LIMITS});return;}
 if(url.pathname==='/api/assets'&&req.method==='POST'){
  const type=String(req.headers['content-type']||'').split(';')[0];
  if(!Object.values(ASSET_TYPES).includes(type)){json(res,415,{error:'Use a PNG, JPEG or WebP image. SVG and other formats are not accepted.'});return;}
  const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>ASSET_LIMITS.bytes){json(res,413,{error:'The image is larger than '+ASSET_LIMITS.bytes/1e6+' MB.'});return;}parts.push(part);}
  const buf=Buffer.concat(parts),info=imageInfo(buf);
  if(!info||ASSET_TYPES[info.type]!==type){json(res,400,{error:'The file is not a valid '+type.split('/')[1].toUpperCase()+' image.'});return;}
  if(!info.width||!info.height||info.width>ASSET_LIMITS.pixels||info.height>ASSET_LIMITS.pixels){json(res,400,{error:'The image is '+info.width+' × '+info.height+' pixels; the limit is '+ASSET_LIMITS.pixels+' × '+ASSET_LIMITS.pixels+'.'});return;}
  const assetId=createHash('sha256').update(buf).digest('hex').slice(0,16);
  const result=await inAssetQueue(async()=>{
  const list=await readAssetIndex(),existing=list.find(a=>a.id===assetId);
  if(existing&&!existing.removed)return {code:200,body:{asset:existing}};
  if(list.filter(a=>!a.removed).length>=ASSET_LIMITS.count)return {code:409,body:{error:'The image store holds '+ASSET_LIMITS.count+' images. Remove one first.'}};
  // Uploading an image that was removed from the image library brings its row back.
  if(existing){const asset={...existing};delete asset.removed;await mkdir(assetDir,{recursive:true});await writeFile(path.join(assetDir,assetId+'.'+info.type),buf);await writeAssetIndex(list.map(a=>a.id===assetId?asset:a));return {code:200,body:{asset}};}
  const name=String(url.searchParams.get('name')||'image').replace(/[^\p{L}\p{N} ._()-]/gu,'').slice(0,80)||'image';
  const asset={id:assetId,type:info.type,width:info.width,height:info.height,bytes:buf.length,name,added:Date.now()};
  await mkdir(assetDir,{recursive:true});await writeFile(path.join(assetDir,assetId+'.'+info.type),buf);
  await writeAssetIndex([...list,asset]);return {code:201,body:{asset}};
  });
  json(res,result.code,result.body);return;
 }
 if(!/^[a-f0-9]{16}$/.test(id)){json(res,404,{error:'Not found'});return;}
 const list=await readAssetIndex(),asset=list.find(a=>a.id===id);
 if(!asset){json(res,404,{error:'That image is not in the store.'});return;}
 if(req.method==='GET'||req.method==='HEAD'){
  let body;try{body=await readFile(path.join(assetDir,id+'.'+asset.type));}catch{json(res,404,{error:'The image file is missing.'});return;}
  res.writeHead(200,{'Content-Type':ASSET_TYPES[asset.type],'Content-Length':body.length,'Cache-Control':'public, max-age=31536000, immutable','X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:body);return;
 }
 if(req.method==='DELETE'){
  const g=state.live.graphics||{};
  if(g.logo?.assetId===id||g.background?.assetId===id||(settings().savedGraphics||[]).some(s=>s.look.assetId===id)){json(res,409,{error:'This image is used by the graphics output. Choose another image first.'});return;}
  // Slide backgrounds: the screen on air and every item saved in the local studio. Shows kept only in a web
  // studio's browser are not known here; their exports carry the images.
  if(state.live.style?.backgroundAssetId===id||state.live.slides.some(s=>s.format?.image===id)||backgroundAssetIds(state.library).has(id)){json(res,409,{error:'This image is a slide background in a show. Choose another background first.'});return;}
  if(state.live.standby?.assetId===id||(settings().standbyPresets||[]).some(p=>p.assetId===id)){json(res,409,{error:'This image is used as a standby screen. Choose another image first.'});return;}
  // Remove from the image library: the image leaves the lists, but its file stays and is still served by id, because a
  // show kept only in a web studio's browser may still use it. Uploading the same image again brings it back.
  await inAssetQueue(async()=>{await writeAssetIndex((await readAssetIndex()).map(a=>a.id===id?{...a,removed:true}:a));});
  json(res,200,{ok:true});return;
 }
 json(res,405,{error:'Method not allowed.'});
}
// Native song library, the church songbook: one WAL-mode SQLite database (songs/songs.db) with FTS5 word and trigram
// indexes. Existing legacy folders (songs/index.json + wl-*.json) migrate automatically on first open without removing
// the old files. Every write runs in a transaction; removed songs are kept in the removed_songs table.
const SONG_LIBRARY_LIMIT=20000,SONG_FILE_BYTES=50_000_000;
let easyWorshipImporting=false;
const songStore=createSongStore({dataDir,limit:SONG_LIBRARY_LIMIT,maxExportBytes:SONG_FILE_BYTES});
// Writes a temporary file and renames it over the target; a failed write leaves no temporary file behind.
async function writeAtomic(file,text){const tmp=file+'.'+process.pid+'.'+Date.now()+'.tmp';try{await writeFile(tmp,text,'utf8');await retryBusy(()=>rename(tmp,file));}catch(err){await unlink(tmp).catch(()=>{});throw err;}}
// Searches run on their own thread, so typing a song never holds up a slide.
const songSearch=createSongSearch({dataDir,store:songStore});
// Songs from a connected catalog stay in the shows that use them. They are never copied into this library, because its
// export is a file churches pass on.
const songCatalog=createSongCatalog({dataDir});
const fromCatalog=song=>song?.source?.app==='catalog'||catalogId(song?.id);
const CATALOG_ONLY='Songs from the song catalog stay in your shows and are not copied into the song library.';
const saveNativeSong=async(raw,expectedModified)=>{if(fromCatalog(raw))return {code:409,body:{error:CATALOG_ONLY}};const result=await songStore.save(raw,expectedModified);if(result.code<300)songSearch.songsChanged();return result;};
const importNativeSongs=async rows=>{
 const own=rows.filter(song=>!fromCatalog(song)),result=await songStore.importSongs(own),left=rows.length-own.length;
 if(result.body.added)songSearch.songsChanged();
 if(left)result.body={...result.body,failed:(result.body.failed||0)+left,errors:[CATALOG_ONLY,...(result.body.errors||[])].slice(0,10)};
 return result;
};
const exportNativeSongs=()=>songStore.exportAll();
const removeNativeSong=async id=>{const removed=await songStore.remove(id);songSearch.songsMoved();return removed;};
const readNativeSong=id=>songStore.read(id);
const checkNativeSong=async(id,expectedModified)=>{const result=await songStore.markChecked(id,expectedModified);if(result.code<300)songSearch.songsMoved();return result;};
const markSongUsed=async id=>{await songStore.markUsed(id);songSearch.songsMoved();};
// The FreeShow catalogue is optional: a missing or unreadable FreeShow library never stops the native library.
async function freeShowCatalogue(){
 try{return {library:await loadSongLibrary(),error:''};}
 catch(err){return {library:null,error:err.status===404?'':'The FreeShow library could not be read.'};}
}
// One song by id, from the Wordlight library, a connected catalog or FreeShow. A problem carries the status and message to show.
async function readSong(id){
 const problem=(status,message)=>Object.assign(new Error(message),{status});
 if(nativeId(id)){const item=await readNativeSong(id);if(!item)throw problem(404,'That song is not in the library.');return item;}
 if(String(id).startsWith('cat:'))return {song:await songCatalog.getSong(id)};
 const {library:lib,error}=await freeShowCatalogue();if(!lib)throw problem(error?500:404,error||'No FreeShow song library was found on this computer.');
 const entry=lib.byId.get(id);if(!entry)throw problem(404,'That song is not in the FreeShow library.');
 // FreeShow names each file after the show. Refuse names that would leave the Shows folder.
 const file=path.resolve(lib.paths.shows,entry.name+'.show');
 if(path.dirname(file)!==lib.paths.shows||/[\\/]/.test(entry.name))throw problem(400,'This song name cannot be opened safely.');
 let raw;try{raw=JSON.parse(await readFile(file,'utf8'));}catch{throw problem(404,'The song file could not be read.');}
 if(Array.isArray(raw)&&raw[0]!==entry.id)throw problem(409,'The song file does not match the library index. Reopen FreeShow to refresh it.');
 return {song:freeShowToSong(raw,{categoryName:entry.category})};
}
// Library songs by any lyric line, best first, then FreeShow songs by title. "Drafts" lists songs still to be checked.
// A connected catalog is searched at the same time, and its songs come after all of this computer's songs, on the first
// page only (total counts them; offset counts only this computer's songs). A catalog that is slow, away or out of
// searches never holds back or hides local songs: what went wrong is in catalogError. catalog=false leaves it out and
// says in catalogPending whether it is worth asking, so a page can show local songs on every letter and ask the catalog
// once the typing pauses.
async function songResults({query='',source='all',category='',offset=0,limit=50,catalog=true},signal){
 const size=Math.min(100,Math.max(1,limit));
 const {searchFreeShow,searchReserve}=settings();
 const connected=await songCatalog.active(),askCatalog=connected&&(source==='all'||source==='catalog')&&offset===0&&asksCatalog(query);
 const fromCatalogSearch=askCatalog&&catalog?songCatalog.search(query,{},signal).catch(err=>({items:[],error:err.message||'The song catalog could not be searched.'})):null;
 const native=source==='freeshow'||source==='catalog'?{total:0,items:[]}:await songSearch.search({query,source,category,searchReserve,offset,limit:size},signal);
 const items=native.items;
 const wanted=source==='freeshow'||(source==='all'&&searchFreeShow);
 const catalogue=source==='wordlight'||source==='drafts'||!wanted?null:await freeShowCatalogue(),list=catalogue?.library?.list||[];
 const freeshow=catalogue?searchSongs(list,{query,category,offset:Math.max(0,offset-native.total),limit:size-items.length||1}):{total:0,items:[]};
 const found=await fromCatalogSearch,extra=[];
 for(const song of found?.items||[]){
  if(category&&song.category!==category)continue;
  // All songs follows the same rules for catalog songs, and shows a song this library already has only once.
  if(source==='all'&&(song.status==='reserve'&&!searchReserve||await songStore.has(song.id.slice(4))))continue;
  extra.push(song);
 }
 return {total:native.total+freeshow.total+extra.length,offset,items:[...items,...(items.length<size?freeshow.items:[]),...extra],catalogue,
  ...(connected?{catalog:true}:{}),...(askCatalog&&!catalog?{catalogPending:true}:{}),...(found?.error?{catalogError:found.error}:{})};
}
// The phone's song search: the same sources as the studio.
async function findSongs(query,offset,catalog=true){return songResults({query,offset,limit:30,catalog});}
async function handleSongs(req,res,url,trusted=false){
 const origin=req.headers.origin;if(!trusted&&origin&&!localOrigins().includes(origin)){json(res,403,{error:'The song library is only available in the local studio.'});return;}
 try{
  const q=url.searchParams;
  if(url.pathname==='/api/songs/library'&&req.method==='POST'){
   let body;try{body=await readJSON(req,5_000_000);}catch(err){json(res,err.status||400,{error:err.status?'The song is too large.':'Invalid JSON.'});return;}
   let result;try{result=await saveNativeSong(body?.song,body?.expectedModified);}catch(err){if(err.status)throw err;json(res,400,{error:err.message||'That song could not be saved.'});return;}
   json(res,result.code,result.body);return;
  }
  // EasyWorship 6 and 7: the two database files the operator picked, sent as raw bytes one after the other (songsBytes
  // says where Songs.db ends and SongWords.db begins). They are written to a temporary folder and read in a worker
  // thread (easyworship.mjs), and every song goes through the library import below (duplicates skipped). Nothing is kept.
  if(url.pathname==='/api/songs/library/import-easyworship'&&req.method==='POST'){
   const chooseBoth={error:'Choose both Songs.db and SongWords.db from EasyWorship (in its Databases\\Data folder).'};
   const split=Number(q.get('songsBytes'));
   if(!Number.isInteger(split)||split<=0){req.resume();json(res,400,chooseBoth);return;}
   // One import at a time: each one holds two database files on disk and a reader thread with up to 512 MB.
   if(easyWorshipImporting){req.resume();json(res,409,{error:'An EasyWorship import is already running. Wait for it to finish.'});return;}
   easyWorshipImporting=true;
   try{
   const temp=path.join(dataDir,'easyworship-'+Date.now()+'-'+randomBytes(4).toString('hex'));
   let read=null,problem=null;
   try{
    await mkdir(temp,{recursive:true});
    let size;
    try{size=await saveSplitUpload(req,SONG_FILE_BYTES*2,split,path.join(temp,'Songs.db'),path.join(temp,'SongWords.db'));}
    catch(err){problem={status:err.status||400,body:err.status?{error:'The EasyWorship files are too large (the limit is '+SONG_FILE_BYTES*2/1e6+' MB together).'}:{error:'The EasyWorship files did not arrive. Try again.'}};}
    if(!problem&&size<=split)problem={status:400,body:chooseBoth};
    if(!problem)read=await readEasyWorship(temp,{limit:SONG_LIBRARY_LIMIT});
   }catch(err){
    problem={status:400,body:{error:err.tooBig?'These EasyWorship databases are too large or too slow to read here ('+(err.message||err)+'). Nothing was imported.':
     'These are not EasyWorship 6 or 7 song databases ('+(err.message||err)+'). Choose Songs.db and SongWords.db from EasyWorship\'s Databases\\Data folder.'}};
   }
   finally{await rm(temp,{recursive:true,force:true,maxRetries:5,retryDelay:100}).catch(()=>{});}
   // Answered only after the temporary files are gone.
   if(problem){json(res,problem.status,problem.body);return;}
   if(read.tooMany){json(res,409,{added:0,skipped:0,failed:0,error:'This EasyWorship library has more than '+SONG_LIBRARY_LIMIT+' songs, more than Wordlight\'s library holds. Nothing was imported.'});return;}
   const result=await importNativeSongs(read.songs);
   json(res,result.code,{...result.body,failed:(result.body.failed||0)+read.skipped,errors:[...read.problems,...(result.body.errors||[])].slice(0,10)});return;
   }finally{easyWorshipImporting=false;}
  }
  if(url.pathname==='/api/songs/library/import'&&req.method==='POST'){
   let body;try{body=await readJSON(req,SONG_FILE_BYTES);}catch(err){json(res,err.status||400,{error:err.status?'The file is too large.':'Invalid JSON.'});return;}
   if(body?.format!=='wordlight-song-library'||body.version!==1||!Array.isArray(body.songs)){json(res,400,{error:'This is not a Wordlight song library file.'});return;}
   const result=await importNativeSongs(body.songs);json(res,result.code,result.body);return;
  }
  if(url.pathname==='/api/songs/library/used'&&req.method==='POST'){
   let body;try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:'Invalid JSON.'});return;}
   // Uses are counted for library songs only.
   if(String(body?.id||'').startsWith('cat:')){json(res,200,{ok:true});return;}
   if(!nativeId(body?.id)||!await songStore.has(body.id)){json(res,404,{error:'That song is not in the library.'});return;}
   await markSongUsed(body.id);json(res,200,{ok:true});return;
  }
  // Songs marked Check first that have been sung, to read through and mark as right.
  if(url.pathname==='/api/songs/review'&&req.method==='GET'){
   const {total,items}=await songStore.toReview(Math.min(100,Math.max(0,Number(q.get('limit')??100)||0)));
   await jsonFor(req,res,200,{total,items:items.map(({song,uses,modified})=>({id:song.id,title:song.title,artist:song.meta.author||song.meta.artist||'',uses,modified,text:songToText(song)}))});return;
  }
  if(url.pathname==='/api/songs/review/check'&&req.method==='POST'){
   let body;try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:'Invalid JSON.'});return;}
   const result=await checkNativeSong(body?.id,body?.modified);json(res,result.code,result.body);return;
  }
  if(url.pathname==='/api/songs/library/export'&&req.method==='GET'){await jsonFor(req,res,200,await exportNativeSongs());return;}
  if(url.pathname.startsWith('/api/songs/library/')&&req.method==='DELETE'){
   const id=url.pathname.slice('/api/songs/library/'.length);if(!nativeId(id)){json(res,404,{error:'Not found'});return;}
   const done=await removeNativeSong(id);
   json(res,done?200:404,done?{ok:true}:{error:'That song is not in the library.'});return;
  }
  if(req.method!=='GET'){json(res,405,{error:'Method not allowed.'});return;}
  if(url.pathname==='/api/songs/item'){await jsonFor(req,res,200,await readSong(q.get('id')||''));return;}
  const source=q.get('source')||'all',total=await songStore.count();
  // My library never reads FreeShow; its counts are then left out and the studio keeps the last ones it saw.
  const counts=catalogue=>({library:total+(catalogue?.library?.list.length||0),native:total,...(catalogue?{freeshow:catalogue.library?catalogue.library.list.length:null,freeshowError:catalogue.error}:{})});
  if(url.pathname==='/api/songs'){
   // The studio drops a search when the next letter is typed.
   const gone=new AbortController();res.on('close',()=>gone.abort());
   const {catalogue,...found}=await songResults({query:q.get('q')||'',source,category:q.get('category')||'',offset:Math.max(0,Number(q.get('offset'))||0),limit:Number(q.get('limit'))||50,catalog:q.get('catalog')!=='0'},gone.signal);
   await jsonFor(req,res,200,{...found,...counts(catalogue)});return;
  }
  if(url.pathname==='/api/songs/categories'){
   const catalogue=source==='wordlight'||source==='drafts'?null:await freeShowCatalogue();
   const categories=[...(await songStore.categories()),...(catalogue?.library?.categories||[])];
   json(res,200,{categories,...counts(catalogue)});return;
  }
  json(res,404,{error:'Not found'});
 }catch(err){json(res,err.status||500,{error:err.status?err.message:'The song library could not be read.'});}
}
// NKJV via API.Bible, local studio only. Tests may point the provider at a loopback mock; nothing else can change it.
const testBase=/^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(process.env.WORDLIGHT_API_BIBLE_TEST_BASE||'')?process.env.WORDLIGHT_API_BIBLE_TEST_BASE:'';
const apiBible=createApiBible({dataDir,...(testBase?{base:testBase+'/v1',fumsUrl:testBase+'/f3'}:{})});
// Seed packs: official Bible archives shipped beside the app in the portable package (../bibles), or a folder named
// by WORDLIGHT_BIBLE_SEEDS. Missing translations are installed from them on start; installed copies are never replaced.
const seedDir=process.env.WORDLIGHT_BIBLE_SEEDS||path.join(root,'..','bibles');
const bibleLibrary=createBibleLibrary({dataDir,seedDir,...(testBase?{base:testBase+'/ebible/'}:{})});
// Finding a verse by its words, in the Bibles installed on this computer.
const bibleSearch=createBibleSearch({root:path.join(dataDir,'bibles'),listInstalled:()=>bibleLibrary.list()});
// Verse listening: suggestions from what the preacher says, for the local studio (listen.mjs). Off until turned on.
const listenClients=new Set();
const listener=createListener({dataDir,search:bibleSearch,onSuggest:item=>serviceLog.noteListenVerse(item),notify:state=>{
 const message='data: '+JSON.stringify(state)+'\n\n';
 for(const client of listenClients)sendEvent(client,message,1e6);
}});
// Installed Bibles: list, install from the official archive, remove, and offline lookups. Local studio only.
async function handleBibles(req,res,url,trusted=false){
 const origin=req.headers.origin;if(!trusted&&origin&&!localOrigins().includes(origin)){json(res,403,{error:'Installed Bibles are only available in the local studio.'});return;}
 const q=url.searchParams,int=name=>q.has(name)&&q.get(name)!==''?Number(q.get(name)):null;
 try{
  if(url.pathname==='/api/bibles'&&req.method==='GET'){json(res,200,{bibles:await bibleLibrary.list()});return;}
  // A Bible file the user chose: raw bytes, local studio only, up to 50 MB.
  if(url.pathname==='/api/bibles/import'&&req.method==='POST'){
   if(req.headers['content-type']!=='application/octet-stream'){json(res,415,{error:'Send the file as application/octet-stream.'});return;}
   const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>50_000_000){json(res,413,{error:'Choose a Bible file up to 50 MB.'});return;}parts.push(part);}
   json(res,200,{bibles:await bibleLibrary.importFile(q.get('id')||'',Buffer.concat(parts),q.get('name')||'')});return;
  }
  if(req.method==='POST'){
   if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
   let body;try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:'Invalid JSON.'});return;}
   if(url.pathname==='/api/bibles/install'){json(res,202,{bibles:await bibleLibrary.install(String(body?.id||''))});return;}
   if(url.pathname==='/api/bibles/remove'){json(res,200,{bibles:await bibleLibrary.remove(String(body?.id||''))});return;}
  }
  if(url.pathname==='/api/bibles/search'&&req.method==='GET'){await jsonFor(req,res,200,await bibleSearch.search(q.get('q')||''));return;}
  if(url.pathname==='/api/bibles/passage'&&req.method==='GET'){
   const chapter=int('chapter'),verse=int('verse'),endChapter=int('endChapter')??chapter,endVerse=int('endVerse')??(verse!==null&&endChapter===chapter?verse:null);
   const rawVerses=q.get('verses')||'';
   const verses=rawVerses?rawVerses.split(',').map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<=200).slice(0,200):null;
   await jsonFor(req,res,200,await bibleLibrary.passage(q.get('translation')||'',{bookId:q.get('book')||'',chapter,verse,endChapter,endVerse,...(verses?.length?{verses}:{})}));return;
  }
  json(res,404,{error:'Not found'});
 }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.status?err.message:'The Bible lookup failed.'});}
}
async function handleBible(req,res,url,trusted=false){
 const origin=req.headers.origin;if(!trusted&&origin&&!localOrigins().includes(origin)){json(res,403,{error:'NKJV lookup is only available in the local studio.'});return;}
 const q=url.searchParams,int=name=>q.has(name)&&q.get(name)!==''?Number(q.get(name)):null;
 try{
  if(url.pathname==='/api/bible/status'&&req.method==='GET'){json(res,200,await apiBible.status());return;}
  if(req.method==='POST'&&!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  if(url.pathname==='/api/bible/connect'&&req.method==='POST'){
   let body;try{body=await readJSON(req,2000);}catch(err){json(res,err.status||400,{error:err.status?'The request is too large.':'Invalid JSON.'});return;}
   json(res,200,await apiBible.connect(body?.key));return;
  }
  if(url.pathname==='/api/bible/disconnect'&&req.method==='POST'){json(res,200,await apiBible.disconnect());return;}
  if(url.pathname==='/api/bible/nkjv'&&req.method==='GET'){
   // One verse stays one verse when no end is sent; whole chapters are sent without a verse.
   const chapter=int('chapter'),verse=int('verse'),endChapter=int('endChapter')??chapter,endVerse=int('endVerse')??(verse!==null&&endChapter===chapter?verse:null);
   const rawVerses=q.get('verses')||'';
   const verses=rawVerses?rawVerses.split(',').map(Number).filter(n=>Number.isInteger(n)&&n>0&&n<=200).slice(0,200):null;
   json(res,200,await apiBible.passage({bookId:q.get('book')||'',chapter,verse,endChapter,endVerse,...(verses?.length?{verses}:{})}));return;
  }
  json(res,404,{error:'Not found'});
 }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.status?err.message:'The NKJV lookup failed.'});}
}
// The connected song catalog's settings, local studio only: these paths are not in BRIDGE_ROUTES and the phone remote runs
// on its own port. The key goes in and is never sent back.
async function handleCatalog(req,res,url){
 const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'The song catalog is only set up in the local studio.'});return;}
 try{
  if(url.pathname==='/api/catalog/status'&&req.method==='GET'){json(res,200,await songCatalog.status({refresh:url.searchParams.get('refresh')==='1'}));return;}
  const action={'/api/catalog/connect':'connect','/api/catalog/toggle':'toggle','/api/catalog/disconnect':'disconnect'}[url.pathname];
  if(!action){json(res,404,{error:'Not found'});return;}
  if(req.method!=='POST'){json(res,405,{error:'Method not allowed.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,4000);}catch(err){json(res,err.status||400,{error:err.status?'That is too long to be a connection code.':'Invalid JSON.'});return;}
  if(action==='connect'){json(res,200,await songCatalog.connect({code:body?.code,url:body?.url,key:body?.key}));return;}
  if(action==='disconnect'){json(res,200,await songCatalog.disconnect());return;}
  if(typeof body?.enabled!=='boolean'){json(res,400,{error:'Choose on or off.'});return;}
  json(res,200,await songCatalog.setEnabled(body.enabled));
 }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.status?err.message:'The song catalog settings could not be saved.'});}
}
// /api/bridge/*: for the hosted studio (allowed origin + pairing code) and the local studio (local origin).
async function handleBridge(req,res,url){
 const origin=req.headers.origin||'',hosted=bridgeOrigins.has(origin),local=!origin||localOrigins().includes(origin);
 if(req.method==='OPTIONS'){
  if(!hosted){json(res,403,{error:'This origin is not allowed.'});return;}
  // Chrome asks before a public site reaches 127.0.0.1 (Private Network Access); answer only for allowed origins.
  res.writeHead(204,{...corsFor(origin),'Access-Control-Allow-Methods':'GET, POST','Access-Control-Allow-Headers':'Content-Type, Authorization','Access-Control-Max-Age':'600',...(req.headers['access-control-request-private-network']==='true'?{'Access-Control-Allow-Private-Network':'true'}:{})});res.end();return;
 }
 if(!hosted&&!local){json(res,403,{error:'This origin is not allowed.'});return;}
 const cors=hosted?corsFor(origin):{};
 // The pairing code itself is only ever given to the local studio.
 if(url.pathname==='/api/bridge/code'){
  if(!local){json(res,403,{error:'Open the local studio to see the pairing code.'},cors);return;}
  if(req.method==='POST'){const next={code:newCode()};try{await saveBridge(next);}catch{json(res,500,{error:'The new code could not be saved. The old code still works.'});return;}bridge=next;}
  else if(req.method!=='GET'){json(res,405,{error:'Method not allowed.'});return;}
  json(res,200,{code:bridge.code,origins:[...bridgeOrigins],viewers,liveUpdated:state.live.updated||0});return;
 }
 if(hosted&&!sameCode((req.headers.authorization||'').replace(/^Bearer\s+/i,''))){json(res,401,{error:'Pairing code does not match. Copy it again from the local studio.'},cors);return;}
 if(req.method==='GET'&&url.pathname==='/api/bridge/status'){json(res,200,{app:'wordlight',paired:true,viewers,liveUpdated:state.live.updated||0},cors);return;}
 // Read-only copy of the screen, so a newly paired or reloaded web studio shows what is on air without changing it.
 if(req.method==='GET'&&url.pathname==='/api/bridge/live'){bridgeSaw=Number(state.live.updated||0);await jsonFor(req,res,200,{live:state.live},cors);return;}
 if(req.method==='POST'&&url.pathname==='/api/bridge/live'){
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'},cors);return;}
  let update;try{update=await readJSON(req,10_000_000);}catch(err){json(res,err.status||400,{error:err.status?'Live state is too large.':'Invalid JSON.'},cors);return;}
  if(!validLive(update?.live)){json(res,400,{error:'Invalid live slide data.'},cors);return;}
  let sent=null;
  await inStateQueue(async()=>{
   // Never replace a newer screen (for example one sent from the local studio) with an older one.
   if(!(Number(update.live.updated)>Number(state.live.updated||0))){json(res,409,{error:'The companion already has a newer screen.',liveUpdated:state.live.updated||0},cors);return;}
   // The web studio numbers its screens with its own clock and sends no base. A Hide or Blackout made here since it
   // last saw the screen must not be undone by a Send it made from the older screen: it is refused, and its next
   // status check shows it the hidden screen, so a Show pressed after that goes through. A Blackout is not turned into
   // a plain Hide either. Only the screen counts: a timer or lower third changed while it was hidden does not make the
   // web studio's view old.
   const undoesHide=state.live.blank&&(!update.live.blank||(state.live.blankBlack&&!update.live.blankBlack));
   if(undoesHide&&!freshSince(state.live,bridgeSaw,['screen'])){json(res,409,{error:'The screen was hidden from another studio. Check it, then send again.',liveUpdated:state.live.updated||0},cors);return;}
   // Graphics and standby belong to the local studio (they refer to images/scenes here), so a web studio screen keeps them.
   const prev=state.live;
   const incoming=prepareLive(prev,{...update.live,graphics:state.live.graphics,standby:cleanStandby(state.live.standby),blankBlack:!!(update.live.blank&&update.live.blankBlack),clearText:!!(!update.live.blank&&update.live.clearText)},false);
   state={...state,live:noteLive(prev,incoming)};
   // The screen goes up at once. Its save is waited for after the queue, so a slow disk never holds up a Hide.
   bridgeSaw=Number(state.live.updated||0);broadcast(null,prev);sent={liveUpdated:state.live.updated,saved:keepScreen()};
  });
  if(sent){const saved=await sent.saved;json(res,200,{ok:true,liveUpdated:sent.liveUpdated,viewers,...(saved?{}:{saveFailed:true})},cors);}
  return;
 }
 // A paired web studio may also search and open songs, save one to the song library, read installed Bibles, look up
 // NKJV, and list and upload images. Only these routes pass; they run the local handlers with this site's CORS headers.
 // Removing, importing, installing and the API.Bible key stay in the local studio.
 const inner=url.pathname.replace(/^\/api\/bridge(?=\/(songs|bibles|bible|assets)(\/|$))/,'/api');
 if(inner!==url.pathname&&BRIDGE_ROUTES.some(([method,pattern])=>method===req.method&&pattern.test(inner))){
  for(const [key,value] of Object.entries(cors))res.setHeader(key,value);
  const target=new URL(inner+url.search,'http://127.0.0.1');
  if(inner.startsWith('/api/songs'))await handleSongs(req,res,target,true);
  else if(inner.startsWith('/api/bible/'))await handleBible(req,res,target,true);
  else if(inner.startsWith('/api/bibles'))await handleBibles(req,res,target,true);
  else await handleAssets(req,res,target,true);
  return;
 }
 json(res,404,{error:'Not found'},cors);
}
// The phone remote's status, read through its own loopback settings route (remote-server.mjs only offers it there).
// Only the counts and the error reach the diagnostics report.
function remoteStatus(){
 return new Promise(resolve=>{
  let code=0;
  const res={writeHead(status){code=status;},end(text){try{resolve(code===200?JSON.parse(text):null);}catch{resolve(null);}}};
  remote.handleAdmin({method:'GET',headers:{}},res,new URL('http://127.0.0.1/api/remote/status')).catch(()=>resolve(null));
 });
}
// Diagnostics, backups and OBS scene sync, for the local studio only. These paths are not in BRIDGE_ROUTES and the
// phone remote runs on its own port, so neither a web studio nor a phone can reach them.
async function handleLocalAdmin(req,res,url){
 const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This is only available in the local studio.'});return;}
 try{
  if(req.method==='GET'){
   if(url.pathname==='/api/diagnostics'){
    await jsonFor(req,res,200,await buildDiagnostics({version:APP_VERSION,build:APP_BUILD,preview:APP_PREVIEW,dataDir,port,viewers:{...viewers},
     stageScreens:stageClients.size+remote.stageScreens(),remoteStatus:await remoteStatus(),obsStatus:obsWs.status(),
     // Only the Bibles installed here count; the list also names the ones that could be installed.
     bibles:await bibleLibrary.list().then(list=>list.filter(b=>b.installed)).catch(()=>[]),
     songCount:await songStore.count().catch(()=>0),listenState:listener.state(),updateStatus:await updater.status().catch(()=>null),
     live:state.live,library:state.library,uptimeSeconds:Math.round(process.uptime()),
     serviceLogToday:(await serviceLog.summary().catch(()=>null))?.totalEvents||0}));
    return;
   }
   if(url.pathname==='/api/backups'){await jsonFor(req,res,200,{backups:await listBackups(dataDir)});return;}
   if(url.pathname==='/api/obs/status'){json(res,200,obsWs.status());return;}
   json(res,404,{error:'Not found'});return;
  }
  if(req.method!=='POST'){json(res,405,{error:'Method not allowed.'});return;}
  const limits={'/api/backups/restore':1000,'/api/obs/config':4000,'/api/obs/test':4000,'/api/obs/scene':1000,'/api/obs/pause':200},limit=limits[url.pathname];
  if(!limit){json(res,404,{error:'Not found'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,limit);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
  if(url.pathname==='/api/obs/config'){json(res,200,await obsWs.configure(body&&typeof body==='object'?body:{}));return;}
  if(url.pathname==='/api/obs/test'){json(res,200,await obsWs.test(body&&typeof body==='object'?body:{}));return;}
  if(url.pathname==='/api/obs/scene'){json(res,200,await obsWs.switchScene(body?.scene));return;}
  if(url.pathname==='/api/obs/pause'){json(res,200,obsWs.setAutoPaused(!!body?.paused));return;}
  // Restore a backup of the shows. The backup is checked first; then, in the session queue, the shows now in use are
  // copied to backups/ (so the restore can be undone), and the backup's shows are saved as the newest library.
  const restored=await readBackupForRestore(dataDir,body?.name);
  const answer=await inStateQueue(async()=>{
   try{await (writes=writes.catch(()=>{}).then(()=>backup(true)));}
   catch{throw Object.assign(new Error('A copy of your current shows could not be kept, so nothing was restored.'),{status:500});}
   // Newer than any save a studio tab has seen, so an open tab reloads instead of saving over the restore.
   const nextLibrary={...restored.library,savedAt:Math.max(Date.now(),Number(state.library?.savedAt||0)+1)};
   const previous=state,previousWrite=lastWriteId;
   state={...state,library:nextLibrary,draft:activeShow(nextLibrary).draft};lastWriteId='';
   try{await persist();}catch{state=previous;lastWriteId=previousWrite;throw Object.assign(new Error('The backup could not be saved as your shows. Nothing changed.'),{status:500});}
   const message='data: '+JSON.stringify({libraryRestored:true,savedAt:nextLibrary.savedAt})+'\n\n';
   for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);
   remote.showsChanged?.();
   return {ok:true,name:restored.name,showCount:restored.showCount,activeTitle:restored.activeTitle,savedAt:nextLibrary.savedAt};
  });
  json(res,200,answer);
 }catch(err){if(!res.headersSent)json(res,err.status>=400&&err.status<600?err.status:500,{error:err.message||'That did not work.'});}
}
const BRIDGE_ROUTES=[['GET',/^\/api\/songs(\/categories|\/item)?$/],['POST',/^\/api\/songs\/library(\/used)?$/],['GET',/^\/api\/bibles(\/passage|\/search)?$/],['GET',/^\/api\/bible\/(status|nkjv)$/],['GET',/^\/api\/assets(\/[a-f0-9]{16})?$/],['POST',/^\/api\/assets$/]];
// A page that stopped reading its live stream (a frozen OBS, a sleeping computer) would make every screen pile up in
// memory here. Past 16 MB unread, its stream is closed; the browser reconnects and gets the latest screen.
const STUDIO_UNREAD_BYTES=16e6;
function broadcast(liveOp=null,prevLive=null){
 let fullMessage=null;
 const deltaMessage=liveOp?'data: '+JSON.stringify({liveOp})+'\n\n':null;
 for(const client of clients){
  if(deltaMessage&&deltaClients.has(client)){sendEvent(client,deltaMessage,STUDIO_UNREAD_BYTES);continue;}
  if(fullMessage===null)fullMessage='data: '+JSON.stringify({live:state.live})+'\n\n';
  sendEvent(client,fullMessage,STUDIO_UNREAD_BYTES);
 }
 syncCameraOnlyState(state.live);
 remote.liveChanged(state.live);obsWs.liveChanged(state.live);broadcastStage();refreshStageNextVerse(state.live);
 serviceLog.noteLiveChange(prevLive,state.live);
 scheduleAutoHides(state.live);
}
// ---- Server-side auto-hide timers (lower third, title card, name) + Camera-only clear group ----
let ltAutoHideTimer=null,ltAutoHideKey='';
const gfxAutoHideTimers={card:null,name:null},gfxAutoHideKeys={card:'',name:''};
let cameraOnlyRestore=null;
function clearAutoHideTimers(){
 clearTimeout(ltAutoHideTimer);ltAutoHideTimer=null;ltAutoHideKey='';
 for(const kind of ['card','name']){clearTimeout(gfxAutoHideTimers[kind]);gfxAutoHideTimers[kind]=null;gfxAutoHideKeys[kind]='';}
}
function liveSlideKey(live){
 if(!live||live.blank||live.clearText)return '';
 const slide=Array.isArray(live.slides)?live.slides[live.index]:null;
 if(!slide)return '';
 return (live.showId||'')+'|'+(live.sceneId||'')+'|'+live.index+'|'+(slide.id||'')+'|'+(slide.text||'');
}
// Restores an auto-hidden lower third when a new slide goes live (unless the operator explicitly changed lower third).
function prepareLive(prev,next,explicitLowerThird=false){
 const nextLt=cleanLowerThird(next.lowerThird);
 if(explicitLowerThird){
  if(nextLt.autoHidden)return {...next,lowerThird:{...nextLt,autoHidden:false}};
  return {...next,lowerThird:nextLt};
 }
 const prevKey=liveSlideKey(prev),nextKey=liveSlideKey(next);
 if(nextLt.autoHidden&&!nextLt.visible&&nextKey&&nextKey!==prevKey){
  return {...next,lowerThird:{...nextLt,visible:true,autoHidden:false}};
 }
 return next;
}
function scheduleAutoHides(live){
 const slideKey=liveSlideKey(live),lt=cleanLowerThird(live?.lowerThird);
 const nextLtKey=slideKey&&lt.visible&&lt.autoHideSeconds>0?slideKey+'|'+lt.autoHideSeconds:'';
 if(nextLtKey!==ltAutoHideKey){
  clearTimeout(ltAutoHideTimer);ltAutoHideTimer=null;ltAutoHideKey=nextLtKey;
  if(nextLtKey){
   const expectedSlide=slideKey,secs=lt.autoHideSeconds;
   ltAutoHideTimer=setTimeout(()=>{
    ltAutoHideTimer=null;ltAutoHideKey='';
    inStateQueue(async()=>{
     if(liveSlideKey(state.live)!==expectedSlide)return;
     const cur=cleanLowerThird(state.live.lowerThird);
     if(!cur.visible||cur.autoHideSeconds!==secs)return;
     const prev=state.live;
     const updated={...prev,lowerThird:{...cur,visible:false,autoHidden:true},updated:Math.max(Date.now(),Number(prev.updated||0)+1)};
     state={...state,live:noteLive(prev,updated)};
     broadcast(diffLiveOp(prev,updated),prev);keepScreen();
    }).catch(()=>{});
   },secs*1000);
   ltAutoHideTimer.unref?.();
  }
 }
 const g=cleanGraphics(live?.graphics);
 for(const kind of ['card','name']){
  const item=g[kind];
  const nextKey=item.visible&&item.autoHideSeconds>0?JSON.stringify([item.title,item.subtitle,item.savedId,item.autoHideSeconds]):'';
  if(nextKey!==gfxAutoHideKeys[kind]){
   clearTimeout(gfxAutoHideTimers[kind]);gfxAutoHideTimers[kind]=null;gfxAutoHideKeys[kind]=nextKey;
   if(nextKey){
    const targetKey=nextKey;
    gfxAutoHideTimers[kind]=setTimeout(()=>{
     gfxAutoHideTimers[kind]=null;gfxAutoHideKeys[kind]='';
     inStateQueue(async()=>{
      const curG=cleanGraphics(state.live.graphics),curItem=curG[kind];
      const curKey=curItem.visible&&curItem.autoHideSeconds>0?JSON.stringify([curItem.title,curItem.subtitle,curItem.savedId,curItem.autoHideSeconds]):'';
      if(curKey!==targetKey)return;
      const prev=state.live;
      const updated={...prev,graphics:{...curG,[kind]:{...curItem,visible:false,savedId:''}},updated:Math.max(Date.now(),Number(prev.updated||0)+1)};
      state={...state,live:noteLive(prev,updated)};
      broadcast(diffLiveOp(prev,updated),prev);keepScreen();
     }).catch(()=>{});
    },item.autoHideSeconds*1000);
    gfxAutoHideTimers[kind].unref?.();
   }
  }
 }
}
function hasCameraOverlays(live,now=Date.now()){
 const lt=cleanLowerThird(live?.lowerThird);
 if(lt.visible||lt.autoHidden)return true;
 const g=cleanGraphics(live?.graphics);
 return GRAPHICS_KINDS.some(k=>g[k].onObs!==false&&(k==='ticker'?tickerShowing(g.ticker,now):g[k].visible));
}
function announceCameraOnly(){
 if(!studioClients.size)return;
 const message='data: '+JSON.stringify({cameraOnly:!!cameraOnlyRestore})+'\n\n';
 for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);
}
function syncCameraOnlyState(live){
 if(cameraOnlyRestore&&hasCameraOverlays(live)){cameraOnlyRestore=null;announceCameraOnly();}
}
// wantedOn: true clears overlays (idempotent if already in camera-only), false restores saved overlays (idempotent if
// not in camera-only), null toggles for backward-compatible callers.
async function toggleCameraOnly(wantedOn=null){
 let changed=false,restored=false,saved=null;
 await inStateQueue(async()=>{
  const prev=state.live,now=Date.now(),lt=cleanLowerThird(prev.lowerThird),g=cleanGraphics(prev.graphics);
  const canRestore=!!cameraOnlyRestore&&!hasCameraOverlays(prev,now);
  if(wantedOn===false||(wantedOn===null&&canRestore)){
   if(!canRestore){cameraOnlyRestore=null;announceCameraOnly();remote.liveChanged(state.live);return;}
   const snap=cameraOnlyRestore;cameraOnlyRestore=null;
   const nextG={...g};
   for(const kind of GRAPHICS_KINDS){
    const s=snap.graphics?.[kind];
    if(s?.visible)nextG[kind]={...nextG[kind],visible:true,savedId:s.savedId||'',...(kind==='ticker'?{startedAt:now}:{})};
   }
   const nextLt=snap.lowerThird?{...lt,visible:true,autoHidden:false}:{...lt,autoHidden:!!snap.lowerThirdAutoHidden};
   const next={...prev,lowerThird:nextLt,graphics:cleanGraphics(nextG),updated:Math.max(now,Number(prev.updated||0)+1)};
   state={...state,live:noteLive(prev,next)};
   changed=true;restored=true;
   broadcast(diffLiveOp(prev,next),prev);announceCameraOnly();saved=keepScreen();
   return;
  }
  if(!hasCameraOverlays(prev,now)){
   if(wantedOn===true&&cameraOnlyRestore){announceCameraOnly();remote.liveChanged(state.live);return;}
   cameraOnlyRestore=null;announceCameraOnly();remote.liveChanged(state.live);return;
  }
  const snap={lowerThird:lt.visible,lowerThirdAutoHidden:lt.autoHidden,graphics:{}};
  const nextG={...g};
  for(const kind of GRAPHICS_KINDS){
   const on=g[kind].onObs!==false&&(kind==='ticker'?tickerShowing(g.ticker,now):g[kind].visible);
   if(on){snap.graphics[kind]={visible:true,savedId:g[kind].savedId||''};nextG[kind]={...g[kind],visible:false,savedId:''};}
  }
  cameraOnlyRestore=snap;
  const next={...prev,lowerThird:{...lt,visible:false,autoHidden:false},graphics:cleanGraphics(nextG),updated:Math.max(now,Number(prev.updated||0)+1)};
  state={...state,live:noteLive(prev,next)};
  changed=true;
  broadcast(diffLiveOp(prev,next),prev);announceCameraOnly();saved=keepScreen();
 });
 if(saved)await saved;
 return {ok:true,cameraOnly:!!cameraOnlyRestore,changed,restored};
}
// Other open studios (the second laptop) hear about each save, so they follow it and their next edit starts from it.
function announceShowsSaved(){
 const message='data: '+JSON.stringify({librarySaved:{savedAt:Number(state.library.savedAt)||0,writeId:lastWriteId}})+'\n\n';
 for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);
}
// OBS scene sync status for open studios (connected, current scene, last error). Never includes the password.
function broadcastObsStatus(status){if(!studioClients.size)return;const message='data: '+JSON.stringify({obs:status})+'\n\n';for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);}
// One message to one open stream. A stream that has already ended is skipped, and one with more than limit bytes still
// unread is closed so its page reconnects and gets the latest state.
function sendEvent(client,message,limit){
 if(client.writableEnded||client.destroyed)return;
 if(client.writableLength>limit){client.destroy();return;}
 client.write(message);
}
// One shared heartbeat timer for all open SSE streams (a named event so pages can tell a quiet stream from a dead one).
let heartbeatTimer=null;
function syncHeartbeat(){
 const active=clients.size+stageClients.size+listenClients.size;
 if(active&&!heartbeatTimer){
  heartbeatTimer=setInterval(()=>{
   const ping='event: ping\ndata: 1\n\n';
   for(const c of clients)sendEvent(c,ping,STUDIO_UNREAD_BYTES);
   for(const c of stageClients)sendEvent(c,ping,1e6);
   for(const c of listenClients)sendEvent(c,ping,1e6);
  },15000);
  heartbeatTimer.unref?.();
 }else if(!active&&heartbeatTimer){
  clearInterval(heartbeatTimer);heartbeatTimer=null;
 }
}
// Stage display: the live screen plus the operator's message, for screens facing the singers or the preacher. The message
// is kept in memory only: it is for this moment of the service, not for saving.
let stageMessage=null,stageFlashAt=0;const stageClients=new Set();
// The verse after a single verse on screen, so the preacher sees what comes next even when the deck ends there.
// It belongs to one screen (updated) and is only shown while that screen is still live.
let stageNextVerse={updated:0,value:null};
const stageNow=()=>stageState(state.live,stageMessage,{nextLines:settings().stageNextLines,nextVerse:stageNextVerse.updated===Number(state.live?.updated||0)?stageNextVerse.value:null,flashAt:stageFlashAt});
function broadcastStage(){
 if(!stageClients.size)return;
 const message='data: '+JSON.stringify(stageNow())+'\n\n';
 for(const client of stageClients)sendEvent(client,message,1e6);
}
// Sets or hides the stage message, or pulses attention flash, the same way for the studio and the phone. Callers then tell the stage screens.
function applyStageMessage(body){
 if(body?.flash===true){stageFlashAt=Date.now();return;}
 if(body?.message===undefined&&typeof body?.hidden==='boolean'){if(stageMessage)stageMessage={...stageMessage,hidden:body.hidden,at:body.hidden?stageMessage.at:Date.now()};}
 else{const text=cleanStageMessage(body?.message);stageMessage=text?{text,at:Date.now(),hidden:false}:null;}
}
// Next verses already looked up, so stepping back and forth reads the Bible files once. The oldest is dropped past 20.
const nextVerseCache=new Map();
async function nextVerseFor(version,point,secondVersion){
 const key=version+':'+point.bookId+':'+point.chapter+':'+point.verse+':'+secondVersion;
 if(nextVerseCache.has(key))return nextVerseCache.get(key);
 const next=await bibleLookup.adjacent(version,point,1);
 let value=null;
 if(next?.text){
  let second='';
  // The second version comes only from an installed Bible too; if it lacks the verse, the stage shows the first alone.
  const verse=next.verses?.[0];
  if(secondVersion&&verse?.book_id){
   try{second=(await bibleLibrary.passage(secondVersion,{bookId:verse.book_id,chapter:verse.chapter,verse:verse.verse})).verses[0]?.text||'';}catch{}
  }
  value={reference:next.reference,text:next.text,second};
 }
 nextVerseCache.set(key,value);
 while(nextVerseCache.size>20)nextVerseCache.delete(nextVerseCache.keys().next().value);
 return value;
}
// Looks up the next verse when the screen holds the last slide of the deck and it is a verse. Only Bibles installed
// on this computer are read, so the stage never waits on the internet. It never holds up the live screen.
async function refreshStageNextVerse(live){
 try{
  if(!stageClients.size&&!remote.stageScreens())return;
  if(!live||!Array.isArray(live.slides)||live.index!==live.slides.length-1)return;
  const slide=live.slides[live.index];if(!slide?.versePoint)return;
  const version=slideVersion(live,slide);if(!version||!await bibleLibrary.installed(version))return;
  const secondId=String(slide.second?.translation||'').toLowerCase(),secondVersion=secondId&&await bibleLibrary.installed(secondId)?secondId:'';
  const next=await nextVerseFor(version,slide.versePoint,secondVersion);
  // The screen may have moved on while the files were read.
  if(!next||Number(state.live?.updated||0)!==Number(live.updated||0))return;
  stageNextVerse={updated:Number(live.updated||0),value:{label:[next.reference,slide.translation].filter(Boolean).join(' · '),text:next.text,second:next.second}};
  broadcastStage();(remote.stageScreensChanged||remote.stageChanged)();
 }catch{}
}
const allowed=new Map([['/','index.html'],['/index.html','index.html'],['/output.html','output.html'],['/output.mjs','output.mjs'],['/markdown.mjs','markdown.mjs'],['/slide-render.mjs','slide-render.mjs'],['/studio-slides.mjs','studio-slides.mjs'],['/studio-songs.mjs','studio-songs.mjs'],['/undo.mjs','undo.mjs'],['/live-lyric.mjs','live-lyric.mjs'],['/phonetic.mjs','phonetic.mjs'],['/app.js','app.js'],['/refresh.mjs','refresh.mjs'],['/fit.mjs','fit.mjs'],['/reference.mjs','reference.mjs'],['/lowerthird.mjs','lowerthird.mjs'],['/versification.mjs','versification.mjs'],['/picker.mjs','picker.mjs'],['/bridge.mjs','bridge.mjs'],['/songs.mjs','songs.mjs'],['/versions.mjs','versions.mjs'],['/bolls.mjs','bolls.mjs'],['/readlimit.mjs','readlimit.mjs'],['/graphics.mjs','graphics.mjs'],['/core.mjs','core.mjs'],['/storage.mjs','storage.mjs'],['/yoruba.mjs','yoruba.mjs'],['/timer.mjs','timer.mjs'],['/library.mjs','library.mjs'],['/scripture.mjs','scripture.mjs'],['/verse-search.mjs','verse-search.mjs'],['/stage','stage.html'],['/stage.mjs','stage.mjs'],['/stage-page.mjs','stage-page.mjs'],['/stage.css','stage.css'],['/stage-setup.mjs','stage-setup.mjs'],['/listen-panel.mjs','listen-panel.mjs'],['/service-log-panel.mjs','service-log-panel.mjs'],['/notices-bar.mjs','notices-bar.mjs'],['/song-import.mjs','song-import.mjs'],['/getting-started.mjs','getting-started.mjs'],['/listen-worklet.js','listen-worklet.js'],['/update-setup.mjs','update-setup.mjs'],['/styles.css','styles.css'],['/fonts.css','fonts.css'],...FONT_FILES.map(name=>['/'+name,name]),['/palette.mjs','palette.mjs'],['/settings-extras.mjs','settings-extras.mjs'],['/obs-scenes.mjs','obs-scenes.mjs'],['/saved-graphics.mjs','saved-graphics.mjs'],['/wordlight-obs-companion.zip','wordlight-obs-companion.zip']]);
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.zip':'application/zip','.woff2':'font/woff2'};
// Pre-compressed static asset cache (ETag + br/gzip + 304). Packaged builds stay cached in RAM;
// dev checkouts re-stat files at most once per second so edits appear immediately.
const staticCache=new Map(),COMPRESSIBLE=new Set(['.html','.js','.mjs','.css']);
async function readStaticAsset(filename){
 const file=path.join(root,'dist',filename),ext=path.extname(filename),now=Date.now();
 let cached=staticCache.get(filename);
 if(cached){
  if(APP_BUILD!=='dev'||now-cached.checked<1000)return cached;
  const info=await stat(file);
  if(info.mtimeMs===cached.mtimeMs&&info.size===cached.size){cached.checked=now;return cached;}
 }
 const [info,raw]=await Promise.all([stat(file),readFile(file)]);
 const etag='"'+createHash('sha256').update(raw).digest('hex').slice(0,16)+'"';
 const compressible=COMPRESSIBLE.has(ext)&&raw.length>=512;
 cached={
  mtimeMs:info.mtimeMs,size:info.size,checked:now,etag,compressible,
  type:types[ext]||'application/octet-stream',raw,br:null,gzip:null
 };
 staticCache.set(filename,cached);
 return cached;
}
function encodedAsset(asset,enc){
 if(!asset.compressible||!enc)return asset.raw;
 if(enc==='br')return asset.br||=brotliCompressSync(asset.raw,{params:{[zlibConstants.BROTLI_PARAM_QUALITY]:5}});
 if(enc==='gzip')return asset.gzip||=gzipSync(asset.raw,{level:6});
 return asset.raw;
}
async function handle(req,res){
 const hosts=new Set(['127.0.0.1:'+port,'localhost:'+port]);if(!hosts.has(req.headers.host)){json(res,403,{error:'Use the local Wordlight address.'});return;}
 let url;try{url=new URL(req.url,'http://127.0.0.1:'+port);}catch{json(res,400,{error:'Invalid URL'});return;}
 if(url.pathname.startsWith('/api/bridge/')){await handleBridge(req,res,url);return;}
 if(url.pathname==='/api/songs'||url.pathname.startsWith('/api/songs/')){await handleSongs(req,res,url);return;}
 if(url.pathname.startsWith('/api/bible/')){await handleBible(req,res,url);return;}
 if(url.pathname.startsWith('/api/catalog/')){await handleCatalog(req,res,url);return;}
 if(url.pathname.startsWith('/api/remote/')){await remote.handleAdmin(req,res,url);return;}
 if(url.pathname==='/api/bibles'||url.pathname.startsWith('/api/bibles/')){await handleBibles(req,res,url);return;}
 // Identity for launchers: which app and version answers on this port.
 // Memory in MB and minutes running, so a long service can be checked (tools/soak.mjs reads them too).
 if(req.method==='GET'&&url.pathname==='/api/health'){const m=process.memoryUsage();json(res,200,{app:'wordlight',version:APP_VERSION,build:APP_BUILD,preview:APP_PREVIEW,
  memory:{rssMB:Math.round(m.rss/1e6),heapMB:Math.round(m.heapUsed/1e6)},upMinutes:Math.round(process.uptime()/60)});return;}
 // Quit from the Stop Wordlight launcher or the local studio: pending saves finish first. Local, JSON only.
 if(req.method==='POST'&&url.pathname==='/api/app/quit'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'Only the local studio can quit Wordlight.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  json(res,200,{ok:true});
  server.close();clearAutoHideTimers();listener.stop();obsWs.close();await remote.close();await remote.idle();await Promise.allSettled([stateQueue,writes,assetQueue,settingsQueue,serviceLog.idle()]);await songSearch.close();songStore.close();setTimeout(()=>process.exit(0),100);return;
 }
 // Dated service log & clip markers (local studio only).
 if(url.pathname==='/api/service-log'||url.pathname.startsWith('/api/service-log/')){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'The service log is only available in the local studio.'});return;}
  try{
   if(url.pathname==='/api/service-log/days'&&req.method==='GET'){json(res,200,{days:await serviceLog.listDays()});return;}
   if(url.pathname==='/api/service-log'&&req.method==='GET'){await jsonFor(req,res,200,await serviceLog.summary(url.searchParams.get('date')||''));return;}
   if(url.pathname==='/api/service-log/mark'&&req.method==='POST'){
    if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
    let body;try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
    const entry=await serviceLog.markMoment(body?.label||'',state.live);
    json(res,200,{ok:true,entry});return;
   }
   json(res,404,{error:'Not found'});return;
  }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.message||'The service log could not be read.'});return;}
 }
 // Camera-only clear group: takes all stream overlays off in one press and restores them on the next.
 if(url.pathname==='/api/camera-only'&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This is only available in the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body={};try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
  const wanted=typeof body?.on==='boolean'?body.on:null;
  json(res,200,await toggleCameraOnly(wanted));return;
 }
 if(url.pathname==='/api/diagnostics'||url.pathname==='/api/backups'||url.pathname.startsWith('/api/backups/')||url.pathname.startsWith('/api/obs/')){await handleLocalAdmin(req,res,url);return;}
 if(url.pathname.startsWith('/api/projector/')){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'Only the local studio can change the projector.'});return;}
  // The connected screens and the one chosen in Settings, for the display picker. Reading them changes nothing.
  if(url.pathname==='/api/projector/screens'){
   if(req.method!=='GET'){json(res,405,{error:'Method not allowed.'});return;}
   try{json(res,200,{screens:await projector.listScreens(),preferred:settings().projectorDisplay||''});}
   catch(err){json(res,err.status||500,{error:err.status?err.message:'The screens could not be listed.'});}
   return;
  }
  if(req.method!=='POST'){json(res,405,{error:'Method not allowed.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  try{
   if(url.pathname==='/api/projector/open'){json(res,200,viewers.projector?{ok:true,already:true}:await projector.open(settings().projectorDisplay||''));return;}
   if(url.pathname==='/api/projector/close'){json(res,200,await projector.close());return;}
   if(url.pathname==='/api/projector/reload'){const message='data: '+JSON.stringify({reload:'projector'})+'\n\n';for(const client of clients)sendEvent(client,message,STUDIO_UNREAD_BYTES);json(res,200,{ok:true,windows:viewers.projector});return;}
   json(res,404,{error:'Not found'});return;
  }catch(err){json(res,err.status||500,{error:err.status?err.message:'The projector could not be changed.'});return;}
 }
 if(url.pathname==='/api/assets'||url.pathname.startsWith('/api/assets/')){await handleAssets(req,res,url);return;}
 // Output pages (OBS, the projector) ask for the screen only, so a large library is never sent to each of them.
 if(req.method==='GET'&&url.pathname==='/api/state'){await jsonFor(req,res,200,url.searchParams.get('only')==='live'?{app:state.app,live:state.live,serverNow:Date.now()}:{...state,writeId:lastWriteId,cameraOnly:!!cameraOnlyRestore,serverNow:Date.now()});return;}
 if(req.method==='GET'&&url.pathname==='/api/events'){
  const view=['output','lower','graphics'].includes(url.searchParams.get('view'))?url.searchParams.get('view'):'studio',isProjector=view==='output'&&url.searchParams.has('projector'),isWindow=view==='output'&&!isProjector&&url.searchParams.has('window');
  const wantsDelta=url.searchParams.get('delta')==='1';
  viewers[view]++;if(isProjector)viewers.projector++;if(isWindow)viewers.window++;
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Content-Type-Options':'nosniff'});
  // "retry" makes a page that lost the stream try again after half a second, not the browser's usual three.
  res.write('retry: 500\ndata: '+JSON.stringify({live:state.live,serverNow:Date.now(),settings:settings(),build:APP_BUILD,...(view==='studio'?{obs:obsWs.status(),viewers:{...viewers},cameraOnly:!!cameraOnlyRestore,...(saveProblem?{saveProblem:true}:{})}:{})})+'\n\n');
  clients.add(res);if(wantsDelta)deltaClients.add(res);if(view==='studio')studioClients.add(res);
  scheduleViewersPush();
  syncHeartbeat();
  req.on('close',()=>{clients.delete(res);deltaClients.delete(res);studioClients.delete(res);viewers[view]--;if(isProjector)viewers.projector--;if(isWindow)viewers.window--;scheduleViewersPush();syncHeartbeat();});return;
 }
 if(req.method==='GET'&&url.pathname==='/stage/events'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Content-Type-Options':'nosniff'});
  res.write('retry: 1000\ndata: '+JSON.stringify(stageNow())+'\n\n');stageClients.add(res);
  syncHeartbeat();refreshStageNextVerse(state.live);
  req.on('close',()=>{stageClients.delete(res);syncHeartbeat();});return;
 }
 // The stage message: read it and the number of stage screens, or set it (an empty text clears it). {hidden:true} takes
 // it off the stage screens but keeps it, and {hidden:false} shows it again. Local studio only.
 if(url.pathname==='/api/stage'&&req.method==='GET'){json(res,200,{message:stageMessage,flashAt:stageFlashAt,screens:stageClients.size+remote.stageScreens()});return;}
 if(url.pathname==='/api/stage'&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,2000);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
  applyStageMessage(body);broadcastStage();remote.stageChanged();
  json(res,200,{message:stageMessage,flashAt:stageFlashAt,screens:stageClients.size+remote.stageScreens()});return;
 }
 // Updates (local studio only): status, check now, download, restart into the update, go back to the previous version.
 if(url.pathname==='/api/update'&&req.method==='GET'){json(res,200,await updater.status());return;}
 if(url.pathname.startsWith('/api/update/')&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  const action=url.pathname.slice('/api/update/'.length);
  try{
   if(action==='check'){json(res,200,await updater.check());return;}
   if(action==='download'){json(res,200,await updater.download());return;}
   if(action==='restart'){await updater.restart();json(res,200,{restarting:true});return;}
   if(action==='back'){await updater.goBack();json(res,200,{restarting:true});return;}
   json(res,404,{error:'Not found'});
  }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.message||'The update failed.'});}
  return;
 }
 // Verse listening (local studio only): its state and stream, the one-time download, start and stop, and the audio
 // the studio captures (16 kHz mono 16-bit, a quarter of a second at a time).
 if(url.pathname==='/api/listen'&&req.method==='GET'){json(res,200,listener.state());return;}
 if(url.pathname==='/api/listen/events'&&req.method==='GET'){
  res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Content-Type-Options':'nosniff'});
  res.write('retry: 2000\ndata: '+JSON.stringify(listener.state())+'\n\n');listenClients.add(res);
  syncHeartbeat();req.on('close',()=>{listenClients.delete(res);syncHeartbeat();});return;
 }
 if(url.pathname.startsWith('/api/listen/')&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  const action=url.pathname.slice('/api/listen/'.length);
  try{
   if(action==='audio'){
    if(req.headers['content-type']!=='application/octet-stream'){json(res,415,{error:'Send audio as application/octet-stream.'});return;}
    const parts=[];let size=0;for await(const part of req){size+=part.length;if(size>64000){json(res,413,{error:'Too large.'});return;}parts.push(part);}
    json(res,200,listener.audio(Buffer.concat(parts)));return;
   }
   if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
   if(action==='install'){json(res,202,await listener.install());return;}
   if(action==='start'){json(res,200,listener.start());return;}
   if(action==='stop'){json(res,200,listener.stop());return;}
   if(action==='clear'){json(res,200,listener.clear());return;}
   if(action==='remove'){json(res,200,await listener.remove());return;}
   json(res,404,{error:'Not found'});
  }catch(err){json(res,err.status>=400&&err.status<600?err.status:500,{error:err.message||'Listening did not work.'});}
  return;
 }
 // Notices for the operator (local studio only): updates installed or refused, shows opened from a backup.
 if(url.pathname==='/api/notices'&&req.method==='GET'){json(res,200,{notices:await readNotices(dataDir)});return;}
 if(url.pathname==='/api/notices/dismiss'&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,1000);}catch{json(res,400,{error:'Invalid JSON.'});return;}
  json(res,200,{notices:await dismissNotice(dataDir,String(body?.id||''))});return;
 }
 if(url.pathname==='/api/settings'&&req.method==='GET'){json(res,200,settings());return;}
 if(url.pathname==='/api/settings'&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,60000);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
  try{json(res,200,await changeSettings(body));}catch{json(res,500,{error:'The settings could not be saved.'});}return;
 }
 // The lower third's on/off switch, for the church scene buttons and other local tools. The studio and phone have their own.
 if(url.pathname==='/api/lower-third'&&req.method==='POST'){
  const origin=req.headers.origin;if(origin&&!localOrigins().includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  let body;try{body=await readJSON(req,1000);}catch(err){json(res,err.status||400,{error:err.status?'Too large.':'Invalid JSON.'});return;}
  if(typeof body?.visible!=='boolean'){json(res,400,{error:'Choose on or off.'});return;}
  await commitLive(({live})=>{const cur=cleanLowerThird(live.lowerThird);return cur.visible===body.visible&&!cur.autoHidden?null:{...live,lowerThird:{...cur,visible:body.visible,autoHidden:false},updated:Math.max(Date.now(),Number(live.updated||0)+1)};});
  json(res,200,{ok:true,visible:body.visible});return;
 }
 if(req.method==='POST'&&url.pathname==='/api/state'){
  const origin=req.headers.origin;if(origin&&!['http://127.0.0.1:'+port,'http://localhost:'+port].includes(origin)){json(res,403,{error:'This request must come from the local studio.'});return;}
  if(!req.headers['content-type']?.startsWith('application/json')){json(res,415,{error:'JSON is required.'});return;}
  try{
   let body;try{body=await readBytes(req,25_000_000);}catch(err){if(err.status!==413)throw err;json(res,413,{error:'Session is too large.'});return;}
   const update=JSON.parse(body);
   let answer={ok:true},screenSaved=null;
   await inStateQueue(async()=>{
    // A tab that has not seen the newest library must not replace it. Its base is the save it last knew about.
    if(update.library&&Number(update.baseSavedAt)!==Number(state.library?.savedAt||0)){answer={stale:true};return;}
    // A change made from an older screen must not undo a newer one. base is the screen it was made from: it is refused
    // if a part it touches has changed since, so a timer started meanwhile never holds up the next slide. Without a
    // base only its own time can be compared. Hide and Blackout are never refused: they go on top of the newer screen.
    const current=Number(state.live?.updated||0),based=update.base!==undefined,change=update.live||update.liveOp;
    if(change){
     const parts=update.live?(Array.isArray(update.live.slides)&&sameDeck(update.live,state.live)?['screen','look']:['screen']):liveOpParts(change);
     if(based?!freshSince(state.live,update.base,parts):Number.isFinite(Number(change.updated))&&Number(change.updated)<=current){
      const hide=update.live?null:lateHide(state.live,change,update.base);
      if(hide)update.liveOp=hide;
      else if(!update.library&&!update.draft){answer={ok:true,superseded:true};return;}
      else{delete update.live;delete update.liveOp;}
     }
    }
    // This computer's clock numbers the screens. A laptop's own time is used only when it gave no base, and never more
    // than a minute ahead, so a fast clock cannot number the screens far into the future.
    const ownTime=based?NaN:Number(change?.updated),stamp=Math.max(Number.isFinite(ownTime)?Math.min(ownTime,Date.now()+60000):Date.now(),current+1);
    let nextLibrary=state.library,nextDraft=state.draft,nextLive=state.live,liveOpToSend=null;
    if(update.library){nextLibrary=cleanLibrary(update.library);nextDraft=activeShow(nextLibrary).draft;}
    else if(update.draft){nextDraft=cleanDraft(update.draft);nextLibrary=cleanLibrary(state.library);activeShow(nextLibrary).draft=nextDraft;}
    if(update.live){
     if(!validLive(update.live))throw new Error('Invalid live slide data.');
     nextLive={...update.live,graphics:cleanGraphics(update.live.graphics),standby:cleanStandby(update.live.standby),blankBlack:!!(update.live.blank&&update.live.blankBlack),clearText:!!(!update.live.blank&&update.live.clearText),updated:stamp};
     if(nextLive.timer!==undefined)nextLive.timer=settleTimer(state.live.timer,nextLive.timer,update.clientNow);
     // A timer, lower third, graphic or standby screen changed since the base stays as it is now.
     if(based)for(const part of ['timer','lowerThird','graphics','standby'])if(!freshSince(state.live,update.base,[part]))nextLive[part]=state.live[part];
     nextLive=prepareLive(state.live,nextLive,false);
    }
    else if(update.liveOp){
     const rawOp=update.liveOp;
     const cleanOp={...rawOp,base:current,updated:stamp};
     if(cleanOp.timer!==undefined)cleanOp.timer=settleTimer(state.live.timer,cleanOp.timer,update.clientNow);
     if(cleanOp.lowerThird!==undefined)cleanOp.lowerThird=cleanLowerThird({...cleanOp.lowerThird,autoHidden:false});
     if(cleanOp.graphics!==undefined)cleanOp.graphics=cleanGraphics(cleanOp.graphics);
     if(cleanOp.standby!==undefined)cleanOp.standby=cleanStandby(cleanOp.standby);
     if(cleanOp.blankBlack!==undefined)cleanOp.blankBlack=!!cleanOp.blankBlack;
     if(cleanOp.clearText===true&&state.live.blank&&cleanOp.blank!==false)cleanOp.clearText=false;
     if(cleanOp.clearText!==undefined)cleanOp.clearText=!!cleanOp.clearText;
     const applied=applyLiveOp(state.live,cleanOp);
     if(!applied||!validLive(applied))throw new Error('Invalid live delta.');
     const prepared=prepareLive(state.live,applied,cleanOp.lowerThird!==undefined);
     nextLive=prepared;
     liveOpToSend=prepared!==applied?{...cleanOp,lowerThird:prepared.lowerThird}:cleanOp;
    }
    else nextLive=wordsOnLive(state.live,state.library,nextLibrary);
    noteLive(state.live,nextLive);
    const previous=state,previousWrite=lastWriteId;state={app:'wordlight',library:nextLibrary,draft:nextDraft,live:nextLive};if(update.library)lastWriteId=String(update.writeId||'').slice(0,64);
    // A screen change goes out first: a locked or full disk must never stop the projector. Shows are saved first,
    // because a library that could not be written must not be reported as saved.
    if((update.live||update.liveOp)&&!update.library&&!update.draft){broadcast(liveOpToSend,previous.live);
     // base, and the change as it was made here, let the sender see whether another change went in just before its own.
     // The save is waited for outside the queue, so a Hide or Blackout pressed meanwhile is never held up by it.
     answer={ok:true,updated:nextLive.updated,base:current,...(liveOpToSend?{liveOp:liveOpToSend}:{timer:nextLive.timer})};screenSaved=keepScreen();return;}
    // A disk that refused the save is the companion's problem, not a bad request, so it is answered with 500.
    try{await persist();}catch(err){state=previous;lastWriteId=previousWrite;throw Object.assign(new Error('Your session could not be saved to disk.'),{status:500});}
    if(update.library||update.draft){remote.showsChanged?.();announceShowsSaved();}
    if(nextLive!==previous.live)broadcast(liveOpToSend||diffLiveOp(previous.live,nextLive),previous.live);
   });
   if(screenSaved)answer.saveFailed=!await screenSaved;
   if(answer.stale){json(res,409,{error:'Another tab saved newer changes.',stale:true,savedAt:Number(state.library?.savedAt||0),writeId:lastWriteId});return;}
   json(res,200,answer);return;
  }catch(err){json(res,err.status||400,{error:err.message||'Invalid session.'});return;}
 }
 if(req.method!=='GET'&&req.method!=='HEAD'){json(res,405,{error:'Method not allowed.'});return;}
 const viewParam=url.searchParams.get('view');
 const isOutputRoute=(url.pathname==='/'||url.pathname==='/index.html')&&['output','lower','graphics'].includes(viewParam);
 const filename=isOutputRoute?'output.html':allowed.get(url.pathname);
 if(!filename){json(res,404,{error:'Not found'});return;}
 try{
  const asset=await readStaticAsset(filename);
  const baseHeaders={'Content-Type':asset.type,'Cache-Control':'no-cache','ETag':asset.etag,'Vary':'Accept-Encoding','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
  if(req.headers['if-none-match']===asset.etag){res.writeHead(304,baseHeaders);res.end();return;}
  const enc=pickEncoding(req);
  const body=encodedAsset(asset,enc);
  const headers={...baseHeaders,'Content-Length':body.length,...(body!==asset.raw?{'Content-Encoding':enc}:{})};
  res.writeHead(200,headers);res.end(req.method==='HEAD'?undefined:body);
 }catch{json(res,404,{error:'File not found'});}
}
// Phone remote (opt-in, its own port). It reads shows and the live screen, and changes the screen only through
// commitLive, so OBS outputs, studios and saved state stay in step. Its settings are changed through /api/remote/*.
for(const file of ['remote-setup.mjs','qr.mjs'])allowed.set('/'+file,file);
// The phone remote's screen changes: change(state) decides the new screen inside the session queue (or returns nothing
// to leave it alone). A failed save puts the previous state back.
// The phone is answered once the screen is saved, but the save is waited for outside the queue, so a Hide or Blackout
// from a studio is never held up by it.
async function commitLive(change){let saved=null;await inStateQueue(async()=>{const prev=state.live,raw=change(state);if(!raw)return;const prevLt=cleanLowerThird(prev.lowerThird),rawLt=cleanLowerThird(raw.lowerThird);const explicitLt=prevLt.visible!==rawLt.visible||prevLt.autoHideSeconds!==rawLt.autoHideSeconds;const live=prepareLive(prev,{...raw,clearText:!!(!raw.blank&&raw.clearText)},explicitLt);state={...state,live:noteLive(prev,live)};broadcast(diffLiveOp(prev,live),prev);saved=keepScreen();});if(saved)await saved;}
// The screen has already changed when this runs. A failed save keeps trying, and open studios are told.
let saveRetry=null,saveProblem=false;
const SAVE_WAIT_MS=2000;
function announceSave(problem){if(problem===saveProblem)return;saveProblem=problem;if(!studioClients.size)return;const message='data: '+JSON.stringify({saveProblem:problem})+'\n\n';for(const client of studioClients)sendEvent(client,message,STUDIO_UNREAD_BYTES);}
let saving=null,saveAgain=false;
function saveNewest(){
 if(saving){saveAgain=true;return saving;}
 saving=persistLive().then(()=>{announceSave(false);return true;},err=>{
  console.error('The screen changed but could not be saved: '+(err?.message||err));announceSave(true);
  if(!saveRetry)saveRetry=setTimeout(()=>{saveRetry=null;saveNewest();},5000);
  return false;
 }).then(saved=>{saving=null;if(!saveAgain)return saved;saveAgain=false;return saveNewest();});
 return saving;
}
// A slide is answered once it is safely on disk. While saves are known to be failing, nothing waits for them, so a
// locked or full disk never holds up the next slide.
const keepScreen=()=>{const saved=saveNewest();return saveProblem?true:Promise.race([saved,new Promise(resolve=>setTimeout(resolve,SAVE_WAIT_MS,true))]);};
const projector=createProjector({url:'http://127.0.0.1:'+port+'/?view=output&projector=1',dataDir});
const updater=createUpdater({root,dataDir,version:APP_VERSION,build:APP_BUILD,port});
const bibleLookup=createBibleLookup({bibles:bibleLibrary,apiBible,search:bibleSearch});
// The phone can set the stage message too. remote-server.mjs tells its own stage screens and phones after set().
const stageControl={get:()=>stageMessage,set(body){applyStageMessage(body);broadcastStage();return {message:stageMessage,screens:stageClients.size+remote.stageScreens()};}};
// OBS scene sync over OBS WebSocket: off until turned on in Settings. It never holds up or stops the companion.
const obsWs=createObsWs({dataDir,onStatusChange:broadcastObsStatus});
// Dated service log: writes after live changes so disk work never delays slides; reads OBS stream elapsed time when connected.
const serviceLog=createServiceLog({dataDir,getStreamMs:()=>obsWs.getStreamElapsedMs()});
const remote=createRemote({getState:()=>state,getViewers:()=>({...viewers}),commitLive,dataDir,root,localOrigins,bible:bibleLookup,stage:()=>stageNow(),stageControl,cameraOnly:{get:()=>!!cameraOnlyRestore,toggle:toggleCameraOnly},markMoment:(label)=>serviceLog.markMoment(label,state.live),onStageConnect:()=>refreshStageNextVerse(state.live),findSongs,readSong,settings:{get:settings,change:changeSettings}});
// Any unexpected failure answers this request with an error instead of stopping the companion.
const server=http.createServer((req,res)=>{handle(req,res).catch(err=>{console.error(err?.message||err);if(!res.headersSent)json(res,500,{error:'The companion hit an error. Try again.'});else res.end();});});
server.on('error',err=>{if(err.code==='EADDRINUSE')console.error('Wordlight is already running, or port '+port+' is in use. Open http://127.0.0.1:'+port);else console.error(err.message);process.exitCode=1;});
await loadSettings();
// An EasyWorship import cut short by a crash or power cut leaves its temporary folder; it is cleared at the next start.
readdir(dataDir).then(names=>Promise.all(names.filter(n=>/^easyworship-\d+(-[0-9a-f]+)?$/.test(n)).map(n=>rm(path.join(dataDir,n),{recursive:true,force:true,maxRetries:5})))).catch(()=>{});
server.listen(port,'127.0.0.1',()=>{
 bibleLibrary.seedMissing().catch(err=>console.error('Seed Bibles: '+(err?.message||err)));
 // Opens (or migrates once from legacy JSON files) the SQLite songbook without loading every song into RAM.
 songSearch.warm().catch(err=>console.error('Song library: '+(err?.message||err)));
 // Verse search builds its word index a little later, so it never slows the start, and is ready before it is needed.
 setTimeout(()=>bibleSearch.warm().catch(err=>console.error('Verse search: '+(err?.message||err))),8000).unref();
 const url='http://127.0.0.1:'+port;
 console.log('Wordlight is ready: '+url);console.log('OBS full screen: '+url+'/?view=output&obs=1');console.log('OBS lower third: '+url+'/?view=lower&obs=1');console.log('Keep this app running during projection. Press Ctrl+C to stop.');
 // The phone remote starts only after the companion itself is running, and only if it was turned on. If it cannot
 // start, the studio and OBS outputs keep running.
 remote.start().catch(err=>console.error('The phone remote could not start: '+(err?.message||err)));
 try{obsWs.start().catch(err=>console.error('OBS scene sync could not start: '+(err?.message||err)));}catch(err){console.error('OBS scene sync could not start: '+(err?.message||err));}
 // A verse left on screen at the last close gets its next-verse preview back.
 refreshStageNextVerse(state.live);
 updater.schedule();
 if(process.argv.includes('--open')){
  if(process.platform==='win32')spawn('explorer.exe',[url],{stdio:'ignore',windowsHide:true}).unref();
  else spawn(process.platform==='darwin'?'open':'xdg-open',[url],{stdio:'ignore'}).unref();
 }
});
// Ctrl+C: every open stream is ended (server.close() would otherwise wait for them), listening stops, and the phone
// remote closes before the companion does.
process.on('SIGINT',async()=>{
 server.close(()=>process.exit(0));
 for(const set of [clients,stageClients,listenClients])for(const res of set)res.end();
 clearAutoHideTimers();
 listener.stop();
 obsWs.close();
 await remote.close().catch(()=>{});
 await serviceLog.idle();
 await songSearch.close();
 songStore.close();
 server.closeAllConnections?.();
 setTimeout(()=>process.exit(0),2000).unref();
});
