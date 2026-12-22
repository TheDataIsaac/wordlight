// Line and "type what you hear" search for the song library.
// Every lyric line is folded so tone marks, case, apostrophes and punctuation don't matter, and also mapped to a
// multilingual phonetic form (English, Yoruba, Igbo, Hausa, Pidgin and worship names) so operators can type what they
// hear ("eshe baba", "kabiesi", "way meka", "wothi is the lam", "narakele", "aleluya") and jump straight to that slide.
import {foldWords} from './dist/songs.mjs';
import {phoneticWord,phoneticWords,phoneticText,phoneticSqueeze,expandTokens,FILLER_WORDS,SMALL_WORDS} from './dist/phonetic.mjs';

export {phoneticWord,phoneticWords,phoneticText,phoneticSqueeze,expandTokens,FILLER_WORDS,SMALL_WORDS};
export const MAX_WORDS=12,FUZZY_WHEN_FEWER_THAN=3;
export const STATUS_RANK={checked:30,book:20,draft:10,reserve:0};
export const LIBRARY='Wordlight library';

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
 const meta=song.meta||{},artist=meta.artist||meta.author||'';
 return withJoined({id:song.id,name:song.title,artist,status:meta.status||'',category:meta.collection||LIBRARY,modified,uses,lines,
  head:' '+foldWords([song.title,meta.aliases,artist,meta.collection,meta.number].filter(Boolean).join(' '))});
}
// Build phonetic fields for a list of lines and a head string (shared by in-memory search and SQLite storage).
export function buildPhoneticFields(head,lines){
 const phHead=phoneticText(head);
 const phParts=[],sqParts=[];
 for(let i=0;i<lines.length;i++){
  const pw=phoneticWords(lines[i].words);
  if(!pw.length)continue;
  phParts.push(' '+pw.join(' '));
  sqParts.push(pw.join('').replace(/(.)\1+/g,'$1'));
 }
 return {phHead,phAll:phParts.join(''),phSqueezed:sqParts.join(' ')};
}
// The whole song's words in exact and phonetic strings, for fast candidate filtering and scoring.
function withJoined(entry){
 entry.all=entry.lines.map(l=>l.words).join('');
 entry.squeezed=entry.lines.map(l=>l.words.replaceAll(' ','')).join(' ');
 const ph=buildPhoneticFields(entry.head,entry.lines);
 entry.phHead=ph.phHead;
 entry.phAll=ph.phAll;
 entry.phSqueezed=ph.phSqueezed;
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
// Reusable typed-array rows for banded Damerau-Levenshtein (zero per-call allocation for words up to 63 chars).
const DP_MAX=64,dpOld=new Int32Array(DP_MAX),dpPrev=new Int32Array(DP_MAX),dpCur=new Int32Array(DP_MAX);
// Edit distance, where swapping two letters counts as one typo. Banded to +/-limit columns and aborts as soon as
// the row minimum exceeds limit.
export function editDistance(a,b,limit){
 const al=a.length,bl=b.length;
 if(Math.abs(al-bl)>limit)return limit+1;
 if(bl>=DP_MAX){
  let older=[],previous=Array.from({length:bl+1},(_,i)=>i);
  for(let i=1;i<=al;i++){
   const row=[i];let best=i;
   for(let j=1;j<=bl;j++){
    row[j]=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+(a[i-1]===b[j-1]?0:1));
    if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],older[j-2]+1);
    if(row[j]<best)best=row[j];
   }
   if(best>limit)return limit+1;
   older=previous;previous=row;
  }
  return previous[bl];
 }
 for(let j=0;j<=bl;j++)dpPrev[j]=j;
 for(let i=1;i<=al;i++){
  dpCur[0]=i;let best=i;
  const ai=a.charCodeAt(i-1),aiPrev=i>1?a.charCodeAt(i-2):-1;
  const jStart=Math.max(1,i-limit),jEnd=Math.min(bl,i+limit);
  if(jStart>1)dpCur[jStart-1]=limit+1;
  if(jEnd<bl)dpCur[jEnd+1]=limit+1;
  for(let j=jStart;j<=jEnd;j++){
   const bj=b.charCodeAt(j-1);
   let v=dpPrev[j]+1;
   const ins=dpCur[j-1]+1;if(ins<v)v=ins;
   const sub=dpPrev[j-1]+(ai===bj?0:1);if(sub<v)v=sub;
   if(i>1&&j>1&&ai===b.charCodeAt(j-2)&&aiPrev===bj){const tr=dpOld[j-2]+1;if(tr<v)v=tr;}
   dpCur[j]=v;if(v<best)best=v;
  }
  if(best>limit)return limit+1;
  const copyFrom=jStart>1?jStart-1:0,copyTo=jEnd<bl?jEnd+1:bl;
  for(let j=copyFrom;j<=copyTo;j++){dpOld[j]=dpPrev[j];dpPrev[j]=dpCur[j];}
 }
 return dpPrev[bl];
}
export function closeEnough(a,b,limit){return editDistance(a,b,limit)<=limit;}

