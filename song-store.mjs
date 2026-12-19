// SQLite-backed song library (built-in node:sqlite, zero external dependencies).
// One WAL-mode database (songs/songs.db) holding FTS5 word, trigram, phonetic word and phonetic trigram indexes
// so operators can find songs by title, any lyric line, or just typing what they hear.
// Existing legacy folders (songs/index.json + wl-*.json) and older songs.db files migrate automatically on open.
import {DatabaseSync} from 'node:sqlite';
import {copyFile,mkdir,readFile,rename,unlink} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {cleanSong,foldWords} from './dist/songs.mjs';
import {
 searchEntry,buildPhoneticFields,createFuzzyIndex,scoreExactSong,scorePhoneticSong,scoreFuzzySong,scoreQuorumSong,
 phoneticWord,phoneticWords,expandTokens,FILLER_WORDS,SMALL_WORDS,allowsPrefix,hasWordAt,hasWholePhrase,closeSqueezed,
 MAX_WORDS,STATUS_RANK,LIBRARY
} from './song-search.mjs';

export const NATIVE_ID=/^wl-[a-z0-9-]{8,60}$/;
export const nativeId=id=>typeof id==='string'&&NATIVE_ID.test(id);
const MIGRATE_BATCH=40,QUERY_CACHE_MAX=8,SCHEMA_VERSION=3;
const PHONETIC_WHEN_EXACT_BELOW=100,FUZZY_WHEN_FEWER_THAN=5,PHONETIC_NEIGHBOR_BELOW=25,QUORUM_WHEN_FEWER_THAN=5;

const libraryError=message=>Object.assign(new Error(message),{status:500});
const librarySong=(raw,id,modified)=>cleanSong({...raw,id,source:{app:'wordlight',id,name:raw?.title,modified},category:LIBRARY});
const baseRankOf=(status,uses)=>Math.min(Number(uses)||0,20)*5+(STATUS_RANK[status]??STATUS_RANK.book);
const sameSongKey=(title,firstLine)=>foldWords(title)+'|'+foldWords(firstLine);
const firstLineOf=raw=>{
 const a=raw?.arrangements?.find?.(x=>x.id===raw.arrangementId)||raw?.arrangements?.[0];
 const s=raw?.sections?.find?.(x=>x.id===a?.order?.[0])||raw?.sections?.[0];
 return String(s?.slides?.[0]||'').split('\n')[0];
};
const ftsQuoteExact=word=>'"'+word.replaceAll('"','')+'"';
const ftsQuotePrefix=word=>'"'+word.replaceAll('"','')+'"*';
const ftsTerm=(word,index,total)=>allowsPrefix(word,index,total)?ftsQuotePrefix(word):ftsQuoteExact(word);
const trigramQuote=text=>'"'+text.replaceAll('"','')+'"';
const packLines=lines=>JSON.stringify(lines.map(l=>[l.text,l.words,l.section,l.position,l.page]));
const unpackLines=json=>JSON.parse(json).map(([text,words,section,position,page])=>({text,words,section,position,page}));
const compareScored=(a,b)=>b.score-a.score||a.row.title.localeCompare(b.row.title)||a.row.seq-b.row.seq;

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
 phonetic_head TEXT NOT NULL DEFAULT '',
 phonetic_lyrics TEXT NOT NULL DEFAULT '',
 phonetic_squeezed TEXT NOT NULL DEFAULT '',
 phonetic_stamp INTEGER NOT NULL DEFAULT -1,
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

const PHONETIC_TABLES=`
CREATE VIRTUAL TABLE IF NOT EXISTS songs_phonetic_fts USING fts5(phonetic_head, phonetic_lyrics, content='songs', content_rowid='seq', tokenize='unicode61');
CREATE VIRTUAL TABLE IF NOT EXISTS songs_phonetic_vocab USING fts5vocab(songs_phonetic_fts, row);
CREATE VIRTUAL TABLE IF NOT EXISTS songs_phonetic_sq_fts USING fts5(phonetic_squeezed, content='songs', content_rowid='seq', tokenize='trigram');
`;

