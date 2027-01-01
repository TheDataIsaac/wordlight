// The Text slides panel: adding, editing, copying and deleting slides.
import {activeShow,slideGroups,moveGroups,removeGroups,copyGroups,groupKey,activeScene,switchScene,renameScene,itemSummary,isEmptyDraft,blankPresentation,autoItemName as autoName} from './library.mjs';
import {undoHome,restoreDeleted} from './undo.mjs';
import {slidesPanelMarkup} from './studio-slides.mjs';
import {FONTS,SLIDE_PRESETS,cleanDraft,deckFor,cleanTextSlide,fitPadding} from './core.mjs';
import {addWord} from './design-panel.mjs';
import {switchShow,renderOrganizer,forgetPages,lastSlidesItem,openItemForSlides,forgetItemEdits,changeScene} from './shows-panel.mjs';
import {$,clone,draft,setDraft,library,clearSongScratch,newChoice,deletions,setSummaryCache,setTab,toast,remember,button,tip,render,bibleHistoryKey,captureBibleSnapshot,recordBibleHistory,activeTextSlide,renderPreview,renderDeck,companionReady,adaptedCredit} from './app.js';

export function fontOptions(value,follow=false){return (follow?'<option value="">Follow slide font</option>':'')+Object.entries(FONTS).map(([id,f])=>'<option value="'+id+'" '+(value===id?'selected':'')+'>'+f.name+'</option>').join('');}
let selectedTextPhrase='';
export function restoreBibleHistory(index){
 const hist=draft.bibleHistory||[],entry=hist[index];if(!entry)return;
 clearSongScratch();
 const prevRef=draft.reference,prevKey=bibleHistoryKey(draft),nextKey=bibleHistoryKey(entry);
 // Preserve the current passage in history without removing or reordering the clicked chip, so double-clicking hits the same passage.
 if(prevRef&&draft.passage.trim()&&prevKey!==nextKey)recordBibleHistory(draft,captureBibleSnapshot(draft),false);
 draft.reference=entry.reference;draft.translation=entry.translation||'';draft.passage=entry.passage;
 draft.verseRange=entry.verseRange?clone(entry.verseRange):null;
 draft.bibleVerses=Array.isArray(entry.bibleVerses)?clone(entry.bibleVerses):[];
 draft.scriptureAttribution=entry.scriptureAttribution||'';
 draft.scriptureSource=entry.scriptureSource?clone(entry.scriptureSource):null;
 const slideNotes=(draft.notes||[]).filter(n=>n.slideId);
 const restoredNotes=(entry.notes||[]).map(clone);
 draft.notes=[...slideNotes,...restoredNotes];
 draft.selectedNoteId=restoredNotes[0]?.id||slideNotes[0]?.id||'';
 draft.includePassage=true;draft.previewId=deckFor(draft).find(s=>s.type==='passage')?.id||'passage-0';
 const show=activeShow(library),scene=activeScene(show);
 if(autoName(scene.name)||scene.name===prevRef)renameScene(show,scene.id,entry.reference);
 remember();render();
}
export function applySlidePreset(presetId){
 const preset=SLIDE_PRESETS.find(p=>p.id===presetId);if(!preset)return;
 const s=activeTextSlide();
 if(!s){addTextSlide(preset.patch.layout||'content',{...preset.patch,preset:preset.id,markdown:true});return;}
 Object.assign(s,preset.patch,{preset:preset.id});
 remember();renderSlides();renderPreview();renderDeck();
}
export function renderSlides(){
 const s=activeTextSlide();
 $('#panel').innerHTML=slidesPanelMarkup({slide:s,draft,canUndo:!!deletions.last('textSlides'),companionReady:companionReady(),tip,button});
 $('#includePassage').addEventListener('change',ev=>{draft.includePassage=ev.target.checked;remember();renderPreview();renderDeck();});
 if(!s)return;
 $('#textImageFit')?.addEventListener('change',ev=>{s.imageFit=ev.target.value==='cover'?'cover':'contain';remember();renderPreview();renderDeck();});
 $('#textMarkdown')?.addEventListener('change',ev=>{s.markdown=ev.target.checked;remember();renderSlides();renderPreview();renderDeck();});
 $('#textScrim')?.addEventListener('change',ev=>{s.scrim=ev.target.value;s.preset='';remember();renderSlides();renderPreview();renderDeck();});
 const bindings=[
  ['headingFont','headingFont'],['headingBold','headingBold'],['headingItalic','headingItalic'],
  ['subtitleFont','subtitleFont'],['subtitleBold','subtitleBold'],['subtitleItalic','subtitleItalic'],
  ['textKicker','kicker'],['textHeading','heading'],['textSubtitle','subtitle'],['textBody','body'],['textFooter','footer'],
  ['textLayout','layout'],['textDisplay','display'],['textHeaderColor','headerColor'],['textAlign','align'],['textValign','valign'],
  ['textHeadingSize','headingSize'],['textSubtitleSize','subtitleSize'],['textBodySize','bodySize'],
  ['textLineHeight','lineHeight'],['textTracking','tracking'],
  ['textShadow','shadow'],['textScrimColor','scrimColor'],['textScrimOpacity','scrimOpacity'],
  ['textTheme','theme'],['textFont','font'],['textHeadingColor','headingColor'],['textSubtitleColor','subtitleColor'],['textBodyColor','bodyColor'],['textBackground','background'],
  ['textBold','bold'],['textItalic','italic'],['textBullets','bullets'],['textFit','fit'],['textFitPadding','fitPadding']
 ];
 for(const [id,key] of bindings){
  const el=$('#'+id);if(!el)continue;
  el.addEventListener('input',()=>{
   s[key]=el.type==='checkbox'?el.checked:(el.type==='number'||el.type==='range')?Number(el.value):el.value;
   if(key==='fitPadding')s.fitPadding=fitPadding(el.value);
   if(key==='lineHeight'){const lab=$('label[for=textLineHeight]');if(lab)lab.textContent='Line height · '+s.lineHeight;}
   if(key==='tracking'){const lab=$('label[for=textTracking]');if(lab)lab.textContent='Letter spacing · '+s.tracking+'em';}
   if(key==='scrimOpacity'){const lab=$('label[for=textScrimOpacity]');if(lab)lab.textContent='Scrim opacity · '+s.scrimOpacity+'%';}
   if(['layout','display','align','valign','shadow'].includes(key))s.preset='';
   if(key==='body')forgetPages('text-'+s.id+'-page-');
   if(s.attribution&&['heading','subtitle','body'].includes(key))s.attribution=adaptedCredit(s.attribution);
   remember();renderPreview();renderDeck();
  });
  if(['textHeading','textSubtitle','textBody','textKicker'].includes(id))el.addEventListener('select',()=>{selectedTextPhrase=el.value.slice(el.selectionStart,el.selectionEnd).trim();});
 }
}
export function addTextSlide(layout,fields={}){
 newChoice();clearSongScratch();
 const s=cleanTextSlide({id:crypto.randomUUID(),layout,markdown:fields.markdown!==undefined?fields.markdown:!fields.image,align:layout==='title'||layout==='quote'||layout==='statement'||layout==='announce'?'center':'left',...fields});
 // A text slide goes into the open item. From a Song item, a blank Presentation already in the show is used first, then
 // the item slides last went into (see itemForSlides). The screen is unchanged.
 const show=activeShow(library),blank=itemSummary(draft,deckFor(draft)).kind==='Song'?blankPresentation(show):null;
 if(blank){switchScene(show,blank.id);forgetItemEdits();setDraft(show.draft);draft.textSlides=[s];}
 else{
  try{openItemForSlides('Presentation');}catch(err){return toast(err.message);}
  draft.textSlides||=[];if(draft.textSlides.length>=200){render();return toast('This deck has reached 200 text slides.');}
  const scene=activeScene(show);if(isEmptyDraft(draft)&&autoName(scene.name))renameScene(show,scene.id,'Presentation');
  draft.textSlides.push(s);
 }
 setSummaryCache(new WeakMap());lastSlidesItem.set(show.id,show.activeSceneId);
 draft.previewId='text-'+s.id;setTab('slides');selectedTextPhrase='';remember();render();
 if(fields.image)return true;
 // Ready to type: letters typed on the page itself would be shortcuts.
 $('#textHeading')?.focus();
}
export function duplicateTextSlide(){duplicatePreviewSlide();}
export function duplicatePreviewSlide(){
 const selected=deckFor(draft).find(s=>s.id===draft.previewId);if(!selected)return;
 try{
  const key=groupKey(selected),ids=copyGroups(draft,draft,[key]);
  const order=slideGroups(draft).map(g=>g.id).filter(id=>!ids.includes(id));order.splice(order.indexOf(key)+1,0,...ids);draft.slideOrder=order;
  newChoice();draft.previewId=ids[0];setTab('slides');remember();render();toast('Slide duplicated. You can edit the copy independently.');
 }catch(err){toast(err.message);}
}
// Everything deleted from an item goes through here, so one Undo delete button brings back the last ten, one press at a
// time, whichever item is open by then.
export function deleteFromItem(work){
 const show=activeShow(library),before=clone(draft);
 work();deletions.add({showId:show.id,sceneId:show.activeSceneId,before,after:draft});
 remember();render();
}
export const undoAction=()=>({action:{label:'Undo',run:()=>undoDeleted()}});
export function deleteTextSlide(){
 const s=activeTextSlide();if(!s)return;
 deleteFromItem(()=>removeGroups(draft,['text-'+s.id]));toast('Slide deleted.',undoAction());
}
// Undo opens the item the deletion came from and puts it back there. If that item is gone, it goes into the open one.
export function undoDeleted(kind=''){
 for(let entry=deletions.last(kind);entry;entry=deletions.last(kind)){
  const home=undoHome(library,entry);
  try{
   if(home){
    if(home.show.id!==library.activeShowId)switchShow(home.show.id);
    if(home.sceneId!==home.show.activeSceneId)changeScene(home.sceneId,{quiet:true});
   }
   clearSongScratch();
   const next=cleanDraft(clone(draft)),restored=restoreDeleted(entry,next,!!home);
   deletions.remove(entry);
   // Already there, put back another way (Undo move, or added again): the one before it is what the press is for.
   if(!restored)continue;
   Object.assign(draft,next);setSummaryCache(new WeakMap());remember();render();if($('#organizeDialog').open)renderOrganizer();
   toast('“'+entry.label+'” is back in '+activeScene(activeShow(library)).name+'. The screen is unchanged.');
  }catch(err){toast(err.message);}
  return;
 }
 render();toast('Nothing left to undo.');
}
export function movePreparedSlide(delta){const s=deckFor(draft).find(x=>x.id===draft.previewId);if(!s)return;moveGroups(draft,[groupKey(s)],delta);remember();renderDeck();}
export function markSelectedText(){if(!selectedTextPhrase)return toast('Select a word or phrase in the heading, subheading, or body first.');if(selectedTextPhrase.length>200)return toast('Select up to 200 characters for one phrase.');addWord(selectedTextPhrase);}

// app.js and the other panels change these through here: only the module that declares a variable can assign it.
export function setSelectedTextPhrase(value){return selectedTextPhrase=value;}