// Which letters a word has, one bit each. A typo changes at most two of them, so words that differ in more are skipped
// without working out the edit distance.
const letterBits=w=>{let bits=0;for(let i=0;i<w.length;i++)bits|=1<<(w.charCodeAt(i)&31);return bits;};
const bitCount=n=>{n-=(n>>>1)&0x55555555;n=(n&0x33333333)+((n>>>2)&0x33333333);return Math.imul((n+(n>>>4))&0x0f0f0f0f,0x01010101)>>>24;};
// Lightweight length-bucketed vocabulary for fast edit-distance-1/2 typo and phonetic recovery with minimal RAM.
// Built lazily from SQLite fts5vocab and updated incrementally on song save.
export function createFuzzyIndex({minLen=4}={}){
 const words=new Set(),byLen=new Map();
 function addWord(w){
  if(w.length<minLen||words.has(w))return;
  words.add(w);
  let bucket=byLen.get(w.length);if(!bucket){bucket={words:[],bits:[]};byLen.set(w.length,bucket);}
  bucket.words.push(w);bucket.bits.push(letterBits(w));
 }
 function addText(text){for(const w of text.split(' '))if(w.length>=minLen)addWord(w);}
 function hasPrefix(word){
  if(words.has(word))return true;
  for(const [len,bucket] of byLen){
   if(len<word.length)continue;
   for(const w of bucket.words)if(w.startsWith(word))return true;
  }
  return false;
 }
 function findClose(word,max=16){
  const limit=word.length>=8?2:1,d1=[],d2=[];
  const first=word.charCodeAt(0),bits=letterBits(word);
  for(let len=Math.max(minLen,word.length-limit);len<=word.length+limit;len++){
   const bucket=byLen.get(len);if(!bucket)continue;
   for(let i=0;i<bucket.words.length;i++){
    if(bitCount(bits^bucket.bits[i])>2*limit)continue;
    const cand=bucket.words[i];
    if(cand===word)continue;
    const d=editDistance(word,cand,limit);
    if(d>limit)continue;
    if(d===1)d1.push(cand);
    else if(d===2)d2.push(cand);
   }
  }
  // Prefer candidates sharing the opening letter when truncating to max.
  const sortByLead=(a,b)=>(b.charCodeAt(0)===first?1:0)-(a.charCodeAt(0)===first?1:0);
  if(d1.length>max)d1.sort(sortByLead);
  const out=d1.slice(0,max);
  if(out.length<max&&d2.length){
   if(d2.length>max-out.length)d2.sort(sortByLead);
   for(let i=0;i<d2.length&&out.length<max;i++)out.push(d2[i]);
  }
  return out;
 }
 function spellings(word){
  if(word.length<minLen)return [word];
  if(hasPrefix(word))return [word];
  const close=findClose(word,16);
  return close.length?close:[word];
 }
 // Always checks edit-distance neighbors (even if `word` is itself a rare word/prefix), keeping `word` first.
 function neighbors(word,max=12){
  if(word.length<minLen)return [word];
  const close=findClose(word,Math.max(1,max-1));
  return close.length?[word,...close]:[word];
 }
 return {addWord,addText,spellings,neighbors,has:w=>words.has(w),get size(){return words.size;}};
}

