// SQLite-backed song library (built-in node:sqlite, zero external dependencies).
// Replaces thousands of individual JSON files + the 15 MB song-search-cache.json with one WAL-mode database
// (songs/songs.db) holding FTS5 word and trigram indexes. Existing legacy folders (songs/index.json + wl-*.json)
// migrate automatically on first open without deleting the old files, so rolling back remains safe.
import {DatabaseSync} from 'node:sqlite';
import {copyFile,mkdir,readFile,rename,stat,unlink} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {cleanSong,foldWords} from './dist/songs.mjs';
import {searchEntry,createFuzzyIndex,bestLine,scoreExactSong,scoreFuzzySong,MAX_WORDS,FUZZY_WHEN_FEWER_THAN,STATUS_RANK,LIBRARY} from './song-search.mjs';

export const NATIVE_ID=/^wl-[a-z0-9-]{8,60}$/;
export const nativeId=id=>typeof id==='string'&&NATIVE_ID.test(id);
const MIGRATE_BATCH=40,QUERY_CACHE_MAX=24;

const libraryError=message=>Object.assign(new Error(message),{status:500});
const librarySong=(raw,id,modified)=>cleanSong({...raw,id,source:{app:'wordlight',id,name:raw?.title,modified},category:LIBRARY});
const baseRankOf=(status,uses)=>Math.min(Number(uses)||0,20)*5+(STATUS_RANK[status]??STATUS_RANK.book);
const sameSongKey=(title,firstLine)=>foldWords(title)+'|'+foldWords(firstLine);
const firstLineOf=raw=>{
 const a=raw?.arrangements?.find?.(x=>x.id===raw.arrangementId)||raw?.arrangements?.[0];
 const s=raw?.sections?.find?.(x=>x.id===a?.order?.[0])||raw?.sections?.[0];
 return String(s?.slides?.[0]||'').split('\n')[0];
};
const ftsQuote=word=>'"'+word.replaceAll('"','')+'"*';
const trigramQuote=text=>'"'+text.replaceAll('"','')+'"';
const packLines=lines=>JSON.stringify(lines.map(l=>[l.text,l.words,l.section,l.position,l.page]));
const unpackLines=json=>JSON.parse(json).map(([text,words,section,position,page])=>({text,words,section,position,page}));

