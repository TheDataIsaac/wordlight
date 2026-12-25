// An optional connected song catalog: an invite-only song server run by someone else, used only by the local companion.
// Nothing is contacted until a connection code (or an address and key) is saved in Settings. The key stays in this
// process: it comes from catalog.json in the data folder, or WORDLIGHT_CATALOG_URL and WORDLIGHT_CATALOG_KEY, is sent
// only to that server, and is never returned. Songs opened from the catalog are kept in memory only, never in songs.db.
import {readFile,writeFile,rename,unlink,mkdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import path from 'node:path';
import {cleanSong,asksCatalog} from './dist/songs.mjs';
import {readLimitedJSON} from './dist/readlimit.mjs';

const STATUS_TIMEOUT_MS=5000,SEARCH_TIMEOUT_MS=4000,SONG_TIMEOUT_MS=6000;
// A catalog refuses searches longer than QUERY_MAX.
const QUERY_MAX=120,SEARCH_LIMIT=20,SEARCH_CACHE_MS=60_000,SEARCH_CACHE_MAX=20;
const SONG_CACHE_MS=6*60*60_000,SONG_CACHE_MAX=40;
const CATALOG_ID=/^cat:wl-[a-z0-9-]{8,60}$/;
const LIMIT_FIELDS=['songsPerDay','songsPerMonth','usedToday','usedThisMonth','searchesPerHour','searchesThisHour'];
const fail=(status,message)=>Object.assign(new Error(message),{status});
// Text from the catalog: control characters dropped, whitespace tidied, never longer than max.
const clean=(value,max)=>typeof value==='string'?value.replace(/[\u0000-\u001f\u007f]+/g,' ').trim().slice(0,max):'';

// What to say when the catalog's limit is reached. Only its code and wait time are read: the server's own message is
// never shown, because a broken or hostile server could put anything in it, even the key.
function limitMessage(body){
 const seconds=body?.retryAfterSec,many=(n,unit)=>n+' '+unit+(n===1?'':'s');
 switch(body?.code){
  case 'daily_limit':return "Daily song catalog limit reached. Songs already in today's show still work.";
  case 'monthly_limit':return 'Monthly song catalog limit reached. Songs already in your show still work.';
  case 'search_limit':return 'Hourly song catalog search limit reached. Try again '+(Number.isInteger(seconds)&&seconds>0&&seconds<=86400?'in '+(seconds<60?many(seconds,'second'):many(Math.ceil(seconds/60),'minute')):'later')+'.';
  default:return 'Too many song catalog requests. Wait a moment and try again.';
 }
}

export const catalogId=id=>typeof id==='string'&&CATALOG_ID.test(id);

const httpAllowed=env=>env.WORDLIGHT_CATALOG_ALLOW_HTTP==='1';
// The server's address, without a trailing slash. Only https, so the key is never sent in the clear; plain http is for
// tests on this computer.
function cleanUrl(raw,allowHttp){
 let url;try{url=new URL(String(raw??'').trim());}catch{throw fail(400,'That is not a web address. It should start with https://');}
 const local=allowHttp&&url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname);
 if(url.protocol!=='https:'&&!local)throw fail(400,'The song catalog address must start with https://');
 if(url.username||url.password||url.href.length>500)throw fail(400,'That song catalog address cannot be used.');
 return url.origin+url.pathname.replace(/\/+$/,'');
}
function cleanKey(raw){
 const key=typeof raw==='string'?raw.trim():'';
 if(!key)throw fail(400,'Enter the key for the song catalog.');
 if(!/^[\x21-\x7e]{1,300}$/.test(key))throw fail(400,'That does not look like a song catalog key.');
 return key;
}
// A connection code is "wlc1:" and base64url JSON {u: address, k: key}. Spaces and line breaks picked up while the code
// was copied from a message are ignored.
export function parseConnectionCode(raw,{allowHttp=httpAllowed(process.env)}={}){
 const text=String(raw??'').replace(/\s+/g,'');
 if(!text)throw fail(400,'Paste the connection code first.');
 const packed=/^wlc1:([A-Za-z0-9_-]+)={0,2}$/i.exec(text)?.[1];
 let data=null;if(packed&&text.length<=2000)try{data=JSON.parse(Buffer.from(packed,'base64url').toString('utf8'));}catch{}
 if(!data||typeof data!=='object'||typeof data.u!=='string'||typeof data.k!=='string')throw fail(400,'That is not a complete connection code. Copy all of it, starting with wlc1:, and try again.');
 return {url:cleanUrl(data.u,allowHttp),key:cleanKey(data.k)};
}

