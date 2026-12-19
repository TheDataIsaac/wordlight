// Song search runs on its own thread: the same answers as the store, new songs at once, and never a search that fails
// because the thread did.
import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
import {createSongStore} from './song-store.mjs';
import {createSongSearch} from './song-search-worker.mjs';
import {newSong,editSong} from './dist/songs.mjs';

let dataDir,store,search;
const song=(title,words)=>editSong(newSong(title),{lyrics:'[Verse 1]\n'+words,arrangement:'Verse 1'});
before(async()=>{
 dataDir=await mkdtemp(path.join(tmpdir(),'wordlight-search-'));store=createSongStore({dataDir});search=createSongSearch({dataDir,store});
 await store.importSongs([song('Way Maker','Miracle worker, promise keeper'),song('Oluwa o tobi','Oluwa o tobi o'),song('Great Is Thy Faithfulness','Morning by morning new mercies I see')]);
});
after(async()=>{await search.close();store.close();await rm(dataDir,{recursive:true,force:true,maxRetries:5,retryDelay:200});});

test('The thread gives the same answers as the song library itself',async()=>{
 for(const query of ['way maker','way meka','o','mercies','promis','','nothing like this'])assert.deepEqual(await search.search({query}),await store.search({query}),query);
});
test('A song just saved, used or removed shows in the next search, even with a typing mistake',async()=>{
 const saved=await store.save(song('Kabiyesi','Crowned with splendour'));search.songsChanged();
 assert.equal((await search.search({query:'kabiyesi'})).total,1);assert.equal((await search.search({query:'splendur'})).items[0]?.name,'Kabiyesi');
 await store.markUsed(saved.body.id);assert.equal((await search.search({query:''})).items[0].name,'Kabiyesi','the used song moves up the list');
 await store.remove(saved.body.id);assert.equal((await search.search({query:'kabiyesi'})).items.some(s=>s.name==='Kabiyesi'),false);
});
test('A search the operator has typed past is skipped, and the last one is answered',async()=>{
 const gone=new AbortController();gone.abort();
 const [first,skipped,last]=await Promise.all([search.search({query:'way'}),search.search({query:'way maker'},gone.signal),search.search({query:'great'})]);
 assert.equal(first.items[0].name,'Way Maker');assert.deepEqual(skipped,{total:0,items:[]});assert.equal(last.items[0].name,'Great Is Thy Faithfulness');
});
test('If the thread cannot run, or stops in the middle of a search, the search is still answered',async()=>{
 const errors=[],real=console.error;console.error=m=>errors.push(m);
 try{
  for(const [name,code] of [['broken.mjs','throw new Error("no thread");'],['stops.mjs','import {parentPort} from "node:worker_threads";parentPort.on("message",()=>process.exit(3));']]){
   const file=path.join(dataDir,name);await writeFile(file,code);
   const unlucky=createSongSearch({dataDir,store,workerFile:pathToFileURL(file)});
   for(let i=0;i<5;i++)assert.equal((await unlucky.search({query:'way maker'})).items[0].name,'Way Maker');
   await unlucky.close();
  }
  assert.ok(errors.length>=2&&errors.length<=6,'each stop is logged, and it gives up after three: '+errors.length);
 }finally{console.error=real;}
});
