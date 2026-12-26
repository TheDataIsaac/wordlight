// Shared pure-string slide and lower-third renderer used by both the Studio (app.js) and the lightweight
// audience output (output.mjs). Guarantees identical typography, Markdown, headers, scrims and shadows everywhere.
import {THEMES,FONTS,safeColor,safeEmphasis,highlightSegments,contrastInk,cleanTextSlide,fitPadding,assetId,referenceSize,lowerReferenceSize} from './core.mjs';
import {lowerThirdFlow,cleanLowerThird,lowerThirdBandStyle,lowerThirdContent} from './lowerthird.mjs';
import {renderMarkdownHtml,stripMarkdown} from './markdown.mjs';

const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const hexRgb=hex=>{const h=(safeColor(hex)||'#0b1018').slice(1);return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join(',');};

const segmentHtml=s=>s.color
  ?'<mark data-emphasis="'+safeEmphasis(s.emphasis)+'" style="--word-color:'+s.color+';--mark-ink:'+contrastInk(s.color)+';font-weight:'+(s.bold?'700':'inherit')+';font-style:'+(s.italic?'italic':'inherit')+'">'+esc(s.text)+'</mark>'
  :esc(s.text);
export function highlightHtml(text,words,fallback){
 return highlightSegments(text,words,fallback).map(segmentHtml).join('');
}
// One block per authored lyric line, so each line balances on its own and fitStage can see which ones wrap.
// Highlights are matched on the whole text first, so a phrase that runs over a line break stays highlighted.
function songLinesHtml(text,words,fallback){
 const lines=[''];
 for(const s of highlightSegments(text,words,fallback))s.text.split(/\r?\n/).forEach((part,i)=>{
  if(i)lines.push('');
  if(part)lines[lines.length-1]+=segmentHtml({...s,text:part});
 });
 return lines.map(line=>line.trim()
  ?'<span class="song-line" style="display:block">'+line+'</span>'
  :'<span class="song-line song-gap" style="display:block">&nbsp;</span>').join('');
}

