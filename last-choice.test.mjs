// What the operator did last is what the preview holds and what Shift+Enter sends. Every kind of thing that can still be
// on its way (a passage, words being searched for, another version, a song), with a Shift+Enter waiting for it, is met by
// every newer choice, and the slow answer arrives both before and after the newer one. Four studios share the work, each
// with its own companion, browser and throwaway folder.
import {test,describe,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdir,mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {newSong,editSong} from './dist/songs.mjs';

const cwd=path.dirname(fileURLToPath(import.meta.url)),wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the studio tests. Install one or set CHROME_PATH.');
const ALT=1,CTRL=2,SHIFT=8,js=JSON.stringify;

async function startStudio(port){
 const site='http://127.0.0.1:'+port+'/',dir=await mkdtemp(path.join(tmpdir(),'wordlight-last-choice-')),data=path.join(dir,'data'),pageErrors=[],waiting=new Map();let nextId=0;
 for(const [id,name,first,verse] of [['kjv','King James Version','In the beginning was the Word','Sample verse '],['oycb','Open Yoruba Contemporary Bible','Yoruba in the beginning','Yoruba verse ']]){
  await mkdir(path.join(data,'bibles',id),{recursive:true});
  await writeFile(path.join(data,'bibles',id,'manifest.json'),js({id,abbreviation:id.toUpperCase(),name,credit:'Test',verses:22}));
  await writeFile(path.join(data,'bibles',id,'JHN.json'),js([[first,id==='kjv'?'The light shineth in darkness':'Yoruba light'],[],Array.from({length:20},(_,i)=>verse+(i+1)+'.')]));
 }
 const server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+5),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:data,WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
 const post=(url,body)=>fetch(site+url,{method:'POST',headers:{'Content-Type':'application/json'},body:js(body)});
 const ids={};for(const name of ['Slow','Other','Unread']){const saved=await (await post('api/songs/library',{song:editSong(newSong(name+' Hymn'),{meta:{artist:'Test Choir',status:name==='Unread'?'reserve':'checked'},lyrics:'[Verse 1]\n'+name+' song words'+(name==='Other'?'\n\n[Chorus]\nOther chorus words':''),arrangement:name==='Other'?'Verse 1, Chorus':'Verse 1'})})).json();ids[name.toLowerCase()]=saved.song.source.id;}
 const chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+(port+1),'--user-data-dir='+path.join(dir,'browser'),'--no-first-run','--disable-gpu','--window-size=1600,1000','--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<150&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+(port+1)+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 const socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
 socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m.result||{});waiting.delete(m.id);}if(m.method==='Page.javascriptDialogOpening')socket.send(js({id:++nextId,method:'Page.handleJavaScriptDialog',params:{accept:true}}));if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 const cdp=(method,params={})=>{const id=++nextId;socket.send(js({id,method,params}));return new Promise(resolve=>waiting.set(id,resolve));};
 const run=async expression=>{const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result?.value;};
 const seen=()=>run("({preview:document.querySelector('#preview')?.innerText.slice(0,60),toast:document.querySelector('#toast .toast-text')?.textContent,box:document.querySelector('#referenceLookup')?.value,version:document.querySelector('#lookupTranslation')?.value,held:window.held,focus:document.activeElement?.id||document.activeElement?.className})");
 const until=async(expression,what)=>{for(let i=0;i<160;i++){if(await run(expression))return;await wait(25);}throw new Error('Timed out waiting for '+what+': '+js(await seen()));};
 const key=async(name,modifiers=0,code=name)=>{
  const windowsVirtualKeyCode={Enter:13,k:75,v:86}[name];
  await cdp('Input.dispatchKeyEvent',{type:'rawKeyDown',key:name,code,modifiers,windowsVirtualKeyCode});await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,modifiers,windowsVirtualKeyCode});
 };
 // A click as the mouse makes it: the press goes to the page first, and a control takes the cursor.
 const press=(selector,times=1)=>run('(()=>{for(let n=1;n<='+times+';n++){const el=document.querySelector('+js(selector)+');if(!el)throw new Error("Nothing at "+'+js(selector)+');el.dispatchEvent(new PointerEvent("pointerdown",{bubbles:true}));el.focus();el.dispatchEvent(new MouseEvent("click",{bubbles:true,cancelable:true,detail:n}));}})()');
 const tab=async(name,ready)=>{await run("{const t=document.querySelector('[data-tab="+name+"]');if(!t.classList.contains('active'))t.click();}");await until('document.querySelector('+js(ready)+')','the '+name+' tab');};
 const type=async text=>{await tab('passage','#referenceLookup');await run("{const b=document.querySelector('#referenceLookup');b.focus();b.select();}");await cdp('Input.insertText',{text});};
 const inList=async version=>{await tab('passage','#lookupTranslation');await run("{const s=document.querySelector('#lookupTranslation');s.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));s.focus();s.value='"+version+"';s.dispatchEvent(new Event('change',{bubbles:true}));}");};
 const row=name=>".song-hit[data-song-id='"+ids[name]+"'] [data-action=song-peek],[data-action=song-peek][data-song-id='"+ids[name]+"']";
 const song=async name=>{await tab('songs','[data-action=song-peek]');await press(row(name));};
 const jump=async(text,shown=text)=>{await key('k',CTRL,'KeyK');await until("document.activeElement?.id==='paletteQuery'",'Quick jump');await cdp('Input.insertText',{text});await until("document.querySelector('#paletteDialog').innerText.includes("+js(shown)+")",shown+' in Quick jump');await wait(60);await key('Enter');};
 const shows=text=>until("document.querySelector('#preview').innerText.includes("+js(text)+")",text+' in the preview');
 const state=async()=>(await fetch(site+'api/state')).json(),onScreen=async()=>{const {live}=await state();return live.blank?'':live.slides[live.index]?.text||'';};
 const screenShows=async text=>{for(let i=0;i<160;i++){if((await onScreen()).includes(text))return;await wait(25);}throw new Error('Timed out waiting for '+text+' on screen: '+js({live:await onScreen(),...await seen()}));};
 const load=async()=>{await cdp('Page.navigate',{url:site});await until("location.pathname==='/'&&document.readyState==='complete'&&document.querySelector('[data-action=settings-open]')&&document.querySelector('.item-row')",'the studio');};
 // One show for every case: an item with John 3:15, and the open one with John 3:5-7 after John 3:1.
 await cdp('Runtime.enable');await cdp('Page.enable');await cdp('Emulation.setFocusEmulationEnabled',{enabled:true});await load();
 const look=async(reference,text)=>{await until("[...(document.querySelector('#lookupTranslation')?.options||[])].some(o=>o.value==='oycb')",'the versions');await inList('kjv');await type(reference);await key('Enter');await shows(text);};
 await tab('passage','#referenceLookup');await look('John 3:15','Sample verse 15.');await press('[data-action=item-new]');await tab('passage','#referenceLookup');
 await look('John 3:1','Sample verse 1.');await look('John 3:5-7','Sample verse 5.');await key('Enter',SHIFT);await screenShows('Sample verse 5.');
 // Saved is what counts, not a fixed wait: every case starts from this show.
 let show;const isSaved=l=>{const open=l?.shows.find(x=>x.id===l.activeShowId),item=open?.scenes.find(x=>x.id===open.activeSceneId);return open?.scenes.length===2&&(item?.draft||open.draft)?.reference==='John 3:5-7';};
 for(let i=0;i<400&&!isSaved(show);i++){show=(await state()).library;await wait(25);}
 assert.ok(isSaved(show),'the show for every case was saved');await wait(300);show=(await state()).library;
 await run("localStorage.setItem('wordlight-bible-pinned',JSON.stringify([{key:'oycb',label:'OYCB',name:'Open Yoruba Contemporary Bible'}]))");
 const storage=await run('JSON.stringify({...localStorage})');
 async function fresh(){
  await cdp('Page.navigate',{url:site+'manifest.webmanifest'});await until("location.pathname!=='/'",'the studio to close');
  // The studio's own last save may still be arriving, so this one is tried again.
  let saved;for(let i=0;i<20&&!saved?.ok;i++){if(i)await wait(50);const now=(await state()).library;saved=await post('api/state',{library:{...show,savedAt:Date.now()},baseSavedAt:now.savedAt,writeId:'case-'+Date.now()});}
  assert.equal(saved.ok,true,'the show is back as it was');
  await run('localStorage.clear();Object.entries('+storage+').filter(([k])=>!/library|show/i.test(k)).forEach(([k,v])=>localStorage.setItem(k,v))');
  await load();await tab('passage','#referenceLookup');await until("document.querySelector('#lookupTranslation')?.options.length>1&&document.querySelector('#preview').innerText.includes('Sample verse')",'the open passage');
  await inList('kjv');await press("#deck [data-slide=passage-JHN-3-5]");await run('document.activeElement.blur()');await key('Enter',SHIFT);
  // The screen may hold this verse from the case before, so the studio's own word that it was sent is what counts.
  await until("(document.querySelector('#toast.visible .toast-text')?.textContent||'').startsWith('Sent')||(document.querySelector('#toast.visible .toast-text')?.textContent||'').includes('now on screen')",'the first send');await screenShows('Sample verse 5.');await until("document.querySelector('#liveStage').innerText.includes('Sample verse 5.')",'the live copy');
  // What is asked for while window.slow is set waits for openGate, one name at a time.
  // The screen is followed on the companion's own stream, which has every change, however short.
  await run("(()=>{const real=window.fetch,gates={};window.held=0;window.slow='';window.openGate=n=>gates[n]?.open();window.fetch=async(u,o)=>{const n=window.slow,at=window.only||/\\/api\\/(bibles\\/(passage|search)|songs\\/item)/;if(n&&at.test(String(u))){gates[n]||=(()=>{let open;const gate=new Promise(r=>{open=r;});return {gate,open};})();window.held++;await gates[n].gate;if(window.broken)return new Response('{\"error\":\"No answer\"}',{status:500});}return real(u,o);};window.wentLive=['Sample verse 5.'];window.watcher=new EventSource('/api/events');return new Promise(ready=>{window.watcher.onmessage=ev=>{const live=JSON.parse(ev.data).live;if(!live)return;const t=live.slides[live.index]?.text||'';if(window.wentLive.at(-1)!==t)window.wentLive.push(t);ready();};});})()");
 }
 // The screen moved to another of its slides from somewhere else, such as the phone.
 const elsewhere=async index=>{const {live}=await state();assert.ok((await post('api/state',{live:{...live,index,updated:Date.now()},base:live.updated})).ok,'the screen was moved');};
 async function stop(){socket.close();chrome.kill();server.kill();await wait(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});}
 // The other laptop changes the item that is open here.
 const otherStudio=async()=>{const {library}=await state(),open=library.shows.find(x=>x.id===library.activeShowId),item=open.scenes.find(x=>x.id===open.activeSceneId);for(const d of [open.draft,item?.draft])if(d)d.accent='#3366aa';assert.ok((await post('api/state',{library:{...library,savedAt:Date.now()},baseSavedAt:library.savedAt,writeId:'other-'+Date.now()})).ok,'the other studio saved');};
 // Closes the studio once this song has been saved, and opens it again.
 const reopen=async name=>{for(let i=0;i<200&&!js((await state()).library).includes(name+' Hymn');i++)await wait(25);await wait(500);await load();};
 return {site,ids,cdp,run,until,key,press,tab,type,inList,song,jump,shows,onScreen,screenShows,seen,elsewhere,otherStudio,reopen,reload:load,fresh,stop,pageErrors};
}