// A word nobody sings is treated as a typo: it stands for the words within one or two letters of it.
function spellings(word,known){
 if(word.length<4)return [word];
 if(typeof known.spellings==='function')return known.spellings(word);
 for(const w of known)if(w.startsWith(word))return [word];
 const limit=word.length>=8?2:1,close=[];
 for(const w of known)if(closeEnough(word,w,limit))close.push(w);
 return close.length?close:[word];
}

// Whole-word check in a leading-space folded string (" way maker").
export function hasWholeWord(text,word){
 const needle=' '+word;
 let i=text.indexOf(needle);
 while(i>=0){
  const end=i+needle.length;
  if(end===text.length||text.charCodeAt(end)===32)return true;
  i=text.indexOf(needle,i+1);
 }
 return false;
}
// Prefix check for words long enough to be prefixes; short non-final words (len <= 2) must match whole words so
// "u r worthy" never matches "unto receive worthy" while typing "way m" or "i w" still matches the word being typed.
export function allowsPrefix(word,index,total){
 if(word.length<=2)return index===total-1;
 return true;
}
export function hasWordAt(text,word,index,total){
 return allowsPrefix(word,index,total)?text.includes(' '+word):hasWholeWord(text,word);
}
// The same check for all the query's words at once, made ready once for the many lines it looks at. The longest word is
// looked for first, as it rules out the most.
export function wordChecker(words){
 const checks=words.map((word,i)=>({word,start:' '+word,prefix:allowsPrefix(word,i,words.length)})).sort((a,b)=>b.word.length-a.word.length);
 return text=>{for(const c of checks)if(!(c.prefix?text.includes(c.start):hasWholeWord(text,c.word)))return false;return true;};
}
export function hasWholePhrase(text,phrase){
 let i=text.indexOf(phrase);
 while(i>=0){
  const end=i+phrase.length;
  if(end===text.length||text.charCodeAt(end)===32)return true;
  i=text.indexOf(phrase,i+1);
 }
 return false;
}
const hasWord=(text,word)=>text.includes(' '+word);

// Bonus (0..35) when query words appear in order and tightly clustered on a single line.
function orderProximityBonus(lineWords,words){
 if(words.length<2)return 0;
 let prev=-1,inOrder=0,gapSum=0;
 for(let i=0;i<words.length;i++){
  const needle=' '+words[i];
  let idx=prev>=0?lineWords.indexOf(needle,prev+1):-1;
  if(idx>=0){inOrder++;gapSum+=idx-prev;}
  else idx=lineWords.indexOf(needle);
  if(idx>=0)prev=idx;
 }
 const orderScore=Math.round((inOrder/(words.length-1))*20);
 const compactScore=inOrder===words.length-1?Math.max(0,15-Math.floor(gapSum/10)):0;
 return orderScore+compactScore;
}