export function textSlideMarkup(slide,colors,words,assetUrl=id=>'/api/assets/'+id){
 const f=cleanTextSlide(slide.format);
 const accent=safeColor(f.accent)||colors.accent;
 const headerColor=safeColor(f.headerColor)||accent;
 const h=text=>highlightHtml(text,words,accent);
 const kicker=f.kicker?'<div class="text-kicker" style="--header-accent:'+headerColor+';--header-ink:'+contrastInk(headerColor)+'">'+h(f.kicker)+'</div>':'';
 const headingStyle='font-size:'+f.headingSize+'px;color:'+(f.headingColor||colors.fg)+';font-family:'+((FONTS[f.headingFont]||{}).css||'inherit')+';font-weight:'+(f.headingBold?'700':'400')+';font-style:'+(f.headingItalic?'italic':'normal')+(f.tracking!==null?';letter-spacing:'+f.tracking+'em':'');
 const heading=f.heading?'<h1 class="text-heading display-'+f.display+'" data-base-size="'+f.headingSize+'" style="'+headingStyle+'">'+h(f.heading)+'</h1>':'';
 const subtitleColor=safeColor(f.subtitleColor)||'';
 const subtitleStyle='font-size:'+f.subtitleSize+'px;font-family:'+((FONTS[f.subtitleFont]||{}).css||'inherit')+';font-weight:'+(f.subtitleBold?'700':'400')+';font-style:'+(f.subtitleItalic?'italic':'normal')+(subtitleColor?';color:'+subtitleColor+';opacity:1':'');
 const subtitle=f.subtitle?'<div class="text-subtitle" data-base-size="'+f.subtitleSize+'" style="'+subtitleStyle+'">'+h(f.subtitle)+'</div>':'';
 const hasHeader=!!(kicker||heading||subtitle);
 const headerGroup=hasHeader?'<div class="text-heading-group header-'+f.headerStyle+'" style="--header-accent:'+headerColor+';--header-ink:'+contrastInk(headerColor)+'">'+kicker+heading+subtitle+'</div>':'<div class="text-heading-group"></div>';

 const bodyColor=f.bodyColor||colors.fg;
 const bodyExtra=(f.lineHeight?';line-height:'+f.lineHeight:'')+(f.tracking!==null?';letter-spacing:'+f.tracking+'em':'');
 const bodyStyle='font-size:'+f.bodySize+'px;font-weight:'+(f.bold?'700':'400')+';font-style:'+(f.italic?'italic':'normal')+';color:'+bodyColor+bodyExtra;
 let body='';
 if(slide.text){
  if(f.markdown&&!slide.song){
   body=renderMarkdownHtml(slide.text,{bodySize:f.bodySize,bodyColor,bold:f.bold,italic:f.italic,lineHeight:f.lineHeight,tracking:f.tracking,highlightFn:h});
  }else if(f.bullets){
   body='<ul class="text-body text-bullets" data-base-size="'+f.bodySize+'" style="'+bodyStyle+'">'+slide.text.split(/\n/).filter(t=>t.trim()).map(t=>'<li>'+h(t)+'</li>').join('')+'</ul>';
  }else if(slide.song){
   body='<div class="text-body" data-song-fit="1" data-base-size="'+f.bodySize+'" style="'+bodyStyle+'">'+songLinesHtml(slide.text,words,accent)+'</div>';
  }else{
   body='<div class="text-body" data-base-size="'+f.bodySize+'" style="'+bodyStyle+'">'+h(slide.text)+'</div>';
  }
 }
 const splitMedia=(f.layout==='image-left'||f.layout==='image-right')&&f.image
  ?'<div class="text-split-media"><img class="split-picture fit-'+f.imageFit+'" decoding="sync" alt="" src="'+esc(assetUrl(f.image))+'"></div>'
  :'';
 const scrimAlpha=(f.scrimOpacity/100).toFixed(2);
 const scrimRgb=hexRgb(f.scrimColor||colors.bg);
 const layoutStyle='text-align:'+f.align+';--fit-pad:'+f.fitPadding+'px;--accent:'+accent+';--scrim-rgb:'+scrimRgb+';--scrim-alpha:'+scrimAlpha;
 const classes='text-slide-layout layout-'+f.layout+' valign-'+f.valign+' shadow-'+f.shadow+(f.scrim!=='none'?' scrim-'+f.scrim:'')+(f.fit?' fit-mode':'');
 const inner=splitMedia
  ?(f.layout==='image-left'?splitMedia+'<div class="text-split-copy">'+headerGroup+body+'</div>':'<div class="text-split-copy">'+headerGroup+body+'</div>'+splitMedia)
  :headerGroup+body;
 return '<div class="'+classes+'" data-fit="'+f.fit+'" data-fit-pad="'+f.fitPadding+'" style="'+layoutStyle+'">'+inner+'</div><div class="slide-footer"><span>'+esc(f.footer)+'</span><span>'+(slide.pages>1?slide.page+' / '+slide.pages:'')+'</span></div>';
}

