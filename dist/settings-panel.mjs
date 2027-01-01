// The Settings dialog, and following settings changed in another studio.
import {settings,applySettings,cleanSettings,matchedSlide,LINES_PER_SLIDE} from './songs.mjs';
import {reopenGettingStarted} from './getting-started.mjs';
import {showUpdates} from './update-setup.mjs';
import {mountSettingsExtras,paintStandbySection,resetStandbyEdit} from './settings-extras.mjs';
import {deckFor,cleanStandby} from './core.mjs';
import {shortcutsNote,paintLiveObsBar,sendQuickText} from './studio-dialogs.mjs';
import {renderSongs,searchSongLibrary,songCatalogChanged} from './songs-panel.mjs';
import {loadGraphicsAssets,paintSavedGraphics} from './graphics-panel.mjs';
import {$,draft,live,graphicsAssets,setGraphicsUpload,songState,tab,isLocal,toast,button,dialogHead,renderPreview,renderDeck,selectStandby,paintStandbyControl,setLastSettingsStandbyKey,currentStandbyStateKey,syncStandbySection,bgFetch,refreshSecondVersion,forgetCompanionSongs,chooseFile} from './app.js';

export function sectionKey(s){return s.kind==='verse'&&s.number>=1&&s.number<=9?String(s.number):{chorus:'C','pre-chorus':'P',bridge:'G',tag:'T',ending:'E',outro:'E'}[s.kind]||'';}
// Settings, shared with the phone and kept by the companion.
export function settingRow(id,text,checked){return '<label><input type="checkbox" id="'+id+'" '+(checked?'checked':'')+'> '+text+'</label>';}
function renderSettings(){
 const s=settings(),field=(text,id,options)=>'<label class="settings-field"><span>'+text+'</span><select id="'+id+'">'+options+'</select></label>';
 $('#settingsDialog').innerHTML=dialogHead('Settings','settingsTitle','settings-close','Close settings')+'<p class="small-note">Shared with the phone remote. Saved on this computer as soon as you change them.</p><div class="settings-grid">'+
 '<section class="settings-group settings-wide settings-screens"><h3>Screens</h3>'+settingRow('setFade','Fade between slides on the projector and OBS (0.4 s)',s.fadeSlides)+'<div id="projectorSection"></div></section>'+
 '<section class="settings-group"><h3>Sending</h3>'+field('One click on a search result','setResultClick','<option value="preview" '+(s.resultClick==='preview'?'selected':'')+'>Shows it in the preview</option><option value="send" '+(s.resultClick==='send'?'selected':'')+'>Sends it to the screen</option>')+field('One tap on the phone','setPhoneTap','<option value="select" '+(s.phoneTap==='select'?'selected':'')+'>Selects it</option><option value="send" '+(s.phoneTap==='send'?'selected':'')+'>Sends it to the screen</option>')+settingRow('setCheckFirst','Songs marked Check first always stop at the preview',s.checkFirst)+settingRow('setReserve','Include Check first songs in song search',s.searchReserve)+(songState.freeshow==null?'':settingRow('setFreeShow','Include FreeShow songs in song search, by title',s.searchFreeShow))+'</section>'+
 '<section class="settings-group"><h3>Songs on screen</h3>'+field('Lines per slide','setLines',LINES_PER_SLIDE.map(n=>'<option value="'+n+'" '+(n===s.linesPerSlide?'selected':'')+'>'+(n||'As typed')+'</option>').join(''))+settingRow('setRepeat','Hide repeat marks like (2x)',s.hideRepeatMarks)+settingRow('setCaps','All capitals',s.allCaps)+settingRow('setFooter','Show song name and section at the bottom',s.songFooter)+'<p class="small-note">The saved words never change. A song already on screen changes when it is sent again.</p></section>'+
 '<section class="settings-group settings-wide" id="songCatalogSection"></section>'+
 '<section class="settings-group settings-wide" id="standbySection"></section><section class="settings-group settings-wide" id="quickTextsSection"></section><section class="settings-group settings-wide" id="obsWsSection"></section><section class="settings-group settings-wide" id="backupsSection"></section><section class="settings-group settings-wide" id="diagnosticsSection"></section>'+
 '<section class="settings-group" id="updateSection"></section><section class="settings-group"><h3>Help</h3><p class="small-note">The setup steps for this computer, each with a button that does it.</p>'+button('Show Getting started again','settings-getting-started')+'</section><section class="settings-group settings-wide"><h3>Keys</h3>'+shortcutsNote()+'</section></div><p id="settingsError" class="small-note status-error" aria-live="polite"></p>'+button('Reset song and sending settings','settings-reset');
 const send=change=>changeSettings(change);
 $('#setLines').addEventListener('change',ev=>send({linesPerSlide:Number(ev.target.value)}));
 $('#setResultClick').addEventListener('change',ev=>send({resultClick:ev.target.value}));
 $('#setPhoneTap').addEventListener('change',ev=>send({phoneTap:ev.target.value}));
 for(const [id,key] of [['setRepeat','hideRepeatMarks'],['setCaps','allCaps'],['setFooter','songFooter'],['setCheckFirst','checkFirst'],['setFreeShow','searchFreeShow'],['setReserve','searchReserve'],['setFade','fadeSlides']])$('#'+id)?.addEventListener('change',ev=>send({[key]:ev.target.checked}));
 showUpdates();
 setLastSettingsStandbyKey(currentStandbyStateKey());
 mountSettingsExtras({settings,changeSettings,toast,onCatalogChange:songCatalogChanged,sendQuickText,onObsStatus:paintLiveObsBar,getAssets:()=>graphicsAssets,getLiveStandby:()=>cleanStandby(live.standby),isStandbyShowing:()=>!!((live.blank||!live.slides[live.index])&&!live.blankBlack),selectStandby,syncStandbySection,uploadStandbyImage:()=>{setGraphicsUpload('standby-preset');chooseFile($('#graphicsFile'));}});
}
export function openSettings(){if(!isLocal)return;if(!$('#settingsDialog').open){resetStandbyEdit();renderSettings();$('#settingsDialog').showModal();}else renderSettings();
 loadGraphicsAssets().then(()=>{if($('#settingsDialog').open)paintStandbySection();});
 // Whether FreeShow is on this computer is known after the first song search; ask once if it has not run yet.
 if(songState.native===undefined)searchSongLibrary(false).then(()=>{if($('#settingsDialog').open&&songState.freeshow!=null)renderSettings();}).catch(()=>{});}