// Checks whether a squeezed phonetic/exact query closely matches any line in a space-separated squeezed string
// (handles cross-boundary vowel elisions like "narakele" -> "nara ekele" or "agbenilagbetan" -> "agbanilagbatan").
// Returns {index, dist} for the closest line, preferring dist 0/1 over dist 2.
export function closeSqueezedMatch(squeezedLines,needle){
 if(needle.length<5)return null;
 const maxErr=needle.length>=9?2:1;
 const half=Math.floor(needle.length/2);
 const a1=needle.slice(0,half),a2=needle.slice(half);
 let best=null;
 for(let li=0;li<squeezedLines.length;li++){
  const part=squeezedLines[li];
  if(!part||part.length<needle.length-maxErr)continue;
  if(part.includes(needle))return {index:li,dist:0};
  const limit=best?Math.min(maxErr,best.dist-1):maxErr;
  if(limit<1)break;
  let idx=part.indexOf(a1);
  while(idx>=0){
   const maxLen=Math.min(needle.length+limit,part.length-idx);
   for(let len=Math.max(needle.length-limit,1);len<=maxLen;len++){
    const d=editDistance(needle,part.slice(idx,idx+len),limit);
    if(d<=limit){best={index:li,dist:d};if(d<=1)break;}
   }
   if(best&&best.dist<=1)break;
   idx=part.indexOf(a1,idx+1);
  }
  if(best&&best.dist<=1)return best;
  idx=part.indexOf(a2);
  while(idx>=0){
   const sMin=Math.max(0,idx-half-limit),sMax=Math.max(0,idx-half+limit);
   for(let s=sMin;s<=sMax;s++){
    const cand=part.slice(s,idx+a2.length);
    if(Math.abs(cand.length-needle.length)<=limit){
     const d=editDistance(needle,cand,limit);
     if(d<=limit){best={index:li,dist:d};if(d<=1)break;}
    }
   }
   if(best&&best.dist<=1)break;
   idx=part.indexOf(a2,idx+1);
  }
  if(best&&best.dist<=1)return best;
 }
 return best;
}
export function closeSqueezedIndex(squeezedLines,needle){return closeSqueezedMatch(squeezedLines,needle)?.index??-1;}
export function closeSqueezed(haystack,needle){
 if(!haystack||needle.length<5)return false;
 if(haystack.includes(needle))return true;
 return closeSqueezedMatch(haystack.split(' '),needle)!==null;
}

// "all" is every line's words joined: what is nowhere in the song is not looked for again in each of its lines.
export function bestLine(lines,words,phrase,squeezed,all=lines.map(l=>l.words).join('')){
 let best=null,score=0;
 const n=words.length,phraseInSong=all.includes(phrase),squeezedInSong=squeezed.length>=5&&all.replaceAll(' ','').includes(squeezed);
 const hasWords=wordChecker(words);
 for(let i=0;i<lines.length;i++){
  const line=lines[i];
  let s=0;
  if(phraseInSong&&line.words.startsWith(phrase)){
   s=hasWholePhrase(line.words,phrase)?890:860;
  }else if(phraseInSong&&line.words.includes(phrase)){
   s=hasWholePhrase(line.words,phrase)?840:815;
  }else if(squeezedInSong&&line.words.replaceAll(' ','').includes(squeezed)){
   s=760;
  }else if(hasWords(line.words)){
   const whole=words.every(w=>hasWholeWord(line.words,w));
   s=(whole?680:645)+orderProximityBonus(line.words,words);
  }
  if(s>score){score=s;best=line;}
 }
 // Cross-line match: a singer does not pause at slide line breaks ("how sweet the sound / that saved a wretch").
 if(score<800&&lines.length>1&&(n>=2||squeezed.length>=6)){
  for(let i=0;i<lines.length-1;i++){
   const a=lines[i],b=lines[i+1];
   if(a.position!==b.position)continue;
   const pair=a.words+b.words;
   let s=0;
   if(phraseInSong&&pair.includes(phrase))s=hasWholePhrase(pair,phrase)?800:775;
   else if(squeezedInSong&&squeezed.length>=6&&pair.replaceAll(' ','').includes(squeezed))s=710;
   else if(n>=2&&hasWords(pair))s=620;
   if(s>score){score=s;best=a;}
  }
 }
 return {line:best,score};
}

export function scoreExactSong(head,lines,all,squeezedAll,words,phrase,squeezed,titleFolded=''){
 const n=words.length;
 const allHas=words.every((w,i)=>hasWordAt(all,w,i,n));
 const headHas=words.every((w,i)=>hasWordAt(head,w,i,n));
 const sqHas=squeezed.length>=5&&squeezedAll.includes(squeezed);
 // Most songs fail this one check, which is what keeps a search over every line fast.
 if(!allHas&&!headHas&&!sqHas)return null;
 const {line,score}=bestLine(lines,words,phrase,squeezed,all);
 let title=0;
 if(titleFolded&&titleFolded===words.join(' '))title=980;
 else if(head.startsWith(phrase))title=hasWholePhrase(head,phrase)?940:910;
 else if(head.includes(phrase))title=hasWholePhrase(head,phrase)?830:805;
 else if(headHas)title=words.every(w=>hasWholeWord(head,w))?610:580;
 if(score||title)return {line:score?line:null,score:Math.max(score,title),match:'exact'};
 // Every word somewhere in the song, across lines.
 if(allHas)return {line:lines.find(l=>hasWordAt(l.words,words[0],0,n))||lines[0]||null,score:440,match:'exact'};
 return null;
}

