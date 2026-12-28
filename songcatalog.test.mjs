// The connected song catalog. Everything here is synthetic: a local mock stands in for the catalog server, and the
// companion runs on test ports with throwaway data folders. No real address, key or song is used.
import {test,describe,before,after,beforeEach} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm,readFile,writeFile,readdir,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseConnectionCode,createSongCatalog,catalogId} from './song-catalog.mjs';
import {songBadge,songDetailMarkup,songResultsMarkup} from './dist/studio-songs.mjs';
import {newSong,editSong,cleanSong} from './dist/songs.mjs';
import {redactSecrets} from './diagnostics.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),wait=ms=>new Promise(r=>setTimeout(r,ms));
async function until(check,what,ms=10000){for(let i=0;i<ms/25;i++){if(await check())return;await wait(25);}assert.fail('Timed out waiting for '+what);}

const SECRET='00ff00ff00ff00ff00ff',KEY='wlc_sample01_'+SECRET,SECOND_KEY='wlc_sample02_'+SECRET,PAUSED='wlc_paused01_'+SECRET;
const RIVER='cat:wl-sample-river-0001',SHARED='cat:wl-sample-shared-0002',UNREAD='cat:wl-sample-unread-0003',BROKEN='cat:wl-sample-broken-0004',FRESH='cat:wl-sample-fresh-0005',CASCADE='cat:wl-sample-fresh-0006',GEYSER='cat:wl-sample-fresh-0007';
const makeSong=(title,lyrics,arrangement,meta={})=>editSong(newSong(title),{title,meta:{artist:'Sample Choir',status:'checked',...meta},lyrics,arrangement});
const LYRICS='[Verse 1]\nSample river opening line\nSample second line\n\n[Chorus]\nSample river chorus line';
const catalogSong=(id,title,meta,lyrics=LYRICS)=>{const song=makeSong(title,lyrics,'Verse 1, Chorus',meta);return {...song,id,source:{app:'catalog',id,name:title}};};
const SONGS={[RIVER]:catalogSong(RIVER,'Sample River Catalog'),[SHARED]:catalogSong(SHARED,'Sample River Shared'),[UNREAD]:catalogSong(UNREAD,'Sample River Unread',{status:'reserve'}),[FRESH]:catalogSong(FRESH,'Quiet Waterfall',{},LYRICS.replaceAll('river','waterfall')),[CASCADE]:catalogSong(CASCADE,'Quiet Cascade',{},LYRICS.replaceAll('river','cascade')),[GEYSER]:catalogSong(GEYSER,'Quiet Geyser',{},LYRICS.replaceAll('river','geyser')),[BROKEN]:{title:'Broken'}};
// Like the real server, a search answer names the matched part by section and position, and never gives its words.
const item=id=>({id,name:SONGS[id].title,artist:'Sample Choir',category:'Praise',source:'catalog',status:SONGS[id].meta?.status||'checked',section:'Chorus',position:1,page:0,preview:{first:SONGS[id].sections[0].slides[0].split('\n')[0],order:['Verse 1','Chorus']}});

// The mock catalog. mode makes it misbehave: 'limit' answers 429, 'hang' never answers, 'down' drops the connection.
// 'hold-search' and 'hold-songs' keep those answers back until release().
const calls=[],held=[];let mock,mockUrl,mode='',limitBody;
const release=()=>{mode='';for(const answer of held.splice(0))answer();};
// What a broken or hostile server could put in an error: none of it may ever be shown.
const REFLECTED='Reflected Bearer '+KEY,DAILY={error:REFLECTED,code:'daily_limit',retryAfterSec:60};
const usage={songsPerDay:30,songsPerMonth:120,usedToday:2,usedThisMonth:5,searchesPerHour:60,searchesThisHour:1};
const asked=kind=>calls.filter(c=>c.startsWith('/v1/'+kind));
before(async()=>{
 mock=http.createServer((req,res)=>{
  const url=new URL(req.url,'http://x'),send=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify(body));};
  calls.push(url.pathname+url.search);
  if(mode==='hang')return;
  if(mode==='down'){req.socket.destroy();return;}
  if(mode==='redirect'){res.writeHead(302,{Location:'/elsewhere'});res.end();return;}
  if(req.headers.authorization==='Bearer '+PAUSED)return send(403,{error:'paused'});
  if(![KEY,SECOND_KEY].map(k=>'Bearer '+k).includes(req.headers.authorization))return send(401,{error:'bad key'});
  if(url.pathname==='/v1/status')return send(200,{ok:true,church:'Sample Church',limits:usage});
  if(mode==='limit')return send(429,limitBody);
  const answer=()=>url.pathname==='/v1/search'?search(url,send):song(url,send);
  if(mode==='hold-'+url.pathname.split('/')[2])held.push(answer);else answer();
 });
 const search=(url,send)=>{
  const q=url.searchParams.get('q');
  if(Number(url.searchParams.get('limit'))>20||url.searchParams.has('offset')||q.length>120)return send(400,{error:'bad request'});
  const fresh=/waterfall/i.test(q)?FRESH:/cascade/i.test(q)?CASCADE:/geyser/i.test(q)?GEYSER:'';
  return send(200,{items:fresh?[item(fresh)]:/river/i.test(q)?[item(RIVER),item(SHARED),item(UNREAD),{id:'wl-not-a-catalog-id',name:'Left out'},{id:RIVER,name:'Twice'}]:[],truncated:false});
 };
 const song=(url,send)=>{
  const id=decodeURIComponent(url.pathname.slice('/v1/songs/'.length));
  return SONGS[id]?send(200,{song:SONGS[id]}):send(404,{error:'none'});
 };
 await new Promise(r=>mock.listen(0,'127.0.0.1',r));mockUrl='http://127.0.0.1:'+mock.address().port;
});
after(()=>{mock.closeAllConnections();mock.close();});
beforeEach(()=>{mode='';limitBody=DAILY;held.length=0;calls.length=0;});

const codeFor=(u,k)=>'wlc1:'+Buffer.from(JSON.stringify({u,k})).toString('base64url');
const CATALOG_ENV={WORDLIGHT_CATALOG_ALLOW_HTTP:'1',WORDLIGHT_CATALOG_URL:'',WORDLIGHT_CATALOG_KEY:''};

