// What the stage display shows: the slide on screen, the next slide, the timer and the operator's message.
// It is built on the laptop from the live screen, so the local stage page and every tablet show the same thing,
// and a stage screen never receives more than it needs.
import {timerSummary} from './timer.mjs';
import {highlightSegments,safeColor,safeEmphasis,contrastInk,THEMES} from './core.mjs';
import {stripMarkdown} from './markdown.mjs';

const clip=(value,length)=>String(value??'').slice(0,length);
export const STAGE_NEXT_LINES=[1,2,0];

// A short name for a slide: the song section ("Chorus 1"), the Bible reference and version, or the slide's heading.
function slideLabel(slide){
 if(slide.song)return slide.song.section||slide.song.title||'';
 if(slide.type==='passage'||slide.type==='study')return [slide.reference,slide.translation].filter(Boolean).join(' · ');
 return slide.heading||slide.title||'';
}
// The words a singer or preacher needs to read. A word study shows its word and explanation.
function slideText(slide){
 if(slide.type==='study')return [slide.note?.word,slide.note?.meaning].filter(Boolean).join(': ')||slide.text;
 if(slide.type==='text'&&!slide.song){
  const body=slide.format?.markdown?stripMarkdown(slide.text,{bullet:'• ',join:'\n'}):slide.text;
  return [slide.heading,slide.subtitle,body].filter(Boolean).join('\n')||(slide.format?.image?'(Picture'+(slide.format.name?': '+slide.format.name:'')+')':'');
 }
 return slide.text;
}
// The highlighted words for this slide, picked the same way the audience screen picks them: words for every slide,
// words set on this slide, or a word study's own word.
function slideHighlights(slide,style){
 const theme=slide.type==='text'&&THEMES[slide.format?.theme]?slide.format.theme:style?.theme;
 const accent=safeColor(style?.accent)||(THEMES[theme]||THEMES.midnight).accent;
 const all=Array.isArray(style?.highlights)?style.highlights:Array.isArray(style?.highlightWords)?style.highlightWords:[];
 const words=all.filter(h=>typeof h==='string'||(h?.slideId||'')===(slide.sourceId||''));
 if(!words.length&&slide.note?.word)words.push({word:slide.note.word,color:safeColor(slide.note.color)||accent});
 return {words,accent};
}
// Text cut into plain runs and marked words. Each marked word carries its colour, the ink that reads on it and how it
// is marked, so the stage page draws it without needing core.mjs. Null when nothing is marked, to keep the state small.
function segmentsFor(text,words,accent){
 if(!text||!words.length)return null;
 const segments=highlightSegments(text,words,accent);
 if(!segments.some(seg=>seg.color))return null;
 return segments.map(seg=>seg.color?{text:seg.text,color:seg.color,ink:contrastInk(seg.color),emphasis:safeEmphasis(seg.emphasis),bold:!!seg.bold,italic:!!seg.italic}:{text:seg.text});
}
// style is given for the slide on screen now, so its highlighted words show on stage too. The next slide stays plain.
function stageSlide(slide,style=null){
 if(!slide)return null;
 const out={label:clip(slideLabel(slide),120),text:clip(slideText(slide),3000),second:clip(slide.second?.text,3000)};
 if(style&&(slide.type==='passage'||slide.type==='text')){
  const {words,accent}=slideHighlights(slide,style);
  const segments=segmentsFor(out.text,words,accent),secondSegments=segmentsFor(out.second,words,accent);
  if(segments)out.segments=segments;
  if(secondSegments)out.secondSegments=secondSegments;
 }
 return out;
}
// The verse after the one on screen, when the screen holds a single verse with nothing after it in the deck.
function nextVerseSlide(verse){
 if(!verse||typeof verse!=='object'||typeof verse.text!=='string'||!verse.text.trim())return null;
 return {label:clip(verse.label,120),text:clip(verse.text,3000),second:clip(verse.second,3000),isNextVerse:true};
}

// message: {text, at, hidden} set from the studio, or null. A hidden message is kept for showing again but not sent.
// nextLines: how much of the next slide the stage shows (1 or 2 lines, or 0 for all of it).
// nextVerse: {label, text, second} of the following Bible verse, shown as the next slide only when the deck has
// nothing after the slide on screen. serverNow lets each screen correct its own clock for the timer.
export function stageState(live,message=null,{nextLines=2,nextVerse=null,flashAt=0}={}){
 const slides=Array.isArray(live?.slides)?live.slides:[];
 const index=Number.isInteger(live?.index)?live.index:0;
 return {
  updated:Number(live?.updated)||0,
  blank:!!live?.blank,
  clearText:!!(!live?.blank&&live?.clearText),
  title:clip(live?.showTitle,100),
  position:slides.length?(index+1)+' / '+slides.length:'',
  current:stageSlide(slides[index],live?.style||{}),
  next:slides[index+1]?stageSlide(slides[index+1]):slides[index]?nextVerseSlide(nextVerse):null,
  timer:timerSummary(live?.timer),
  message:message?.text&&!message.hidden?{text:clip(message.text,200),at:Number(message.at)||0}:null,
  flashAt:Number(flashAt)||0,
  nextLines:STAGE_NEXT_LINES.includes(nextLines)?nextLines:2,
  serverNow:Date.now()
 };
}

// The operator's message: plain text, one or two short lines. An empty message clears it.
export function cleanStageMessage(text){
 return String(text??'').replace(/\s+/g,' ').trim().slice(0,200);
}
