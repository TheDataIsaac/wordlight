// Fixing a lyric while it is on screen. The operator edits one slide as it is stored in the song; these put the new
// words into the song and into the live slides, without moving the screen to another slide.
import {songSlides,songSlideId,shownPages,foldWords,cleanSong,settings} from './songs.mjs';

const plain=text=>shownPages(text,{hideRepeatMarks:true,allCaps:false,linesPerSlide:0}).map(line=>foldWords(line)).join(' ');
// The stored words behind a live slide. Settings may have cut or changed them for the screen (lines per slide, repeat
// marks, capitals), so when nothing matches exactly the slide's words are looked for, first in the section it names.
export function storedWords(song,slide){
 const at=slide.song,arrangement=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0];
 const exact=songSlides(song,at.entryId).find(p=>p.position===at.position&&p.page===(slide.page||1)-1&&p.section===at.section&&p.text===slide.text);
 if(exact)return song.sections.find(s=>s.id===arrangement.order[exact.position]).slides[exact.sourcePage];
 const words=plain(slide.text);if(!words)return null;
 const named=song.sections.filter(s=>s.label===at.section),others=song.sections.filter(s=>s.label!==at.section);
 for(const group of [named,others])for(const same of [text=>plain(text)===words,text=>(' '+plain(text)+' ').includes(' '+words+' ')]){
  const found=group.flatMap(s=>s.slides).find(same);if(found!==undefined)return found;
 }
 return null;
}
// One slide stays one slide, so blank lines (which start a new one) are closed up.
export const tidyWords=text=>String(text||'').replace(/\r\n?/g,'\n').replace(/\n[^\S\n]*(?=\n)/g,'').replace(/[^\S\n]+$/gm,'').trim();
// The song with those words changed everywhere they are the same, or null when it does not have them.
export function fixWords(song,before,after){
 if(!song.sections.some(s=>s.slides.includes(before)))return null;
 return cleanSong({...song,sections:song.sections.map(s=>({...s,slides:s.slides.map(text=>text===before?after:text)}))});
}
// The live screen with those words changed on each of the song's slides that shows them. With Lines per slide on, longer
// or shorter words can need more or fewer slides; the slide on screen stays the same one, or the nearest that is left.
export function fixLive(live,song,entryId,before,after){
 const slides=[],pages=shownPages(after,settings());const resized=new Set();let index=live.index,changed=false;
 for(let i=0;i<live.slides.length;){
  const slide=live.slides[i];
  if(slide.song?.entryId!==entryId||storedWords(song,slide)!==before){slides.push(slide);i++;continue;}
  let end=i+1;
  while(end<live.slides.length&&end-i<shownPages(before,settings()).length&&live.slides[end].song?.entryId===entryId&&live.slides[end].song.position===slide.song.position&&storedWords(song,live.slides[end])===before)end++;
  const at=slides.length,was=live.slides.slice(i,end);
  slides.push(...pages.map((text,n)=>({...(was[n]||was[was.length-1]),text})));
  if(live.index>=end)index+=pages.length-was.length;else if(live.index>=i)index=at+Math.min(live.index-i,pages.length-1);
  if(pages.length!==was.length)resized.add(slide.song.position);
  changed=true;i=end;
 }
 for(const position of resized)renumber(slides,entryId,position);
 return changed?{...live,slides,index}:live;
}
// The slides of one part are numbered 1/3, 2/3… in their ids and in the footer.
function renumber(slides,entryId,position){
 const mine=slides.flatMap((s,i)=>s.song?.entryId===entryId&&s.song.position===position?[i]:[]),total=mine.length;
 mine.forEach((at,n)=>{
  const s=slides[at],footer=s.reference?s.song.title+' · '+s.song.section+(total>1?' ('+(n+1)+'/'+total+')':''):'';
  slides[at]={...s,id:songSlideId(entryId,position,n),page:n+1,pages:total,reference:footer,...(s.format?{format:{...s.format,footer}}:{})};
 });
}
