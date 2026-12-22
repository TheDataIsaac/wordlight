// The operator's Sunday workflow in a real browser: the Setup menu, Live only, undo across items, Start Sunday, fixing a
// lyric on screen, reviewing sung songs, and Send on the phone. The rules behind Fix live lyric are tested on their own.
import {test,describe,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {newSong,editSong,songSlides,songSlideId,applySettings,DEFAULT_SETTINGS} from './dist/songs.mjs';
import {storedWords,tidyWords,fixWords,fixLive} from './dist/live-lyric.mjs';

const makeSong=(title,lyrics,arrangement,status='checked')=>editSong(newSong(title),{meta:{artist:'Test Choir',status},lyrics,arrangement});
const HYMN='[Verse 1]\nFirst line wrong\nSecond line\n\n[Chorus]\nSing it out\n\n[Verse 2]\nAnother verse';

describe('Fix live lyric',()=>{
 const song=makeSong('Test Hymn',HYMN,'Verse 1, Chorus, Verse 2, Chorus');
 // The live slides as the studio sends them, from the same cut the deck uses.
 const sent=(settings={},index=0,blank=false)=>{
  applySettings({...DEFAULT_SETTINGS,...settings});
  const slides=songSlides(song,'e1').map(p=>({id:songSlideId('e1',p.position,p.page),type:'song',text:p.text,title:song.title,reference:'x',page:p.page+1,pages:1,song:{entryId:'e1',title:song.title,section:p.section,position:p.position}}));
  return {index,blank,slides:[{id:'other',type:'text',text:'Sing it out',title:'Not this song'},...slides]};
 };
 after(()=>applySettings(DEFAULT_SETTINGS));

 test('finds the stored words, even when capitals and repeat marks changed them for the screen',()=>{
  assert.equal(storedWords(song,sent().slides[1]),'First line wrong\nSecond line');
  assert.equal(storedWords(song,sent({allCaps:true}).slides[1]),'First line wrong\nSecond line');
  assert.equal(storedWords(song,{...sent().slides[1],text:'Words from another song'}),null);
 });
 test('changes every repeat of the words, keeps the slide on screen and a hidden screen hidden, and leaves other slides alone',()=>{
  const live=sent({},2,true),next=fixLive(live,song,'e1','Sing it out','Sing it loud');
  assert.deepEqual(next.slides.map(s=>s.text),['Sing it out','First line wrong\nSecond line','Sing it loud','Another verse','Sing it loud']);
  assert.equal(next.index,2);assert.equal(next.blank,true);
  assert.deepEqual(next.slides.map(s=>s.id),live.slides.map(s=>s.id));
  assert.equal(fixLive(live,song,'someone-else','Sing it out','Sing it loud'),live,'nothing of this song is on screen');
 });
 test('with one line per slide, longer words add slides after the one on screen and shorter words never leave it pointing elsewhere',()=>{
  const live=sent({linesPerSlide:1},2);
  assert.equal(live.slides[2].text,'Second line');
  const longer=fixLive(live,song,'e1','First line wrong\nSecond line','First line right\nSecond line\nThird line');
  assert.deepEqual(longer.slides.slice(1,4).map(s=>s.text),['First line right','Second line','Third line']);
  assert.equal(longer.index,2);assert.deepEqual(longer.slides.slice(1,4).map(s=>[s.page,s.pages]),[[1,3],[2,3],[3,3]]);
  assert.equal(new Set(longer.slides.map(s=>s.id)).size,longer.slides.length,'every slide keeps its own id');
  const shorter=fixLive(live,song,'e1','First line wrong\nSecond line','Only line');
  assert.equal(shorter.slides[shorter.index].text,'Only line');
  assert.equal(fixLive({...live,index:3},song,'e1','First line wrong\nSecond line','Only line').index,2,'a later slide stays the one on screen');
 });
 test('the song is changed in every place, blank lines cannot start a new slide, and words it does not have are refused',()=>{
  const fixed=fixWords(song,'Sing it out',tidyWords('Sing it\n\n  loud  \n'));
  assert.equal(fixed.sections.find(s=>s.label==='Chorus').slides[0],'Sing it\n  loud');
  assert.notEqual(fixed,song);assert.equal(fixWords(song,'Not in it','x'),null);
 });
});

const cwd=path.dirname(fileURLToPath(import.meta.url)),port=18970,debugPort=18971,site='http://127.0.0.1:'+port+'/';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const browserPath=[process.env.CHROME_PATH,'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe','/usr/bin/google-chrome','/usr/bin/chromium'].find(p=>p&&existsSync(p));
if(!browserPath&&process.env.WORDLIGHT_RELEASE_CHECK)throw new Error('The release check needs Chrome or Edge for the workflow tests. Install one or set CHROME_PATH.');

describe('Sunday workflow in the studio',{skip:browserPath?false:'No Chrome or Edge on this computer'},()=>{
let dir,server,chrome,socket,nextId=0;const waiting=new Map(),pageErrors=[];
const ids={};
function cdp(method,params={}){const id=++nextId;socket.send(JSON.stringify({id,method,params}));return new Promise(resolve=>waiting.set(id,resolve));}
async function run(expression){const r=await cdp('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw new Error(r.exceptionDetails.exception?.description||r.exceptionDetails.text);return r.result.value;}
async function until(expression,what){for(let i=0;i<200;i++){if(await run(expression))return;await wait(50);}assert.fail('Timed out waiting for '+what);}
async function settled(check,what){for(let i=0;i<200;i++){if(await check())return;await wait(50);}assert.fail('Timed out waiting for '+what);}
const press=selector=>run('{const el=document.querySelector('+JSON.stringify(selector)+');if(!el)throw new Error("Nothing at "+'+JSON.stringify(selector)+');el.click();}');
// A real mouse click, which only works on something the operator can see and reach.
async function clickOn(selector){
 const at=await run('(()=>{const el=document.querySelector('+JSON.stringify(selector)+'),r=el.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;return {x,y,top:el.contains(document.elementFromPoint(x,y))};})()');
 assert.ok(at.top,selector+' can be reached with the mouse');
 for(const type of ['mousePressed','mouseReleased'])await cdp('Input.dispatchMouseEvent',{type,x:at.x,y:at.y,button:'left',clickCount:1});
}
async function key(name,code=name,modifiers=0){
 const windowsVirtualKeyCode={Escape:27,' ':32,Enter:13,ArrowLeft:37,k:75}[name];
 await cdp('Input.dispatchKeyEvent',{type:name===' '?'keyDown':'rawKeyDown',key:name,code,modifiers,windowsVirtualKeyCode,...(name===' '?{text:' '}:{})});
 await cdp('Input.dispatchKeyEvent',{type:'keyUp',key:name,code,modifiers,windowsVirtualKeyCode});
}
const post=(url,body)=>fetch(site+url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const state=async()=>(await fetch(site+'api/state')).json();
const live=async()=>(await state()).live;
const onScreen=async()=>{const l=await live();return l.slides[l.index]?.text;};
const songNow=async id=>(await (await fetch(site+'api/songs/item?id='+encodeURIComponent(id))).json()).song;
const shown=selector=>run('document.querySelector('+JSON.stringify(selector)+')?.checkVisibility()===true');
// The screen has moved and this page has its answer, so the next press starts from the right slide.
const stepped=async(index,what)=>{await settled(async()=>(await live()).index===index,what);await until("document.querySelector('#liveCaption').textContent.includes('"+(index+1)+" / ')",what+' in the studio');};
const size=(width,height)=>cdp('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
async function open(){await run('window.__old=1').catch(()=>{});await cdp('Page.navigate',{url:site});await until("!window.__old&&document.querySelector('[data-action=settings-open]')!==null",'the studio');}
// Puts a library song in an item of its own and on screen.
async function sing(title,first){
 await press('[data-action=item-new]');await press('[data-tab=songs]');
 const card="[...document.querySelectorAll('[data-action=song-peek]')].find(b=>b.innerText.includes("+JSON.stringify(title)+"))";
 await until(card,title+' in the song list');await run(card+'.click()');
 await until("document.querySelector('#preview').innerText.includes("+JSON.stringify(first)+")",title+' in the preview');
 await press('[data-action=send]');await settled(async()=>(await onScreen())?.includes(first),title+' on screen');
 await until("document.querySelector('#liveStage').innerText.includes("+JSON.stringify(first)+")",title+' on the live copy');
}

before(async()=>{
 dir=await mkdtemp(path.join(tmpdir(),'wordlight-workflow-'));
 server=spawn(process.execPath,['server.mjs','--no-open'],{cwd,env:{...process.env,WORDLIGHT_PORT:String(port),WORDLIGHT_REMOTE_PORT:String(port+5),WORDLIGHT_REMOTE_BIND:'127.0.0.1',WORDLIGHT_DATA_DIR:path.join(dir,'data'),WORDLIGHT_FREESHOW_INDEX:path.join(dir,'none.json')},stdio:'ignore'});
 for(let i=0;i<100;i++){try{if((await fetch(site+'api/health')).ok)break;}catch{}await wait(100);}
 for(const song of [makeSong('Test Hymn',HYMN,'Verse 1, Chorus, Verse 2, Chorus'),makeSong('Unread Song','[Verse 1]\nWords nobody read\n\n[Chorus]\nUnread chorus','Verse 1, Chorus','reserve')]){
  const saved=await (await post('api/songs/library',{song})).json();ids[song.title]=saved.song.source.id;
 }
 chrome=spawn(browserPath,['--headless=new','--remote-debugging-port='+debugPort,'--user-data-dir='+path.join(dir,'browser'),'--no-first-run','--disable-gpu','about:blank'],{stdio:'ignore'});
 let target;for(let i=0;i<150&&!target;i++){try{target=(await (await fetch('http://127.0.0.1:'+debugPort+'/json')).json()).find(t=>t.type==='page');}catch{}await wait(100);}
 socket=new WebSocket(target.webSocketDebuggerUrl);await new Promise(r=>{socket.onopen=r;});
 socket.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&waiting.has(m.id)){waiting.get(m.id)(m.result||{});waiting.delete(m.id);}if(m.method==='Runtime.exceptionThrown')pageErrors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
 await cdp('Runtime.enable');await cdp('Page.enable');await size(1366,690);await open();
 await until("document.querySelector('[data-gs=hide]')!==null",'Getting started');await press('[data-gs=hide]');
});
after(async()=>{
 socket?.close();chrome?.kill();server?.kill();await wait(500);await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200}).catch(()=>{});
});

test('Setup holds every tool that left the top bar, and closes on a choice, a click elsewhere or Escape',async()=>{
 const inBar="[...document.querySelectorAll('.utility-group>.button,.utility-group>details>summary,.top-actions>.button')].map(b=>b.textContent.trim())";
 assert.deepEqual(await run(inBar),['Shows','Present','Timer','Graphics','Live only','Setup']);
 assert.equal(await shown('.setup-list'),false);
 await clickOn('#setupMenu>summary');
 const tools=['help','listen-open','stage-open','phone-remote','settings-open','lower-open-settings','refresh-presentation','export','ui-theme-toggle'];
 assert.deepEqual(await run("[...document.querySelectorAll('.setup-list [data-action]')].map(b=>b.dataset.action)"),tools);
 const box=await run("(()=>{const r=document.querySelector('.setup-list').getBoundingClientRect();return {right:r.right<=innerWidth,bottom:r.bottom<=innerHeight};})()");
 assert.deepEqual(box,{right:true,bottom:true},'the whole menu fits a 1366 x 690 window');
 await key('Escape');assert.equal(await shown('.setup-list'),false);
 await clickOn('#setupMenu>summary');await clickOn('#deckHeadingTitle');assert.equal(await shown('.setup-list'),false);
 // Two clicks open each tool's own window.
 for(const [action,dialog] of [['settings-open','#settingsDialog'],['help','#helpDialog'],['lower-open-settings','#lowerDialog']]){
  await clickOn('#setupMenu>summary');await clickOn('.setup-list [data-action='+action+']');
  await until("document.querySelector('"+dialog+"')?.open",dialog);assert.equal(await shown('.setup-list'),false);
  await run("document.querySelector('"+dialog+"').close()");
 }
});

test('Seven items fit without scrolling, Bible options stay folded, and the live step buttons say what they do',async()=>{
 while(await run("document.querySelectorAll('.item-li').length")<7)await press('[data-action=item-new]');
 const list=await run("(()=>{const l=document.querySelector('.item-list'),r=document.querySelector('#rundown');return {items:l.children.length,list:l.scrollHeight-l.clientHeight,rundown:r.scrollHeight-r.clientHeight};})()");
 assert.deepEqual(list,{items:7,list:0,rundown:0});
 await press('[data-tab=passage]');
 assert.equal(await shown('#referenceLookup')&&await shown('#lookupTranslation'),true);
 for(const id of ['#secondVersion','#passageLayout','#passageText','#versionLabel','[data-action=versions-open]'])assert.equal(await shown(id),false,id+' is folded away');
 await press('#bibleOptions>summary');await until("document.querySelector('#bibleOptions').open",'the options');
 assert.equal(await shown('#passageText'),true);
 await wait(50);await press('[data-tab=slides]');await press('[data-tab=passage]');
 assert.equal(await shown('#passageText'),true,'still open after another tab');
 await press('#bibleOptions>summary');
 assert.deepEqual(await run("[...document.querySelectorAll('[data-action=live-prev],[data-action=live-next]')].map(b=>b.textContent.trim())"),['Previous live','Next live']);
});

test('Nothing in the studio is smaller than 12 px, and what is read in a service is at least 13 px',async()=>{
 await sing('Test Hymn','First line wrong');
 const small="[...document.querySelectorAll('#app *')].filter(el=>!el.closest('.stage-frame')&&el.getClientRects().length&&[...el.childNodes].some(n=>n.nodeType===3&&n.data.trim())&&parseFloat(getComputedStyle(el).fontSize)<12).map(el=>el.className+': '+el.textContent.trim().slice(0,30))";
 for(const tab of ['slides','passage','songs','words','design']){await press('[data-tab='+tab+']');await wait(100);assert.deepEqual(await run(small),[],tab);}
 for(const selector of ['.item-name','.step','#liveCaption','#companionStatus','#liveSongBar .button','#toolbarNext','#screenToggle','#standbySelect','.slide-card .card-title','.live-copy','#lowerSwitch'])
  assert.ok(await run("parseFloat(getComputedStyle(document.querySelector('"+selector+"')).fontSize)")>=13,selector);
});

test('Live only shows the live slide large with the next one, steps and jumps, and one click goes back',async()=>{
 const studioWidth=await run("document.querySelector('#liveStage').clientWidth");
 await clickOn('#liveOnlyToggle');
 for(const gone of ['.topbar','.sidebar','#preview','[data-action=send]','.deck-actions','#setupMenu'])assert.equal(await shown(gone),false,gone+' is put away');
 for(const here of ['#liveStage','#nextStage','#toolbarPrev','#toolbarNext','#screenToggle','#standbySelect','#lowerSwitch','#liveSongBar [data-action=song-fix-live]'])assert.equal(await shown(here),true,here+' is there');
 assert.ok(await run("document.querySelector('#liveStage').clientWidth")>studioWidth*1.6,'the live slide is much larger');
 assert.equal(await run("document.querySelector('.main').scrollHeight-document.querySelector('.main').clientHeight"),0,'everything fits');
 await until("document.querySelector('#nextStage').innerText.includes('Sing it out')",'the next slide');
 assert.equal(await run("document.querySelector('#nextCaption').textContent"),'Chorus · Test Hymn');
 // The strip follows the screen without changing what the full studio remembers.
 assert.equal(await run("document.querySelectorAll('#deck [data-action=live-deck-jump]').length"),4);
 assert.equal(await run("localStorage.getItem('wordlight-deck-mode')"),null);
 await clickOn('#toolbarNext');await stepped(1,'Next live');
 await until("document.querySelector('#nextStage').innerText.includes('Another verse')",'the slide after it');
 await key(' ','Space');await stepped(2,'Space');
 await clickOn('#toolbarPrev');await stepped(1,'Previous live');
 await clickOn('#deck [data-live-index="3"]');await stepped(3,'a jump to the last slide');
 await until("document.querySelector('#nextStage').dataset.empty==='This is the last slide'&&document.querySelector('#toolbarNext').disabled",'the end of the deck');
 await clickOn('#screenToggle');await settled(async()=>(await live()).blank,'Hide');await until("document.querySelector('#screenToggle').textContent==='Show screen'",'the way back');
 await clickOn('#screenToggle');await settled(async()=>!(await live()).blank,'Show');await until("document.querySelector('#screenToggle').textContent==='Hide screen'",'the screen back in the studio');
 // The preview cannot be seen here, so nothing in it can be sent by a key.
 const before=(await live()).updated;await key('Enter','Enter',8);await key('k','KeyK',2);await wait(200);
 assert.equal((await live()).updated,before);assert.notEqual(await run("document.querySelector('#paletteDialog')?.open"),true);
 // A reload comes back to the same view.
 await open();assert.equal(await shown('.topbar'),false);await until("document.querySelector('#liveStage').innerText.includes('Sing it out')",'the screen after a reload');
 await clickOn('#liveOnlyToggle');
 assert.equal(await shown('.topbar')&&await shown('#preview')&&await shown('[data-action=send]'),true);assert.equal(await shown('#nextStage'),false);
 assert.equal(await run("document.querySelector('#liveSongBar').closest('.live-column')!==null"),true);
 await until("document.querySelector('#preview').clientWidth>300&&document.querySelector('#preview .stage-canvas').getBoundingClientRect().width>300",'the preview at its size again');
 assert.equal(await run("document.querySelectorAll('#deck [data-action=live-deck-jump]').length"),0,'the strip is back on this item');
});

test('Undo brings back deletions from several items, newest first, each into the item it came from',async()=>{
 const names="[...document.querySelectorAll('#rundown .item-name')].map(n=>n.textContent)";
 const words=async()=>{const s=await state(),show=s.library.shows.find(x=>x.id===s.library.activeShowId);return show.scenes.map(x=>[...(x.id===show.activeSceneId?show.draft:x.draft).textSlides||[]].map(t=>t.heading));};
 const addText=async heading=>{
  await press('[data-action=item-new]');await press('[data-tab=slides]');await run("document.querySelector('#deck [data-action=new-text]').click()");
  await until("document.querySelector('#textHeading')!==null",'the slide editor');
  await run("{const h=document.querySelector('#textHeading');h.value="+JSON.stringify(heading)+";h.dispatchEvent(new Event('input',{bubbles:true}));}");
 };
 await addText('Welcome');await addText('Offering');
 await press('#deletePreview');
 await run("[...document.querySelectorAll('#rundown .item-row')].find(r=>r.textContent.includes('Welcome')).click()");await wait(100);
 await until("[...document.querySelectorAll('#deck .slide-card')].some(c=>c.innerText.includes('Welcome'))",'the first item');
 await press('#deletePreview');
 // On a third item, both can still be undone.
 await run("document.querySelectorAll('#rundown .item-row')[0].click()");await wait(100);
 assert.equal(await run("document.querySelector('#undoPreview').textContent"),'Undo delete (2)');
 await press('#undoPreview');await settled(async()=>(await words()).flat().includes('Welcome'),'the newest deletion back');
 assert.equal((await words()).flat().includes('Offering'),false);
 await press('#undoPreview');await settled(async()=>(await words()).flat().includes('Offering'),'the older one back');
 const back=(await words()).filter(w=>w.length);assert.deepEqual(back,[['Welcome'],['Offering']],'each in its own item');
 assert.equal(await run("document.querySelector('#undoPreview').hidden"),true);assert.ok((await run(names)).length>7);
});

test('Fix live lyric changes the screen in place, the show and the song library, and says when words cannot be saved',async()=>{
 await sing('Test Hymn','First line wrong');
 await press('#toolbarNext');await stepped(1,'the chorus');
 await press('#toolbarPrev');await stepped(0,'verse 1 again');
 await clickOn('[data-action=song-fix-live]');await until("document.querySelector('#lyricDialog')?.open",'the editor');
 assert.equal(await run("document.querySelector('#lyricWords').value"),'First line wrong\nSecond line');
 // Emptying it is refused, and the screen is left alone.
 await run("document.querySelector('#lyricWords').value='  '");await press('[data-action=song-fix-save]');
 await until("document.querySelector('#lyricError').textContent!==''",'the refusal');assert.equal(await onScreen(),'First line wrong\nSecond line');
 await run("document.querySelector('#lyricWords').value='First line right\\nSecond line'");await run("document.querySelector('#lyricWords').focus()");await key('Enter','Enter',2);
 await settled(async()=>await onScreen()==='First line right\nSecond line','the new words on screen');
 const now=await live();assert.equal(now.index,0);assert.equal(now.blank,false);assert.equal(now.slides.length,4);
 await settled(async()=>(await songNow(ids['Test Hymn'])).sections[0].slides[0]==='First line right\nSecond line','the song library');
 await until("!document.querySelector('#lyricDialog').open&&document.querySelector('#preview').innerText.includes('First line right')",'the show copy');
 await settled(async()=>{const s=await state();return JSON.stringify(s.library).includes('First line right');},'the saved show');
});

test('Review sung songs lists only sung songs still marked Check first, and Words are right clears one',async()=>{
 await press('[data-tab=songs]');await wait(200);
 assert.equal(await shown('[data-action=song-review-open]'),false,'nothing to review before it is sung');
 await sing('Unread Song','Words nobody read');
 await until("document.querySelector('[data-action=song-review-open]')?.textContent.trim()==='Review sung songs 1'",'the count');
 await press('[data-action=song-review-open]');await until("document.querySelector('#reviewDialog')?.open",'the list');
 assert.deepEqual(await run("[...document.querySelectorAll('.review-song strong')].map(s=>s.textContent)"),['Unread Song']);
 await press('[data-action=song-review-check]');
 await until("document.querySelectorAll('.review-song').length===0",'an empty list');
 assert.equal((await songNow(ids['Unread Song'])).meta.status,'checked');
 await press('[data-action=song-review-close]');await until("document.querySelector('[data-action=song-review-open]')===null",'the button to go');
 // The search that runs in its own worker knows straight away.
 const found=(await (await fetch(site+'api/songs?q=nobody')).json()).items.find(s=>s.name==='Unread Song'||s.title==='Unread Song');
 assert.equal(found.status,'checked');
});

test('Start Sunday keeps the last show and opens a new dated one with the same items, emptied',async()=>{
 await until("document.querySelector('#saveStatus').textContent.startsWith('Saved')",'everything saved');await wait(700);
 const before=await state(),old=before.library.shows.find(s=>s.id===before.library.activeShowId),screen=await onScreen();
 await press('[data-action=shows]');await until("document.querySelector('[data-action=start-sunday]')!==null",'Shows');
 await press('[data-action=start-sunday]');
 await settled(async()=>(await state()).library.shows.length===before.library.shows.length+1,'the new show');
 const now=(await state()).library,show=now.shows.find(s=>s.id===now.activeShowId);
 assert.match(show.draft.title,/^Sunday \d{1,2} \w+ \d{4}$/);
 assert.equal(show.scenes.length,old.scenes.length);
 assert.equal(await run("[...document.querySelectorAll('#rundown .item-count')].every(c=>c.textContent==='0')"),true,'every item is empty');
 assert.ok(now.shows.some(s=>s.id===old.id),'last week is kept');assert.equal(await onScreen(),screen,'the screen did not change');
 // Pressed again, it opens the same show instead of making another.
 await press('[data-action=shows]');await press('[data-action=start-sunday]');await wait(300);
 assert.equal((await state()).library.shows.length,now.shows.length);
});

test('The phone: a card opens its parts at once, Send puts the song up, and Check first still asks for a read',async()=>{
 const song=await songNow(ids['Unread Song']);await post('api/songs/library',{song:{...song,meta:{...song.meta,status:'reserve'}},expectedModified:song.source.modified});
 await post('api/remote/password',{password:'workflow test pass'});await post('api/remote/enabled',{enabled:true});
 await cdp('Page.navigate',{url:'http://127.0.0.1:'+(port+5)+'/remote'});await until("document.querySelector('#password')&&!document.querySelector('#login').hidden",'the sign-in form');
 await run("document.querySelector('#password').value='workflow test pass';document.querySelector('#login').requestSubmit()");await until("!document.querySelector('#remote').hidden",'the phone signed in');
 await press('#tab-songs');
 const search=async(words,title)=>{await run("{const q=document.querySelector('#songSearch');q.value="+JSON.stringify(words)+";q.dispatchEvent(new Event('input',{bubbles:true}));}");await until("document.querySelector('.song-card')?.textContent.includes("+JSON.stringify(title)+")",title);};
 await search('another verse','Verse 2: Another verse');
 const before=(await live()).updated;
 await press('.song-card');await until("!document.querySelector('#songDetail').hidden",'the parts');
 assert.equal((await live()).updated,before,'opening changes nothing on screen');
 await press('#songBack');await search('another verse','Verse 2: Another verse');
 await press('.song-send');await settled(async()=>await onScreen()==='Another verse','the matched part on screen');
 const sent=(await live()).updated;
 await search('nobody','Words nobody read');await press('.song-send');
 await until("!document.querySelector('#songDetail').hidden",'the words to read first');
 await wait(300);assert.equal((await live()).updated,sent,'a Check first song waits for a read');
});

test('No script errors anywhere in the run',()=>assert.deepEqual(pageErrors,[]));
});
