import {cleanLibrary} from './dist/library.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import {brotliDecompressSync,gunzipSync} from 'node:zlib';
import {spawn} from 'node:child_process';
import {mkdtemp,rm,readFile,readdir} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {DEFAULT,snapshot,applyLiveOp,diffLiveOp} from './dist/core.mjs';
import {missingImports} from './tools/missing-imports.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const port=18940+Math.floor(Math.random()*300);

function rawRequest(reqPort,reqPath,{method='GET',headers={},body}={}){
 return new Promise((resolve,reject)=>{
  const req=http.request({host:'127.0.0.1',port:reqPort,path:reqPath,method,headers:{Host:'127.0.0.1:'+reqPort,...headers}},res=>{
   const chunks=[];
   res.on('data',c=>chunks.push(c));
   res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,buf:Buffer.concat(chunks)}));
  });
  req.on('error',reject);
  if(body!==undefined)req.end(body);else req.end();
 });
}

test('applyLiveOp and diffLiveOp handle small live changes without cloning slides',()=>{
 const base=snapshot({...DEFAULT,passage:'First slide\n\nSecond slide\n\nThird slide'});
 assert.equal(base.slides.length,3);
 const moved={...base,index:1,updated:base.updated+10};
 const op=diffLiveOp(base,moved);
 assert.equal(op.index,1);
 assert.equal(op.base,base.updated);
 const applied=applyLiveOp(base,op);
 assert.equal(applied.index,1);
 assert.strictEqual(applied.slides,base.slides);
 assert.equal(applyLiveOp(base,{index:99}),null,'out-of-range index is rejected');
 const newDeck=snapshot({...DEFAULT,passage:'Totally different'});
 assert.equal(diffLiveOp(base,newDeck),null,'different slides require a full live broadcast');
 const lit={...base,style:{...base.style,highlights:[{word:'First',color:'#e6c68a'}],highlightWords:['First']},updated:base.updated+20};
 const litOp=diffLiveOp(base,lit);
 assert.ok(litOp?.highlights);
 const appliedLit=applyLiveOp(base,litOp);
 assert.equal(appliedLit.style.highlights.length,1);
 assert.strictEqual(appliedLit.slides,base.slides);
});

test('All packaged server and dist modules resolve every relative import',async()=>{
 const top=['server.mjs','apibible.mjs','bibles.mjs','psalm-titles.json','ziputil.mjs','remote-server.mjs','remote-content.mjs','projector.mjs','song-search.mjs','song-store.mjs','song-catalog.mjs','song-search-worker.mjs','bible-search.mjs','listen.mjs','listen-worker.mjs','easyworship.mjs','notices.mjs','updates.mjs','obs-ws.mjs','diagnostics.mjs','service-log.mjs','tools/launcher/start.mjs','tools/launcher/supervisor.mjs','tools/launcher/shared.mjs','tools/launcher/update.mjs'];
 const distFiles=(await readdir(path.join(root,'dist'))).filter(n=>/\.(html|css|js|mjs)$/.test(n)).map(n=>'dist/'+n);
 const files={};
 for(const rel of [...top,...distFiles])files[rel]=await readFile(path.join(root,rel));
 assert.deepEqual(missingImports(files),[]);
});