// The screen as the companion has it.
const liveNow=async s=>(await (await fetch(s.site+'api/state')).json()).live,liveIs=async(s,is,what)=>{for(let i=0;i<160;i++){if(is(await liveNow(s)))return;await wait(25);}throw new Error('Timed out waiting for '+what);};
// A Hide stops the lookups that are out. From here on they have their answer on the way already.
const answersOnTheWay=s=>s.run("{const f=window.fetch;window.fetch=(u,o)=>f(u,/api\\/state/.test(String(u))?o:{...o,signal:undefined});}");
// What is on its way when the operator changes their mind, each with a Shift+Enter waiting for it.
const send=s=>s.key('Enter',SHIFT),held=(s,n=1)=>s.until('window.held>='+n,'the slow answer to be asked for');
const PENDING={
 'a passage':async s=>{await s.type('John 3:9');await send(s);await held(s);},
 'words being searched for':async s=>{await s.type('in the beginning');await send(s);await held(s);},
 'the verse found by its words':async s=>{await s.run('window.only=/passage/');await s.type('in the beginning');await send(s);await held(s);await s.run('window.only=null');},
 'another version':async s=>{await s.inList('oycb');await send(s);await held(s);},
 'a song':async s=>{await s.song('slow');await held(s);await s.run('document.activeElement.blur()');await send(s);},
 'the search for a song':async s=>{await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only=/songs\\?q/");await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s);await s.run('window.only=null');},
 'the verse before':async s=>{await s.press('[data-action=verse-prev]');await held(s);},
};
// The newer choices. A version chosen before stays the one new references are looked up in. preview is what it then shows, live what the choice itself sends, now whether it is there at once.
const verse=n=>'Sample verse '+n+'.',yoruba=n=>'Yoruba verse '+n+'.',card=n=>'#deck [data-slide=passage-JHN-3-'+n+']';
const CHOICES={
 'another verse picked':{go:s=>s.press(card(7)),preview:p=>p==='another version'?yoruba(7):verse(7),soon:p=>p==='another version'},
 'another verse sent':{go:s=>s.press(card(6),2),live:p=>p==='another version'?yoruba(6):verse(6),preview:p=>p==='another version'?yoruba(6):verse(6),soon:p=>p==='another version'},
 'the next slide in the preview':{go:s=>s.press('#previewNext'),preview:p=>p==='another version'?yoruba(6):verse(6),soon:p=>p==='another version'},
 // Presses of Previous and Next verse add up.
 'Next verse':{go:s=>s.press('[data-action=verse-next]'),live:p=>p==='the verse before'?'':p==='another version'?yoruba(6):verse(6),preview:p=>p==='the verse before'?verse(5):p==='another version'?yoruba(6):verse(6),soon:p=>p==='another version'},
 'another reference':{go:async s=>{await s.type('John 3:12');await s.key('Enter');},preview:p=>p==='another version'?yoruba(12):verse(12)},
 'other words':{go:async s=>{await s.type('light shineth');await s.key('Enter');},preview:p=>p==='another version'?'Yoruba light':'The light shineth in darkness'},
 'an earlier passage':{go:s=>s.tab('passage','[data-action=bible-history-open]').then(()=>s.press('[data-action=bible-history-open]')),preview:()=>verse(1)},
 'a version from the list':{go:(s,p)=>s.inList(p==='another version'?'kjv':'oycb'),preview:p=>({'a passage':yoruba(9),'words being searched for':verse(5),'the verse found by its words':'Yoruba in the beginning','another version':verse(5)})[p]||yoruba(5),sends:p=>p==='words being searched for'?'Yoruba in the beginning':''},
 'a version with Alt+V':{go:async s=>{await s.run('document.activeElement.blur()');await s.key('v',ALT,'KeyV');},preview:p=>({'a passage':yoruba(9),'words being searched for':yoruba(5),'the verse found by its words':'Yoruba in the beginning','another version':verse(5)})[p]||yoruba(5)},
 'another song':{go:s=>s.song('other'),preview:()=>'Other song words'},
 'a verse from Quick jump':{go:s=>s.jump('John 3:12'),preview:p=>p==='another version'?yoruba(12):verse(12)},
 'another item':{go:s=>s.press('.item-li:first-child [data-action=item-open]'),preview:()=>verse(15)},
 'a new text slide':{go:async s=>{await s.tab('slides','[data-action=new-text]');await s.press('[data-action=new-text]');},preview:()=>'',slide:true},
};
// Next verse is not a newer choice than a passage on its way: which passage it steps through is not known yet (see OTHERS).
const PASSAGES=['a passage','words being searched for','the verse found by its words'];
const cases=Object.keys(PENDING).flatMap(p=>Object.keys(CHOICES).map(c=>[p,c])).filter(([p,c])=>c!=='Next verse'||!PASSAGES.includes(p));
const only=process.env.WORDLIGHT_CASES?new RegExp(process.env.WORDLIGHT_CASES):null;
async function check(s,p,c,order){
 const choice=CHOICES[c],expected=choice.preview(p),sent=choice.live?.(p)||'';
 await s.fresh();await s.run("window.slow='old'");await PENDING[p](s);await wait(30);
 const there=()=>choice.slide?s.until("document.querySelector('#deck .selected[data-slide^=text-],#deck [aria-pressed=true][data-slide^=text-],#deck .active[data-slide^=text-]')",'the new slide'):s.shows(expected);
 // The next press sends what the preview shows. In a new text slide there is nothing to read yet.
 const other=choice.sends?.(p),goes=choice.slide||!other&&(expected===sent||expected===verse(5))?'':other||expected;
 const sendNext=async()=>{if(!goes)return;if(!other)await s.run('document.activeElement.blur()');await send(s);await s.screenShows(goes);};
 const old=()=>s.run("window.openGate('old')"),arrived=async()=>{await there();if(sent)await s.screenShows(sent);};
 // The answer asked for first comes last of all, after the newer choice has been sent, or before the newer one is there.
 if(order==='late'&&!choice.soon?.(p)){await s.run("window.slow=''");await choice.go(s,p);await arrived();await sendNext();await old();}
 else{
  await s.run("window.slow='new'");await choice.go(s,p);await old();await wait(60);await s.run("window.openGate('new');window.slow=''");await arrived();
  await wait(160);await there();await sendNext();
 }
 await went(s,...[sent,goes].filter(Boolean));
 // And the preview still holds the newer choice, now that everything has arrived.
 if(goes)assert.ok((await s.run("document.querySelector('#preview').innerText")).includes(goes),js(await s.seen()));else await there();
}

const slow=(s,name='old')=>s.run("window.slow="+js(name)),release=s=>s.run("window.slow='';window.openGate('old')");
const says=(s,text)=>s.until("(document.querySelector('#toast.visible .toast-text')?.textContent||'').includes("+js(text)+")",'the message “'+text+'”');
const told=s=>s.run("window.told=[];new MutationObserver(()=>{const t=document.querySelector('#toast .toast-text')?.textContent;if(t&&window.told.at(-1)!==t)window.told.push(t);}).observe(document.querySelector('#toast'),{childList:true,subtree:true,characterData:true})");
const boxHas=s=>s.run("document.querySelector('#referenceLookup').value"),intoBox=s=>s.run("document.querySelector('#referenceLookup').focus()"),leave=s=>s.run('document.activeElement.blur()');
const went=async(s,...texts)=>{await s.until('window.wentLive.length>'+texts.length,'the screen to have changed').catch(()=>{});await wait(160);assert.deepEqual(await s.run('window.wentLive'),[verse(5),...texts],js(await s.seen()));};
const failing="window.keepFetch=window.fetch;window.fetch=async(u,o)=>String(u).includes('/api/bibles/passage')?new Response('{\"error\":\"No answer\"}',{status:500}):window.keepFetch(u,o)";
// What the table above does not hold.
const OTHERS={
 'the verse picked stays the one that goes, sent from the Bible box while another version of it loads':async s=>{
  await s.press(card(7));await slow(s);await s.inList('oycb');await held(s);await intoBox(s);await send(s);await release(s);await s.screenShows(yoruba(7));await went(s,yoruba(7));
 },
 'typing drops words being searched for, before and after they are found, and leaves a reference being looked up alone':async s=>{
  for(const only of ['null','/passage/']){
   await s.fresh();await slow(s);await s.run('window.only='+only);await s.type('in the beginning');await send(s);await held(s);await s.type('John 3:1');
   await release(s);await says(s,'Nothing was sent');await went(s);assert.equal(await boxHas(s),'John 3:1');
  }
  await s.fresh();await slow(s);await s.type('John 3:9');await send(s);await held(s);await s.type('John 3:1');await release(s);await s.screenShows(verse(9));await went(s,verse(9));assert.equal(await boxHas(s),'John 3:1');
 },
 'a version that could not be loaded for a typed reference is forgotten once a verse is picked':async s=>{
  for(const again of [()=>s.inList('oycb'),async()=>{await leave(s);await s.key('v',ALT,'KeyV');}]){
   await s.fresh();await slow(s);await s.type('John 3:9');await s.key('Enter');await held(s);await s.run(failing);await s.inList('oycb');await says(s,'could not be loaded');await s.run('window.fetch=window.keepFetch');await release(s);
   await s.press(card(6));await s.inList('kjv');await again();await s.shows(yoruba(6));await send(s);await s.screenShows(yoruba(6));await went(s,yoruba(6));
  }
 },
 'a pasted passage with a song in the preview: the version is for the box, and that is what goes':async s=>{
  await s.run("document.querySelector('#bibleOptions').open=true;{const t=document.querySelector('#passageText');t.value='Pasted words';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.shows('Pasted words');
  await s.song('other');await s.shows('Other song words');await s.tab('passage','#lookupTranslation');await s.run("document.querySelector('#lookupTranslation').focus()");await s.key('v',ALT,'KeyV');await says(s,'Next lookup');
  await send(s);await s.screenShows(yoruba(5));await went(s,yoruba(5));
 },
 'the open passage chosen again in the list of passages sets typed text aside':async s=>{
  const chip="[data-action=bible-history-open]";await s.press(chip);await s.shows(verse(1));await s.press(chip+':not(.active)');await s.shows(verse(5));
  await s.type('John 3:9');await s.press(chip+'.active');await s.inList('oycb');await s.shows(yoruba(5));await send(s);await s.screenShows(yoruba(5));await went(s,yoruba(5));
 },
 'what is typed stays in the box when Next verse goes on, inside the passage and past it':async s=>{
  await s.type('John 3:9');for(const n of [6,7,8]){await s.press('[data-action=verse-next]');await s.screenShows(verse(n));assert.equal(await boxHas(s),'John 3:9');}
  await intoBox(s);await send(s);await s.screenShows(verse(9));await went(s,verse(6),verse(7),verse(8),verse(9));
 },
 'after a version is changed twice, Shift+Enter is about the last one, not the row under the cursor':async s=>{
  await s.press(card(6));await slow(s);await s.key('v',ALT,'KeyV');await held(s);await send(s);await s.key('v',ALT|SHIFT,'KeyV');await s.key('v',ALT,'KeyV');await release(s);await s.shows(yoruba(6));
  await send(s);await s.screenShows(yoruba(6));await went(s,yoruba(6));
 },
 'a reference typed while a send waits for a version is the next one, and that send still goes':async s=>{
  for(const ask of [async()=>{await leave(s);await s.key('v',ALT,'KeyV');},()=>s.inList('oycb')]){
   await s.fresh();await slow(s);await ask();await held(s);await send(s);await s.type('John 3:12');await release(s);await s.screenShows(yoruba(5));assert.equal(await boxHas(s),'John 3:12');
   await s.inList('kjv');await says(s,'Next lookup · John 3:12 · KJV');await send(s);await s.screenShows(verse(12));await went(s,yoruba(5),verse(12));
  }
 },
 'a send dropped by another change of version leaves the next press to that one, with the cursor on a row':async s=>{
  await s.press(card(6));await s.run("document.querySelector('[data-action=item-open].active,.item-li:nth-child(2) [data-action=item-open]').focus()");await slow(s);
  await s.key('v',ALT,'KeyV');await held(s);await send(s);await s.key('v',ALT|SHIFT,'KeyV');await release(s);await says(s,'Nothing was sent');await send(s);await s.screenShows(verse(6));await went(s,verse(6));
 },
 'Shift+Enter on another verse found by its words sends that one, and twice on the same one sends it once':async s=>{
  const row=n=>"[data-action=verse-result][data-result-index='"+n+"']",at=n=>s.run("document.querySelector(\""+row(n)+"\").focus()"),words=n=>s.run("document.querySelector(\""+row(n)+"\").innerText.match(/Sample verse \\d+\\./)[0]");
  const find=async()=>{await s.fresh();await s.type('sample verse');await s.key('Enter');await s.until("document.querySelectorAll('[data-action=verse-result]').length>3&&!document.querySelector('#lookupButton').disabled",'the verses');await wait(100);await slow(s);};
  await find();const second=await words(1),third=await words(2);await at(1);await send(s);await held(s);await slow(s,'');await at(2);await send(s);await s.screenShows(third);await release(s);await went(s,third);
  await find();await at(1);await send(s);await held(s);await slow(s,'new');await at(2);await send(s);await release(s);await wait(100);await s.run("window.openGate('new')");await s.screenShows(third);await went(s,third);
  await find();await at(1);await send(s);await held(s);await send(s);await release(s);await s.screenShows(second);await went(s,second);assert.equal(await s.run('window.held'),1);
 },
 'Previous or Next verse pressed after a slow step was dropped is a step of its own':async s=>{
  for(const [action,text] of [['verse-next',verse(6)],['verse-prev',verse(4)]]){
   await s.fresh();await slow(s);await s.press('[data-action=verse-prev]');await held(s);await s.press(card(7));await slow(s,'');await s.press('[data-action='+action+']');await s.screenShows(text);await release(s);await went(s,text);
  }
 },
 'a line from Quick capture stays when a verse asked for earlier arrives':async s=>{
  await slow(s);await s.type('John 3:9');await send(s);await held(s);await slow(s,'');await s.tab('songs','#captureTool');await s.run("document.querySelector('#captureTool').open=true;document.querySelector('#captureLine').focus()");
  await s.cdp('Input.insertText',{text:'Captured line'});await s.key('Enter');await s.screenShows('Captured line');await release(s);await went(s,'Captured line');await s.shows('Captured line');
 },
 'Shift+Enter while words are being searched for waits for them, and never sends the verse before':async s=>{
  await s.press(card(6));await slow(s);await s.type('in the beginning');await s.key('Enter');await held(s);await leave(s);await send(s);await says(s,'Still finding');await release(s);await s.shows('In the beginning was the Word');await went(s);
 },
 'a song marked Check first is not sent before its words are there to read':async s=>{
  await slow(s);await s.song('unread');await held(s);await leave(s);await send(s);await release(s);await says(s,'Check words first');await s.shows('Unread song words');await went(s);
  await send(s);await s.screenShows('Unread song words');await went(s,'Unread song words');
 },
 'closing the list of verses found keeps the one picked from it':async s=>{
  await s.type('sample verse');await s.key('Enter');await s.until("document.querySelectorAll('[data-action=verse-result]').length>3&&!document.querySelector('#lookupButton').disabled",'the verses');await wait(100);
  const text=await s.run("document.querySelector('[data-result-index=\"2\"]').innerText.match(/Sample verse \\d+\\./)[0]");await slow(s);await s.press("[data-action=verse-result][data-result-index='2']");await held(s);await s.press('[data-action=verse-results-close]');
  await release(s);await s.shows(text);await went(s);
 },
 'a song search typed on while its song was to be sent or added says that it was not':async s=>{
  for(const only of ['/songs\\?q/','null'])for(const [mod,text] of [[SHIFT,'Nothing was sent']].concat(only==='null'?[]:[[CTRL,'was not added']])){
   await s.fresh();await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus()");await slow(s);await s.run('window.only='+only);
   await s.cdp('Input.insertText',{text:'slow'});if(only==='null')await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await s.key('Enter',mod);await held(s);await slow(s,'');await s.cdp('Input.insertText',{text:' hymn'});
   await release(s);await says(s,text);await went(s);
  }
 },
 'Next verse and Quick capture are about the open item while a song is being looked at':async s=>{
  const look=async()=>{await s.song('other');await s.shows('Other song words');};
  await look();await s.press('[data-action=verse-next]');await s.screenShows(verse(6));await s.shows(verse(6));await went(s,verse(6));
  await s.press(card(7),2);await s.screenShows(verse(7));await went(s,verse(6),verse(7));await look();await s.press('[data-action=verse-next]');await s.screenShows(verse(8));await went(s,verse(6),verse(7),verse(8));
  await look();await s.run("document.querySelector('#captureTool').open=true;document.querySelector('#captureLine').focus()");await s.cdp('Input.insertText',{text:'Captured line'});await s.key('Enter');
  await s.screenShows('Captured line');await went(s,verse(6),verse(7),verse(8),'Captured line');await s.shows('Captured line');
 },
 'Shift+Enter on the card of the verse picked waits for the other version, and sends nothing if that fails':async s=>{
  await slow(s);await s.inList('oycb');await held(s);await s.press(card(7));await send(s);await wait(60);await went(s);await release(s);await s.screenShows(yoruba(7));await went(s,yoruba(7));
  await s.fresh();await slow(s);await s.inList('oycb');await held(s);await s.press(card(7));await send(s);await s.run('window.broken=true');await release(s);await says(s,'could not be loaded');await went(s);
 },
 'Previous and Next verse work again once a version still loading is given up':async s=>{
  const ready=()=>s.until("[...document.querySelectorAll('[data-action=verse-next],[data-action=verse-prev]')].every(b=>!b.disabled)&&!document.querySelector('#panelVerseNav').innerText.includes('Loading')",'the verse buttons');
  for(const giveUp of [()=>s.inList('kjv'),()=>s.key('v',ALT|SHIFT,'KeyV'),async()=>{await s.type('John 3:12');await s.inList('kjv');}]){
   await s.fresh();await slow(s);await s.inList('oycb');await held(s);await giveUp();await ready();await slow(s,'');await s.press('[data-action=verse-next]');await s.screenShows(verse(6));await release(s);await went(s,verse(6));
  }
 },
 'after Quick jump has sent something, Shift+Enter is about the cursor again':async s=>{
  await s.jump('Other','Other Hymn');await s.shows('Other song words');await s.key('k',CTRL,'KeyK');await s.until("document.activeElement?.id==='paletteQuery'",'Quick jump');await wait(60);await send(s);await s.screenShows(verse(15));await went(s,verse(15));
  await s.run("document.querySelector('.item-li:nth-child(2) [data-action=item-open]').focus()");await send(s);await s.screenShows(verse(5));await went(s,verse(15),verse(5));
 },
 'words sent from the Bible box find their own verse with another tab open by then, in the version chosen':async s=>{
  for(const [version,text] of [['kjv','In the beginning was the Word'],['oycb','Yoruba in the beginning']]){
   await s.fresh();await s.press(card(6));await slow(s);await s.type('in the beginning');if(version==='oycb')await s.inList('oycb');await s.run("document.querySelector('#referenceLookup').focus()");await send(s);await held(s);
   await s.tab('songs','#songQuery');await release(s);await s.screenShows(text);await went(s,text);
  }
 },
 'Shift+Enter twice while a version, a song or a Quick jump song loads sends once and ends on the right message':async s=>{
  for(const [ask,text] of [[()=>s.inList('oycb').then(()=>leave(s)),yoruba(5)],[()=>s.song('other').then(()=>leave(s)),'Other song words'],[()=>s.jump('Other','Other Hymn'),'Other song words']]){
   await s.fresh();await slow(s);await ask();await held(s);await send(s);await send(s);await says(s,'Still loading');await release(s);await s.screenShows(text);await says(s,'Sent');await went(s,text);assert.match((await s.seen()).toast,/^Sent/);
  }
 },
 'a send that was dropped does not speak over the slide that went instead':async s=>{
  await slow(s);await s.inList('oycb');await send(s);await held(s);await slow(s,'');await s.song('other');await s.shows('Other song words');await leave(s);await send(s);await s.screenShows('Other song words');await says(s,'Sent');
  await release(s);await went(s,'Other song words');assert.doesNotMatch((await s.seen()).toast,/Nothing was sent/);
 },
 'a song being added does not take the preview from a verse picked meanwhile':async s=>{
  await s.tab('songs','#songQuery');await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');
  await slow(s);await s.key('Enter',CTRL);await held(s);await s.press(card(7));await release(s);await says(s,'was not added');await s.shows(verse(7));await leave(s);await send(s);await s.screenShows(verse(7));await went(s,verse(7));
 },
 'opening the split song view does not drop a verse on its way':async s=>{
  await slow(s);await s.type('John 3:9');await s.key('Enter');await held(s);await s.tab('songs','[data-view=split]');await s.press('[data-view=split]');await release(s);await s.shows(verse(9));
 },
 'a song send stays dropped when the search is typed back to what it was':async s=>{
  for(const mod of [SHIFT,CTRL]){
   await s.fresh();await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');
   await slow(s);await s.key('Enter',mod);await held(s);await slow(s,'');await s.cdp('Input.insertText',{text:'x'});await wait(150);
   await s.run("{const q=document.querySelector('#songQuery');q.value='slow';q.dispatchEvent(new Event('input',{bubbles:true}));}");await wait(150);
   await release(s);await says(s,mod===SHIFT?'Nothing was sent':'added as its own item');await went(s);await s.shows(mod===SHIFT?verse(5):'Slow song words');
  }
 },
 'Send and Shift+Enter wait for a verse asked for since, whatever the preview still holds':async s=>{
  const before={'a song':async()=>{await s.song('other');await s.shows('Other song words');},'a text slide':async()=>{await s.tab('slides','[data-action=new-text]');await s.press('[data-action=new-text]');await s.tab('slides','#textBody');await s.run("{const t=document.querySelector('#textBody');t.value='Notice words';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.shows('Notice words');}};
  for(const look of Object.values(before))for(const [words,text] of [['in the beginning','In the beginning was the Word'],['John 3:9',verse(9)]])for(const press of [()=>s.press('[data-action=send]'),async()=>{await leave(s);await send(s);}]){
   await s.fresh();await look();await slow(s);await s.type(words);await s.key('Enter');await held(s);await press();await says(s,'Still finding');await release(s);await s.shows(text);await went(s);
   await press();await s.screenShows(text);await went(s,text);
  }
 },
 'Shift+Enter again while the first of several verses found loads does not send it unread':async s=>{
  await s.run('window.only=/passage/');await slow(s);await s.type('sample verse');await send(s);await held(s);await s.until("document.querySelectorAll('[data-action=verse-result]').length>3",'the verses');
  await send(s);await says(s,'Still finding');await release(s);await says(s,'have these exact words');await went(s);
  await s.fresh();await s.run('window.only=/passage/');await slow(s);await s.type('in the beginning');await send(s);await held(s);await send(s);await release(s);await s.screenShows('In the beginning was the Word');await went(s,'In the beginning was the Word');
 },
 'Send while a song is being searched for or added waits for it, and never sends the verse before':async s=>{
  for(const press of [()=>s.press('[data-action=send]'),async()=>{await leave(s);await send(s);}])for(const only of ['/songs\\?q/','null']){
   const adding=only==='null';await s.fresh();await s.press(card(6));await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only="+only);
   if(!adding)await slow(s);await s.cdp('Input.insertText',{text:'slow'});if(adding){await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await slow(s);}
   await s.key('Enter',adding?CTRL:0);await held(s);await press();await says(s,'Still finding that song');await release(s);await s.shows('Slow song words');await went(s);
   await press();await s.screenShows('Slow song words');await went(s,'Slow song words');
  }
 },
 'a song search given up, or that found nothing, leaves Send as it was':async s=>{
  const find=async text=>{await s.fresh();await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text});await s.key('Enter');await held(s);};
  await find('slow');await s.press(card(6));await s.press('[data-action=send]');await s.screenShows(verse(6));await release(s);await went(s,verse(6));
  await find('slow');await s.cdp('Input.insertText',{text:' hy'});await s.press(card(6));await s.press('[data-action=send]');await s.screenShows(verse(6));await release(s);await went(s,verse(6));
  await find('zzqq');await release(s);await wait(400);await s.press('[data-action=preview-next]');await s.press('[data-action=send]');await s.screenShows(verse(6));await went(s,verse(6));
 },
 'Previous and Next verse wait for a passage on its way, so neither is lost':async s=>{
  for(const p of PASSAGES)for(const way of ['next','prev']){
   const text=p==='a passage'?verse(9):'In the beginning was the Word';await s.fresh();await slow(s);await PENDING[p](s);await slow(s);await s.press('[data-action=verse-'+way+']');await says(s,'Still finding that passage');await release(s);await s.screenShows(text);await went(s,text);
  }
  await s.fresh();await slow(s);await s.type('John 3:12');await s.key('Enter');await held(s);await s.press('[data-action=verse-next]');await release(s);await s.shows(verse(12));await went(s);
  await s.press('[data-action=verse-next]');await s.screenShows(verse(13));await went(s,verse(13));
 },
 'Shift+Enter in an empty song box sends the preview, also before the songs are listed':async s=>{
  await s.press(card(7));await slow(s);await s.run("window.only=/songs\\?q/");await s.tab('songs','#songQuery');await s.run("document.querySelector('#songQuery').focus()");await send(s);await s.screenShows(verse(7));await release(s);await went(s,verse(7));
  await s.fresh();await s.press(card(7));await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'zzqq'});await s.until("!document.querySelector('.song-hit')",'no songs');
  await slow(s);await s.run("window.only=/songs\\?q/;document.querySelector('#songClear').click()");await send(s);await s.screenShows(verse(7));await release(s);await went(s,verse(7));
 },
 'Send while Next verse waits for a version, or for its verse, leaves it to that step':async s=>{
  for(const step of [async()=>{await s.inList('oycb');await held(s);await s.press('[data-action=verse-next]');},async()=>{await s.press(card(7),2);await s.screenShows(verse(7));await slow(s);await s.press('[data-action=verse-next]');await held(s);}])for(const press of [()=>s.press('[data-action=send]'),async()=>{await leave(s);await send(s);}]){
   await s.fresh();if(String(step).includes('oycb'))await slow(s);await step();const first=String(step).includes('oycb')?[]:[verse(7)],text=first.length?verse(8):yoruba(6);await press();await says(s,'Still loading');await release(s);await s.screenShows(text);await went(s,...first,text);assert.match((await s.seen()).toast,/^Sent/);
  }
 },
 'a double-click on a song says so when something else was chosen before it came':async s=>{
  await slow(s);await s.song('slow');await s.song('slow');await held(s);await s.press(card(7));await release(s);await says(s,'Nothing was sent');await went(s);await s.shows(verse(7));
 },
 'pressed twice while a song marked Check first loads, it does not promise to go':async s=>{
  for(const ask of [()=>s.song('unread').then(()=>leave(s)),()=>s.jump('Unread','Unread Hymn')]){
   await s.fresh();await slow(s);await ask();await held(s);await send(s);await send(s);await says(s,'words have to be checked');await release(s);await says(s,'Check words first');await went(s);
  }
 },
 'pressed twice in the song box or on a verse card, it goes once and nothing says that it did not':async s=>{
  const box=async(only,mod=SHIFT)=>{await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only="+only);if(only!=='null')await slow(s);await s.cdp('Input.insertText',{text:'slow'});if(only==='null'){await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await slow(s);}for(const n of [1,2]){await s.key('Enter',mod);await held(s);}};
  for(const [ask,text,said='Still loading'] of [[()=>box('/songs\\?q/'),'Slow song words','Still finding that song'],[()=>box('null'),'Slow song words'],[async()=>{await s.inList('oycb');await held(s);await s.press(card(7));await send(s);await send(s);},yoruba(7)]]){
   await s.fresh();await told(s);if(text===yoruba(7))await slow(s);await ask();await says(s,said);await release(s);await s.screenShows(text);await went(s,text);assert.doesNotMatch((await s.run('window.told')).join(),/Nothing was sent|just changed/);
  }
  await s.fresh();await told(s);await box('null',CTRL);await says(s,'Still loading');await release(s);await s.shows('Slow song words');await went(s);assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);assert.doesNotMatch((await s.run('window.told')).join(),/was not added/);
 },
 'Next verse pressed again while the first is on its way to the screen goes on from it':async s=>{
  for(const [more,texts] of [[['next'],[verse(6),verse(7)]],[['next','next'],[verse(6),verse(8)]],[['prev'],[verse(6),verse(5)]]]){
   await s.fresh();await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=verse-next]');await held(s);for(const way of more)await s.press('[data-action=verse-'+way+']');await release(s);
   await s.shows(texts[1]);await s.screenShows(texts[1]);await went(s,...texts);assert.match((await s.seen()).toast,/^Sent/);
  }
  await s.fresh();await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=verse-next]');await held(s);await s.press('[data-action=verse-next]');await s.press(card(5));await release(s);await s.screenShows(verse(6));await went(s,verse(6));await s.shows(verse(5));
 },
 'Enter again, or Look up, while words in several verses are searched for does not make the first one the choice':async s=>{
  for(const again of [()=>s.key('Enter'),()=>s.press('#lookupButton:not([disabled])').catch(()=>{})]){
   await s.fresh();await s.run('window.only=/passage/');await slow(s);await s.type('sample verse');await s.key('Enter');await held(s);await s.until("document.querySelectorAll('[data-action=verse-result]').length>3",'the verses');
   await again();await intoBox(s);await send(s);await says(s,'Still finding');await release(s);await s.shows(verse(1));await went(s);
  }
 },
 'the passage in the Bible box, sent from there, goes before a song still being searched for':async s=>{
  await s.press(card(7));await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text:'slow'});await s.key('Enter');await held(s);
  await s.tab('passage','#referenceLookup');await intoBox(s);await send(s);await s.screenShows(verse(7));await release(s);await went(s,verse(7));await s.shows(verse(7));
 },
 'Next verse under LIVE, pressed again while the first is on its way, goes on from it in another version and past the passage':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]'),hold=()=>s.run("window.only=/api\\/state/;window.slow='write'");
  await slow(s);await s.inList('oycb');await held(s);await next();await hold();await s.run("window.openGate('old')");await s.shows(yoruba(6));await held(s,2);await slow(s,'');await next();await s.run("window.openGate('write')");
  await s.screenShows(yoruba(7));await wait(160);assert.deepEqual((await s.run('window.wentLive')).filter(t=>t!==yoruba(6)),[verse(5),yoruba(7)]);await s.shows(yoruba(7));
  for(const gate of ['',null]){
   await s.fresh();await s.press(card(7),2);await s.screenShows(verse(7));await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 7.')",'the live copy');await hold();await next();await s.shows(verse(8));await held(s);if(gate==='')await slow(s,'');await next();await slow(s,'');await s.run("window.openGate('write')");
   await s.screenShows(verse(9));await s.shows(verse(9));
  }
 },
 'the first of several verses found stays unread in another version, and when it could not be loaded':async s=>{
  const find=async()=>{await s.fresh();await s.run('window.only=/passage/');await slow(s);await s.type('sample verse');await send(s);await held(s);await s.until("document.querySelectorAll('[data-action=verse-result]').length>3",'the verses');};
  for(const [version,then] of [[()=>s.key('v',ALT,'KeyV'),()=>{}],[()=>s.key('v',ALT,'KeyV'),()=>leave(s)],[()=>s.inList('oycb'),()=>{}],[()=>s.inList('oycb'),()=>intoBox(s)]]){
   await find();await version();await then();await send(s);await says(s,'Still finding');await release(s);await s.shows(yoruba(1));await went(s);await send(s);await s.screenShows(yoruba(1));await went(s,yoruba(1));
  }
  await find();await s.run('window.broken=true');await release(s);await says(s,'No answer');await s.run('window.broken=false');await intoBox(s);await send(s);await s.shows(verse(1));await went(s);await send(s);await s.screenShows(verse(1));await went(s,verse(1));
 },
 'a send that is refused leaves the reference typed since as the next one':async s=>{
  for(const press of [()=>s.press('[data-action=send]'),async()=>{await leave(s);await send(s);}]){
   await s.fresh();await slow(s);await s.type('John 3:9');await s.key('Enter');await held(s);await s.type('John 3:12');await press();await says(s,'Still finding');await release(s);await s.shows(verse(9));assert.equal(await boxHas(s),'John 3:12');
   await s.inList('oycb');await says(s,'Next lookup · John 3:12');await send(s);await s.screenShows(yoruba(12));await went(s,yoruba(12));
  }
 },
 'pressed twice in the song box before the song is found, it does not promise that a song to check goes':async s=>{
  await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text:'unread'});await send(s);await held(s);await told(s);await send(s);await says(s,'Still finding that song');
  await release(s);await says(s,'Check words first');await went(s);assert.doesNotMatch((await s.run('window.told')).join(),/goes on screen/);
 },
 'Add passage as new item while words in several verses are searched for waits for the first one to be read':async s=>{
  await s.run('window.only=/passage/');await slow(s);await s.type('sample verse');await send(s);await held(s);await s.until("document.querySelectorAll('[data-action=verse-result]').length>3",'the verses');
  await s.press('[data-action=keep-passage]');await says(s,'Still finding');await release(s);await says(s,'have these exact words');await went(s);assert.equal(await s.run("document.querySelectorAll('.item-row').length"),2);
 },
 'songs from a setlist do not take the preview from a verse chosen meanwhile, and stay in the list':async s=>{
  const add=async()=>{await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true;{const t=document.querySelector('#setlistText');t.value='Slow Hymn\\nOther Hymn';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.press('[data-action=song-setlist-find]');await s.until("document.querySelectorAll('.setlist-row select').length===2",'both songs');};
  await add();await slow(s);await s.press('[data-action=song-setlist-add]');await held(s);await s.press('[data-action=send]');await says(s,'Still finding that song');await slow(s,'');await s.type('John 3:9');await s.key('Enter');await s.shows(verse(9));await release(s);await says(s,'were not added');
  await s.press('[data-action=send]');await s.screenShows(verse(9));await went(s,verse(9));
  await s.tab('songs','[data-action=song-setlist-add]');await s.press('[data-action=song-setlist-add]');await says(s,'2 songs added');assert.equal(await s.run("document.querySelectorAll('.item-row').length"),4);await went(s,verse(9));
 },
 'a song being added with its button is still waited for after typing in the song box':async s=>{
  await s.press(card(6));await s.tab('songs','[data-action=song-keep]');await slow(s);await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]",2);await held(s);await says(s,'It is added as soon as it is here');
  await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'s'});await s.press('[data-action=send]');await says(s,'Still finding that song');await release(s);await s.shows('Slow song words');await went(s);assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);
 },
 'a song sent from the song box or with its own button, then sent again while it loads, goes once with the right message':async s=>{
  const own="[data-action=song-send][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-send]";
  for(const twice of [async()=>{await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await slow(s);await send(s);await held(s);await s.press('[data-action=send]');},async()=>{await slow(s);await s.press(own);await held(s);await s.press(own);}]){
   await s.fresh();await s.tab('songs','[data-action=song-peek]');await told(s);await twice();await says(s,'Still loading');await release(s);await s.screenShows('Slow song words');await wait(150);await went(s,'Slow song words');const all=await s.run('window.told');assert.match(all.at(-1),/^Sent/);assert.doesNotMatch(all.join(),/Nothing was sent|just changed/);
  }
 },
 'Shift+Enter in the list of versions while Next verse goes on from a notice leaves it to that step':async s=>{
  await s.tab('slides','[data-action=new-text]');await s.press('[data-action=new-text]');await s.tab('slides','#textBody');await s.run("{const t=document.querySelector('#textBody');t.value='Notice words';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.shows('Notice words');await s.press('[data-action=send]');await s.screenShows('Notice words');
  await s.tab('passage','#lookupTranslation');await slow(s);await s.press('#panelVerseNav [data-action=verse-next]');await held(s);await s.run("document.querySelector('#lookupTranslation').focus()");await send(s);await says(s,'Still loading');await release(s);await s.until("!window.wentLive.at(-1).includes('Notice')",'the verse on screen');await wait(160);
  const ups=await s.run('window.wentLive');assert.equal(ups.length,3,js(ups));assert.notEqual(ups[2],verse(5));await s.shows(ups[2]);
 },
 'Shift+Enter twice on a song in the results sends it once, and another section of it is a choice of its own':async s=>{
  await s.tab('songs','[data-action=song-peek]');await told(s);await slow(s);await s.run("document.querySelector("+js(".song-hit[data-song-id='"+s.ids.slow+"'] [data-action=song-peek],[data-action=song-peek][data-song-id='"+s.ids.slow+"']")+").focus()");await send(s);await held(s);await send(s);await says(s,'Still loading');
  await release(s);await s.screenShows('Slow song words');await wait(150);await went(s,'Slow song words');assert.doesNotMatch((await s.run('window.told')).join(),/Nothing was sent|just changed/);
 },
 'a second Next verse given up while it loads says so, and one that was sent does not':async s=>{
  await s.press(card(6),2);await s.screenShows(verse(6));await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the live copy');
  await s.run("window.only=/api\\/state/");await slow(s,'write');await s.press('[data-action=verse-next]');await held(s);await s.press('[data-action=verse-next]');await s.run('window.only=/passage/');await slow(s);await s.run("window.openGate('write')");await s.screenShows(verse(7));await held(s,2);
  await s.press(card(5));await release(s);await says(s,'Nothing was sent');await wait(160);await s.screenShows(verse(7));await s.shows(verse(5));
  await s.fresh();await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=verse-next]');await held(s);await told(s);await s.press(card(7));await release(s);await s.screenShows(verse(6));await wait(160);assert.doesNotMatch((await s.run('window.told')).join(),/Nothing was sent/);
 },
 'typing in the song box after Send says that the search was changed, not that the song did not open':async s=>{
  for(const open of [async()=>{await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await slow(s);await s.key('Enter');await held(s);},async()=>{await slow(s);await s.jump('Slow','Slow Hymn');await held(s);}]){
   await s.fresh();await open();await s.run('document.activeElement.blur()');await send(s);await s.run("document.querySelector('#songQuery').focus()");await s.cdp('Input.insertText',{text:'x'});await release(s);await says(s,'the song search was changed');await went(s);
  }
 },
 'a song marked in an empty song box stops counting once something else is chosen':async s=>{
  const mark=[async()=>{await s.song('other');await s.shows('Other song words');},async()=>{await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.key('ArrowDown');}];
  for(const go of mark)for(const newer of [async()=>{await s.type('John 3:9');await s.key('Enter');},()=>s.jump('John 3:9')]){
   await s.fresh();await go();await newer();await s.shows(verse(9));await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.key('Enter');await wait(80);await s.shows(verse(9));
   await send(s);await s.screenShows(verse(9));await went(s,verse(9));
  }
  await s.fresh();await mark[1]();await s.key('ArrowDown');await send(s);await s.screenShows('song words');assert.match(await s.onScreen(),/song words/);
 },
 'a song given up by typing on in the song box leaves Send with what the preview holds':async s=>{
  await s.press(card(6));await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');
  await slow(s);await s.key('Enter');await held(s);await s.cdp('Input.insertText',{text:'x'});await s.press('[data-action=send]');await s.screenShows(verse(6));await release(s);await went(s,verse(6));await s.shows(verse(6));
 },
 'Next verse pressed while something else is on its way to the screen goes on from that, and a song stays up':async s=>{
  for(const [first,texts] of [[async()=>{await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'other'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await s.key('Enter');await s.shows('Other song words');await wait(150);},['Other song words']],[()=>s.press(card(6)),[verse(6),verse(7)]]]){
   await s.fresh();await told(s);await first();await s.run("window.only=/api\\/state/");await slow(s);await leave(s);await send(s);await held(s);await s.press('#verseNav [data-action=verse-next]');await wait(150);await release(s);
   await s.screenShows(texts.at(-1));await wait(400);await went(s,...texts);assert.doesNotMatch((await s.run('window.told')).join(),/just changed|Nothing was sent/);assert.match((await s.seen()).toast,texts[1]?/^Sent/:/The verse was not sent/);
  }
 },
 'Next verse under LIVE steps the screen while a passage for the preview loads, and waits for one that is being sent':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]');
  for(const words of ['John 3:12','light shineth']){
   await s.fresh();await slow(s);await s.type(words);await s.key('Enter');await held(s);await next();await s.until('window.wentLive.at(-1)==='+js(verse(6)),'verse 6 on screen');await next();await s.until('window.wentLive.at(-1)==='+js(verse(7)),'verse 7 on screen');await release(s);await s.shows(words==='John 3:12'?verse(12):'The light shineth');await went(s,verse(6),verse(7));
  }
  await s.fresh();await slow(s);await s.type('John 3:12');await send(s);await held(s);await next();await says(s,'Still finding that passage');await release(s);await s.screenShows(verse(12));await went(s,verse(12));
  await s.fresh();await s.type('sample verse');await s.key('Enter');await s.until("document.querySelectorAll('[data-action=verse-result]').length>3&&!document.querySelector('#lookupButton').disabled",'the verses');await wait(100);const row="[data-action=verse-result][data-result-index='2']",text=await s.run('document.querySelector('+js(row)+').innerText.match(/Sample verse \\d+\\./)[0]');
  await slow(s);await s.run('document.querySelector('+js(row)+').focus()');await send(s);await held(s);await next();await says(s,'Still finding that passage');await release(s);await s.screenShows(text);await went(s,text);
 },
 'songs added one after another are all added, in that order, and a verse chosen meanwhile drops them':async s=>{
  const keep=name=>s.press("[data-action=song-keep][data-song-id='"+s.ids[name]+"'],[data-song-id='"+s.ids[name]+"'] [data-action=song-keep]"),rows=()=>s.run("document.querySelectorAll('.item-row').length"),names=()=>s.run("[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other|Unread/)?.[0]).filter(Boolean).join()");
  const keys=async()=>{await s.press('#songQuery');for(const n of [1,2]){await s.key('ArrowDown');await s.key('Enter',CTRL);await held(s,n);}};
  for(const add of [async()=>{await keep('slow');await held(s);await keep('other');await held(s,2);await keep('slow');await says(s,'It is added as soon as it is here');},keys]){
   await s.fresh();await s.tab('songs','[data-action=song-keep]');await told(s);await slow(s);await add();await s.press('[data-action=send]');await says(s,'Still finding that song');await release(s);await s.until("document.querySelectorAll('.item-row').length===4",'both songs');
   if(add!==keys)assert.equal(await names(),'Slow,Other');await wait(100);assert.equal(await rows(),4);assert.doesNotMatch((await s.run('window.told')).join(),/was not added/);await went(s);
  }
  await s.fresh();await s.tab('songs','[data-action=song-keep]');await slow(s);await keep('slow');await keep('other');await held(s,2);await s.press(card(7));await release(s);await says(s,'was not added');await s.shows(verse(7));assert.equal(await rows(),2);
 },
 'a song added with its own button is the last choice: a song marked before it does not go':async s=>{
  const keep=name=>s.press("[data-action=song-keep][data-song-id='"+s.ids[name]+"'],[data-song-id='"+s.ids[name]+"'] [data-action=song-keep]");
  for(const mark of [async()=>{await s.song('other');await s.shows('Other song words');},async()=>{await s.press('#songQuery');await s.key('ArrowDown');await s.key('ArrowDown');}]){
   await s.fresh();await s.tab('songs','[data-action=song-keep]');await mark();await keep('slow');await s.shows('Slow song words');await s.press('#songQuery');await send(s);await s.screenShows('Slow song words');await went(s,'Slow song words');await s.shows('Slow song words');
  }
  // A section picked since is the choice, not the song's first slide.
  await s.fresh();await s.song('other');await s.shows('Other song words');await wait(600);await s.press("[data-action=song-peek-section][data-section=Chorus]");await s.shows('Other chorus words');await s.press('#songQuery');await send(s);await s.screenShows('Other chorus words');await went(s,'Other chorus words');
  // A song marked after the press is newer than the one being added.
  await s.fresh();await s.tab('songs','[data-action=song-keep]');await slow(s);await keep('slow');await held(s);await s.press('#songQuery');await s.key('ArrowDown');const marked=await s.run("document.querySelector('.song-row.kb-active').innerText.match(/Slow|Other|Unread/)[0]");
  await release(s);await s.shows('Slow song words');assert.equal(await s.run("document.querySelector('.song-row.kb-active')?.innerText.match(/Slow|Other|Unread/)[0]"),marked);
 },
 'Next verse under LIVE and the next slide wait for another item that is being sent':async s=>{
  const first=()=>s.press('.item-li:first-child [data-action=item-open]'),hold=async()=>{await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=send]');await held(s);};
  for(const go of [()=>s.press('#verseNav [data-action=verse-next]'),async()=>{await leave(s);await s.key('ArrowRight');}]){
   await s.fresh();await first();await s.shows(verse(15));await wait(150);await told(s);await hold();await go();await wait(120);await release(s);
   await s.screenShows(verse(16));await wait(160);await s.screenShows(verse(16));assert.doesNotMatch((await s.run('window.told')).join(),/just changed|Nothing was sent/);
  }
  // Another item opened since does not change which verse the pair under LIVE steps from.
  await s.fresh();await first();await s.shows(verse(15));await wait(150);await hold();await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await s.press('#verseNav [data-action=verse-next]');await wait(120);await release(s);
  await s.screenShows(verse(16));await wait(160);await s.screenShows(verse(16));await s.shows(verse(5));
 },
 'songs are added in the order they were asked for, also when the second is the one being looked at':async s=>{
  const keep=name=>s.press("[data-action=song-keep][data-song-id='"+s.ids[name]+"'],[data-song-id='"+s.ids[name]+"'] [data-action=song-keep]");
  await s.song('other');await s.shows('Other song words');await slow(s);await keep('slow');await held(s);await keep('other');await release(s);await s.until("document.querySelectorAll('.item-row').length===4",'both songs');await wait(100);
  assert.equal(await s.run("[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other/)?.[0]).filter(Boolean).join()"),'Slow,Other');await s.shows('Other song words');await went(s);
 },
 'the first of several verses, not loaded and then left for another verse, does not come back':async s=>{
  const lost=async()=>{await s.fresh();await s.run(failing);await s.type('sample verse');await s.key('Enter');await s.until("document.querySelector('#referenceLookup').value==='John 3:1'&&!document.querySelector('#lookupButton').disabled",'the first match');await wait(150);await s.run('window.fetch=window.keepFetch');};
  await lost();await s.press(card(6));await s.run("document.querySelector('#lookupTranslation').focus()");await send(s);await s.screenShows(verse(6));await went(s,verse(6));await s.shows(verse(6));
  // In the box it is still unread. Added as a new item, it is only shown.
  await lost();await s.press(card(6));await intoBox(s);await send(s);await s.shows(verse(1));await went(s);
  await lost();await s.press('[data-action=keep-passage]');await s.shows(verse(1));assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);await went(s);
 },
 'Shift+Enter pressed again and again while another version loads stays about that version':async s=>{
  await s.run("document.querySelector('.item-li:first-child [data-action=item-open]').focus()");await slow(s);await s.key('v',ALT,'KeyV');await held(s);for(let i=0;i<3;i++)await send(s);await release(s);await s.screenShows(yoruba(5));await went(s,yoruba(5));
  await s.fresh();await s.run('window.only=/passage/');await slow(s);await s.type('sample verse');await s.key('Enter');await held(s);await s.run("document.querySelector("+js(card(6))+").focus()");await s.key('v',ALT,'KeyV');for(let i=0;i<3;i++)await send(s);await release(s);await s.shows(yoruba(1));await went(s);
 },
 'a song asked for with Ctrl+Enter while another is being added goes in after it':async s=>{
  await s.tab('songs','[data-action=song-keep]');await told(s);await slow(s);await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]");await held(s);
  await s.run("window.only=/songs\\?q/;window.slow='search'");await s.press('#songQuery');await s.cdp('Input.insertText',{text:'other'});await s.key('Enter',CTRL);await held(s,2);await s.run("window.openGate('old')");await s.until("document.querySelectorAll('.item-row').length===3",'the first song');
  await s.run("window.slow='';window.openGate('search')");await s.until("document.querySelectorAll('.item-row').length===4",'the second song');await wait(100);assert.doesNotMatch((await s.run('window.told')).join(),/was not added/);await s.shows('Other song words');await went(s);
 },
 'Next verse under LIVE waits for another item that is sent in another version, and goes before a song still loading':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]'),first=async()=>{await s.fresh();await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await slow(s);};
  await first();await leave(s);await s.key('v',ALT,'KeyV');await held(s);await send(s);await next();await says(s,'Press again');await release(s);await s.screenShows(yoruba(15));await went(s,yoruba(15));
  await first();await s.song('slow');await held(s);await leave(s);await send(s);await next();await s.screenShows(verse(6));await release(s);await went(s,verse(6));assert.doesNotMatch((await s.seen()).toast,/just changed/);
 },
 'Send pressed again while a version loads leaves the reference typed since as the next one':async s=>{
  await slow(s);await s.inList('oycb');await held(s);await s.press('[data-action=send]');await s.type('John 3:12');await s.press('[data-action=send]');await says(s,'Still loading');await release(s);await s.screenShows(yoruba(5));await s.inList('kjv');await says(s,'Next lookup · John 3:12 · KJV');await went(s,yoruba(5));
 },
 'songs added with Ctrl+Enter go in while the next one is typed, and the box keeps what is typed':async s=>{
  await s.tab('songs','[data-action=song-peek]');await told(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await slow(s);await s.key('Enter',CTRL);await held(s);
  await s.run("document.querySelector('#songQuery').select()");await s.cdp('Input.insertText',{text:'oth'});await release(s);await s.shows('Slow song words');await s.cdp('Input.insertText',{text:'er'});assert.equal(await s.run("document.activeElement.id+' '+document.querySelector('#songQuery').value"),'songQuery other');
  await s.key('Enter',CTRL);await s.shows('Other song words');assert.equal(await s.run("document.querySelectorAll('.item-row').length"),4);await went(s);assert.doesNotMatch((await s.run('window.told')).join(),/was not added/);
 },
 'a move pressed after a send that was refused leaves the screen to whoever changed it':async s=>{
  for(const go of [()=>s.press('#verseNav [data-action=verse-next]'),async()=>{await leave(s);await s.key('ArrowRight');}]){
   await s.fresh();await s.press(card(6));await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=send]');await held(s);await go();await wait(60);
   // The phone moves the screen before the send gets there.
   await s.elsewhere(2);await release(s);await says(s,'just changed');await wait(400);assert.equal(await s.onScreen(),verse(7));
  }
 },
 'Ctrl+Enter in an empty song box adds the marked song after one of its slides is picked, or says what to do':async s=>{
  await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.key('Enter',CTRL);await says(s,'Mark a song first');await s.song('other');await s.shows('Other song words');await s.press('#deck [data-slide="'+await s.run("document.querySelectorAll('#deck [data-slide]')[1].dataset.slide")+'"]');await s.shows('Other chorus words');
  await s.press('#songQuery');await s.key('Enter',CTRL);await s.until("document.querySelectorAll('.item-row').length===3",'the song');await went(s);
 },
 'one setlist song that cannot be loaded does not hold up the others, and stays in the list':async s=>{
  await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true;{const t=document.querySelector('#setlistText');t.value='Slow Hymn\\nOther Hymn';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.press('[data-action=song-setlist-find]');await s.until("document.querySelectorAll('.setlist-row select').length===2",'both songs');
  await s.run("{const f=window.fetch;window.fetch=async(u,o)=>/songs\\/item/.test(String(u))&&String(u).includes("+js(s.ids.slow)+")?new Response('{\"error\":\"Song not found\"}',{status:404}):f(u,o);}");await s.press('[data-action=song-setlist-add]');await says(s,'1 song added');await says(s,'Slow Hymn');
  assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);assert.equal(await s.run("document.querySelectorAll('.setlist-row').length"),1);await went(s);
 },
 'something sent after Next verse under LIVE goes, and the verse still loading for the screen does not':async s=>{
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await leave(s);await send(s);await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));
  // The next verse of the other item has to be loaded; so has what is asked for after it.
  await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);await slow(s,'new');await s.type('John 3:12');await send(s);await held(s,2);await release(s);await wait(200);await s.run("window.openGate('new')");
  await s.screenShows(verse(12));await went(s,verse(15),verse(12));assert.match((await s.seen()).toast,/^Sent/);
 },
 'a verse marked with the arrows in the list of verses found stops counting once something else is chosen':async s=>{
  const rowText="document.querySelector('[data-action=verse-result].kb-active,.kb-active [data-action=verse-result],#verseResults .kb-active')?.innerText.match(/Sample verse \\d+\\./)?.[0]||''";
  const find=async()=>{await s.fresh();await s.type('sample verse');await s.key('Enter');await s.until("document.querySelectorAll('[data-action=verse-result]').length>3&&!document.querySelector('#lookupButton').disabled",'the verses');await wait(150);await s.key('ArrowDown');await s.key('ArrowDown');await s.key('ArrowDown');};
  for(const [go,text] of [[()=>s.press('.item-li:first-child [data-action=item-open]'),verse(15)],[async()=>{await s.press('[data-action=bible-history-open]:not(.active)');await wait(200);},''],[()=>s.jump('John 3:12'),verse(12)]]){
   await find();const marked=await s.run(rowText);assert.match(marked,/Sample verse/);await go();if(text)await s.shows(text);const shown=await s.run("document.querySelector('#preview').innerText.match(/Sample verse \\d+\\./)[0]");await s.tab('passage','#referenceLookup');await s.press('#referenceLookup');await send(s);await wait(400);
   assert.ok([verse(5),shown].includes(await s.onScreen()),js([marked,shown,await s.onScreen()]));await s.shows(shown);
  }
  // Opened or sent, it stays marked, so the arrows go on from it.
  await find();const third=await s.run(rowText);await s.key('Enter');await s.shows(third);assert.equal(await s.run(rowText),third);await send(s);await s.screenShows(third);assert.equal(await s.run(rowText),third);
 },
 'Add pressed twice on a setlist adds it once and says nothing else':async s=>{
  await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true;{const t=document.querySelector('#setlistText');t.value='Slow Hymn\\nOther Hymn';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.press('[data-action=song-setlist-find]');await s.until("document.querySelectorAll('.setlist-row select').length===2",'both songs');
  await told(s);await slow(s);await s.press('[data-action=song-setlist-add]');await held(s);await s.press('[data-action=song-setlist-add]');await says(s,'Still loading');await release(s);await says(s,'2 songs added');await wait(100);assert.equal(await s.run("document.querySelectorAll('.item-row').length"),4);assert.doesNotMatch((await s.run('window.told')).join(),/not added/);
 },
 'Next verse under LIVE does not drop a song being added':async s=>{
  await s.tab('songs','[data-action=song-keep]');await slow(s);await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]");await held(s);await s.press('#verseNav [data-action=verse-next]');await s.screenShows(verse(6));await release(s);await s.shows('Slow song words');
  assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);await went(s,verse(6));
 },
 'Next verse under LIVE while a song is being sent leaves the song on screen and in the preview':async s=>{
  await s.song('other');await s.shows('Other song words');await wait(100);await s.run("window.only=/api\\/state/");await slow(s);await s.press('[data-action=send]');await held(s);await s.press('#verseNav [data-action=verse-next]');await wait(100);await release(s);
  await s.screenShows('Other song words');await wait(400);assert.equal(await s.onScreen(),'Other song words');await s.shows('Other song words');
 },
 'a move pressed during a send whose answer comes late leaves the screen to whoever changed it since':async s=>{
  // The companion takes the send at once; only its answer to the studio is held back.
  const late="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;}}";
  for(const go of [()=>s.press('#verseNav [data-action=verse-next]'),async()=>{await s.press('#verseNav [data-action=verse-next]');await s.press('#verseNav [data-action=verse-next]');},async()=>{await leave(s);await s.key('ArrowRight');}]){
   await s.fresh();await s.press(card(6));await wait(100);await s.run(late);await s.press('[data-action=send]');await s.screenShows(verse(6));await s.until('window.answer','the answer');await go();await wait(60);
   await s.elsewhere(0);await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 5.')",'the live copy');await s.run('window.answer()');await wait(500);assert.equal(await s.onScreen(),verse(5));
  }
 },
 'songs go in in the order asked for, also when one between them is asked for twice or cannot be loaded':async s=>{
  const at=name=>"[data-action=song-keep][data-song-id='"+s.ids[name]+"'],[data-song-id='"+s.ids[name]+"'] [data-action=song-keep]",order="[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other|Unread/)?.[0]).filter(Boolean).join()";
  // Asked for again with Ctrl+Enter while it loads.
  await s.tab('songs','[data-action=song-keep]');await s.run('window.only=new RegExp('+js(encodeURIComponent(s.ids.slow))+')');await slow(s);await s.press(at('slow'));await held(s);
  await s.press('#songQuery');for(let i=0;i<6&&!await s.run("document.querySelector('.song-hit.kb-active')?.innerText.includes('Slow')");i++)await s.key('ArrowDown');await s.key('Enter',CTRL);await says(s,'Still loading');
  await s.press(at('other'));await wait(250);await release(s);await s.until("document.querySelectorAll('.item-row').length===4",'both songs');await wait(100);assert.equal(await s.run(order),'Slow,Other');await s.shows('Other song words');
  // The one between them is missing.
  await s.fresh();await s.tab('songs','[data-action=song-keep]');await s.run("{const f=window.fetch;window.fetch=async(u,o)=>/songs\\/item/.test(String(u))&&decodeURIComponent(String(u)).includes("+js(s.ids.unread)+")?new Response('{\"error\":\"Song not found\"}',{status:404}):f(u,o);}");
  await s.run('window.only=new RegExp('+js(encodeURIComponent(s.ids.slow))+')');await slow(s);await s.press(at('slow'));await held(s);await s.press(at('unread'));await s.press(at('other'));await wait(250);await release(s);
  await s.until("document.querySelectorAll('.item-row').length===4",'the two songs');await wait(100);assert.equal(await s.run(order),'Slow,Other');await s.shows('Other song words');await went(s);
 },
 'a lookup that failed is still said when the answer to the send before it comes after':async s=>{
  await s.press(card(6));await wait(100);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&!n++)await new Promise(done=>window.answer=done);return r;}}");
  await s.press('[data-action=send]');await s.screenShows(verse(6));await s.run(failing);await s.type('John 3:9');await s.key('Enter');await s.until("document.querySelector('#toast .toast-text')?.textContent",'a message');await wait(200);
  const said=await s.run("document.querySelector('#toast .toast-text').textContent");await s.run('window.answer()');await wait(250);const now=await s.run("document.querySelector('#toast .toast-text').textContent");
  assert.ok(now.includes(said),js([said,now]));assert.match(now,/^Sent|now on screen/);
 },
 'a song that arrives while the next reference is typed leaves the Bible box, its cursor and the screen alone':async s=>{
  // Real key presses: outside a box a space is Next slide and b hides the screen.
  const keys=async text=>{for(const c of text){await s.cdp('Input.dispatchKeyEvent',{type:'keyDown',key:c,text:c,windowsVirtualKeyCode:c===' '?32:c.toUpperCase().charCodeAt(0)});await s.cdp('Input.dispatchKeyEvent',{type:'keyUp',key:c});await wait(15);}};
  const words=async()=>{await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');};
  const ways={
   'Ctrl+Enter':async()=>{await words();await slow(s);await s.key('Enter',CTRL);},
   '+ Item':async()=>{await s.tab('songs','[data-action=song-keep]');await slow(s);await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]");},
   'a setlist':async()=>{await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true;{const t=document.querySelector('#setlistText');t.value='Slow Hymn';t.dispatchEvent(new Event('input',{bubbles:true}));}");await s.press('[data-action=song-setlist-find]');await s.until("document.querySelector('[data-action=song-setlist-add]')",'the song found');await slow(s);await s.press('[data-action=song-setlist-add]');},
   'Enter in a song item':async()=>{await s.press('[data-action=item-new]');await s.song('other');await s.shows('Other song words');await words();await slow(s);await s.key('Enter');},
  };
  for(const [way,ask] of Object.entries(ways)){
   await s.fresh();await ask();await held(s);await s.key('f',CTRL,'KeyF');await s.until("document.activeElement?.id==='referenceLookup'",'the Bible box');await keys('John');
   await release(s);await s.shows('Slow song words');await wait(60);assert.equal(await s.run('document.activeElement?.id'),'referenceLookup',way);await keys(' 3:12');
   assert.equal(await s.run("document.querySelector('#referenceLookup').value"),'John 3:12',way);await send(s);await s.screenShows(verse(12));await went(s,verse(12));
  }
  // A box that goes away with the old item takes the rest of what is typed with it.
  await s.fresh();await ways['+ Item']();await held(s);await s.tab('slides','[data-action=new-text]');await s.run("document.querySelector('.item-li:nth-child(2) [data-action=item-open]').blur()");await s.tab('passage','#passageText');await s.press('#passageText');await release(s);await s.shows('Slow song words');await wait(40);await keys(' bc 1');await wait(200);await went(s);
  await wait(1100);await leave(s);await s.key('b',0,'KeyB');for(let i=0;i<40&&await s.onScreen();i++)await wait(25);assert.equal(await s.onScreen(),'','shortcuts work again');
 },
 'a verse marked after another one was sent from the list keeps its mark, and goes next':async s=>{
  const rowText="document.querySelector('#verseResults .kb-active')?.innerText.match(/Sample verse \\d+\\./)?.[0]||''";
  await s.type('sample verse');await s.key('Enter');await s.until("document.querySelectorAll('[data-action=verse-result]').length>3&&!document.querySelector('#lookupButton').disabled",'the verses');await wait(150);
  await s.key('ArrowDown');await s.key('ArrowDown');const first=await s.run(rowText);await slow(s);await send(s);await held(s);await s.key('ArrowDown');const second=await s.run(rowText);assert.notEqual(first,second);await release(s);await s.screenShows(first);await wait(60);
  assert.equal(await s.run(rowText),second);await send(s);await s.screenShows(second);await went(s,first,second);
 },
 'looking at another song does not replace one that was added and has not been used':async s=>{
  const rows="[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other/)?.[0]).filter(Boolean).join()";
  await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.until("document.querySelectorAll('.song-hit').length===1",'one song');await s.key('Enter',CTRL);await s.until("document.querySelectorAll('.item-row').length===3",'the song');
  await s.press('#songQuery');await s.run("document.querySelector('#songQuery').select()");await s.cdp('Input.insertText',{text:'other'});await s.until("document.querySelector('.song-hit')?.innerText.includes('Other')",'the next song');await s.key('Enter');await s.shows('Other song words');assert.equal(await s.run(rows),'Slow');
  await s.key('Enter',CTRL);await s.until("document.querySelectorAll('.item-row').length===4",'both songs');assert.equal(await s.run(rows),'Slow,Other');await went(s);
 },
 'a change saved by the other studio leaves the reference being typed, and its cursor, alone':async s=>{
  await wait(700);await s.type('John 3');await s.run("window.oldBox=document.querySelector('#referenceLookup')");await s.otherStudio();await s.until("document.querySelector('#referenceLookup')!==window.oldBox",'the panel to be drawn again');await wait(60);
  assert.equal(await s.run('document.activeElement?.id'),'referenceLookup');await s.cdp('Input.insertText',{text:':12'});assert.equal(await s.run("document.querySelector('#referenceLookup').value"),'John 3:12');await send(s);await s.screenShows(verse(12));await went(s,verse(12));
 },
 'the first of several verses, not loaded, is not sent unread in a version chosen after':async s=>{
  await s.run(failing);await s.type('sample verse');await s.key('Enter');await s.until("document.querySelector('#referenceLookup').value==='John 3:1'&&!document.querySelector('#lookupButton').disabled",'the first match');await wait(150);await s.run('window.fetch=window.keepFetch');
  await s.inList('oycb');await send(s);await s.shows(yoruba(1));await went(s);await send(s);await s.screenShows(yoruba(1));await went(s,yoruba(1));
 },
 'Next verse or the next slide pressed after a song was asked to be sent gives that song up, however slow the verse is':async s=>{
  for(const go of [()=>s.press('#verseNav [data-action=verse-next]'),async()=>{await leave(s);await s.key('ArrowRight');}]){
   await s.fresh();await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);
   await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.run('window.only=/songs\\?q|bibles\\/passage/');await slow(s);await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s);await slow(s,'verse');await go();await held(s,2);
   await release(s);await wait(300);await s.run("window.openGate('verse')");await s.screenShows(verse(16));await went(s,verse(15),verse(16));
  }
 },
 'a slide sent after Next verse under LIVE goes up, and the older verse does not':async s=>{
  const ways=[()=>s.press('[data-action=send]'),()=>s.press(card(6),2),()=>s.press('.item-li:nth-child(2) [data-action=item-open]',2),async()=>{await s.tab('passage','[data-action=bible-history-open]');await s.press('[data-action=bible-history-open]',2);}],texts=[verse(5),verse(6),verse(5),verse(1)];
  for(const [i,go] of ways.entries()){
   await s.fresh();await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(650);
   await s.run('window.only=/bibles\\/passage/');await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s);await s.run('window.only=/api\\/state/');await slow(s);await go();await held(s,2);
   // Only the operator's own send is slow: the older verse, if it still went, would get there first.
   await s.run("window.slow='';window.openGate('verse')");await wait(150);await release(s);await s.screenShows(texts[i]);await went(s,verse(15),texts[i]);
  }
 },
 'a move pressed after a send that fails does not go, and the song being looked at stays':async s=>{
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++?(await new Promise(done=>window.answer=done),new Response('{\"error\":\"Bad slide\"}',{status:400})):f(u,o);}");
  await s.press(card(6));await wait(100);await s.press('[data-action=send]');await s.until('window.answer','the send');await leave(s);await s.key('ArrowRight');await wait(60);await s.run('window.answer()');await says(s,'Not sent');await wait(300);await went(s);
  // From another item, the pair under LIVE leaves the preview alone.
  await s.fresh();await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await wait(150);await s.run('window.only=/api\\/state/');await slow(s);await s.press('[data-action=send]');await held(s);await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await s.run('window.only=null');await s.run("window.slow=''");await s.song('other');await s.shows('Other song words');
  await s.press('#verseNav [data-action=verse-next]');await wait(60);await release(s);await s.screenShows(verse(16));await wait(100);await s.shows('Other song words');
 },
 'a setlist that has been added leaves its list, and one typed meanwhile stays':async s=>{
  const type=text=>s.run("{const t=document.querySelector('#setlistText');t.value="+js(text)+";t.dispatchEvent(new Event('input',{bubbles:true}));}");
  await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true");await type('Slow Hymn');await s.press('[data-action=song-setlist-find]');await s.until("document.querySelector('[data-action=song-setlist-add]')",'the song found');await s.press('[data-action=song-setlist-add]');await says(s,'1 song added');
  assert.deepEqual(await s.run("[document.querySelectorAll('.setlist-row').length,document.querySelector('#setlistText').value,!!document.querySelector('[data-action=song-setlist-add]')]"),[0,'',false]);
  await type('Other Hymn');await s.press('[data-action=song-setlist-find]');await s.until("document.querySelector('[data-action=song-setlist-add]')",'the next song');await slow(s);await s.press('[data-action=song-setlist-add]');await held(s);await type('Unread Hymn');await release(s);await says(s,'1 song added');assert.equal(await s.run("document.querySelector('#setlistText').value"),'Unread Hymn');
 },
 'the first of several verses is not sent unread from the version list, however it was left behind':async s=>{
  // Its words did not load, or the list was closed while they were loading.
  await s.run(failing);await s.type('sample verse');await s.key('Enter');await s.until("document.querySelector('#referenceLookup').value==='John 3:1'&&!document.querySelector('#lookupButton').disabled",'the first match');await wait(150);await s.run('window.fetch=window.keepFetch');
  await s.press('#lookupTranslation');await s.run("document.querySelector('#lookupTranslation').focus()");await send(s);await s.shows(verse(1));await wait(150);await went(s);
  await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('sample verse');await s.key('Enter');await held(s);await s.press('[data-action=verse-results-close]');await s.press('#lookupTranslation');await s.run("document.querySelector('#lookupTranslation').focus()");await send(s);
  await release(s);await s.shows(verse(1));await wait(150);await went(s);
 },
 'Next verse under LIVE still goes up when what was asked to be sent after it comes to nothing':async s=>{
  const step=async()=>{await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);await s.run('window.only=/bibles\\/passage/');await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s);await s.run("window.slow=''");};
  const nothing={
   'words in many verses':async()=>{await s.type('sample verse');await send(s);await says(s,'have these exact words');},
   'a song to be checked first':async()=>{await s.run('window.only=/songs\\/item/');await slow(s,'song');await s.song('unread');await held(s,2);await send(s);await s.run("window.slow='';window.openGate('song')");await says(s,'Check words first');},
   'a song that cannot be opened':async()=>{await s.run("{const f=window.fetch;window.fetch=async(u,o)=>/songs\\/item/.test(String(u))?new Response('{\"error\":\"Song not found\"}',{status:404}):f(u,o);}");await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await wait(200);},
   'another passage only looked at':async()=>{await s.type('John 3:9');await s.key('Enter');await wait(150);},
  };
  for(const [name,ask] of Object.entries(nothing)){
   await s.fresh();await step();
   // The step waits for a passage of its own; the one looked at or sent after it is not slow.
   await ask();await went(s,verse(15));await s.run("window.openGate('verse')");await s.screenShows(verse(16)).catch(err=>{throw new Error(name+': '+err.message);});await wait(120);await went(s,verse(15),verse(16));
  }
 },
 'a song asked to be sent after Next verse under LIVE goes up instead of that verse, though the verse is here first':async s=>{
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await s.tab('songs','[data-action=song-peek]');await wait(150);
  await s.run('window.only=/bibles\\/passage/');await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s);await s.run('window.only=/api\\/songs/');await slow(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s,2);
  await s.run("window.openGate('verse')");await wait(200);await went(s,verse(15));await release(s);await s.screenShows('Slow song words');await wait(150);assert.equal((await s.run('window.wentLive')).includes(verse(16)),false);
 },
 'a send pressed while another send or a step is going up goes up after it':async s=>{
  const first={'a send':()=>s.press('[data-action=send]'),'Next verse':()=>s.press('#verseNav [data-action=verse-next]'),'the next slide':async()=>{await leave(s);await s.key('ArrowRight');}};
  const then={'a card':[()=>s.press(card(7),2),verse(7)],'a reference':[async()=>{await s.type('John 3:12');await send(s);},verse(12)]};
  for(const [a,go] of Object.entries(first))for(const [b,[ask,text]] of Object.entries(then)){
   await s.fresh();if(a==='a send'){await s.press(card(6));await wait(650);}await s.run('window.only=/api\\/state/');await slow(s);await go();await held(s);await ask();await wait(250);await release(s);
   await s.screenShows(text).catch(err=>{throw new Error(a+', then '+b+': '+err.message);});await went(s,verse(6),text);
  }
 },
 'a clicker pressed while a send waits for its passage is the newer press':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await send(s);await held(s);await leave(s);await s.key('PageDown');await s.screenShows(verse(6));await wait(150);await release(s);await says(s,'The screen just changed');await wait(150);await went(s,verse(6));
 },
 'a first match that did not load is added as an item once, however often it is asked for':async s=>{
  await s.run(failing);await s.type('sample verse');await s.key('Enter');await s.until("document.querySelector('#referenceLookup').value==='John 3:1'&&!document.querySelector('#lookupButton').disabled",'the first match');await wait(150);await s.run('window.fetch=window.keepFetch');
  await slow(s);await s.press('[data-action=keep-passage]');await held(s);await says(s,'It is added as soon as it is here');await s.press('[data-action=keep-passage]');await release(s);await s.shows(verse(1));await wait(200);assert.equal(await s.run("document.querySelectorAll('.item-row').length"),3);await went(s);
 },
 'looking down the songs in the split view leaves a song being added alone':async s=>{
  // The split view opens the first song by itself, so the one added is another, which has yet to be loaded.
  await s.tab('songs','[data-action=song-peek]');await s.press('[data-action=song-view][data-view=split]');await s.until("/(Slow|Other|Unread) song words/.test(document.querySelector('#preview').innerText)",'the first song');
  const name=await s.run("document.querySelector('#preview').innerText.includes('Slow')")?'other':'slow',title=name==='slow'?'Slow':'Other';await s.run('window.only=new RegExp('+js(encodeURIComponent(s.ids[name]))+')');await slow(s);
  await s.press('#songQuery');for(let i=0;i<6&&!await s.run("document.querySelector('.song-hit.kb-active')?.innerText.includes("+js(title)+")");i++)await s.key('ArrowDown');await s.key('Enter',CTRL);
  await held(s);await s.key('ArrowDown');await s.key('ArrowDown');await wait(100);await release(s);await s.until("document.querySelectorAll('.item-row').length===3",'the song added');await wait(100);assert.ok((await s.run("document.querySelector('.item-row.active, .item-li:last-child .item-row').innerText")).includes(title));await went(s);
 },
 'a send goes after the one before it, however slow, or once that one has been given up':async s=>{
  await s.run('window.only=/api\\/state/');await slow(s);await leave(s);await s.key('ArrowRight');await held(s);await s.press(card(7),2);await wait(2200);await release(s);await s.screenShows(verse(7));await says(s,'Sent');
  // A write with no answer is given up after 5 s.
  await s.fresh();await s.run("{const f=window.fetch;let n=0;window.fetch=(u,o)=>o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++?new Promise((_,no)=>{window.quiet=true;o.signal.addEventListener('abort',()=>no(o.signal.reason));}):f(u,o);}");
  await s.press(card(6));await wait(650);await s.press('[data-action=send]');await s.until('window.quiet','the send');await s.press(card(7),2);await wait(4000);await s.screenShows(verse(7));await wait(100);await went(s,verse(7));
 },
 'a clicker pressed while Next verse under LIVE waits for a slow send moves the screen at once':async s=>{
  // Verse 1 of a passage of three is on screen, so the clicker has a next slide; the step before it is one that has to be loaded.
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);
  await s.run('window.only=/bibles\\/passage/');await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s);await slow(s);await s.type('John 3:12');await send(s);await held(s,2);await s.run("window.slow=''");await s.run("window.openGate('verse')");await wait(150);await went(s,verse(15));
  await leave(s);await s.key('PageDown');await s.screenShows(verse(17));await wait(150);await release(s);await says(s,'The screen just changed');await went(s,verse(15),verse(16),verse(17));
 },
 'two quick clicks on a card with something else pressed between them are not a double-click':async s=>{
  const between={'another card':()=>s.press(card(7)),'a key':()=>s.key('ArrowDown'),'a button':()=>s.press('[data-tab=passage]')};
  for(const [name,go] of Object.entries(between)){await s.fresh();await wait(600);await s.press(card(6));await go();await s.press(card(6));await wait(250);assert.deepEqual(await s.run('window.wentLive'),[verse(5)],name);}
  // Two in a row still are.
  await s.fresh();await wait(600);await s.press(card(7));await s.press(card(7));await s.screenShows(verse(7));await went(s,verse(7));
 },
 'a send given up earlier says nothing while Next verse under LIVE is on its way':async s=>{
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await send(s);await held(s);await s.run("window.slow=''");await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.press(card(6));await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s,2);
  await s.run("{const b=document.querySelector('#toast');b.replaceChildren();window.said=[];new MutationObserver(()=>window.said.push(b.textContent)).observe(b,{childList:true,subtree:true,characterData:true});}");
  await release(s);await wait(200);await s.run("window.openGate('verse')");await s.screenShows(verse(16));await wait(150);assert.equal((await s.run('window.said.join()')).includes('Nothing was sent'),false);await went(s,verse(15),verse(16));
 },
 'a slide step and a verse step pressed after a send are both dropped with it, whichever came first':async s=>{
  // From another item, so Next verse is about the verse on screen and not the one in the preview.
  const next=()=>s.press('#verseNav [data-action=verse-next]'),down=async()=>{await leave(s);await s.key('PageDown');};
  for(const [name,first,second] of [['slide, then verse',down,next],['verse, then slide',next,down]]){
   // The send fails.
   await s.fresh();await s.press(card(6));await wait(600);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++?(await new Promise(done=>window.answer=done),new Response('{\"error\":\"No answer\"}',{status:500})):f(u,o);}");
   await s.press('[data-action=send]');await s.until('window.answer','the send');await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await first();await second();await wait(60);await s.run('window.answer()');await says(s,'Not sent');await wait(300);assert.deepEqual(await s.run('window.wentLive'),[verse(5)],name+', failed');
   // It goes up, but its answer comes after another controller has put verse 5 back.
   await s.fresh();await s.press(card(6));await wait(600);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const live=o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++,r=await f(u,o);if(live)await new Promise(done=>window.answer=done);return r;};}");
   await s.press('[data-action=send]');await s.screenShows(verse(6));await s.until('window.answer','the send');await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await first();await second();await s.elsewhere(0);await s.screenShows(verse(5));await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 5.')",'the live copy');
   await s.run('window.answer()');await wait(400);assert.deepEqual(await s.run('window.wentLive'),[verse(5),verse(6),verse(5)],name+', overtaken');
  }
 },
 'a slide step and a verse step of the open passage count together, in either order':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]'),prev=()=>s.press('#verseNav [data-action=verse-prev]'),down=async()=>{await leave(s);await s.key('PageDown');};
  for(const [name,first,second,end] of [['down, next',down,next,7],['down, previous',down,prev,5],['next, down',next,down,7]]){
   await s.fresh();await s.run('window.only=/api\\/state/');await slow(s);await first();await held(s);await second();await wait(200);await release(s);await s.screenShows(verse(end)).catch(err=>{throw new Error(name+': '+err.message);});await wait(300);assert.deepEqual(await s.run('window.wentLive'),end===5?[verse(5),verse(6),verse(5)]:[verse(5),verse(6),verse(7)],name);
  }
  // Also while the verse is still loading.
  await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await next();await wait(80);await down();await wait(100);await release(s);await s.screenShows(verse(7));await went(s,verse(6),verse(7));
 },
 'a song added before the studio was opened again is not replaced by looking at another':async s=>{
  const rows="[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other/)?.[0]).filter(Boolean).join()";
  await s.tab('songs','[data-action=song-peek]');await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]");await s.until("document.querySelectorAll('.item-row').length===3",'the song');await s.reopen('Slow');
  await s.shows('Slow song words');await s.song('other');await s.shows('Other song words');await wait(150);assert.equal(await s.run(rows),'Slow');
 },
 'a setlist typed over before the songs found for the last one are added stays':async s=>{
  const type=text=>s.run("{const t=document.querySelector('#setlistText');t.value="+js(text)+";t.dispatchEvent(new Event('input',{bubbles:true}));}");
  await s.tab('songs','#setlistTool');await s.run("document.querySelector('#setlistTool').open=true");await type('Slow Hymn');await s.press('[data-action=song-setlist-find]');await s.until("document.querySelector('[data-action=song-setlist-add]')",'the song found');await type('Other Hymn');
  await s.press('[data-action=song-setlist-add]');await says(s,'1 song added');assert.equal(await s.run("document.querySelector('#setlistText').value"),'Other Hymn');
 },
 'a send waiting behind a step never goes over what came after both of them':async s=>{
  // The step reaches the companion late and is answered late, and the send is pressed before it is up.
  const hide=()=>s.key('b'),state=async()=>(await fetch(s.site+'api/state')).json(),phone=async change=>{const {live}=await state();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({live:{...live,...change,updated:Date.now()},base:live.updated})})).ok,'the phone');};
  const after={'B in the studio':[hide,''],'a Hide from the phone':[()=>phone({blank:true}),''],'a slide from the phone':[()=>phone({index:0}),verse(5)]};
  for(const [name,[act,left]] of Object.entries(after)){
   await s.fresh();await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(o?.method!=='POST'||!/api\\/state/.test(String(u))||!/\"live(Op)?\"/.test(String(o.body))||n++)return f(u,o);await new Promise(go=>window.goes=go);const r=await f(u,o);await new Promise(done=>window.answer=done);return r;};}");
   await leave(s);await s.key('PageDown');await s.until('window.goes','the step');await s.press(card(7),2);await wait(80);await s.run('window.goes()');await s.screenShows(verse(6));await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the live copy');await leave(s);await act();await wait(200);await s.run('window.answer?.()');await wait(500);
   assert.equal(await s.onScreen(),left,name+': '+js(await s.run('window.wentLive')));
  }
 },
 'a clicker press on the last slide of a song leaves a song being sent alone, and one that moves says the song was dropped':async s=>{
  await s.song('slow');await s.shows('Slow song words');await send(s);await s.screenShows('Slow song words');await wait(150);
  await slow(s);await s.song('other');await send(s);await held(s);await leave(s);for(let i=0;i<3;i++){await s.key('PageDown');await wait(100);}await release(s);await s.screenShows('Other song words');
  await s.fresh();await slow(s);await s.song('other');await send(s);await held(s);await leave(s);await s.key('PageDown');await says(s,'The song was not sent: another slide was asked for after it');await s.screenShows(verse(6));await release(s);await wait(200);await went(s,verse(6));
 },
 'Next verse pressed while a notice of the same item is being sent leaves the notice up':async s=>{
  await s.tab('slides','[data-action=new-text]');await s.press('[data-action=new-text]');await s.until("document.querySelector('#textHeading')",'the notice');await s.press('#textHeading');await s.run("document.querySelector('#textHeading').select()");await s.cdp('Input.insertText',{text:'Sermon Point One'});await s.shows('Sermon Point One');await wait(300);
  for(const later of [false,true]){
   if(later){await s.press(card(5));await wait(650);await s.press(card(5),2);await s.screenShows(verse(5));await s.press("#deck .slide-card:not([data-slide^=passage])");await s.shows('Sermon Point One');await wait(650);}
   await s.run('window.only=/api\\/state/');await slow(s,'notice '+later);await s.press('[data-action=send]');await wait(60);await s.press('#verseNav [data-action=verse-next]');await wait(60);await s.run("window.slow='';window.openGate('notice "+later+"')");await says(s,'The verse was not sent');await wait(300);
   assert.ok(!(await s.run('window.wentLive.at(-1)')).includes('Sample verse'),js(await s.run('window.wentLive')));await s.run('window.only=null');
  }
 },
 'a send pressed before the clicker stays the older one, whatever else is pressed':async s=>{
  // Pressing Send again, or only looking at something, does not make the older send newer.
  const more={'Send again':()=>s.press('[data-action=send]'),'Shift+Enter again':()=>send(s)};
  for(const [name,go] of Object.entries(more)){
   await s.fresh();await s.run("window.only=/bibles\\/passage/");await slow(s);await s.type('John 3:12');await send(s);await held(s);await s.run("window.only=/bibles\\/passage|api\\/state/");await slow(s,'step');await leave(s);await s.key('PageDown');await held(s,2);await go();await wait(80);
   await s.run("window.slow='';window.openGate('step')");await s.screenShows(verse(6));await s.run("window.openGate('old')");await wait(400);assert.deepEqual(await s.run('window.wentLive'),[verse(5),verse(6)],name);
  }
 },
 'a song sent while a step is going up is still given up for the next clicker press':async s=>{
  await s.tab('songs','[data-action=song-peek]');await s.run('window.only=/api\\/state/');await slow(s,'step');await leave(s);await s.key('PageDown');await held(s);await s.run('window.only=/songs\\/item/');await slow(s);await s.song('slow');await send(s);await held(s,2);
  await s.run("window.slow='';window.openGate('step')");await s.screenShows(verse(6));await wait(150);await leave(s);await s.key('PageDown');await s.screenShows(verse(7));await release(s);await wait(300);await went(s,verse(6),verse(7));assert.equal(await s.run("document.querySelector('#preview').innerText.includes('Slow song words')"),false);
 },
 'a passage added as an item while a box of the open one is typed in never leaves the keys to the shortcuts':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.press('[data-action=keep-passage]');await held(s);await s.tab('design','#brandLabel');await s.press('#brandLabel');await s.key('x');
  await release(s);await s.until("document.querySelectorAll('.item-row').length===3",'the new item');await wait(100);for(const c of 'bb '){await s.key(c);await wait(60);}
  await says(s,'What you were typing in has closed');await wait(150);await went(s);
  // A send is a send, though.
  await s.key('Enter',SHIFT);await s.screenShows(verse(12));
 },
 'a box of the open item keeps the cursor when something else in the show changes':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.key('Enter');await held(s);await s.tab('design','#brandLabel');await s.press('#brandLabel');await release(s);await s.shows(verse(12));await wait(100);assert.equal(await s.run('document.activeElement.id'),'brandLabel');
 },
 'words typed in the dictionary box stay when a passage arrives':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.key('Enter');await held(s);await s.tab('words','#dictionaryQuery');await s.press('#dictionaryQuery');await s.cdp('Input.insertText',{text:'grace'});await release(s);await s.shows(verse(12));await wait(100);assert.deepEqual(await s.run('[document.activeElement.id,document.querySelector("#dictionaryQuery").value]'),['dictionaryQuery','grace']);
 },
 'a section key and a send pressed in the same moment go up in that order':async s=>{
  await s.song('other');await s.shows('Other song words');await send(s);await s.screenShows('Other song words');await wait(150);
  await s.run('window.only=/api\\/state/');await slow(s);await leave(s);await s.key('c');await held(s);await s.type('John 3:12');await send(s);await wait(200);await release(s);await s.screenShows(verse(12));await wait(150);assert.deepEqual((await s.run('window.wentLive')).slice(1).map(t=>t.trim()),['Other song words','Other chorus words',verse(12)]);
  // The other way round, the key was for a song that is no longer up.
  await s.fresh();await s.song('other');await send(s);await s.screenShows('Other song words');await s.type('John 3:12');await s.key('Enter');await s.shows(verse(12));await s.run('window.only=/api\\/state/');await slow(s);await s.press('[data-action=send]');await wait(60);await leave(s);await s.key('c');await wait(60);await release(s);await wait(400);assert.equal(await s.onScreen(),verse(12));
 },
 'nothing is said of an older send while a newer one is going up':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await send(s);await held(s);await told(s);await s.run('window.only=/api\\/state/');await slow(s,'send');await s.press(card(6),2);await held(s,2);await s.run("window.openGate('old')");await wait(200);await s.run("window.slow='';window.openGate('send')");await s.screenShows(verse(6));await wait(150);assert.equal((await s.run('window.told.join()')).includes('Nothing was sent'),false);await went(s,verse(6));
 },
 'Next verse under LIVE that has waited for seconds is given up, with a word':async s=>{
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);
  await s.run('window.only=/bibles\\/passage/');await slow(s,'verse');await s.press('#verseNav [data-action=verse-next]');await held(s);await slow(s);await s.type('John 3:12');await send(s);await held(s,2);await s.run("window.openGate('verse')");await wait(2100);await s.run('window.broken=true');await release(s);await says(s,'that press waited too long');await says(s,'No answer');await wait(200);await went(s,verse(15));
 },
 'a passage arriving after the box has been left does not take the cursor back, so B still hides':async s=>{
  for(const send of [true,false]){
   await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.key('Enter',send?SHIFT:0);await held(s);await s.key('Escape');assert.equal(await s.run('document.activeElement===document.body'),true,'the box was left');
   await release(s);await s.shows(verse(12));await wait(150);assert.equal(await s.run('document.activeElement===document.body'),true,'the cursor stays out of the box');await s.key('b');for(let i=0;i<60&&await s.onScreen();i++)await wait(25);assert.equal(await s.onScreen(),'','hidden');
  }
  // Left alone, the cursor is still there with the text selected.
  await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.key('Enter');await held(s);await release(s);await s.shows(verse(12));await wait(100);assert.deepEqual(await s.run("[document.activeElement.id,getSelection().toString()]"),['referenceLookup','John 3:12']);
 },
 'a timer started from the phone between two sends does not refuse the second':async s=>{
  await s.run("window.only=/api\\/state/");await slow(s);await leave(s);await s.key('PageDown');await held(s);await s.run("window.only=/bibles\\/passage/");await slow(s,'verse');await s.type('John 3:12');await send(s);await held(s,2);
  await release(s);await s.screenShows(verse(6));await s.until("document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the live copy');await wait(200);
  const {live}=await (await fetch(s.site+'api/state')).json(),timer={...live.timer,mode:'countdown',durationMs:300000,valueMs:300000,running:true,startedAt:Date.now()};assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{timer,base:live.updated,updated:Date.now()},base:live.updated,clientNow:Date.now()})})).ok);await wait(150);
  await s.run("window.slow='';window.openGate('verse')");await s.screenShows(verse(12));await wait(150);await went(s,verse(6),verse(12));const now=(await (await fetch(s.site+'api/state')).json()).live;assert.equal(now.timer.running,true,'the timer goes on');
 },
 'words cleared from the phone after a step stay cleared, whatever was pressed behind it':async s=>{
  const behind={'Next verse':()=>s.press('#verseNav [data-action=verse-next]'),'PageDown':()=>s.key('PageDown')};
  for(const [name,press] of Object.entries(behind)){
   await s.fresh();await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   await leave(s);await s.key('PageDown');await s.screenShows(verse(6));await s.until('window.answer','the step');await press();
   const {live}=await (await fetch(s.site+'api/state')).json();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{clearText:true,base:live.updated,updated:Date.now()},base:live.updated})})).ok);await wait(200);
   await s.run('window.answer()');await says(s,'just changed');await wait(300);const now=(await (await fetch(s.site+'api/state')).json()).live;assert.deepEqual([now.clearText,now.slides[now.index].text],[true,verse(6)],name);
  }
 },
 'Next verse under LIVE that takes seconds to load by itself still goes up':async s=>{
  await s.press('.item-li:first-child [data-action=item-open]');await s.shows(verse(15));await s.press('[data-action=send]');await s.screenShows(verse(15));await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await wait(150);
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);await wait(2200);await release(s);await s.screenShows(verse(16));await went(s,verse(15),verse(16));
 },
 'a song only looked at and then kept is not replaced by the next one looked at':async s=>{
  const rows="[...document.querySelectorAll('.item-row')].map(r=>r.innerText.match(/Slow|Other/)?.[0]).filter(Boolean).join()";
  await s.press('[data-action=item-new]');await s.song('slow');await s.shows('Slow song words');await s.press("[data-action=song-keep][data-song-id='"+s.ids.slow+"'],[data-song-id='"+s.ids.slow+"'] [data-action=song-keep]");await says(s,'Slow Hymn');await wait(100);
  await s.song('other');await s.shows('Other song words');await wait(150);assert.equal(await s.run(rows),'Slow');
 },
 'a timer started from the phone while a song is being searched for does not refuse it':async s=>{
  await s.tab('songs','#songQuery');await s.run('window.only=/api\\/songs/');await slow(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s);
  const {live}=await (await fetch(s.site+'api/state')).json(),timer={...live.timer,mode:'countdown',durationMs:300000,valueMs:300000,running:true,visible:true,startedAt:Date.now()};assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{timer,base:live.updated,updated:Date.now()},base:live.updated,clientNow:Date.now()})})).ok);await wait(200);
  await release(s);await s.screenShows('Slow song words');const now=(await (await fetch(s.site+'api/state')).json()).live;assert.equal(now.timer.visible,true,'the timer stays');
 },
 'the clicker does not wait for a verse that is slow to load, and never moves a newer slide':async s=>{
  const stuck=async()=>{await s.fresh();await s.press(card(7),2);await s.screenShows(verse(7));await wait(700);await s.run('window.only=/bibles\\/passage/');await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);await leave(s);await s.key('ArrowLeft');};
  // The verse is still loading: the clicker is the newer press.
  await stuck();await s.screenShows(verse(6));await says(s,'still loading was given up');await release(s);await wait(300);assert.equal(await s.onScreen(),verse(6));
  // The phone moves the screen first: the press was not for that slide.
  await stuck();await s.elsewhere(1);await s.run('window.broken=true');await wait(100);await release(s);await wait(1300);assert.equal(await s.onScreen(),verse(6));
  await stuck();await s.elsewhere(1);await wait(1500);assert.equal(await s.onScreen(),verse(6),'given up waiting');
 },
 'Page Down on the last verse goes on at the 2 s that a second version may take':async s=>{
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(700);await s.run('window.only=/bibles\\/passage/');await slow(s);await leave(s);await s.key('PageDown');await held(s);await wait(2300);await release(s);await s.screenShows(verse(8));
 },
 'a timer or lower third started from the phone while a send waits behind another stays on':async s=>{
  const state=async()=>(await fetch(s.site+'api/state')).json(),start=async()=>{const {live}=await state(),timer={...live.timer,mode:'countdown',durationMs:300000,valueMs:300000,running:true,visible:true,startedAt:Date.now()},lowerThird={...live.lowerThird,visible:true,name:'Pastor'};assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{timer,lowerThird,base:live.updated,updated:Date.now()},base:live.updated,clientNow:Date.now()})})).ok);await wait(150);};
  for(const [when,third] of [['before the step'],['after the step'],['after the step',true]]){
   await s.fresh();await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(o?.method!=='POST'||!/api\\/state/.test(String(u))||!/\"live(Op)?\"/.test(String(o.body))||n++)return f(u,o);await new Promise(go=>window.goes=go);const r=await f(u,o);await new Promise(done=>window.answer=done);return r;};}");
   await leave(s);await s.key('PageDown');await s.until('window.goes','the step');await s.press(card(7),2);await wait(80);if(third){await s.type('John 3:12');await send(s);await wait(150);}
   if(when==='before the step')await start();await s.run('window.goes()');await s.screenShows(verse(6));await s.until('window.answer','the answer');if(when==='after the step')await start();await s.run('window.answer()');await s.screenShows(verse(third?12:7));await wait(300);
   const now=(await state()).live;assert.deepEqual([now.timer.running,now.timer.visible,now.lowerThird.visible],[true,true,true],when);
   await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{timer:{...now.timer,running:false,visible:false},lowerThird:{...now.lowerThird,visible:false},base:now.updated,updated:Date.now()},base:now.updated,clientNow:Date.now()})});
  }
 },
 'three sends pressed behind one another all go':async s=>{
  await s.run("window.only=/api\\/state/");await slow(s);await leave(s);await s.key('PageDown');await held(s);await s.press(card(7),2);await wait(80);await s.type('John 3:12');await send(s);await wait(150);await release(s);await s.screenShows(verse(12));await went(s,verse(6),verse(7),verse(12));
 },
 'a timer started while a song sent by its name is opened neither drops it nor hides it from the clicker':async s=>{
  const timer=async()=>{const {live}=await (await fetch(s.site+'api/state')).json();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{timer:{...live.timer,durationMs:live.timer.durationMs+60000,valueMs:live.timer.valueMs+60000},base:live.updated,updated:Date.now()},base:live.updated,clientNow:Date.now()})})).ok);await wait(200);};
  await s.tab('songs','#songQuery');await s.run('window.only=/songs\\/item/');await slow(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s);await timer();await release(s);await s.screenShows('Slow song words');
  await s.fresh();await slow(s);await s.song('slow');await send(s);await held(s);await timer();await leave(s);await s.key('PageDown');await s.screenShows(verse(6));await release(s);await wait(300);await went(s,verse(6));assert.equal(await s.run("document.querySelector('#preview').innerText.includes('Slow song words')"),false);
 },
 'a song or a Quick jump passage arriving after Esc does not take the cursor back, so B still hides':async s=>{
  const out=async(name,text)=>{assert.equal(await s.run('document.activeElement===document.body'),true,name+': the box was left');await release(s);await s.shows(text);await wait(200);assert.equal(await s.run('document.activeElement===document.body'),true,name+': the cursor stays out');await s.key('b');for(let i=0;i<60&&await s.onScreen();i++)await wait(25);assert.equal(await s.onScreen(),'',name+': hidden');};
  await s.tab('songs','#songQuery');await s.run('window.only=/songs\\/item/');await slow(s);await s.press('#songQuery');await s.key('ArrowDown');await s.until("document.querySelector('.song-hit.kb-active')",'the marked song');const name=await s.run("document.querySelector('.song-hit.kb-active').innerText.match(/Slow|Other|Unread/)[0]");await s.key('Enter');await held(s);await s.key('Escape');if(await s.run("document.activeElement?.id==='songQuery'"))await s.key('Escape');await out('song',name+' song words');
  await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.jump('John 3:12');await held(s);await s.key('Escape');await out('Quick jump',verse(12));
  // Left alone, the cursor is where the next search is typed.
  await s.fresh();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.jump('John 3:12');await held(s);await release(s);await s.shows(verse(12));await wait(150);assert.equal(await s.run('document.activeElement.id'),'referenceLookup');
  for(const keys of [0,CTRL,SHIFT]){await s.fresh();await s.tab('songs','#songQuery');await s.run('window.only=/songs\\/item/');await slow(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.key('Enter',keys);await held(s);await release(s);if(keys!==CTRL)await s.shows('Slow song words');else await s.until("document.querySelectorAll('.item-row').length===3",'the new item');await wait(150);assert.equal(await s.run('document.activeElement.id'),'songQuery','modifier '+keys);}
 },
 'Next verse waiting behind a clicker press does not go over a card of the On screen strip pressed after it':async s=>{
  // PageUp from the second verse is a slide step; from the first it asks for the verse before.
  for(const from of [6,5]){
   await s.fresh();await s.press(card(from),2);await s.screenShows(verse(from));await s.press('[data-action=deck-mode-live]');
   await s.run('window.only=/api\\/state/');await slow(s,'step');await leave(s);await s.key('PageUp');await held(s);await s.press('[data-action=verse-next]');await wait(60);await s.press('#deck [data-live-slide-id=passage-JHN-3-7]');await wait(60);
   await s.run("window.slow='';window.openGate('step')");await wait(900);assert.equal(await s.run('window.wentLive.at(-1)'),verse(7),'from verse '+from);
  }
 },
 'a lower third shown while a send is going up does not refuse the next one':async s=>{
  await s.run('window.only=/api\\/state/');await slow(s,'step');await s.press(card(6),2);await held(s);await s.run("window.slow=''");
  await s.press('[data-action=lower-toggle]');await wait(200);await s.press(card(7));await s.run('document.activeElement.blur()');await send(s);await wait(80);await s.run("window.openGate('step')");
  try{await s.screenShows(verse(7));}finally{await s.press('[data-action=lower-toggle]');await wait(150);}
 },
 'an arrow key pressed as a box closes under the cursor does not move the screen':async s=>{
  await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await s.press('[data-action=keep-passage]');await held(s);await s.tab('design','#brandLabel');await s.press('#brandLabel');await s.key('x');
  await release(s);await s.until("document.querySelectorAll('.item-row').length===3",'the new item');await wait(60);await s.key('ArrowLeft');await says(s,'What you were typing in has closed');await wait(300);await went(s);
 },
 'a step pressed after a card of the On screen strip goes on from it, and the card on screen counts while steps are on their way':async s=>{
  const start=async n=>{await s.fresh();await s.press(card(n),2);await s.screenShows(verse(n));await s.press('[data-action=deck-mode-live]');await s.run('window.only=/api\\/state/');await slow(s,'step');await leave(s);};
  const strip=n=>s.press('#deck [data-live-slide-id=passage-JHN-3-'+n+']').then(()=>wait(60)),ends=async n=>{await s.run("window.slow='';window.openGate('step')");await s.until('window.wentLive.at(-1)==='+js(verse(n)),verse(n)).catch(()=>{});await wait(900);assert.equal(await s.run('window.wentLive.at(-1)'),verse(n),js([await s.run('window.wentLive'),await s.seen()]));};
  await start(6);await s.key('PageUp');await held(s);await s.press('[data-action=verse-next]');await wait(60);await strip(7);await leave(s);await s.key('PageUp');await ends(6);
  await start(6);await s.key('PageDown');await held(s);await s.press('[data-action=verse-prev]');await wait(60);await strip(6);await leave(s);await s.key('PageUp');await ends(5);
  // A verse step and a slide step, both pressed while the card is still on its way.
  await start(5);await s.press('#verseNav [data-action=verse-prev]');await held(s);await strip(7);await s.press('#verseNav [data-action=verse-next]');await leave(s);await s.key('PageDown');await ends(9);
 },
 'words cleared from the phone while a step waits for something being sent stay cleared':async s=>{
  const behind={'Next verse':()=>s.press('#verseNav [data-action=verse-next]'),'PageDown':()=>s.key('PageDown')};
  for(const [name,press] of Object.entries(behind)){
   await s.fresh();await s.run("window.answer=null;{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   await leave(s);await press();await s.screenShows(verse(6));await s.until('window.answer','the step');await press();await s.run('window.only=/bibles\\/passage/');await slow(s);await s.type('John 3:12');await send(s);await held(s);
   await s.run('window.answer()');await wait(150);const {live}=await (await fetch(s.site+'api/state')).json();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{clearText:true,base:live.updated,updated:Date.now()},base:live.updated})})).ok);await wait(150);
   await s.run('window.broken=true');await release(s);await wait(500);const now=(await (await fetch(s.site+'api/state')).json()).live;assert.deepEqual([now.clearText,now.slides[now.index].text],[true,verse(6)],name);
  }
 },
 'a verse given up for the clicker or a card does not come into the preview later':async s=>{
  const start=async()=>{await s.fresh();await s.press(card(7),2);await s.screenShows(verse(7));await wait(700);await s.press('[data-action=deck-mode-live]');await s.run('window.only=/bibles\\/passage/');await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);await leave(s);};
  for(const [name,go] of Object.entries({'the clicker':()=>s.key('PageUp'),'a card':()=>s.press('#deck [data-live-slide-id=passage-JHN-3-6]')})){
   await start();await go();await s.screenShows(verse(6));await release(s);await wait(400);assert.match(await s.run("document.querySelector('#preview').innerText"),/Sample verse 7\./,name);assert.equal(await s.run("document.querySelectorAll('.lookup-busy,[data-action=verse-next][disabled]').length"),0,name);
   // Next verse works again at once.
   await s.press('#verseNav [data-action=verse-next]');await s.screenShows(verse(7));
  }
 },
 'a lower third taken off while a verse past the passage loads stays off, here and on the companion':async s=>{
  const third=async()=>(await (await fetch(s.site+'api/state')).json()).live.lowerThird.visible,shown=()=>s.run("document.querySelector('#lowerSwitch').getAttribute('aria-pressed')");
  await s.press(card(7),2);await s.screenShows(verse(7));if(await shown()!=='true')await s.press('#lowerSwitch');await s.until("document.querySelector('#lowerSwitch').getAttribute('aria-pressed')==='true'",'the lower third');await wait(700);
  await s.run('window.only=/bibles\\/passage/');await slow(s);await leave(s);await s.key('PageDown');await held(s);await s.press('#lowerSwitch');await s.until("document.querySelector('#lowerSwitch').getAttribute('aria-pressed')==='false'",'the lower third to go');
  await release(s);await s.screenShows(verse(8));await wait(200);assert.deepEqual([await third(),await shown()],[false,'false']);
  await leave(s);await s.key('PageDown');await s.screenShows(verse(9));await wait(200);assert.deepEqual([await third(),await shown()],[false,'false'],'after the next step');
 },
 'Next verse under LIVE leaves a song being opened alone, and gives up one being sent with a word':async s=>{
  await s.tab('songs','[data-action=song-peek]');await slow(s);await s.song('slow');await held(s);await s.press('#verseNav [data-action=verse-next]');await s.screenShows(verse(6));await release(s);await s.shows('Slow song words');await went(s,verse(6));
  await s.fresh();await s.tab('songs','[data-action=song-peek]');await slow(s);await s.song('other');await leave(s);await send(s);await held(s);await s.press('#verseNav [data-action=verse-next]');await says(s,'The song was not sent');await s.screenShows(verse(6));await release(s);await wait(300);await went(s,verse(6));
 },
 'Shift+Enter pressed again after a lower third change is still the same press':async s=>{
  await s.tab('songs','#songQuery');await s.run('window.only=/songs\\/item/');await slow(s);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await held(s);await s.run("window.told=[];new MutationObserver(()=>window.told.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,subtree:true,characterData:true});document.querySelector('#lowerSwitch').click()");await wait(200);
  await send(s);await wait(100);await release(s);await s.screenShows('Slow song words');await wait(200);await went(s,'Slow song words');assert.equal((await s.run('window.told')).some(t=>/Nothing was sent/.test(t)),false);await s.press('#lowerSwitch');await wait(150);
 },
 'a clicker press on the last slide of a song neither moves nor drops a verse that is still loading':async s=>{
  for(const [name,held_] of [['soon',150],['after more than a second',1300]]){
   await s.fresh();await s.song('slow');await s.shows('Slow song words');await send(s);await s.screenShows('Slow song words');await s.tab('passage','#referenceLookup');await s.press('.item-li:nth-child(2) [data-action=item-open]');await s.shows(verse(5));await s.press(card(7));await s.shows(verse(7));
   await s.run('window.only=/bibles\\/passage/');await slow(s);await s.press('[data-action=verse-next]');await held(s);await leave(s);await s.key('PageDown');await wait(held_);await release(s);await s.screenShows(verse(8));await wait(400);assert.equal(await s.run('window.wentLive.at(-1)'),verse(8),name);
  }
 },
 'a lit word cleared while the next verse loads stays cleared':async s=>{
  const state=async()=>(await (await fetch(s.site+'api/state')).json()).live,light=async highlights=>{const live=await state();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{highlights:{highlights,highlightWords:highlights.map(h=>h.word)},base:live.updated,updated:Date.now()},base:live.updated})})).ok);await wait(200);};
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(700);await light([{word:'verse',color:'#ffd54a'}]);assert.equal((await state()).style.highlights.length,1,'lit');
  await s.run('window.only=/bibles\\/passage/');await slow(s);await leave(s);await s.key('PageDown');await held(s);await light([]);await release(s);await s.screenShows(verse(8));await wait(150);assert.deepEqual((await state()).style.highlights,[]);
 },
 'Shift+Enter pressed again once a step from before it has landed is still the same press':async s=>{
  await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await s.run('window.only=/api\\/state/');await slow(s,'step');await leave(s);await s.key('PageDown');await held(s);
  await s.run('window.only=/songs\\/item/');await slow(s);await s.press('#songQuery');await send(s);await held(s,2);await s.run("window.told=[];new MutationObserver(()=>window.told.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,subtree:true,characterData:true});window.openGate('step')");await s.screenShows(verse(6));await wait(150);
  await send(s);await wait(100);await release(s);await s.screenShows('Slow song words');await wait(200);await went(s,verse(6),'Slow song words');assert.equal((await s.run('window.told')).some(t=>/Nothing was sent/.test(t)),false);
 },
 'a lower third that comes back by itself with a new slide is shown as on here too':async s=>{
  const state=async()=>(await (await fetch(s.site+'api/state')).json()).live,set=async lowerThird=>{const live=await state();assert.ok((await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{lowerThird:{...live.lowerThird,...lowerThird},base:live.updated,updated:Date.now()},base:live.updated})})).ok);};
  const before=(await state()).lowerThird;await set({visible:true,autoHideSeconds:1});await s.until("document.querySelector('#lowerSwitch').getAttribute('aria-pressed')==='false'",'the lower third to hide by itself');
  await s.type('John 3:12');await send(s);await s.screenShows(verse(12));await wait(150);assert.deepEqual([(await state()).lowerThird.visible,await s.run("document.querySelector('#lowerSwitch').getAttribute('aria-pressed')")],[true,'true']);await set(before);await wait(150);
 },
 'a passage from an online Bible that arrives while a Hide is being tried again does not replace it':async s=>{
  await s.run("{const f=window.fetch;window.lose=false;window.fetch=async(u,o)=>{if(window.lose&&String(o?.body).includes('\"blank\":true'))throw new TypeError('Failed to fetch');if(!String(u).includes('bible-api.com'))return f(u,o);window.asked=true;await new Promise(go=>window.goes=go);const n=+/3:(\\d+)/.exec(decodeURIComponent(String(u)))[1],text='Online verse '+n+'.';return new Response(JSON.stringify({reference:'John 3:'+n,translation_id:'web',verses:[{book_id:'JHN',book_name:'John',chapter:3,verse:n,text}],text}),{status:200});};}");
  await s.inList('web');await wait(200);if(await s.run('!!window.asked')){await s.run('window.goes()');await wait(200);await s.run('window.asked=false');}
  await s.type('John 3:14');await send(s);await s.until('window.asked','the online Bible');await leave(s);await s.run('window.lose=true');await s.key('b');await says(s,'Hide not confirmed yet');await s.key('Tab');await wait(60);await s.run('window.goes()');await wait(300);await s.run('window.lose=false');
  await s.until("document.querySelector('#liveTally').textContent.includes('HIDDEN')||document.querySelector('#toast').textContent==='The screen is hidden.'",'the Hide');await wait(200);const {live}=await (await fetch(s.site+'api/state')).json();assert.deepEqual([live.blank,await s.run('window.wentLive.includes(\'Online verse 14.\')')],[true,false]);
 },
 'a clicker press while a song from the song box is already going up goes on from it, and does not say it was not sent':async s=>{
  await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await s.run("window.told=[];new MutationObserver(()=>window.told.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,subtree:true,characterData:true});window.only=/api\\/state/");await slow(s,'answer');
  await send(s);await held(s);await leave(s);await s.key('PageDown');await wait(150);await s.run("window.slow='';window.openGate('answer')");await s.screenShows('Slow song words');await wait(400);
  assert.equal((await s.run('window.told')).some(t=>/not sent/.test(t)),false,js(await s.run('window.told')));await went(s,'Slow song words');
 },
 'a verse or song asked for before a Hide that is being tried again stays off, and one asked for again after it goes up':async s=>{
  const next='[data-action=verse-next]',lossy="{const f=window.fetch;window.fetch=async(u,o)=>{if(window.lose&&String(o?.body).includes('\"blank\":true'))throw new TypeError('Failed to fetch');return f(u,/api\\/state/.test(String(u))?o:{...o,signal:undefined});};}";
  const past=async()=>{await s.key('PageDown');await s.screenShows(verse(6));await s.key('PageDown');await s.screenShows(verse(7));await wait(150);await slow(s);};
  // A Hide stops the lookups that are out. These have their answer on the way already.
  const cases={
   'the verse after the passage':[async()=>{await past();await s.key('PageDown');},()=>s.key('Tab'),''],
   'Next verse':[async()=>{await past();await s.press(next);},()=>s.key('Tab'),''],
   'Next verse, pressed again':[async()=>{await past();await s.press(next);},()=>s.press(next),verse(8)],
   'a song, sent again':[async()=>{await slow(s);await s.song('slow');await send(s);},()=>send(s),'Slow song words'],
   'a song from the song box, sent again':[async()=>{await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await slow(s);await send(s);},async()=>{await s.press('#songQuery');await send(s);},'Slow song words'],
  };
  for(const [name,[ask,after,goes]] of Object.entries(cases)){
   await s.fresh();await s.run(lossy);await ask();await held(s);await leave(s);const before=await s.onScreen();await s.run('window.lose=true');await s.key('b');await says(s,'Hide not confirmed yet');await after();await wait(80);await release(s);
   if(goes){await s.screenShows(goes);await wait(150);await s.run('window.lose=false');await wait(300);}
   else{await wait(300);await s.run('window.lose=false');await s.until("document.querySelector('#liveTally').textContent.includes('HIDDEN')||document.querySelector('#toast').textContent==='The screen is hidden.'",name+': the Hide');await wait(200);}
   const {live}=await (await fetch(s.site+'api/state')).json();assert.deepEqual([name,live.blank,live.slides[live.index].text.includes(goes||before)],[name,!goes,true]);
  }
 },
 'a clicker press on the last slide of a song, with the answer to the step there still out, leaves a song or passage being sent alone':async s=>{
  const late="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"index\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,ask,goes] of [['song',async()=>{await s.song('slow');await send(s);},'Slow song words'],['passage',async()=>{await s.type('John 3:12');await send(s);},verse(12)]]){
   await s.fresh();await s.song('other');await s.shows('Other song words');await send(s);await s.screenShows('Other song words');await wait(150);await leave(s);await s.run(late);
   await s.key('PageDown');await s.until("window.answer&&document.querySelector('#liveStage').innerText.includes('Other chorus words')",'the last slide, not answered yet');
   await slow(s);await ask();await held(s);await leave(s);await s.key('PageDown');await wait(80);await release(s);await wait(150);await s.run('window.answer()');await s.screenShows(goes);await wait(200);
   assert.equal(await s.onScreen(),goes,name);
  }
  // The same when that slide was up already and has just been sent again.
  await s.fresh();await s.song('other');await s.shows('Other song words');await wait(600);await s.press('[data-action=song-peek-section][data-section=Chorus]');await s.shows('Other chorus words');await send(s);await s.screenShows('Other chorus words');await wait(150);await leave(s);
  await s.run(late.replace('\\"index\\"','\\"live(Op)?\\"'));await s.press('[data-action=send]');await s.until('window.answer','the answer');await slow(s);await s.song('slow');await send(s);await held(s);await leave(s);await s.key('PageDown');await wait(80);
  await release(s);await wait(150);await s.run('window.answer()');await s.screenShows('Slow song words');await wait(200);assert.equal(await s.onScreen(),'Slow song words');
 },
 'Shift+Enter pressed again in the song box before the answer to the first sends the song once':async s=>{
  await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);
  await s.run("window.posts=0;{const f=window.fetch;window.fetch=(u,o)=>{if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body)))window.posts++;return f(u,o);};}window.only=/api\\/state/");await slow(s);
  await send(s);await held(s);await send(s);await wait(150);await release(s);await s.screenShows('Slow song words');await wait(400);assert.equal(await s.run('window.posts'),1);
 },
 'a song given up for the slide already on screen, sent again, says nothing over that send':async s=>{
  await slow(s);await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await send(s);await held(s);await s.press(card(5),2);await says(s,'Sent');await wait(150);
  await release(s);await wait(400);assert.doesNotMatch((await s.seen()).toast,/Nothing was sent/);await s.screenShows(verse(5));
 },
 'Shift+Enter pressed again in the song box after a clicker press or a move from the phone puts the song back':async s=>{
  const late="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,move] of [['the clicker',()=>s.key('PageDown')],['the phone',()=>s.elsewhere(1)]]){
   await s.fresh();await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'other'});await wait(400);await s.run(late);await send(s);
   await s.until("window.answer&&document.querySelector('#liveStage').innerText.includes('Other song words')",'the song, not answered yet');await move();await wait(120);
   if(name==='the phone')await s.until("document.querySelector('#liveStage').innerText.includes('Other chorus words')",'the chorus');
   await send(s);await wait(120);await s.run('window.answer()');await wait(700);assert.deepEqual([name,await s.onScreen()],[name,'Other song words']);
  }
 },
 'a step pressed after a Hide goes on from the hidden slide, though the answer to the step before is still out':async s=>{
  const late="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  const state=async()=>(await (await fetch(s.site+'api/state')).json()).live,next='#verseNav [data-action=verse-next]';
  for(const [name,first,then] of [['verse, clicker',()=>s.press(next),()=>s.key('PageDown')],['verse, verse',()=>s.press(next),()=>s.press(next)],['clicker, verse',()=>s.key('PageDown'),()=>s.press(next)]]){
   await s.fresh();await s.run(late);await first();await s.until("window.answer&&document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the first step, not answered yet');await s.key('b');for(let i=0;i<80&&!(await state()).blank;i++)await wait(25);assert.equal((await state()).blank,true,name+': the Hide');await wait(60);
   await then();await wait(60);await s.run('window.answer()');await wait(500);const live=await state();assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,true,verse(7)]);
  }
 },
 'a step waiting for a send that a Hide cut off does not go over what the phone has done since':async s=>{
  const state=async()=>(await (await fetch(s.site+'api/state')).json()).live,phone=async op=>{const live=await state(),a=await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:live.updated,updated:Date.now()},base:live.updated})});assert.ok(a.ok&&!(await a.json()).superseded);};
  for(const [name,then] of [['verse',()=>s.press('#verseNav [data-action=verse-next]')],['clicker',()=>s.key('PageDown')]]){
   await s.fresh();await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise((_,no)=>{window.sending=true;o.signal.addEventListener('abort',()=>{window.cut=()=>no(o.signal.reason);});});return f(u,o);};}");
   await s.press(card(7),2);await s.until('window.sending','the send');await s.key('b');for(let i=0;i<80&&!(await state()).blank;i++)await wait(25);assert.equal((await state()).blank,true,name+': the Hide');await wait(60);await then();
   await phone({blank:false,blankBlack:false});await phone({clearText:true});await s.until('window.cut','the send to be cut off');await wait(100);await s.run('window.cut()');await wait(700);const live=await state();assert.deepEqual([name,live.clearText,live.index],[name,true,0]);
  }
 },
 'a Blackout pressed while Show waits for the answer to a step stands':async s=>{
  const late="{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,step] of [['verse',()=>s.press('#verseNav [data-action=verse-next]')],['clicker',()=>s.key('PageDown')]]){
   await s.fresh();await s.key('b');await liveIs(s,x=>x.blank,name+': the Hide');await wait(60);await s.run(late);await step();await s.until('window.answer','the step, not answered yet');
   await s.key('b');await wait(60);await s.key('B',SHIFT,'KeyB');await liveIs(s,x=>x.blankBlack,name+': the Blackout');await wait(60);await s.run('window.answer()');await wait(500);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.blankBlack],[name,true,true]);
  }
 },
 'Clear words pressed while a Hide is being tried again keeps a song asked for before it off the screen':async s=>{
  await s.run("{const f=window.fetch;window.lose=true;window.fetch=async(u,o)=>{if(window.lose&&String(o?.body).includes('\"blank\":true'))throw new TypeError('Failed to fetch');return f(u,o);};}");
  await s.key('b');await says(s,'Hide not confirmed yet');await slow(s);await s.song('slow');await send(s);await held(s);await leave(s);await s.key('F2');await wait(60);await release(s);await wait(400);
  assert.equal(await s.onScreen(),verse(5));await s.run('window.lose=false');await liveIs(s,x=>x.blank,'the Hide');
 },
 'the warning that a Hide did not get through is not covered by what was asked for before it':async s=>{
  const lossy="{const f=window.fetch;let n=0;window.lose=true;window.fetch=async(u,o)=>{const body=String(o?.body);if(window.lose&&body.includes('\"blank\":true'))throw new TypeError('Failed to fetch');if(window.hold&&o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(body)&&!n++){await new Promise(done=>window.go=done);const r=await f(u,{...o,signal:undefined});await new Promise(done=>window.answer=done);return r;}return f(u,o);};}";
  const warned=()=>s.run("document.querySelector('#toast.visible')?.textContent||''"),changed=/^The screen changed before the hide reached it/;
  for(const [name,step] of [['verse',()=>s.press('#verseNav [data-action=verse-next]')],['clicker',()=>s.key('PageDown')]]){
   await s.fresh();await s.run('window.hold=true');await s.run(lossy);await step();await s.until('window.go','the step');await s.key('b');await says(s,'Hide not confirmed yet');await s.run('window.go()');await says(s,'The screen changed before');await s.until('window.answer','its answer');await s.run('window.answer()');
   await wait(300);assert.match(await warned(),changed,name);await s.run("document.querySelector('#lowerSwitch').click()");await wait(300);assert.match(await warned(),changed,name+', then the lower third');
  }
  await s.fresh();await slow(s);await s.song('slow');await send(s);await held(s);await leave(s);await s.run('window.hold=false');await s.run(lossy);await s.key('b');await says(s,'Hide not confirmed yet');await wait(250);await s.elsewhere(1);await says(s,'The screen changed before');
  await release(s);await wait(400);assert.match(await warned(),changed,'a song');assert.equal(await s.onScreen(),verse(6));
 },
 'what is asked for on a hidden screen, or again after Hide and Show, goes up once it is here':async s=>{
  const hide=async()=>{await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);},show=async()=>{await leave(s);await s.key('b');await liveIs(s,x=>!x.blank,'Show');await wait(100);};
  const last=async()=>{await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);},next=async()=>{await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);};
  const song=async()=>{await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await slow(s);await send(s);await held(s);};
  const cases={
   'Next verse, then Shift+Enter':[async()=>{await last();await hide();await next();await leave(s);await send(s);},verse(8)],
   'Next verse, then Show':[async()=>{await last();await hide();await next();await show();},verse(8)],
   'a song, then Show':[async()=>{await hide();await song();await show();},'Slow song words'],
   'a song, Hide, Show, then the same song again':[async()=>{await song();await hide();await show();await s.press('#songQuery');await send(s);},'Slow song words'],
  };
  for(const [name,[work,goes]] of Object.entries(cases)){await s.fresh();await answersOnTheWay(s);await work();await wait(60);await release(s);await wait(500);assert.deepEqual([name,(await s.onScreen()).trim()],[name,goes]);}
 },
 'a card pressed after a Hide that got no answer goes up, though the Hide is tried again before the step in front of it is answered':async s=>{
  await s.press('[data-action=deck-mode-live]');await wait(80);
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const body=String(o?.body);if(window.lose&&body.includes('\"blank\":true'))throw new TypeError('Failed to fetch');const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(body)&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await s.key('PageDown');await s.until("window.answer&&document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the step, not answered yet');await s.run('window.lose=true');await s.key('b');await says(s,'Hide not confirmed yet');
  await s.press('#deck [data-live-slide-id=passage-JHN-3-7]');await s.run('window.lose=false');await wait(1800);await s.run('window.answer()');await wait(400);await s.press('[data-action=deck-mode-item]');assert.equal((await s.onScreen()).trim(),verse(7));
 },
 'a clicker press after a Hide moves the hidden screen, though a verse asked for before the Hide was still loading':async s=>{
  await answersOnTheWay(s);await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);
  await s.key('PageDown');await wait(100);await release(s);await wait(600);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(8)]);assert.match((await s.seen()).toast,/^The screen is hidden/);
 },
 'a verse step pressed after two clicker steps goes on from the second, though the answers are late':async s=>{
  const late="{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body)))await new Promise(done=>setTimeout(done,120));return r;};}";
  for(const [name,steps,goes] of [['forward',['PageDown','PageDown'],verse(8)],['and back',['PageDown','PageUp'],verse(6)]]){
   await s.fresh();await s.run(late);for(const step of steps)await s.key(step);await s.press('#verseNav [data-action=verse-next]');await wait(1100);assert.deepEqual([name,(await s.onScreen()).trim()],[name,goes]);
  }
 },
 'Shift+Enter while a verse goes up behind a hidden screen shows it once that is answered':async s=>{
  await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(60);
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await s.press('#verseNav [data-action=verse-next]');await s.until('window.answer','the verse, not answered yet');await leave(s);await send(s);await says(s,'Still loading');await s.run('window.answer()');await s.screenShows(verse(6));await wait(200);assert.equal((await s.onScreen()).trim(),verse(6));assert.match((await s.seen()).toast,/^Sent|now on screen/);
 },
 'what was asked for on a hidden screen goes up though it is here before the answer to Show':async s=>{
  const late="{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,/api\\/state/.test(String(u))?o:{...o,signal:undefined});if(String(o?.body).includes('\"blank\":false')&&!window.answer)await new Promise(done=>window.answer=done);return r;};}";
  const next=async()=>{await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await hide();await slow(s);await s.press('#verseNav [data-action=verse-next]');await held(s);},hide=async()=>{await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);};
  const song=async()=>{await hide();await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await slow(s);await send(s);await held(s);};
  for(const [name,ask,goes] of [['verse',next,verse(8)],['song',song,'Slow song words']]){
   await s.fresh();await ask();await s.run(late);await leave(s);await s.key('b');await s.until("window.answer&&!document.querySelector('#liveTally').textContent.includes('HIDDEN')",name+': Show, not answered yet');await wait(60);
   await release(s);await wait(200);await s.run('window.answer()');await wait(500);assert.deepEqual([name,(await s.onScreen()).trim()],[name,goes]);
  }
 },
 'in the web studio a verse asked for before Hide and Show stays off':async s=>{
  // The web studio has no companion: it looks verses up online and holds its own screen.
  const web="{const f=window.fetch;window.held=0;window.fetch=async(u,o)=>{u=String(u);if(u.includes('/api/'))return new Response('',{status:404});if(!u.includes('bible-api.com'))return f(u,o);window.held++;await new Promise(done=>window.arrive=done);const verse=Number(u.split('?')[0].slice(-2)),text='Web verse '+verse+'.';return new Response(JSON.stringify({reference:'John 3:'+verse,text,verses:[{book_id:'JHN',book_name:'John',chapter:3,verse,text}]}),{headers:{'Content-Type':'application/json'}});};}";
  const {identifier}=await s.cdp('Page.addScriptToEvaluateOnNewDocument',{source:web});
  const start=await liveNow(s);
  try{
   const live=()=>s.run("JSON.parse(localStorage.getItem('wordlight-live'))").then(x=>[x.blank,x.slides[x.index]?.text.trim()]),turnTo=async(blank,what)=>{await leave(s);await s.key('b');for(let i=0;i<80&&(await live())[0]!==blank;i++)await wait(25);assert.equal((await live())[0],blank,what);};
   await s.cdp('Page.navigate',{url:s.site});await s.until("document.readyState==='complete'&&!document.querySelector('[data-action=settings-open]')&&document.querySelector('#deck [data-slide=passage-JHN-3-5]')&&document.querySelector('#referenceLookup')",'the web studio');for(const again of [false,true]){
    if(!again)await s.press(card(5),2);await wait(200);assert.deepEqual(await live(),[false,verse(5)]);await s.run('window.held=0');
    await s.type(again?'John 3:13':'John 3:12');await send(s);await held(s);await turnTo(true,'the Hide');await turnTo(false,'Show');if(again){await s.press('#referenceLookup');await send(s);}
    await s.run('window.arrive()');await wait(500);assert.deepEqual([again,...await live()],[again,false,again?'Web verse 13.':verse(5)]);
   }
   // Next and Previous slide are newer than a passage still loading, though the screen is back where it was.
   await s.cdp('Page.navigate',{url:s.site+'manifest.webmanifest'});await s.until("location.pathname!=='/'",'the studio to close');await s.run("localStorage.setItem('wordlight-live',"+js(js({...start,updated:Date.now()}))+")");
   await s.cdp('Page.navigate',{url:s.site});await s.until("document.readyState==='complete'&&document.querySelector('#referenceLookup')&&document.querySelector('.item-row')",'the web studio');assert.deepEqual(await live(),[false,verse(5)]);
   await s.run('window.held=0');await s.type('John 3:14');await send(s);await held(s);await leave(s);await s.key('PageDown');await wait(150);assert.deepEqual(await live(),[false,verse(6)]);await s.key('PageUp');await wait(150);assert.deepEqual(await live(),[false,verse(5)]);
   await s.run('window.arrive()');await wait(500);assert.deepEqual(await live(),[false,verse(5)]);
  }finally{await s.cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier});await s.reload();}
 },
 'a verse, passage or song asked for after a Hide that got no answer goes up, though the Hide gets through before it is here':async s=>{
  const last=async()=>{await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);};
  const cases={
   'a song':[null,async()=>{await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);await slow(s);await send(s);},'Slow song words',false],
   'a passage':[null,async()=>{await slow(s);await s.type('John 3:12');await send(s);},verse(12),false],
   'Next verse':[last,async()=>{await slow(s);await s.press('#verseNav [data-action=verse-next]');},verse(8),true],
  };
  for(const [name,[first,ask,goes,blank]] of Object.entries(cases)){
   await s.fresh();await first?.();await s.run("{const f=window.fetch;window.lose=true;window.fetch=async(u,o)=>{if(window.lose&&String(o?.body).includes('\"blank\":true'))throw new TypeError('Failed to fetch');return f(u,o);};}");
   await leave(s);await s.key('b');await says(s,'Hide not confirmed yet');await ask();await held(s);await s.run('window.lose=false');await liveIs(s,x=>x.blank,name+': the Hide');await wait(150);
   await release(s);await liveIs(s,x=>x.blank===blank&&x.slides[x.index].text.trim()===goes,name).catch(()=>{});await wait(500);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,blank,goes]);
  }
 },
 'a passage asked for on a hidden screen goes up after Show, though the lower third was changed in between':async s=>{
  await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);await answersOnTheWay(s);await slow(s);await s.type('John 3:12');await send(s);await held(s);const on=(await liveNow(s)).lowerThird.visible;
  await s.run("document.querySelector('#lowerSwitch').click()");await liveIs(s,x=>x.lowerThird.visible!==on,'the lower third');await wait(100);await leave(s);await s.key('b');await liveIs(s,x=>!x.blank,'Show');await wait(100);await release(s);await wait(500);assert.equal((await s.onScreen()).trim(),verse(12));
 },
 'a verse step that a Hide has dropped says nothing when the step in front of it is answered':async s=>{
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await s.key('PageDown');await s.until("window.answer&&document.querySelector('#liveStage').innerText.includes('Sample verse 6.')",'the step, not answered yet');await s.press('#verseNav [data-action=verse-next]');await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(100);
  await s.run('window.answer()');await wait(300);assert.doesNotMatch((await s.seen()).toast||'',/just changed/);const live=await liveNow(s);assert.deepEqual([live.blank,live.index],[true,1]);
 },
 'a step pressed after Show goes up shown, though a step before it or the Show itself is not answered yet':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]'),click=()=>s.key('PageDown'),hide=async()=>{await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(100);};
  const late="{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,first,then] of [['clicker, Show, verse',click,next],['verse, Show, clicker',next,click],['clicker, Show, clicker',click,click]]){
   await s.fresh();await hide();await s.run(late);await first();await s.until('window.answer','the first step, not answered yet');await s.key('b');await wait(60);await then();await wait(60);await s.run('window.answer()');await liveIs(s,x=>!x.blank&&x.slides[x.index].text.trim()===verse(7),name);await wait(300);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(7)]);
  }
  // The Show takes a while to reach Wordlight.
  for(const [name,then] of [['Show, verse',next],['Show, clicker',click]]){
   await s.fresh();await hide();await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":false'))await new Promise(done=>setTimeout(done,200));return f(u,o);};}");await s.key('b');await wait(40);await then();await liveIs(s,x=>!x.blank&&x.slides[x.index].text.trim()===verse(6),name);await wait(300);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(6)]);
  }
 },
 'Hide, Blackout or Clear words pressed twice while the first waits to show the screen again leaves it as it was':async s=>{
  const late="{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,key,is] of [['Hide',()=>s.key('b'),x=>x.blank&&!x.blankBlack],['Blackout',()=>s.key('B',SHIFT,'KeyB'),x=>x.blank&&x.blankBlack]]){
   await s.fresh();await key();await liveIs(s,is,name);await wait(80);await s.run(late);await s.key('PageDown');await s.until('window.answer','the step, not answered yet');await key();await wait(60);await key();await wait(60);await s.run('window.answer()');await wait(500);assert.ok(is(await liveNow(s)),name+', behind a step');
   // The Show is on its way already.
   await s.fresh();await key();await liveIs(s,is,name);await wait(80);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":false')&&!window.sent){window.sent=true;await new Promise(done=>setTimeout(done,250));}return f(u,o);};}");await key();await s.until('window.sent','the Show');await wait(60);await key();await wait(900);assert.ok(is(await liveNow(s)),name+', with the Show on its way');
  }
 },
 'a verse step dropped by a Hide does not cover the warning about that Hide when the send in front of it is cut off':async s=>{
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blank\":true'))throw new TypeError('Failed to fetch');if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(body)&&!n++)await new Promise((_,no)=>{window.sending=true;o.signal.addEventListener('abort',()=>no(o.signal.reason));});return f(u,o);};}");
  await s.press(card(7),2);await s.until('window.sending','the send');await s.press('#verseNav [data-action=verse-next]');await leave(s);await s.key('b');await says(s,'Hide not confirmed yet');await wait(900);assert.match(await s.run("document.querySelector('#toast.visible')?.textContent||''"),/^Hide not confirmed yet/);
 },
 'a verse step that is here while Show has not reached Wordlight yet does not hide the screen again':async s=>{
  const before="{const f=window.fetch;window.go=null;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":false')&&!window.go)await new Promise(done=>window.go=done);return f(u,o);};}";
  for(const [name,step] of [['Next verse',()=>s.press('#verseNav [data-action=verse-next]')],['clicker',async()=>{await leave(s);await s.key('PageDown');}]]){
   await s.fresh();await answersOnTheWay(s);await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);
   await s.run(before);await slow(s);await step();await held(s);await leave(s);await s.key('b');await s.until('window.go',name+': Show, on its way');await release(s);await wait(200);await s.run('window.go()');await wait(600);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(8)]);
  }
 },
 'a Show taken back on its way does not hide what was sent after that':async s=>{
  const before="{const f=window.fetch;window.go=null;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":false')&&!window.go)await new Promise(done=>window.go=done);return f(u,o);};}";
  const passage=async()=>{await slow(s);await s.type('John 3:12');await send(s);await held(s);};
  for(const [name,then,goes] of [['a card',()=>s.press(card(7),2),verse(7)],['a passage still loading',passage,verse(12)]]){
   await s.fresh();await answersOnTheWay(s);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(100);
   await s.run(before);await s.key('b');await s.until('window.go','Show, on its way');await s.key('b');await wait(60);await then();await wait(100);await s.run('window.go()');await wait(400);if(then===passage){assert.equal((await liveNow(s)).blank,true,'hidden after all');await release(s);}
   await wait(700);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,goes]);
  }
 },
 'Hide, Blackout or Clear words pressed three times shows the screen, and four times does not, though the first Show is not answered yet':async s=>{
  const part={Hide:x=>x.blank,Blackout:x=>x.blank&&x.blankBlack,'Clear words':x=>x.clearText};
  for(const [name,key] of [['Hide',()=>s.key('b')],['Blackout',()=>s.key('B',SHIFT,'KeyB')],['Clear words',()=>s.run("document.querySelector('[data-action=clear-text]').click()")]])for(const more of [2,3]){
   const is=part[name];await s.fresh();await leave(s);await key();await liveIs(s,is,name);await wait(100);
   await s.run("{const f=window.fetch;window.sent=0;window.fetch=async(u,o)=>{if(/\"(blank|clearText)\":false/.test(String(o?.body))&&!window.sent++)await new Promise(done=>setTimeout(done,300));return f(u,o);};}");
   await key();await s.until('window.sent',name+': Show, on its way');for(let n=0;n<more;n++){await wait(40);await key();}
   await wait(900);assert.equal(!!is(await liveNow(s)),more===3,name+' pressed '+(more+1)+' times more');
  }
 },
 'the newest of Show, Hide, Blackout and Clear words decides, on a Show that is late or behind a step':async s=>{
  const b=()=>s.key('b'),black=()=>s.key('B',SHIFT,'KeyB'),words=()=>s.key('F2'),now=x=>[!!x.blank,!!x.blankBlack,!!x.clearText];
  const lateShow="{const f=window.fetch;window.sent=0;window.fetch=async(u,o)=>{if(/\"(blank|clearText)\":false/.test(String(o?.body))&&!window.sent++)await new Promise(done=>setTimeout(done,250));return f(u,o);};}";
  const lateStep=before=>"{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const hold=o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!window.answer,wait=()=>new Promise(done=>window.answer=done);if(hold&&"+before+")await wait();const r=await f(u,o);if(hold&&!"+before+")await wait();return r;};}";
  // The step has not reached Wordlight yet, or only its answer is late. It brings cleared words back either way, so pressing Clear words then starts over.
  for(const [name,first,keys,is] of [
   ['Blackout, Show, Blackout',black,[b,black],[true,true,false]],
   ['Hide, Show with the Blackout key, Hide',black,[black,b],[true,false,false]],
   ['Clear words twice',words,[words,words],[false,false,true]],
   ['Clear words three times',words,[words,words,words],[false,false,false]],
   ['Hide three times',b,[b,b,b],[false,false,false]],
   ['Blackout three times',black,[black,black,black],[false,false,false]],
  ])for(const behind of ['','before','after']){
   await s.fresh();await leave(s);await first();await liveIs(s,x=>x.blank||x.clearText,name);await wait(120);
   await s.run(behind?lateStep(behind==='before'):lateShow);if(behind){await s.key('PageDown');await s.until('window.answer','the step');}
   for(const key of keys){await key();await wait(45);}
   if(behind)await s.run('window.answer()');await wait(700);assert.deepEqual([name,behind,...now(await liveNow(s))],[name,behind,...is.slice(0,2),first===words&&behind?!is[2]:is[2]]);
  }
 },
 'a verse step or a card pressed after Show, behind a step, goes up shown':async s=>{
  const late="{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const live=o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body));if(live&&window.answer&&/\"live\":/.test(String(o.body)))await new Promise(done=>setTimeout(done,60));const r=await f(u,o);if(live&&!window.answer)await new Promise(done=>window.answer=done);return r;};}";
  const next=()=>s.press('#verseNav [data-action=verse-next]');
  for(const [name,first,then] of [['verse, Show, verse',next,next],['clicker, Show, card',()=>s.key('PageDown'),()=>s.press(card(7),2)]]){
   await s.fresh();await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(120);await s.run(late);await first();await s.until('window.answer','the first, not answered yet');
   await leave(s);await s.key('b');await wait(60);await then();await wait(60);await s.run('window.answer()');await wait(800);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(7)]);
  }
 },
 'a card or a clicker press right after a Hide goes up, though the Hide is not answered yet':async s=>{
  for(const [name,then,blank,goes] of [['card',()=>s.press(card(7),2),false,verse(7)],['clicker',()=>s.key('PageDown'),true,verse(6)]]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":true')&&!window.sent){window.sent=true;await new Promise(done=>setTimeout(done,300));}return r;};}");
   await s.key('b');await s.until('window.sent','the Hide');await then();await wait(900);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,blank,goes]);
  }
 },
 'a song or a second verse step that a Hide has dropped says nothing over it':async s=>{
  await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true'))throw new TypeError('Failed to fetch');return f(u,o);};}");
  await s.tab('songs','[data-action=song-peek]');await slow(s);await s.song('other');await leave(s);await send(s);await held(s);await s.key('b');await says(s,'Hide not confirmed yet');await wait(500);assert.match((await s.seen()).toast,/^Hide not confirmed yet/);
  await s.fresh();await s.run("{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,{...o,signal:undefined});if(/\"live(Op)?\"/.test(String(o?.body))&&!window.answer)await new Promise(done=>window.answer=done);return r;};}");
  const next='#verseNav [data-action=verse-next]';await s.press(next);await s.until('window.answer','the verse, not answered yet');await s.press(next);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(80);
  await s.run("window.told=[];new MutationObserver(()=>window.told.push(document.querySelector('#toast').textContent)).observe(document.querySelector('#toast'),{childList:true,subtree:true,characterData:true});window.answer()");await wait(400);assert.deepEqual(await s.run('window.told'),[]);
 },
 'Show waits for a verse step pressed before it, and a card pressed after a second Hide goes up':async s=>{
  const late="{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!window.answer)await new Promise(done=>window.answer=done);return r;};}",text=x=>x.slides[x.index].text.trim();
  await s.fresh();await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(120);await s.run(late);await s.key('PageDown');await s.until('window.answer','the step, not answered yet');
  await s.press('#verseNav [data-action=verse-next]');await leave(s);await s.key('b');await wait(60);await s.run('window.answer()');await wait(800);let live=await liveNow(s);assert.deepEqual([live.blank,text(live)],[false,verse(7)]);assert.doesNotMatch((await s.seen()).toast,/just changed/);
  // The Show has not got there when the screen is hidden again, and that Hide is not answered when the card is pressed.
  await s.fresh();await leave(s);await s.key('B',SHIFT,'KeyB');await liveIs(s,x=>x.blankBlack,'the Blackout');await wait(120);
  await s.run("{const f=window.fetch;window.go=null;window.answer=null;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blank\":false')&&!window.go)await new Promise(done=>window.go=done);const r=await f(u,o);if(body.includes('\"blank\":true')&&!window.answer)await new Promise(done=>window.answer=done);return r;};}");
  await s.key('B',SHIFT,'KeyB');await s.until('window.go','the Show, on its way');await s.key('B',SHIFT,'KeyB');await s.until('window.answer','the Blackout, not answered yet');await s.press(card(7),2);await wait(80);await s.run('window.answer()');await wait(600);await s.run('window.go()');await wait(300);
  live=await liveNow(s);assert.deepEqual([live.blank,text(live)],[false,verse(7)]);
 },
 'a passage asked for on a hidden screen does not go up after Show if the screen has been elsewhere and back since':async s=>{
  const phone=async index=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{index,base:live.updated,updated:Date.now()},base:live.updated})});await liveIs(s,x=>x.index===index,'the phone');await wait(120);};
  const keys=async()=>{for(const [key,at] of [['PageDown',6],['PageUp',5]]){await s.key(key);await liveIs(s,x=>x.slides[x.index].text.trim()===verse(at),key);await wait(120);}};
  for(const [name,move,goes] of [['nothing in between',async()=>{},verse(12)],['the phone',async()=>{const {index}=await liveNow(s);await phone(index+1);await phone(index);},verse(5)],['the clicker',keys,verse(5)]]){
   await s.fresh();await answersOnTheWay(s);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);await slow(s);await s.type('John 3:12');await send(s);await held(s);await leave(s);await move();
   await s.key('b');await liveIs(s,x=>!x.blank,'Show');await wait(100);await release(s);await wait(500);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,goes]);
  }
 },
 'quick presses of Show, Hide, Blackout and Clear words add up while the Hide between them is on its way':async s=>{
  // Shows are answered late, though the screen has changed by then; the first Hide pressed after that takes a while to get there.
  const late="{const f=window.fetch;let shown=0,hidden=0;window.fetch=async(u,o)=>{const body=String(o?.body),pause=ms=>new Promise(done=>setTimeout(done,ms));if(/\"(blank|clearText)\":false/.test(body)&&!/\"(blank|clearText)\":true/.test(body)&&!shown++){const r=await f(u,o);await pause(350);return r;}if(/\"(blank|clearText)\":true/.test(body)&&!hidden++)await pause(200);return f(u,o);};}";
  const b=()=>s.key('b'),black=()=>s.key('B',SHIFT,'KeyB'),words=()=>s.key('F2');
  for(const [name,first,keys,is] of [['Hide',b,[b,b,b],[false,false,false]],['Blackout',black,[black,black,black],[false,false,false]],['Clear words',words,[words,words,words],[false,false,false]],
   ['Hide, then Blackout and Show',b,[black,b],[false,false,false]],['Show, then Hide and Blackout',b,[b,b,black],[true,true,false]]]){
   await s.fresh();await leave(s);await first();await liveIs(s,x=>x.blank||x.clearText,name);await wait(120);await s.run(late);for(const key of keys){await key();await wait(70);}
   await wait(900);const x=await liveNow(s);assert.deepEqual([name,!!x.blank,!!x.blankBlack,!!x.clearText],[name,...is]);assert.doesNotMatch((await s.seen()).toast,/just changed/,name);
  }
 },
 'a Hide that has not got through does not come late and cover a card pressed after it, and the same key hides again':async s=>{
  const held="{const f=window.fetch;window.hides=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!window.hides++)await new Promise((done,no)=>{window.go=done;o.signal.addEventListener('abort',()=>no(o.signal.reason));});return f(u,o);};}";
  await leave(s);await s.run(held);await s.key('b');await s.until('window.go','the Hide');await wait(80);await s.press(card(7),2);await wait(1900);await s.run('window.go()');await wait(400);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
  await s.fresh();await leave(s);await s.run(held);await s.key('b');await s.until('window.go','the Hide');await wait(600);await s.key('b');await liveIs(s,x=>x.blank,'the second Hide');await s.run('window.go()');await wait(300);assert.equal((await liveNow(s)).blank,true);
 },
 'an older Hide still on its way does not cover a card sent after a Blackout, and a step behind a Hide says that the screen is hidden':async s=>{
  const hold="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise((done,no)=>{window.go=done;o.signal.addEventListener('abort',()=>no(o.signal.reason));});return f(u,o);};}";
  await leave(s);await s.run(hold);await s.key('b');await s.until('window.go','the Hide');await s.key('B',SHIFT,'KeyB');await liveIs(s,x=>x.blankBlack,'the Blackout');await wait(60);await s.press(card(7),2);await liveIs(s,x=>!x.blank,'the card');await s.run('window.go()');await wait(400);
  let live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
  await s.fresh();await leave(s);await s.run(hold);await s.key('b');await s.until('window.go','the Hide');await s.key('PageDown');await wait(100);await s.run('window.go()');await wait(400);live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(6)]);assert.match((await s.seen()).toast,/^The screen is hidden/);
 },
 'a verse asked for on a hidden screen that the phone has moved and put back does not go up before the answer to Show':async s=>{
  const phone=async index=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{index,base:live.updated,updated:Date.now()},base:live.updated})});await liveIs(s,x=>x.index===index,'the phone');await wait(120);};
  await answersOnTheWay(s);await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(150);await slow(s);await s.key('PageDown');await held(s);const {index}=await liveNow(s);await phone(index-1);await phone(index);
  await s.run("{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":false')&&!window.answer)await new Promise(done=>window.answer=done);return r;};}");
  await s.key('b');await s.until("window.answer&&!document.querySelector('#liveTally').textContent.includes('HIDDEN')",'Show, not answered yet');await release(s);await wait(250);await s.run('window.answer()');await wait(400);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
 },
 'a card already on its way that a Hide has overtaken says that it was not sent':async s=>{
  await leave(s);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(/\"index\":/.test(String(o?.body))&&!window.go)await new Promise(done=>window.go=done);return f(u,o);};}");
  await s.press(card(7),2);await s.until('window.go','the card, on its way');await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(60);await s.run('window.go()');await says(s,'Nothing was sent: you pressed Hide');const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(5)]);
 },
 'Show does not lose the steps pressed before it that are still waiting':async s=>{
  const late="{const f=window.fetch;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(o?.method==='POST'&&/api\\/state/.test(String(u))&&/\"live(Op)?\"/.test(String(o.body))&&!window.answer)await new Promise(done=>window.answer=done);return r;};}";
  await s.fresh();await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(120);await s.run(late);await s.key('PageDown');await s.until('window.answer','the step, not answered yet');await s.key('PageDown');await wait(40);await s.key('b');await wait(60);await s.run('window.answer()');await wait(700);
  let live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
  // Past the last verse, where the next one has to be looked up.
  await s.fresh();await answersOnTheWay(s);await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(200);
  await slow(s);await s.key('PageDown');await held(s);await s.key('PageDown');await wait(100);await s.key('b');await wait(200);await release(s);await wait(900);live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(9)]);
 },
 'a card pressed after a Hide goes up, though a step got there just before the Hide':async s=>{
  await leave(s);await s.run("{const f=window.fetch;let hides=0;window.fetch=async(u,o)=>{const body=String(o?.body),hide=body.includes('\"blank\":true'),pause=ms=>new Promise(done=>setTimeout(done,ms));if(hide||/\"index\":/.test(body))await pause(150);const r=await f(u,o);if(hide&&!hides++)await pause(300);return r;};}");
  await s.key('PageDown');await wait(60);await s.key('b');await wait(60);await s.press(card(7),2);await wait(1200);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
 },
 'a Hide that failed while it took back a Show is tried again, though the screen is still hidden':async s=>{
  await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(120);
  await s.run("{const f=window.fetch;window.go=null;window.lost=0;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blank\":false')&&!window.go){await new Promise(done=>window.go=done);return f(u,{...o,signal:undefined});}if(body.includes('\"blank\":true')&&!window.lost++)throw new TypeError('Failed to fetch');return f(u,o);};}");
  await s.key('b');await s.until('window.go','the Show, on its way');await s.key('b');await s.until('window.lost>1','the Hide, tried again');await wait(200);await s.run('window.go()');await wait(400);assert.equal((await liveNow(s)).blank,true);assert.match((await s.seen()).toast,/^The screen is hidden/);
 },
 'a clicker press after Blackout, a step, Show and Hide moves the black screen, though the step got there just before the Hide':async s=>{
  await leave(s);await s.key('B',SHIFT,'KeyB');await liveIs(s,x=>x.blankBlack,'the Blackout');await wait(120);
  await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(/\"live(Op)?\"/.test(String(o?.body)))await new Promise(done=>setTimeout(done,150));return f(u,o);};}");
  await s.key('PageDown');await wait(50);await s.key('b');await wait(40);await s.key('b');await wait(40);await s.key('PageDown');await wait(1100);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(7)]);assert.doesNotMatch((await s.seen()).toast,/just changed/);
 },
 'Show after a Hide and a Blackout that overtook each other shows the screen, and a card goes up':async s=>{
  const cross="{const f=window.fetch;let n=0;window.go=window.answer=null;window.fetch=async(u,o)=>{const hide=String(o?.body).includes('\"blank\":true')?++n:0;if(hide===1)await new Promise(done=>window.go=done);const r=await f(u,o);if(hide===2)await new Promise(done=>window.answer=done);return r;};}";
  for(const [name,then,goes] of [['Show',()=>s.key('b'),verse(5)],['a card',()=>s.press(card(7),2),verse(7)]]){
   await s.fresh();await leave(s);await s.run(cross);await s.key('b');await s.until('window.go','the Hide');await s.key('B',SHIFT,'KeyB');await s.until('window.answer','the Blackout, not answered yet');await then();await wait(60);
   await s.run('window.answer()');await wait(40);await s.run('window.go()');await wait(900);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,goes]);assert.doesNotMatch((await s.seen()).toast,/just changed/);
   await s.fresh();await leave(s);await s.run(cross);await s.key('b');await s.until('window.go','the Hide');await s.key('B',SHIFT,'KeyB');await s.until('window.answer','the Blackout, not answered yet');await then();await wait(60);
   await s.run('window.go()');await wait(60);await s.run('window.answer()');await wait(900);const now=await liveNow(s);assert.deepEqual([name,now.blank,now.slides[now.index].text.trim()],[name,false,goes]);
  }
 },
 'two or three Hides that have not got through are all called back before a card or Show pressed after them':async s=>{
  const hold=(from,to)=>"{const f=window.fetch;let n=0;window.go=[];window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&++n>="+from+"&&n<="+to+")await new Promise((done,no)=>{window.go.push(done);o.signal.addEventListener('abort',()=>no(o.signal.reason));});return f(u,o);};}";
  const b=()=>s.key('b'),black=()=>s.key('B',SHIFT,'KeyB');
  for(const [name,keys,to,pause,then,goes] of [['a card',[b,black],2,450,()=>s.press(card(7),2),verse(7)],['a card after three, the last one answered',[b,black,b],2,450,()=>s.press(card(7),2),verse(7)],['Show',[b,black],2,60,black,verse(5)]]){
   await s.fresh();await leave(s);await s.run(hold(1,to));for(const [i,key] of keys.entries()){await key();if(i<to)await s.until('window.go.length==='+(i+1),'Hide '+(i+1));await wait(pause);}
   await then();if(name==='Show')await wait(1900);else await liveIs(s,x=>x.slides[x.index].text.trim()===goes,name);await s.run('window.go.forEach(go=>go())');await wait(500);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,goes]);
  }
 },
 'the message that a Hide is being tried again goes once a newer press that got no answer has given it up':async s=>{
  for(const press of [()=>s.key('PageDown'),()=>s.press(card(7),2)]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;window.lose=true;window.fetch=async(u,o)=>{if(window.lose&&/\"live(Op)?\"/.test(String(o?.body)))throw new TypeError('Failed to fetch');return f(u,o);};}");
   await s.key('b');await says(s,'Hide not confirmed yet');await wait(300);await press();await says(s,'Wordlight answered. The live view shows what is on screen now.');await s.run('window.lose=false');
   await wait(1700);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(5)]);
  }
 },
 'a card pressed after a Hide does not go over a Hide or Blackout made on the phone since, though the answer to the first is late':async s=>{
  const phone=async (op,is)=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:live.updated,updated:Date.now()},base:live.updated})});await liveIs(s,is,'the phone');await wait(120);};
  // The Hide has reached the studio, and only its answer is late.
  const late="{const f=window.fetch;window.go=window.answer=null;window.fetch=async(u,o)=>{const hide=String(o?.body).includes('\"blank\":true')&&!window.n;if(hide){window.n=1;if(window.slow)await new Promise(done=>window.go=done);}const r=await f(u,o);if(hide)await new Promise(done=>window.answer=done);return r;};}";
  await leave(s);await s.run(late);await s.key('b');await s.until("window.answer&&document.querySelector('#liveTally').textContent.includes('HIDDEN')",'the Hide, not answered yet');await wait(60);await s.press(card(7),2);await wait(60);
  await phone({index:1,blank:false},x=>x.index===1&&!x.blank);await phone({index:0,blank:true},x=>x.index===0&&x.blank);await s.run('window.answer()');await wait(500);
  let live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(5)]);
  // Pressed before the Hide got there. The phone makes the hidden screen black.
  await s.fresh();await leave(s);await s.run('window.n=0;window.slow=true');await s.run(late);await s.key('b');await s.until('window.go','the Hide, on its way');await s.press(card(7),2);await wait(40);await s.run('window.go()');await liveIs(s,x=>x.blank,'the Hide');await phone({blank:true,blankBlack:true},x=>x.blankBlack);await s.run('window.answer()');await wait(500);
  live=await liveNow(s);assert.deepEqual([live.blank,live.blankBlack],[true,true]);
 },
 'Hide, a step and Hide again in quick succession shows the next slide, though the first Hide is still on its way':async s=>{
  const slowHide="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,220));return f(u,o);};}";
  for(const [name,key] of [['Hide',()=>s.key('b')],['Blackout',()=>s.key('B',SHIFT,'KeyB')]]){
   await s.fresh();await leave(s);await s.run(slowHide);await key();await wait(50);await s.key('PageDown');await wait(50);await key();await wait(900);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(6)]);
  }
 },
 'a card pressed between a Hide that has got there and a Blackout that has not goes up':async s=>{
  await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const hide=String(o?.body).includes('\"blank\":true')?++n:0;if(hide)await new Promise(done=>setTimeout(done,hide===1?150:500));return f(u,o);};}");
  await s.key('b');await wait(50);await s.key('B',SHIFT,'KeyB');await s.until("document.querySelector('#liveTally').textContent.includes('HIDDEN')",'the Hide');await wait(60);await s.press(card(7),2);await liveIs(s,x=>!x.blank&&x.slides[x.index].text.trim()===verse(7),'the card');await wait(600);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
 },
 'a clicker press that looks up the next verse says that the screen is hidden when a Hide on its way gets there first':async s=>{
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(150);await leave(s);await slow(s);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true'))await new Promise(done=>setTimeout(done,120));return f(u,o);};}");
  await s.key('b');await wait(30);await s.key('PageDown');await held(s);await liveIs(s,x=>x.blank,'the Hide');await wait(100);await release(s);await liveIs(s,x=>x.slides[x.index].text.trim()===verse(8),'the next verse');await says(s,'The screen is hidden');assert.equal((await liveNow(s)).blank,true);
 },
 'in a paired web studio Show does not wait for the answer about the slide or Hide before it':async s=>{
  const web="{const f=window.fetch;window.fetch=async(u,o)=>{u=String(u);if(/18765\\/api\\/bridge\\/live/.test(u)&&o?.method==='POST'){window.sent=(window.sent||0)+1;await new Promise(done=>setTimeout(done,1200));return new Response(JSON.stringify({ok:true}),{headers:{'Content-Type':'application/json'}});}if(u.includes('/api/'))return new Response('',{status:404});return f(u,o);};localStorage.setItem('wordlight-companion',JSON.stringify({code:'ABCDEFGHJKLM'}));}";
  const {identifier}=await s.cdp('Page.addScriptToEvaluateOnNewDocument',{source:web});
  try{
   const live=()=>s.run("JSON.parse(localStorage.getItem('wordlight-live'))").then(x=>[x.blank,x.slides[x.index]?.text.trim()]);
   await s.cdp('Page.navigate',{url:s.site});await s.until("document.readyState==='complete'&&!document.querySelector('[data-action=settings-open]')&&document.querySelector('#deck [data-slide=passage-JHN-3-5]')",'the web studio');
   await s.press(card(5),2);await wait(1500);await leave(s);
   await s.key('b');await wait(60);assert.deepEqual(await live(),[true,verse(5)]);await wait(1500);await s.run('window.sent=0');await s.key('PageDown');await wait(100);await s.key('b');await wait(200);assert.equal(await s.run('window.sent>0'),true,'OBS is asked');assert.deepEqual(['a step',...await live()],['a step',false,verse(6)]);
   await wait(2600);await s.press(card(7),2);await wait(60);await leave(s);await s.key('b');await wait(60);await s.key('b');await wait(200);assert.deepEqual(['a card',...await live()],['a card',false,verse(7)]);
   // A step pressed after that Show goes on from it, though the step before it is not answered yet.
   await wait(3900);await s.press(card(5),2);await wait(1500);await leave(s);await s.key('b');await wait(1500);await s.key('PageDown');await wait(150);await s.key('b');await wait(150);await s.key('PageDown');await wait(1700);assert.deepEqual(['a step, Show and a step',...await live()],['a step, Show and a step',false,verse(7)]);
  }finally{await s.cdp('Page.removeScriptToEvaluateOnNewDocument',{identifier});await s.run("localStorage.removeItem('wordlight-companion')");await s.reload();}
 },
 'Show after Blackout and Hide in quick succession shows the screen that has stayed black':async s=>{
  const slowLink=(there,back)=>"{const f=window.fetch;window.fetch=async(u,o)=>{const live=/\"live(Op)?\"/.test(String(o?.body)),pause=ms=>new Promise(done=>setTimeout(done,live?ms:0));await pause("+there+");const r=await f(u,o);await pause("+back+");return r;};}",b=()=>s.key('b'),black=()=>s.key('B',SHIFT,'KeyB');
  for(const [name,there,back,keys] of [['Blackout twice, Hide, Show',250,250,[[black,90],[black,90],[b,150],[b,0]]],['Blackout, Hide, Show',500,0,[[black,430],[b,200],[b,0]]]]){
   await s.fresh();await leave(s);await s.run(slowLink(there,back));for(const [key,ms] of keys){await key();await wait(ms);}
   await wait(1800);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(5)]);assert.doesNotMatch((await s.seen()).toast,/just changed/,name);
  }
 },
 'Show says that the screen has changed when a Hide that was called back has got to Wordlight after all':async s=>{
  // The Hide leaves the browser, but neither its answer nor the live view comes back before the Show goes.
  await leave(s);await s.run("{const f=window.fetch;let hide=null;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blank\":true')&&!hide){hide=[u,{...o,signal:undefined}];return new Promise((done,no)=>o.signal.addEventListener('abort',()=>no(o.signal.reason)));}if(/\"liveOp\"/.test(body)&&hide&&!window.shown){window.shown=body;await f(...hide);}return f(u,o);};}");
  await s.key('b');await wait(150);await s.key('b');await s.until('window.shown','the Show');await says(s,'The screen just changed');await liveIs(s,x=>x.blank,'the Hide');await s.key('b');await liveIs(s,x=>!x.blank,'the next Show');
 },
 'a card pressed before a Hide or Show is answered does not go over what the phone has made of the screen twice since':async s=>{
  const phone=async (op,is)=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:live.updated,updated:Date.now()},base:live.updated})});await liveIs(s,is,'the phone');await wait(100);};
  const late=key=>"{const f=window.fetch;let n=0;window.go=window.answer=null;window.fetch=async(u,o)=>{if(!String(o?.body).includes('\"blank\":"+key+"')||n++)return f(u,o);await new Promise(done=>window.go=done);const r=await f(u,o);await new Promise(done=>window.answer=done);return r;};}";
  const black=[{blank:true,blankBlack:true},x=>x.blankBlack],standby=[{blank:true,blankBlack:false},x=>x.blank&&!x.blankBlack],shown=[{blank:false,blankBlack:false},x=>!x.blank];
  for(const [name,hidden,key,phones,is] of [['Blackout',false,()=>s.key('B',SHIFT,'KeyB'),[standby,black],[true,true]],['Hide',false,()=>s.key('b'),[black,standby],[true,false]],['Show',true,()=>s.key('b'),[standby,shown],[false,false]]]){
   await s.fresh();await leave(s);if(hidden){await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);}
   await s.run(late(!hidden));await key();await s.until('window.go',name);await wait(30);await s.press(card(7),2);await wait(30);await s.run('window.go()');await liveIs(s,x=>!!x.blank!==hidden,name);await s.until('window.answer',name+', not answered yet');await wait(80);
   for(const [op,at] of phones)await phone(op,at);await s.run('window.answer()');await wait(600);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.blankBlack,live.slides[live.index].text.trim()],[name,...is,verse(5)]);
  }
 },
 'Clear words, a step and Clear words again leaves the words off, though the first is still on its way':async s=>{
  await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"clearText\":true')&&!n++)await new Promise(done=>setTimeout(done,220));return f(u,o);};}");
  await s.key('F2');await wait(50);await s.key('PageDown');await wait(50);await s.key('F2');await wait(900);const live=await liveNow(s);assert.equal(!!live.clearText,true);
 },
 'a card pressed after a Hide that has not got there yet does not go over a Hide made on the phone since':async s=>{
  await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>window.go=done);return f(u,o);};}");
  await s.key('b');await s.until('window.go','the Hide, on its way');await s.press(card(7),2);await wait(40);const now=await liveNow(s);
  await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{blank:true,blankBlack:false,base:now.updated,updated:Date.now()},base:now.updated})});await liveIs(s,x=>x.blank,'the phone');await wait(100);await s.run('window.go()');await wait(600);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(5)]);
 },
 'Hide pressed again after a passage was asked for hides, though the first Hide is still on its way':async s=>{
  await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,350));return f(u,o);};}");await slow(s);
  await s.type('John 3:12');await leave(s);await s.key('b');await wait(30);await s.run("document.querySelector('#referenceLookup').focus()");await send(s);await wait(60);await s.press('#screenToggle');await held(s);await release(s);await wait(1000);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[true,verse(5)]);
 },
 'going back to the standby screen says so when a Blackout that was called back has got to Wordlight after all':async s=>{
  const now=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{standby:{id:'sb1',label:'Logo',obsScene:'Standby'},blank:true,blankBlack:false,base:now.updated,updated:Date.now()},base:now.updated})});await liveIs(s,x=>x.blank&&x.standby?.id==='sb1','the standby screen');await wait(150);
  try{
   await leave(s);await s.run("{const f=window.fetch;let black=null;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blankBlack\":true')&&!black){black=[u,{...o,signal:undefined}];return new Promise((done,no)=>o.signal.addEventListener('abort',()=>no(o.signal.reason)));}if(/\"liveOp\"/.test(body)&&black&&!window.back){window.back=body;await f(...black);}return f(u,o);};}");
   await s.key('B',SHIFT,'KeyB');await wait(150);await s.key('B',SHIFT,'KeyB');await s.until('window.back','the standby screen');await says(s,'The screen just changed');await s.key('B',SHIFT,'KeyB');await liveIs(s,x=>x.blank&&!x.blankBlack,'the standby screen again');
  }finally{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{standby:null,base:live.updated,updated:Date.now()},base:live.updated})});}
 },
 'Show after Clear words and a Hide that did not get through shows the slide with its words':async s=>{
  await leave(s);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"clearText\":true'))await new Promise(done=>setTimeout(done,100));if(body.includes('\"blank\":true'))return new Promise((done,no)=>o.signal.addEventListener('abort',()=>no(o.signal.reason)));return f(u,o);};}");
  await s.key('F2');await wait(40);await s.key('b');await liveIs(s,x=>x.clearText,'Clear words');await wait(60);await s.key('b');await wait(2000);const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,false]);assert.doesNotMatch((await s.seen()).toast,/just changed/);
 },
 'Show that waits for a step does not undo a Hide made on the phone since':async s=>{
  const phone=async op=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:live.updated,updated:Date.now()},base:live.updated})});await wait(100);};
  for(const [name,ops] of [['a Hide',[{blank:true,blankBlack:false}]],['Show and Hide',[{blank:false},{blank:true,blankBlack:false}]]]){
   await s.fresh();await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);
   await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(/\"liveOp\"/.test(String(o?.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   await s.key('PageDown');await s.until('window.answer','the step, not answered yet');await wait(60);await s.key('b');await wait(60);for(const op of ops)await phone(op);await s.run('window.answer()');await says(s,'The screen just changed');await wait(300);assert.deepEqual([name,(await liveNow(s)).blank],[name,true]);
   await s.key('b');await liveIs(s,x=>!x.blank,'the next Show');
  }
 },
 'a Hide that was called back and gets to Wordlight after the card or Show does not cover it':async s=>{
  for(const [name,then,at] of [['a card',()=>s.press(card(7),2),7],['Show',()=>s.key('b'),5]]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++){window.late=()=>f(u,{...o,signal:undefined}).then(r=>r.json());return new Promise((done,no)=>o.signal.addEventListener('abort',()=>{window.gone=true;no(o.signal.reason);}));}const r=await f(u,o);if(window.gone&&/\"live(Op)?\"/.test(String(o?.body)))window.went=true;return r;};window.gone=window.went=false;}");
   await s.key('b');await wait(150);await then();await s.until('window.went',name);await wait(120);assert.equal(await s.run('window.late().then(x=>!!x.superseded)'),true,name);await wait(200);const live=await liveNow(s);assert.deepEqual([name,live.blank,live.slides[live.index].text.trim()],[name,false,verse(at)]);
   await s.key('b');await liveIs(s,x=>x.blank,'the next Hide');
  }
 },
 'Show that waits for a step does not undo a Hide from the phone page or a web studio, though the screen was hidden already':async s=>{
  const post=(url,body,headers={})=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:js(body)}),phone=s.site.replace(/:(\d+)\/$/,(_,port)=>':'+(Number(port)+5)),from={Origin:phone};
  await post(s.site+'api/remote/password',{password:'sample words 47'});await post(s.site+'api/remote/enabled',{enabled:true});
  let taps=0;
  try{
   const signedIn=await post(phone+'/remote/api/login',{password:'sample words 47'},from);assert.equal(signedIn.status,200);const Cookie=signedIn.headers.get('set-cookie').split(';')[0];
   const tap=(body,seen)=>post(phone+'/remote/api/command',{id:'phone-tap-'+(++taps),seen:seen.updated,...body},{...from,Cookie});
   for(const [name,hide] of [['the phone',seen=>tap({action:'blank',blank:true},seen)],['a standby on the phone',async()=>tap({action:'standby',presetId:'',hideNow:true},await liveNow(s))],['a web studio',seen=>post(s.site+'api/bridge/live',{live:{...seen,blank:true},base:seen.updated})]]){
    await s.fresh();await leave(s);const seen=await liveNow(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);
    await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(/\"liveOp\"/.test(String(o?.body))&&!n++)await new Promise(done=>window.answer=done);return r;};}");
    await s.key('PageDown');await s.until('window.answer','the step, not answered yet');await wait(60);await s.key('b');await wait(60);assert.equal((await hide(seen)).status,200,name);await wait(80);await s.run('window.answer()');await says(s,'The screen just changed');await wait(300);assert.deepEqual([name,(await liveNow(s)).blank],[name,true]);
    await s.key('b');await liveIs(s,x=>!x.blank,'the next Show');
   }
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   const seen=await liveNow(s);await s.key('b');await s.until('window.answer','the Hide, not answered yet');await s.press(card(7),2);await wait(60);assert.equal((await tap({action:'blank',blank:true},seen)).status,200);await wait(80);await s.run('window.answer()');await says(s,'The screen just changed');await wait(300);assert.equal((await liveNow(s)).blank,true,'a card');
  }finally{await post(s.site+'api/remote/enabled',{enabled:false});}
 },
 'Clear words, a slide and Clear words again leaves the words off, though only the answer to the first is late':async s=>{
  for(const [name,then] of [['a step',()=>s.key('PageDown')],['a card',()=>s.press(card(7),2)]]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"clearText\":true')&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   await s.key('F2');await s.until("window.answer&&document.querySelector('#clearTextToggle')?.textContent==='Show words'",'the words off, not answered yet');await then();await wait(80);await s.key('F2');await wait(60);await s.run('window.answer()');await wait(700);const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText],[name,false,true]);
   await s.key('F2');await liveIs(s,x=>!x.clearText,'the words again');
  }
 },
 'a Hide that got stuck does not cover a verse sent with Next verse and Shift+Enter':async s=>{
  await s.press(card(7),2);await s.screenShows(verse(7));await leave(s);await wait(300);await s.run("{const f=window.fetch;let n=0;window.gone=window.went=false;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++){window.late=()=>f(u,{...o,signal:undefined}).then(r=>r.json());return new Promise((done,no)=>o.signal.addEventListener('abort',()=>{window.gone=true;no(o.signal.reason);}));}return f(u,o);};}");
  await s.key('b');await wait(100);await slow(s);await s.press('[data-action=verse-next]');await held(s);await leave(s);await send(s);await says(s,'Still loading');await release(s);await s.screenShows(verse(8));
  assert.equal(await s.run('window.gone'),true,'called back');assert.equal(await s.run('window.late().then(x=>!!x.superseded)'),true);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(8)]);
 },
 'Blackout pressed twice goes back to the standby screen from a slide that was up, says so if it stays black, and a card pressed after it goes':async s=>{
  const change=async op=>{const now=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:now.updated,updated:Date.now()},base:now.updated})});await wait(150);},black=()=>s.key('B',SHIFT,'KeyB');
  try{
   for(const arrives of [true,false]){
    await s.fresh();await change({standby:{id:'sb1',label:'Logo',obsScene:'Standby'}});await leave(s);
    await s.run("{const f=window.fetch;let black=null;window.back=null;window.fetch=async(u,o)=>{const body=String(o?.body);if(body.includes('\"blankBlack\":true')&&!black){black=[u,{...o,signal:undefined}];return new Promise((done,no)=>o.signal.addEventListener('abort',()=>no(o.signal.reason)));}if(/\"liveOp\"/.test(body)&&black&&!window.back){window.back=body;if("+arrives+")await f(...black);}return f(u,o);};}");
    await black();await wait(100);await black();
    if(arrives){await s.until('window.back','the standby screen');await says(s,'The screen just changed');assert.equal((await liveNow(s)).blankBlack,true);}
    else{await wait(100);await s.press(card(7),2);await s.screenShows(verse(7));}
   }
  }finally{await change({standby:null});}
 },
 'Clear words that got stuck does not take the words off the slide a step has gone to since':async s=>{
  await leave(s);await s.run("{const f=window.fetch;let n=0;window.gone=false;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"clearText\":true')&&!n++){window.late=()=>f(u,{...o,signal:undefined}).then(r=>r.json());return new Promise((done,no)=>o.signal.addEventListener('abort',()=>{window.gone=true;no(o.signal.reason);}));}return f(u,o);};}");
  await s.key('F2');await wait(100);await s.key('PageDown');await s.screenShows(verse(6));await wait(100);assert.equal(await s.run('window.gone'),true,'called back');assert.equal(await s.run('window.late().then(x=>!!x.superseded)'),true);assert.equal(!!(await liveNow(s)).clearText,false);
  await s.key('F2');await liveIs(s,x=>x.clearText,'the next Clear words');
 },
 'Hide pressed again after the song that is being found was asked for again hides, though the first Hide is still on its way':async s=>{
  await s.tab('songs','[data-action=song-peek]');await s.run("document.querySelector('#songQuery').focus();window.only=/songs\\?q/");await slow(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,350));return f(u,o);};}");await s.cdp('Input.insertText',{text:'slow'});
  await send(s);await held(s);await s.press('#screenToggle');await wait(40);await s.run("document.querySelector('#songQuery').focus()");await send(s);await says(s,'Still finding that song');await s.press('#screenToggle');await release(s);await wait(1200);assert.equal((await liveNow(s)).blank,true);
 },
 'Clear words, Next verse and Clear words again leaves the words off, though that verse is still loading':async s=>{
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(300);await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"clearText\":true')&&!n++)await new Promise(done=>setTimeout(done,250));return f(u,o);};}");await slow(s);
  await s.key('F2');await wait(40);await s.press('[data-action=verse-next]');await held(s);await s.key('F2');await release(s);await wait(1000);const live=await liveNow(s);assert.equal(!!live.clearText,true);
 },
 'Next verse behind a Show does not go over what the phone has made of the screen twice since':async s=>{
  const phone=async (op,is)=>{const live=await liveNow(s);await fetch(s.site+'api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:js({liveOp:{...op,base:live.updated,updated:Date.now()},base:live.updated})});await liveIs(s,is,'the phone');await wait(100);};
  await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);
  await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":false')&&!n++)await new Promise(done=>window.answer=done);return r;};}");
  await s.key('b');await s.until('window.answer','the Show, not answered yet');await s.press('[data-action=verse-next]');await wait(60);
  await phone({blank:true,blankBlack:false},x=>x.blank);await phone({blank:false},x=>!x.blank);await s.run('window.answer()');await says(s,'The screen just changed');await wait(300);const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(5)]);
 },
 'Hide, Show and Clear words in quick succession brings the slide back without its words, and a step after it with them':async s=>{
  for(const step of [false,true]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,350));return f(u,o);};}");
   await s.key('b');await wait(60);await s.key('b');await wait(60);await s.key('F2');if(step){await wait(60);await s.key('PageDown');}
   await liveIs(s,x=>!x.blank&&x.slides[x.index].text.trim()===verse(step?6:5),'the slide');await wait(step?400:1200);
   const live=await liveNow(s);assert.deepEqual([step,live.blank,!!live.clearText,live.slides[live.index].text.trim()],[step,false,!step,verse(step?6:5)]);
   await s.key('F2');await liveIs(s,x=>!x.blank&&!!x.clearText===step,'Clear words again');
  }
  // The Hide has got there and is not answered yet, and the words go off, back on, or off again after a step.
  for(const [name,keys,clear] of [['off',['F2'],true],['off and on',['F2','F2'],false],['off, a step, off',['F2','PageDown','F2'],true]]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;window.answer=null;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>window.answer=done);return r;};}");
   await s.key('b');await s.until('window.answer','the Hide, not answered yet');await wait(40);await s.key('b');for(const key of keys){await wait(50);await s.key(key);}await wait(50);await s.run('window.answer()');await wait(900);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText],[name,false,clear]);
  }
  // A card pressed before Clear words is given up, one pressed after it goes up. Either the Hide or only its answer is late.
  for(const there of [true,false])for(const [name,then,clear,at] of [['card, words',[()=>s.press(card(7),2),()=>s.key('F2')],true,5],['words, card',[()=>s.key('F2'),()=>s.press(card(7),2)],false,7],['words, card, words',[()=>s.key('F2'),()=>s.press(card(7),2),()=>s.key('F2')],true,5]]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;let n=0;const pause=()=>new Promise(done=>window.answer=done);window.answer=null;window.fetch=async(u,o)=>{const late=String(o?.body).includes('\"blank\":true')&&!n++;if(late&&"+there+")await pause();const r=await f(u,o);if(late&&!"+there+")await pause();return r;};}");
   await s.key('b');await s.until('window.answer','the Hide');await wait(60);await s.key('b');for(const press of then){await wait(60);await press();}await wait(60);await s.run('window.answer()');await wait(1300);
   const live=await liveNow(s);assert.deepEqual([name,there,live.blank,!!live.clearText,live.slides[live.index].text.trim()],[name,there,false,clear,verse(at)]);
  }
 },
 'Clear words, a slide and Clear words again leaves the words off, though only the slide is slow':async s=>{
  const slowSend="{const f=window.fetch;window.fetch=async(u,o)=>{const body=String(o?.body);if(/\"live(Op)?\"/.test(body)&&!body.includes('\"clearText\":true'))await new Promise(done=>setTimeout(done,250));return f(u,o);};}";
  for(const [name,then,loads] of [['a card',()=>s.press(card(5),2)],['a step',()=>s.key('ArrowLeft')],['Next verse',()=>s.press('[data-action=verse-next]'),true],['a passage',async()=>{await s.run("document.querySelector('#referenceLookup').focus()");await send(s);},true]]){
   await s.fresh();await s.press(card(7),2);await s.screenShows(verse(7));if(name==='a passage')await s.type('John 3:12');await wait(300);await leave(s);if(loads)await slow(s);else await s.run(slowSend);
   // The answer to the first Clear words is in before the slide is asked for.
   await s.key('F2');await liveIs(s,x=>x.clearText,name);await wait(100);await then();if(loads)await held(s);await s.key('F2');if(loads){await wait(40);await release(s);}await wait(900);const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText],[name,false,true]);
  }
 },
 'Clear words pressed just after a card or a step leaves the words off, however slow that is and however long they had been off':async s=>{
  const slowSend="{const f=window.fetch;window.fetch=async(u,o)=>{const body=String(o?.body);if(/\"live(Op)?\"/.test(body)&&!body.includes('\"clearText\":true'))await new Promise(done=>setTimeout(done,250));return f(u,o);};}";
  const lateHide="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,210));return f(u,o);};}";
  for(const [slide,then] of [['a card',()=>s.press(card(7),2)],['a step',()=>s.key('PageDown')]]){
   // The first Clear words goes with a Show that was still waiting, and is up before the slide is asked for.
   await s.fresh();await leave(s);await s.run(lateHide);await s.key('b');await wait(55);await s.key('b');await wait(55);await s.key('F2');await liveIs(s,x=>!x.blank&&x.clearText,slide);await wait(60);
   await s.run(slowSend);await then();await wait(65);await s.key('F2');await wait(900);let live=await liveNow(s);assert.deepEqual([slide,'after a Show',live.blank,!!live.clearText],[slide,'after a Show',false,true]);
   // The words have been off for a while.
   await s.fresh();await leave(s);await s.key('F2');await liveIs(s,x=>x.clearText,slide);await wait(700);await s.run(slowSend);await then();await wait(65);await s.key('F2');await wait(900);
   live=await liveNow(s);assert.deepEqual([slide,'off for a while',live.blank,!!live.clearText],[slide,'off for a while',false,true]);
  }
  // So does a song that is still being found.
  await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.run("window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text:'slow'});await held(s);await s.key('F2');await liveIs(s,x=>x.clearText,'a song');await wait(500);
  await send(s);await wait(65);await s.key('F2');await release(s);await wait(1200);const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,true]);
 },
 'Clear words pressed last keeps the words off when a Show waits for a verse that is loading, or a passage is asked for behind it':async s=>{
  // Nothing is held back but the verse: the Show waits for it.
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(300);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);await slow(s);
  await s.key('PageDown');await held(s);await s.key('b');await wait(40);await s.press(card(5),2);await wait(40);await s.key('F2');await release(s);await wait(1200);let live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,true]);
  await s.fresh();await s.type('John 3:12');await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,350));return f(u,o);};}");await slow(s);
  await s.key('b');await wait(40);await s.key('b');await wait(40);await s.run("document.querySelector('#referenceLookup').focus()");await send(s);await held(s);await s.key('F2');await release(s);await wait(1200);live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText,live.slides[live.index].text.trim()],[false,true,verse(5)]);
 },
 'a song, a passage or a card asked for just before Clear words stays off, though Show was still waiting then':async s=>{
  const late="{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>setTimeout(done,600));return f(u,o);};}";
  const off=async name=>{await wait(1300);const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText,live.slides[live.index].text.trim()],[name,false,true,verse(5)]);};
  // The Hide is slow, and Show, what is asked for and Clear words are all pressed before it is answered.
  await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.run("window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text:'slow'});await held(s);await leave(s);await s.run(late);
  await s.key('b');await wait(60);await s.key('b');await wait(60);await s.run("document.querySelector('#songQuery').focus()");await send(s);await wait(40);await s.key('F2');await wait(700);await release(s);await off('a song');
  await s.fresh();await s.type('John 3:12');await leave(s);await slow(s);await s.run(late);
  await s.key('b');await wait(60);await s.key('b');await wait(60);await s.run("document.querySelector('#referenceLookup').focus()");await send(s);await held(s);await s.key('F2');await wait(700);await release(s);await off('a passage');
  // Nothing on its way is slow but Next verse, which the Show waits for.
  await s.fresh();await s.press(card(7),2);await s.screenShows(verse(7));await wait(300);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);await slow(s);await s.key('PageDown');await held(s);
  await s.key('b');await wait(60);await s.press(card(5),2);await wait(60);await s.key('F2');await wait(100);await release(s);await wait(1300);const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,true]);
 },
 'Hide pressed after Clear words and a slide that is slow hides, and pressed again shows, whatever that slide was':async s=>{
  // Every Hide is slow, and so is the card.
  const slowly="{const f=window.fetch;window.fetch=async(u,o)=>{const b=String(o?.body);if(/\"live(Op)?\"/.test(b)&&!b.includes('\"clearText\":true'))await new Promise(done=>setTimeout(done,150));return f(u,o);};}";
  const passage=async()=>{await s.run("document.querySelector('#referenceLookup').focus()");await send(s);await held(s);await leave(s);};
  for(const [name,ask] of [['a card',()=>s.press(card(7),2)],['a passage',passage]])for(const [key,blank] of [['F2',true],['b',false]]){
   await s.fresh();if(ask===passage)await s.type('John 3:12');await leave(s);if(ask===passage)await slow(s);await s.run(slowly);
   await s.key('F2');await liveIs(s,x=>x.clearText,name);await ask();await wait(40);await s.key('b');await wait(40);await s.key(key);await wait(900);if(ask===passage)await release(s);await wait(400);
   const live=await liveNow(s);assert.deepEqual([name,key,live.blank],[name,key,blank]);if(ask===passage)assert.equal(live.slides[live.index].text.trim(),verse(5));
  }
 },
 'Clear words pressed just after Next verse leaves the words off, though the Clear words before it went with a Show':async s=>{
  // Nothing is slow but looking a verse up.
  await s.press(card(7),2);await s.screenShows(verse(7));await wait(300);await leave(s);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await wait(500);await slow(s);
  await s.key('PageDown');await held(s);await s.key('b');await wait(30);await s.key('F2');await release(s);await liveIs(s,x=>!x.blank&&x.clearText,'Show without the words');await wait(40);
  await s.run('window.held=0');await slow(s,'next');await s.press('[data-action=verse-next]');await held(s);await s.key('F2');await wait(40);await s.run("window.slow='';window.openGate('next')");await wait(1000);
  const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,true]);
 },
 'Clear words pressed again brings the words back, though a song given up for the first is still being opened':async s=>{
  await s.tab('songs','[data-action=song-peek]');await s.press('#songQuery');await s.run("window.only=/songs\\?q/");await slow(s);await s.cdp('Input.insertText',{text:'slow'});await held(s);await leave(s);
  await s.run("{const f=window.fetch;let n=0;window.answer=null;window.opening=0;window.fetch=async(u,o)=>{if(/songs\\/item/.test(String(u))){window.opening++;await new Promise(done=>setTimeout(done,600));}if(String(o?.body).includes('\"blank\":true')&&!n++)await new Promise(done=>window.answer=done);return f(u,o);};}");
  await s.key('b');await s.until('window.answer','the Hide');await s.key('b');await wait(40);await s.run("document.querySelector('#songQuery').focus()");await send(s);await wait(40);await s.key('F2');await release(s);await s.until('window.opening','the song to be opened');await wait(40);
  await s.key('F2');await wait(40);await s.run('window.answer()');await wait(1300);const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText,live.slides[live.index].text.trim()],[false,false,verse(5)]);
 },
 'a card pressed after Clear words behind a waiting Show goes up, though the words were off before that Show':async s=>{
  // The first Clear words is slow. The second one goes with the Show, which then changes nothing that can be seen.
  await leave(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{const late=String(o?.body).includes('\"clearText\":true')&&!n++;if(late)await new Promise(done=>setTimeout(done,350));return f(u,o);};}");
  await s.key('F2');await wait(40);await s.key('F2');await wait(40);await s.key('F2');await wait(40);await s.press(card(7),2);await liveIs(s,x=>x.slides[x.index].text.trim()===verse(7),'the card');
  await wait(300);const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,false]);
 },
 'a Blackout that gets to Wordlight after the Hide pressed after it does not turn the hidden screen black':async s=>{
  await leave(s);await s.run("{const f=window.fetch;window.gone=0;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blankBlack\":true')){await new Promise(done=>window.go=done);const r=await f(u,{...o,signal:undefined});window.late=!!(await r.clone().json()).superseded;return r;}return f(u,o);};}");
  await s.key('B',SHIFT,'KeyB');await s.until('window.go','the Blackout');await wait(450);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await s.run('window.go()');await s.until('window.late!==undefined','the late Blackout');
  const live=await liveNow(s);assert.deepEqual([live.blank,!!live.blankBlack,await s.run('window.late')],[true,false,true]);
 },
 'a step pressed after a card and a Hide goes on from that card, though the answers to both are late':async s=>{
  for(const step of [()=>s.key('PageDown'),()=>s.press('#verseNav [data-action=verse-next]')]){
   await s.fresh();await leave(s);await told(s);
   await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const b=String(o?.body),r=await f(u,o);if(/\"live(Op)?\":/.test(b)&&/\"index\":1|\"blank\":true/.test(b))await new Promise(done=>setTimeout(done,b.includes('\"blank\":true')?300:200));return r;};}");
   await s.press(card(6),2);await wait(50);await s.key('b');await liveIs(s,x=>x.blank,'the Hide');await step();await liveIs(s,x=>x.slides[x.index].text.trim()===verse(7),'the step');
   assert.equal((await liveNow(s)).blank,true);assert.equal(await s.run("window.told.some(t=>t.includes('just changed'))"),false);
  }
 },
 'Clear words pressed just after a second step leaves the words off, though the first step has been on its way for longer':async s=>{
  for(const [name,step] of [['PageDown',()=>s.key('PageDown')],['Next verse',()=>s.press('#verseNav [data-action=verse-next]')]]){
   await s.fresh();await leave(s);await s.key('F2');await liveIs(s,x=>x.clearText,name);await wait(500);
   await s.run("{const f=window.fetch;let n=0;window.go=null;window.fetch=async(u,o)=>{if(/\"index\":/.test(String(o?.body))&&!n++)await new Promise(done=>window.go=done);return f(u,o);};}");
   await step();await s.until('window.go','the first step');await wait(480);await step();await wait(60);await s.key('F2');await wait(60);await s.run('window.go()');await wait(900);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText],[name,false,true]);
  }
 },
 'Hide or Clear words pressed twice shows the slide again, though a passage given up for the first press arrives in between':async s=>{
  // The Hide has not reached Wordlight yet, and the passage asked for before it comes meanwhile.
  for(const [name,keys,blank,clear] of [['Hide, Hide',['b','b'],false,false],['Clear words, Clear words',['F2','F2'],false,false],['Hide, Clear words',['b','F2'],true,false]]){
   await s.fresh();await s.type('John 3:12');await slow(s);await s.run("{const f=window.fetch;let n=0;window.fetch=async(u,o)=>{if(/\"(blank|clearText)\":true/.test(String(o?.body))&&!n++)await new Promise(done=>setTimeout(done,350));return f(u,/api\\/state/.test(String(u))?o:{...o,signal:undefined});};}");
   await send(s);await held(s);await leave(s);await s.key(keys[0]);await wait(40);await release(s);await wait(90);await s.key(keys[1]);await wait(1300);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText,live.slides[live.index].text.trim()],[name,blank,clear,verse(5)]);
  }
 },
 'a step pressed after a card and a Hide that is stuck waits for that Hide once':async s=>{
  await leave(s);await s.run("{const f=window.fetch;window.sent=0;window.fetch=async(u,o)=>{const b=String(o?.body);if(b.includes('\"blank\":true'))await new Promise((done,no)=>{setTimeout(done,6000);o.signal.addEventListener('abort',()=>no(o.signal.reason));});if(/\"stepped\"/.test(b))window.sent=performance.now()-window.pressedAt;const r=await f(u,o);if(/\"shown\"/.test(b))await new Promise(done=>setTimeout(done,300));return r;};}");
  await s.press(card(6),2);await wait(50);await s.key('b');await wait(70);await s.run('window.pressedAt=performance.now()');await s.key('PageDown');await s.until('window.sent','the step');assert.ok(await s.run('window.sent')<2300,'sent after '+await s.run('window.sent'));
 },
 'a card pressed after a card, a Hide and a Blackout goes up, though the Blackout was pressed before the card was seen on screen':async s=>{
  await leave(s);await s.run("{const f=window.fetch;window.go=[];window.fetch=async(u,o)=>{if(/\"live(Op)?\":/.test(String(o?.body))&&window.go.length<3)await new Promise(done=>window.go.push(done));return f(u,o);};}");
  await s.press(card(6),2);await s.until('window.go.length===1','the card');await s.key('b');await s.until('window.go.length===2','the Hide');await s.key('B',SHIFT,'KeyB');await s.until('window.go.length===3','the Blackout');
  await s.run('window.go[0]()');await liveIs(s,x=>x.slides[x.index].text.trim()===verse(6),'the card');await s.run('window.go[1]()');await liveIs(s,x=>x.blank,'the Hide');await wait(100);await s.press(card(7),2);await wait(60);await s.run('window.go[2]()');await wait(600);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim()],[false,verse(7)]);
 },
 'Clear words pressed after a card and a Hide that is late leaves the words off, also when they were off already':async s=>{
  for(const off of [false,true]){
   await s.fresh();await leave(s);if(off){await s.key('F2');await liveIs(s,x=>x.clearText,'the words off');await wait(500);}
   await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{if(String(o?.body).includes('\"blank\":true'))await new Promise(done=>setTimeout(done,300));return f(u,o);};}");
   await s.key('b');await wait(60);await s.press(card(6),2);await wait(60);await s.key('F2');await wait(1000);
   const live=await liveNow(s);assert.deepEqual([off,live.blank||!!live.clearText],[off,true]);
  }
 },
 'a step past the last verse goes, though the Hide before it is up and not yet answered':async s=>{
  await leave(s);await s.press(card(7),2);await liveIs(s,x=>x.slides[x.index].text.trim()===verse(7),'the last verse');await wait(200);await told(s);
  // The Hide gets there after the step is pressed, and the next verse is found before the Hide is answered.
  await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const hide=String(o?.body).includes('\"blank\":true'),pause=ms=>new Promise(done=>setTimeout(done,ms));if(hide)await pause(120);const r=await f(u,o);if(hide)await pause(500);else if(/bible/.test(String(u)))await pause(250);return r;};}");
  await s.key('b');await wait(20);await s.key('PageDown');await wait(1300);
  const live=await liveNow(s);assert.deepEqual([live.blank,live.slides[live.index].text.trim(),await s.run("window.told.some(t=>t.includes('just changed'))")],[true,verse(8),false]);
 },
 'a step pressed after a slide and a Hide or Clear words goes, though that is seen on screen before the slide is answered':async s=>{
  const next=()=>s.press('#verseNav [data-action=verse-next]');
  for(const [name,first,hide,then,want] of [['card, Hide, Next verse',()=>s.press(card(6),2),'b',next,[true,false]],['step, Clear words, Next verse',()=>s.key('PageDown'),'F2',next,[false,false]],['card, Hide, PageDown',()=>s.press(card(6),2),'b',()=>s.key('PageDown'),[true,false]]]){
   await s.fresh();await leave(s);await told(s);
   // up, go: the slide and the Hide leave, both after the last press. slide, hide: their answers come in.
   await s.run("{const f=window.fetch;window.up=window.go=window.slide=window.hide=null;window.fetch=async(u,o)=>{const b=String(o?.body),hides=/\"(blank|clearText)\":true/.test(b)&&!window.go,slide=!hides&&/\"index\":/.test(b)&&!window.up;if(hides)await new Promise(done=>window.go=done);if(slide)await new Promise(done=>window.up=done);const r=f(u,o);if(slide)await new Promise(done=>window.slide=done);if(hides)await new Promise(done=>window.hide=done);return r;};}");
   await first();await s.until('window.up',name);await s.key(hide);await s.until('window.go','the Hide');await wait(50);await then();await wait(50);
   await s.run('window.up()');await liveIs(s,x=>x.slides[x.index].text.trim()===verse(6),name);await s.run('window.go()');await liveIs(s,x=>x.blank||x.clearText,'the Hide on screen');await wait(100);await s.run('window.slide()');await wait(150);await s.run('window.hide()');await wait(600);
   const live=await liveNow(s);assert.deepEqual([name,live.blank,!!live.clearText,await s.run("window.told.some(t=>t.includes('just changed'))")],[name,...want,false]);assert.notEqual(live.slides[live.index].text.trim(),verse(5));
  }
 },
 'a step waiting for a slide goes, though that slide has reached the screen and its answer was cut off for Clear words':async s=>{
  // The verse gets there before Clear words does, which frees the connections it needs.
  await leave(s);await told(s);await s.run("{const f=window.fetch;let n=0,c=0;window.fetch=async(u,o)=>{const b=String(o?.body),pause=ms=>new Promise(done=>setTimeout(done,ms)),slide=/\"index\":/.test(b)&&!n++,clear=b.includes('\"clearText\":true')&&!c++;if(slide){await pause(200);const r=await f(u,{...o,signal:undefined});await new Promise((done,no)=>{setTimeout(done,500);o.signal.addEventListener('abort',()=>no(o.signal.reason));if(o.signal.aborted)no(o.signal.reason);});return r;}if(clear)await pause(550);return f(u,o);};}");
  const next=()=>s.press('#verseNav [data-action=verse-next]');await next();await wait(50);await s.key('F2');await wait(60);await next();await wait(50);await s.key('PageDown');await wait(1500);
  const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText,live.slides[live.index].text.trim()===verse(5)],[false,false,false],js(await s.run('window.told')));
 },
 'a song found just after a Hide goes up, though the Hide is on screen and not yet answered':async s=>{
  for(const at of ['songs\\/item','songs\\?q']){
   await s.fresh();await s.tab('songs','#songQuery');await told(s);await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const hide=String(o?.body).includes('\"blank\":true'),pause=ms=>new Promise(done=>setTimeout(done,ms));if(hide)await pause(200);const r=await f(u,o);if(hide)await pause(500);else if(/"+at+"/.test(String(u)))await pause(350);return r;};}");
   await leave(s);await s.key('b');await wait(20);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await send(s);await wait(1800);
   const live=await liveNow(s);assert.deepEqual([at,live.blank,live.slides[live.index].text.includes('Slow song words')],[at,false,true],js(await s.run('window.told')));
  }
 },
 'a song picked while another waits for a Hide to be answered is the one in the preview, and the other does not go up':async s=>{
  for(const ms of [400,950]){
   await s.fresh();await leave(s);await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'hymn'});await s.until("document.querySelectorAll('[data-action=song-peek]').length>=3",'the songs');await wait(400);await leave(s);
   await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o);if(String(o?.body).includes('\"blank\":true'))await new Promise(done=>setTimeout(done,"+ms+"));return r;};}");
   await s.key('b');await wait(65);await s.press('#songQuery');await send(s);await wait(75);await s.key('ArrowDown');await s.key('Enter');await wait(ms+500);
   const live=await liveNow(s),marked=await s.run("document.querySelector('.song-hit.active,.song-hit[aria-selected=true]')?.innerText.split('\\n')[0]"),preview=await s.run("document.querySelector('#preview').innerText");
   assert.deepEqual([ms,live.blank,live.slides[live.index].text.trim()],[ms,true,verse(5)],js({marked,preview,toast:(await s.seen()).toast}));assert.doesNotMatch(preview,/Sample verse/);
   if(marked)assert.ok(preview.includes(marked.split(' ')[0]),marked+' in '+preview);
  }
 },
 'a song sent after a Hide that is stuck waits for that Hide once':async s=>{
  await s.tab('songs','#songQuery');await leave(s);await s.run("{const f=window.fetch;window.sent=0;window.fetch=async(u,o)=>{const b=String(o?.body);if(b.includes('\"blank\":true'))await new Promise((done,no)=>{setTimeout(done,6000);o.signal.addEventListener('abort',()=>no(o.signal.reason));});if(/\"shown\"/.test(b))window.sent=performance.now()-window.pressedAt;return f(u,o);};}");
  await s.key('b');await wait(30);await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await s.run('window.pressedAt=performance.now()');await send(s);await s.until('window.sent','the song');assert.ok(await s.run('window.sent')<2300,'sent after '+await s.run('window.sent'));
  await s.screenShows('Slow song words');
 },
 'Clear words pressed just after a song is sent again leaves the words off, though the song has been on its way for longer':async s=>{
  await leave(s);await s.key('F2');await liveIs(s,x=>x.clearText,'the words off');await wait(500);await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'slow'});await wait(400);
  await s.run("{const f=window.fetch;window.go=null;window.fetch=async(u,o)=>{if(/\"shown\"/.test(String(o?.body))&&!window.go)await new Promise(done=>window.go=done);return f(u,o);};}");
  await send(s);await s.until('window.go','the song on its way');await wait(480);await send(s);await wait(60);await s.key('F2');await wait(60);await s.run('window.go()');await wait(900);
  const live=await liveNow(s);assert.deepEqual([live.blank,!!live.clearText],[false,true]);
 },
 'a passage or a song sent while another song waits for a Hide to be answered is the one that goes up, and typing gives that song up with a message':async s=>{
  const row=name=>"[data-action=song-peek][data-song-id='"+s.ids[name]+"'],.song-hit[data-song-id='"+s.ids[name]+"'] [data-action=song-peek]";
  for(const [name,hide,load,then,text] of [['a passage',600,700,async()=>{await s.type('John 3:12');await send(s);},verse(12)],['a song',1000,700,()=>s.press(row('slow'),2),'Slow song words'],['typing',600,0,()=>s.cdp('Input.insertText',{text:'x'}),'']]){
   await s.fresh();await s.tab('songs','#songQuery');await s.press('#songQuery');await s.cdp('Input.insertText',{text:'hymn'});await s.until("document.querySelectorAll('[data-action=song-peek]').length>=3",'the songs');await wait(400);await leave(s);await told(s);
   // The newer one is still loading when the Hide is answered.
   await s.run("{const f=window.fetch;window.fetch=async(u,o)=>{const r=await f(u,o),ms=String(o?.body).includes('\"blank\":true')?"+hide+":/bibles\\/passage|songs\\/item/.test(String(u))?"+load+":0;if(ms)await new Promise(done=>setTimeout(done,ms));return r;};}");
   await s.key('b');await wait(40);await s.press('#songQuery');await send(s);await wait(120);await then();await wait(hide+load+700);
   const live=await liveNow(s),said=await s.run('window.told');assert.deepEqual([name,live.blank,live.slides[live.index].text.trim().startsWith(text||verse(5)),await s.run("window.wentLive.some(x=>x.includes('Other song words'))")],[name,!text,true,false],js(said));
   if(!text)assert.ok(said.some(x=>x.startsWith('Nothing was sent')),js(said));
  }
 },
 'steps pressed after a Hide that is stuck wait for that Hide once between them':async s=>{
  for(const pause of [100,1900]){
   await s.fresh();await leave(s);await s.run("{const f=window.fetch;window.sent=[];window.fetch=async(u,o)=>{const b=String(o?.body);if(b.includes('\"blank\":true'))await new Promise((done,no)=>{setTimeout(done,8000);o.signal.addEventListener('abort',()=>no(o.signal.reason));});if(/\"stepped\"/.test(b))window.sent.push(performance.now()-window.pressedAt);return f(u,o);};}");
   await s.key('b');await wait(30);await s.run('window.pressedAt=performance.now()');await s.key('PageDown');await wait(pause);if(pause>1500)await s.run('window.pressedAt=performance.now()');await s.key('PageDown');await s.until('window.sent.length>=2','the second step');
   const last=await s.run('window.sent.at(-1)');assert.ok(last<(pause>1500?700:2300),pause+': the second went after '+last);
  }
 },
};

const STUDIOS=4;
describe('What the operator did last',{skip:browserPath?false:'No Chrome or Edge on this computer',concurrency:STUDIOS},()=>{
 for(let n=0;n<STUDIOS;n++)describe('studio '+(n+1),{concurrency:1},()=>{
  let s;before(async()=>{s=await startStudio(19100+n*20);});after(()=>s?.stop());
  cases.flatMap(([p,c])=>['late','early'].map(order=>[p,c,order])).filter((_,i)=>i%STUDIOS===n).filter(x=>!only||only.test(x.join(' > '))).forEach(([p,c,order])=>
   test('beats '+p+' on its way: '+c+(order==='late'?', then the old answer':', still loading'),async()=>{await check(s,p,c,order);assert.deepEqual(s.pageErrors.splice(0),[],'no script error in the page');}));
  Object.entries(OTHERS).filter((_,i)=>i%STUDIOS===n).filter(([name])=>!only||only.test(name)).forEach(([name,work])=>
   test(name,async()=>{await s.fresh();await work(s);assert.deepEqual(s.pageErrors.splice(0),[],'no script error in the page');}));
 });
});