// Phonetic ("type what you hear") line and song scoring (WeakMap avoids mutating caller line objects).
const linePhCache=new WeakMap();
function linePhoneticData(line){
 let data=linePhCache.get(line);
 if(data)return data;
 const pw=phoneticWords(line.words);
 data={ph:pw.length?' '+pw.join(' '):'',sq:pw.join('').replace(/(.)\1+/g,'$1')};
 linePhCache.set(line,data);
 return data;
}
const linePhonetic=line=>linePhoneticData(line).ph;
export function bestPhoneticLine(lines,phWords,phPhrase,phSq){
 let best=null,score=0;
 const n=phWords.length,hasWords=wordChecker(phWords);
 for(let i=0;i<lines.length;i++){
  const line=lines[i],{ph,sq}=linePhoneticData(line);
  if(!ph)continue;
  let s=0;
  if(ph.startsWith(phPhrase))s=hasWholePhrase(ph,phPhrase)?670:645;
  else if(ph.includes(phPhrase))s=hasWholePhrase(ph,phPhrase)?635:610;
  else if(phSq.length>=5&&sq.includes(phSq))s=575;
  else if(n&&hasWords(ph)){
   const whole=phWords.every(w=>hasWholeWord(ph,w));
   s=(whole?525:500)+Math.min(25,orderProximityBonus(ph,phWords));
  }
  if(s>score){score=s;best=line;}
 }
 if(score<605&&lines.length>1&&(n>=2||phSq.length>=5)){
  for(let i=0;i<lines.length-1;i++){
   const a=lines[i],b=lines[i+1];
   if(a.position!==b.position)continue;
   const da=linePhoneticData(a),db=linePhoneticData(b);
   if(!da.ph&&!db.ph)continue;
   const pair=da.ph+db.ph;
   let s=0;
   if(pair.includes(phPhrase))s=605;
   else if(phSq.length>=5&&(da.sq+db.sq).replace(/(.)\1+/g,'$1').includes(phSq))s=560;
   else if(n>=2&&hasWords(pair))s=495;
   if(s>score){score=s;best=a;}
  }
 }
 return {line:best,score};
}

export function scorePhoneticSong(phHead,lines,phAll,phSqAll,phWords,phPhrase,phSq,phTitle=''){
 const n=phWords.length;
 if(!n&&phSq.length<5)return null;
 const allHas=n>0&&phWords.every((w,i)=>hasWordAt(phAll,w,i,n));
 const headHas=n>0&&phWords.every((w,i)=>hasWordAt(phHead,w,i,n));
 const sqHas=phSq.length>=5&&phSqAll.includes(phSq);
 if(!allHas&&!headHas&&!sqHas)return null;
 const {line,score}=bestPhoneticLine(lines,phWords,phPhrase,phSq);
 let title=0;
 if(phTitle&&phTitle===phWords.join(' '))title=750;
 else if(phHead.startsWith(phPhrase))title=hasWholePhrase(phHead,phPhrase)?710:685;
 else if(phHead.includes(phPhrase))title=hasWholePhrase(phHead,phPhrase)?615:595;
 else if(headHas)title=490;
 if(score||title)return {line:score?line:null,score:Math.max(score,title),match:'heard'};
 if(allHas)return {line:lines.find(l=>hasWordAt(linePhonetic(l),phWords[0],0,n))||lines[0]||null,score:400,match:'heard'};
 return null;
}