describe('Connection code',()=>{
 test('gives the address and key, whatever spaces or line breaks were copied with it',()=>{
  const code=codeFor('https://songs.example.org/api/',KEY),wanted={url:'https://songs.example.org/api',key:KEY};
  assert.deepEqual(parseConnectionCode(code),wanted);
  assert.deepEqual(parseConnectionCode('  '+code.slice(0,30)+'\r\n '+code.slice(30)+'\n'),wanted);
 });
 test('anything incomplete or unsafe is refused with a reason',()=>{
  const pack=value=>'wlc1:'+Buffer.from(typeof value==='string'?value:JSON.stringify(value)).toString('base64url');
  assert.throws(()=>parseConnectionCode(''),/Paste the connection code/);
  for(const bad of ['hello','wlc1:','wlc1:***','wlc2:'+pack({u:'https://a.example',k:'x'}).slice(5),pack('not json'),pack([]),pack('null'),pack({u:'https://a.example'}),pack({k:KEY}),pack({u:1,k:2}),codeFor('https://songs.example.org',KEY).slice(0,-20)])
   assert.throws(()=>parseConnectionCode(bad),err=>err.status===400&&/not a complete connection code/.test(err.message),bad);
  assert.throws(()=>parseConnectionCode(pack({u:'https://a.example',k:'  '})),/Enter the key/);
  assert.throws(()=>parseConnectionCode(pack({u:'https://a.example',k:'two words'})),/does not look like/);
  assert.throws(()=>parseConnectionCode(pack({u:'nowhere',k:KEY})),/not a web address/);
  assert.throws(()=>parseConnectionCode(pack({u:'https://user:pass@a.example',k:KEY})),/cannot be used/);
 });
 test('only https is accepted; plain http needs the test switch and stays on this computer',()=>{
  const local=codeFor('http://127.0.0.1:9000',KEY);
  assert.throws(()=>parseConnectionCode(local,{allowHttp:false}),/must start with https/);
  assert.equal(parseConnectionCode(local,{allowHttp:true}).url,'http://127.0.0.1:9000');
  assert.equal(parseConnectionCode(codeFor('http://localhost:9000',KEY),{allowHttp:true}).url,'http://localhost:9000');
  assert.throws(()=>parseConnectionCode(codeFor('http://songs.example.org',KEY),{allowHttp:true}),/must start with https/);
 });
});

