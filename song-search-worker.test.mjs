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
test('The thread is let go when nobody searches, and the next search starts it again',async()=>{
 const resting=createSongSearch({dataDir,store,restAfter:50}),answer=await resting.search({query:'way maker'});
 await new Promise(r=>setTimeout(r,300));
 assert.deepEqual(await resting.search({query:'way maker'}),answer);await resting.close();
});
test('A library that keeps changing gives the same answers as one opened fresh',async()=>{
 const words=['glory','mercy','river','holy','ayo','oluwa','light','grace','morning','baba'],pick=(n,k)=>Array.from({length:k},(_,i)=>words[(n*7+i*3)%words.length]).join(' ');
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-list-')),kept=createSongStore({dataDir:dir}),other=createSongStore({dataDir:dir});
 const queries=['g','o','glory','glory mercy','river h','mercy river holy','glori','holi ayo','oluwa o','new name','zebra crossing','telemcope'];
 try{
  await kept.importSongs(Array.from({length:60},(_,i)=>song('Song '+pick(i,2)+' '+i,pick(i,5)+'\n'+pick(i+4,4))));
  const check=async step=>{
   const fresh=createSongStore({dataDir:dir});
   try{for(const query of queries)for(const page of [{offset:0,limit:10},{offset:10,limit:30}])assert.deepEqual(await kept.search({query,...page}),await fresh.search({query,...page}),step+': '+query);}
   finally{fresh.close();}
  };
  await check('start');
  const [first,second,third]=(await kept.search({query:'glory'})).items;
  // Changes come from the store itself and from another connection, as they do when the thread and the server share it.
  await other.markUsed(third.id);await check('used');
  const {song:edited,modified}=await other.read(first.id);await other.save({...edited,title:'Aaa New Name'},modified);await check('renamed');
  await kept.remove(second.id);await check('removed');
  await other.save(song('Zebra','Zebra crossing telescope over glory'));await check('added');
  // The spelling lists follow a song added elsewhere, and forget the words of one that is gone.
  assert.equal((await kept.search({query:'telemcope'})).items[0]?.name,'Zebra');
  await kept.remove((await kept.search({query:'zebra'})).items[0].id);
  assert.equal((await kept.search({query:'telemcope'})).total,0);await check('removed again');
 }finally{kept.close();other.close();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
test('The line sung next is still shown after hundreds of other songs have been looked at',async()=>{
 const dir=await mkdtemp(path.join(tmpdir(),'wordlight-next-')),big=createSongStore({dataDir:dir});
 try{
  await big.importSongs([song('Kept','Wonderful redeemer calling\nThe line after it'),...Array.from({length:700},(_,i)=>song('Other '+i,'Common words number '+i+'\nSecond line'))]);
  const typo={query:'wonderfull redeemar'},before=await big.search(typo);
  assert.equal(before.items[0].nextLine,'The line after it');
  for(let offset=0;offset<700;offset+=100)await big.search({query:'common words',offset,limit:100});
  assert.deepEqual(await big.search(typo),before);
 }finally{big.close();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
});