// Checks whether `text` (leading-space words) contains a contiguous phrase matching each slot in `alternatives`.
function matchAltPhrase(text,alternatives){
 const tokens=text.trim().split(' ').filter(Boolean),n=alternatives.length;
 if(tokens.length<n||!n)return 0;
 const fits=(tok,opts,idx)=>opts.some(o=>allowsPrefix(o,idx,n)?tok.startsWith(o):tok===o);
 for(let start=0;start<=tokens.length-n;start++){
  let ok=true;
  for(let k=0;k<n;k++)if(!fits(tokens[start+k],alternatives[k],k)){ok=false;break;}
  if(ok)return start===0?2:1; // 2 = starts with phrase, 1 = contains phrase
 }
 return 0;
}

export function scoreFuzzySong(head,lines,all,alternatives,{phonetic=false,phSq='',phTitle='',rawTitle='',rawWords=[]}={}){
 const n=alternatives.length;
 const inText=(text,options,idx)=>options.some(w=>hasWordAt(text,w,idx,n));
 const textOf=phonetic?linePhonetic:l=>l.words;
 const tag=phonetic?'heard':'close';
 if(n){
  let bestLineHit=null,bestLineScore=0;
  for(let i=0;i<lines.length;i++){
   const txt=textOf(lines[i]);
   if(!alternatives.every((opts,idx)=>inText(txt,opts,idx)))continue;
   let s=350;
   if(phonetic){
    const ph=matchAltPhrase(txt,alternatives);
    if(ph===2)s=470;
    else if(ph===1)s=440;
    else s=360;
   }
   if(s>bestLineScore){bestLineScore=s;bestLineHit=lines[i];}
  }
  if(!bestLineHit&&n>=2&&lines.length>1){
   for(let i=0;i<lines.length-1;i++){
    if(lines[i].position!==lines[i+1].position)continue;
    const pair=textOf(lines[i])+textOf(lines[i+1]);
    if(alternatives.every((opts,idx)=>inText(pair,opts,idx))){bestLineHit=lines[i];bestLineScore=330;break;}
   }
  }
  let headScore=0;
  // A multi-word phonetic-neighbor title match anchored by at least one exact word from the query (e.g. "way meka" -> "You Are My Way Maker")
  // outranks body-only phonetic collisions ("wee mee ka") without outranking exact titles.
  const anchored=phonetic&&rawTitle&&rawWords.length>=2&&rawWords.some(w=>w.length>=2&&hasWholeWord(' '+rawTitle,w));
  if(phonetic&&phTitle){
   const titleTokens=phTitle.split(' ').filter(Boolean);
   if(titleTokens.length===n&&matchAltPhrase(' '+phTitle,alternatives)===2)headScore=anchored?705:640;
  }
  if(!headScore&&alternatives.every((opts,i)=>inText(head,opts,i))){
   if(phonetic){
    const ph=matchAltPhrase(head,alternatives);
    headScore=ph===2?(anchored?705:520):ph===1?(anchored?685:460):320;
   }else headScore=310;
  }
  if(bestLineScore||headScore)return {line:bestLineScore?bestLineHit:null,score:Math.max(bestLineScore,headScore),match:tag};
 }
 if(phonetic&&phSq.length>=5){
  const sqLines=lines.map(l=>linePhoneticData(l).sq||'');
  const sqHit=closeSqueezedMatch(sqLines,phSq);
  if(sqHit)return {line:lines[sqHit.index],score:sqHit.dist<=1?360:300,match:'heard'};
 }
 if(n&&alternatives.every((opts,i)=>inText(all,opts,i))){
  return {line:lines.find(l=>inText(textOf(l),alternatives[0],0))||lines[0]||null,score:240,match:tag};
 }
 return null;
}