export function stageMarkup(slide,style,{blank=false,clearText=false,words=[],transparent=false,assetUrl=id=>'/api/assets/'+id,emptyHint='',standby=null,blankBlack=false}={}){
 const wordsCleared=!blank&&!!clearText;
 const scopedWords=words.filter(h=>typeof h==='string'||(h.slideId||'')===(slide?.sourceId||''));
 const f=slide?.type==='text'?cleanTextSlide(slide.format):null;
 const mergedStyle=f?{...style,...(f.theme?{theme:f.theme}:{}),...(f.font?{font:f.font}:{})}:style;
 const t=THEMES[mergedStyle.theme]||THEMES.midnight;
 const colors={...t,accent:safeColor(f?.accent)||safeColor(mergedStyle.accent)||t.accent};
 const font=(FONTS[mergedStyle.font]||FONTS.serif).css;
 if(f&&safeColor(f.background))colors.bg=safeColor(f.background);
 const custom=Object.entries(colors).filter(([k])=>k!=='name').map(([k,v])=>'--'+k+':'+v).join(';');
 const note=slide?.note;
 const highlights=scopedWords.length?scopedWords:(note?[{word:note.word,color:safeColor(note.color)||colors.accent}]:[]);
 const noteColor=safeColor(note?.color)||highlights.find(h=>h?.word?.toLowerCase()===note?.word?.toLowerCase())?.color||colors.accent;
 const credit=wordsCleared?'':(slide?.type==='text'?slide.format?.attribution:[mergedStyle.scriptureAttribution,slide?.second?mergedStyle.secondAttribution:''].filter(Boolean).join(' · '));
 // Split image layouts render their picture inside the layout column instead of full-bleed behind the text.
 const isSplitImg=f&&(f.layout==='image-left'||f.layout==='image-right');
 const slidePicture=!blank&&f&&!isSplitImg?assetId(f.image):'',slidePictureFit=f?.imageFit==='cover'?'cover':'contain';
 const standbyImage=blank&&!transparent&&!blankBlack?assetId(standby?.assetId):'';
 const image=!blank&&!transparent&&slide&&/^[a-f0-9]{16}$/.test(mergedStyle.backgroundAssetId||'')&&!(f&&safeColor(f.background))?mergedStyle.backgroundAssetId:'';
 const dim=Math.max(0,Math.min(80,Number(mergedStyle.backgroundDim)||0));
 const scrimBack=f&&!blank&&!wordsCleared&&(f.scrim==='gradient-bottom'||f.scrim==='gradient-full')
  ?'<div class="stage-scrim stage-scrim-'+f.scrim+'" style="--scrim-rgb:'+hexRgb(f.scrimColor||colors.bg)+';--scrim-alpha:'+(f.scrimOpacity/100).toFixed(2)+'"></div>'
  :'';
 const html='<div class="stage-canvas '+(blank?'blank':'')+(wordsCleared?' text-cleared':'')+(standbyImage?' has-standby':'')+(image?' has-background':'')+(slidePicture?' has-picture':'')+(transparent?' transparent-canvas':'')+'" style="'+custom+';--slide-font:'+font.replaceAll('"','')+'">'
  +(standbyImage?'<img class="stage-standby" decoding="sync" alt="" src="'+esc(assetUrl(standbyImage))+'">':'')
  +(image?'<img class="stage-background" decoding="sync" alt="" src="'+esc(assetUrl(image))+'"><div class="stage-dim" style="opacity:'+dim/100+'"></div>':'')
  +(slidePicture?'<img class="text-picture fit-'+slidePictureFit+'" decoding="sync" alt="" src="'+esc(assetUrl(slidePicture))+'">':'')
  +scrimBack
  +'<div class="stage-inner">'
  +(wordsCleared?'':(slide?.type==='text'
   ?textSlideMarkup(slide,colors,scopedWords,assetUrl)
   :(slide
    ?'<div class="slide-kicker">'+esc(mergedStyle.brand||'SCRIPTURE')+'</div><div class="slide-content'+(mergedStyle.fit?' fit-mode':'')+'" data-fit="'+!!mergedStyle.fit+'" data-fit-pad="'+fitPadding(mergedStyle.fitPadding)+'" style="--fit-pad:'+fitPadding(mergedStyle.fitPadding)+'px"><div class="verse-area"><div class="verse-text" data-base-size="'+Math.max(52,Math.min(112,Number(mergedStyle.fontSize)||88))+'" style="font-size:'+Math.max(52,Math.min(112,Number(mergedStyle.fontSize)||88))+'px;font-weight:'+(mergedStyle.bold?'700':'400')+';font-style:'+(mergedStyle.italic?'italic':'normal')+'">'+highlightHtml(slide.text,highlights,colors.accent)+(slide.second?'<div class="verse-second" dir="auto">'+highlightHtml(slide.second.text,highlights,colors.accent)+'</div>':'')+'</div></div>'
     +(note?'<div class="study-area" style="--accent:'+safeColor(noteColor)+'"><div class="study-label">WORD STUDY</div><h2 class="study-word">'+highlightHtml(note.word,[{word:note.word,color:noteColor,emphasis:note.emphasis,bold:note.bold,italic:note.italic}],colors.accent)+'</h2>'+(note.original?'<div class="study-original" dir="auto">'+esc(note.original)+'</div>':'')+'<div class="study-meta">'+esc([note.transliteration,note.strong].filter(Boolean).join(' · '))+'</div>'+(note.meaning?'<p class="study-meaning">'+esc(note.meaning)+'</p>':'')+'</div>':'')
     +'</div><div class="slide-footer scripture-footer" style="font-size:'+referenceSize(mergedStyle.referenceSize)+'px'+(safeColor(mergedStyle.referenceColor)?';color:'+safeColor(mergedStyle.referenceColor)+';opacity:1':'')+'"><span>'+esc(slide.reference)+' &nbsp; <span class="scripture-version">'+esc(slide.translation+(slide.second?' · '+slide.second.translation:''))+'</span></span><span>'+esc(slide.pages>1?slide.page+' / '+slide.pages:'')+'</span></div>'
    :'<div class="empty-stage">'+esc(emptyHint)+'</div>')))
  +'</div></div>';
 return {html,credit:credit||'',key:html+'|'+(credit||'')};
}

