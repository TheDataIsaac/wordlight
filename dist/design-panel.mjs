// The Design panel, and the words of the passage to highlight or explain.
import {THEMES,deckFor,occurrences,safeColor,getHighlights,nextHighlightColor,highlightPalette,highlightSegments,safeEmphasis,fitPadding,FIT_PADDING,referenceSize,lowerReferenceSize,REFERENCE_SIZE,LOWER_REFERENCE_SIZE} from './core.mjs';
import {fontOptions} from './slides-panel.mjs';
import {forgetPages} from './shows-panel.mjs';
import {graphicsAssetError,loadGraphicsAssets} from './graphics-panel.mjs';
import {$,e,icon,draft,live,graphicsAssets,designAssets,setDesignAssets,setTab,tab,toast,remember,publishChange,button,tip,label,input,getNote,render,applyTokenStyle,activeTextSlide,getStudyText,renderPreview,renderDeck,companionReady,drawArrival,searchDictionary,airState,airWord} from './app.js';

export function renderWords(){
 const n=getNote();
 $('#panel').innerHTML='<h3 class="section-title">Words</h3><div id="liveWords"></div><section class="word-card"><div class="word-card-head"><strong id="wordCardTitle">This item’s word studies</strong></div><details class="word-fold" id="wordFold" open><summary>Words in this passage</summary><div class="word-picker" id="wordPicker"></div><button class="inline-link" type="button" id="wordPickerMore" hidden></button></details><div class="lookup-row">'+input('wordInput','','placeholder="A word or phrase..." maxlength="200" aria-label="Word or phrase to study"')+'<button class="button" data-action="add-word" aria-label="Add word study">'+icon('plus')+'</button></div><div class="note-chips" id="noteChips">'+wordChips()+'</div>'+
 (n?'<div class="field-row"><div>'+label('Selected word / phrase','noteWord')+input('noteWord',n.word,'maxlength="200"')+'</div><div>'+label('Occurrences in passage','occurrenceCount')+'<div class="input" id="occurrenceCount">'+occurrences(getStudyText(),n.word)+'</div></div></div>'+wordColorControls(n)+label('Your explanation in this passage','noteMeaning')+'<textarea id="noteMeaning" rows="4" maxlength="30000" placeholder="What does this word mean here?">'+e(n.meaning)+'</textarea><div class="field-row"><div>'+label('Greek / Hebrew (optional)','noteOriginal')+input('noteOriginal',n.original,'maxlength="200" dir="auto"')+'</div><div>'+label('Transliteration (optional)','noteTransliteration')+input('noteTransliteration',n.transliteration,'maxlength="200"')+'</div></div>'+label('Strong’s number (optional)','noteStrong')+input('noteStrong',n.strong,'placeholder="e.g. G3056 or H2617" maxlength="20"')+label('Study source / link (optional)','noteSource')+input('noteSource',n.source,'maxlength="1000"')+''+tip('Your explanation appears beside the passage. Study sources stay in your notes.')+'<button class="inline-link" data-action="delete-note">Remove this word study</button>':'<div class="subtle-card"><p class="hint">Pick your first word to add an explanation and make a word-study slide.</p></div>')+
 '</section><div class="setup-panel"><h3>Greek & Hebrew dictionary</h3><p>Search a Strong’s number, original word, or English term. Results are possible matches, not a verse-specific analysis.</p><div class="lookup-row">'+input('dictionaryQuery',n?.strong||n?.word||'','placeholder="e.g. G3056, λόγος, love" maxlength="100" aria-label="Dictionary search"')+'<button class="button" id="dictionaryButton" data-action="dictionary" aria-label="Search dictionary">'+icon('search')+'</button></div><div id="dictionaryResults" class="results-area"></div><p class="small-note">BDB / Thayer via <a href="https://bolls.life/" target="_blank" rel="noopener">Bolls Bible</a>. Check the original word against your verse before using an entry.</p></div>';
 paintWordPicker();
 $('#wordFold>summary').addEventListener('click',()=>{wordsUnfolded=!$('#wordFold').open;});
 $('#wordPickerMore').addEventListener('click',()=>{wordsShownWhole=!wordsShownWhole;paintWordPicker();});
 paintLiveWords();
 $('#wordInput').addEventListener('keydown',ev=>{if(ev.key==='Enter')addWord($('#wordInput').value);});
 $('#dictionaryQuery').addEventListener('keydown',ev=>{if(ev.key==='Enter')searchDictionary();});
 if(n){for(const [id,key] of [['wordBold','bold'],['wordItalic','italic']])$('#'+id).addEventListener('change',ev=>{n[key]=ev.target.checked;remember();renderPreview();renderDeck();refreshWordChips();});$('#wordEmphasis').addEventListener('change',ev=>{n.emphasis=safeEmphasis(ev.target.value);remember();renderPreview();renderDeck();refreshWordChips();});$('#wordColor').addEventListener('input',ev=>setWordColor(ev.target.value));$('#wordColorHex').addEventListener('input',ev=>{const color=safeColor(ev.target.value);if(color)setWordColor(color);else $('#wordColorStatus').textContent='Use a 6-digit color, like #8fcde8.';});$('#wordColorHex').addEventListener('change',ev=>{if(!safeColor(ev.target.value))ev.target.value=getHighlights(draft).find(h=>h.word===n.word.trim()&&(h.slideId||'')===(n.slideId||''))?.color||THEMES[draft.theme].accent;});}
 if(n)for(const [id,key] of [['noteWord','word'],['noteMeaning','meaning'],['noteOriginal','original'],['noteTransliteration','transliteration'],['noteStrong','strong'],['noteSource','source']]){
  $('#'+id).addEventListener('input',ev=>{n[key]=ev.target.value;if(key==='meaning')forgetPages('study-'+n.id+'-');if(key!=='word'&&!activeTextSlide())draft.previewId='study-'+n.id+'-0';remember();renderPreview();renderDeck();$('#occurrenceCount').textContent=occurrences(getStudyText(),n.word);if(key==='word')refreshWordChips();});
 }
 if(activeTextSlide()){$('#panel .section-title').textContent='Style the words';$('#wordCardTitle').textContent='Words on this slide';for(const id of ['noteMeaning','noteStrong','noteSource']){const el=$('#'+id);if(el)el.hidden=true;const lab=$('label[for='+id+']');if(lab)lab.hidden=true;}$('#noteOriginal')?.closest('.field-row')?.setAttribute('hidden','');$('#panel .setup-panel')?.setAttribute('hidden','');const remove=$('[data-action=delete-note]');if(remove)remove.textContent='Remove this formatting';const explanation=$('#noteSource')?.nextElementSibling;if(explanation)explanation.textContent='Formatting applies only to this slide.';}
}
// The words of a text as buttons, marked as they look on the slide. A highlighted phrase is marked as one piece, gaps
// included, and pressing any word of it acts on the whole phrase.
function wordTokens(text,highlights,key,selected=''){
 const plain=w=>w.trim().toLowerCase().replace(/\s+/g,' '),out=document.createDocumentFragment();
 for(const span of highlightSegments(text,highlights)){
  const lit=!!span.color,phrase=lit?highlights.find(h=>plain(h.word)===plain(span.text))?.word||span.text:'';let at=0;
  const gap=words=>{if(!words)return;if(!lit){out.append(words);return;}const g=document.createElement('span');g.className='word-gap highlighted';g.textContent=words;applyTokenStyle(g,span);out.append(g);};
  for(const m of span.text.matchAll(/[\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*/gu)){
   gap(span.text.slice(at,m.index));at=m.index+m[0].length;
   const word=phrase||m[0],b=document.createElement('button');
   b.className='word-token'+(selected&&selected===plain(word)?' selected':'')+(lit?' highlighted':'');b.textContent=m[0];b.dataset[key]=word;
   if(lit)applyTokenStyle(b,span);out.append(b);
  }
  gap(span.text.slice(at));
 }
 return out;
}
// A long passage is shortened until asked for, so the panel keeps one scrollbar and the word's fields stay in reach.
let wordsShownWhole=false;
function paintWordPicker(){
 const picker=$('#wordPicker'),more=$('#wordPickerMore');if(!picker)return;
 const text=getStudyText(),shown=text.slice(0,18000),long=text.length>650;
 picker.replaceChildren(wordTokens(shown,[...scopeHighlights().values()],'word',getNote()?.word.trim().toLowerCase().replace(/\s+/g,' ')||''));
 if(text.length>shown.length)picker.append(' … More text is available in the Bible tab. Type any word below to study it.');
 picker.classList.toggle('clipped',long&&!wordsShownWhole);
 more.hidden=!long;more.textContent=wordsShownWhole?'Show fewer words':'Show the whole passage';
}
// The live verse is already spelled out above to click. When it is also the slide chosen here, the passage below would
// only repeat it, so it is folded and the word's own fields move up. Opening it by hand is kept until that changes.
function foldRepeatedWords(slide){
 const fold=$('#wordFold');if(!fold)return;
 const chosen=deckFor(draft).find(s=>s.id===draft.previewId),shown=chosen?.note?deckFor(draft).find(s=>s.type==='passage'&&s.text===slide?.text):chosen;
 const repeated=!!slide?.text&&shown?.text===slide.text&&(shown.reference||'')===(slide.reference||'');
 fold.classList.toggle('repeated',repeated);
 if(repeated!==wordsFolded||fold.dataset.set!=='1'){wordsFolded=repeated;fold.open=!repeated||wordsUnfolded;}
 if(!repeated)wordsUnfolded=false;
 fold.dataset.set='1';
}
let wordsFolded=false,wordsUnfolded=false;
// A verse sent from the phone is on screen but not in this item, so its words are offered here to click.
export function paintLiveWords(){
 const box=$('#liveWords');if(!box)return;
 const slide=live.bibleVersion&&!live.blank?live.slides[live.index]:null;box.replaceChildren();box.className=slide?.text?'word-card live-words':'';foldRepeatedWords(slide);if(!slide?.text)return;
 const onScreen=live.style.highlights||[],words=document.createElement('div');
 box.innerHTML='<div class="word-card-head"><span class="live-tag">'+airWord()+'</span><strong>'+(airState()==='stale'?'Last known':'On screen')+' · '+e(slide.reference||live.showTitle||'')+'</strong></div><p class="small-note">Clicking a word changes the screen straight away.</p>';
 words.className='word-picker';words.append(wordTokens(slide.text,onScreen,'liveWord'));box.append(words);
 // Every lit word is listed, including the item's words that are not in this verse, so each can be cleared even
 // while a text slide is selected (the item's words are hidden from that slide's list).
 if(!onScreen.length)return;
 const chips=document.createElement('div');chips.className='note-chips';
 for(const h of onScreen){const b=document.createElement('button');b.className='note-chip';b.dataset.liveWord=h.word;b.title='Clear this word from the screen and the item';b.innerHTML='<i class="word-swatch" aria-hidden="true"></i>';b.firstChild.style.background=h.color||'';b.append(h.word+' ×');chips.append(b);}
 const clear=document.createElement('button');clear.className='note-chip';clear.dataset.action='clear-live-words';clear.textContent='Clear all';chips.append(clear);
 box.append(chips);
}
// Clears every lit word from the screen, and the item's words with them, so the next verse from the phone has none.
// Formatting kept for one text slide stays.
export function clearLiveWords(){
 const before=draft.notes.length;draft.notes=draft.notes.filter(n=>n.slideId);
 if(draft.notes.length!==before){if(!draft.notes.some(n=>n.id===draft.selectedNoteId))draft.selectedNoteId=draft.notes[0]?.id||'';remember();render();}
 return publishChange({...live,style:{...live.style,highlights:[],highlightWords:[]}}).then(paintLiveWords);
}
// onAir: a word clicked on the verse showing now applies to the whole item, so it reaches the screen.
export function addWord(word,onAir=false){
 word=word.trim();if(!word)return toast('Type a word or phrase first.');
 const onVerse=onAir||(live.bibleVersion&&occurrences(live.slides[live.index]?.text||'',word)>0);
 const scope=onVerse?'':activeTextSlide()?.id||'';let n=draft.notes.find(n=>n.word.toLowerCase()===word.toLowerCase()&&(n.slideId||'')===scope);
 if(!n){n={id:crypto.randomUUID(),word,original:'',transliteration:'',strong:'',meaning:'',source:'',color:nextHighlightColor(draft),emphasis:'highlight',slideId:scope};draft.notes.push(n);}
 draft.selectedNoteId=n.id;const passageSlide=deckFor(draft).find(s=>s.type==='passage'&&occurrences(s.text,n.word));if(!activeTextSlide()&&!onVerse)draft.previewId=passageSlide?.id||'passage-0';setTab('words');remember();render();
}
// A click on a word of the verse showing now lights it; a click on a lit word clears it, from the item's words and
// from the screen straight away.
export function toggleLiveWord(word){
 const key=word.trim().toLowerCase(),noted=n=>!n.slideId&&n.word.trim().toLowerCase()===key;
 const onScreen=live.style.highlights||[],lit=onScreen.some(h=>h.word.toLowerCase()===key);
 const show=highlights=>publishChange({...live,style:{...live.style,highlights,highlightWords:highlights.map(h=>h.word)}}).then(paintLiveWords);
 if(lit){
  if(draft.notes.some(noted)){
   draft.notes=draft.notes.filter(n=>!noted(n));
   if(!draft.notes.some(n=>n.id===draft.selectedNoteId))draft.selectedNoteId=draft.notes[0]?.id||'';
   remember();render();
  }
  return show(onScreen.filter(h=>h.word.toLowerCase()!==key));
 }
 // The word is kept with the item, and goes to the screen now rather than with the next save.
 if(!draft.notes.some(noted))addWord(word,true);
 const kept=getHighlights(draft).find(h=>!h.slideId&&h.word.toLowerCase()===key);
 if(kept)show([...onScreen,kept]);
}
// Highlights for the words in the current scope (the selected text slide, or the passage), by lowercase word.
// The first matching entry wins, as the old per-word find() did.
function scopeHighlights(){
 const scope=activeTextSlide()?.id||'',map=new Map();
 for(const h of getHighlights(draft))if((h.slideId||'')===scope&&!map.has(h.word.toLowerCase()))map.set(h.word.toLowerCase(),h);
 return map;
}
function wordChips(){
 const scope=activeTextSlide()?.id||'',highlights=getHighlights(draft).filter(h=>(h.slideId||'')===scope);
 return draft.notes.filter(note=>(note.slideId||'')===scope).map(note=>'<button class="note-chip '+(draft.selectedNoteId===note.id?'active':'')+'" data-note="'+e(note.id)+'"><i class="word-swatch" aria-hidden="true" style="background:'+(highlights.find(h=>h.word===note.word.trim())?.color||THEMES[draft.theme].accent)+'"></i>'+e(note.word)+'</button>').join('');
}
function refreshWordChips(){
 if($('#noteChips'))$('#noteChips').innerHTML=wordChips();
 // Only the passage's own words: the words under LIVE follow the screen, not this list.
 paintWordPicker();
}
function wordColorControls(n){
 const color=getHighlights(draft).find(h=>h.word===n.word.trim()&&(h.slideId||'')===(n.slideId||''))?.color||THEMES[draft.theme].accent;
 return label('Style for this word','wordEmphasis')+'<select id="wordEmphasis">'+[['highlight','Highlighter'],['underline','Underline'],['text','Text color'],['outline','Outline box'],['none','No color effect']].map(([value,name])=>'<option value="'+value+'" '+(safeEmphasis(n.emphasis)===value?'selected':'')+'>'+name+'</option>').join('')+'</select><div class="body-tools"><label><input id="wordBold" type="checkbox" '+(n.bold?'checked':'')+'> <b>Bold word</b></label><label><input id="wordItalic" type="checkbox" '+(n.italic?'checked':'')+'> <i>Italic word</i></label></div>'+label('Color for this word','wordColor')+'<div class="word-color-controls"><input id="wordColor" type="color" value="'+color+'" aria-label="Word highlight color"><input id="wordColorHex" class="input" value="'+color+'" maxlength="7" aria-label="Highlight hex color" spellcheck="false">'+button('Use theme','reset-word-color')+'</div><div class="word-color-swatches" role="group" aria-label="Word highlight colors">'+highlightPalette(draft).map(h=>'<button class="color-swatch '+(color===h.color?'active':'')+'" style="--swatch:'+h.color+'" data-word-color="'+h.color+'" aria-label="Use '+h.name.toLowerCase()+' highlight" title="'+h.name+'"></button>').join('')+'</div><p id="wordColorStatus" class="small-note word-color-status" aria-live="polite">Each word keeps its own style and color. Changes stay in the preview until sent.</p>';
}
export function setWordColor(color){
 const n=getNote();if(!n)return;
 n.color=safeColor(color);remember();renderPreview();renderDeck();refreshWordChips();
 const effective=getHighlights(draft).find(h=>h.word===n.word.trim()&&(h.slideId||'')===(n.slideId||''))?.color||THEMES[draft.theme].accent;
 if($('#wordColor'))$('#wordColor').value=effective;
 if($('#wordColorHex')&&document.activeElement!==$('#wordColorHex'))$('#wordColorHex').value=effective;
 document.querySelectorAll('[data-word-color]').forEach(b=>b.classList.toggle('active',b.dataset.wordColor===effective));
 if($('#wordColorStatus'))$('#wordColorStatus').textContent=n.color?'Color saved for '+n.word+'.':'This word follows the theme highlight color.';
}
// The Bible reference line. The lower third's reference takes the band's text color, from Lower third settings.
function referenceControls(){
 const screen=referenceSize(draft.referenceSize),lower=lowerReferenceSize(draft.lowerReferenceSize);
 return label('Bible reference size on screen · '+screen+' px','referenceSize')+'<input id="referenceSize" type="range" min="'+REFERENCE_SIZE.min+'" max="'+REFERENCE_SIZE.max+'" step="2" value="'+screen+'">'+label('Bible reference size on lower third · '+lower+' px','lowerReferenceSize')+'<input id="lowerReferenceSize" type="range" min="'+LOWER_REFERENCE_SIZE.min+'" max="'+LOWER_REFERENCE_SIZE.max+'" step="2" value="'+lower+'">'+label('Bible reference color on screen','referenceColor')+'<div class="lookup-row"><input type="color" id="referenceColor" value="'+(safeColor(draft.referenceColor)||THEMES[draft.theme].fg)+'" aria-label="Bible reference color">'+button('Use theme color','reset-reference-color')+'</div>'+tip('Send a slide to put these on screen. Verses from the phone then keep them.');
}
export function renderDesign(){
 $('#panel').innerHTML='<h3 class="section-title">Design</h3><div class="theme-grid">'+Object.entries(THEMES).map(([id,t])=>'<button class="theme-button '+(draft.theme===id?'active':'')+'" data-theme="'+id+'"><div class="theme-sample theme-'+id+'">The Word</div><span>'+t.name+'</span></button>').join('')+'</div>'+label('Typeface','fontSelect')+'<select id="fontSelect">'+fontOptions(draft.font)+'</select><div class="body-tools"><label><input id="passageBold" type="checkbox" '+(draft.bold?'checked':'')+'> <b>Bold</b></label><label><input id="passageItalic" type="checkbox" '+(draft.italic?'checked':'')+'> <i>Italic</i></label></div>'+label('Text size · '+draft.fontSize+' px','fontSize')+'<input id="fontSize" type="range" min="52" max="112" value="'+draft.fontSize+'">'+'<label class="toggle-row"><input id="passageFit" type="checkbox" '+(draft.fit?'checked':'')+'>Fit Bible and pasted slides to screen</label>'+label('Fit padding · '+fitPadding(draft.fitPadding)+' px','fitPaddingRange')+'<input id="fitPaddingRange" type="range" min="'+FIT_PADDING.min+'" max="'+FIT_PADDING.max+'" step="4" value="'+fitPadding(draft.fitPadding)+'">'+tip('Fit picks the largest text that fits inside the padding: short verses grow, long ones shrink. With Fit off, Text size is used.')+''+label('Words per passage slide · '+draft.wordsPerSlide,'slideWords')+'<input id="slideWords" type="range" min="20" max="80" value="'+draft.wordsPerSlide+'">'+tip('Text also shrinks to fit. Fewer words per slide are easier to read across a room.')+''+label('Small heading on screen','brandLabel')+input('brandLabel',draft.brand,'placeholder="e.g. SUNDAY BIBLE STUDY" maxlength="80"')+referenceControls()+label('Default highlight color','accentColor')+'<div class="lookup-row"><input type="color" id="accentColor" value="'+(draft.accent||THEMES[draft.theme].accent)+'" aria-label="Highlight color">'+button('Use theme color','reset-accent')+'</div>'+backgroundSection();
 bindBackgroundSection();
 // Coalesce rapid slider drags to one preview+deck paint per animation frame.
 let sliderRaf=0;
 const queueDesignPaint=(withDeck=true)=>{if(sliderRaf)return;sliderRaf=requestAnimationFrame(()=>{sliderRaf=0;renderPreview();if(withDeck)renderDeck();});};
 for(const [id,key] of [['passageBold','bold'],['passageItalic','italic'],['passageFit','fit']])$('#'+id).addEventListener('change',ev=>{draft[key]=ev.target.checked;remember();renderPreview();renderDeck();});
 $('#fitPaddingRange').addEventListener('input',ev=>{draft.fitPadding=fitPadding(ev.target.value);$('label[for=fitPaddingRange]').textContent='Fit padding · '+draft.fitPadding+' px';remember();queueDesignPaint(true);});
 for(const [id,key,name,clean] of [['referenceSize','referenceSize','Bible reference size on screen',referenceSize],['lowerReferenceSize','lowerReferenceSize','Bible reference size on lower third',lowerReferenceSize]])$('#'+id).addEventListener('input',ev=>{draft[key]=clean(ev.target.value);$('label[for='+id+']').textContent=name+' · '+draft[key]+' px';remember();queueDesignPaint(true);});
 $('#referenceColor').addEventListener('input',ev=>{draft.referenceColor=ev.target.value;remember();queueDesignPaint(true);});
 for(const [id,key] of [['fontSelect','font'],['fontSize','fontSize'],['slideWords','wordsPerSlide'],['brandLabel','brand'],['accentColor','accent']]){
  $('#'+id).addEventListener('input',ev=>{draft[key]=['fontSize','wordsPerSlide'].includes(key)?Number(ev.target.value):ev.target.value;remember();queueDesignPaint(true);if(id==='fontSize')$('label[for=fontSize]').textContent='Text size · '+draft.fontSize+' px';if(id==='slideWords')$('label[for=slideWords]').textContent='Words per passage slide · '+draft.wordsPerSlide;});
 }
}
// Background image for every full-screen slide of this item. Images live in the companion's store; the web studio
// reaches it through the bridge once paired.
function backgroundSection(){
 if(!companionReady())return label('Background image','connectObsDesign')+'<p class="small-note">Background images are stored by the companion on this computer. Connect OBS to choose one.</p>'+button('Connect OBS','help','screen');
 if(!designAssets){setDesignAssets(true);loadGraphicsAssets().then(()=>{if(tab==='design')drawArrival(renderDesign);});}
 const current=draft.backgroundAssetId;
 return label('Background image','bgAsset')+'<div class="lookup-row"><select id="bgAsset"><option value="">None (theme color)</option>'+(current&&!graphicsAssets.some(a=>a.id===current)?'<option value="'+current+'" selected>Current image</option>':'')+graphicsAssets.map(a=>'<option value="'+a.id+'" '+(a.id===current?'selected':'')+'>'+e(a.name)+' ('+a.width+'×'+a.height+')</option>').join('')+'</select>'+button('Upload','background-upload','upload')+'</div>'+
  (graphicsAssetError?'<p class="small-note status-error">Images: '+e(graphicsAssetError)+'</p>':'')+
  (current?label('Image overlay · '+draft.backgroundDim+' %','bgDim')+'<input id="bgDim" type="range" min="0" max="80" step="5" value="'+draft.backgroundDim+'">':'')+
  tip('Used behind every full-screen slide of this item. A slide with its own background color keeps it, and the lower third stays transparent.');
}
function bindBackgroundSection(){
 $('#bgAsset')?.addEventListener('change',ev=>{draft.backgroundAssetId=ev.target.value;remember();renderDesign();renderPreview();});
 $('#bgDim')?.addEventListener('input',ev=>{draft.backgroundDim=Number(ev.target.value);$('label[for=bgDim]').textContent='Image overlay · '+draft.backgroundDim+' %';remember();renderPreview();});
}