export async function changeSettings(change){
 try{
  const r=await bgFetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)},5000),data=await r.json();
  if(!r.ok)throw new Error(data.error);
  receiveSettings(data);
  return true;
 }catch(err){const el=$('#settingsError');if(el)el.textContent=err.message||'The setting was not saved.';renderSettingsSoon();return false;}
}
const renderSettingsSoon=()=>setTimeout(()=>{if($('#settingsDialog').open)renderSettings();},1500);
export function handleSettingsAction(a){
 if(a==='settings-open')openSettings();
 else if(a==='settings-obs'){openSettings();requestAnimationFrame(()=>$('#obsWsSection')?.scrollIntoView({block:'start'}));}
 else if(a==='settings-getting-started'){$('#settingsDialog').close();reopenGettingStarted();window.scrollTo({top:0});}
 else if(a==='settings-close')$('#settingsDialog').close();
 else if(a==='settings-reset')changeSettings(cleanSettings({standbyPresets:settings().standbyPresets,savedGraphics:settings().savedGraphics,sundayOrder:settings().sundayOrder}));
}
// Settings can change from the phone too. Slide numbers depend on them, so a preview that no longer exists moves to a slide that does.
export function receiveSettings(next){
 const before=JSON.stringify(settings()),secondBefore=settings().secondVersion,shown=deckFor(draft).find(s=>s.id===draft.previewId);applySettings(next);
 if(before===JSON.stringify(settings()))return;
 paintSavedGraphics();
 if(settings().secondVersion!==secondBefore){const select=$('#secondVersion');if(select)select.value=settings().secondVersion;refreshSecondVersion();}
 // The preview stays on the same words when a song is split differently.
 if(!deckFor(draft).some(s=>s.id===draft.previewId)){
  const part=shown?.song?deckFor(draft).filter(s=>s.song?.entryId===shown.song.entryId&&s.song.position===shown.song.position):[];
  draft.previewId=(matchedSlide(part,shown?.text.split('\n')[0])||part[0]||deckFor(draft)[0])?.id||'';
 }
 renderPreview();renderDeck();paintStandbyControl();if($('#settingsDialog').open)renderSettings();
 if(tab==='songs'){forgetCompanionSongs();renderSongs();}
}