const SCHEMA=`
CREATE TABLE IF NOT EXISTS songs (
 seq INTEGER PRIMARY KEY AUTOINCREMENT,
 id TEXT UNIQUE NOT NULL,
 title TEXT NOT NULL,
 author TEXT NOT NULL,
 artist TEXT NOT NULL,
 ccli TEXT NOT NULL,
 collection TEXT NOT NULL,
 category TEXT NOT NULL,
 status TEXT NOT NULL,
 modified INTEGER NOT NULL,
 uses INTEGER NOT NULL DEFAULT 0,
 base_rank INTEGER NOT NULL,
 head TEXT NOT NULL,
 all_lyrics TEXT NOT NULL,
 squeezed TEXT NOT NULL,
 dedupe_key TEXT NOT NULL,
 lines_json TEXT NOT NULL,
 preview TEXT NOT NULL DEFAULT '',
 song_json TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS removed_songs (
 id TEXT PRIMARY KEY,
 title TEXT NOT NULL,
 removed_at INTEGER NOT NULL,
 song_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_songs_rank ON songs(base_rank DESC, title COLLATE NOCASE ASC);
CREATE INDEX IF NOT EXISTS idx_songs_category ON songs(category);
CREATE INDEX IF NOT EXISTS idx_songs_status ON songs(status);
CREATE INDEX IF NOT EXISTS idx_songs_dedupe ON songs(dedupe_key);
CREATE VIRTUAL TABLE IF NOT EXISTS songs_fts USING fts5(head, all_lyrics, content='songs', content_rowid='seq', tokenize='unicode61');
CREATE VIRTUAL TABLE IF NOT EXISTS songs_vocab USING fts5vocab(songs_fts, row);
CREATE VIRTUAL TABLE IF NOT EXISTS songs_squeezed_fts USING fts5(squeezed, content='songs', content_rowid='seq', tokenize='trigram');
CREATE TRIGGER IF NOT EXISTS songs_ai AFTER INSERT ON songs BEGIN
 INSERT INTO songs_fts(rowid, head, all_lyrics) VALUES (new.seq, new.head, new.all_lyrics);
 INSERT INTO songs_squeezed_fts(rowid, squeezed) VALUES (new.seq, new.squeezed);
END;
CREATE TRIGGER IF NOT EXISTS songs_ad AFTER DELETE ON songs BEGIN
 INSERT INTO songs_fts(songs_fts, rowid, head, all_lyrics) VALUES ('delete', old.seq, old.head, old.all_lyrics);
 INSERT INTO songs_squeezed_fts(songs_squeezed_fts, rowid, squeezed) VALUES ('delete', old.seq, old.squeezed);
END;
CREATE TRIGGER IF NOT EXISTS songs_au AFTER UPDATE OF head, all_lyrics, squeezed ON songs BEGIN
 INSERT INTO songs_fts(songs_fts, rowid, head, all_lyrics) VALUES ('delete', old.seq, old.head, old.all_lyrics);
 INSERT INTO songs_squeezed_fts(songs_squeezed_fts, rowid, squeezed) VALUES ('delete', old.seq, old.squeezed);
 INSERT INTO songs_fts(rowid, head, all_lyrics) VALUES (new.seq, new.head, new.all_lyrics);
 INSERT INTO songs_squeezed_fts(rowid, squeezed) VALUES (new.seq, new.squeezed);
END;
`;

function buildPreviewFromLines(lines){
 if(!Array.isArray(lines)||!lines.length)return '';
 const clip=s=>String(s||'').trim().slice(0,110);
 const first=clip(lines[0]?.text);
 const second=lines[1]&&lines[1].position===lines[0].position?clip(lines[1].text):'';
 const chorusLine=lines.find(l=>/chorus|refrain/i.test(l.section||''));
 const chorus=chorusLine&&clip(chorusLine.text)!==first?clip(chorusLine.text):'';
 const order=[];const seen=new Set();
 for(const l of lines){
  const sec=String(l.section||'').trim().slice(0,24);
  if(!sec||seen.has(sec))continue;
  seen.add(sec);order.push(sec);
  if(order.length>=8)break;
 }
 return JSON.stringify({first,second,chorus,order});
}
function parsePreview(raw){
 if(!raw)return null;
 try{const p=JSON.parse(raw);return p&&typeof p==='object'?p:null;}catch{return null;}
}
function nextContextLine(lines,line){
 if(!line||!Array.isArray(lines))return '';
 const i=lines.indexOf(line);
 if(i<0||i+1>=lines.length)return '';
 const next=lines[i+1];
 return next.position===line.position?String(next.text||'').trim().slice(0,120):'';
}
function rowParams(song,modified,uses=0){
 const entry=searchEntry(song,{uses,modified});
 const meta=song.meta||{};
 return {
  id:song.id,title:song.title,author:meta.author||meta.artist||'',artist:entry.artist,
  ccli:meta.ccli||'',collection:meta.collection||'',category:entry.category,status:entry.status,
  modified,uses,base_rank:baseRankOf(entry.status,uses),head:entry.head,
  all_lyrics:entry.all,squeezed:entry.squeezed,
  dedupe_key:sameSongKey(entry.name,entry.lines[0]?.text||''),
  lines_json:packLines(entry.lines),preview:buildPreviewFromLines(entry.lines),song_json:JSON.stringify(song)
 };
}

