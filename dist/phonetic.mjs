// Multilingual phonetic normalization and safe match highlighting for "type what you hear" song search.
// Covers English, Yoruba, Igbo, Hausa, Pidgin and common Hebrew/Latin worship spellings with zero dependencies.

const ASCII_ONLY=/^[\x00-\x7f]*$/;
const foldToken=s=>{
 const v=String(s||'');
 return ASCII_ONLY.test(v)?v.replace(/['`]/g,'').toLowerCase():v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/['‘’ʼ`]/g,'').toLowerCase();
};

// Texting shorthands, contractions and archaic hymn pronouns (only entries safe across Yoruba/Igbo/Hausa).
const SHORT_MAP=new Map([
 ['u','you'],['r','are'],['ur','your'],
 ['cos','cause'],['cuz','cause'],['coz','cause'],
 ['thou','you'],['thee','you'],['thy','your'],
 ['pls','please'],['plz','please'],['b4','before'],['2day','today'],['4ever','forever'],
 ['im','i am'],['youre','you are'],['theyre','they are'],['weve','we have'],['youve','you have'],
 ['ive','i have'],['hes','he is'],['shes','she is'],['thats','that is'],
 ['whats','what is'],['whos','who is'],['theres','there is'],['heres','here is'],
 ['dont','do not'],['cant','can not'],['wont','will not'],['isnt','is not'],
 ['arent','are not'],['didnt','did not'],['doesnt','does not'],['havent','have not'],
 ['hasnt','has not'],['wouldnt','would not'],['couldnt','could not'],['shouldnt','should not'],
 ['wanna','want to'],['gonna','going to'],['gotta','got to']
]);

// Vocal interjections often added or omitted when singing live ("Kabiyesi o", "Oh Lord", "Eh Baba").
export const FILLER_WORDS=new Set(['o','oh','oo','ooo','eh','ee','ah','aa','ey','hey','yo','yea','yeah','woah','whoa','la','ha']);

// High-frequency function words weighted lower in relaxed quorum matching (still matched in exact/phonetic passes).
export const SMALL_WORDS=new Set([
 'a','an','and','are','as','at','be','but','by','for','from','has','have','he','her','his',
 'i','in','into','is','it','its','me','my','no','not','of','on','or','our','out','she',
 'so','that','the','their','them','then','there','they','this','to','up','us','was','we',
 'were','what','when','who','will','with','you','your',
 // Common short Yoruba, Igbo, Hausa and Pidgin particles.
 'ni','ti','si','ki','fi','bi','ko','mo','mi','re','wa','lo','ma','ba','pe','na','di','bu','ka','ga','de','dey','wey'
]);

const CONSONANT_SPAM=/^([bcdfghjklmnpqrstvwxyz])\1{2,}$/;
const WORD_CACHE=new Map(),WORD_CACHE_MAX=16384;

export function expandTokens(words){
 const out=[];
 for(const w of words){
  const mapped=SHORT_MAP.get(w);
  if(mapped){for(const part of mapped.split(' '))out.push(part);}
  else out.push(w);
 }
 return out;
}

// Converts one folded word to a sound-based key that brings together common spelling and hearing variants
// ("eshe"/"ese", "kabiesi"/"kabiyesi", "aleluya"/"hallelujah", "chuku"/"chukwu", "wothi"/"worthy", "woka"/"worker").
export function phoneticWord(raw){
 const key=String(raw||'');
 const hit=WORD_CACHE.get(key);
 if(hit!==undefined)return hit;
 let w=foldToken(key).replace(/[^a-z0-9]/g,'');
 if(!w)return '';
 if(/^\d+$/.test(w))return w;
 // Repeated consonant gibberish ("zzzzz", "xxxx") stays untouched instead of collapsing to a single real letter.
 if(CONSONANT_SPAM.test(w))return w;
 const mapped=SHORT_MAP.get(w);
 if(mapped&&!mapped.includes(' '))w=mapped;

 // Hallelujah / Halleluyah / Aleluya / Alleluia all share the Hebrew /j/ sound.
 w=w.replace(/leluj/g,'lelui').replace(/luj/g,'lui');

 // Silent word-initial English clusters (only before a vowel, so typos like "wrshipped" are not disguised).
 w=w.replace(/^kn(?=[aeiouy])/,'n').replace(/^wr(?=[aeiouy])/,'r').replace(/^gn(?=[aeiouy])/,'n')
  .replace(/^ps(?=[aeiouy])/,'s').replace(/^wh(?=[aeiouy])/,'w');

 // Spoken English suffixes.
 w=w.replace(/(?:tion|sion|cian)s?$/g,m=>m.endsWith('s')?'sons':'son');
 w=w.replace(/(?:ious|eous)$/g,'os');
 w=w.replace(/our$/g,'or');
 if(w.length>=4)w=w.replace(/er$/g,'a');
 w=w.replace(/([bcdfghjklmnpqrstvwxz])le$/g,'$1ol');
 w=w.replace(/mb$/g,'m');

 // Consonant digraphs and clusters (sh/ch/chr/ph before bare c).
 w=w.replace(/chr/g,'kr');
 w=w.replace(/ph/g,'f');
 w=w.replace(/sh|ch/g,'s');
 w=w.replace(/ck/g,'k');
 w=w.replace(/qu/g,'k');
 w=w.replace(/q/g,'k');
 w=w.replace(/c(?=[eiy])/g,'s');
 w=w.replace(/c/g,'k');
 w=w.replace(/x/g,'ks');
 w=w.replace(/th/g,'t');
 w=w.replace(/z/g,'s');
 w=w.replace(/gh(?=$|t)/g,'');
 w=w.replace(/([iuo])gh/g,'$1');
 w=w.replace(/gh/g,'g');
 w=w.replace(/gn/g,'n');

 // West African labiovelar and nasal assimilations (gb->b, kp->p, kw->k, gw->g, nb->mb, nm->m).
 w=w.replace(/gb/g,'b');
 w=w.replace(/kp/g,'p');
 w=w.replace(/kw/g,'k');
 w=w.replace(/gw/g,'g');
 w=w.replace(/n([bp])/g,'m$1');
 w=w.replace(/nm/g,'m');

 // Drop breathy/silent h ("yahweh"/"yawe", "jehovah"/"jehova", "hosanna"/"osana", "oh"/"o", "ebube"/"ehbube").
 w=w.replace(/h/g,'');
 if(!w)return '';

 // Non-rhotic English post-vocalic r ("worker"/"woka", "lord"/"lod", "worthy"/"wothi"); never alters Yoruba/Igbo open syllables.
 w=w.replace(/([aeiouy])r(?![aeiouy])/g,'$1');

 // Keep word-initial consonant y before a vowel so "yes"/"is" and "you"/"o" stay distinct.
 const leadY=/^y(?=[aeiou])/.test(w);
 if(leadY)w='Y'+w.slice(1);

 // Glide and vowel-digraph folding (ay before a vowel stays separate for Yoruba "aye", "ayo", "baye").
 w=w.replace(/uw|wu/g,'u');
 w=w.replace(/iy|yi/g,'i');
 w=w.replace(/ay(?![aeiou])/g,'i');
 w=w.replace(/ey|ai|ei|ie|ea|ee/g,'i');
 w=w.replace(/oo|ou|au/g,'o');
 w=w.replace(/(?:aw|ow|ew)(?![aeiouy])/g,'o');

 // Broad acoustic vowel classes: {e, i, y} -> i, {o, u} -> o, {a} -> a.
 w=w.replace(/[eiy]/g,'i').replace(/[ou]/g,'o');
 if(leadY)w='y'+w.slice(1);

 // Collapse held/doubled letters ("kabiyesiii", "imeela", "hosanna", "emmanuel").
 const out=w.replace(/(.)\1+/g,'$1');
 if(key.length<=40){
  if(WORD_CACHE.size>=WORD_CACHE_MAX)WORD_CACHE.clear();
  WORD_CACHE.set(key,out);
 }
 return out;
}

export function phoneticWords(foldedText){
 const raw=String(foldedText||'').trim().split(' ').filter(Boolean);
 if(!raw.length)return [];
 const expanded=expandTokens(raw),out=[];
 for(const w of expanded){const p=phoneticWord(w);if(p)out.push(p);}
 return out;
}

export function phoneticText(foldedText){
 const pw=phoneticWords(foldedText);
 return pw.length?' '+pw.join(' '):'';
}

export function phoneticSqueeze(foldedText){
 return phoneticWords(foldedText).join('').replace(/(.)\1+/g,'$1');
}

// Finds [start, end] highlight ranges in raw `text` matching `query` (exact, prefix, diacritic-insensitive,
// phonetic, or spacing-merged/split like "eshe" -> "Ẹ ṣe" or "obawonoba" -> "Ọba àwọn ọba").
// Returns non-overlapping sorted ranges into `text`; callers escape every slice safely.
export function highlightRanges(text,query){
 const src=String(text||''),qRaw=String(query||'').trim();
 if(!src||!qRaw)return [];
 const qTokens=foldToken(qRaw).replace(/[^\p{L}\p{N}]+/gu,' ').trim().split(' ').filter(Boolean).slice(0,12);
 if(!qTokens.length)return [];
 const qSet=new Set(qTokens);
 const qPrefixes=qTokens.filter(w=>w.length>=3);
 const qPhWords=phoneticWords(qTokens.join(' '));
 const qPhSet=new Set(qPhWords.filter(w=>w.length>=2));
 const qSqueezed=qTokens.join('');
 const qPhSq=qPhWords.join('').replace(/(.)\1+/g,'$1');

 // Tokenize `src` keeping original character spans (including Unicode combining tone marks \p{M} for Yoruba/Igbo).
 const tokens=[];
 const re=/[\p{L}\p{M}\p{N}]+(?:['‘’ʼ`][\p{L}\p{M}\p{N}]+)*/gu;
 let m;
 while((m=re.exec(src))!==null){
  const folded=foldToken(m[0]).replace(/[^\p{L}\p{N}]+/gu,'');
  if(!folded)continue;
  const expanded=expandTokens([folded]),phList=expanded.map(phoneticWord).filter(Boolean);
  tokens.push({start:m.index,end:m.index+m[0].length,folded,ph:phList.join(''),phList});
 }
 if(!tokens.length)return [];

 const ranges=[];
 // 1. Single-token matches (exact, prefix, phonetic exact, expanded contraction, or phonetic prefix on >= 3 chars).
 for(const tok of tokens){
  const phMatch=tok.phList.some(p=>p.length>=2&&(qPhSet.has(p)||qPhWords.some(q=>q.length>=3&&p.startsWith(q))));
  if(qSet.has(tok.folded)||qPrefixes.some(p=>tok.folded.startsWith(p))||phMatch){
   ranges.push([tok.start,tok.end]);
  }
 }
 // 2. Multi-token joined matches when a query word or squeezed query spans adjacent words ("eshe" -> "Ẹ ṣe", "obawonoba" -> "Ọba àwọn ọba").
 const multiTargets=new Set();
 for(const w of qTokens)if(w.length>=4)multiTargets.add(w);
 for(const p of qPhWords)if(p.length>=3)multiTargets.add(p);
 if(qSqueezed.length>=5)multiTargets.add(qSqueezed);
 if(qPhSq.length>=5)multiTargets.add(qPhSq);
 if(multiTargets.size){
  for(let i=0;i<tokens.length;i++){
   let rawAcc=tokens[i].folded,phAcc=tokens[i].ph;
   const maxSpan=Math.min(tokens.length,i+4);
   for(let j=i+1;j<maxSpan;j++){
    const gap=src.slice(tokens[j-1].end,tokens[j].start);
    if(gap.length>3||!/^[\s'‘’ʼ`-]*$/.test(gap))break;
    rawAcc+=tokens[j].folded;
    phAcc=(phAcc+tokens[j].ph).replace(/(.)\1+/g,'$1');
    if(multiTargets.has(rawAcc)||multiTargets.has(phAcc)){
     ranges.push([tokens[i].start,tokens[j].end]);
    }
   }
  }
 }
 if(!ranges.length)return [];
 ranges.sort((a,b)=>a[0]-b[0]||b[1]-a[1]);
 const merged=[ranges[0]];
 for(let i=1;i<ranges.length;i++){
  const prev=merged[merged.length-1],cur=ranges[i];
  if(cur[0]<=prev[1])prev[1]=Math.max(prev[1],cur[1]);
  else merged.push(cur);
 }
 return merged;
}