// One search result, with only the fields Wordlight shows. Anything without a proper id and name is left out.
function cleanItem(raw){
 if(!catalogId(raw?.id)||!clean(raw.name,300))return null;
 const item={id:raw.id,name:clean(raw.name,300),artist:clean(raw.artist,300),category:clean(raw.category,200),source:'catalog',status:['book','checked','reserve'].includes(raw.status)?raw.status:''};
 if(['heard','close'].includes(raw.match))item.match=raw.match;
 for(const [key,max] of [['section',60],['line',500],['nextLine',500]]){const value=clean(raw[key],max);if(value)item[key]=value;}
 for(const key of ['position','page'])if(Number.isInteger(raw[key])&&raw[key]>=0)item[key]=raw[key];
 if(raw.preview&&typeof raw.preview==='object'){
  const order=Array.isArray(raw.preview.order)?raw.preview.order.map(x=>clean(x,60)).filter(Boolean).slice(0,20):[];
  item.preview={first:clean(raw.preview.first,500),second:clean(raw.preview.second,500),chorus:clean(raw.preview.chorus,500),order};
 }
 return item;
}
// Windows can refuse a file for a moment while another program (an antivirus scan, an indexer) holds it.
async function retryBusy(work){
 for(let attempt=0;;attempt++){
  try{return await work();}
  catch(err){if(attempt>=4||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;await new Promise(r=>setTimeout(r,150*(attempt+1)));}
 }
}

export function createSongCatalog({dataDir,env=process.env,request=fetch}){
 const file=path.join(dataDir,'catalog.json'),allowHttp=httpAllowed(env);
 const searches=new Map(),songs=new Map(),opening=new Map();
 // connection goes up with every connect, switch or disconnect, so an answer from the earlier one is never kept.
 let saved=null,limits=null,lastError='',connection=0,changes=Promise.resolve();
 const inOrder=task=>{const run=changes.then(task);changes=run.catch(()=>{});return run;};
 function forget(){connection++;searches.clear();songs.clear();opening.clear();limits=null;lastError='';}

 // Both environment settings together replace the saved address and key; a saved key is never sent to another address.
 const fromEnv=()=>{
  if(!env.WORDLIGHT_CATALOG_URL||!env.WORDLIGHT_CATALOG_KEY)return null;
  try{return {url:cleanUrl(env.WORDLIGHT_CATALOG_URL,allowHttp),key:cleanKey(env.WORDLIGHT_CATALOG_KEY)};}catch{return null;}
 };
 async function load(){
  if(!saved){
   let data=null;try{data=JSON.parse(await retryBusy(()=>readFile(file,'utf8')));}catch{}
   saved??=data&&typeof data==='object'&&!Array.isArray(data)?data:{};
  }
  let server=fromEnv();
  if(!server&&saved.url)try{server={url:cleanUrl(saved.url,allowHttp),key:cleanKey(saved.key)};}catch{}
  return {...server,configured:!!server,enabled:!!server&&saved.enabled!==false,church:clean(saved.church,120)};
 }
 async function save(next){
  await mkdir(dataDir,{recursive:true});
  const tmp=file+'.'+process.pid+'.'+randomBytes(4).toString('hex')+'.tmp';
  try{await writeFile(tmp,JSON.stringify(next),{mode:0o600});await retryBusy(()=>rename(tmp,file));}catch(err){await unlink(tmp).catch(()=>{});throw err;}
  saved=next;
 }

 // signal is the caller's own (the operator typed on); its abort is passed back as it is, not as a catalog problem.
 async function call({url,key},pathname,timeoutMs,{signal,bytes=1e6}={}){
  const timeout=AbortSignal.timeout(timeoutMs);let response,body=null;
  try{
   // A redirect is refused, so the key only ever goes to the address it belongs to.
   response=await request(url+pathname,{headers:{authorization:'Bearer '+key,accept:'application/json'},redirect:'error',signal:signal?AbortSignal.any([signal,timeout]):timeout});
   try{body=await readLimitedJSON(response,bytes,'The song catalog’s answer');}catch(err){if(!(err instanceof SyntaxError))throw err;}
  }catch(err){
   if(signal?.aborted)throw signal.reason;
   if(err.status===413)throw fail(502,err.message);
   throw timeout.aborted?fail(504,'The song catalog did not answer in time. Check the internet connection and try again.'):fail(502,'Could not reach the song catalog. Check the internet connection and try again.');
  }
  if(response.ok&&body&&typeof body==='object')return body;
  if(response.status===401)throw fail(401,'The song catalog did not accept this key. Ask its administrator for a new connection code.');
  if(response.status===403)throw fail(403,'The song catalog has paused this key. Ask its administrator.');
  if(response.status===404)throw fail(404,'The song catalog does not have that.');
  if(response.status===429)throw fail(429,limitMessage(body));
  throw fail(502,'The song catalog returned an error ('+response.status+'). Try again shortly.');
 }
 // A search or song request on the connection in use. The last problem is kept for the status in Settings.
 async function ask(config,...args){
  const mine=connection;
  try{const body=await call(config,...args);if(mine===connection)lastError='';return body;}
  catch(err){if(mine===connection&&err.status)lastError=err.message;throw err;}
 }

 // The church name and usage from the catalog's status answer.
 async function readStatus(config){
  const body=await call(config,'/v1/status',STATUS_TIMEOUT_MS);
  if(body.ok!==true)throw fail(502,'That address did not answer like a song catalog. Check it and try again.');
  const usage=Object.fromEntries(LIMIT_FIELDS.filter(k=>Number.isFinite(body.limits?.[k])&&body.limits[k]>=0).map(k=>[k,body.limits[k]]));
  return {church:clean(body.church,120),limits:Object.keys(usage).length?usage:null};
 }
 // Names which key is in use by its public id part, never any of its secret.
 const keyHint=key=>{const id=/^(wlc_[A-Za-z0-9-]{1,40})_[^_]+$/.exec(key)?.[1];return id?id+'_…':'Saved';};

 async function status({refresh=false}={}){
  let config=await load();
  // Switched off means nothing is sent, not even to ask for the usage.
  if(refresh&&config.enabled){
   const mine=connection;
   try{
    const now=await readStatus(config);
    if(mine===connection){
     limits=now.limits;lastError='';
     if(now.church!==config.church)await inOrder(async()=>{if(mine===connection)await save({...saved,church:now.church});}).catch(()=>{});
    }
   }catch(err){if(mine===connection)lastError=err.message;}
   config=await load();
  }
  const {configured,enabled,url='',key=''}=config;
  return {configured,enabled,url,host:configured?new URL(url).host:'',church:configured?config.church:'',keyHint:configured?keyHint(key):'',limits:configured?limits:null,lastError:configured?lastError:''};
 }
 const refuseEnv=()=>{if(fromEnv())throw fail(409,'This computer sets the song catalog in WORDLIGHT_CATALOG_URL and WORDLIGHT_CATALOG_KEY. Change it there.');};
 // The catalog must accept the key before anything is saved, so a mistyped code never replaces a working connection.
 async function connect({code,url,key}={}){
  refuseEnv();
  const server=code!==undefined&&code!==''?parseConnectionCode(code,{allowHttp}):{url:cleanUrl(url,allowHttp),key:cleanKey(key)};
  const now=await readStatus(server);
  await inOrder(async()=>{await save({...server,church:now.church,enabled:true});forget();limits=now.limits;});
  return status();
 }
 async function setEnabled(enabled){
  await inOrder(async()=>{
   if(!(await load()).configured)throw fail(409,'No song catalog is connected.');
   await save({...saved,enabled:!!enabled});forget();
  });
  return status();
 }
 async function disconnect(){
  refuseEnv();
  await inOrder(async()=>{
   await retryBusy(()=>unlink(file)).catch(err=>{if(err.code!=='ENOENT')throw err;});
   saved={};forget();
  });
  return status();
 }

 // Songs by title or lyric line. A short query, or no connection, never reaches the network. The same search again
 // within a minute is answered from memory, so going back a letter does not use up the hourly searches.
 async function search(query,{limit=15}={},signal){
  const config=await load(),q=String(query??'').trim().slice(0,QUERY_MAX).replace(/[\ud800-\udbff]$/,'').trimEnd(),size=Math.min(SEARCH_LIMIT,Math.max(1,Math.floor(Number(limit))||15));
  if(!config.enabled||!asksCatalog(q))return {items:[],skipped:true};
  const cacheKey=size+'|'+q.toLowerCase(),hit=searches.get(cacheKey);
  if(hit&&Date.now()-hit.at<SEARCH_CACHE_MS)return hit.value;
  const mine=connection,body=await ask(config,'/v1/search?q='+encodeURIComponent(q)+'&limit='+size,SEARCH_TIMEOUT_MS,{signal});
  const seen=new Set(),items=(Array.isArray(body.items)?body.items:[]).map(cleanItem).filter(s=>s&&!seen.has(s.id)&&seen.add(s.id)).slice(0,size);
  const value={items,truncated:body.truncated===true};
  if(mine!==connection)return {items:[],skipped:true};
  searches.delete(cacheKey);searches.set(cacheKey,{at:Date.now(),value});
  while(searches.size>SEARCH_CACHE_MAX)searches.delete(searches.keys().next().value);
  return value;
 }

 // One song by its catalog id. Each fetch counts against the church's daily songs, so opened songs stay in memory for a
 // service, two requests for one song share a fetch, and a fetch already sent is finished even if its caller has gone.
 async function getSong(id,signal){
  if(!catalogId(id))throw fail(404,'That is not a song in the song catalog.');
  const config=await load();
  if(!config.enabled)throw fail(409,config.configured?'The song catalog is switched off. Turn it on in Settings to open this song.':'No song catalog is connected. Connect one in Settings to open this song.');
  signal?.throwIfAborted();
  const hit=songs.get(id);
  if(hit&&Date.now()-hit.at<SONG_CACHE_MS){songs.delete(id);songs.set(id,hit);return structuredClone(hit.song);}
  if(!opening.has(id)){
   const run=fetchSong(config,id).finally(()=>{if(opening.get(id)===run)opening.delete(id);});
   opening.set(id,run);
  }
  return structuredClone(await opening.get(id));
 }
 async function fetchSong(config,id){
  const mine=connection;let body;
  try{body=await ask(config,'/v1/songs/'+encodeURIComponent(id),SONG_TIMEOUT_MS,{bytes:5e6});}
  catch(err){
   if(err.status===404)throw fail(404,'That song is no longer in the song catalog.');
   // 401 and 403 are about the catalog's key. Passed on as they are, a phone would take them for its own sign-in.
   throw err.status===401||err.status===403?fail(502,err.message):err;
  }
  let song;
  try{song=cleanSong({...body.song,id,source:{...body.song?.source,app:'catalog',id}});}
  catch{throw fail(502,'The song catalog sent a song Wordlight cannot read.');}
  if(mine!==connection)throw fail(409,'The song catalog connection changed. Search again.');
  songs.delete(id);songs.set(id,{at:Date.now(),song});
  while(songs.size>SONG_CACHE_MAX)songs.delete(songs.keys().next().value);
  return song;
 }
 return {status,connect,setEnabled,disconnect,search,getSong,active:async()=>(await load()).enabled};
}