function initDatabase(file){
 const db=new DatabaseSync(file);
 try{
  db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA temp_store=MEMORY;');
  db.exec(SCHEMA);
  const cols=db.prepare('PRAGMA table_info(songs)').all().map(c=>c.name);
  if(!cols.includes('preview')){
   db.exec("ALTER TABLE songs ADD COLUMN preview TEXT NOT NULL DEFAULT ''");
   const rows=db.prepare('SELECT seq,lines_json FROM songs').all();
   const upd=db.prepare('UPDATE songs SET preview=? WHERE seq=?');
   db.exec('BEGIN IMMEDIATE');
   try{
    for(const row of rows){
     try{upd.run(buildPreviewFromLines(unpackLines(row.lines_json)),row.seq);}catch{}
    }
    db.exec('COMMIT');
   }catch(err){try{db.exec('ROLLBACK');}catch{}throw err;}
  }
  return db;
 }catch(err){try{db.close();}catch{}throw err;}
}

async function retryBusy(work){
 for(let attempt=0;;attempt++){
  try{return await work();}
  catch(err){if(attempt>=4||!['EPERM','EBUSY','EACCES'].includes(err.code))throw err;await new Promise(r=>setTimeout(r,150*(attempt+1)));}
 }
}
const renameRetry=(from,to)=>retryBusy(()=>rename(from,to));