export function lowerThirdMarkup(slide,style,{blank=false,clearText=false,words=[],settings=null}={}){
 const lt=cleanLowerThird(settings),hidden=blank||clearText||!lt.visible,content=hidden?null:lowerThirdContent(slide,style,{showSecond:lt.showSecond});
 const scopedWords=words.filter(h=>typeof h==='string'||(h.slideId||'')===(slide?.sourceId||''));
 const t=THEMES[style.theme]||THEMES.midnight,accent=safeColor(slide?.format?.accent)||safeColor(style.accent)||t.accent;
 const font=(FONTS[(slide?.type==='text'&&slide.format?.font)||style.font]||FONTS.serif).css;
 const h=text=>highlightHtml(text,scopedWords.length?scopedWords:(slide?.note?[{word:slide.note.word,color:safeColor(slide.note.color)||accent}]:[]),accent);
 const second=lt.showSecond&&content?.secondText?lowerThirdFlow(content.secondText,slide):'';
 const versionLine=[content?.translation,second&&content?.secondTranslation?content.secondTranslation:''].filter(Boolean).join(' · ');
 const reference=lt.showReference?[content?.reference,versionLine].filter(Boolean).join(' · '):'';
 const f=slide?.type==='text'?cleanTextSlide(slide.format):null,weight=b=>b?'700':'400',slant=i=>i?'italic':'normal';
 const bodyStyle='font-weight:'+weight(f?f.bold:style.bold)+';font-style:'+slant(f?f.italic:style.italic);
 const headingStyle=f?'font-weight:'+weight(f.headingBold)+';font-style:'+slant(f.headingItalic):'';
 const subtitleStyle=f?'font-weight:'+weight(f.subtitleBold)+';font-style:'+slant(f.subtitleItalic):'';
 const cleanBody=content?.text?(f?.markdown&&!slide?.song?stripMarkdown(content.text,{bullet:'• ',join:' · '}):lowerThirdFlow(content.text,slide)):'';
 const band=content&&(content.heading||content.subtitle||cleanBody||second||reference||content.credit)
  ?'<div class="lower-band" data-fit="'+lt.fit+'" data-base-size="'+lt.fontSize+'" data-band-height="'+lt.height+'" style="'+lowerThirdBandStyle(lt)+';font-size:'+lt.fontSize+'px;text-align:'+(lt.align==='right'?'right':lt.align==='left'?'left':'center')+'">'
   +(content.heading?'<div class="lower-heading" style="'+headingStyle+'">'+h(content.heading)+'</div>':'')
   +(content.subtitle?'<div class="lower-subtitle" style="'+subtitleStyle+'">'+h(content.subtitle)+'</div>':'')
   +(cleanBody?'<div class="lower-text'+(slide?.song?' lower-lines':'')+'" style="'+bodyStyle+'">'+h(cleanBody)+'</div>':'')
   +(second?'<div class="lower-second" dir="auto">'+h(second)+'</div>':'')
   +(content.detail?'<div class="lower-detail">'+esc(lowerThirdFlow(content.detail))+'</div>':'')
   +(reference?'<div class="lower-ref" style="font-size:'+lowerReferenceSize(style.lowerReferenceSize)+'px">'+esc(reference)+'</div>':'')
   +(content.credit?'<div class="lower-credit">'+esc(content.credit)+(content.credit.includes('CC BY-SA')?' · open.bible · creativecommons.org/licenses/by-sa/4.0':'')+'</div>':'')
  +'</div>'
  :'';
 return '<div class="stage-canvas lower-canvas'+(hidden?' blank':'')+'" style="--accent:'+accent+';--slide-font:'+font.replaceAll('"','')+'">'+band+'</div>';
}