const PHONETIC_TRIGGERS=`
CREATE TRIGGER IF NOT EXISTS songs_ph_ai AFTER INSERT ON songs BEGIN
 INSERT INTO songs_phonetic_fts(rowid, phonetic_head, phonetic_lyrics) VALUES (new.seq, new.phonetic_head, new.phonetic_lyrics);
 INSERT INTO songs_phonetic_sq_fts(rowid, phonetic_squeezed) VALUES (new.seq, new.phonetic_squeezed);
END;
CREATE TRIGGER IF NOT EXISTS songs_ph_ad AFTER DELETE ON songs BEGIN
 INSERT INTO songs_phonetic_fts(songs_phonetic_fts, rowid, phonetic_head, phonetic_lyrics) VALUES ('delete', old.seq, old.phonetic_head, old.phonetic_lyrics);
 INSERT INTO songs_phonetic_sq_fts(songs_phonetic_sq_fts, rowid, phonetic_squeezed) VALUES ('delete', old.seq, old.phonetic_squeezed);
END;
CREATE TRIGGER IF NOT EXISTS songs_ph_au AFTER UPDATE OF phonetic_head, phonetic_lyrics, phonetic_squeezed ON songs BEGIN
 INSERT INTO songs_phonetic_fts(songs_phonetic_fts, rowid, phonetic_head, phonetic_lyrics) VALUES ('delete', old.seq, old.phonetic_head, old.phonetic_lyrics);
 INSERT INTO songs_phonetic_sq_fts(songs_phonetic_sq_fts, rowid, phonetic_squeezed) VALUES ('delete', old.seq, old.phonetic_squeezed);
 INSERT INTO songs_phonetic_fts(rowid, phonetic_head, phonetic_lyrics) VALUES (new.seq, new.phonetic_head, new.phonetic_lyrics);
 INSERT INTO songs_phonetic_sq_fts(rowid, phonetic_squeezed) VALUES (new.seq, new.phonetic_squeezed);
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
  lines_json:packLines(entry.lines),preview:buildPreviewFromLines(entry.lines),
  phonetic_head:entry.phHead,phonetic_lyrics:entry.phAll,phonetic_squeezed:entry.phSqueezed,
  phonetic_stamp:modified,
  song_json:JSON.stringify(song)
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
  const userVersion=db.prepare('PRAGMA user_version').get().user_version;
  const needFullMigration=userVersion<SCHEMA_VERSION||!cols.includes('phonetic_head')||!cols.includes('phonetic_lyrics')||!cols.includes('phonetic_squeezed')||!cols.includes('phonetic_stamp');
  if(needFullMigration){
   // Drop phonetic triggers before backfilling so external-content FTS5 never tries to delete unindexed rows.
   db.exec('DROP TRIGGER IF EXISTS songs_ph_ai; DROP TRIGGER IF EXISTS songs_ph_ad; DROP TRIGGER IF EXISTS songs_ph_au;');
   if(!cols.includes('phonetic_head'))db.exec("ALTER TABLE songs ADD COLUMN phonetic_head TEXT NOT NULL DEFAULT ''");
   if(!cols.includes('phonetic_lyrics'))db.exec("ALTER TABLE songs ADD COLUMN phonetic_lyrics TEXT NOT NULL DEFAULT ''");
   if(!cols.includes('phonetic_squeezed'))db.exec("ALTER TABLE songs ADD COLUMN phonetic_squeezed TEXT NOT NULL DEFAULT ''");
   if(!cols.includes('phonetic_stamp'))db.exec('ALTER TABLE songs ADD COLUMN phonetic_stamp INTEGER NOT NULL DEFAULT -1');
   db.exec(PHONETIC_TABLES);
   const hasRows=!!db.prepare('SELECT 1 FROM songs LIMIT 1').get();
   if(hasRows){
    const rows=db.prepare('SELECT seq,head,lines_json,modified FROM songs').all();
    const upd=db.prepare('UPDATE songs SET phonetic_head=?, phonetic_lyrics=?, phonetic_squeezed=?, phonetic_stamp=? WHERE seq=?');
    db.exec('BEGIN IMMEDIATE');
    try{
     for(const row of rows){
      let lines=[];try{lines=unpackLines(row.lines_json);}catch{}
      const ph=buildPhoneticFields(row.head,lines);
      upd.run(ph.phHead,ph.phAll,ph.phSqueezed,row.modified,row.seq);
     }
     db.exec("INSERT INTO songs_phonetic_fts(songs_phonetic_fts) VALUES('rebuild'); INSERT INTO songs_phonetic_sq_fts(songs_phonetic_sq_fts) VALUES('rebuild');");
     db.exec(PHONETIC_TRIGGERS);
     db.exec('PRAGMA user_version='+SCHEMA_VERSION);
     db.exec('COMMIT');
    }catch(err){try{db.exec('ROLLBACK');}catch{}throw err;}
   }else{
    db.exec(PHONETIC_TRIGGERS);
    db.exec('PRAGMA user_version='+SCHEMA_VERSION);
   }
  }else{
   db.exec(PHONETIC_TABLES);
   db.exec(PHONETIC_TRIGGERS);
   // Repair rows saved or edited by an earlier Wordlight version after a rollback (phonetic_stamp lags modified).
   const stale=db.prepare('SELECT seq,head,lines_json,modified FROM songs WHERE phonetic_stamp!=modified').all();
   if(stale.length){
    const upd=db.prepare('UPDATE songs SET phonetic_head=?, phonetic_lyrics=?, phonetic_squeezed=?, phonetic_stamp=? WHERE seq=?');
    db.exec('BEGIN IMMEDIATE');
    try{
     for(const row of stale){
      let lines=[];try{lines=unpackLines(row.lines_json);}catch{}
      const ph=buildPhoneticFields(row.head,lines);
      upd.run(ph.phHead,ph.phAll,ph.phSqueezed,row.modified,row.seq);
     }
     db.exec('COMMIT');
    }catch(err){try{db.exec('ROLLBACK');}catch{}throw err;}
   }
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
 let version=0,fuzzy=null,phFuzzy=null;
 const queryCache=new Map();

 const inQueue=task=>{const run=queue.then(task,task);queue=run.catch(()=>{});return run;};
 function bump(){version++;queryCache.clear();}
 // Another connection (the server, when this store is the search thread's) may have changed the songs since the last search.
 let dataVersion=null;
 function noticeOtherWriters(){const now=stmts.dataVersion.get().data_version;if(dataVersion!==null&&now!==dataVersion)bump();dataVersion=now;}
 // Drops cached typo word lists and query results so they rebuild lazily only when needed.
 function invalidate(){fuzzy=null;phFuzzy=null;bump();}
 // Reads the word lists for typing mistakes again, as they are now.
 async function warm(){await ensureOpen();invalidate();ensureFuzzy();ensurePhoneticFuzzy();}

 function prepareStatements(conn){
  return {
   dataVersion:conn.prepare('PRAGMA data_version'),
   count:conn.prepare('SELECT COUNT(*) AS n FROM songs'),
   has:conn.prepare('SELECT 1 AS ok FROM songs WHERE id=?'),
   metaById:conn.prepare('SELECT id,modified,uses FROM songs WHERE id=?'),
   readById:conn.prepare('SELECT modified,song_json FROM songs WHERE id=?'),
   categories:conn.prepare('SELECT category AS name, COUNT(*) AS count FROM songs GROUP BY category ORDER BY count DESC, name COLLATE NOCASE ASC'),
   allDedupe:conn.prepare('SELECT id,dedupe_key FROM songs'),
   allExport:conn.prepare('SELECT title,song_json FROM songs ORDER BY seq ASC'),
   insertSong:conn.prepare(`INSERT INTO songs
    (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,preview,phonetic_head,phonetic_lyrics,phonetic_squeezed,phonetic_stamp,song_json)
    VALUES ($id,$title,$author,$artist,$ccli,$collection,$category,$status,$modified,$uses,$base_rank,$head,$all_lyrics,$squeezed,$dedupe_key,$lines_json,$preview,$phonetic_head,$phonetic_lyrics,$phonetic_squeezed,$phonetic_stamp,$song_json)`),
   updateSong:conn.prepare(`UPDATE songs SET
    title=$title,author=$author,artist=$artist,ccli=$ccli,collection=$collection,category=$category,status=$status,
    modified=$modified,uses=$uses,base_rank=$base_rank,head=$head,all_lyrics=$all_lyrics,squeezed=$squeezed,
    dedupe_key=$dedupe_key,lines_json=$lines_json,preview=$preview,
    phonetic_head=$phonetic_head,phonetic_lyrics=$phonetic_lyrics,phonetic_squeezed=$phonetic_squeezed,
    phonetic_stamp=$phonetic_stamp,song_json=$song_json WHERE id=$id`),
   markUsed:conn.prepare('UPDATE songs SET uses=uses+1, base_rank=CASE WHEN uses+1>=20 THEN 100 ELSE (uses+1)*5 END + (CASE status WHEN \'checked\' THEN 30 WHEN \'book\' THEN 20 WHEN \'draft\' THEN 10 WHEN \'reserve\' THEN 0 ELSE 20 END) WHERE id=?'),
   copyToRemoved:conn.prepare('INSERT OR REPLACE INTO removed_songs (id,title,removed_at,song_json) SELECT id,title,?,song_json FROM songs WHERE id=?'),
   deleteSong:conn.prepare('DELETE FROM songs WHERE id=?'),
   allVocabTerms:conn.prepare('SELECT term FROM songs_vocab WHERE length(term)>=4'),
   allPhoneticVocabTerms:conn.prepare('SELECT term FROM songs_phonetic_vocab WHERE length(term)>=3'),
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
    (id,title,author,artist,ccli,collection,category,status,modified,uses,base_rank,head,all_lyrics,squeezed,dedupe_key,lines_json,preview,phonetic_head,phonetic_lyrics,phonetic_squeezed,phonetic_stamp,song_json)
    VALUES ($id,$title,$author,$artist,$ccli,$collection,$category,$status,$modified,$uses,$base_rank,$head,$all_lyrics,$squeezed,$dedupe_key,$lines_json,$preview,$phonetic_head,$phonetic_lyrics,$phonetic_squeezed,$phonetic_stamp,$song_json)`);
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
  const idx=createFuzzyIndex({minLen:4});
  for(const row of stmts.allVocabTerms.iterate())idx.addWord(row.term);
  fuzzy=idx;return fuzzy;
 }
 function ensurePhoneticFuzzy(){
  if(phFuzzy)return phFuzzy;
  const idx=createFuzzyIndex({minLen:3});
  for(const row of stmts.allPhoneticVocabTerms.iterate())idx.addWord(row.term);
  phFuzzy=idx;return phFuzzy;
 }
 function addFuzzy(params){
  if(fuzzy){fuzzy.addText(params.head);fuzzy.addText(params.all_lyrics);}
  if(phFuzzy){phFuzzy.addText(params.phonetic_head);phFuzzy.addText(params.phonetic_lyrics);}
 }

 function filterWhere({source,category,searchReserve}){
  const clauses=[],args=[];
  if(category){clauses.push('s.category=?');args.push(category);}
  if(source==='drafts'){clauses.push("s.status='draft'");}
  else if(!searchReserve&&source==='all'){clauses.push("s.status!='reserve'");}
  return {where:clauses.length?' AND '+clauses.join(' AND '):'',args};
 }

 function formatHit(row,match,nextLine='',previewOverride){
  const preview=parsePreview(previewOverride!==undefined?previewOverride:row.preview);
  return {
   id:row.id,name:row.title,category:row.category,modified:row.modified,source:'wordlight',
   artist:row.artist,status:row.status,
   ...(match?.match&&match.match!=='exact'?{match:match.match}:{}),
   ...(preview?{preview}:{}),
   ...(match?.line?{line:match.line.text,section:match.line.section,position:match.line.position,page:match.line.page,...(nextLine?{nextLine}:{})}:{})
  };
 }

 const liteRow=r=>({seq:r.seq,id:r.id,title:r.title,artist:r.artist,status:r.status,category:r.category,modified:r.modified,base_rank:r.base_rank,preview:r.preview||''});

 function loadDetailsMap(seqs,needLines=true,extraCols=''){
  const map=new Map();
  if(!seqs.length)return map;
  const cols=(needLines?'SELECT seq,preview,lines_json':'SELECT seq,preview')+(extraCols?','+extraCols:'');
  for(let i=0;i<seqs.length;i+=500){
   const chunk=seqs.slice(i,i+500);
   const placeholders=chunk.map(()=>'?').join(',');
   for(const r of db.prepare(cols+' FROM songs WHERE seq IN ('+placeholders+')').all(...chunk)){
    const det={preview:r.preview,lines:needLines?unpackLines(r.lines_json):null};
    if(extraCols){
     if(r.head!==undefined){det.head=r.head;det.all_lyrics=r.all_lyrics;det.squeezed=r.squeezed;}
     if(r.phonetic_head!==undefined){det.phonetic_head=r.phonetic_head;det.phonetic_lyrics=r.phonetic_lyrics;det.phonetic_squeezed=r.phonetic_squeezed;}
    }
    map.set(r.seq,det);
   }
  }
  return map;
 }

 // Monotonic top-K lazy refinement: because every rough score is a strict upper bound of the refined score,
 // looping until positions 0..goal-1 contain zero unrefined rows fixes their exact order across all pages.
 function refineScoredItem(item,det,ctx){
  const lines=det?.lines||[];
  if(det)item.row.preview=det.preview;
  let match=null;
  if(det&&item.refine==='exact'){
   match=scoreExactSong(det.head||'',lines,det.all_lyrics||'',det.squeezed||'',ctx.words,ctx.phrase,ctx.squeezed,foldWords(item.row.title));
  }else if(det&&item.refine==='ph'){
   match=scorePhoneticSong(det.phonetic_head||'',lines,det.phonetic_lyrics||'',det.phonetic_squeezed||'',ctx.phWords,ctx.phPhrase,ctx.phSq,phoneticWords(foldWords(item.row.title)).join(' '));
  }else if(det&&item.refine==='nf'&&ctx.nfPh?.length){
   match=scorePhoneticSong(det.phonetic_head||'',lines,det.phonetic_lyrics||'',det.phonetic_squeezed||'',ctx.nfPh,ctx.nfPhrase,ctx.nfSq,phoneticWords(foldWords(item.row.title)).join(' '));
  }
  if(match){item.match=match;item.nextLine=nextContextLine(lines,match.line);item.score=match.score+item.row.base_rank;}
  else item.score=-1;
  item.refine='';
 }

 function ensureRefined(scored,targetCount,ctx){
  const goal=Math.min(scored.length,targetCount);
  for(let pass=0;;pass++){
   scored.sort(compareScored);
   const need=[];
   for(let i=0;i<goal;i++)if(scored[i].refine)need.push(scored[i]);
   if(!need.length)return;
   const extra=pass===0?40:Math.min(250,60*pass);
   const prefetchEnd=Math.min(scored.length,goal+extra);
   for(let i=goal;i<prefetchEnd&&need.length<goal+extra;i++)if(scored[i].refine)need.push(scored[i]);
   let needExact=false,needPh=false;
   for(const it of need){if(it.refine==='exact')needExact=true;else needPh=true;}
   const extraCols=(needExact?'head,all_lyrics,squeezed':'')+(needExact&&needPh?',':'')+(needPh?'phonetic_head,phonetic_lyrics,phonetic_squeezed':'');
   const details=loadDetailsMap(need.map(it=>it.row.seq),true,extraCols);
   for(const it of need)refineScoredItem(it,details.get(it.row.seq),ctx);
  }
 }

 async function search({query='',source='all',category='',searchReserve=true,offset=0,limit=50}={}){
  await ensureOpen();noticeOtherWriters();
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
   if(cached.hasDeferred){
    ensureRefined(cached.scored,Math.max(150,offset+size),cached.ctx);
    while(cached.scored.length&&cached.scored[cached.scored.length-1].score<0)cached.scored.pop();
    cached.hasDeferred=cached.scored.some(it=>it.refine);
    if(!cached.hasDeferred)cached.ctx=null;
   }
   const slice=cached.scored.slice(offset,offset+size).map(it=>formatHit(it.row,it.match,it.nextLine));
   return {total:cached.scored.length,items:slice};
  }

  const joined=words.join(' '),phrase=' '+joined,squeezed=words.join('');
  const phWords=phoneticWords(joined);
  const phPhrase=phWords.length?' '+phWords.join(' '):'';
  const phSq=phWords.join('').replace(/(.)\1+/g,'$1');
  const {where,args}=filterWhere({source,category,searchReserve});

  // ---- Tier 1: Exact FTS5 + exact squeezed trigram ----
  // Stream rows one by one so large result sets ("lord", "god") never pin thousands of full-lyric rows in V8 old space.
  const exactCols='SELECT s.seq,s.id,s.title,s.artist,s.status,s.category,s.modified,s.base_rank,s.head,s.all_lyrics'+(squeezed.length>=5?',s.squeezed':'');
  const exactFts=words.map((w,i)=>ftsTerm(w,i,words.length)).join(' ');
  const scored=[];
  const foundSeq=new Set();
  const seenExact=new Set();
  const nWords=words.length;
  const scoreRoughExact=row=>{
   if(seenExact.has(row.seq))return;
   seenExact.add(row.seq);
   const allHas=words.every((w,i)=>hasWordAt(row.all_lyrics,w,i,nWords));
   const headHas=words.every((w,i)=>hasWordAt(row.head,w,i,nWords));
   const sqHas=squeezed.length>=5&&row.squeezed?.includes(squeezed);
   if(!allHas&&!headHas&&!sqHas)return;
   // Upper bound >= every score scoreExactSong can assign for this row.
   let rough=0;
   // The head begins with the title, so only a head that begins with the query can be an exact title.
   if(row.head.startsWith(phrase))rough=foldWords(row.title)===joined?980:hasWholePhrase(row.head,phrase)?940:910;
   else if(row.all_lyrics.includes(phrase))rough=890;
   else if(row.head.includes(phrase))rough=830;
   else if(sqHas)rough=760;
   else if(allHas)rough=740;
   else if(headHas)rough=610;
   scored.push({row:liteRow(row),match:null,nextLine:'',score:rough+row.base_rank,refine:'exact'});
   foundSeq.add(row.seq);
  };
  for(const row of db.prepare(
   exactCols+' FROM songs_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_fts MATCH ?'+where
  ).iterate(exactFts,...args))scoreRoughExact(row);

  if(squeezed.length>=5){
   for(const row of db.prepare(
    exactCols+' FROM songs_squeezed_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_squeezed_fts MATCH ?'+where
   ).iterate(trigramQuote(squeezed),...args))scoreRoughExact(row);
  }
  const exactCount=scored.length;

  // ---- Tier 2: Phonetic ("type what you hear") FTS5 + phonetic squeezed + filler-stripped ----
  const phLiteCols='SELECT s.seq,s.id,s.title,s.artist,s.status,s.category,s.modified,s.base_rank,s.phonetic_head,s.phonetic_lyrics,s.phonetic_squeezed';
  const phFullCols=phLiteCols+',s.preview,s.lines_json';
  const noFillers=words.filter(w=>!FILLER_WORDS.has(w));
  const nfPh=noFillers.length&&noFillers.length<words.length?phoneticWords(noFillers.join(' ')):null;
  const nfPhrase=nfPh?.length?' '+nfPh.join(' '):'';
  const nfSq=nfPh?.length?nfPh.join('').replace(/(.)\1+/g,'$1'):'';
  const phJoined=phWords.join(' '),nfJoined=nfPh?.length?nfPh.join(' '):'';
  const roughPhonetic=(row,pw,pp,ps,pj)=>{
   const n=pw.length;
   if(!n&&ps.length<5)return 0;
   const allHas=n>0&&pw.every((w,i)=>hasWordAt(row.phonetic_lyrics,w,i,n));
   const headHas=n>0&&pw.every((w,i)=>hasWordAt(row.phonetic_head,w,i,n));
   const sqHas=ps.length>=5&&row.phonetic_squeezed.includes(ps);
   if(!allHas&&!headHas&&!sqHas)return 0;
   // Upper bound >= every score scorePhoneticSong can assign for this row.
   if(pj&&phoneticWords(foldWords(row.title)).join(' ')===pj)return 750;
   if(n&&row.phonetic_head.startsWith(pp))return hasWholePhrase(row.phonetic_head,pp)?710:685;
   if(n&&row.phonetic_lyrics.includes(pp))return 670;
   if(n&&row.phonetic_head.includes(pp))return 615;
   if(sqHas)return 575;
   if(allHas)return 560;
   if(headHas)return 490;
   return 0;
  };
  let phoneticTitleHits=0;
  if(scored.length<PHONETIC_WHEN_EXACT_BELOW&&(phWords.length||phSq.length>=5)){
   const phMap=new Map();
   const collectPh=(sql,param)=>{
    try{
     for(const r of db.prepare(sql).all(param,...args)){
      if(!foundSeq.has(r.seq)&&!phMap.has(r.seq))phMap.set(r.seq,r);
     }
    }catch{}
   };
   if(phWords.length){
    const phFts=phWords.map((w,i)=>ftsTerm(w,i,phWords.length)).join(' ');
    collectPh(phLiteCols+' FROM songs_phonetic_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_fts MATCH ?'+where+' ORDER BY bm25(songs_phonetic_fts, 4.0, 1.0) LIMIT 200',phFts);
   }
   if(phSq.length>=5){
    collectPh(phLiteCols+' FROM songs_phonetic_sq_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_sq_fts MATCH ?'+where+' LIMIT 120',trigramQuote(phSq));
   }
   if(nfPh?.length){
    const nfFts=nfPh.map((w,i)=>ftsTerm(w,i,nfPh.length)).join(' ');
    collectPh(phLiteCols+' FROM songs_phonetic_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_fts MATCH ?'+where+' ORDER BY bm25(songs_phonetic_fts, 4.0, 1.0) LIMIT 120',nfFts);
   }
   for(const row of phMap.values()){
    let rough=roughPhonetic(row,phWords,phPhrase,phSq,phJoined);
    let mode='ph';
    if(!rough&&nfPh?.length){rough=roughPhonetic(row,nfPh,nfPhrase,nfSq,nfJoined);mode='nf';}
    if(rough){
     if(rough>=685)phoneticTitleHits++;
     scored.push({row:liteRow(row),match:null,nextLine:'',score:rough+row.base_rank,refine:mode});
     foundSeq.add(row.seq);
    }
   }
  }

  // ---- Tier 3: Exact-vocab typos + phonetic-vocab neighbors + cross-boundary squeezed phonetic ----
  // 3a. Classic keyboard typos on exact vocabulary ("miracel", "olorn", "sinah", "shne on").
  if(scored.length<FUZZY_WHEN_FEWER_THAN){
   const idx=ensureFuzzy();
   const alternatives=words.map(w=>idx.spellings(w));
   if(alternatives.some((opts,i)=>opts[0]!==words[i])){
    const fuzzyQuery=alternatives.map((opts,i)=>'('+opts.slice(0,12).map(o=>ftsTerm(o,i,words.length)).join(' OR ')+')').join(' AND ');
    try{
     const fuzzyRows=db.prepare(
      'SELECT s.seq,s.id,s.title,s.artist,s.status,s.category,s.modified,s.base_rank,s.head,s.all_lyrics,s.preview,s.lines_json '
      +'FROM songs_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_fts MATCH ?'+where+' LIMIT 100'
     ).all(fuzzyQuery,...args);
     for(const row of fuzzyRows){
      if(foundSeq.has(row.seq))continue;
      const lines=unpackLines(row.lines_json);
      const match=scoreFuzzySong(row.head,lines,row.all_lyrics,alternatives);
      if(match){
       scored.push({row:liteRow(row),match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,refine:''});
       foundSeq.add(row.seq);
      }
     }
    }catch{}
   }
  }

  // 3b. Phonetic edit-distance neighbors ("way meka" -> "way maker", "fada" -> "father", "agbenilagbetan" -> "agbanilagbatan").
  // Also runs when exactCount === 0 and phonetic hits are few (< 25) or have no title matches, so body-only decoys ("wee mee ka") cannot hide "Way Maker".
  if((scored.length<FUZZY_WHEN_FEWER_THAN||(exactCount===0&&(scored.length<PHONETIC_NEIGHBOR_BELOW||phoneticTitleHits===0)))&&phWords.length){
   const pIdx=ensurePhoneticFuzzy();
   const phAlts=phWords.map(w=>w.length>=4?pIdx.neighbors(w,10):[w]);
   if(phAlts.some(opts=>opts.length>1)){
    const phFuzzyQ=phAlts.map((opts,i)=>'('+opts.map(o=>ftsTerm(o,i,phWords.length)).join(' OR ')+')').join(' AND ');
    try{
     const pfRows=db.prepare(
      phFullCols+' FROM songs_phonetic_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_fts MATCH ?'+where+' ORDER BY bm25(songs_phonetic_fts, 4.0, 1.0) LIMIT 100'
     ).all(phFuzzyQ,...args);
     for(const row of pfRows){
      if(foundSeq.has(row.seq))continue;
      const lines=unpackLines(row.lines_json);
      const rawTitle=foldWords(row.title);
      const phTitle=phoneticWords(rawTitle).join(' ');
      const match=scoreFuzzySong(row.phonetic_head,lines,row.phonetic_lyrics,phAlts,{phonetic:true,phTitle,rawTitle,rawWords:words});
      if(match){
       scored.push({row:liteRow(row),match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,refine:''});
       foundSeq.add(row.seq);
      }
     }
    }catch{}
   }
  }

  // 3c. Cross-boundary squeezed phonetic anchor search ("narakele mo" -> "Nara ekele mo").
  if(scored.length<FUZZY_WHEN_FEWER_THAN&&phSq.length>=6){
   const half=Math.floor(phSq.length/2);
   const a1=phSq.slice(0,Math.max(4,half)),a2=phSq.slice(Math.min(phSq.length-4,half));
   try{
    const anchorQ=a1===a2?trigramQuote(a1):trigramQuote(a1)+' OR '+trigramQuote(a2);
    const aRows=db.prepare(
     phLiteCols+' FROM songs_phonetic_sq_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_sq_fts MATCH ?'+where+' ORDER BY bm25(songs_phonetic_sq_fts) LIMIT 100'
    ).all(anchorQ,...args);
    const matchedRows=[];
    for(const row of aRows){
     if(foundSeq.has(row.seq)||!closeSqueezed(row.phonetic_squeezed,phSq))continue;
     matchedRows.push(row);
    }
    if(matchedRows.length){
     const detMap=loadDetailsMap(matchedRows.map(r=>r.seq),true);
     for(const row of matchedRows){
      const det=detMap.get(row.seq);
      const lines=det?.lines||[];
      if(det)row.preview=det.preview;
      const match=scoreFuzzySong(row.phonetic_head,lines,row.phonetic_lyrics,[],{phonetic:true,phSq});
      if(match){
       scored.push({row:liteRow(row),match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,refine:''});
       foundSeq.add(row.seq);
      }
     }
    }
   }catch{}
  }

  // ---- Tier 4: Relaxed quorum hearing fallback for 3+ word queries when a word was misheard/added/skipped ----
  if(scored.length<QUORUM_WHEN_FEWER_THAN&&words.length>=3){
   const contentPh=[];
   const seenPh=new Set();
   for(const raw of expandTokens(words)){
    if(FILLER_WORDS.has(raw)||SMALL_WORDS.has(raw))continue;
    const pw=phoneticWord(raw);
    if(pw.length>=2&&!seenPh.has(pw)){seenPh.add(pw);contentPh.push(pw);}
   }
   if(contentPh.length>=2){
    const orQ=contentPh.map(w=>w.length>=3?ftsQuotePrefix(w):ftsQuoteExact(w)).join(' OR ');
    try{
     const qRows=db.prepare(
      phLiteCols+' FROM songs_phonetic_fts f JOIN songs s ON s.seq=f.rowid WHERE songs_phonetic_fts MATCH ?'+where+' ORDER BY bm25(songs_phonetic_fts) LIMIT 80'
     ).all(orQ,...args);
     const passGate=qRows.filter(row=>{
      if(foundSeq.has(row.seq))return false;
      const hay=row.phonetic_head+row.phonetic_lyrics;
      let hits=0;
      for(const pw of contentPh)if(hay.includes(' '+pw))hits++;
      return hits>=2;
     });
     if(passGate.length){
      const detMap=loadDetailsMap(passGate.map(r=>r.seq),true);
      for(const row of passGate){
       const det=detMap.get(row.seq);
       const lines=det?.lines||[];
       if(det)row.preview=det.preview;
       const match=scoreQuorumSong(row.phonetic_head,lines,row.phonetic_lyrics,words,phWords);
       if(match){
        scored.push({row:liteRow(row),match,nextLine:nextContextLine(lines,match.line),score:match.score+row.base_rank,refine:''});
        foundSeq.add(row.seq);
       }
      }
     }
    }catch{}
   }
  }

  // Refine top deferred rows monotonically so page 1, 2, 3... never repeat or skip a song.
  const refineCtx={words,phrase,squeezed,phWords,phPhrase,phSq,nfPh,nfPhrase,nfSq};

  let hasDeferred=scored.some(it=>it.refine);
  if(hasDeferred){
   ensureRefined(scored,Math.max(150,offset+size),refineCtx);
   hasDeferred=scored.some(it=>it.refine);
  }else{
   scored.sort(compareScored);
  }
  // Drop any row whose refinement returned null (defensive guard against malformed lines_json).
  while(scored.length&&scored[scored.length-1].score<0)scored.pop();

  const slice=scored.slice(offset,offset+size).map(it=>formatHit(it.row,it.match,it.nextLine));
  queryCache.set(cacheKey,{scored,hasDeferred,ctx:hasDeferred?refineCtx:null});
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
  db=null;stmts=null;opening=null;fuzzy=null;phFuzzy=null;dataVersion=null;queryCache.clear();
 }

 return {ensureOpen,count,has,categories,read,save,importSongs,markUsed,remove,exportAll,search,warm,invalidate,close,dbFile,songDir};
}