export function createSongStore({dataDir,limit=20000,maxExportBytes=50_000_000}){
 const songDir=path.join(dataDir,'songs');
 const dbFile=path.join(songDir,'songs.db');
 const legacyIndexFile=path.join(songDir,'index.json');
 const legacyUsageFile=path.join(songDir,'usage.json');

 let db=null,stmts=null,opening=null,openFailed=null,queue=Promise.resolve();
 let version=0,fuzzy=null;
 const queryCache=new Map();

 const inQueue=task=>{const run=queue.then(task,task);queue=run.catch(()=>{});return run;};
 function bump(){version++;queryCache.clear();}

 function prepareStatements(conn){
  return {
   count:conn.prepare('SELECT COUNT(*) AS n FROM songs'),
   has:conn.prepare('SELECT 1 AS ok FROM songs WHERE id=?'),
   metaById:conn.prepare('SELECT id,modified,uses FROM songs WHERE id=?'),
   readById:conn.prepare('SELECT modified,song_json FROM songs WHERE id=?'),
   categories:conn.prepare('SELECT category AS name, COUNT(*) AS count FROM songs GROUP BY category ORDER BY count DESC, name COLLATE NOCASE ASC'),
   allDedupe:conn.prepare('SELECT id,dedupe_key FROM songs'),
   allExport:conn.prepare('SELECT title,song_json FROM songs ORDER BY seq ASC'),
   insertSong:conn.prepare(`INSERT INTO songs
    (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,preview,song_json)
    VALUES ($id,$title,$author,$artist,$ccli,$collection,$category,$status,$modified,$uses,$base_rank,$head,$all_lyrics,$squeezed,$dedupe_key,$lines_json,$preview,$song_json)`),
   updateSong:conn.prepare(`UPDATE songs SET
    title=$title,author=$author,artist=$artist,ccli=$ccli,collection=$collection,category=$category,status=$status,
    modified=$modified,uses=$uses,base_rank=$base_rank,head=$head,all_lyrics=$all_lyrics,squeezed=$squeezed,
    dedupe_key=$dedupe_key,lines_json=$lines_json,preview=$preview,song_json=$song_json WHERE id=$id`),
   markUsed:conn.prepare('UPDATE songs SET uses=uses+1, base_rank=CASE WHEN uses+1>=20 THEN 100 ELSE (uses+1)*5 END + (CASE status WHEN \'checked\' THEN 30 WHEN \'book\' THEN 20 WHEN \'draft\' THEN 10 WHEN \'reserve\' THEN 0 ELSE 20 END) WHERE id=?'),
   copyToRemoved:conn.prepare('INSERT OR REPLACE INTO removed_songs (id,title,removed_at,song_json) SELECT id,title,?,song_json FROM songs WHERE id=?'),
   deleteSong:conn.prepare('DELETE FROM songs WHERE id=?'),
   allVocabTerms:conn.prepare('SELECT term FROM songs_vocab WHERE length(term)>=4'),
   bySeq:conn.prepare('SELECT seq,id,title,artist,status,category,modified,uses,base_rank,head,all_lyrics,squeezed,lines_json FROM songs WHERE seq=?'),
  };
 }

 async function migrateLegacy(){
  let text;
  try{text=await readFile(legacyIndexFile,'utf8');}
  catch(err){if(err.code==='ENOENT')return false;throw libraryError('The song library index could not be read.');}
  let list=null;try{list=JSON.parse(text);}catch{}
  if(!Array.isArray(list)){
   await copyFile(legacyIndexFile,legacyIndexFile+'.damaged').catch(()=>{});
   throw libraryError('The song library index (songs/index.json) is damaged. A copy was kept as index.json.damaged; restore it from a backup or move it away to start a new one.');
  }
  const valid=list.filter(e=>e&&nativeId(e.id)&&typeof e.title==='string');
  let usage={};try{usage=JSON.parse(await readFile(legacyUsageFile,'utf8'))||{};}catch{}
  await mkdir(songDir,{recursive:true});
  const tempDb=dbFile+'.'+process.pid+'.'+Date.now()+'.migrating';
  let mig=null;
  try{
   mig=initDatabase(tempDb);
   const ins=mig.prepare(`INSERT OR IGNORE INTO songs
    (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,preview,song_json)
    VALUES ($id,$title,$author,$artist,$ccli,$collection,$category,$status,$modified,$uses,$base_rank,$head,$all_lyrics,$squeezed,$dedupe_key,$lines_json,$preview,$song_json)`);
   mig.exec('BEGIN');
   for(let i=0;i<valid.length;i+=MIGRATE_BATCH){
    const batch=valid.slice(i,i+MIGRATE_BATCH);
    const loaded=await Promise.all(batch.map(async entry=>{
     const uses=Math.max(0,Number(usage[entry.id])||0);
     const songFile=path.join(songDir,entry.id+'.json');
     let text;
     try{text=await retryBusy(()=>readFile(songFile,'utf8'));}
     catch(err){
      // An index entry whose file was already removed (ENOENT) is skipped so it cannot block migration of the rest.
      if(err.code==='ENOENT')return null;
      throw libraryError('Could not read legacy song file '+entry.id+'.json ("'+entry.title+'") during migration ('+(err.code||err.message)+'). Existing files were left untouched.');
     }
     let raw;
     try{raw=JSON.parse(text);}
     catch{throw libraryError('Legacy song file '+entry.id+'.json ("'+entry.title+'") is damaged. Fix or remove that entry from songs/index.json and restart. Existing files were left untouched.');}
     try{return {entry,song:cleanSong(raw),uses};}
     catch(err){throw libraryError('Legacy song file '+entry.id+'.json ("'+entry.title+'") could not be validated ('+(err.message||err)+'). Fix or remove that entry from songs/index.json and restart.');}
    }));
    for(const item of loaded)if(item)ins.run(rowParams(item.song,Number(item.entry.modified)||0,item.uses));
   }
   mig.exec('COMMIT');
   mig.exec('PRAGMA wal_checkpoint(TRUNCATE);');
   mig.close();mig=null;
   await renameRetry(tempDb,dbFile);
   await unlink(tempDb+'-wal').catch(()=>{});await unlink(tempDb+'-shm').catch(()=>{});
   return true;
  }catch(err){
   try{mig?.close();}catch{}
   await unlink(tempDb).catch(()=>{});await unlink(tempDb+'-wal').catch(()=>{});await unlink(tempDb+'-shm').catch(()=>{});
   throw err.status?err:libraryError('The song library could not be migrated: '+(err.message||err));
  }
 }

 async function ensureOpen(){
  if(db)return db;
  // Back off briefly after a failed open/migration so repeated search requests do not rescan thousands of files.
  if(openFailed&&Date.now()-openFailed.at<30000)throw openFailed.err;
  opening??=(async()=>{
   const hasDb=existsSync(dbFile);
   if(!hasDb&&existsSync(legacyIndexFile))await migrateLegacy();
   await mkdir(songDir,{recursive:true});
   let conn=null;
   try{
    conn=initDatabase(dbFile);
    conn.prepare('SELECT seq FROM songs LIMIT 1').get();
   }catch(err){
    try{conn?.close();}catch{}
    if(existsSync(dbFile))await copyFile(dbFile,dbFile+'.damaged').catch(()=>{});
    throw libraryError('The song library database (songs/songs.db) is damaged. A copy was kept as songs.db.damaged; restore it from a backup or move it away to start a new one.');
   }
   openFailed=null;db=conn;stmts=prepareStatements(conn);return db;
  })().catch(err=>{opening=null;openFailed={err,at:Date.now()};throw err;});
  return opening;
 }

 function ensureFuzzy(){
  if(fuzzy)return fuzzy;
  const idx=createFuzzyIndex();
  for(const row of stmts.allVocabTerms.iterate())idx.addWord(row.term);
  fuzzy=idx;return fuzzy;
 }
 function addFuzzy(params){if(!fuzzy)return;fuzzy.addText(params.head);fuzzy.addText(params.all_lyrics);}

 function filterWhere({source,category,searchReserve}){
  const clauses=[],args=[];
  if(category){clauses.push('s.category=?');args.push(category);}
  if(source==='drafts'){clauses.push("s.status='draft'");}
  else if(!searchReserve&&source==='all'){clauses.push("s.status!='reserve'");}
  return {where:clauses.length?' AND '+clauses.join(' AND '):'',args};
 }

 function formatHit(row,match,nextLine=''){
  const preview=parsePreview(row.preview);
  return {
   id:row.id,name:row.title,category:row.category,modified:row.modified,source:'wordlight',
   artist:row.artist,status:row.status,
   ...(preview?{preview}:{}),
   ...(match?.line?{line:match.line.text,section:match.line.section,position:match.line.position,page:match.line.page,...(nextLine?{nextLine}:{})}:{})
  };
 }

 async function search({query='',source='all',category='',searchReserve=true,offset=0,limit=50}={}){
  await ensureOpen();
  const size=Math.min(100,Math.max(1,limit));
  const words=foldWords(query).split(' ').filter(Boolean).slice(0,MAX_WORDS);
  // Empty box lists everything ordered by rank + title; punctuation/emoji alone finds nothing.
  if(!words.length){
   if(String(query).trim())return {total:0,items:[]};
   const {where,args}=filterWhere({source,category,searchReserve});
   const whereSql=where?'WHERE '+where.slice(5):'';
   const total=db.prepare('SELECT COUNT(*) AS n FROM songs s '+whereSql).get(...args).n;
   const rows=db.prepare('SELECT id,title,artist,status,category,modified,preview FROM songs s '+whereSql+' ORDER BY s.base_rank DESC, s.title COLLATE NOCASE ASC LIMIT ? OFFSET ?').all(...args,size,offset);
   return {total,items:rows.map(r=>formatHit(r,null))};
  }

  const cacheKey=version+'|'+source+'|'+category+'|'+(searchReserve?1:0)+'|'+words.join(' ');
  const cached=queryCache.get(cacheKey);
  if(cached){
   queryCache.delete(cacheKey);queryCache.set(cacheKey,cached);
   if(cached.full||offset+size<=cached.items.length)return {total:cached.total,items:cached.items.slice(offset,offset+size)};
  }

  const phrase=' '+words.join(' '),squeezed=words.join('');
  const {where,args}=filterWhere({source,category,searchReserve});
  const ftsQuery=words.map(ftsQuote).join(' ');
  const candidateMap=new Map();

  // Fetch compact columns first (skipping lines_json until we know which top rows actually need line matching).
  const ftsCols='SELECT s.seq,s.id,s.title,s.artist,s.status,s.category,s.modified,s.base_rank,s.head,s.all_lyrics,s.preview'+(squeezed.length>=6?',s.squeezed':'');
  const ftsRows=db.prepare(
   ftsCols+' FROM songs_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_fts MATCH ?'+where
  ).all(ftsQuery,...args);
  for(const r of ftsRows)candidateMap.set(r.seq,r);

  if(squeezed.length>=6){
   const sqRows=db.prepare(
    ftsCols+' FROM songs_squeezed_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_squeezed_fts MATCH ?'+where
   ).all(trigramQuote(squeezed),...args);
   for(const r of sqRows)if(!candidateMap.has(r.seq))candidateMap.set(r.seq,r);
  }

  const loadLinesMap=seqs=>{
   const map=new Map();
   if(!seqs.length)return map;
   const placeholders=seqs.map(()=>'?').join(',');
   for(const r of db.prepare('SELECT seq,lines_json FROM songs WHERE seq IN ('+placeholders+')').all(...seqs)){
    map.set(r.seq,unpackLines(r.lines_json));
   }
   return map;
  };

  // Pre-score on head/all_lyrics strings first; unpack lines_json only for rows we will rank/return.
  const scored=[];
  const quickPreScore=candidateMap.size>150;
  if(quickPreScore){
   for(const row of candidateMap.values()){
    const allHas=words.every(w=>row.all_lyrics.includes(' '+w));
    const headHas=words.every(w=>row.head.includes(' '+w));
    const sqHas=squeezed.length>=6&&row.squeezed?.includes(squeezed);
    if(!allHas&&!headHas&&!sqHas)continue;
    let rough=0;
    if(row.head.startsWith(phrase))rough=900;
    else if(row.all_lyrics.includes(phrase))rough=800;
    else if(row.head.includes(phrase))rough=750;
    else if(sqHas)rough=700;
    else if(allHas)rough=600;
    else if(headHas)rough=500;
    scored.push({row,match:null,nextLine:'',score:rough+row.base_rank,needsLines:true});
   }
  }else if(candidateMap.size){
   const linesMap=loadLinesMap([...candidateMap.keys()]);
   for(const row of candidateMap.values()){
    const lines=linesMap.get(row.seq)||[];
    const match=scoreExactSong(row.head,lines,row.all_lyrics,row.squeezed||'',words,phrase,squeezed);
    if(match)scored.push({row,match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,needsLines:false});
   }
  }

  // Fuzzy fallback when fewer than FUZZY_WHEN_FEWER_THAN exact hits were found.
  if(scored.length<FUZZY_WHEN_FEWER_THAN){
   const idx=ensureFuzzy();
   const alternatives=words.map(w=>idx.spellings(w));
   if(alternatives.some((opts,i)=>opts[0]!==words[i])){
    const foundSeq=new Set(scored.map(s=>s.row.seq));
    const fuzzyQuery=alternatives.map(opts=>'('+opts.slice(0,12).map(ftsQuote).join(' OR ')+')').join(' AND ');
    const fuzzyRows=db.prepare(
     'SELECT s.seq,s.id,s.title,s.artist,s.status,s.category,s.modified,s.base_rank,s.head,s.all_lyrics,s.preview,s.lines_json '
     +'FROM songs_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_fts MATCH ?'+where
    ).all(fuzzyQuery,...args);
    for(const row of fuzzyRows){
     if(foundSeq.has(row.seq))continue;
     const lines=unpackLines(row.lines_json);
     const match=scoreFuzzySong(row.head,lines,row.all_lyrics,alternatives);
     if(match)scored.push({row,match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,needsLines:false});
    }
   }
  }

  if(quickPreScore){
   scored.sort((a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title));
   const refineLimit=Math.min(scored.length,Math.max(150,offset+size));
   const needSeqs=[];
   for(let i=0;i<refineLimit;i++)if(scored[i].needsLines)needSeqs.push(scored[i].row.seq);
   const linesMap=loadLinesMap(needSeqs);
   for(let i=0;i<refineLimit;i++){
    const item=scored[i];
    if(!item.needsLines)continue;
    const lines=linesMap.get(item.row.seq)||[];
    const match=scoreExactSong(item.row.head,lines,item.row.all_lyrics,item.row.squeezed||'',words,phrase,squeezed);
    if(match){item.match=match;item.nextLine=nextContextLine(lines,match.line);item.score=match.score+item.row.base_rank;item.needsLines=false;}
   }
  }

  scored.sort((a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title));
  const sliceItems=scored.slice(offset,offset+size);
  const missingSeqs=sliceItems.filter(it=>it.needsLines).map(it=>it.row.seq);
  const extraLines=missingSeqs.length?loadLinesMap(missingSeqs):null;
  const slice=sliceItems.map(item=>{
   if(item.needsLines){
    const lines=extraLines.get(item.row.seq)||[];
    item.match=scoreExactSong(item.row.head,lines,item.row.all_lyrics,item.row.squeezed||'',words,phrase,squeezed);
    item.nextLine=nextContextLine(lines,item.match?.line);
    item.needsLines=false;
   }
   return formatHit(item.row,item.match,item.nextLine);
  });

  if(!quickPreScore){
   queryCache.set(cacheKey,{full:true,total:scored.length,items:scored.map(item=>formatHit(item.row,item.match,item.nextLine))});
  }else if(offset===0){
   // Cache only the contiguous prefix of fully refined positions so page 2 never skips or repeats a song.
   const topRefined=[];
   for(let i=0;i<scored.length;i++){
    if(scored[i].needsLines)break;
    topRefined.push(formatHit(scored[i].row,scored[i].match,scored[i].nextLine));
   }
   if(topRefined.length)queryCache.set(cacheKey,{full:false,total:scored.length,items:topRefined});
  }
  while(queryCache.size>QUERY_CACHE_MAX)queryCache.delete(queryCache.keys().next().value);
  return {total:scored.length,items:slice};
 }

 async function count(){await ensureOpen();return stmts.count.get().n;}
 async function has(id){if(!nativeId(id))return false;await ensureOpen();return !!stmts.has.get(id);}
 async function categories(){await ensureOpen();return stmts.categories.all().map(r=>({name:r.name,count:r.count}));}

 async function read(id){
  if(!nativeId(id))return null;
  await ensureOpen();
  const row=stmts.readById.get(id);
  if(!row)return null;
  return {song:cleanSong(JSON.parse(row.song_json)),modified:row.modified};
 }

 function save(raw,expectedModified){
  return inQueue(async()=>{
   await ensureOpen();
   const existing=nativeId(raw?.id)?stmts.metaById.get(raw.id):null;
   if(existing&&Number(expectedModified)!==existing.modified)return {code:409,body:{error:'The library copy of this song changed since you opened it. Save it as a new song, or reopen it from the library.',modified:existing.modified}};
   if(!existing&&stmts.count.get().n>=limit)return {code:409,body:{error:'The song library holds '+limit+' songs.'}};
   const id=existing?existing.id:'wl-'+crypto.randomUUID();
   const modified=Math.max(Date.now(),(existing?.modified||0)+1);
   const song=librarySong(raw,id,modified);
   const params=rowParams(song,modified,existing?.uses||0);
   try{
    db.exec('BEGIN IMMEDIATE');
    if(existing)stmts.updateSong.run(params);else stmts.insertSong.run(params);
    db.exec('COMMIT');
   }catch{
    try{db.exec('ROLLBACK');}catch{}
    throw libraryError('The song library could not be written, so the song was not saved.');
   }
   addFuzzy(params);bump();
   return {code:existing?200:201,body:{id,modified,song}};
  });
 }

 function importSongs(rows){
  return inQueue(async()=>{
   await ensureOpen();
   const existingRows=stmts.allDedupe.all();
   const seen=new Set(),known=new Set();
   for(const r of existingRows){seen.add(r.id);known.add(r.dedupe_key);}
   const added=[],errors=[],modified=Date.now();let skipped=0;
   for(const raw of rows){
    if(nativeId(raw?.id)&&seen.has(raw.id)){skipped++;continue;}
    const key=sameSongKey(raw?.title||'',firstLineOf(raw));
    if(known.has(key)){skipped++;continue;}
    known.add(key);
    const id=nativeId(raw?.id)?raw.id:'wl-'+crypto.randomUUID();
    try{added.push(librarySong(raw,id,modified));seen.add(id);}
    catch(err){errors.push((typeof raw?.title==='string'&&raw.title.trim()?raw.title.slice(0,80):'A song without a title')+': '+err.message);}
   }
   const counts={added:added.length,skipped,failed:errors.length,errors:errors.slice(0,10)};
   if(existingRows.length+added.length>limit)return {code:409,body:{...counts,added:0,error:'This import would bring the library to '+(existingRows.length+added.length)+' songs; it holds '+limit+'. Nothing was imported.'}};
   if(!added.length)return {code:200,body:counts};
   const prepared=added.map(song=>rowParams(song,modified,0));
   try{
    db.exec('BEGIN IMMEDIATE');
    for(const params of prepared)stmts.insertSong.run(params);
    db.exec('COMMIT');
   }catch{
    try{db.exec('ROLLBACK');}catch{}
    throw libraryError('The song library could not be written, so nothing was imported.');
   }
   for(const params of prepared)addFuzzy(params);
   bump();
   return {code:200,body:counts};
  });
 }

 function markUsed(id){
  return inQueue(async()=>{
   await ensureOpen();
   try{
    db.exec('BEGIN IMMEDIATE');
    stmts.markUsed.run(id);
    db.exec('COMMIT');
   }catch{try{db.exec('ROLLBACK');}catch{}throw libraryError('The song usage could not be saved.');}
   bump();
  });
 }

 function remove(id){
  return inQueue(async()=>{
   await ensureOpen();
   if(!stmts.has.get(id))return false;
   try{
    db.exec('BEGIN IMMEDIATE');
    stmts.copyToRemoved.run(Date.now(),id);
    stmts.deleteSong.run(id);
    db.exec('COMMIT');
   }catch{
    try{db.exec('ROLLBACK');}catch{}
    throw libraryError('The song library could not be written, so the song was kept.');
   }
   bump();
   return true;
  });
 }

 function exportAll(){
  return inQueue(async()=>{
   await ensureOpen();
   const songs=[];let bytes=100;
   for(const row of stmts.allExport.iterate()){
    let song;
    try{song=cleanSong(JSON.parse(row.song_json));}
    catch{throw libraryError('“'+row.title+'” could not be read from the song library, so nothing was exported.');}
    bytes+=Buffer.byteLength(row.song_json)+1;
    if(bytes>maxExportBytes)throw Object.assign(new Error('The library is larger than one export file can hold ('+maxExportBytes/1e6+' MB).'),{status:413});
    songs.push(song);
   }
   return {format:'wordlight-song-library',version:1,songs};
  });
 }

 function close(){
  if(!db)return;
  try{db.exec('PRAGMA wal_checkpoint(TRUNCATE);');}catch{}
  try{db.close();}catch{}
  db=null;stmts=null;opening=null;
 }

 return {ensureOpen,count,has,categories,read,save,importSongs,markUsed,remove,exportAll,search,close,dbFile,songDir};
}
