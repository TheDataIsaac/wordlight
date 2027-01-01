// Which Bible versions there are and where each comes from: installed here, NKJV, built in, or the online catalog.
import {applyPastedNKJV,activeShow,activeScene,renameScene,placePassageLast,autoItemName as autoName} from './library.mjs';
import {parseReference} from './reference.mjs';
import {bollsPassage,bollsChapter} from './bolls.mjs';
import {isLookupKey} from './scripture.mjs';
import {readLimitedJSON} from './readlimit.mjs';
import {AO_CATALOG_URL,catalogRows,filterRows,coverage,aoCredit,readPinned} from './versions.mjs';
import {openItemForSlides} from './shows-panel.mjs';
import {$,e,clone,draft,library,companion,setSummaryCache,APP_NAME,isLocal,setLookupId,lookupId,toast,remember,button,dialogHead,label,input,render,captureBibleSnapshot,recordBibleHistory,companionReady,STOPPED,bgFetch,localFetch,setLookupBusy} from './app.js';

export let appInfo=null;
// NKJV: the local companion holds the API.Bible key and returns whole chapters or the requested verses.
// Nothing from it is kept in browser storage.
export let nkjvState=null;
export const nkjvReady=()=>companionReady()&&!!nkjvState?.ready;
// Reads still on their way (verses, chapters), so a Hide can take the place of a stuck one (see freeConnections).
export const lookupRequests=new Set();
export async function nkjvRequest(pathname,options={}){
 const request={ctrl:new AbortController(),at:performance.now()};if(!options.method)lookupRequests.add(request);
 let response,data;
 try{
  response=await localFetch(pathname,{cache:'no-store',signal:AbortSignal.any([AbortSignal.timeout(30000),request.ctrl.signal]),...options});
  data=await response.json().catch(()=>({}));
 }catch(err){if(request.ctrl.signal.aborted)throw new Error(STOPPED);throw err;}
 finally{lookupRequests.delete(request);}
 if(!response.ok)throw new Error(data.error||'The NKJV lookup failed.');return data;
}
export async function refreshNKJV(){if(!companionReady())return;try{nkjvState=await nkjvRequest('/api/bible/status');}catch{nkjvState=null;}paintNKJV();}
// NKJV without your own file: your API.Bible key when it is connected, otherwise (or when the companion holding the
// key is away) the public online NKJV. A failed lookup is reported; another version is never used instead.
export async function lookupNKJV(query){
 const p=parseReference(query);let data=null;
 if(nkjvReady()){
  const params=new URLSearchParams({book:p.book.id,chapter:p.chapter,verse:p.verse??'',endChapter:p.endChapter,endVerse:p.endVerse??''});
  if(p.verses?.length)params.set('verses',p.verses.join(','));
  try{data=await nkjvRequest('/api/bible/nkjv?'+params);}catch(err){if(!err.offline)throw err;}
 }
 data||=await bollsPassage(p);
 return {...data,reference:p.reference,text:data.verses.map(v=>v.text).join('\n'),translation_id:'nkjv'};
}
export function nkjvChapter(bookId,chapter){
 const online=()=>bollsChapter(bookId,Number(chapter));
 return nkjvReady()?nkjvRequest('/api/bible/nkjv?'+new URLSearchParams({book:bookId,chapter})).catch(err=>{if(!err.offline)throw err;return online();}):online();
}
export function bibleStatusText(tr){
 if(String(tr).startsWith('ao:'))return 'Online lookup from bible.helloao.org, one chapter at a time.';
 const b=installedBibles?.find(x=>x.id===tr);
 if(!b||(!isLocal&&!b.installed))return 'Online lookup. Your own pasted text works offline.';
 if(!isLocal)return companion.state==='connected'?b.abbreviation+' is installed on this computer. Lookups use the companion.':b.abbreviation+' is installed on this computer, but the companion is not reachable'+(ONLINE_VERSIONS.has(tr)?', so lookups go online.':'.');
 if(b.installed)return b.abbreviation+' is installed on this computer. Lookups work offline.';
 if(b.job?.state==='running')return b.job.message;
 if(b.job?.state==='failed')return b.job.message;
 return 'Online lookup ('+b.abbreviation+' is not installed).';
}
export function paintBibleInstall(tr){
 const el=$('#bibleInstall');if(!el)return;
 const b=isLocal&&installedBibles?.find(x=>x.id===tr);
 el.innerHTML=!b||b.job?.state==='running'||(b.importOnly&&!b.installed)?'':b.installed?'<details class="bible-installed"><summary>Installed copy</summary><p class="small-note">From <a href="'+e(b.details)+'" target="_blank" rel="noopener">eBible.org</a>.</p>'+button('Remove '+e(b.abbreviation)+' from this computer','bible-remove')+'</details>':button('Install '+e(b.abbreviation)+' for offline use','bible-install');
 el.querySelectorAll('button').forEach(x=>x.dataset.bible=b?.id||'');
}
export function paintNKJV(){
 const panel=$('#nkjvPastePanel');if(!panel)return;
 const paste='<details class="nkjv-paste"><summary>Use pasted NKJV text instead</summary>'+label('NKJV passage to load','nkjvPasteText')+'<textarea id="nkjvPasteText" rows="6" maxlength="500000" placeholder="Paste NKJV text here..."></textarea><p class="small-note">Uses the reference above. Leave a blank line to start a new slide.</p><button class="button" id="loadNKJV">Load pasted NKJV</button></details>';
 // Your own NKJV file (FreeShow .fsb or VPL) makes NKJV work offline; it is never downloaded or shared.
 const importNote=isLocal&&!installedBible('nkjv')?'<p class="small-note">Have your own NKJV Bible file (FreeShow .fsb or VPL)? Import it to look up NKJV offline. Import only a file you are licensed to use; it stays on this computer.</p>'+button('Import NKJV file','nkjv-import'):'';
 const key=nkjvReady()?'<p class="small-note">API.Bible key connected'+(nkjvState.key==='environment'?' (from WORDLIGHT_API_BIBLE_KEY)':'')+'.</p>'+button('Disconnect NKJV','nkjv-disconnect')
  :'<p class="hint">Or paste the API key from your API.Bible account. Wordlight checks that it can read NKJV, then keeps the key in the companion on this computer only.</p>'+label('API.Bible key','nkjvKey')+'<input id="nkjvKey" type="password" autocomplete="off" spellcheck="false" maxlength="200">'+button('Connect NKJV','nkjv-connect')+'<p id="nkjvSetupStatus" class="small-note" aria-live="polite"></p>';
 panel.innerHTML=(isLocal&&!installedBible('nkjv')?'<details class="nkjv-own"><summary>Use your own NKJV (optional)</summary>'+importNote+key+'</details>':'')+paste;
 $('#loadNKJV').addEventListener('click',()=>{try{const text=$('#nkjvPasteText').value,ref=$('#referenceLookup').value,show=activeShow(library);const checkDraft=clone(draft);applyPastedNKJV(checkDraft,text,ref);openItemForSlides('Scripture');const scene=activeScene(show),prevRef=draft.reference,prevText=draft.passage;if(prevRef&&prevText.trim()&&prevRef!==checkDraft.reference)recordBibleHistory(draft,captureBibleSnapshot(draft));placePassageLast(draft);applyPastedNKJV(draft,text,ref);if(autoName(scene.name)||scene.name===prevRef)renameScene(show,scene.id,draft.reference);setSummaryCache(new WeakMap());setLookupId(lookupId+1);setLookupBusy(false);remember();render();toast('Pasted NKJV loaded in preview.');}catch(err){toast(err.message);}});
 $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
}
// Installed Bibles: read from the companion's data folder, so lookups need no internet. The list is read once when
// the Bible panel opens and polled only while an install is running.
let installedBibles=null,bibleInstallTimer=0;
export const installedBible=tr=>companionReady()&&!!installedBibles?.find(b=>b.id===tr&&b.installed);
// Versions that can also be looked up online when the paired companion is not reachable.
export const ONLINE_VERSIONS=new Set(['kjv','web','asv','bbe','darby','oeb-us','oycb','nkjv']);
export async function refreshInstalledBibles(){
 if(!companionReady())return;
 try{installedBibles=(await nkjvRequest('/api/bibles')).bibles;}catch{installedBibles=null;}
 paintNKJV();
 clearTimeout(bibleInstallTimer);if(installedBibles?.some(b=>b.job?.state==='running'))bibleInstallTimer=setTimeout(refreshInstalledBibles,1000);
 $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
}
export async function lookupInstalled(tr,query){
 const p=parseReference(query),params=new URLSearchParams({translation:tr,book:p.book.id,chapter:p.chapter,verse:p.verse??'',endChapter:p.endChapter,endVerse:p.endVerse??''});
 if(p.verses?.length)params.set('verses',p.verses.join(','));
 const data=await nkjvRequest('/api/bibles/passage?'+params);
 return {...data,reference:p.reference,text:data.verses.map(v=>v.text).join('\n'),translation_id:tr};
}
// Version and build of the local companion, shown in OBS & screens. A review copy (WORDLIGHT_PREVIEW=1) also says so
// in the header and window title.
export async function showAppInfo(){
 try{appInfo=await (await bgFetch('/api/health',{cache:'no-store'},10000)).json();}catch{return;}
 const build=$('#appBuild');if(build)build.textContent='Wordlight '+appInfo.version+' · build '+appInfo.build+(appInfo.preview?' · preview copy':'');
 if(appInfo.preview){document.title=APP_NAME+' (preview)';const label=$('.logo span');if(label&&!/PREVIEW/.test(label.textContent))label.textContent+=' · PREVIEW';}
}
// Version selector: pinned versions first, then the other built-in ones; the current version if it is neither.
export const BUILT_IN=[['kjv','King James Version (KJV)'],['web','World English Bible (WEB)'],['asv','American Standard Version (ASV)'],['bbe','Bible in Basic English (BBE)'],['darby','Darby Bible'],['oeb-us','Open English Bible (US)'],['oycb','Yorùbá · Open Yoruba Contemporary Bible (OYCB)'],['nkjv','New King James Version (NKJV)']];
let catalogCache=null,catalogShown=50,catalogQuery='';
export const usedVersions=new Map();
// The version being looked up: the key saved with the passage, or (older shows) the on-screen version label.
export const currentKey=()=>draft.verseRange?.translation||draft.translation.toLowerCase();
export function versionInfo(key){
 const pinned=readPinned(localStorage).find(p=>p.key===key),row=usedVersions.get(key)||catalogCache?.find(r=>r.key===key);
 if(row)return {label:row.label,name:row.name,credit:aoCredit(row)};
 if(pinned)return {label:pinned.label,name:pinned.name,credit:pinned.credit};
 // An AO version from a saved show: its label and credit are already in the show.
 return {label:draft.translation||key.slice(3),name:draft.translation||key.slice(3),credit:draft.scriptureAttribution||''};
}
export function translationOptions(current){
 const pinned=readPinned(localStorage),pinnedKeys=new Set(pinned.map(p=>p.key));
 const opt=(key,text)=>'<option value="'+e(key)+'" '+(key===current?'selected':'')+'>'+e(text)+'</option>';
 const known=BUILT_IN.some(([k])=>k===current)||pinnedKeys.has(current);
 return '<optgroup label="Pinned">'+pinned.map(p=>opt(p.key,p.name+' ('+p.label+')')).join('')+'</optgroup>'+
  (current&&!known&&isLookupKey(current)?'<optgroup label="This passage">'+opt(current,versionInfo(current).name)+'</optgroup>':'')+
  '<optgroup label="Other versions">'+BUILT_IN.filter(([k])=>!pinnedKeys.has(k)).map(([k,t])=>opt(k,t)).join('')+'</optgroup>';
}
// quiet: the list is only brought in step here, and the caller does the lookup.
export const quietChange=()=>new CustomEvent('change',{detail:{quiet:true}});
export function setTranslationSelect(key){const s=$('#lookupTranslation');if(!s)return;s.innerHTML=translationOptions(key);s.value=key;s.dispatchEvent(quietChange());}
// Versions dialog: the AO catalogue (metadata only) is fetched when the dialog first opens and kept for a day.
async function loadCatalog(){
 if(catalogCache)return catalogCache;
 try{const saved=JSON.parse(localStorage.getItem('wordlight-version-catalog')||'null');if(saved&&Date.now()-saved.at<864e5&&Array.isArray(saved.rows)){catalogCache=saved.rows;return catalogCache;}}catch{}
 const response=await fetch(AO_CATALOG_URL,{signal:AbortSignal.timeout(20000)});
 if(!response.ok)throw new Error('The version list could not be loaded ('+response.status+').');
 catalogCache=catalogRows(await readLimitedJSON(response,5e6,'The version list'));
 try{localStorage.setItem('wordlight-version-catalog',JSON.stringify({at:Date.now(),rows:catalogCache}));}catch{}
 return catalogCache;
}
export function paintVersions(){
 const list=$('#versionsList');if(!list)return;
 const rows=filterRows(catalogCache||[],catalogQuery),pinned=new Set(readPinned(localStorage).map(p=>p.key));
 list.innerHTML=rows.slice(0,catalogShown).map(r=>'<div class="version-row"><div><strong>'+e(r.name)+'</strong><span class="small-note">'+e(r.label)+' · '+e(r.language)+' · '+e(coverage(r))+' · '+(r.publicDomain?'public domain':r.licenseUrl?'<a href="'+e(r.licenseUrl)+'" target="_blank" rel="noopener">licence</a>':'licence not stated')+'</span></div><button class="button" data-action="version-use" data-key="'+e(r.key)+'">Use</button><button class="button" data-action="version-pin" data-key="'+e(r.key)+'">'+(pinned.has(r.key)?'Unpin':'Pin')+'</button></div>').join('')+
  (rows.length>catalogShown?button('Show more ('+(rows.length-catalogShown)+' more)','versions-more'):'');
 $('#versionsCount').textContent=rows.length+' of '+(catalogCache||[]).length+' versions';
}
export async function openVersions(){
 const d=$('#versionsDialog');catalogShown=50;
 d.innerHTML=dialogHead('More Bible versions','versionsTitle','versions-close')+'<p class="small-note">Open translations listed by bible.helloao.org, looked up online one chapter at a time. Pin the ones you use to keep them at the top of the Bible panel.</p>'+input('versionsSearch',catalogQuery,'placeholder="Search by name, language or abbreviation" autocomplete="off" aria-label="Search versions"')+'<p id="versionsCount" class="small-note" aria-live="polite">Loading the version list…</p><div id="versionsList" class="versions-list"></div>';
 if(!d.open)d.showModal();
 $('#versionsSearch').addEventListener('input',ev=>{catalogQuery=ev.target.value;catalogShown=50;paintVersions();});
 try{await loadCatalog();paintVersions();}catch(err){$('#versionsCount').textContent=(err.message||'The version list could not be loaded.')+' Check the internet connection.';}
}

// app.js and the other panels change these through here: only the module that declares a variable can assign it.
export function setNkjvState(value){return nkjvState=value;}
export function setInstalledBibles(value){return installedBibles=value;}
export function setCatalogShown(value){return catalogShown=value;}
export {installedBibles,catalogCache,catalogShown};