describe('Catalog client',()=>{
 let dir;
 before(async()=>{dir=await mkdtemp(path.join(tmpdir(),'wordlight-catalog-unit-'));});
 after(()=>rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}));
 let folder=0;const make=(env={})=>{const dataDir=path.join(dir,'d'+(++folder));return {dataDir,catalog:createSongCatalog({dataDir,env:{...CATALOG_ENV,...env}})};};

 test('unconfigured, it is silent: nothing is contacted or written',async()=>{
  const {dataDir,catalog}=make();
  assert.deepEqual(await catalog.status({refresh:true}),{configured:false,enabled:false,url:'',host:'',church:'',keyHint:'',limits:null,lastError:''});
  assert.deepEqual(await catalog.search('sample river'),{items:[],skipped:true});
  await assert.rejects(catalog.getSong(RIVER),/No song catalog is connected/);
  assert.deepEqual(calls,[]);assert.equal(existsSync(dataDir),false);
 });
 test('a key the catalog refuses, or a page that is not a catalog, saves nothing and keeps the working connection',async()=>{
  const {dataDir,catalog}=make();
  await assert.rejects(catalog.connect({url:mockUrl,key:'wlc_wrong_key'}),err=>err.status===401);
  await assert.rejects(catalog.connect({url:mockUrl,key:PAUSED}),err=>err.status===403&&/paused/.test(err.message));
  assert.equal(existsSync(path.join(dataDir,'catalog.json')),false);
  await catalog.connect({url:mockUrl,key:KEY});
  mode='redirect';await assert.rejects(catalog.connect({url:mockUrl,key:SECOND_KEY}),/Could not reach/);
  mode='';assert.equal((await catalog.status()).keyHint,'wlc_sample01_…');
  assert.ok(!calls.includes('/elsewhere'),'the key never follows a redirect');
 });
 test('the address and key can come from the environment, which then wins and cannot be changed in Settings',async()=>{
  const {dataDir,catalog}=make({WORDLIGHT_CATALOG_URL:mockUrl,WORDLIGHT_CATALOG_KEY:KEY});
  assert.equal((await catalog.status({refresh:true})).church,'Sample Church');
  assert.equal((await catalog.search('sample river')).items.length,3);
  await assert.rejects(catalog.connect({url:mockUrl,key:SECOND_KEY}),/WORDLIGHT_CATALOG_URL/);
  await assert.rejects(catalog.disconnect(),/WORDLIGHT_CATALOG_URL/);
  assert.equal((await catalog.setEnabled(false)).enabled,false);
  assert.doesNotMatch(await readFile(path.join(dataDir,'catalog.json'),'utf8'),/wlc_/,'the environment key is not written to disk');
 });
 test('searches: short ones stay here, repeats within a minute are remembered, and a dropped one is not a catalog problem',async()=>{
  const {catalog}=make();await catalog.connect({url:mockUrl,key:KEY});calls.length=0;
  for(const q of ['','ab','a - b!','  é1 ','123','a12','aʼʼ'])assert.equal((await catalog.search(q)).skipped,true,q);
  assert.deepEqual(calls,[]);
  const found=await catalog.search('Sample River',{limit:500});
  assert.deepEqual(found.items.map(s=>s.id),[RIVER,SHARED,UNREAD],'items without a catalog id, and repeats, are left out');
  assert.match(calls[0],/limit=20$/);
  await catalog.search('sample river ',{limit:500});assert.equal(asked('search').length,1);
  calls.length=0;assert.equal((await catalog.search('ọlọ́run')).skipped,undefined);assert.equal(asked('search').length,1,'three letters are enough, whatever their marks');
  // The catalog refuses more than 120 characters; a cut in the middle of an emoji must not break the request.
  for(const [q,sent] of [['sample river '+'x'.repeat(132),('sample river '+'x'.repeat(132)).slice(0,120)],['river '+'x'.repeat(113)+'🎵 more','river '+'x'.repeat(113)]]){
   calls.length=0;assert.equal((await catalog.search(q)).items.length,3);assert.equal(new URL(calls[0],mockUrl).searchParams.get('q'),sent);
  }
  mode='hang';const gone=new AbortController(),search=catalog.search('another search',{},gone.signal);
  setTimeout(()=>gone.abort(),50);await assert.rejects(search,err=>err.name==='AbortError');
  assert.equal((await catalog.status()).lastError,'');
 });
 test('over a limit, only Wordlight’s own words are shown, never the server’s',async()=>{
  const {catalog}=make();await catalog.connect({url:mockUrl,key:KEY});
  const other='Too many song catalog requests. Wait a moment and try again.',hourly='Hourly song catalog search limit reached. Try again ';
  let n=0;for(const [body,message] of [
   [{code:'daily_limit'},'Daily song catalog limit reached. Songs already in today\'s show still work.'],
   [{code:'monthly_limit'},'Monthly song catalog limit reached. Songs already in your show still work.'],
   [{code:'search_limit',retryAfterSec:45},hourly+'in 45 seconds.'],[{code:'search_limit',retryAfterSec:60},hourly+'in 1 minute.'],[{code:'search_limit',retryAfterSec:1201},hourly+'in 21 minutes.'],
   ...[undefined,0,-5,1.5,'45',86401,REFLECTED].map(retryAfterSec=>[{code:'search_limit',retryAfterSec},hourly+'later.']),
   [{},other],[{code:REFLECTED},other],[{code:'constructor'},other],[{code:['daily_limit',KEY]},other],
  ]){
   mode='limit';limitBody={...body,error:REFLECTED};
   for(const work of [()=>catalog.search('limit words '+'abcdefghijklmnop'[n]),()=>catalog.getSong(FRESH)]){
    await assert.rejects(work(),err=>err.status===429&&err.message===message,JSON.stringify(body));
    assert.equal((await catalog.status()).lastError,message);
   }
   n++;
  }
 });
 test('songs: strict ids, one fetch for requests at the same time, a copy each time, and no more than 40 kept',async()=>{
  const {dataDir,catalog}=make();await catalog.connect({url:mockUrl,key:KEY});calls.length=0;
  for(const id of ['wl-sample-river-0001','cat:','cat:wl-short','cat:wl-../../etc/passwd','cat:WL-SAMPLE-RIVER-0001',RIVER+'\n',null])await assert.rejects(catalog.getSong(id),err=>err.status===404);
  assert.deepEqual(calls,[]);
  const [one,two]=await Promise.all([catalog.getSong(RIVER),catalog.getSong(RIVER)]);
  assert.equal(asked('songs').length,1);assert.notEqual(one,two);
  one.title='Changed by a caller';assert.equal((await catalog.getSong(RIVER)).title,'Sample River Catalog');
  assert.equal(two.id,RIVER);assert.deepEqual([two.source.app,two.source.id],['catalog',RIVER]);assert.deepEqual(cleanSong(two),two);
  await assert.rejects(catalog.getSong('cat:wl-sample-nobody-9999'),err=>err.status===404&&/no longer/.test(err.message));
  await assert.rejects(catalog.getSong(BROKEN),err=>err.status===502&&/cannot read/.test(err.message));
  const extra=Array.from({length:40},(_,i)=>'cat:wl-sample-extra-'+String(i).padStart(4,'0'));
  for(const id of extra)SONGS[id]=SONGS[RIVER];
  for(const id of extra)await catalog.getSong(id);
  const before=asked('songs').length;await catalog.getSong(extra[1]);assert.equal(asked('songs').length,before);
  await catalog.getSong(RIVER);assert.equal(asked('songs').length,before+1,'the oldest of 41 was let go');
  assert.deepEqual(await readdir(dataDir),['catalog.json'],'songs are never written to disk');
 });
 test('a key refused later answers 502, so a phone or web studio does not take it for its own sign-in',async()=>{
  const {dataDir}=make();await mkdir(dataDir,{recursive:true});
  await writeFile(path.join(dataDir,'catalog.json'),JSON.stringify({url:mockUrl,key:'wlc_revoked_key',church:'Sample Church',enabled:true}));
  const catalog=createSongCatalog({dataDir,env:CATALOG_ENV});
  await assert.rejects(catalog.getSong(RIVER),err=>err.status===502&&/did not accept this key/.test(err.message));
  assert.match((await catalog.status()).lastError,/did not accept this key/);
 });
 test('a damaged catalog.json, or a saved address that is not https, counts as not connected',async()=>{
  for(const text of ['{broken','[]',JSON.stringify({url:'http://songs.example.org',key:KEY,enabled:true})]){
   const {dataDir}=make();await mkdir(dataDir,{recursive:true});await writeFile(path.join(dataDir,'catalog.json'),text);
   assert.equal((await createSongCatalog({dataDir,env:CATALOG_ENV}).status()).configured,false,text);
  }
 });
});