// Relaxed hearing fallback for 3+ word queries when the operator misheard, added, or skipped a word.
// Requires >= 60% weighted word overlap AND at least 2 distinct matched content words, preferring matches on one line.
export function scoreQuorumSong(phHead,lines,phAll,rawWords,phWords){
 if(rawWords.length<3||phWords.length<2)return null;
 // Pair each phonetic token with its weight (filler 0.1, common particle 0.25, content word 1.0).
 const items=[],seen=new Set();
 const expanded=expandTokens(rawWords);
 let totalWeight=0,totalContent=0;
 for(const raw of expanded){
  const pw=phoneticWord(raw);
  if(!pw||seen.has(pw))continue;
  seen.add(pw);
  const w=FILLER_WORDS.has(raw)?0.1:SMALL_WORDS.has(raw)?0.25:1.0;
  items.push({pw,w,content:w>=1.0});
  totalWeight+=w;
  if(w>=1.0)totalContent++;
 }
 if(totalContent<2||totalWeight<=0)return null;

 const evalText=text=>{
  let got=0,contentHits=0,pairs=0,prevHit=false;
  for(let i=0;i<items.length;i++){
   const it=items[i];
   const hit=it.pw.length>=3?hasWord(text,it.pw):hasWholeWord(text,it.pw);
   if(hit){
    got+=it.w;
    if(it.content)contentHits++;
    if(prevHit)pairs++;
    prevHit=true;
   }else prevHit=false;
  }
  return {share:got/totalWeight,contentHits,pairs};
 };

 // Quick whole-song gate before scanning individual lines.
 const overall=evalText(phHead+phAll);
 if(overall.contentHits<2||overall.share<0.6)return null;

 let best=null,bestScore=0;
 for(let i=0;i<lines.length;i++){
  const m=evalText(linePhonetic(lines[i]));
  if(m.contentHits>=2&&m.share>=0.6){
   const s=Math.round(190+m.share*80+Math.min(20,m.pairs*8));
   if(s>bestScore){bestScore=s;best=lines[i];}
  }
 }
 if(bestScore<230&&lines.length>1){
  for(let i=0;i<lines.length-1;i++){
   if(lines[i].position!==lines[i+1].position)continue;
   const m=evalText(linePhonetic(lines[i])+linePhonetic(lines[i+1]));
   if(m.contentHits>=2&&m.share>=0.6){
    const s=Math.round(175+m.share*75+Math.min(18,m.pairs*7));
    if(s>bestScore){bestScore=s;best=lines[i];}
   }
  }
 }
 if(best)return {line:best,score:bestScore,match:'close'};
 const headMatch=evalText(phHead);
 if(headMatch.contentHits>=2&&headMatch.share>=0.65)return {line:null,score:Math.round(170+headMatch.share*70),match:'close'};
 if(overall.share>=0.72&&overall.contentHits>=2){
  const firstContent=items.find(it=>it.content);
  const line=firstContent?lines.find(l=>hasWord(linePhonetic(l),firstContent.pw)):lines[0];
  return {line:line||null,score:Math.round(150+overall.share*60),match:'close'};
 }
 return null;
}

const exactMatch=(entry,words,phrase,squeezed)=>scoreExactSong(entry.head,entry.lines,entry.all,entry.squeezed,words,phrase,squeezed,foldWords(entry.name));
const phoneticMatch=(entry,phWords,phPhrase,phSq)=>scorePhoneticSong(entry.phHead,entry.lines,entry.phAll,entry.phSqueezed,phWords,phPhrase,phSq,phoneticWords(foldWords(entry.name)).join(' '));
const result=(entry,match)=>({id:entry.id,name:entry.name,category:entry.category,modified:entry.modified,source:'wordlight',artist:entry.artist,status:entry.status,uses:entry.uses,score:match.score+Math.min(entry.uses,20)*5+(STATUS_RANK[entry.status]??STATUS_RANK.book),
 ...(match.match&&match.match!=='exact'?{match:match.match}:{}),
 ...(match.line?{line:match.line.text,section:match.line.section,position:match.line.position,page:match.line.page}:{})});
const ranked=hits=>hits.sort((a,b)=>b.score-a.score||a.name.localeCompare(b.name)).map(({score,uses,...hit})=>hit);

