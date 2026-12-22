// Native song library: runs the real companion on test ports with throwaway folders, one with a FreeShow-shaped
// library and one without FreeShow.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,mkdir,rm,readFile,writeFile,readdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {newSong,editSong} from './dist/songs.mjs';
const cwd=path.dirname(fileURLToPath(import.meta.url));
const servers=[];let dir;
async function start(port,env){
 const child=spawn(process.execPath,['server.mjs'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),...env},stdio:'ignore'});servers.push(child);
 for(let i=0;i<50;i++){try{if((await fetch('http://127.0.0.1:'+port+'/api/songs/categories')).status<500)break;}catch{}await new Promise(r=>setTimeout(r,100));}
}
const api=port=>async(p,{method='GET',body}={})=>{const r=await fetch('http://127.0.0.1:'+port+p,{method,headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined});return {status:r.status,body:await r.json()};};
const withFs=api(18785),noFs=api(18786);
const song=(title,lyrics='[Verse 1]\nHello')=>editSong(newSong(title),{lyrics,arrangement:'Verse 1'});
const freeShowShow=['fs-1',{name:'Amazing Grace',category:'cat1',settings:{},timestamps:{modified:1},meta:{},slides:{v1:{group:'Verse',globalGroup:'verse',items:[{lines:[{text:[{value:'Amazing grace'}]}]}]}},layouts:{L1:{name:'Default',slides:[{id:'v1'}]}}}];
before(async()=>{
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-songlib-test-'));const shows=path.join(dir,'Shows');await mkdir(shows);await mkdir(path.join(dir,'Config'));
 await writeFile(path.join(dir,'shows.json'),JSON.stringify({'fs-1':{name:'Amazing Grace',category:'cat1',timestamps:{modified:1}}}));
 await writeFile(path.join(dir,'Config','settings_synced.json'),JSON.stringify({categories:{cat1:{name:'Hymns'}}}));
 await writeFile(path.join(shows,'Amazing Grace.show'),JSON.stringify(freeShowShow));
 await start(18785,{WORDLIGHT_DATA_DIR:path.join(dir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'shows.json'),WORDLIGHT_FREESHOW_SHOWS:shows,WORDLIGHT_FREESHOW_DATA:dir});
 await start(18786,{WORDLIGHT_DATA_DIR:path.join(dir,'data-alone'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'missing.json'),WORDLIGHT_FREESHOW_SHOWS:path.join(dir,'missing'),WORDLIGHT_FREESHOW_DATA:path.join(dir,'missing')});
});
after(async()=>{await Promise.all(servers.map(s=>new Promise(r=>{if(s.exitCode!==null||s.signalCode!==null)return r();s.once('exit',r);s.kill();})));await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});});
test('Saving: a new song gets a wl- id, an update needs the modified time last seen, and a stale save is refused',async()=>{
 const created=await withFs('/api/songs/library',{method:'POST',body:{song:song('Grace Alone')}});
 assert.equal(created.status,201);assert.match(created.body.id,/^wl-/);assert.equal(created.body.song.source.app,'wordlight');assert.equal(created.body.song.source.modified,created.body.modified);
 const opened=await withFs('/api/songs/item?id='+created.body.id);assert.equal(opened.body.song.title,'Grace Alone');assert.equal(opened.body.modified,created.body.modified);
 const changed=editSong(opened.body.song,{title:'Grace Alone (v2)',lyrics:'[Verse 1]\nChanged',arrangement:'Verse 1'});
 const updated=await withFs('/api/songs/library',{method:'POST',body:{song:changed,expectedModified:opened.body.modified}});
 assert.equal(updated.status,200);assert.equal(updated.body.id,created.body.id);assert.ok(updated.body.modified>created.body.modified);
 const stale=await withFs('/api/songs/library',{method:'POST',body:{song:{...changed,title:'Old tab'},expectedModified:opened.body.modified}});
 assert.equal(stale.status,409);assert.equal(stale.body.modified,updated.body.modified);
 assert.equal((await withFs('/api/songs/item?id='+created.body.id)).body.song.title,'Grace Alone (v2)','the refused save changed nothing');
 assert.equal((await withFs('/api/songs/library',{method:'POST',body:{song:{title:''}}})).status,400);
});
test('Concurrent saves keep every song in the database',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const results=await Promise.all(Array.from({length:8},(_,i)=>withFs('/api/songs/library',{method:'POST',body:{song:song('Parallel '+i)}})));
 assert.ok(results.every(r=>r.status===201));
 const db=new DatabaseSync(path.join(dir,'data','songs','songs.db'),{readOnly:true});
 try{
  const ids=new Set(db.prepare('SELECT id FROM songs').all().map(r=>r.id));
  for(const r of results)assert.ok(ids.has(r.body.id));
 }finally{db.close();}
});
test('Search merges the library with FreeShow, filters by source, and never writes FreeShow files',async()=>{
 const before=await readFile(path.join(dir,'Shows','Amazing Grace.show'),'utf8'),indexBefore=await readFile(path.join(dir,'shows.json'),'utf8');
 const all=await withFs('/api/songs?q=grace');assert.deepEqual(all.body.items.map(s=>[s.name,s.source]).sort(),[['Amazing Grace','freeshow'],['Grace Alone (v2)','wordlight']]);
 assert.equal(all.body.freeshow,1);assert.ok(all.body.native>=9);
 assert.deepEqual((await withFs('/api/songs?q=grace&source=wordlight')).body.items.map(s=>s.name),['Grace Alone (v2)']);
 assert.deepEqual((await withFs('/api/songs?q=grace&source=freeshow')).body.items.map(s=>s.name),['Amazing Grace']);
 assert.ok(all.body.items.every(s=>!('folded' in s)&&!('sections' in s)),'results carry metadata only');
 const fs=await withFs('/api/songs/item?id=fs-1');assert.equal(fs.status,200);
 assert.equal((await withFs('/api/songs/library',{method:'POST',body:{song:fs.body.song}})).status,201,'a FreeShow song saved to the library becomes a new library song');
 assert.equal(await readFile(path.join(dir,'Shows','Amazing Grace.show'),'utf8'),before);assert.equal(await readFile(path.join(dir,'shows.json'),'utf8'),indexBefore);
 assert.deepEqual(await readdir(path.join(dir,'Shows')),['Amazing Grace.show']);
});
test('Line search finds a library song by a lyric line, follows changes, and counts use',async()=>{
 const made=await withFs('/api/songs/library',{method:'POST',body:{song:editSong(newSong('Line Test'),{meta:{artist:'Test Choir',status:'draft',collection:'Choruses'},lyrics:'[Verse 1]\nFirst words\n\n[Chorus]\nOnly sung here today',arrangement:'Verse 1, Chorus'})}});
 const [hit]=(await withFs('/api/songs?q=only+sung+here')).body.items;
 assert.deepEqual([hit.id,hit.line,hit.section,hit.position,hit.artist,hit.status,hit.category],[made.body.id,'Only sung here today','Chorus',1,'Test Choir','draft','Choruses']);
 assert.deepEqual((await withFs('/api/songs?source=drafts')).body.items.map(s=>s.id),[made.body.id],'Drafts lists songs to check and skips FreeShow');
 assert.equal((await withFs('/api/songs?q=only+sung&category=Choruses')).body.total,1);assert.equal((await withFs('/api/songs?q=only+sung&category=Hymns')).body.total,0);
 assert.ok((await withFs('/api/songs/categories')).body.categories.some(c=>c.name==='Choruses'&&c.count===1));
 const changed=editSong(made.body.song,{lyrics:'[Verse 1]\nNew words now',arrangement:'Verse 1'});
 await withFs('/api/songs/library',{method:'POST',body:{song:changed,expectedModified:made.body.modified}});
 assert.equal((await withFs('/api/songs?q=only+sung+here')).body.total,0);assert.equal((await withFs('/api/songs?q=new+words+now')).body.items[0].id,made.body.id);
 assert.equal((await withFs('/api/songs/library/used',{method:'POST',body:{id:made.body.id}})).status,200);
 assert.equal((await withFs('/api/songs/library/used',{method:'POST',body:{id:'not-a-song'}})).status,404);
 {const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(path.join(dir,'data','songs','songs.db'),{readOnly:true});try{assert.equal(db.prepare('SELECT uses FROM songs WHERE id=?').get(made.body.id).uses,1);}finally{db.close();}}
 await withFs('/api/songs/library/'+made.body.id,{method:'DELETE'});
 assert.equal((await withFs('/api/songs?q=new+words+now')).body.total,0);
});
test('Review sung songs lists only Check first songs that were sung, and marks the words the operator read as right',async()=>{
 const make=async(title,status,times)=>{
  const {body}=await withFs('/api/songs/library',{method:'POST',body:{song:editSong(newSong(title),{meta:{status},lyrics:'[Verse 1]\n'+title+' words',arrangement:'Verse 1'})}});
  for(let i=0;i<times;i++)await withFs('/api/songs/library/used',{method:'POST',body:{id:body.id}});
  return body;
 };
 const once=await make('Sung once','reserve',1),often=await make('Sung often','reserve',3),never=await make('Never sung','reserve',0),checked=await make('Already checked','checked',2);
 const list=(await withFs('/api/songs/review')).body;
 assert.deepEqual([list.total,list.items.map(s=>[s.title,s.uses])],[2,[['Sung often',3],['Sung once',1]]]);
 assert.match(list.items[0].text,/Sung often words/);
 assert.deepEqual((await withFs('/api/songs/review?limit=0')).body,{total:2,items:[]},'the count alone, for the button');
 // The search thread has already read the song as Check first, so this also proves it hears about the change.
 assert.equal((await withFs('/api/songs?q=sung+often+words')).body.items[0].status,'reserve');
 const done=await withFs('/api/songs/review/check',{method:'POST',body:{id:often.id,modified:list.items[0].modified}});
 assert.deepEqual([done.status,done.body.song.meta.status],[200,'checked']);
 assert.equal((await withFs('/api/songs?q=sung+often+words')).body.items[0].status,'checked','search shows the new status at once');
 assert.deepEqual((await withFs('/api/songs/review')).body.items.map(s=>s.id),[once.id]);
 // Words changed after the list was opened were not the words the operator read.
 const edited=await withFs('/api/songs/library',{method:'POST',body:{song:editSong(once.song,{lyrics:'[Verse 1]\nOther words',arrangement:'Verse 1'}),expectedModified:once.modified}});
 assert.equal(edited.status,200);
 assert.equal((await withFs('/api/songs/review/check',{method:'POST',body:{id:once.id,modified:once.modified}})).status,409);
 assert.equal((await withFs('/api/songs/item?id='+once.id)).body.song.meta.status,'reserve');
 assert.equal((await withFs('/api/songs/review/check',{method:'POST',body:{id:'nope',modified:1}})).status,404);
 for(const s of [once,often,never,checked])await withFs('/api/songs/library/'+s.id,{method:'DELETE'});
});
test('Settings: saved, cleaned, kept across a restart, and refused from another site',async()=>{
 assert.equal((await withFs('/api/settings')).body.linesPerSlide,0);
 const saved=await withFs('/api/settings',{method:'POST',body:{linesPerSlide:2,allCaps:true,evil:'x'}});
 assert.equal(saved.status,200);assert.equal(saved.body.linesPerSlide,2);assert.equal(saved.body.allCaps,true);assert.ok(!('evil' in saved.body));
 const merged=await withFs('/api/settings',{method:'POST',body:{songFooter:false}});assert.equal(merged.body.linesPerSlide,2,'one change keeps the others');
 const file=JSON.parse(await readFile(path.join(dir,'data','settings.json'),'utf8'));assert.equal(file.songFooter,false);
 const other=await fetch('http://127.0.0.1:18785/api/settings',{method:'POST',headers:{'Content-Type':'application/json',Origin:'http://evil.example'},body:'{"allCaps":false}'});assert.equal(other.status,403);
 const form=await fetch('http://127.0.0.1:18785/api/settings',{method:'POST',headers:{'Content-Type':'text/plain'},body:'{"allCaps":false}'});assert.equal(form.status,415);
 const bad=await fetch('http://127.0.0.1:18785/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:'not json'});assert.equal(bad.status,400);
 assert.equal((await withFs('/api/settings')).body.allCaps,true);
 await withFs('/api/settings',{method:'POST',body:{linesPerSlide:0,allCaps:false,songFooter:true}});
});
test('Search settings leave out FreeShow and Check first songs without changing the library',async()=>{
 const made=await withFs('/api/songs/library',{method:'POST',body:{song:editSong(newSong('Held Back'),{meta:{status:'reserve'},lyrics:'[Verse 1]\nZebra crossing words',arrangement:'Verse 1'})}});
 assert.equal((await withFs('/api/songs?q=zebra+crossing')).body.total,1);
 await withFs('/api/settings',{method:'POST',body:{searchReserve:false,searchFreeShow:false}});
 try{
  assert.equal((await withFs('/api/songs?q=zebra+crossing')).body.total,0);assert.equal((await withFs('/api/songs?q=zebra+crossing&source=wordlight')).body.total,1,'My library still lists it');
  assert.ok((await withFs('/api/songs?q=amazing')).body.items.every(s=>s.source!=='freeshow'));
 }finally{await withFs('/api/settings',{method:'POST',body:{searchReserve:true,searchFreeShow:true}});}
 await withFs('/api/songs/library/'+made.body.id,{method:'DELETE'});
});
test('Pages of results run from the library into FreeShow with nothing repeated or lost',async()=>{
 const seen=[];for(let offset=0;;offset+=3){const page=(await withFs('/api/songs?limit=3&offset='+offset)).body;seen.push(...page.items.map(s=>s.id));if(!page.items.length||seen.length>=page.total)break;}
 const all=(await withFs('/api/songs?limit=100')).body;assert.equal(seen.length,all.total);assert.equal(new Set(seen).size,seen.length);
});
test('Without FreeShow the library still works and says FreeShow was not found',async()=>{
 const empty=await noFs('/api/songs');assert.equal(empty.status,200);assert.equal(empty.body.freeshow,null);assert.equal(empty.body.total,0);
 const saved=await noFs('/api/songs/library',{method:'POST',body:{song:song('On its own')}});assert.equal(saved.status,201);
 assert.deepEqual((await noFs('/api/songs')).body.items.map(s=>s.name),['On its own']);
 assert.equal((await noFs('/api/songs/item?id=fs-1')).status,404);
});
test('Export and import: existing ids are skipped, other songs added, bad files refused',async()=>{
 const exported=await withFs('/api/songs/library/export');assert.equal(exported.body.format,'wordlight-song-library');assert.ok(exported.body.songs.length>=10);
 const again=await withFs('/api/songs/library/import',{method:'POST',body:exported.body});assert.deepEqual([again.body.added,again.body.skipped],[0,exported.body.songs.length]);
 const into=await noFs('/api/songs/library/import',{method:'POST',body:exported.body});assert.equal(into.body.added,exported.body.songs.length);
 assert.equal((await noFs('/api/songs/library/import',{method:'POST',body:{format:'other',songs:[]}})).status,400);
 const mixed=await noFs('/api/songs/library/import',{method:'POST',body:{format:'wordlight-song-library',version:1,songs:[{title:''},song('Fresh')]}});
 assert.equal(mixed.body.added,1);assert.equal(mixed.body.errors.length,1);
 // Songs from another program have no Wordlight id: the same title and first line already in the library is skipped,
 // so importing a folder twice does not double it.
 const fromElsewhere=[song('Brought Along'),song('Brought Along Too')].map(({id,...s})=>s);
 const first=await noFs('/api/songs/library/import',{method:'POST',body:{format:'wordlight-song-library',version:1,songs:fromElsewhere}});
 assert.deepEqual([first.body.added,first.body.skipped],[2,0]);
 const twice=await noFs('/api/songs/library/import',{method:'POST',body:{format:'wordlight-song-library',version:1,songs:fromElsewhere}});
 assert.deepEqual([twice.body.added,twice.body.skipped],[0,2]);
});
test('Import keeps library ids: the same file twice adds once, and repeats within one file are skipped',async()=>{
 const file={format:'wordlight-song-library',version:1,songs:[{...song('Identity'),id:'wl-identity-12345678'}]};
 const first=await noFs('/api/songs/library/import',{method:'POST',body:file});assert.deepEqual([first.body.added,first.body.skipped,first.body.failed],[1,0,0]);
 const second=await noFs('/api/songs/library/import',{method:'POST',body:file});assert.deepEqual([second.body.added,second.body.skipped,second.body.failed],[0,1,0]);
 assert.deepEqual((await noFs('/api/songs?q=identity')).body.items.map(s=>s.id),['wl-identity-12345678']);
 const twice={...file,songs:[{...song('Twice'),id:'wl-twice-12345678'},{...song('Twice again'),id:'wl-twice-12345678'},{title:''}]};
 const repeat=await noFs('/api/songs/library/import',{method:'POST',body:twice});assert.deepEqual([repeat.body.added,repeat.body.skipped,repeat.body.failed],[1,1,1]);
 assert.equal((await noFs('/api/songs?q=twice')).body.total,1);
});
test('An import over the library limit is refused whole',async()=>{
 const before=(await noFs('/api/songs')).body.native,tiny=song('Bulk');
 // 20,000 different songs (the same song repeated would be skipped as a duplicate).
 const big=await noFs('/api/songs/library/import',{method:'POST',body:{format:'wordlight-song-library',version:1,songs:Array.from({length:20000},(_,i)=>({...tiny,title:'Bulk '+i,id:undefined}))}});
 assert.equal(big.status,409);assert.match(big.body.error,/Nothing was imported/);assert.equal(big.body.added,0);
 assert.equal((await noFs('/api/songs')).body.native,before);
 {const {DatabaseSync}=await import('node:sqlite'),db=new DatabaseSync(path.join(dir,'data-alone','songs','songs.db'),{readOnly:true});try{assert.equal(db.prepare('SELECT COUNT(*) AS n FROM songs').get().n,before,'no song rows were left behind');}finally{db.close();}}
});
test('A malformed FreeShow index does not stop the library, and My library never reads FreeShow',async()=>{
 const index=path.join(dir,'shows.json'),good=await readFile(index,'utf8');await writeFile(index,'{malformed');
 try{
  const mine=await withFs('/api/songs?source=wordlight&q=grace');assert.equal(mine.status,200);assert.ok(!('freeshow' in mine.body),'FreeShow counts are left out');assert.ok(mine.body.items.length&&mine.body.items.every(s=>s.source==='wordlight'));
  const all=await withFs('/api/songs?q=grace');assert.equal(all.status,200);assert.equal(all.body.freeshow,null);assert.match(all.body.freeshowError,/could not be read/);
  const cats=await withFs('/api/songs/categories');assert.equal(cats.status,200);assert.equal(cats.body.categories[0].name,'Wordlight library');
  assert.equal((await withFs('/api/songs/item?id='+mine.body.items.find(s=>s.name==='Grace Alone (v2)').id)).status,200,'a library song opens without FreeShow');
  assert.equal((await withFs('/api/songs/item?id=fs-1')).status,500);
 }finally{await writeFile(index,good);}
 assert.equal((await withFs('/api/songs?q=amazing&source=freeshow')).body.items.length,1,'FreeShow is back once its index is readable');
});
test('Remove keeps the song in removed_songs; legacy JSON libraries migrate automatically and damaged files are kept and reported',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {createSongStore}=await import('./song-store.mjs');
 const id=(await noFs('/api/songs?q=fresh')).body.items[0].id;
 assert.equal((await noFs('/api/songs/library/'+id,{method:'DELETE'})).status,200);
 assert.equal((await noFs('/api/songs/item?id='+id)).status,404);assert.equal((await noFs('/api/songs/library/'+id,{method:'DELETE'})).status,404);
 {const db=new DatabaseSync(path.join(dir,'data-alone','songs','songs.db'),{readOnly:true});try{assert.ok(db.prepare('SELECT id FROM removed_songs WHERE id=?').get(id),'removed song kept in removed_songs');}finally{db.close();}}
 assert.equal((await noFs('/api/songs/library/..%2Fevil',{method:'DELETE'})).status,404);
 // Legacy JSON folder migrates automatically to songs.db, keeping lyrics, modified times and usage counts.
 const legacyDir=path.join(dir,'legacy-migrate'),legacySongs=path.join(legacyDir,'songs');
 await mkdir(legacySongs,{recursive:true});
 const legacySong=editSong(newSong('Legacy Grace'),{meta:{artist:'Choir',status:'checked'},lyrics:'[Verse 1]\nOld words carried forward',arrangement:'Verse 1'});
 legacySong.id='wl-legacy-12345678';
 await writeFile(path.join(legacySongs,legacySong.id+'.json'),JSON.stringify(legacySong));
 await writeFile(path.join(legacySongs,'index.json'),JSON.stringify([{id:legacySong.id,title:legacySong.title,author:'Choir',ccli:'',collection:'',modified:12345}]));
 await writeFile(path.join(legacySongs,'usage.json'),JSON.stringify({[legacySong.id]:7}));
 const migrated=createSongStore({dataDir:legacyDir});
 try{
  const found=await migrated.search({query:'carried forward'});
  assert.equal(found.total,1);assert.equal(found.items[0].id,legacySong.id);
  assert.equal((await migrated.read(legacySong.id)).modified,12345);
 }finally{migrated.close();}
 // Damaged database is kept as songs.db.damaged and reported rather than overwritten.
 const brokenDir=path.join(dir,'broken-db');await mkdir(path.join(brokenDir,'songs'),{recursive:true});
 const brokenFile=path.join(brokenDir,'songs','songs.db');await writeFile(brokenFile,'{damaged');
 const broken=createSongStore({dataDir:brokenDir});
 await assert.rejects(()=>broken.count(),/damaged/);
 assert.equal(await readFile(brokenFile,'utf8'),'{damaged');
 assert.equal(await readFile(brokenFile+'.damaged','utf8'),'{damaged');
 // Damaged legacy index.json is also kept as index.json.damaged and refused.
 const brokenLegacy=path.join(dir,'broken-legacy');await mkdir(path.join(brokenLegacy,'songs'),{recursive:true});
 const badIdx=path.join(brokenLegacy,'songs','index.json');await writeFile(badIdx,'{damaged');
 const badStore=createSongStore({dataDir:brokenLegacy});
 await assert.rejects(()=>badStore.count(),/damaged/);
 assert.equal(await readFile(badIdx+'.damaged','utf8'),'{damaged');
 // A damaged legacy song file aborts migration instead of silently writing blank lyrics.
 const badSongLegacy=path.join(dir,'broken-song-legacy');await mkdir(path.join(badSongLegacy,'songs'),{recursive:true});
 await writeFile(path.join(badSongLegacy,'songs','wl-bad-12345678.json'),'{not json');
 await writeFile(path.join(badSongLegacy,'songs','index.json'),JSON.stringify([{id:'wl-bad-12345678',title:'Broken Song',modified:1}]));
 const badSongStore=createSongStore({dataDir:badSongLegacy});
 await assert.rejects(()=>badSongStore.count(),/damaged/);
 assert.equal(await readFile(path.join(badSongLegacy,'songs','songs.db')).then(()=>true,()=>false),false);
 // A failed mid-transaction SQLite insert rolls back the whole batch, leaving the existing library unchanged.
 const rollbackDir=path.join(dir,'rollback-db');
 const rbStore=createSongStore({dataDir:rollbackDir,limit:10});
 try{
  await rbStore.save(editSong(newSong('First Kept'),{lyrics:'[Verse 1]\nLine one',arrangement:'Verse 1'}));
  rbStore.close();
  // Install a trigger that aborts on the second imported song so BEGIN IMMEDIATE inserts song 1, fails on song 2, and rolls back.
  const rawDb=new DatabaseSync(path.join(rollbackDir,'songs','songs.db'));
  try{rawDb.exec("CREATE TRIGGER fail_second BEFORE INSERT ON songs WHEN new.title='Fail Me' BEGIN SELECT RAISE(ABORT, 'disk full'); END;");}
  finally{rawDb.close();}
  const rbStore2=createSongStore({dataDir:rollbackDir,limit:10});
  try{
   await assert.rejects(()=>rbStore2.importSongs([
    editSong(newSong('Should Roll Back'),{lyrics:'[Verse 1]\nTemp line',arrangement:'Verse 1'}),
    editSong(newSong('Fail Me'),{lyrics:'[Verse 1]\nBoom',arrangement:'Verse 1'})
   ]),/could not be written/);
   assert.equal(await rbStore2.count(),1,'mid-transaction failure rolls back earlier inserts in the same batch');
  }finally{rbStore2.close();}
 }finally{rbStore.close();}
});