test('Server serves compressed assets with ETag/304, lightweight output.html, and delta SSE liveOp',async()=>{
 const dir=await mkdtemp(path.join(os.tmpdir(),'wordlight-opt-'));
 const child=spawn(process.execPath,[path.join(root,'server.mjs')],{env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_DATA_DIR:dir},stdio:'ignore'});
 try{
  for(let i=0;i<60;i++){
   try{const r=await rawRequest(port,'/api/health');if(r.status===200)break;}catch{}
   await new Promise(r=>setTimeout(r,100));
  }
  // 1. Output views get lightweight output.html; studio gets index.html.
  const studioHtml=(await rawRequest(port,'/')).buf.toString('utf8');
  assert.match(studioHtml,/src="app\.js"/);
  for(const view of ['output','lower','graphics']){
   const outHtml=(await rawRequest(port,'/?view='+view)).buf.toString('utf8');
   assert.match(outHtml,/src="output\.mjs"/,view+' uses output.mjs');
   assert.doesNotMatch(outHtml,/src="app\.js"/,view+' does not load studio app.js');
  }
  // 2. Brotli + Gzip + ETag + 304 on static assets.
  const brRes=await rawRequest(port,'/app.js',{headers:{'Accept-Encoding':'br, gzip'}});
  assert.equal(brRes.status,200);
  assert.equal(brRes.headers['content-encoding'],'br');
  assert.ok(brRes.headers.etag);
  const rawApp=await readFile(path.join(root,'dist','app.js'));
  assert.deepEqual(brotliDecompressSync(brRes.buf),rawApp);
  assert.ok(brRes.buf.length<rawApp.length*0.4,'Brotli shrinks app.js by >60%');

  const gzRes=await rawRequest(port,'/app.js',{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(gzRes.headers['content-encoding'],'gzip');
  assert.deepEqual(gunzipSync(gzRes.buf),rawApp);

  const notMod=await rawRequest(port,'/app.js',{headers:{'If-None-Match':brRes.headers.etag,'Accept-Encoding':'br'}});
  assert.equal(notMod.status,304);
  assert.equal(notMod.buf.length,0);

  // A show library over 1 MB is still compressed: the second laptop reads it over a slow tunnel.
  const big=cleanLibrary(null),show=big.shows[0];big.savedAt=Date.now();
  for(let i=0;i<60;i++)big.shows.push({...structuredClone(show),id:'show-'+i,draft:{...structuredClone(show.draft),passage:('Verse '+i+' words. ').repeat(1500)}});
  assert.equal((await rawRequest(port,'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({library:big,baseSavedAt:JSON.parse((await rawRequest(port,'/api/state')).buf).library?.savedAt||0})})).status,200);
  const bigState=await rawRequest(port,'/api/state',{headers:{'Accept-Encoding':'gzip'}});
  assert.equal(bigState.headers['content-encoding'],'gzip');const plain=gunzipSync(bigState.buf);assert.ok(plain.length>1_048_576&&bigState.buf.length<plain.length/10);

  // 3. Delta liveOp POST + SSE delta vs legacy SSE streams + studio viewers push.
  const initial=snapshot({...DEFAULT,passage:'Slide one\n\nSlide two\n\nSlide three'});
  initial.updated=Date.now()+1000;
  const setFull=await rawRequest(port,'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({live:initial})});
  assert.equal(setFull.status,200);

  const openSse=ssePath=>new Promise((resolve,reject)=>{
   const events=[];
   let buf='';
   const req=http.get({host:'127.0.0.1',port,path:ssePath,headers:{Host:'127.0.0.1:'+port}},res=>{
    res.on('data',chunk=>{
     buf+=String(chunk);
     let idx;
     while((idx=buf.indexOf('\n\n'))>=0){
      const frame=buf.slice(0,idx);buf=buf.slice(idx+2);
      const line=frame.split('\n').find(l=>l.startsWith('data: '));
      if(line)try{events.push(JSON.parse(line.slice(6)));}catch{}
     }
    });
    resolve({req,events});
   });
   req.on('error',reject);
  });

  const deltaStream=await openSse('/api/events?view=output&delta=1');
  const legacyStream=await openSse('/api/events?view=output');
  const studioStream=await openSse('/api/events?delta=1');
  await new Promise(r=>setTimeout(r,150));

  try{
   // Studio initial SSE frame includes viewers count.
   assert.ok(studioStream.events.some(ev=>ev.viewers&&ev.viewers.output>=2),'studio receives live viewer counts via SSE');
   const opPayload={liveOp:{index:2,updated:initial.updated+50},base:initial.updated};
   const opRes=await rawRequest(port,'/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(opPayload)});
   assert.equal(opRes.status,200);
   await new Promise(r=>setTimeout(r,150));

   const deltaEv=deltaStream.events.find(ev=>ev.liveOp);
   assert.ok(deltaEv,'delta SSE receives liveOp');
   assert.equal(deltaEv.liveOp.index,2);
   assert.equal(deltaEv.liveOp.base,initial.updated);
   assert.equal(deltaEv.live,undefined,'delta frame does not resend the full deck');

   const legacyEv=legacyStream.events.filter(ev=>ev.live).at(-1);
   assert.equal(legacyEv.live.index,2,'legacy SSE still receives full live state');
  }finally{
   deltaStream.req.destroy();legacyStream.req.destroy();studioStream.req.destroy();
  }
 }finally{
  child.kill('SIGINT');
  await new Promise(r=>child.once('exit',r));
  await rm(dir,{recursive:true,force:true});
 }
});