// Every matching song, best first. `known` is the vocabulary, built once and passed in, or a function that builds it.
export function findInSongbook(entries,query,known){
 const words=foldWords(query).split(' ').filter(Boolean).slice(0,MAX_WORDS);
 // An empty box lists everything. Punctuation or emoji alone is a search that found nothing.
 if(!words.length)return String(query).trim()?[]:ranked(entries.map(entry=>result(entry,{line:null,score:0})));
 const phrase=' '+words.join(' '),squeezed=words.join('');
 const phWords=phoneticWords(words.join(' '));
 const phPhrase=phWords.length?' '+phWords.join(' '):'';
 const phSq=phWords.join('').replace(/(.)\1+/g,'$1');
 const hits=[],found=new Set();

 // 1. Exact matches.
 for(const entry of entries){
  const match=exactMatch(entry,words,phrase,squeezed);
  if(match){hits.push(result(entry,match));found.add(entry.id);}
 }
 const exactCount=hits.length;

 // 2. Phonetic ("type what you hear") matches + filler-stripped phonetic matches.
 let phoneticTitleHits=0;
 if(phWords.length||phSq.length>=5){
  const noFillers=words.filter(w=>!FILLER_WORDS.has(w));
  const nfPh=noFillers.length&&noFillers.length<words.length?phoneticWords(noFillers.join(' ')):null;
  const nfPhrase=nfPh?.length?' '+nfPh.join(' '):'';
  const nfSq=nfPh?.length?nfPh.join('').replace(/(.)\1+/g,'$1'):'';
  for(const entry of entries){
   if(found.has(entry.id))continue;
   let match=phoneticMatch(entry,phWords,phPhrase,phSq);
   if(!match&&nfPh?.length)match=phoneticMatch(entry,nfPh,nfPhrase,nfSq);
   if(match){if(match.score>=685)phoneticTitleHits++;hits.push(result(entry,match));found.add(entry.id);}
  }
 }

 // 3. Typo & phonetic-edit fallback when exact/phonetic hits are sparse (or phonetic-only hits had zero exact hits).
 if(hits.length<FUZZY_WHEN_FEWER_THAN&&known){
  const vocab=typeof known==='function'?known():known;
  const alternatives=words.map(word=>spellings(word,vocab));
  if(alternatives.some((options,i)=>options[0]!==words[i])){
   for(const entry of entries){
    if(found.has(entry.id))continue;
    const match=scoreFuzzySong(entry.head,entry.lines,entry.all,alternatives);
    if(match){hits.push(result(entry,match));found.add(entry.id);}
   }
  }
 }
 // Phonetic edit-distance + cross-boundary squeezed phonetic fallback.
 if((hits.length<FUZZY_WHEN_FEWER_THAN||(exactCount===0&&(hits.length<25||phoneticTitleHits===0)))&&(phWords.length||phSq.length>=5)){
  const phVocab=createFuzzyIndex({minLen:3});
  for(const entry of entries){phVocab.addText(entry.phHead);phVocab.addText(entry.phAll);}
  const phAlts=phWords.map(w=>w.length>=4?phVocab.neighbors(w,10):[w]);
  const hasPhAlts=phAlts.some(opts=>opts.length>1);
  for(const entry of entries){
   if(found.has(entry.id))continue;
   const rawTitle=foldWords(entry.name);
   const match=scoreFuzzySong(entry.phHead,entry.lines,entry.phAll,hasPhAlts?phAlts:[],{phonetic:true,phSq,phTitle:phoneticWords(rawTitle).join(' '),rawTitle,rawWords:words});
   if(match){hits.push(result(entry,match));found.add(entry.id);}
  }
 }

 // 4. Relaxed quorum fallback for 3+ word queries when still fewer than FUZZY_WHEN_FEWER_THAN hits.
 if(hits.length<FUZZY_WHEN_FEWER_THAN&&words.length>=3&&phWords.length>=2){
  for(const entry of entries){
   if(found.has(entry.id))continue;
   const match=scoreQuorumSong(entry.phHead,entry.lines,entry.phAll,words,phWords);
   if(match){hits.push(result(entry,match));found.add(entry.id);}
  }
 }

 return ranked(hits);
}