test('EasyWorship 6 and 7 song databases are imported into the library, once',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const folder=await mkdtemp(path.join(tmpdir(),'wordlight-ew-'));
 try{
  const songs=new DatabaseSync(path.join(folder,'Songs.db')),words=new DatabaseSync(path.join(folder,'SongWords.db'));
  songs.exec('CREATE TABLE song (rowid INTEGER PRIMARY KEY, title TEXT, author TEXT, copyright TEXT, vendor_id TEXT)');
  words.exec('CREATE TABLE word (song_id INTEGER, words TEXT)');
  const addSong=songs.prepare('INSERT INTO song VALUES (?,?,?,?,?)'),addWords=words.prepare('INSERT INTO word VALUES (?,?)');
  addSong.run(1,'Easy One','Ann Writer','2021 Sample','111');addWords.run(1,String.raw`{\rtf1\ansi Verse 1\par Easy first line\par\par Chorus\par Easy chorus line\par}`);
  addSong.run(2,'Easy Two','Ben Composer','','');addWords.run(2,String.raw`{\rtf1\ansi Second song words\par}`);
  addSong.run(3,'No Words','','','');
  songs.close();words.close();
  const songsFile=await readFile(path.join(folder,'Songs.db')),wordsFile=await readFile(path.join(folder,'SongWords.db'));
  // The studio sends both files' bytes, one after the other, and where the first ends.
  const send=async(first,second)=>{const r=await fetch('http://127.0.0.1:18785/api/songs/library/import-easyworship?songsBytes='+first.length,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:Buffer.concat([first,second])});return {status:r.status,body:await r.json()};};
  const first=await send(songsFile,wordsFile);
  assert.equal(first.status,200,JSON.stringify(first.body));
  assert.deepEqual([first.body.added,first.body.skipped,first.body.failed],[2,0,1],'two songs; the one without words is counted as not read');
  assert.deepEqual(first.body.errors,['No Words: no words'],'and named');
  assert.ok((await withFs('/api/songs?q='+encodeURIComponent('easy chorus line'))).body.items.some(s=>s.name==='Easy One'),'findable by its words');
  const again=await send(songsFile,wordsFile);
  assert.deepEqual([again.body.added,again.body.skipped],[0,2],'the same databases again add nothing');
  const wrong=await send(Buffer.from('not a database'),Buffer.from('nor this'));
  assert.equal(wrong.status,400);assert.match(wrong.body.error,/not EasyWorship/);
  assert.ok(!(await readdir(path.join(dir,'data'))).some(n=>n.startsWith('easyworship-')),'nothing is left behind');
  // A view where the words table should be is refused rather than read.
  const viewDb=path.join(folder,'View.db');{const db=new DatabaseSync(viewDb);db.exec('CREATE TABLE w (song_id INTEGER, words TEXT); CREATE VIEW word AS SELECT * FROM w');db.close();}
  const view=await send(songsFile,await readFile(viewDb));
  assert.equal(view.status,400);assert.match(view.body.error,/song tables are missing/);
  assert.equal((await send(songsFile,Buffer.alloc(0))).status,400,'one file alone is refused');
  // A generated column runs code at every read: refused too.
  const generatedDb=path.join(folder,'Generated.db');{const db=new DatabaseSync(generatedDb);db.exec("CREATE TABLE word (song_id INTEGER, raw TEXT, words TEXT GENERATED ALWAYS AS (raw || raw) VIRTUAL)");db.close();}
  const generated=await send(songsFile,await readFile(generatedDb));
  assert.equal(generated.status,400);assert.match(generated.body.error,/not plain tables/);
  // Even a generated column called rowid, which the reader also selects.
  const rowidDb=path.join(folder,'Rowid.db');{const db=new DatabaseSync(rowidDb);db.exec("CREATE TABLE song (id INTEGER, rowid INTEGER GENERATED ALWAYS AS (id*2) VIRTUAL, title TEXT, author TEXT, copyright TEXT, vendor_id TEXT)");db.close();}
  const rowid=await send(await readFile(rowidDb),wordsFile);
  assert.equal(rowid.status,400);assert.match(rowid.body.error,/not plain tables/);
  // One import at a time: a second one sent while the first is still arriving is turned away. The first holds back its
  // second file until the second import has been answered.
  let release;const held=new Promise(r=>{release=r;});
  const slow=fetch('http://127.0.0.1:18785/api/songs/library/import-easyworship?songsBytes='+songsFile.length,{method:'POST',headers:{'Content-Type':'application/octet-stream'},duplex:'half',
   body:new ReadableStream({async start(c){c.enqueue(songsFile);await held;c.enqueue(wordsFile);c.close();}})});
  await new Promise(r=>setTimeout(r,200));
  const busy=await send(songsFile,wordsFile);
  assert.equal(busy.status,409);assert.match(busy.body.error,/already running/);release();
  assert.equal((await slow).status,200,'the first one finishes');
  assert.equal((await send(songsFile,wordsFile)).status,200,'and the next one is accepted');
 }finally{await rm(folder,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
