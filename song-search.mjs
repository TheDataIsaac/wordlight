// Line search for the song library. Every lyric line is held in memory on the laptop, folded so that tone marks, case,
// apostrophes and punctuation don't matter. The operator can type any line they hear, and a result says which line
// matched and where it is in the song, so sending it opens that part.
import {foldWords} from './dist/songs.mjs';

const MAX_WORDS=12,FUZZY_WHEN_FEWER_THAN=3;
const STATUS_RANK={checked:30,book:20,draft:10,reserve:0};
const LIBRARY='Wordlight library';

// One search entry for one song. A line sung twice is held once, at its first place in the arrangement.
export function searchEntry(song,{uses=0,modified=0}={}){
 const arrangement=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0],seen=new Set(),lines=[];
 for(const section of song.sections){
  const position=arrangement.order.indexOf(section.id);if(position<0)continue;
  // Deck pages count only the slides shown at that position, so hidden pages are left out of the numbering.
  const hidden=new Set(arrangement.hidden?.[position]||[]);let shown=-1;
  section.slides.forEach((slide,index)=>{
   if(hidden.has(index))return;
   const page=++shown;
   for(const text of slide.split('\n')){
    const words=foldWords(text);if(!words||seen.has(words))continue;seen.add(words);
    lines.push({text:text.trim(),words:' '+words,section:section.label,position,page});
   }
  });
 }
 const meta=song.meta,artist=meta.artist||meta.author||'';
 return withJoined({id:song.id,name:song.title,artist,status:meta.status||'',category:meta.collection||LIBRARY,modified,uses,lines,
  head:' '+foldWords([song.title,meta.aliases,artist,meta.collection,meta.number].filter(Boolean).join(' '))});
}
// The whole song's words in two strings, for the quick check that rules most songs out of a search.
function withJoined(entry){
 entry.all=entry.lines.map(l=>l.words).join('');
 entry.squeezed=entry.lines.map(l=>l.words.replaceAll(' ','')).join(' ');
 return entry;
}
// What the cache file keeps of an entry, and the entry again from it. How often a song is used and when it changed
// come from the library, not the cache, so they are always current.
export function entryForCache(entry){
 return [entry.id,entry.name,entry.artist,entry.status,entry.category,entry.head,entry.lines.map(l=>[l.text,l.words,l.section,l.position,l.page])];
}
export function entryFromCache(saved,{uses=0,modified=0}={}){
 const [id,name,artist,status,category,head,lines]=saved;
 return withJoined({id,name,artist,status,category,modified,uses,head,lines:lines.map(([text,words,section,position,page])=>({text,words,section,position,page}))});
}
// Every word of four letters or more in the lyrics and in each song's title, aliases and artist, so a typo in any of
// them can be put right.
export function vocabulary(entries){
 const words=new Set();
 const add=text=>{for(const word of text.split(' '))if(word.length>=4)words.add(word);};
 for(const entry of entries){for(const line of entry.lines)add(line.words);add(entry.head||'');}
 return words;
}
// Edit distance, where swapping two letters counts as one typo. It gives up once it passes the limit, which is what
// keeps the typo check fast.
function closeEnough(a,b,limit){
 if(Math.abs(a.length-b.length)>limit)return false;
 let older=[],previous=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const row=[i];let best=i;
  for(let j=1;j<=b.length;j++){
   row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],older[j-2]+1);
   if(row[j]<best)best=row[j];
  }
  if(best>limit)return false;
  older=previous;previous=row;
 }
 return previous[b.length]<=limit;
}
// A word nobody sings is treated as a typo: it stands for the words within one or two letters of it.
function spellings(word,known){
 if(word.length<4)return [word];
 for(const w of known)if(w.startsWith(word))return [word];
 const limit=word.length>=8?2:1,close=[];
 for(const w of known)if(closeEnough(word,w,limit))close.push(w);
 return close.length?close:[word];
}
const hasWord=(text,word)=>text.includes(' '+word);
function bestLine(entry,words,phrase,squeezed){
 let best=null,score=0;
 for(const line of entry.lines){
  let s=0;
  if(line.words.startsWith(phrase))s=850;
  else if(line.words.includes(phrase))s=800;
  // Same letters, split differently: "ko rin" for "korin", "mofe" for "mo fe".
  else if(squeezed.length>=6&&line.words.replaceAll(' ','').includes(squeezed))s=700;
  else if(words.every(w=>hasWord(line.words,w)))s=600;
  if(s>score){score=s;best=line;}
 }
 return {line:best,score};
}
function exactMatch(entry,words,phrase,squeezed){
 // Most songs fail this one check, which is what keeps a search over every line fast.
 if(!words.every(w=>hasWord(entry.all,w))&&!words.every(w=>hasWord(entry.head,w))&&!(squeezed.length>=6&&entry.squeezed.includes(squeezed)))return null;
 const {line,score}=bestLine(entry,words,phrase,squeezed);
 let title=0;
 if(entry.head.startsWith(phrase))title=900;
 else if(entry.head.includes(phrase))title=750;
 else if(words.every(w=>hasWord(entry.head,w)))title=500;
 if(score||title)return {line:score?line:null,score:Math.max(score,title)};
 // Every word somewhere in the song, across lines.
 if(words.every(w=>hasWord(entry.all,w)))return {line:entry.lines.find(l=>hasWord(l.words,words[0])),score:300};
 return null;
}
function fuzzyMatch(entry,alternatives){
 const inText=(text,options)=>options.some(w=>hasWord(text,w));
 const line=entry.lines.find(l=>alternatives.every(options=>inText(l.words,options)));
 if(line)return {line,score:250};
 if(alternatives.every(options=>inText(entry.head,options)))return {line:null,score:220};
 if(alternatives.every(options=>inText(entry.all,options)))return {line:entry.lines.find(l=>inText(l.words,alternatives[0])),score:150};
 return null;
}
const result=(entry,match)=>({id:entry.id,name:entry.name,category:entry.category,modified:entry.modified,source:'wordlight',artist:entry.artist,status:entry.status,uses:entry.uses,score:match.score+Math.min(entry.uses,20)*5+(STATUS_RANK[entry.status]??STATUS_RANK.book),
 ...(match.line?{line:match.line.text,section:match.line.section,position:match.line.position,page:match.line.page}:{})});
const ranked=hits=>hits.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).map(({score,uses,...hit})=>hit);
// Every matching song, best first. `known` is the vocabulary, built once and passed in, or a function that builds it.
export function findInSongbook(entries,query,known){
 const words=foldWords(query).split(' ').filter(Boolean).slice(0,MAX_WORDS);
 // An empty box lists everything. Punctuation or emoji alone is a search that found nothing.
 if(!words.length)return String(query).trim()?[]:ranked(entries.map(entry=>result(entry,{line:null,score:0})));
 const phrase=' '+words.join(' '),squeezed=words.join(''),hits=[];
 for(const entry of entries){const match=exactMatch(entry,words,phrase,squeezed);if(match)hits.push(result(entry,match));}
 if(hits.length<FUZZY_WHEN_FEWER_THAN&&known){
  const vocab=typeof known==='function'?known():known;
  const alternatives=words.map(word=>spellings(word,vocab)),found=new Set(hits.map(h=>h.id));
  if(alternatives.some((options,i)=>options[0]!==words[i]))for(const entry of entries){
   if(found.has(entry.id))continue;
   const match=fuzzyMatch(entry,alternatives);if(match)hits.push(result(entry,match));
  }
 }
 return ranked(hits);
}