test('Song list badges and details: Catalog, Check first, and no Remove',()=>{
 assert.match(songBadge({source:'catalog',status:'book'}),/^<b class="song-badge catalog">Catalog<\/b> $/);
 assert.match(songBadge({source:'catalog',status:'reserve'}),/Catalog<\/b> <b class="song-badge warn">Check first/);
 assert.equal(songBadge({source:'freeshow'}),'');
 assert.doesNotMatch(songDetailMarkup({song:SONGS[RIVER],arrangementId:'main',isLocal:true,creditLine:'',tip:()=>''}),/song-library-remove/);
});
test('Song results mark the keyboard row, apart from the song in the preview, in Cards, Compact and Split',()=>{
 const items=['one','two','three'].map(n=>({id:'wl-"'+n,name:'Sample '+n,source:'wordlight',preview:{first:'Sample line',order:['Verse 1','Chorus']}}));
 const state={items,total:3,native:3,query:'sample',error:''},button=(text,action)=>'<button data-action="'+action+'">'+text+'</button>';
 for(const view of ['cards','compact','split']){
  const draw=(selectedId,highlightIndex)=>songResultsMarkup({state,view,selectedId,highlightIndex,button}),html=draw(items[0].id,1);
  const wrappers=html.match(/<div class="song-hit[^>]*>/g),rows=html.match(/<button[^>]*class="song-row[^>]*>/g);
  assert.equal(rows.length,3,view);
  // The arrow keys are on the second song while the first is still in the preview.
  assert.deepEqual(wrappers.map(w=>/ kb-active"/.test(w)),[false,true,false],view);
  assert.deepEqual(rows.map(r=>/ kb-active"/.test(r)),[false,true,false],view);
  assert.deepEqual(wrappers.map(w=>/ active["]/.test(w)),[true,false,false],view+': the highlight alone is not the preview');
  assert.deepEqual(rows.map(r=>r.match(/aria-selected="(\w+)"/)[1]),['false','true','false'],view);
  rows.forEach((r,i)=>{
   assert.ok(r.includes('id="song-opt-'+i+'"')&&r.includes('role="option"')&&r.includes('data-action="song-peek"')&&r.includes('data-song-index="'+i+'"'),view);
   assert.ok(r.includes('data-song-id="wl-&quot;'+['one','two','three'][i]+'"')&&wrappers[i].includes('data-song-id="wl-&quot;'),view+': the id is escaped');
  });
  for(const action of ['song-keep','song-send'])assert.deepEqual([...html.matchAll(new RegExp('data-action="'+action+'" data-song-index="(\\d)"','g'))].map(m=>m[1]),['0','1','2'],view+' '+action);
  if(view==='cards')assert.equal(html.match(/data-action="song-peek-section" data-song-index="1"/g).length,2);
  // One song can be both, and no row is marked when nothing is highlighted.
  assert.match(draw(items[1].id,1),/class="song-row active kb-active"/);assert.doesNotMatch(draw('',-1),/kb-active|aria-selected="true"/);
 }
});
test('Keys and connection codes are hidden in logs and problem reports',()=>{
 const text=redactSecrets('failed for '+KEY+' with '+codeFor(mockUrl,KEY)+' today');
 assert.equal(text,'failed for [key hidden] with [code hidden] today');
});

// The companion with the catalog, for the API, the phone and the web studio.
function request(targetPort,method,pathname,{headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const data=body===undefined?undefined:JSON.stringify(body);
  const req=http.request({host:'127.0.0.1',port:targetPort,method,path:pathname,headers:{Host:'127.0.0.1:'+targetPort,...(data?{'Content-Type':'application/json','Content-Length':Buffer.byteLength(data)}:{}),...headers}},res=>{
   let text='';res.on('data',c=>text+=c);res.on('end',()=>{let json=null;try{json=JSON.parse(text);}catch{}resolve({status:res.statusCode,headers:res.headers,body:json,text});});
  });
  req.on('error',reject);if(data)req.write(data);req.end();
 });
}
const HOSTED='https://studio.example.org';
async function companion(port){
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-catalog-test-')),dataDir=path.join(dir,'data');
 const server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,...CATALOG_ENV,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+1),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:dataDir,WORDLIGHT_BRIDGE_ORIGINS:HOSTED,WORDLIGHT_BIBLE_SEEDS:path.join(dir,'none'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 await until(()=>request(port,'GET','/api/health').then(r=>r.status===200,()=>false),'the companion');
 const stop=async()=>{const ended=new Promise(r=>server.once('exit',r));server.kill();await ended;await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});};
 return {dir,dataDir,stop};
}

describe('Companion with a catalog',()=>{
 const port=18810,phone=18811,studio={Origin:'http://127.0.0.1:'+port};
 let app;
 const get=(p,headers=studio)=>request(port,'GET',p,{headers}),post=(p,body={},headers=studio)=>request(port,'POST',p,{headers,body});
 const connect=()=>post('/api/catalog/connect',{code:codeFor(mockUrl,KEY)});
 const library=async()=>(await get('/api/songs/library/export')).body.songs;
 before(async()=>{
  app=await companion(port);
  for(const song of [makeSong('Sample River Local',LYRICS,'Verse 1, Chorus')])assert.equal((await post('/api/songs/library',{song})).status,201);
  // The same song id is in this library and in the catalog.
  const shared=makeSong('Sample River Shared Local',LYRICS.replaceAll('line','words'),'Verse 1, Chorus');
  assert.equal((await post('/api/songs/library/import',{format:'wordlight-song-library',version:1,songs:[{...shared,id:SHARED.slice(4)}]})).body.added,1);
 });
 after(()=>app.stop());

 test('unconfigured, searches and answers are as they were',async()=>{
  const found=(await get('/api/songs?q=sample%20river')).body;
  assert.equal(found.items.length,2);
  for(const key of ['catalog','catalogPending','catalogError'])assert.equal(key in found,false,key);
  assert.deepEqual((await get('/api/songs?q=sample%20river&source=catalog')).body.items,[]);
  assert.equal((await get('/api/songs/item?id='+RIVER)).status,409);
  assert.deepEqual(calls,[]);assert.equal(existsSync(path.join(app.dataDir,'catalog.json')),false);
 });
 test('connects with a code or an address and key, and the key never comes back',async()=>{
  assert.equal((await post('/api/catalog/connect',{code:'wlc1:nope'})).status,400);
  assert.equal((await post('/api/catalog/connect',{url:mockUrl,key:'wlc_wrong_key'})).status,401);
  const manual=await post('/api/catalog/connect',{url:mockUrl+'/',key:SECOND_KEY});
  assert.equal(manual.status,200,manual.text);assert.equal(manual.body.keyHint,'wlc_sample02_…');
  const code=await connect();
  assert.equal(code.status,200,code.text);
  const status=await get('/api/catalog/status?refresh=1');
  assert.deepEqual(status.body,{configured:true,enabled:true,url:mockUrl,host:new URL(mockUrl).host,church:'Sample Church',keyHint:'wlc_sample01_…',limits:usage,lastError:''});
  for(const answer of [manual,code,status,await get('/api/diagnostics'),await get('/api/state'),await get('/api/settings'),await get('/api/backups'),await get('/api/songs?q=sample%20river')])assert.ok(!answer.text.includes(SECRET)&&!answer.text.includes('wlc1:'));
  assert.equal(JSON.parse(await readFile(path.join(app.dataDir,'catalog.json'),'utf8')).key,KEY);
  assert.deepEqual((await readdir(app.dataDir)).filter(n=>/catalog.*tmp/.test(n)),[]);
 });
 test('a search shows local songs first, then the catalog, with a shared song only once',async()=>{
  await connect();calls.length=0;
  const short=(await get('/api/songs?q=sa')).body;assert.equal(short.catalog,true);assert.deepEqual(calls,[],'two letters never reach the catalog');
  const found=(await get('/api/songs?q=sample%20river')).body;
  assert.deepEqual(found.items.map(s=>s.source),['wordlight','wordlight','catalog','catalog']);
  assert.deepEqual(found.items.slice(2).map(s=>s.id),[RIVER,UNREAD]);
  assert.equal(found.total,4);assert.equal('catalogError' in found,false);assert.equal(asked('search').length,1);
  const only=(await get('/api/songs?q=sample%20river&source=catalog')).body;
  assert.deepEqual(only.items.map(s=>s.id),[RIVER,SHARED,UNREAD],'the Catalog source shows everything found there');
  assert.ok((await get('/api/songs?q=sample%20river&source=wordlight')).body.items.every(s=>s.source==='wordlight'));
  const quick=(await get('/api/songs?q=sample%20stream&catalog=0')).body;assert.equal(quick.catalogPending,true);
  assert.equal(asked('search').length,1,'the page can take local songs alone, and the second search came from memory');
  assert.deepEqual((await get('/api/songs?q=sample%20river&offset=2')).body.items,[],'later pages are local songs only');
  assert.ok((await get('/api/songs?q=sample%20river&category=Hymns')).body.items.every(s=>s.source!=='catalog'));
  await post('/api/settings',{searchReserve:false});
  assert.deepEqual((await get('/api/songs?q=sample%20river')).body.items.filter(s=>s.source==='catalog').map(s=>s.id),[RIVER],'Check first songs left out here are left out of the catalog too');
  await post('/api/settings',{searchReserve:true});
 });
 test('a catalog song opens, stays in memory only, and never enters the library or its export',async()=>{
  await connect();calls.length=0;const before=(await library()).length;
  const first=await get('/api/songs/item?id='+encodeURIComponent(RIVER));
  assert.equal(first.status,200);assert.equal(first.body.song.id,RIVER);assert.equal(first.body.song.source.app,'catalog');
  assert.deepEqual(first.body.song.sections.map(s=>s.label),['Verse 1','Chorus']);
  assert.equal(asked('songs').length,1);
  mode='down';assert.deepEqual((await get('/api/songs/item?id='+RIVER)).body,first.body,'it opens again with no internet');
  assert.equal(asked('songs').length,1);mode='';
  assert.deepEqual(await post('/api/songs/library/used',{id:RIVER}).then(r=>[r.status,r.body]),[200,{ok:true}]);
  assert.equal((await post('/api/songs/library/used',{id:'wl-not-here-0000'})).status,404);
  const song=first.body.song;
  assert.equal((await post('/api/songs/library',{song})).status,409);
  assert.equal((await post('/api/songs/library',{song:{...song,id:undefined},expectedModified:null})).status,409,'nor as a new song');
  const imported=await post('/api/songs/library/import',{format:'wordlight-song-library',version:1,songs:[{...song,id:undefined}]});
  assert.deepEqual([imported.body.added,imported.body.failed],[0,1]);assert.match(imported.body.errors[0],/stay in your shows/);
  const exported=await library();
  assert.equal(exported.length,before);assert.ok(exported.every(s=>!s.id.startsWith('cat:')&&s.source.app!=='catalog'));
 });
 test('a catalog that is over its limit or away never hides local songs',async()=>{
  await connect();
  for(const [next,words,error] of [['limit','sample',/Daily song catalog limit reached/],['down','river',/Could not reach/],['hang','chorus',/did not answer in time/]]){
   mode=next;const started=Date.now(),found=await get('/api/songs?q='+words).then(r=>r.body),plain=await get('/api/songs?q='+words+'&source=wordlight').then(r=>r.body);
   assert.match(found.catalogError,error);assert.equal(found.catalog,true);
   assert.equal(found.items.length,2,next);assert.deepEqual(found.items,plain.items,next);assert.ok(Date.now()-started<6000,next+' is waited for 4 seconds at most');
  }
  mode='limit';const refused=await get('/api/songs/item?id='+UNREAD),searched=await get('/api/songs?q=opening'),status=await get('/api/catalog/status');
  assert.equal(refused.status,429);
  for(const [text,where] of [[refused.body.error,'song'],[searched.body.catalogError,'search'],[status.body.lastError,'status']])assert.match(text,/^Daily song catalog limit reached/,where);
  for(const answer of [refused,searched,status])assert.doesNotMatch(answer.text,/Reflected|Bearer|wlc_sample01_0/);
 });
 test('switching it off stops every call and keeps the key; disconnecting removes the file',async()=>{
  await connect();calls.length=0;
  assert.equal((await post('/api/catalog/toggle',{enabled:'no'})).status,400);
  const off=(await post('/api/catalog/toggle',{enabled:false})).body;assert.deepEqual([off.configured,off.enabled],[true,false]);
  assert.equal('catalog' in (await get('/api/songs?q=sample%20river')).body,false);
  assert.equal((await get('/api/songs/item?id='+RIVER)).status,409);
  await get('/api/catalog/status?refresh=1');assert.deepEqual(calls,[]);
  assert.equal(JSON.parse(await readFile(path.join(app.dataDir,'catalog.json'),'utf8')).key,KEY);
  assert.equal((await post('/api/catalog/toggle',{enabled:true})).body.enabled,true);
  assert.equal((await get('/api/songs?q=sample%20river')).body.items.length,4,'on again with the same key');
  const gone=(await post('/api/catalog/disconnect')).body;assert.equal(gone.configured,false);
  assert.equal(existsSync(path.join(app.dataDir,'catalog.json')),false);
  assert.equal((await post('/api/catalog/toggle',{enabled:true})).status,409);
 });
 test('only the local studio can set it up; a paired web studio can search and open its songs',async()=>{
  await connect();const code=(await get('/api/bridge/code')).body.code,paired={Origin:HOSTED,Authorization:'Bearer '+code};
  for(const [method,name] of [['GET','status'],['POST','connect'],['POST','toggle'],['POST','disconnect']]){
   const body=method==='POST'?{enabled:false}:undefined;
   assert.equal((await request(port,method,'/api/bridge/catalog/'+name,{headers:paired,body})).status,404,name);
   assert.equal((await request(port,method,'/api/catalog/'+name,{headers:{Origin:HOSTED},body})).status,403,name);
  }
  assert.equal((await get('/api/catalog/status')).body.enabled,true,'nothing was changed');
  assert.equal((await request(port,'POST','/api/catalog/disconnect',{headers:studio})).status,415);
  assert.ok((await get('/api/bridge/songs?q=sample%20river',paired)).body.items.some(s=>s.id===RIVER));
  assert.equal((await get('/api/bridge/songs/item?id='+RIVER,paired)).body.song.title,'Sample River Catalog');
 });
 test('the phone finds, opens and sends a catalog song, and cannot reach the catalog settings',async()=>{
  await connect();
  assert.equal((await post('/api/remote/password',{password:'sample pass 1'})).status,200);assert.equal((await post('/api/remote/enabled',{enabled:true})).status,200);
  const origin={Origin:'http://127.0.0.1:'+phone};
  const signedIn=await request(phone,'POST','/remote/api/login',{headers:origin,body:{password:'sample pass 1'}});assert.equal(signedIn.status,200,signedIn.text);
  const own={...origin,Cookie:signedIn.headers['set-cookie'][0].split(';')[0]};
  const quick=(await request(phone,'GET','/remote/api/songs?q=sample%20river&catalog=0',{headers:own})).body;
  assert.equal(quick.catalogPending,true);assert.ok(quick.songs.every(s=>s.source!=='catalog'));
  const found=(await request(phone,'GET','/remote/api/songs?q=sample%20river',{headers:own})).body,hit=found.songs.find(s=>s.id===RIVER);
  assert.deepEqual([hit.source,hit.section,hit.position,hit.line,hit.fullLine],['catalog','Chorus',1,undefined,undefined],'the matched part is named even without its words');
  const parts=(await request(phone,'GET','/remote/api/song?id='+encodeURIComponent(RIVER),{headers:own})).body.parts;
  assert.deepEqual(parts.map(p=>p.section),['Verse 1','Chorus']);
  const sent=await request(phone,'POST','/remote/api/command',{headers:own,body:{id:'catalog-send-0001',action:'song',songId:RIVER,position:hit.position,section:hit.section}});
  assert.equal(sent.status,200,sent.text);
  const live=(await get('/api/state')).body.live;assert.equal(live.slides[live.index].text,'Sample river chorus line');
  assert.equal((await request(phone,'GET','/api/catalog/status',{headers:own})).status,404);
  await post('/api/remote/enabled',{enabled:false});
 });
});

const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the song catalog tests. Install one or set CHROME_PATH.');

describe('Song catalog in the studio and on the phone',{skip:browserPath?false:'No Chrome or Edge on this computer'},()=>{
 const port=18812,debugPort=18814,site='http://127.0.0.1:'+port+'/';
 let app,browserDir,chrome,socket,nextId=0;const waiting=new Map(),pageErrors=[];
 function cdp(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise(resolve=>waiting.set(id,resolve));}
 async function run(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
 const seen=(expression,what)=>until(()=>run('!!('+expression+')'),what);
 const press=selector=>run('{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)throw new Error("Nothing at "+'+JSON.stringify(selector)+');el.click();}');
 const type=(selector,text)=>run('{const el=document.querySelector('+JSON.stringify(selector)+');el.focus();el.value='+JSON.stringify(text)+";el.dispatchEvent(new Event('input',{bubbles:true}));}");
 const keyIn=(selector,key,more='')=>run('document.querySelector('+JSON.stringify(selector)+").dispatchEvent(new KeyboardEvent('keydown',{key:'"+key+"',bubbles:true,cancelable:true"+more+'}))');
 const state=async()=>(await request(port,'GET','/api/state')).body;
 const onScreen=async()=>{const {live}=await state();return live.blank?'':live.slides[live.index]?.text;};
 const hits="[...document.querySelectorAll('#songResults .song-hit')]",catalogHits=hits+".filter(h=>h.querySelector('.song-badge.catalog'))";
 const sources="[...document.querySelectorAll('#songSource option')].map(o=>o.textContent).join()";
 const settings=async()=>{await press('[data-action=settings-open]');await seen("document.querySelector('#catalogCode,#catalogEnabled')",'the Song catalog section');};
 async function go(url,ready,what){await cdp('Page.navigate',{url});await seen(ready,what);}
 before(async()=>{
  app=await companion(port);
  await request(port,'POST','/api/songs/library',{body:{song:makeSong('Sample River Local',LYRICS,'Verse 1, Chorus')}});
  browserDir=await mkdtemp(path.join(tmpdir(),'wordlight-catalog-browser-'));
  chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+browserDir,'--no-first-run','--disable-gpu','--window-size=1600,1000','about:blank'],{stdio:'ignore'});
  let target;await until(async()=>{try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}return target;},'the browser',15000);
  socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
  socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m.result||{});waiting.delete(m.id);}if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
  await cdp('Runtime.enable');await cdp('Page.enable');await go(site,"document.querySelector('[data-action=settings-open]')",'the studio');
 });
 after(async()=>{socket?.close();chrome?.kill();await app?.stop();await wait(300);await rm(browserDir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});});

 test('Songs has no sign of a catalog until one is connected in Settings',async()=>{
  await press('[data-tab=songs]');await seen(hits+'.length===1','the local song');
  assert.equal(await run(sources),'All songs,My library,Drafts to check,FreeShow');
  await settings();
  await press('[data-extras=catalog-connect]');await seen("document.querySelector('#catalogNote').textContent.includes('Paste the connection code')",'a hint to paste the code');
  await type('#catalogCode','wlc1:nope');await press('[data-extras=catalog-connect]');
  await seen("document.querySelector('#catalogNote').textContent.includes('not a complete connection code')",'the reason it was refused');
  assert.equal(await run("document.querySelector('#catalogCode').value"),'wlc1:nope','what was pasted is kept');
  await type('#catalogCode',codeFor(mockUrl,KEY));await press('[data-extras=catalog-connect]');
  await seen("document.querySelector('#catalogEnabled')?.checked",'the connected view');
  const section=await run("document.querySelector('#songCatalogSection').innerText");
  assert.match(section,/Sample Church/);assert.ok(section.includes(new URL(mockUrl).host));assert.match(section,/2 \/ 30 songs today · 5 \/ 120 this month/);
  assert.equal(await run("document.documentElement.outerHTML.includes('"+SECRET+"')"),false);
  await press('[data-action=settings-close]');await seen(sources+".endsWith(',Catalog')",'the Catalog source');
 });
 test('typing shows local songs at once and asks the catalog once, after the pause',async()=>{
  calls.length=0;
  for(const text of ['sam','samp','sample r','sample ri','sample river'])await type('#songQuery',text);
  await seen(catalogHits+'.length===3','the catalog songs');
  assert.equal(asked('search').length,1);
  assert.equal(await run(hits+"[0].querySelector('.song-badge').textContent"),'Library','local songs stay first');
  assert.match(await run(catalogHits+"[2].innerText"),/Check first/i);
  assert.match(await run("document.querySelector('#songStatus').textContent"),/^4 found/);
 });
 test('a catalog song previews with no Remove, sends, and + Item keeps it in the show for use offline',async()=>{
  await run(catalogHits+"[0].querySelector('.song-row').click()");
  await seen("document.querySelector('#preview').innerText.includes('Sample river chorus line')",'the matched part in the preview');
  assert.equal(await run("document.querySelector('[data-action=song-library-remove]')===null"),true);
  await run(catalogHits+"[0].querySelector('[data-action=song-send]').click()");
  await until(async()=>await onScreen()==='Sample river chorus line','the song on screen');
  await run(catalogHits+"[1].querySelector('[data-action=song-keep]').click()");
  const inShow=async()=>(await state()).library.shows.flatMap(s=>[s.draft,...s.scenes.map(x=>x.draft)]).flatMap(d=>d?.songs||[]).map(x=>x.song);
  await until(async()=>(await inShow()).some(s=>s.id===SHARED),'the song saved in the show');
  const kept=(await inShow()).find(s=>s.id===SHARED);assert.equal(kept.source.app,'catalog');assert.equal(kept.sections.length,2);
  // With the catalog away, and the page and its memory gone, the show still plays the song.
  mode='down';calls.length=0;await request(port,'POST','/api/catalog/toggle',{body:{enabled:false}});
  await go(site+'?again',"document.querySelector('[data-action=settings-open]')&&document.querySelector('#preview')?.innerText.includes('Sample river')",'the show after a reload');
  await press('[data-action=send]');await until(async()=>(await onScreen())?.includes('Sample river')&&(await state()).live.slides[0].title.includes('Sample River Shared'),'the kept song on screen');
  assert.deepEqual(calls,[]);
 });
 test('editing it changes the show only',async()=>{
  await press('[data-tab=songs]');await seen("document.querySelector('[data-action=song-edit]')",'the song in this item');
  await press('[data-action=song-edit]');
  assert.deepEqual(await run("[...document.querySelectorAll('.song-editor-actions button')].filter(b=>!b.hidden).map(b=>b.textContent.trim())"),['Save in this show','Cancel']);
  await run("document.querySelector('#songLyrics').value=document.querySelector('#songLyrics').value.replace('opening','corrected')");
  await press('[data-action=song-editor-save]');await seen("!document.querySelector('#songDialog').open",'the editor closed');
  await until(async()=>JSON.stringify((await state()).library).includes('Sample river corrected line'),'the edit in the show');
  const songs=(await request(port,'GET','/api/songs/library/export')).body.songs;assert.deepEqual(songs.map(s=>s.title),['Sample River Local']);
 });
 test('over the limit, local songs stay with a quiet note; Enter and the arrow keys reach catalog songs',async()=>{
  await request(port,'POST','/api/catalog/toggle',{body:{enabled:true}});
  await go(site+'?third',"document.querySelector('[data-tab=songs]')",'the studio');await press('[data-tab=songs]');await seen(sources+".endsWith(',Catalog')",'the Catalog source');
  mode='limit';await type('#songQuery','sample river opening');
  await seen("document.querySelector('#songCatalogNote').textContent.includes('Daily song catalog limit reached')&&document.querySelector('#songCatalogNote').checkVisibility()",'the note');
  assert.equal(await run(hits+'.length'),1);
  mode='';await type('#songQuery','sample river');await seen(catalogHits+'.length===3','the catalog songs');
  assert.equal(await run("document.querySelector('#songCatalogNote').hidden"),true);
  await keyIn('#songQuery','ArrowDown');await keyIn('#songQuery','Enter',',shiftKey:true');
  await until(async()=>(await state()).live.slides[0]?.title.includes('Sample River Catalog'),'the marked catalog song on screen');
  await run("{const s=document.querySelector('#songSource');s.value='catalog';s.dispatchEvent(new Event('change'));}");
  await seen(hits+'.length===3&&'+catalogHits+'.length===3','catalog songs only');
  await type('#songQuery','sa');await seen("document.querySelector('#songResults').textContent.includes('at least 3 letters')",'the hint');
  // Switched off in Settings while Catalog is chosen: back to all songs.
  await settings();await press('#catalogEnabled');await seen('!'+sources+".includes('Catalog')&&document.querySelector('#songSource').value==='all'",'all songs again');
  await press('#catalogEnabled');await seen(sources+".endsWith(',Catalog')",'Catalog back');
  await press('[data-extras=catalog-disconnect]');await seen("document.querySelector('#catalogCode')",'the connect form');
  // The address and key on their own work too.
  await run("document.querySelector('#catalogManual').open=true");
  await type('#catalogUrl',mockUrl);await type('#catalogKey',SECOND_KEY);await press('[data-extras=catalog-connect-manual]');
  await seen("document.querySelector('#catalogEnabled')?.checked",'connected by address and key');
  await press('[data-action=settings-close]');
 });
 test('moving to another item, or changing the search, while the catalog is asked drops the waiting Enter',async()=>{
  const rundown=()=>run("[...document.querySelectorAll('#rundown .item-row')].map(r=>r.innerText.replace(/\\s+/g,' ')).join('|')"),other="[...document.querySelectorAll('#rundown .item-row:not(.selected)')].find(r=>/song/i.test(r.querySelector('.item-kind').textContent))";
  const saved=async()=>(await state()).library.shows.flatMap(s=>s.scenes.map(x=>x.id+':'+(x.draft?.songs||[]).map(y=>y.song.id)).concat('open:'+s.draft.songs.map(y=>y.song.id)));
  const waitingEnter=async(query,keys,hold)=>{
   await press('[data-action=item-new]');mode=hold;await type('#songQuery',query);await keyIn('#songQuery','Enter',keys);
   await until(()=>held.length>0,'the catalog to be asked for '+query);assert.equal(await run(hits+'.length'),hold==='hold-search'?0:1);
  };
  const nothingChanges=async(act,what)=>{
   const {updated}=(await state()).live;await act();const before=await rundown();
   release();await wait(700);
   assert.equal(await rundown(),before,what);assert.equal((await state()).live.updated,updated,what+': the screen');assert.ok(!(await saved()).join().includes('cat:wl-sample-fresh-'),what+': the show');
  };
  const openOther=()=>run(other+'.click()');
  await waitingEnter('waterfall',',shiftKey:true','hold-search');await nothingChanges(openOther,'Shift+Enter, then another item');
  await waitingEnter('waterfalls','','hold-search');await nothingChanges(openOther,'Enter, then another item');
  await waitingEnter('my waterfall',',ctrlKey:true','hold-search');await nothingChanges(openOther,'Ctrl+Enter, then another item');
  await waitingEnter('our waterfall',',shiftKey:true','hold-search');await nothingChanges(()=>type('#songQuery','zzz'),'Shift+Enter, then another search');
  await waitingEnter('the waterfall',',ctrlKey:true','hold-songs');await nothingChanges(openOther,'Ctrl+Enter, then another item while the song loads');
  // Each song is opened once here, because an opened song is remembered and would not be waited for again.
  await waitingEnter('cascade','','hold-songs');await nothingChanges(()=>type('#songQuery','zzz'),'Enter, then another search while the song loads');
  await waitingEnter('geyser',',shiftKey:true','hold-songs');await nothingChanges(()=>type('#songQuery','zzz'),'Shift+Enter, then another search while the song loads');
  // Left alone, the same keys send it, or add it and go back to the search box.
  await waitingEnter('one waterfall',',shiftKey:true','hold-search');release();
  await until(async()=>await onScreen()==='Sample waterfall chorus line','the song on screen');
  await openOther();await type('#songQuery','two waterfall');await run('document.activeElement.blur()');await keyIn('#songQuery','Enter',',ctrlKey:true');
  await until(async()=>(await rundown()).split('Quiet Waterfall').length===3,'the song added as an item');await seen("document.activeElement?.id==='songQuery'",'the search box ready again');
 });
 test('the first search after a start shows local songs at once, even when the catalog hangs',async()=>{
  // The page opens with the catalog off, so it does not know about it when the first letters are typed.
  await request(port,'POST','/api/catalog/toggle',{body:{enabled:false}});
  await go(site+'?fourth',"document.querySelector('[data-tab=songs]')",'the studio');await press('[data-tab=songs]');await seen(hits+'.length===1','the local song');
  await request(port,'POST','/api/catalog/toggle',{body:{enabled:true}});mode='hang';
  const started=Date.now();await type('#songQuery','sample river opening');await seen("document.querySelector('#songResults .song-card-snippet.matched')",'the local match');
  assert.ok(Date.now()-started<2000,'local songs waited '+(Date.now()-started)+' ms');
  await seen("document.querySelector('#songCatalogNote').textContent.includes('did not answer in time')",'the catalog asked afterwards');
 });
 test('the phone lists catalog songs under the local ones and sends one',async()=>{
  await request(port,'POST','/api/catalog/toggle',{body:{enabled:false}});
  await request(port,'POST','/api/remote/password',{body:{password:'sample pass 1'}});await request(port,'POST','/api/remote/enabled',{body:{enabled:true}});
  await go('http://127.0.0.1:'+(port+1)+'/remote',"document.querySelector('#password')&&!document.querySelector('#login').hidden",'the sign-in form');
  await run("document.querySelector('#password').value='sample pass 1';document.querySelector('#login').requestSubmit()");await seen("!document.querySelector('#remote').hidden",'the phone signed in');
  await press('#tab-songs');await seen("document.querySelectorAll('.song-row').length===1",'the local song');
  // The phone, too, opened with the catalog off: its first search must not wait for a catalog that hangs.
  await request(port,'POST','/api/catalog/toggle',{body:{enabled:true}});mode='hang';
  const started=Date.now();await type('#songSearch','sample river opening');await seen("document.querySelector('.song-row .lyric .section')",'the local match');
  assert.ok(Date.now()-started<2000,'local songs waited '+(Date.now()-started)+' ms');
  await seen("document.querySelector('#songResults').textContent.includes('did not answer in time')",'the catalog asked afterwards');mode='';
  calls.length=0;for(const text of ['sample','sample r','sample river'])await type('#songSearch',text);
  await seen("document.querySelectorAll('.song-row').length===4",'the catalog songs too');
  assert.ok(asked('search').length<=1,'asked once, or answered from the minute the companion remembers');
  assert.deepEqual(await run("[...document.querySelectorAll('.song-row')].map(r=>r.querySelector('.match-kind')?.textContent==='Catalog')"),[false,true,true,true]);
  await press('.song-row:nth-child(3) .song-send');
  await until(async()=>(await state()).live.slides[0]?.title.includes('Sample River Shared'),'the song sent from the phone');
  assert.equal(await onScreen(),'Sample river chorus line','the part that matched, not Verse 1');
  await press('.song-row:nth-child(2) .song-card');await seen("!document.querySelector('#songDetail').hidden&&document.querySelectorAll('#songParts li').length===2",'its parts');
 });
 test('No script errors anywhere in the run',()=>assert.deepEqual(pageErrors,[]));
});
