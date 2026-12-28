import {freshPresentationFiles,refreshedOutputURL} from './refresh.mjs';
import {fitStage} from './fit.mjs';
import {readLibrary,saveLibrary,chooseLocalLibrary,libraryTime} from './storage.mjs';
import {lookupYoruba,YORUBA_CREDIT} from './yoruba.mjs';
import {cleanTimer,timerValue,timerSigned,timerState,formatTimer,changeTimer,nextOccurrence,cleanTimerAppearance,timerAppearanceStyle,clockDifference} from './timer.mjs';
import {applyPastedNKJV,applyBiblePassage,applySecondVersion,cleanLibrary,createShow,activeShow,mergeShows,slideGroups,moveGroups,removeGroups,copyGroups,groupKey,MAX_SHOWS,MAIN_SCENE,activeScene,sceneDraft,switchScene,addScene,renameScene,removeScene,restoreScene,copyShow,moveSlides,removeSlides,copySlides,itemSummary,isEmptyDraft,addItem,moveScene,applyDesignToAll,undoDesignToAll,backgroundAssetIds,wordsToAll,undoWordsToAll,planSplit,itemForSlides,placePassageLast,splitItem,undoSplit,addContent,blankPresentation,clearItemDraft,showMarks,mergeShow,autoItemName as autoName,serviceOrder,sundayShow,sundayTitle} from './library.mjs';
import {parseReference,suggestBooks,withBook,filterSelectedVerses} from './reference.mjs';
import {lowerThirdFlow,cleanLowerThird,lowerThirdBandStyle,lowerThirdContent} from './lowerthird.mjs';
import {cleanGraphics,graphicsFor,graphicsMarkup,graphicsTimerShown,screenGraphics,dropPlace,startTickers,liftedLowerThird,tickerShowing,tickerEndsAt,GRAPHICS_KINDS,GRAPHICS_POSITIONS,GRAPHICS_LIMITS} from './graphics.mjs';
import {MAX_SAVED_GRAPHICS,KIND_NAMES,cleanSavedGraphics,savedIsOn,hasWords,switchSaved,savedGraphicsMarkup,savedFromTile,paintSavedStates,tickerRuns} from './saved-graphics.mjs';
import {bollsPassage,bollsChapter} from './bolls.mjs';
import {readPairing,savePairing,forgetPairing,companionStatus,sendToCompanion,needsResend,nextPending,isOlderSend,companionLive,createBridgeQueue,describeViewers,COMPANION_URL} from './bridge.mjs';
import {pickerBooks,pickVerse,selectionReference,chapterReference,versesIn,readRecent,rememberRecent} from './picker.mjs';
import {matchingBooks,completeBook} from './reference.mjs';
import {newSong,editSong,songToText,arrangementText,readSongFile,songFile,captureSong,addCapturedLine,setlistLines,settings,applySettings,cleanSettings,asksCatalog,matchedSlide,foldWords,LINES_PER_SLIDE,MAX_STANDBY_PRESETS,templateBlanks,fillTemplate,QUICK_TEXT_TARGETS} from './songs.mjs';
import {adjacentVerse,adjacentByChapter,rangeFromResponse,TRANSLATIONS,isLookupKey,versesReference} from './scripture.mjs';
import {readLimitedJSON} from './readlimit.mjs';
import {looksLikeWords,verseResultsMarkup} from './verse-search.mjs';
import {AO_KEY,AO_CATALOG_URL,catalogRows,filterRows,coverage,aoCredit,aoChapter,lookupAO,readPinned,savePinned,PINNED_KEY} from './versions.mjs';
import {openPhoneRemote} from './remote-setup.mjs';
import {songFromImportedFile,decodeSongFile} from './song-import.mjs';
import {openStageDisplay} from './stage-setup.mjs';
import {setupListening,openListening,paintBar as paintListenBar} from './listen-panel.mjs';
import {setupServiceLog,openServiceLog,markCurrentMoment} from './service-log-panel.mjs';
import {loadNotices,paintNotices} from './notices-bar.mjs';
import {setupGettingStarted,paintGettingStarted,reopenGettingStarted} from './getting-started.mjs';
import {showUpdates,refreshUpdates} from './update-setup.mjs';
import {createRecentScenes,groupScenes,quickScenes,sceneButton,scenePanelMarkup} from './obs-scenes.mjs';
import {mountSettingsExtras,updateObsStatus,getObsStatus,switchObsScene,paintStandbySection,setStandbyFormAsset,resetStandbyEdit} from './settings-extras.mjs';
import {setupPalette,openPalette,togglePalette} from './palette.mjs';
import {storedWords,tidyWords,fixWords,fixLive} from './live-lyric.mjs';
import {createUndoStack,undoHome,restoreDeleted} from './undo.mjs';
import {stageMarkup,lowerThirdMarkup} from './slide-render.mjs';
import {stripMarkdown} from './markdown.mjs';
import {slidesPanelMarkup,applyMarkdownFormat} from './studio-slides.mjs';
import {songViewControlsMarkup,songResultsMarkup,songSplitPreviewMarkup,songDetailMarkup,songReviewMarkup} from './studio-songs.mjs';
import {FONTS,THEMES,DEFAULT,SLIDE_PRESETS,cleanDraft,deckFor,snapshot,validLive,applyLiveOp,diffLiveOp,sameDeck,cleanStandby,occurrences,matchRegex,safeColor,getHighlights,nextHighlightColor,highlightPalette,highlightSegments,safeEmphasis,contrastInk,cleanTextSlide,fitPadding,FIT_PADDING,assetId,referenceSize,lowerReferenceSize,REFERENCE_SIZE,LOWER_REFERENCE_SIZE} from './core.mjs';
const $=s=>document.querySelector(s);
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const clone=v=>JSON.parse(JSON.stringify(v));
const icons={book:'M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2zM12 6v15',screen:'M3 4h18v13H3zM8 21h8M12 17v4',arrow:'M5 12h14M14 7l5 5-5 5',plus:'M12 5v14M5 12h14',download:'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5',upload:'M12 16V3M7 8l5-5 5 5M4 16v5h16v-5',chevron:'M9 5l7 7-7 7',left:'M15 5l-7 7 7 7',check:'M5 12l4 4L19 6',spark:'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z',search:'M21 21l-6-6M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',copy:'M8 8h13v13H8zM16 8V3H3v13h5',expand:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',eye:'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12',sun:'M12 3v2M12 19v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M3 12h2M19 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0'};
const icon=name=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+(icons[name]||icons.book)+'"/></svg>';
function load(key){try{return JSON.parse(localStorage.getItem(key));}catch{return null;}}
let draft;try{draft=cleanDraft(load('wordlight-draft')||clone(DEFAULT));}catch{draft=clone(DEFAULT);}
// Output pages (OBS, the projector) draw only the screen on air, so they never read the studio's library.
const outputPage=['output','lower','graphics'].includes(new URLSearchParams(location.search).get('view'));
let library,libraryError='',recoveredLibrary=false;try{if(outputPage)throw null;const saved=readLibrary(localStorage,draft);library=saved.library;recoveredLibrary=saved.recovered;draft=activeShow(library).draft;}catch(err){if(err)libraryError=err.message;library=cleanLibrary(null,draft);}
let saveStatusText=libraryError?'Saved data needs recovery':recoveredLibrary?'Recovered previous save':'Saved in this browser';
const cachedLive=load('wordlight-live');let live=validLive(cachedLive)?cachedLive:{...snapshot(draft),blank:true};
// Deck selection mode, universal double-click detector, and the last removed scene.
let deckSelecting=false,deckSelection=new Set(),lastCardClick=null,removedScene=null;
// presses: every click and key. A click, something else, and the same click again is not a double-click, however quick.
let lastIntent={key:'',time:0,x:0,y:0},presses=0;
for(const type of ['click','keydown'])document.addEventListener(type,()=>{presses++;},true);
function dblIntent(key,ev){
 if(!ev||ev.detail===0){lastIntent={key:'',time:0,x:0,y:0};return false;}
 const near=Math.abs(ev.clientX-lastIntent.x)<16&&Math.abs(ev.clientY-lastIntent.y)<16;
 const hit=lastIntent.key===key&&near&&presses===lastIntent.presses+1&&(ev.detail>=2||(ev.timeStamp-lastIntent.time)<550);
 lastIntent=hit?{key:'',time:0,x:0,y:0}:{key,time:ev.timeStamp,x:ev.clientX,y:ev.clientY,presses};
 return hit;
}
function resetIntent(){lastIntent={key:'',time:0,x:0,y:0};lastCardClick=null;}
let uiTheme='dark';try{if(localStorage.getItem('wordlight-ui-theme')==='light')uiTheme='light';}catch{}
function applyUiTheme(){
 if(isOutput)return;
 document.documentElement.dataset.uiTheme=uiTheme;
 const meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.content=uiTheme==='light'?'#f3f6fa':'#0f141b';
 const btn=$('#uiThemeToggle');
 if(btn){btn.innerHTML=setupRow(uiTheme==='dark'?'Light studio':'Dark studio','Changes this studio only, not the screen');}
}
function toggleUiTheme(){
 uiTheme=uiTheme==='dark'?'light':'dark';
 try{localStorage.setItem('wordlight-ui-theme',uiTheme);}catch{}
 applyUiTheme();
}
// Web studio pairing with the local companion, and its last known state (also shown in the live bar).
let pairing=null;try{pairing=readPairing(localStorage);}catch{}
let companion={state:pairing?'checking':'unpaired'},shownCompanionState='';
// The projector window was open at some point this session: if it closes while slides are live, the studio says so in red.
let projectorSeen=false;
// A Send from this web studio that has not reached the companion yet (see nextPending). Kept in memory only.
let pendingLive=null,latestSend=null;
// Images in the companion's store (graphics and slide backgrounds), and the graphics dialog state.
let graphicsAssets=[],graphicsUpload='logo',graphicsDraft=null,previewBackground=false,designAssets=false;
// The saved graphic being changed in the Graphics window, the name typed for it, and whether the set-up part is open.
let savedEditing='',savedForm={kind:'logo',name:''},graphicsSetupOpen=null;
// Previous/Next verse clicks waiting to be applied, and whether a step is running.
// The Previous/Next verse presses being carried out, or null. A newer choice ends them.
let verseRun=null;
let savedSongView='cards';try{const v=localStorage.getItem('wordlight-song-view');if(['cards','compact','split'].includes(v))savedSongView=v;}catch{}
const songState={source:'all',native:undefined,freeshow:undefined,query:'',category:'',view:savedSongView,highlight:0,highlightId:'',highlightMoved:false,justSent:false,items:[],total:0,library:0,categories:null,selected:null,hit:null,peekEntryId:'',peeking:Promise.resolve(),peekRequest:0,lastClick:null,arrangementId:'',error:'',request:0,abort:null,timer:0,captureOpen:false,setlistOpen:false,setlistText:'',setlist:[],splitLoading:false,catalog:false,catalogPending:false,catalogBusy:false,catalogError:'',catalogTimer:0,shownFor:''};
// Every keyboard shortcut, once. The shortcuts window, the button tooltips and Quick jump's > commands are made from this
// list, and an entry with run is what the key does, so the help can never say something else (see runShortcut). A key with
// Ctrl, Alt or F2 works while typing too; any other key works outside typing boxes. Ctrl is also Cmd on a Mac. Entries
// without run are the keys that depend on where the cursor is. command is the short name after > in Quick jump.
const SHORTCUT_GROUPS=[['find','Search & Navigation'],['send','Preview & Send'],['live','Live Controls & Safety'],['tools','Show & Tools']];
const SHORTCUTS=[
 {id:'bible',group:'find',keys:['Ctrl+F','J'],label:'Bible search',description:'puts the cursor in the Bible box',scope:'Anywhere',command:'b',run:()=>shortcutSearch('passage')},
 {id:'songs',group:'find',keys:['Ctrl+S'],label:'Song search',description:'puts the cursor in the song box',scope:'Anywhere',command:'s',run:ev=>!!ev&&saveOpenEditor()||shortcutSearch('songs')},
 {id:'palette',group:'find',keys:['Ctrl+K'],label:'Quick jump',description:'to a verse, song, item or action. Type > for commands',scope:'Anywhere',run:()=>togglePalette()},
 {id:'results',group:'find',keys:['↑','↓'],label:'Move',description:'through songs, verses, items or the Setup menu',scope:'In a list or its search box'},
 {id:'leave',group:'find',keys:['Esc'],label:'Leave the box',description:'so single keys work. After sending a song: Esc, then C',scope:'In a typing box'},
 {id:'heard',group:'find',keys:['L'],label:'Newest verse heard',description:'goes to the preview (Listen)',scope:'Outside typing boxes'},
 {id:'preview',group:'send',keys:['Enter'],label:'Preview',description:'the marked song or verse. Never sends',scope:'In a search box'},
 {id:'send',group:'send',keys:['Shift+Enter','Alt+Enter'],label:'Send',description:'the row the cursor is on, or else the preview',scope:'Anywhere'},
 {id:'add',group:'send',keys:['Ctrl+Enter'],label:'Add the song',description:'to this show for later',scope:'In song search'},
 {id:'item-next',group:'send',keys:['Alt+↓'],label:'Next item',description:'goes to the preview',scope:'Anywhere',command:'n',run:ev=>shortcutItem(1,ev)},
 {id:'item-prev',group:'send',keys:['Alt+↑'],label:'Previous item',description:'goes to the preview',scope:'Anywhere',command:'p',run:ev=>shortcutItem(-1,ev)},
 {id:'version-next',group:'send',keys:['Alt+V','V'],label:'Next Bible version',description:'in the preview. The screen keeps its own',scope:'Anywhere',command:'v',run:()=>shortcutVersion(1)},
 {id:'version-prev',group:'send',keys:['Alt+Shift+V','Shift+V'],label:'Bible version before',description:'in the preview',scope:'Anywhere',run:()=>shortcutVersion(-1)},
 {id:'next',group:'live',keys:['Space','→','Page Down'],label:'Next slide',description:'or the next verse at the end of a passage',scope:'Outside typing boxes'},
 {id:'prev',group:'live',keys:['←','Page Up'],label:'Previous slide',description:'or the verse before',scope:'Outside typing boxes'},
 {id:'section',group:'live',keys:['1–9','C','P','G','T','E'],label:'Song section',description:'verse, chorus, pre-chorus, bridge, tag, ending',scope:'Outside typing boxes'},
 {id:'words',group:'live',keys:['F2'],label:'Clear or restore the words',description:'and keep the background',scope:'Anywhere',run:()=>{toggleClearText();}},
 {id:'hide',group:'live',keys:['Shift+F2','B'],label:'Hide or show the screen',description:'',scope:'Anywhere',run:()=>{toggleBlank();}},
 {id:'black',group:'live',keys:['Shift+B'],label:'Blackout',description:'solid black, or back',scope:'Outside typing boxes',run:()=>{toggleBlackout();}},
 {id:'live-only',group:'tools',keys:['Ctrl+O','O'],label:'Live only',description:'on or off. Esc leaves it too',scope:'Anywhere',command:'l',run:()=>shortcutLiveOnly()},
 {id:'save',group:'tools',keys:['Ctrl+S'],label:'Save',description:'the song or lyric being edited',scope:'In a song editor'},
 {id:'mark',group:'tools',keys:['M'],label:'Mark this moment',description:'in the service log',scope:'Outside typing boxes',run:()=>{if(!isLocal)return false;markCurrentMoment('');}},
 {id:'shortcuts',group:'tools',keys:['Ctrl+/','?'],label:'Keyboard shortcuts',description:'this list',scope:'Anywhere',command:'?',run:()=>toggleShortcuts()}
];
const shortcutKeys=id=>SHORTCUTS.find(s=>s.id===id).keys.join(' or ');
// Set when a shortcut or Quick jump has just put something in the preview while the cursor stays elsewhere: Shift+Enter
// then sends that preview, not the row or search box the cursor happens to be on. Choosing or typing anything clears it.
// 'version', 'lookup' (a verse heard) and 'song' (from Quick jump) can fail to load: the first Shift+Enter after that says
// so and sends nothing. quickSong is that song; ready once it has loaded or been dropped.
let previewAsked=false,heardFailed='',quickSong=null;
// Where the focus goes back to when each window closes (see dialogs, below), and the last button pressed.
const dialogFocus=new Map();let lastTrigger=null,liveOnlyReturn=null;
// How long the typing pauses before a connected song catalog is asked, because each search counts against its hourly limit.
const CATALOG_WAIT_MS=500;
const songPreviewCache=new Map();
function cacheSong(id,song){songPreviewCache.delete(id);songPreviewCache.set(id,song);if(songPreviewCache.size>40)songPreviewCache.delete(songPreviewCache.keys().next().value);}
// Non-destructive scratch preview when browsing songs from a Scripture or Presentation item (creates zero stray items).
let songScratch=null;
function buildScratchDraft(song,arrangementId){
 const copy={...song,arrangementId:arrangementId||song.arrangementId};
 return cleanDraft({schema:1,title:song.title,passage:'',reference:'',translation:'',includePassage:false,theme:draft.theme,font:draft.font,fontSize:draft.fontSize,bold:draft.bold,italic:draft.italic,brand:draft.brand,accent:draft.accent,fit:draft.fit,fitPadding:draft.fitPadding,backgroundAssetId:draft.backgroundAssetId,backgroundDim:draft.backgroundDim,referenceSize:draft.referenceSize,lowerReferenceSize:draft.lowerReferenceSize,referenceColor:draft.referenceColor,songs:[{entryId:'scratch-'+song.id,song:copy}]});
}
function previewDraft(){return songScratch?songScratch.draft:draft;}
function clearSongScratch(){songScratch=null;}
// Back from a song being looked at to the open item, for anything that is about the item: a send is made from what the
// preview holds, so without this the song would go instead.
function leaveSong(){if(songScratch){resetIntent();clearSongScratch();renderPreview();renderDeck();syncSongResultsSelection();paintSongSplit();}}
// What the operator did last counts. Everything that can still arrive in the preview (a passage, words being searched for,
// another version, a song, verse steps) is dropped by the next choice, so nothing asked for earlier lands on top of it or is
// sent in its place. A send that has to wait remembers choice and does not go if it has moved on. keepVersion: another
// version of the open passage goes on loading when only another verse of it is picked. A song marked in an empty song box is
// no longer the last thing chosen either, so Shift+Enter there is about the preview again. keepMark: it is that song. The
// same goes for a verse marked in the list of verses found.
let songAsked=null,songAdding=null;
// Songs on their way into the show. Those the search box was changed for are given up.
const addingSongs=()=>songAdding?.choice===choice&&[...songAdding.songs].some(s=>s.still());
// songSearch: a song being searched for or added, before anything of it is on its way to the preview.
let choice=0,wordSearch=0,songSearch=0,movesHeld=null;
const FINDING_PASSAGE='Still finding that passage. Press again in a moment.',FINDING_SONG='Still finding that song. Press again in a moment.',STILL_LOADING='Still loading. It goes on screen as soon as it is here.',STILL_ADDING='Still loading. It is added as soon as it is here.',STILL_UNREAD='Still loading. Its words have to be checked before it is sent.';
const CHOSE_ELSE='something else was chosen while it was loading.',TYPED_ON='the song search was changed while it was loading.';
function newChoice({keepVersion=false,keepMark=false}={}){
 choice++;verseRun=null;movesHeld?.free();
 if(!keepVersion||!versionLoad?.stay){
  const busy=lookupBusy;++lookupId;lookupBusy=false;versionLoadToken++;versionLoad=null;
  if(busy){renderVerseNavigation();const status=$('#lookupStatus');if(status)status.textContent='';}
 }
 versionFailed='';failedWant=null;++verseSearchId;wordSearch=0;songSearch=0;
 if(verseSearch?.busy){verseSearch=null;paintVerseResults();}
 dropSongPeek();
 if(!keepMark)dropMark();
 if(verseMark>=0)markVerse(-1);
}
function dropMark(unless=''){if(songState.highlightMoved&&songState.highlightId!==unless&&!songState.query.trim()){markSong(0,false);syncSongResultsSelection();}}
// The slide the preview shows, whatever put it there.
function previewKey(){const active=previewDraft(),deck=deckFor(active);return deckKey()+'|'+(songScratch?.entryId||'')+'|'+((deck.find(s=>s.id===active.previewId)||deck[0])?.id||'');}
// base is the screen as it was at the press. If something newer has gone up since, or is on its way there, a send that was
// dropped has nothing to say.
const newerHere=base=>!!(moving||goingUp||verseRun)||lastMade?.turn>base.turn||hiddenAt>base.pressed;
function nothingSent(why,base){if(hiddenAt>base.pressed&&hideWarned())return false;if(![CHOSE_ELSE,TYPED_ON].includes(why)||!newerHere(base)&&unchanged(base))toast('Nothing was sent: '+why);return false;}
// found is false when a lookup was dropped. With a newer one on its way, that one has the say.
function sayDropped(found,base){if(found===false&&!lookupBusy)nothingSent(CHOSE_ELSE,base);}
// A song still on its way to the preview is dropped, so it cannot land in front of the scripture asked for since.
function dropSongPeek(){++songState.peekRequest;songState.peekBusy=null;if(songState.splitLoading){songState.splitLoading=false;paintSongSplit();}}
// The passage is sent instead: a song being searched for or opened is given up.
function dropSong(){if(songSearch||addingSongs())newChoice({keepVersion:true});dropSongPeek();}
// Typing or going through the results drops a song from Quick jump that is still loading. A song being sent goes on.
function dropQuickSong(){if(quickSong&&!quickSong.ready)dropSongPeek();}
// Every change to the song search counts, so typing it back to what it was does not bring a dropped send back.
// A song being added with its own button is not from the search box, so it goes on.
function songSearchChanged(){songState.edits=(songState.edits||0)+1;if(songAsked?.choice===choice){songSearch=0;if(songAsked.hit&&songState.peekBusy)dropSongPeek();}}
function refreshScratchLook(){if(!songScratch)return;const prev=songScratch.draft.previewId;songScratch.draft=buildScratchDraft(songScratch.song,songScratch.arrangementId);songScratch.draft.previewId=prev;}
// The song being captured, and the chain of library saves so they reach the laptop in order.
const capture={entryId:'',saving:Promise.resolve()};
// The last slides, passages and songs deleted, kept while moving between items.
const deletions=createUndoStack();
// Rundown state: the last item action that can be undone, whether Item actions is open, and item summaries.
let itemUndo=null,itemMenuOpen=false,summaryCache=new WeakMap();
// The live song, OBS, rundown and live-bar caches. Up here because the first draw runs before the rest of this file has loaded.
let lastLiveObsHtml='',lastScenePanelHtml='',lastRundownHtml='',lastScreenToggleKey='',lastLiveBarHtml='',lastSyncedLive=0,companionPoll=null;
// The web studio's Sends to the paired companion, one at a time (see createBridgeQueue).
const bridge=createBridgeQueue((screen,base,signal)=>sendToCompanion(pairing,screen,(url,options)=>fetch(url,{...options,signal:AbortSignal.any([options.signal,signal])}),base));let pendingAt=0;
let lastLiveSongHtml='',lastLiveSongActive='',lastSongChipClickAt=0,cameraOnly=false,lastCameraOnlyRev=0;
// The studio has lost Wordlight, so what it shows is only the last screen it heard of (LAST KNOWN). Kept apart from
// localReachable, which a failed library save also turns off while the screen is perfectly well.
let streamLost=false,streamLostTimer=null;
// Each run of Wordlight has its own id. After a restart its screens may be numbered lower (a restored backup), so the
// first one is taken whatever its number, and the camera-only count starts again. The runs before it are remembered: an
// answer or message that one of them sent late says nothing about now, so false means that nothing in it may be used.
let lastServerSessionId='',serverRestarted=false;const retiredSessions=new Set();
function noteServerSession(id){
 if(!id||id===lastServerSessionId)return true;
 if(retiredSessions.has(id))return false;
 if(lastServerSessionId){
  retiredSessions.add(lastServerSessionId);if(retiredSessions.size>20)retiredSessions.delete(retiredSessions.values().next().value);
  serverRestarted=true;lastSyncedLive=0;lastCameraOnlyRev=0;stateFetchGen++;
 }
 lastServerSessionId=id;return true;
}
// Moves on with each question about the screen and each newer screen, so an answer that was overtaken on its way is known.
let stateFetchGen=0;
// Hide, Blackout and Clear words are the safety presses. One that got no answer waits here (see hideUnanswered), and it may
// cut off the live changes still on their way.
let pendingHide=null,hideTimer=null,hideDeadline=null,screenIntent=0,hideToast=false,hideAt=0,inputAt=0;
// When the last of them was pressed, answered or not: a slide asked for before that never goes up after it.
let hiddenAt=0;
for(const name of ['keydown','pointerdown','click'])document.addEventListener(name,()=>{inputAt=performance.now();},true);
const publishing=new Set();
// Timers run on the companion's clock. On the church laptop, which drives Wordlight on another computer, clockOffset is
// how far that clock is ahead of this one (0 on the computer Wordlight runs on).
let clockOffset=0,clockWarned=false;
const serverNow=()=>Date.now()+clockOffset;
// The app's name, and the companion's version and build (from /api/health); a review copy is labelled in every render.
const APP_NAME='Wordlight · Church Media';let appInfo=null;
// Slide strip scroll per item (keyed by show and item, since the first item's id repeats between shows): kept while
// working in one item, restored when coming back to it.
let deckScrollItem='';const deckScrolls=new Map();
// What the slide strip shows: this item's slides (the default) or the slides on screen now, whichever laptop or phone
// sent them, so one laptop can step through a song while the other finds the next one. Kept per browser.
let deckMode='item';try{if(localStorage.getItem('wordlight-deck-mode')==='live')deckMode='live';}catch{}
// Live only: the studio shows just the screen, the next slide and the live controls. Kept for this tab, so a reload in
// the middle of a service comes back to the same view. The slide strip then always shows what is on screen.
let liveOnly=false;try{liveOnly=sessionStorage.getItem('wordlight-live-only')==='1';}catch{}
const stripMode=()=>liveOnly?'live':deckMode;
// Whether the rarely changed Bible options are open, kept while moving between tabs and items.
let bibleOptionsOpen=false;
let liveDeckDrawn=null,liveDeckShown='',lastDeckModeKey='';
const deckKey=()=>{const show=activeShow(library);return show.id+':'+show.activeSceneId;};
// Which copy of the live output the studio shows: full screen or lower third. Studio only.
let liveView='full';try{const saved=localStorage.getItem('wordlight-live-view');if(saved==='lower'||saved==='graphics')liveView=saved;}catch{}
let tab='passage',isLocal=false,localReachable=false,saveTimer,toastTimer,dictionary=[],lookupId=0,wordLookupId=0;
// view=output is the full-screen output, view=lower the transparent lower third. Both follow the same live state.
const outputView=new URLSearchParams(location.search).get('view'),isLower=outputView==='lower',isGraphics=outputView==='graphics',isOutput=outputView==='output'||isLower||isGraphics,isProjector=outputView==='output'&&new URLSearchParams(location.search).has('projector'),isObsOutput=isOutput&&(new URLSearchParams(location.search).has('obs')||isLower||isGraphics),isWindow=outputView==='output'&&!isProjector&&!isObsOutput&&new URLSearchParams(location.search).has('window'),isTransparent=outputView==='output'&&new URLSearchParams(location.search).has('transparent');
// The panel of every OBS scene (see paintLiveObsBar). Made here because the studio can draw before this file has finished.
const recentScenes=createRecentScenes(),obsScenePanel=document.createElement('section');
obsScenePanel.id='obsScenePanel';obsScenePanel.className='obs-scene-panel';obsScenePanel.hidden=true;
obsScenePanel.setAttribute('aria-label','All OBS scenes');
if(!isOutput)document.body.append(obsScenePanel);
let windowSeenAt=0,presentationWin=null;
let channel;try{channel=new BroadcastChannel('wordlight-screen-v1');channel.onmessage=ev=>{
 // The web studio asks whether its presentation window is still open, because a reload of the studio loses track of it.
 if(ev.data?.type==='who'){if(isOutput)channel.postMessage({type:'here'});return;}
 if(ev.data?.type==='here'){if(!isOutput&&!isLocal){windowSeenAt=Date.now();paintTally();}return;}
 receive(ev.data);};}catch{}
const tellOtherTabs=()=>channel?.postMessage({type:'live',live,sessionId:isLocal?lastServerSessionId:''});
// A message shows long enough to read (longer for longer text). {sticky:true} keeps it until closed, for problems the
// operator must act on; {action:{label,run}} adds a button.
// What a Hide stopped says so, but not over the warning that this Hide has not got through.
function toast(text,opts={}){if(!text||hideWarned()&&(text.includes(STOPPED)||text.startsWith(SEND_STOPPED)))return;const dialog=document.querySelector('dialog[open]');if(dialog){let feedback=dialog.querySelector('.dialog-feedback');if(!feedback){feedback=document.createElement('p');feedback.className='dialog-feedback';feedback.setAttribute('role','status');dialog.append(feedback);}feedback.textContent=text;}
 const box=$('#toast'),hide=()=>box.classList.remove('visible','sticky'),said=document.createElement('span');said.className='toast-text';said.textContent=said.title=text;box.replaceChildren(said);
 if(opts.action){const b=document.createElement('button');b.className='toast-action';b.textContent=opts.action.label;b.onclick=()=>{hide();opts.action.run();};box.append(b);}
 if(opts.sticky){const x=document.createElement('button');x.className='toast-close';x.setAttribute('aria-label','Close message');x.textContent='×';x.onclick=hide;box.append(x);}
 box.classList.add('visible');box.classList.toggle('sticky',!!opts.sticky);clearTimeout(toastTimer);
 // Pointing at a message keeps it, so it can be read to the end; it goes shortly after the pointer leaves.
 const hideIn=ms=>{clearTimeout(toastTimer);if(!opts.sticky)toastTimer=setTimeout(hide,ms);};
 box.onmouseenter=()=>clearTimeout(toastTimer);box.onmouseleave=()=>hideIn(1800);
 if(!box.matches(':hover'))hideIn(Math.max(opts.ms||4000,1500+60*text.length));}
// A message about something the operator has just changed again, or that a window now covers, goes at once. One that
// stays until closed is left alone.
function dismissToast(){const box=$('#toast');if(box&&!box.classList.contains('sticky')){clearTimeout(toastTimer);box.classList.remove('visible');}}
// Where the focus is, kept in a way that finds the same control again after that part of the page has been drawn again.
function focusSpot(el=document.activeElement){
 if(!el?.dataset||el===document.body||el===document.documentElement)return null;
 const {slideArrows,...data}=el.dataset;return {el,id:el.id,data,setup:!!el.closest('#setupMenu .setup-list')};
}
// Whether the operator can see it. A choice in a closed menu still has a size and a place in Chrome, so its size cannot
// say; it takes no focus either.
const isShown=el=>el.checkVisibility?el.checkVisibility():el.getClientRects().length>0;
function findSpot(spot){
 const usable=el=>!!el?.isConnected&&!el.disabled&&isShown(el);if(!spot)return null;
 if(usable(spot.el))return spot.el;
 // A choice in the Setup menu goes away with the menu, so the menu's own button stands for it.
 if(spot.setup)return $('#setupMenu>summary');
 const same=spot.id&&document.getElementById(spot.id);if(usable(same))return same;
 const kind=['action','slide','tab','listen'].find(k=>spot.data[k]);if(!kind)return null;
 const all=[...document.querySelectorAll('[data-'+kind+']')].filter(el=>el.dataset[kind]===spot.data[kind]&&usable(el));
 return all.find(el=>Object.entries(spot.data).every(([k,v])=>el.dataset[k]===v))||(kind==='action'?all[0]:null)||null;
}
// A search box gets its text selected as well, so the next words typed replace it.
function returnFocus(spot){const el=findSpot(spot);if(!el)return false;if(!focusSearch(el.id))el.focus({preventScroll:true});return document.activeElement===el;}
// Does something that may draw the page again, and leaves the cursor where it was.
function keepingFocus(work){
 const spot=focusSpot(),armed=document.activeElement?.dataset?.slideArrows,done=work(),now=document.activeElement;
 // In a search box the left and right arrows and Esc go on doing what they did before.
 if(spot&&(!now||now===document.body)){
  const sent=songState.justSent;
  if(returnFocus(spot)){if(armed)armSearchArrows(document.activeElement);else disarmSearchArrows(document.activeElement);}
  songState.justSent=sent;
 }
 return done;
}
// Every window opens on the first thing to use in it, never on its × button, which stays one Tab away. A window that is
// only read opens on its title. Closing it puts the focus back on the control that opened it.
const DIALOG_FOCUS={songDialog:'#songTitle',timerDialog:'#timerMinutes',lyricDialog:'#lyricWords',pickerDialog:'#pickerFilter',versionsDialog:'#versionsSearch',stageDialog:'#stageMessageText',serviceLogDialog:'#slogDate',templateDialog:'#tplField0',paletteDialog:'#paletteQuery'};
function aimDialogFocus(d){
 for(const old of d.querySelectorAll('[data-aimed]')){old.removeAttribute('autofocus');delete old.dataset.aimed;}
 let el=DIALOG_FOCUS[d.id]&&d.querySelector(DIALOG_FOCUS[d.id]);
 if(!el||el.disabled||el.closest('[hidden]')){el=d.querySelector('h2');if(el)el.tabIndex=-1;}
 if(el){el.setAttribute('autofocus','');el.dataset.aimed='';}
}
const openDialogs=()=>[...document.querySelectorAll('dialog[open]')];
if(!isOutput){
 document.addEventListener('click',ev=>{lastTrigger=focusSpot(ev.target.closest?.('button,a,summary'));},true);
 document.addEventListener('keydown',()=>{lastTrigger=null;},true);
 document.addEventListener('beforetoggle',ev=>{
  const d=ev.target;if(ev.newState!=='open'||d.tagName!=='DIALOG')return;
  dismissToast();aimDialogFocus(d);
  // Quick jump looks after its own.
  if(d.id!=='paletteDialog')dialogFocus.set(d,focusSpot()||lastTrigger);
 },true);
 document.addEventListener('close',ev=>{
  const d=ev.target;if(d.tagName!=='DIALOG'||d.open||!dialogFocus.has(d))return;
  const spot=dialogFocus.get(d),now=document.activeElement;dialogFocus.delete(d);
  if(now&&now!==document.body&&isShown(now))return;
  const under=openDialogs(),back=findSpot(spot);
  if(back&&(!under.length||under.some(o=>o.contains(back))))back.focus({preventScroll:true});
  else under.at(-1)?.querySelector('h2')?.focus();
 },true);
}
// The browser copy of the library is written at most every quarter second while typing (one write instead of one
// per key, which a large library would make slow), and at once when the page is hidden or closed.
let browserSaveTimer=null;
function saveInBrowser(){
 clearTimeout(browserSaveTimer);browserSaveTimer=null;
 try{saveLibrary(localStorage,library);if(!isLocal)setSaveStatus('Saved in this browser');}catch{setSaveStatus('Storage full · export library');toast('Browser storage is full. Export your library to keep every show.');}
}
for(const event of ['pagehide','visibilitychange'])window.addEventListener(event,()=>{if(browserSaveTimer&&(event==='pagehide'||document.visibilityState==='hidden'))saveInBrowser();});
function remember(){
 const show=activeShow(library);show.draft=draft;show.updated=Date.now();library.savedAt=Math.max(Date.now(),(library.savedAt||0)+1);
 if(libraryError){setSaveStatus('Library needs recovery');toast('Saved library could not be opened. Export this show before continuing: '+libraryError);return;}
 if(isLocal)setSaveStatus('Saving…');
 if(!browserSaveTimer)browserSaveTimer=setTimeout(saveInBrowser,250);
 if(isLocal)saveRevision++;clearTimeout(saveTimer);saveTimer=setTimeout(flushLocalSave,450);
 const option=$('#showSwitcher option:checked');if(option)option.textContent=draft.title||'Untitled show';
}
function showSaveProblem(problem){setSaveStatus(problem?'Could not save to disk · the screen still works':'Saved on this computer');if(problem)toast('Wordlight could not save to disk. The screen still works and it keeps trying.');}
// The studio lost its connection to Wordlight on this computer (stopped, restarting, or crashed): after 3 seconds a red
// banner says what that means for the screens and what to do; it goes as soon as Wordlight answers again.
// A live change that got no answer has already waited, so it asks for the banner sooner (delay).
let offlineTimer=null,offlineDue=0;
function setOffline(lost,delay=3000){
 if(isOutput)return;
 if(!lost){clearTimeout(offlineTimer);offlineTimer=null;$('#offlineBanner')?.remove();document.body.classList.remove('studio-offline');return;}
 const due=performance.now()+delay;
 if($('#offlineBanner')||offlineTimer&&offlineDue<=due)return;
 clearTimeout(offlineTimer);offlineDue=due;
 offlineTimer=setTimeout(()=>{offlineTimer=null;if($('#offlineBanner'))return;const b=document.createElement('div');b.id='offlineBanner';b.setAttribute('role','alert');document.body.classList.add('studio-offline');b.textContent='Wordlight isn’t answering. The projector and OBS keep the last slide, but sends won’t reach them. Check the connection, or restart Wordlight or the church laptop link.';document.body.append(b);},delay);
}
// Every on-air mark says LAST KNOWN while the live link is down. A reconnect within 0.7 s is normal and shows nothing.
function setStreamLost(lost){
 if(isOutput)return;
 clearTimeout(streamLostTimer);streamLostTimer=null;
 if(streamLost===lost)return;
 streamLost=lost;paintTally();
}
function streamLostSoon(){if(!isOutput&&!streamLost&&!streamLostTimer)streamLostTimer=setTimeout(()=>setStreamLost(true),700);}
function setSaveStatus(text){saveStatusText=text;const el=$('#saveStatus');if(el)el.textContent=text;}
// Output pages need only the screen on air, not the library.
const stateUrl=()=>isOutput?'/api/state?only=live':'/api/state';
// This page, so that Wordlight knows its changes of the screen from anyone else's.
const STUDIO=Date.now().toString(36)+Math.random().toString(36).slice(2);
async function apiWrite(data,signal){const r=await fetch('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...data,studio:STUDIO}),signal:signal?AbortSignal.any([AbortSignal.timeout(5000),signal]):AbortSignal.timeout(5000)});if(!r.ok)throw Object.assign(new Error('Could not save to the local app.'),{status:r.status,detail:await r.json().catch(()=>null)});return r.json();}
function cacheLive(){screenSince();try{localStorage.setItem('wordlight-live',JSON.stringify(live));}catch{}}
// Another tab's copy is taken only when newer: each open page passes on the same screen, which is already shown here. With
// Wordlight on this computer its live stream is the one to follow; another tab counts only while that stream is down, and
// only if it follows the same run of Wordlight (one left on the run before a restart must not bring its slide back).
const streamOpen=()=>!!events&&events.readyState===EventSource.OPEN;
function receive(data){if(isLocal&&(streamOpen()||!data?.sessionId||data.sessionId!==lastServerSessionId))return;if(data?.type==='live'&&validLive(data.live)&&Number(data.live.updated||0)>Number(live.updated||0)){live=data.live;cacheLive();if(isOutput)renderOutput();else renderLive();}}
window.addEventListener('storage',ev=>{
 if(ev.key==='wordlight-live'&&ev.newValue){try{receive({type:'live',live:JSON.parse(ev.newValue)});}catch{}}
 // Another tab changed the shows: follow it once its save has reached the companion.
 if(ev.key==='wordlight-library'&&!isOutput&&isLocal){clearTimeout(otherTabTimer);otherTabTimer=setTimeout(reconcileWithCompanion,900);}
});
let otherTabTimer;
// A change made from the screen as it stands (next slide, hide, timer) says so. If the screen moved first, the companion
// refuses it rather than bring an old deck back.
const publishChange=next=>publish(next,live.updated);
// Getting started (local studio, until hidden): each step's button does that step here.
let gettingStartedOn=false;
function startGettingStarted(){
 if(gettingStartedOn)return;gettingStartedOn=true;
 setupGettingStarted(action=>{
  if(action==='goto-bible'){tab='passage';render();}
  else if(action==='present')present();
  else if(action==='help')showHelp();
  else if(action==='song-import')openImportGuide();
  else if(action==='phone-remote')openPhoneRemote();
 });
}
// Verse listening (local studio): a suggestion previews like a typed reference, and a double-click sends it.
let listeningHooked=false,heardRequest=0;
function startListeningHooks(){
 if(listeningHooked||isOutput)return;listeningHooked=true;
 setupListening({toast,
  preview:previewHeard,
  // Always looked up again before sending, so a double-click sends that verse, never whatever slide happens to be
  // selected (a word study, say). A newer lookup replaces the first click's one, which then returns false.
  send:reference=>sendReference(reference)});
}
// A verse heard takes the preview over from any song there at once, so Shift+Enter pressed while it loads waits for it.
async function previewHeard(reference){
 dropSongPeek();
 leaveSong();
 previewAsked='lookup';heardFailed='';
 const mine=++heardRequest,found=await lookupPassage(0,{reference,fromResult:true});
 if(mine===heardRequest&&found===undefined)heardFailed=reference;
 return found;
}
// The choice a passage being looked up is sent for as soon as it is here.
let sendingFound=0;
function toSend(lookup){holdMoves(lookup);const mine=sendingFound=choice;return lookup.finally(()=>{if(sendingFound===mine)sendingFound=0;});}
async function sendReference(reference,base=screenNow()){return sendFound(lookupPassage(0,{reference,fromResult:true}),base);}
// Sends what a lookup has put in the preview. It is only true when nothing newer was chosen while it loaded.
async function sendFound(lookup,base){
 const found=await toSend(lookup);if(!found){sayDropped(found,base);return false;}
 return !!(await sendScreen(currentSnapshot(),base,sendInfo(previewDraft())));
}
// After a send with no answer: shows what the companion really has on screen, or says that it cannot be reached.
async function checkScreen(){
 if(!hideWarned())clearHideToast();
 if(!$('#offlineBanner')&&!hideWarned())toast('No answer from Wordlight yet. Checking what is on screen…',{sticky:true});
 setOffline(true,300);
 if(await reconcileWithCompanion()){if(!hideWarned())toast('Wordlight answered. The live view shows what is on screen now.');}else setOffline(true);
}
// A browser opens only a few connections to Wordlight at once, so a Hide must not queue behind slow ones. Song searches
// are dropped at once (and run again afterwards), and so is a save of the shows, which is safe in this browser and goes
// again by itself. A live change or a look at the screen is dropped once it has been out for 0.4 s: a healthy one is
// finished by then, so Show brings back the right slide. Anything else (a verse, a picture, a setting) has 0.15 s.
const cutStuck=(set,ms)=>{for(const p of set)setTimeout(()=>{if(set.has(p))p.ctrl.abort();},Math.max(0,ms-(performance.now()-p.at)));};
function freeConnections(){
 saveAbort?.abort();
 cutStuck(publishing,400);cutStuck(stateReads,400);cutStuck(lookupRequests,150);cutStuck(bgFetches,150);
 if(!songState.abort)return;
 const request=songState.request;songState.abort.abort();songState.abort=null;
 setTimeout(()=>{if(request===songState.request&&tab==='songs')searchSongLibrary(false);},1000);
}
// A Hide, Blackout or Clear words with no answer is tried again for 10 s, but only while the same screen is still up: never over a
// slide someone has sent since, and never after the operator here presses Show, Send or Next.
const HIDE_RETRY_MS=10000;
function forgetHide(){
 screenIntent++;hideAt=0;pendingHide?.ctrl.abort();pendingHide=null;
 clearTimeout(hideTimer);clearTimeout(hideDeadline);hideTimer=hideDeadline=null;
}
function sayHide(text,opts={}){toast(text,{sticky:true,...opts});hideToast=!!(opts.sticky??true);}
const hideTold=()=>{const box=hideToast&&$('#toast');return box&&box.classList.contains('visible')&&/^(Hide|Clear words|The screen changed before)/.test(box.textContent)?box.textContent:'';};
// "Retrying" is no longer true once a newer press has given up the Hide, so other messages may take its place.
function hideWarned(){const told=hideTold();return !!told&&(!!pendingHide||!!hiding||!told.includes('retrying…'));}
function clearHideToast(){if(hideTold())$('#toast').classList.remove('visible','sticky');hideToast=false;}
// from is the screen it was pressed on. over: what a Show makes that is still on its way, and that this Hide takes back. It may get
// there yet, so then a screen that is hidden is not enough: Wordlight must have the Hide.
function hideUnanswered(next,from,over=null){
 const clear=!next.blank,name=clear?'Clear words':'Hide';
 pendingHide={clear,name,blankBlack:!!next.blankBlack,live:from,over,at:Date.now(),pressed:hiddenAt,ctrl:new AbortController(),sending:false};
 sayHide(name+' not confirmed yet — retrying…');setOffline(true,300);
 hideDeadline=setTimeout(()=>{forgetHide();sayHide(name+' did NOT reach the screen — check Wordlight connection.');},HIDE_RETRY_MS);
 retryHide();
}
async function retryHide(){
 const want=pendingHide;if(!want)return;
 await reconcileWithCompanion();
 if(pendingHide===want)hideTimer=setTimeout(retryHide,1500);
}
// What the audience reads: a timer, graphic or lower third changed meanwhile leaves it the same screen.
const SCREEN_HIDDEN='The screen is hidden. Press B to bring it back.';
const SCREEN_CHANGED='The screen just changed. Check it and press again.';
const sameScreen=(a,b)=>a===b||a.index===b.index&&!!a.blank===!!b.blank&&!!a.blankBlack===!!b.blankBlack&&!!a.clearText===!!b.clearText&&sameDeck(a,b);
// Called each time Wordlight has said what is really on screen.
async function settlePendingHide(){
 const want=pendingHide;if(!want||want.sending)return;
 if(!want.over&&live.blank&&(live.blankBlack||!want.blankBlack)){forgetHide();sayHide('The screen is hidden.',{sticky:false});return;}
 if(!want.over&&want.clear&&live.clearText){forgetHide();sayHide('The words are cleared.',{sticky:false});return;}
 if(!sameScreen(want.live,live)&&!(want.over&&sameScreen(want.over,live))){forgetHide();sayHide('The screen changed before the '+(want.clear?'words were cleared':'hide reached it')+'. Check it and press again.');return;}
 want.sending=true;const from=live,since=screenSince(),base=Number(live.updated||0);let answer;
 try{answer=await apiWrite({liveOp:{base,updated:Math.max(Date.now(),base+1),...(want.clear?{clearText:true}:{blank:true,blankBlack:want.blankBlack})},base,hidden:want.pressed,deferSave:true,clientNow:serverNow()},want.ctrl.signal);}
 catch{return;}finally{want.sending=false;}
 if(!answer.superseded)want.over=null;
 if(!answer.superseded&&answer.updated)turnedInto(from,answer.updated,want.clear?{...from,clearText:true}:{...from,blank:true,blankBlack:want.blankBlack,clearText:false},since);
 if(pendingHide===want)reconcileWithCompanion();
}
// hide: a Hide, Blackout or Clear words press, which counts as a change even if the screen is already like that.
// show: the parts of a Show. They are sent even if the screen is shown as far as this studio knows, so that Wordlight says so
// if a Hide that was called back has got there after all.
// asked: the number of the screen when this was pressed. Wordlight refuses it if anyone else has changed the screen since then.
// shown: when something that shows the screen was pressed. Wordlight refuses a Hide pressed before it that gets there after it.
// stepped: when a step was pressed. It brings cleared words back, so Clear words pressed before it is refused in the same way.
async function publish(next,base,{marksSong=false,hide=null,show=null,asked,shown,stepped}={}){
 // made: the screen as this send makes it, whatever has gone up since (see stillUp).
 let made=null;
 next.timer=cleanTimer(next.timer||live.timer);next.lowerThird=cleanLowerThird(next.lowerThird||live.lowerThird);next.graphics=cleanGraphics(next.graphics||live.graphics);next.standby=cleanStandby(next.standby!==undefined?next.standby:live.standby);next.blankBlack=next.blank?!!(next.blankBlack!==undefined?next.blankBlack:false):false;next.clearText=next.blank?false:!!next.clearText;next.updated=Math.max(Date.now(),Number(live.updated||0)+1);
 // Small live changes (next slide, hide/show, timer, lower third, graphics, lit words) travel as a tiny delta op
 // instead of serializing and uploading the entire slide deck.
 const liveOp=isLocal&&base!==undefined?diffLiveOp(live,next):null,madeFrom=Number(live.updated||0),from=live,session=lastServerSessionId;
 // The safety presses, on the slide that is up: they go in front of everything else.
 const sameSlide=base!==undefined&&next.slides===live.slides&&next.index===live.index;
 const hides=sameSlide&&next.blank&&(hide||!live.blank||next.blankBlack&&!live.blankBlack),clears=sameSlide&&!next.blank&&!live.blank&&next.clearText&&(hide||!live.clearText),urgent=hides||clears;
 if(liveOp&&show&&!show.blank)Object.assign(liveOp,show);
 if(liveOp&&hide)Object.assign(liveOp,next.blank?{blank:true,blankBlack:next.blankBlack}:{clearText:true});
 // A timer, graphic or lower third leaves a Hide being retried alone. Anything else done to the screen replaces it.
 let screenToo=false;
 if(isLocal&&(!liveOp||urgent||['index','blank','blankBlack','clearText'].some(part=>liveOp[part]!==undefined))){
  // Asked for before the Hide and only now ready (a verse that was loading): the Hide came last, so it stands.
  if(hideAt&&!urgent&&inputAt<=hideAt)return false;
  // A Hide still being tried takes the words off as well, so Clear words does not replace it.
  if(clears&&pendingHide&&!pendingHide.clear){hiddenAt=performance.now();return false;}
  forgetHide();screenToo=true;
 }
 // A Show that goes back to the standby screen waited first: it counts from its press, so what was pressed since still goes.
 const intent=screenIntent;if(urgent){hiddenAt=show?Math.max(hiddenAt,shown):performance.now();if(isLocal)hideAt=hiddenAt;freeConnections();}
 if(!liveOp){
  const size=JSON.stringify(next).length,mb=n=>(n/1e6).toFixed(1)+' MB';
  if(isLocal&&size>24e6){toast('This deck is too large to send ('+mb(size)+'; the companion accepts 24 MB). Split it into scenes. The screen is unchanged.');return false;}
  if(!isLocal&&pairing&&size>9.5e6)toast('This deck ('+mb(size)+') is over the 10 MB bridge limit, so the OBS companion will not get it. Split it into scenes.');
 }
 // The web studio holds its own screen: a send that waited (a lookup, a song) is dropped if the screen changed meanwhile.
 if(!isLocal&&base!==undefined&&Number(live.updated||0)!==Number(base)){toast(SCREEN_CHANGED);return false;}
 if(isLocal){
  // A send that takes longer than usual (a busy computer) shows "sending…" by LIVE, so the operator waits for it
  // instead of pressing again.
  let answer;const slow=setTimeout(()=>document.body.classList.add('live-sending'),400);
  const request={ctrl:new AbortController(),at:performance.now(),screen:next};if(!urgent)publishing.add(request);if(hide)hide.ctrl=request.ctrl;
  try{answer=await apiWrite({...(liveOp?{liveOp}:{live:next}),...(base!==undefined?{base}:{}),...(asked!==undefined?{asked}:{}),...(shown?{shown}:{}),...(stepped?{stepped}:{}),...(hide?{hidden:hiddenAt}:{}),...(urgent?{deferSave:true}:{}),clientNow:serverNow()},request.ctrl.signal);localReachable=true;}catch(err){
   // Cut off by a Hide, which now decides what the screen shows.
   if(request.ctrl.signal.aborted){if(!liveOp&&!pendingHide)toast(SEND_STOPPED);return false;}
   // Wordlight answered and said no: say why, not that it is disconnected.
   if(err.status){toast('Not sent: '+(err.detail?.error||'Wordlight could not take this slide.')+' The screen is unchanged.',{sticky:true});return false;}
   // No answer: the slide may or may not have gone up, so the screen itself is asked before anything is said about it.
   localReachable=false;setStreamLost(true);
   if(urgent&&intent===screenIntent)hideUnanswered(next,from,hide?.over);else checkScreen();
   return false;}
  finally{clearTimeout(slow);publishing.delete(request);document.body.classList.remove('live-sending');}
  // A timer or lower third that got through says nothing about a Hide, and nor does a slide sent before it: the warning stays.
  if(!pendingHide&&screenToo&&intent===screenIntent){clearHideToast();hideAt=0;}
  // Wordlight restarted while this was on its way, so the answer is about a screen that is gone.
  if(session&&session!==lastServerSessionId){if(urgent)hideUnanswered(next,from,hide?.over);else checkScreen();return false;}
  if(answer.superseded){if(hiddenAt<=request.at)toast(SCREEN_CHANGED);reconcileWithCompanion();return false;}
  if(answer.updated)next.updated=answer.updated;
  if(answer.liveOp?Number(live.updated||0)===answer.liveOp.base:answer.base===madeFrom){
   // Taken as the companion made it, on its own clock.
   if(answer.liveOp)next=applyLiveOp(live,answer.liveOp)||next;else{if(answer.timer)next.timer=answer.timer;if(answer.lowerThird)next.lowerThird=cleanLowerThird(answer.lowerThird);}
  }else if(answer.base!==undefined){
   // Another change went in just before this one, such as a timer from the phone. The companion has them together; the
   // live stream may have brought that here already.
   if(Number(live.updated||0)<Number(answer.updated))await reconcileWithCompanion();
   made=next;next=live;
  }
  if(answer.saveFailed)showSaveProblem(true);
 }
 // The live stream may already have delivered something newer, such as a phone tap made in the same moment.
 if(Number(next.updated)>=Number(live.updated||0)){live=next;if(isLocal)lastSyncedLive=Number(next.updated||0);stateFetchGen++;cacheLive();tellOtherTabs();}
 if(!isOutput)songWentLive(!marksSong);
 if(isOutput)renderOutput();else {renderLive();syncDeckLivePin();}paintTimers();
 // The web studio's presentation window always has the new screen. OBS counts only when the paired companion
 // accepted it; the answer decides what the studio says.
 if(!isLocal&&!isOutput){
  if(!pairing)return {obs:'none',live:next};
  // The Send is owed from the moment it starts, so a status poll meanwhile cannot replace it with the old screen,
  // and a late answer to an older Send cannot clear a newer one.
  const sent=live,went=performance.now();pendingLive=sent;pendingAt=performance.now();latestSend=sent;
  const result=await bridge.push(sent,{urgent});
  if(!settleBridgeSend(sent,result))return {obs:'superseded',live:next,went};
  return {obs:result.state==='connected'?'sent':'failed',live:next,went};
 }
 return {obs:isLocal?'sent':'none',live:made||next};
}
// Whether the screen is still as this send left it. Its answer can come late, after the phone has moved on.
const stillUp=sent=>!!sent&&sameScreen(live,sent.live);
// The companion's answer to a Send from the web studio. False when a newer Send has started meanwhile: that one's answer
// decides the status and the message, not this one.
function settleBridgeSend(sent,result){
 if(result.state==='superseded'||isOlderSend(sent,latestSend))return false;
 if(result.state==='connected'&&result.liveUpdated&&live===sent&&!result.hideOnly)live={...live,updated:result.liveUpdated};
 pendingLive=nextPending(pendingLive,sent,result.state,latestSend);showCompanion(result);
 if(result.hideOnly&&live===sent&&validLive(result.live))showCompanionLive(result.live);
 // Refused because the companion has moved on: show what is really up, so the next press is made from it.
 if(result.state==='stale')mirrorCompanionLive();
 return true;
}
// A reference as messages show it, with an en dash in a range (John 3:7–8). Taken before a send is awaited: the operator
// may open the next item while this one is still going up.
const formatRef=ref=>String(ref||'Passage').replace(/(\d)-(\d)/g,'$1\u2013$2');
// What a Send reached, in words. The local studio drives the outputs directly.
function sentMessage(what,sent){
 if((isLocal||sent?.obs==='sent')&&noOutputOpen())return openOutputs().obsTotal?'Sent — open OBS source is not showing this slide.':'Sent — no screen open yet.';
 if(isLocal)return what+' is now on screen.';
 if(sent?.obs==='sent')return 'Sent to OBS and presentation.';
 if(sent?.obs==='none')return 'Presentation updated. OBS is not connected.';
 if(sent?.obs==='superseded')return '';
 return 'Presentation updated. OBS send failed: '+companionText().split(' · ')[0]+'.';
}
// What a send puts on screen, read from its own slides before the send is awaited, because the operator may open something
// else while it is on its way. The label names the words themselves (the reference, the song or the slide's heading), never
// the item they sit in. whole: a passage sent from its first verse is named in full, John 14:1–3.
function sendInfo(active,id=active.previewId,whole=true){
 const deck=deckFor(active),slide=deck.find(s=>s.id===id)||deck[0],song=slide?.song;
 if(!slide)return {label:'Slide',songTitle:'',songEntryId:'',songId:''};
 if(song)return {label:song.title,songTitle:song.title,songEntryId:song.entryId,songId:song.songId||''};
 const first=whole&&slide.type==='passage'&&deck.find(s=>s.type==='passage')===slide;
 return {label:slide.type==='passage'?formatRef(first&&active.reference||slide.reference||slide.title):slide.title||'Slide',songTitle:'',songEntryId:'',songId:''};
}
// The slides this studio puts up go one at a time, in the order they were pressed, and each has a number. A send may have to
// wait first (for a passage or a song), and the screen may be another one by then. It still goes if that is what was pressed
// before it; a change pressed after it, or made somewhere else, is newer and stands. The web studio holds its own screen,
// which changes at once, so nothing waits there.
let turn=0,goingUp=null,lastMade=null;const onWay=new Set(),screenAfter=new Map();
// The last screens that a Show here, or a Hide tried again, has made of another. What was asked for on the one before goes on
// from the one after. showing: a Show from the press (at) to its answer. It is on its way to Wordlight once it has a screen.
// since: when the one before had come up. What was asked for earlier than that, on the same slide, was before something else.
let showing=null;const turned=[],turnedInto=(from,at,screen,since=0)=>{turned.push({from,at,screen,since,when:performance.now()});if(turned.length>20)turned.shift();};
let screenUp=live,upSince=0;
const screenSince=()=>{if(!sameScreen(live,screenUp))upSince=performance.now();screenUp=live;return upSince;};
// A step leaves a hidden screen hidden (but brings cleared words back), so a Hide pressed just before it still counts as just pressed (see comingUp).
// Something asked for before that Hide and only now ready to go (a passage that was loading) is given up, so it is not newer either.
const nextTurn=(step,pressed=performance.now())=>{const on=hiding?.turn===turn&&(step&&hiding.hide.blank||pressed<hiding.at);turn++;if(on)hiding.turn=turn;return turn;};
// The screen as it is at a press. A timer, lower third or graphic changed while something is going up gives the screen that
// goes from another number, so that one is kept with it.
const screenNow=()=>{for(const x of onWay)if(x.from&&sameScreen(live,x.screen))x.from.add(live.updated);const now=performance.now();return {at:live.updated,screen:live,turn,pressed:now,seen:Math.max(now,screenSince())};};
// The screen that press is about: the one it was made at, or what the changes pressed before it have made of that.
function screenFor(base){
 for(let last=base,since=base.seen;;){
  const made=screenAfter.get(last.at);if(made?.turn<=base.turn){last=made;since=Math.max(since,made.when);continue;}
  const next=turned.find(x=>x.when>since&&x.since<=since&&sameScreen(last.screen,x.from));if(next){last=next;since=next.when;continue;}
  return showing?.screen&&showing.since<=since&&sameScreen(last.screen,showing.from)&&sameScreen(live,showing.screen)?{at:live.updated,screen:live}:last;
 }
}
// Its number, for the companion to compare: a timer or a graphic changed since is not another slide. The web studio compares here.
const baseFor=base=>{const last=screenFor(base);return !isLocal&&sameScreen(live,last.screen)&&!(lastMade?.turn>base.turn)?live.updated:last.at;};
// Whether only this studio has changed the screen since that press. Steps that waited then have gone up after it.
const stillOurs=base=>sameScreen(live,screenFor(base).screen)||lastMade?.turn>base.turn&&sameScreen(live,lastMade.screen);
// A step pressed after a Show that is not answered yet waits for it, and goes on from the screen it makes. False if that is no longer up.
async function afterShow(pressed){
 const show=isLocal&&showing;if(!show||!show.screen&&pressed<show.at)return true;
 const base=screenNow();await show.done;return stillOurs(base);
}
// Whether a send pressed then may still go.
const unchanged=base=>{const ways=[...onWay];return !ways.some(x=>x.turn>base.turn)&&(ways.length>0||sameScreen(live,screenFor(base).screen));};
// pressed: when it was asked for. A Hide pressed since then came last, so it stands, also over what is still waiting when the
// Hide is given up for a newer press. That press does not depend on what came before the Hide: it goes on from the screen as it is.
// shows: whether it shows a hidden screen, asked when it goes. A step does not.
function goAfter(go,pressed,step=false,shows=()=>!step){
 const before=isLocal&&goingUp,mine=goingUp={turn:nextTurn(step,pressed),pressed};onWay.add(mine);
 // Asked for after a Hide that is being tried again, which must not get in front of it while it waits.
 if(before&&pressed>hiddenAt)forgetHide();
 const done=(async()=>{
  try{
   if(before)await before.done;
   if(isLocal&&hiding&&pressed>=hiddenAt)await hideDone(shows);
   // A Show in front of it, unless that waits for this: it waits for the steps pressed before it. Nothing is waited for after
   // this, so the two never go at the same time.
   if(isLocal&&showing&&(showing.screen||!step&&pressed>=showing.at))await showing.done;
   // The numbers of the screen it goes from: two if a timer or a graphic was changed on it after this studio made it.
   const was=live.updated;mine.screen=live;mine.from=new Set([was]);if(lastMade&&sameScreen(live,lastMade.screen))mine.from.add(lastMade.at);
   const hidden=hiddenAt>pressed;const over=()=>{if(turn===mine.turn&&!pendingHide&&!hideWarned())toast('Nothing was sent: you pressed Hide or Clear words after asking for it. Press again to send it.');};if(hidden&&!live.blank&&!live.clearText)over();
   const sent=hidden?false:await go(),at=sent&&sent.live.updated;
   // It was on its way already, and the Hide got there first.
   if(!hidden&&!sent&&!step&&hiddenAt>pressed)over();
   if(stillUp(sent)&&at!==was){lastMade={at,screen:sent.live,turn:mine.turn,when:performance.now()};for(const old of mine.from)if(old!==at)screenAfter.set(old,lastMade);while(screenAfter.size>40)screenAfter.delete(screenAfter.keys().next().value);}
   return sent;
  }
  finally{onWay.delete(mine);if(goingUp===mine)goingUp=null;}
 })();
 mine.done=done.catch(()=>false).then(sent=>hiddenAt>pressed||sent);return done;
}
// Whether the next step may go on from this one. In the web studio Show does not wait for the answer about a step (from when it
// went), so by then the screen may be what our own Show has made of it.
const stands=sent=>stillUp(sent)||!!sent?.went&&sameScreen(live,screenFor({at:sent.live.updated,screen:sent.live,turn,seen:sent.went}).screen);
// The timer, lower third, graphics and standby picture as they are when it goes, not as they were when it was pressed.
const asItGoes=next=>({...next,timer:live.timer,lowerThird:live.lowerThird,graphics:live.graphics,standby:live.standby});
// from is the screen it moves on from. Steps that wait are asked for by the newest press as well, unless a Hide dropped them.
function stepScreen(run,next,from){
 const pressed=run.asked===movesAsked?Math.max(run.pressed,movesAt):run.pressed;
 return goAfter(()=>{
  // A Show that was on its way has been answered: the step goes on from the screen it has made.
  const shown=turned.findLast(x=>x.at>from.updated&&sameScreen(from,x.from)&&sameScreen(live,x.screen));if(shown){next={...next,blank:live.blank,blankBlack:live.blankBlack};if(live.blank&&!from.blank)toast(SCREEN_HIDDEN);}
  run.up=true;return publish(asItGoes(next),shown?shown.at:!isLocal&&sameScreen(live,from)?live.updated:from.updated,{asked:run.asked===movesAsked?Math.max(run.at,movesFrom):run.at,stepped:pressed}).finally(()=>{run.up=false;});
 },pressed,true);
}
// A slide that is not from the preview: a line of quick capture, a quick text.
function putUp(next,base=screenNow()){dropMoves();dropVerse();return goAfter(()=>publish(asItGoes(next),baseFor(base),{asked:base.at,shown:base.pressed}),base.pressed);}
// Another slide of what is on screen: a part of the song, a card of the On screen strip. find gives its place, from where
// the screen is by then. card: that very slide was clicked, so it goes up even if a step pressed before it (to a verse outside
// this deck) has replaced the deck meanwhile.
function jumpLive(find,card=false){
 const from=live,base=screenNow();dropMoves();dropVerse();
 return goAfter(()=>{const deck=sameDeck(live,from)?live:card&&sameScreen(live,screenFor(base).screen)?asItGoes(from):null;if(!deck){toast(SCREEN_CHANGED);return false;}return publish({...deck,index:find(),blank:false,blankBlack:false,clearText:false},baseFor(base),{asked:base.at,shown:base.pressed});},base.pressed);
}
// The screen that a send which has not been answered yet makes.
let sendingScreen=null;
// Every send of a prepared slide goes through here: the message and the "sung" mark come from what was sent.
// step: Next or Previous verse of the open passage. The moves waiting then were asked for after it, and go on from it. It gives
// the slide hidden or shown, as the screen is when it goes. info.shows: Shift+Enter was pressed while the verse was loading.
async function sendScreen(next,base,info,step=null){
 if(!step){if(moving&&movesTurn>base.turn){toast(info.label+' was not sent: another slide was asked for after it. Press again to send it.');return false;}dropMoves();}
 const again=!!info.songEntryId&&live.slides[live.index]?.song?.entryId===info.songEntryId;
 const shows=()=>!step||!!info.shows?.(),failures=lookupFailures,sending=goAfter(()=>{if(step){const now=step(next);if(sendingScreen===next)sendingScreen=now;next=now;}return publish(asItGoes(next),baseFor(base),{marksSong:true,asked:base.asked??base.at,shown:shows()?base.pressed:0,stepped:step?base.pressed:0});},base.pressed,!!step,shows);let sent;sendingScreen=next;
 try{sent=await sending;}finally{if(sendingScreen===next)sendingScreen=null;}
 // A lookup that failed in the meantime has said so already, and that must not be covered.
 // Nor what a Hide pressed since has said.
 if(sent&&!again)markSongUsed(info.songId);
 if(sent&&hiddenAt<=base.pressed)toast([sent.live?.blank?SCREEN_HIDDEN:sentMessage(info.label,sent),info.note,lookupFailures!==failures?lookupProblem:''].filter(Boolean).join(' '));
 return sent;
}
const button=(text,action,ic='',cls='')=>'<button class="button '+cls+'" data-action="'+action+'">'+(ic?icon(ic):'')+text+'</button>';
// Short help that stays folded until asked for.
function tip(text){return '<details class="tip"><summary aria-label="Help" title="Help">?</summary><p>'+text+'</p></details>';}
// The top of every window: its name and a Close button, which stay in view while the window scrolls.
function dialogHead(title,id,action,name='Close',extra=''){return '<div class="dialog-top"><h2 id="'+id+'">'+title+'</h2>'+extra+'<button class="icon-button" type="button" data-action="'+action+'" aria-label="'+name+'">×</button></div>';}
function label(text,id){return '<label class="label" for="'+id+'">'+text+'</label>';}
function input(id,value,extra=''){return '<input class="input" id="'+id+'" value="'+e(value)+'" '+extra+'>';}
function getNote(){const scope=activeTextSlide()?.id||'';return draft.notes.find(n=>n.id===draft.selectedNoteId&&(n.slideId||'')===scope);}
function render(opts={}){
 if(isOutput){renderOutput();return;}
 const deck=$('#deck');if(deck&&deckScrollItem)deckScrolls.set(deckScrollItem,deck.scrollLeft);
 const sameTab=renderedTab===tab,panelScroll=sameTab?($('#panel')?.scrollTop||0):0;
 ensureStudioShell();
 syncStudioChrome();
 if(opts.panel!==false)renderPanel();
 renderedTab=tab;
 if(sameTab&&panelScroll&&$('#panel'))$('#panel').scrollTop=panelScroll;
 renderPreview();renderSceneBar();renderDeck();renderLive();paintLiveObsBar();paintListenBar();paintNotices();paintGettingStarted();
}
let renderedTab=null,panelDrawnFor='',studioMounted=false,lastLocalTools=false,lastShowListSig='';
function ensureStudioShell(){
 if(studioMounted&&$('#panel')&&$('#preview'))return;
 studioMounted=true;lastLocalTools=false;lastShowListSig='';lastDeckModeKey='';
 applyUiTheme();
 $('#app').innerHTML='<header class="topbar">'+
  '<a class="logo" href="./" aria-label="Wordlight home"><div class="logo-mark">'+icon('book')+'</div><span class="logo-word">wordlight</span><span id="brandTag">CHURCH MEDIA</span></a>'+
  '<div class="top-divider"></div>'+
  '<div class="show-controls"><input id="sessionTitle" class="session-name" value="'+e(draft.title)+'" aria-label="Show title" title="Click to rename this show" maxlength="100" placeholder="Show title" spellcheck="false"><select id="showSwitcher" class="show-switcher" aria-label="Current show" title="Switch to another show"></select></div>'+
  '<div class="top-actions"><span class="save-status" id="saveStatus">'+e(saveStatusText)+'</span>'+button('Shows','shows','book')+button('Present','present','screen','primary')+'</div>'+
 '</header>'+
 '<div id="noticeBar" class="notice-bar" hidden></div><div id="gettingStarted" class="getting-started" hidden></div>'+
 '<div class="workspace"><aside class="sidebar"><section id="rundown" class="rundown" aria-label="Items in this show"></section><nav class="steps" aria-label="Study steps">'+[['slides','Slides'],['passage','Bible','bible'],['songs','Songs','songs'],['words','Words'],['design','Design']].map(([id,t,key],i)=>'<button class="step '+(tab===id?'active':'')+'" data-tab="'+id+'"'+(key?' title="'+e(t+' search ('+shortcutKeys(key)+')')+'"':'')+'><span class="num">'+(i+1)+'</span>'+t+'</button>').join('')+'</nav><div id="panel"></div></aside>'+
 '<main class="main"><div class="main-heading"><button class="button quick-jump" id="quickJumpBtn" data-action="palette-open" title="Quick jump ('+shortcutKeys('palette')+')" aria-label="Quick jump">'+icon('search')+'<span>Quick jump</span><kbd>Ctrl K</kbd></button><strong class="live-only-title">Live only</strong><div class="utility-group">'+button('Timer','timer')+button('Graphics','graphics-open')+'<button class="button" id="liveOnlyToggle" data-action="live-only-toggle"></button>'+setupMenu()+'</div></div>'+
 '<div class="stage-pair"><section class="stage-column preview-column"><div class="preview-header"><span class="preview-label"><span class="dot"></span>PREVIEW</span><span id="previewPlace" class="aspect-badge"></span><span class="step-pair"><button class="stage-arrow" id="previewPrev" type="button" data-action="preview-prev" aria-label="Previous preview slide" title="Previous slide in preview" hidden>'+icon('left')+'</button><button class="stage-arrow" id="previewNext" type="button" data-action="preview-next" aria-label="Next preview slide" title="Next slide in preview" hidden>'+icon('chevron')+'</button></span></div>'+
 '<div class="monitor-strip"><span class="preview-caption" id="previewCaption" title="Edits stay in the preview until you send them.">'+icon('eye')+'Preview only</span><span class="monitor-spec">16:9 · 1080p</span></div>'+
 '<div class="stage-wrap"><div id="preview" class="stage-frame preview-frame" aria-label="Slide preview"></div></div></section>'+
 '<section class="stage-column live-column" aria-label="Live output"><div class="preview-header"><span class="preview-label live-label" id="liveTally">LIVE</span><span id="liveCaption" class="aspect-badge"></span><span class="step-pair"><button class="stage-arrow" id="livePrevArrow" type="button" data-action="stage-live-prev" aria-label="Previous live slide" title="Puts the slide before this one on screen (←)" hidden>'+icon('left')+'</button><button class="stage-arrow" id="liveNextArrow" type="button" data-action="stage-live-next" aria-label="Next live slide" title="Puts the next slide on screen (→ or Space)" hidden>'+icon('chevron')+'</button></span></div>'+
 '<div class="live-mode"><div class="live-mode-group"><span class="live-mode-group-label">Monitor</span><div class="seg-group" role="group" aria-label="Live view" title="Changes only this copy, not the screen or OBS"><button class="seg-btn" data-action="live-view-full" id="liveViewFull">Full</button><button class="seg-btn" data-action="live-view-lower" id="liveViewLower">Lower 3rd</button><button class="seg-btn" data-action="live-view-graphics" id="liveViewGraphics">Graphics</button></div></div><div class="live-mode-group obs-group-controls" role="group" aria-label="OBS overlays"><span class="live-mode-group-label">OBS</span><button class="button lower-switch" id="lowerSwitch" data-action="lower-toggle" aria-pressed="false" title="Shows or takes off the lower third in OBS. The projector is not changed.">Lower third: Off</button><button class="button camera-only-btn" id="cameraOnlyBtn" data-action="camera-only" aria-pressed="false" title="Takes all stream overlays off in one press; press again to restore them" hidden>Camera only</button></div></div><div class="live-row"><div class="stage-wrap"><div id="liveStage" class="stage-frame live-frame" aria-label="Copy of the live output" title="Copy of what Wordlight sends. It cannot confirm what a TV or OBS shows."></div></div><div id="liveObsBar" class="live-obs-bar" role="group" aria-label="OBS scenes" hidden></div></div><div id="liveContext" class="live-context"><div id="verseNav" hidden></div><div id="liveSongBar" class="live-song-bar" role="group" aria-label="Sections of the song on screen"></div></div></section>'+
 '<section class="stage-column next-column" aria-label="Next slide"><div class="preview-header"><span class="preview-label">NEXT</span><span id="nextCaption" class="aspect-badge"></span></div><div class="next-strip" id="nextPlace"></div><div id="nextStage" class="stage-frame"></div><div id="liveClock" class="live-clock"><div><span>Time</span><strong id="liveClockTime"></strong></div><div><span id="liveClockLabel">Timer</span><strong id="liveClockTimer"></strong></div></div></section></div>'+
 '<div class="preview-toolbar"><div class="toolbar-actions"><button class="button slide-step" id="toolbarPrev" data-action="live-prev" title="Puts the slide before this one on screen (←)">'+icon('left')+'Previous live</button><button class="button slide-step" id="toolbarNext" data-action="live-next" title="Puts the next slide on screen (→ or Space)">Next live'+icon('chevron')+'</button><span class="toolbar-sep" aria-hidden="true"></span><div class="standby-control" id="standbyControl" hidden><select id="standbySelect" class="standby-select" aria-label="Standby screen" title="Graphic (and optional OBS scene) shown when the screen is hidden"></select><button id="blackoutToggle" class="button blackout-toggle" data-action="blackout" title="Clear to solid black ('+shortcutKeys('black')+')" hidden>Black</button></div><button id="clearTextToggle" class="button clear-text-toggle" data-action="clear-text" aria-pressed="false" title="Clear the words but keep the background picture ('+shortcutKeys('words')+')">Clear words</button><button id="screenToggle" class="button screen-toggle" data-action="blank" title="Hide or restore the presentation on the TV">Hide screen</button><span class="toolbar-sep before-send" aria-hidden="true"></span>'+button('Send to screen','send','arrow','send-primary')+'</div></div>'+
 '<div id="listenBar" class="listen-bar" aria-label="Verses heard" hidden></div>'+
 '<div class="deck-bar"><div class="deck-heading"><div class="deck-heading-main"><h2 id="deckHeadingTitle">Slides in this item</h2><span id="deckCount"></span></div><div class="seg-group deck-mode-toggle" role="group" aria-label="Slide strip shows"><button class="seg-btn" data-action="deck-mode-item" id="deckModeItem" title="Slides in the item open here">This item</button><button class="seg-btn" data-action="deck-mode-live" id="deckModeLive" title="Slides on screen now, whichever laptop or phone sent them"><span class="live-mode-dot" id="deckModeDot" hidden></span>On screen<span class="deck-mode-count" id="deckModeCount"></span></button></div></div>'+
 '<div class="deck-actions"><button class="button" data-action="deck-select" id="deckSelectToggle" aria-pressed="false">Select slides</button>'+button('Organize','organize','copy')+'<button class="button" data-action="duplicate-preview" id="duplicatePreview">Duplicate</button><button class="button" data-action="undo-preview" id="undoPreview" hidden>Undo</button><span class="deck-hint">Click to preview · Double-click to send</span><button class="button quiet-danger" data-action="delete-preview" id="deletePreview">Delete</button></div></div>'+
 '<div id="bulkBar"></div><div id="deck" class="deck" aria-label="Slides in this item"></div><div class="status-bar"><div id="liveBar"></div><div class="live-note" id="companionStatus" aria-live="polite"></div><button class="button" id="connectObs" data-action="help" hidden>Connect OBS</button></div><div class="footer-tip"><span></span><span><button data-action="import">Import shows</button> &nbsp; · &nbsp; <button data-action="help">Projection guide</button></span></div></main></div>';
 $('#showSwitcher').addEventListener('change',ev=>switchShow(ev.target.value));
 $('#sessionTitle').addEventListener('input',ev=>{draft.title=ev.target.value;remember();});
 $('#standbySelect').addEventListener('change',ev=>{
  const v=ev.target.value;
  if(v==='__manage'){paintStandbyControl();openSettings();$('#standbySection')?.scrollIntoView({block:'nearest'});return;}
  if(v==='__current')return;
  ev.target.blur();
  if(v==='__keep'){keepStandbyScene();return;}
  // Any scene in OBS can be used once without adding it to the list. The projector has no picture for it, so it goes dark.
  if(v.startsWith('scene:')){const name=v.slice(6);selectStandby({id:'',name,assetId:'',obsScene:name});return;}
  selectStandby(v?(settings().standbyPresets||[]).find(p=>p.id===v):null);
 });
 applyUiTheme();paintLiveOnly();
}
// Tools set up before a service share one menu, so the bar keeps only what is used during it.
function setupRow(name,hint){return '<strong>'+e(name)+'</strong><small>'+e(hint)+'</small>';}
function setupButton(name,hint,action,id=''){return '<button class="setup-item" type="button"'+(id?' id="'+id+'"':'')+' data-action="'+action+'">'+setupRow(name,hint)+'</button>';}
const SETUP_SEP='<div class="setup-sep" role="separator"></div>';
function setupMenu(){
 return '<details id="setupMenu" class="setup-menu"><summary class="button">Setup</summary><div class="setup-list">'+
  setupButton('OBS & screens','Connect OBS, the projector and other pages','help')+
  '<div id="localTools">'+SETUP_SEP+'</div>'+
  setupButton('Lower third','Its size, place and colors on the stream','lower-open-settings')+
  setupButton('Reload projector','Refreshes the audience window. It may flash','refresh-presentation')+
  setupButton('Export show file','Saves a copy of this show','export')+SETUP_SEP+
  setupButton('','','ui-theme-toggle','uiThemeToggle')+'</div></details>';
}
// The menu closes once something in it is chosen, on a click anywhere else, and with Escape.
document.addEventListener('click',ev=>{const menu=$('#setupMenu');if(menu?.open&&(!menu.contains(ev.target)||ev.target.closest('.setup-item')))menu.open=false;});
document.addEventListener('keydown',ev=>{const menu=$('#setupMenu');if(ev.key==='Escape'&&menu?.open){ev.preventDefault();menu.open=false;menu.querySelector('summary').focus();}});
// The up and down arrows, Home and End move the focus through the Setup menu and through the items of the show.
document.addEventListener('keydown',ev=>{
 if(ev.isComposing||ev.ctrlKey||ev.metaKey||ev.altKey||ev.shiftKey||!['ArrowDown','ArrowUp','Home','End'].includes(ev.key))return;
 const menu=ev.target.closest?.('#setupMenu'),row=ev.target.closest?.('#rundown .item-row');if(!menu&&!row)return;
 const onSummary=!!menu&&!!ev.target.closest('summary');
 if(onSummary&&!menu.open){if(ev.key!=='ArrowDown'&&ev.key!=='ArrowUp')return;menu.open=true;}
 const list=menu?[...menu.querySelectorAll('.setup-item:not(:disabled)')]:[...document.querySelectorAll('#rundown .item-row')];if(!list.length)return;
 const at=onSummary?-1:list.indexOf(menu?ev.target.closest('.setup-item'):row),last=list.length-1;
 const to=ev.key==='Home'?0:ev.key==='End'?last:ev.key==='ArrowDown'?(menu&&at===last?0:Math.min(last,at+1)):at<=0?(menu?last:0):at-1;
 ev.preventDefault();list[to].focus({preventScroll:!menu});if(!menu)list[to].scrollIntoView({block:'nearest'});
});
// Live only rearranges the same live controls with styles (body.live-only), so every button and shortcut works the same.
// Leaving it puts the cursor back where it was in the full studio; focus:false is for a caller that places it itself.
function setLiveOnly(on,{focus=true}={}){
 if(on===liveOnly)return;
 leaveStrip();showScenePanel(false);if(on)liveOnlyReturn=focusSpot();liveOnly=on;
 try{sessionStorage.setItem('wordlight-live-only',on?'1':'');}catch{}
 document.activeElement?.blur?.();
 paintLiveOnly();renderDeck();renderLive();
 const revealed=$(liveOnly?'#nextStage':'#preview');if(revealed)queueLayout(revealed);
 if(!on&&focus&&!returnFocus(liveOnlyReturn)&&!focusSearch('referenceLookup')&&!focusSearch('songQuery'))$('.steps .step.active')?.focus({preventScroll:true});
 if(!on)liveOnlyReturn=null;
}
function paintLiveOnly(){
 document.body.classList.toggle('live-only',liveOnly);
 // The song's sections and the output status sit under the next slide there, so the live slide gets the height.
 if($('.next-column')){
  $(liveOnly?'.next-column':'.status-bar').append($('#companionStatus'),$('#connectObs'));
  $(liveOnly?'.next-column':'.live-column').append($('#liveContext'));
 }
 const b=$('#liveOnlyToggle');if(!b)return;
 b.textContent=liveOnly?'Back to full Studio':'Live only';paintLiveClock();
 b.title=(liveOnly?'Shows the preview, items and tools again. The screen does not change.':'A simple view for moving through the slides on screen')+' ('+shortcutKeys('live-only')+(liveOnly?' or Esc':'')+')';
}
// The time and the timer under the next slide, for Live only. Both follow the clock of the computer running Wordlight.
function paintLiveClock(){
 if(!liveOnly||!$('#liveClock'))return;
 const now=serverNow(),timer=cleanTimer(live.timer),state=timerState(timer,now),time=new Date(now).toLocaleTimeString([],{hour:'numeric',minute:'2-digit'});
 const set=(id,text)=>{const el=$(id);if(el.textContent!==text)el.textContent=text;};
 set('#liveClockTime',time);set('#liveClockTimer',formatTimer(timerSigned(timer,now)));
 set('#liveClockLabel','Timer'+(state==='over'?' · over time':state==='expired'?' · finished':timer.running?'':' · not running'));
 $('#liveClockTimer').className=timer.running||state==='expired'?state:'idle';
}
if(!isOutput)setInterval(paintLiveClock,1000);
// The slide after the one on screen, for Live only.
function paintNextSlide(){
 const frame=$('#nextStage');if(!frame||!liveOnly)return;
 const next=live.slides[live.index+1],caption=$('#nextCaption');
 frame.dataset.empty=next?'':live.slides.length?(canMoveLive(1)?'Next goes to the next verse':'This is the last slide'):'Nothing on screen yet';
 drawStage(frame,next,live.style,!next,live.style.highlights||live.style.highlightWords||[]);
 const place=$('#nextPlace');if(place)place.textContent=next?'Up next · slide '+(live.index+2)+' of '+live.slides.length:live.slides.length?'Slide '+(live.index+1)+' of '+live.slides.length+' is on screen':'Send a slide to begin';
 if(caption)caption.textContent=next?[next.song?.section,next.song?.title||next.title].filter(Boolean).join(' · '):'';
}
function syncStudioChrome(){
 document.title=APP_NAME+(appInfo?.preview?' (preview)':'');
 const tag=$('#brandTag');if(tag)tag.textContent='CHURCH MEDIA'+(appInfo?.preview?' · PREVIEW':'');
 const title=$('#sessionTitle');if(title&&document.activeElement!==title&&title.value!==draft.title)title.value=draft.title;
 const status=$('#saveStatus');if(status&&status.textContent!==saveStatusText)status.textContent=saveStatusText;
 const sig=library.activeShowId+'|'+library.shows.map(s=>s.id+':'+s.draft.title).join('|');
 if(sig!==lastShowListSig){
  lastShowListSig=sig;
  const sw=$('#showSwitcher');
  if(sw){
   sw.hidden=library.shows.length<2;
   sw.innerHTML=library.shows.map(s=>'<option value="'+e(s.id)+'" '+(s.id===library.activeShowId?'selected':'')+'>'+e(s.draft.title)+'</option>').join('');
  }
 }
 if(isLocal!==lastLocalTools){
  lastLocalTools=isLocal;
  const lt=$('#localTools');
  if(lt)lt.innerHTML=isLocal?setupButton('Listen','Suggests Bible verses as they are read aloud','listen-open')+setupButton('Stage display','Words for the preacher and singers','stage-open')+setupButton('Phone remote','Control the screen from a phone','phone-remote')+SETUP_SEP+setupButton('Settings and updates','Songs, screens, backups and new versions','settings-open'):SETUP_SEP;
 }
 document.querySelectorAll('.steps .step').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
}
function renderPanel(){
 if(tab==='slides')renderSlides();else if(tab==='passage')renderPassage();else if(tab==='songs')renderSongs();else if(tab==='words')renderWords();else renderDesign();
 panelDrawnFor=panelFor();
}
function bibleHistoryKey(h){return String(h?.reference||'').trim()+'|'+String(h?.translation||'').trim();}
function captureBibleSnapshot(d){
 return {
  reference:d.reference||'',translation:d.translation||'',passage:d.passage||'',
  verseRange:d.verseRange?clone(d.verseRange):null,
  bibleVerses:Array.isArray(d.bibleVerses)?clone(d.bibleVerses):[],
  scriptureAttribution:d.scriptureAttribution||'',
  scriptureSource:d.scriptureSource?clone(d.scriptureSource):null,
  notes:(d.notes||[]).filter(n=>!n.slideId).map(clone)
 };
}
function recordBibleHistory(d,snap,trim=true){
 if(!snap?.reference||!String(snap.passage||'').trim())return;
 const list=Array.isArray(d.bibleHistory)?[...d.bibleHistory]:[],key=bibleHistoryKey(snap);
 const existing=list.findIndex(h=>bibleHistoryKey(h)===key);
 if(existing>=0)list[existing]=snap;else list.push(snap);
 d.bibleHistory=trim?list.slice(-10):list;
}
function bibleHistoryMarkup(){
 const hist=Array.isArray(draft.bibleHistory)?draft.bibleHistory:[];
 if(!hist.length)return '';
 const curKey=bibleHistoryKey(draft);
 return '<div class="bible-history" id="bibleHistory"><span class="mini-label" title="Click a passage to preview it. Double-click to send it to the screen.">Passages in this item</span><div class="note-chips">'+
  hist.map((h,idx)=>{const active=bibleHistoryKey(h)===curKey;return '<button type="button" class="note-chip'+(active?' active':'')+'" data-action="bible-history-open" data-history-index="'+idx+'" title="Click to preview, double-click to send to screen">'+e(String(h.reference).replace(/(\d)-(\d)/g,'$1\u2013$2'))+(h.translation?' <small>'+e(h.translation)+'</small>':'')+'</button>';}).join('')+
 '</div></div>';
}
function renderPassage(){
 $('#panel').innerHTML='<h3 class="section-title">Bible</h3>'+label('Find a passage','referenceLookup')+'<div class="lookup-row">'+input('referenceLookup',draft.reference,'placeholder="John 3:16, or words" maxlength="100" role="combobox" aria-autocomplete="list" aria-controls="bookSuggestions verseResults" aria-expanded="false" autocomplete="off" spellcheck="false"')+'<button class="button lookup-go" id="lookupButton" data-action="lookup" aria-label="Look up passage">'+icon('search')+'</button><button class="button" data-action="picker-open" title="Choose book, chapter and verses" aria-label="Browse books, chapters and verses">Browse</button></div><div id="verseResults" class="verse-results"></div>'+bibleHistoryMarkup()+label('Lookup translation','lookupTranslation')+'<div class="lookup-row"><select id="lookupTranslation">'+translationOptions(currentKey())+'</select></div><p id="lookupStatus" class="small-note">Online lookup. Your own pasted text works offline.</p>'+
  '<div id="bibleInstall"></div><div id="nkjvPastePanel" class="subtle-card" hidden></div><div id="panelVerseNav"></div>'+button('Add passage as new item','keep-passage','plus')+tip('Looks up the reference above as a separate Scripture item, for example a second reading. Look up changes the current Scripture item.')+
  // Set once and rarely touched during a service, so it stays folded and the items above keep the room.
  '<details id="bibleOptions" class="bible-options"'+(bibleOptionsOpen?' open':'')+'><summary>Passage text and options</summary>'+
  '<div class="bible-version-tools">'+button('Versions…','versions-open')+'</div>'+(isLocal?label('Second version under each verse','secondVersion')+'<select id="secondVersion">'+secondVersionOptions()+'</select>':'')+
  label('Passage layout','passageLayout')+'<select id="passageLayout"><option value="verses" '+(draft.passageLayout!=='flow'?'selected':'')+'>One verse per slide</option><option value="flow" '+(draft.passageLayout==='flow'?'selected':'')+'>Flowing text (split by length)</option></select>'+tip('Choose how this show displays a range. You can switch after lookup without downloading it again.')+
  label('Passage or text','passageText')+'<textarea id="passageText" rows="7" maxlength="500000" placeholder="Paste your Bible passage here...">'+e(draft.passage)+'</textarea>'+tip('Pasted text: leave a blank line to start a new slide. Long sections still split to fit.')+'<div class="field-row"><div>'+label('Reference / title on screen','referenceLabel')+input('referenceLabel',draft.reference,'maxlength="100"')+'</div><div>'+label('Version on screen','versionLabel')+input('versionLabel',draft.translation,'placeholder="e.g. KJV" maxlength="30"')+'</div></div><p class="small-note" id="passageStats"></p>'+button('Choose a word to study','words','arrow')+'<details class="source-note"><summary>Sources and licenses</summary>Installed copies come from <a href="https://ebible.org/" target="_blank" rel="noopener">eBible.org</a>. Online lookups: English from <a href="https://bible-api.com/" target="_blank" rel="noopener">bible-api.com</a>, NKJV from <a href="https://bolls.life/" target="_blank" rel="noopener">bolls.life</a> (© Thomas Nelson), Yorùbá OYCB from <a href="https://bible.helloao.org/" target="_blank" rel="noopener">AO Lab</a>. OYCB: <a href="https://ebible.org/Scriptures/details.php?id=yor" target="_blank" rel="noopener">Biblica copyright and CC BY-SA 4.0 license</a>. Yorùbá and English book names both work, for example Luku 10:18-20 or Luke 10:18-20.</details></details>';
 $('#bibleOptions').addEventListener('toggle',ev=>{if(ev.target.id==='bibleOptions')bibleOptionsOpen=ev.target.open;});
 $('#referenceLookup').addEventListener('input',ev=>{
  ev.target.dataset.waiting='1';guess='';
  // Words still being searched for are no longer what is in the box, so what they find must not replace it.
  if(wordSearch)newChoice();
 });
 $('#passageLayout').addEventListener('change',ev=>{draft.passageLayout=ev.target.value;draft.previewId='';remember();renderPreview();renderDeck();renderVerseNavigation();updateStats();});
 renderVerseNavigation();updateStats();paintNKJV();
 const updateTranslationMode=()=>{const nkjv=$('#lookupTranslation').value==='nkjv',nkjvLocal=installedBible('nkjv');$('#nkjvPastePanel').hidden=!nkjv;$('#lookupButton').disabled=lookupBusy;$('#lookupStatus').textContent=nkjv?(nkjvLocal?'NKJV is installed on this computer from your file. Lookups work offline.':nkjvReady()?'NKJV through your API.Bible key.':'NKJV online from bolls.life, one chapter at a time.'):bibleStatusText($('#lookupTranslation').value);paintBibleInstall($('#lookupTranslation').value);};
 $('#lookupTranslation').addEventListener('change',ev=>{const want=wantedLookup(),waiting=waitingInBox(want);if(lookupBusy){++lookupId;lookupBusy=false;renderVerseNavigation();}updateTranslationMode();if(ev.detail?.quiet)return;if(waiting)nextLookupIn(ev.target.value);else reloadVersion(undefined,want);});$('#lookupTranslation').addEventListener('nkjv-state',updateTranslationMode);updateTranslationMode();
 if(companionReady()&&!nkjvState)refreshNKJV();
 if(companionReady()&&!installedBibles)refreshInstalledBibles();
 setupBookAutocomplete($('#referenceLookup'));paintVerseResults();
 $('#secondVersion')?.addEventListener('change',ev=>changeSettings({secondVersion:ev.target.value}));
 for(const [id,key] of [['passageText','passage'],['referenceLabel','reference'],['versionLabel','translation']]){
  $('#'+id).addEventListener('input',ev=>{
   if(key==='passage'&&ev.target.value.trim()&&!draft.passage.trim()){
    // Typed beside slides it joins them; typed beside a song it gets an item of its own.
    if(itemSummary(draft,deckFor(draft)).kind==='Song'){
     try{draft=addContent(activeShow(library),'Scripture',d=>{d.passage=ev.target.value;d.includePassage=true;},{reuseEmpty:false});forgetItemEdits();}catch(err){return toast(err.message);}
    }else{placePassageLast(draft);draft.includePassage=true;}
    summaryCache=new WeakMap();lastSlidesItem.set(activeShow(library).id,activeShow(library).activeSceneId);renderSceneBar();
   }
   draft[key]=ev.target.value;if(key==='passage'&&draft.scriptureAttribution)draft.scriptureAttribution=adaptedCredit(draft.scriptureAttribution);draft.verseRange=null;draft.bibleVerses=[];newChoice();renderVerseNavigation();if(key==='passage'){draft.previewId='passage-0';forgetPages('passage-');}remember();renderPreview();renderDeck();updateStats();});
 }
}
function updateStats(){const el=$('#passageStats');if(el)el.textContent=(draft.passage.trim().match(/\S+/g)||[]).length+' words · '+deckFor(draft).filter(s=>s.type==='passage').length+' passage slides';}
function renderWords(){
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
function paintLiveWords(){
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
function clearLiveWords(){
 const before=draft.notes.length;draft.notes=draft.notes.filter(n=>n.slideId);
 if(draft.notes.length!==before){if(!draft.notes.some(n=>n.id===draft.selectedNoteId))draft.selectedNoteId=draft.notes[0]?.id||'';remember();render();}
 return publishChange({...live,style:{...live.style,highlights:[],highlightWords:[]}}).then(paintLiveWords);
}
// onAir: a word clicked on the verse showing now applies to the whole item, so it reaches the screen.
function addWord(word,onAir=false){
 word=word.trim();if(!word)return toast('Type a word or phrase first.');
 const onVerse=onAir||(live.bibleVersion&&occurrences(live.slides[live.index]?.text||'',word)>0);
 const scope=onVerse?'':activeTextSlide()?.id||'';let n=draft.notes.find(n=>n.word.toLowerCase()===word.toLowerCase()&&(n.slideId||'')===scope);
 if(!n){n={id:crypto.randomUUID(),word,original:'',transliteration:'',strong:'',meaning:'',source:'',color:nextHighlightColor(draft),emphasis:'highlight',slideId:scope};draft.notes.push(n);}
 draft.selectedNoteId=n.id;const passageSlide=deckFor(draft).find(s=>s.type==='passage'&&occurrences(s.text,n.word));if(!activeTextSlide()&&!onVerse)draft.previewId=passageSlide?.id||'passage-0';tab='words';remember();render();
}
// A click on a word of the verse showing now lights it; a click on a lit word clears it, from the item's words and
// from the screen straight away.
function toggleLiveWord(word){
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
function setWordColor(color){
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
function renderDesign(){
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
 if(!designAssets){designAssets=true;loadGraphicsAssets().then(()=>{if(tab==='design')drawArrival(renderDesign);});}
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
document.addEventListener('click',ev=>{if(ev.target.closest('[data-action="background-upload"]')){graphicsUpload='slide-background';chooseFile($('#graphicsFile'));}});
function applyTokenStyle(b,h){b.dataset.emphasis=safeEmphasis(h.emphasis);b.style.setProperty('--word-color',h.color);b.style.setProperty('--mark-ink',contrastInk(h.color));b.style.fontWeight=h.bold?'700':'';b.style.fontStyle=h.italic?'italic':'';}
function activeTextSlide(){if(songScratch)return null;const slide=deckFor(draft).find(s=>s.id===draft.previewId);return (draft.textSlides||[]).find(s=>s.id===slide?.sourceId);}
function getStudyText(){const s=activeTextSlide();if(!s)return draft.passage;const body=s.markdown?stripMarkdown(s.body,{bullet:'',join:'\n'}):s.body;return [s.kicker,s.heading,s.subtitle,body].filter(Boolean).join('\n');}
let observer;const observed=new WeakSet(),drawnStages=new WeakMap();
function drawStage(frame,slide,style,blank=false,words=[],standby=null,blankBlack=false,clearText=false){
 if(!frame)return;
 const transparent=frame.id==='outputStage'&&isTransparent;
 const {html,credit,key}=stageMarkup(slide,style,{blank,clearText,words,transparent,assetUrl,emptyHint:isOutput?'':'Add a slide, song, or Bible passage to begin.',standby,blankBlack});
 if(drawnStages.get(frame)===key&&frame.firstElementChild){if(frame.id==='preview')showFitNotice(frame);return;}
 const cover=fadeCover(frame);
 drawnStages.set(frame,key);frame.innerHTML=html;
 frame.querySelector('.stage-standby')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
 frame.querySelector('.stage-background')?.addEventListener('error',ev=>{ev.target.hidden=true;if(ev.target.nextElementSibling)ev.target.nextElementSibling.hidden=true;},{once:true});
 frame.querySelector('.text-picture')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
 frame.querySelector('.split-picture')?.addEventListener('error',ev=>{ev.target.hidden=true;},{once:true});
 if(credit){const note=document.createElement('div');note.className='scripture-credit';note.textContent=credit+(credit.includes('CC BY-SA')?' · open.bible · creativecommons.org/licenses/by-sa/4.0':'');frame.firstElementChild.append(note);}
 startFade(frame,cover);
 if(!observer)observer=new ResizeObserver(entries=>{for(const entry of entries)scaleFrame(entry.target);});
 if(!observed.has(frame)){observer.observe(frame);observed.add(frame);}
 queueLayout(frame);
}
// One sizing pass per screen at a time. A hidden page (an OBS source outside the current scene) runs no frames, so
// otherwise every slide sent meanwhile would queue its own pass, all kept in memory and all run at once when shown.
const layoutQueued=new WeakSet();
function queueLayout(frame){if(layoutQueued.has(frame))return;layoutQueued.add(frame);requestAnimationFrame(()=>{layoutQueued.delete(frame);scaleFrame(frame);fitText(frame);});}
function scaleFrame(frame){const canvas=frame.firstElementChild;if(canvas){const scale=Math.min(frame.clientWidth/1920,frame.clientHeight/1080);canvas.style.transform='scale('+scale+')';canvas.style.left=((frame.clientWidth-1920*scale)/2)+'px';canvas.style.top=((frame.clientHeight-1080*scale)/2)+'px';}}
function showFitNotice(frame){const el=$('#fitNotice');if(el)el.textContent=frame.dataset.fitmode==='true'?'Fit to screen: text is sized to fill the space inside the padding.':frame.dataset.autofit==='true'?'Text was reduced to fit. Split this slide for larger type.':'Sizes are in pixels on the 1920 × 1080 canvas.';}
function fitText(frame){fitStage(frame);if(frame.querySelector('.text-slide-layout')&&frame.id==='preview')showFitNotice(frame);}
// The bundled fonts (fonts.css) load the first time a slide uses them, so refit when one arrives after a slide is drawn.
const refitStages=()=>document.querySelectorAll('.stage-frame').forEach(f=>{if(!f.clientWidth||!f.clientHeight)return;scaleFrame(f);fitText(f);});
document.fonts?.ready.then(refitStages);document.fonts?.addEventListener?.('loadingdone',refitStages);
function renderPreview(){
 if(songScratch)refreshScratchLook();
 const active=previewDraft(),deck=deckFor(active);
 const slide=deck.find(s=>s.id===active.previewId)||deck[0];if(slide)active.previewId=slide.id;
 drawStage($('#preview'),slide,active,false,songScratch?[]:getHighlights(draft));paintPreviewArrows(deck,slide);paintPreviewPlace(deck,slide);renderVerseNavigation();paintTimers();updatePreviewCaption();
}
function paintPreviewPlace(deck,slide){
 const el=$('#previewPlace');if(!el)return;
 paintPlace(el,slide?songScratch?songScratch.song.title:activeScene(activeShow(library)).name:'Nothing to preview',slide?deck.indexOf(slide)+1:0,deck.length,'in this item');
}
// Both monitors name their picture the same way: the item, then which of its slides. A long name is cut, never the count.
function paintPlace(el,name,at,total,where){
 const count=at?' · '+at+' / '+total:'',title=name+(at?' · slide '+at+' of '+total+' '+where:'');
 if(el.textContent===name+count&&el.title===title)return;
 el.innerHTML='<span class="place-name"></span><span class="place-count"></span>';
 el.firstChild.textContent=name;el.lastChild.textContent=count;el.title=title;
}
function paintPreviewArrows(deck,slide){
 const prev=$('#previewPrev'),next=$('#previewNext');if(!prev||!next)return;
 const total=deck.length,index=slide?deck.findIndex(s=>s.id===slide.id):-1,multi=total>1;
 prev.hidden=!multi;next.hidden=!multi;
 prev.disabled=!multi||index<=0;
 next.disabled=!multi||index<0||index>=total-1;
}
function movePreview(delta){
 const active=previewDraft(),deck=deckFor(active);
 if(deck.length<2)return;
 const i=deck.findIndex(s=>s.id===active.previewId),cur=i<0?0:i,nextIdx=Math.max(0,Math.min(deck.length-1,cur+delta));
 if(nextIdx===cur)return;
 const slide=deck[nextIdx];
 active.previewId=slide.id;pickedSlide();
 if(!songScratch){
  if(slide.note)draft.selectedNoteId=slide.note.id;
  remember();
 }
 renderPreview();renderDeck();
 if(!songScratch){
  if(slide.type==='text'&&!slide.song&&tab==='slides')renderSlides();
  else if(tab==='words')renderWords();
 }
}
// Where each part of a song starts in the deck: a section, or a block of lyrics that has no section names. A song with
// one slide for every part needs no marks, because each card is already its own part.
function songGroups(deck){
 const groups=new Map(),split=new Set();let last=null;
 for(const s of deck){
  if(!s.song){last=null;continue;}
  const key=s.song.entryId+'|'+s.song.position+'|'+(s.song.part||''),starts=key!==last?.key;
  const group={key,starts,page:starts?1:last.page+1,name:s.song.part?'Part '+s.song.part:s.song.section};
  if(!starts)split.add(s.song.entryId);
  groups.set(s.id,group);last=group;
 }
 for(const s of deck)if(s.song&&!split.has(s.song.entryId))groups.get(s.id).starts=false;
 return groups;
}
function renderDeck(){
 const el=$('#deck');if(!el)return;
 const active=previewDraft(),deck=deckFor(active),scratching=!!songScratch;
 const send=$('[data-action=send]');if(send)send.disabled=!deck.length;
 paintDeckMode();
 if(stripMode()==='live'){renderLiveDeck();refreshActiveRow();return;}
 const head=$('#deckHeadingTitle');if(head)head.textContent=scratching?'Previewing: '+songScratch.song.title:'Slides in this item';
 const duplicate=$('#duplicatePreview');if(duplicate)duplicate.disabled=!deck.length||scratching;
 const del=$('#deletePreview');if(del){del.disabled=!deck.length||scratching;const selected=deck.find(s=>s.id===active.previewId);del.textContent=selected?.song?'Remove from show':'Delete';del.title=selected?.song?'Takes this song out of the show. Your song library is not changed.':selected?.versePoint?'Delete this verse slide':activeTextSlide()?'Delete this text slide and its continuation pages':'Delete the selected passage or study and its continuation pages';}
 const undo=$('#undoPreview');if(undo){undo.hidden=scratching||!deletions.size;undo.textContent=deletions.size>1?'Undo delete ('+deletions.size+')':'Undo delete';undo.title=deletions.size?'Bring back “'+deletions.last().label+'”':'';}
 $('#deckCount').textContent=scratching?(deck.length+(deck.length===1?' slide':' slides')+' · Previewing from search (not added to show)'):(deck.length+(deck.length===1?' slide':' slides')+' · '+draft.notes.length+(draft.notes.length===1?' highlight':' highlights'));
 const groups=songGroups(deck);
 const cards=deck.map((s,i)=>{
  const group=groups.get(s.id);
  return '<button class="slide-card'+(!scratching&&deckSelecting?' selecting':'')+(!scratching&&deckSelecting&&deckSelection.has(s.id)?' selected':'')+(group?.starts?' group-start':'')+'" data-slide="'+e(s.id)+'" '+(!scratching&&deckSelecting?'aria-pressed="'+deckSelection.has(s.id)+'" aria-label="Select '+e(s.title)+'"':'aria-label="Preview '+e(s.title)+'. Double-click to send to screen."')+'>'+(!scratching&&deckSelecting?'<span class="card-check" aria-hidden="true"></span>':'')+cardFace(s,i,active.theme,group)+'</button>';
 }).join('')+(scratching?'':'<div class="deck-add-group" role="group" aria-label="Add to this item"><button class="add-study-card" data-action="new-text" title="Add a text slide">'+icon('plus')+'Text slide</button><button class="add-study-card" data-action="new-pictures" title="Add pictures as slides">'+icon('plus')+'Pictures</button><button class="add-study-card" data-action="words" title="Add a word study">'+icon('plus')+'Word study</button></div>');
 // The cards are drawn again only when one of them changed; choosing a slide just moves the mark.
 const redraw=drawnDecks.get(el)!==cards,marked=el.querySelector('.slide-card.active');
 if(redraw||marked?.dataset.slide!==active.previewId){
  const left=el.scrollLeft;
  if(redraw){
   const focused=document.activeElement?.closest?.('.slide-card')?.dataset.slide;
   drawnDecks.set(el,cards);el.innerHTML=cards;
   if(focused)el.querySelector('[data-slide="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
  }else marked?.classList.remove('active');
  const card=active.previewId?el.querySelector('[data-slide="'+CSS.escape(active.previewId)+'"]'):null;card?.classList.add('active');
  if(!el.dataset.scrollMemory){el.dataset.scrollMemory='1';el.addEventListener('scroll',()=>{if(deckScrollItem)deckScrolls.set(deckScrollItem,el.scrollLeft);},{passive:true});}
  const key=scratching?'scratch:'+songScratch.song.id:deckKey(),saved=key===deckScrollItem&&left?left:deckScrolls.get(key);deckScrollItem=key;
  if(redraw)el.scrollLeft=saved??0;
  if(card&&(card.offsetLeft<el.scrollLeft||card.offsetLeft+card.offsetWidth>el.scrollLeft+el.clientWidth))el.scrollLeft=Math.max(0,card.offsetLeft-24);
 }
 syncDeckLivePin();renderBulkBar();refreshActiveRow();
}
// The inside of one slide card (section name, mini slide, number and label), the same in both strip modes.
function cardFace(s,i,theme,group){
 const text=s.type==='text'&&!s.song,words=text&&s.format?.markdown?stripMarkdown(s.text):s.text;
 // A small copy of the slide: a song shows its first lines whole, each on a row of its own, a text slide its heading
 // over its own lines, side as on the slide.
 const mini=s.note?'<div class="mini-word">'+e(s.note.word)+'</div>'
  :s.song?'<div class="mini-text mini-song">'+String(words).split('\n').filter(line=>line.trim()).slice(0,4).map(line=>'<span class="mini-line">'+e(line.trim())+'</span>').join('')+'</div>'
  :text?(s.heading?'<div class="mini-head">'+e(s.heading)+'</div>':'')+(s.subtitle||words?'<div class="mini-text mini-lines">'+e([s.subtitle,words].filter(Boolean).join('\n'))+'</div>':'')
  :'<div class="mini-text">'+e(words)+'</div>';
 const cardTheme=s.type==='text'&&s.format?.theme?s.format.theme:theme;
 const cardLabel=s.song?((group?.name||s.song.section)+((group?.page||s.page)>1?' ('+(group?.page||s.page)+')':'')+' · '+s.song.title):s.title;
 return (group?.starts?'<span class="group-name">'+e(group.name)+'</span>':'')+'<div class="slide-card-art theme-'+cardTheme+'"'+(text?' style="text-align:'+cleanTextSlide(s.format).align+'"':'')+'>'+mini+'</div><div class="slide-card-bottom"><span class="index">'+String(i+1).padStart(2,'0')+'</span><span class="card-title">'+e(cardLabel)+'</span></div>';
}
// On screen mode: the strip shows the deck on screen now, from any laptop or the phone. It is drawn again only when a
// different deck (or theme) arrives; stepping through it only moves the mark on the cards (syncLiveDeckPin).
function renderLiveDeck(){
 const el=$('#deck');if(!el||stripMode()!=='live')return;
 const theme=live.style?.theme||'';
 if(liveDeckDrawn?.el!==el||liveDeckDrawn.slides!==live.slides||liveDeckDrawn.theme!==theme){
  liveDeckDrawn={el,slides:live.slides,theme};
  const groups=songGroups(live.slides);
  const html=live.slides.length?live.slides.map((s,i)=>'<button class="slide-card'+(groups.get(s.id)?.starts?' group-start':'')+'" data-action="live-deck-jump" data-live-index="'+i+'" data-live-slide-id="'+e(s.id)+'" aria-label="Show '+e(s.title)+' on screen">'+cardFace(s,i,theme,groups.get(s.id))+'</button>').join('')
   :'<div class="deck-empty-live"><p>Nothing on screen yet. Slides sent from either laptop or the phone appear here.</p><button class="button" data-action="deck-mode-item">Show this item’s slides</button></div>';
  if(drawnDecks.get(el)!==html){drawnDecks.set(el,html);el.innerHTML=html;el.scrollLeft=0;liveDeckShown='';}
 }
 syncDeckLivePin();
}
// The strip's heading, hint, item tools and the On screen badge (a dot for the screen's state and the slide count).
// Writes only when something it shows has changed, so stepping slides or a timer tick costs nothing here.
function paintDeckMode(){
 const mode=stripMode(),isLive=mode==='live',count=live.slides.length,standby=cleanStandby(live.standby);
 const standbyOn=!!(live.blank&&!live.blankBlack&&(standby.assetId||standby.obsScene));
 const dot=!count?'':!live.blank?'live':standbyOn?'standby':'hidden';
 const name=live.slides[live.index]?.song?.title||live.sceneName||live.showTitle||live.slides[live.index]?.title||'';
 const stale=airState()==='stale',title=(stale?'Last known':'On screen')+(count&&name?' · '+name:''),place=stale?'Last known':!live.blank?(live.clearText?'Words cleared':airState()==='live'?'On screen':'Sent'):standbyOn?'Standby':live.blankBlack?'Black':'Hidden';
 // Live only has no other strip to tell apart, so it says the place in words and names the state only when it is off screen.
 const status=!count?'Nothing on screen yet':liveOnly?'Slide '+(live.index+1)+' of '+count+(live.blank||live.clearText||stale?' · '+place:''):(live.index+1)+' / '+count+' · '+place;
 const key=[mode,dot,count,isLive?title+'|'+status:''].join('|');
 if(key===lastDeckModeKey)return;
 const modeChanged=lastDeckModeKey.split('|')[0]!==mode;lastDeckModeKey=key;
 const bar=$('.deck-bar');if(bar)bar.dataset.mode=mode;
 for(const [id,on] of [['#deckModeItem',!isLive],['#deckModeLive',isLive]]){const b=$(id);if(b){b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));}}
 const dotEl=$('#deckModeDot');if(dotEl){dotEl.hidden=!dot;dotEl.className='live-mode-dot'+(dot?' '+dot:'');}
 const countEl=$('#deckModeCount');if(countEl)countEl.textContent=count?String(count):'';
 if(isLive){const head=$('#deckHeadingTitle'),c=$('#deckCount');if(head)head.textContent=title;if(c)c.textContent=status;}
 if(!modeChanged)return;
 // Editing tools act on this item, so they leave the strip while it shows the screen.
 for(const tool of document.querySelectorAll('#deckSelectToggle,.deck-actions [data-action=organize],#duplicatePreview,#deletePreview'))tool.hidden=isLive;
 if(isLive){const undo=$('#undoPreview');if(undo)undo.hidden=true;}
 const hint=$('.deck-hint');if(hint)hint.textContent=isLive?'Click a slide to show it on screen · ← → Space step':'Click to preview · Double-click to send';
}
function setDeckMode(mode){
 if(mode===deckMode)return;
 leaveStrip();deckMode=mode;
 try{localStorage.setItem('wordlight-deck-mode',mode);}catch{}
 renderDeck();
}
// Before the strip changes what it shows: the item's strip keeps its own scroll for when it comes back (the On screen
// strip never writes into it), and anything selected in it is let go.
function leaveStrip(){
 if(stripMode()==='item'){const el=$('#deck');if(el&&deckScrollItem)deckScrolls.set(deckScrollItem,el.scrollLeft);deckScrollItem='';deckSelecting=false;deckSelection.clear();lastCardClick=null;renderBulkBar();}
 liveDeckDrawn=null;liveDeckShown='';
}
// A card in the On screen strip puts that slide on screen, as the song section buttons and the phone do. It never
// touches this item, its preview or the show. If a new deck arrived in the same moment, the strip is redrawn instead.
async function jumpToLiveCard(t){
 const i=Number(t.dataset.liveIndex),id=t.dataset.liveSlideId;
 if(!Number.isInteger(i)||!live.slides[i]||(id&&live.slides[i].id!==id)){liveDeckDrawn=null;renderLiveDeck();toast('The screen just changed. Check it and press again.');return;}
 if(i===live.index&&!live.blank&&!live.clearText&&!moving&&!goingUp&&!verseRun)return;
 await jumpLive(()=>i,true);
}
// What a hidden screen is showing instead of the slide.
function hiddenWord(){if(airState()==='stale')return airWord();const standby=cleanStandby(live.standby);return live.blankBlack?'BLACK':standby.assetId||standby.obsScene?'STANDBY':'HIDDEN';}
// Marks the card on screen in place (ON SCREEN, SENT while no open output shows it, or STANDBY, BLACK or HIDDEN when the
// screen is hidden) and, when the slide changes, brings it into view with the next slides beside it.
function syncLiveDeckPin(el){
 const i=live.slides[live.index]?live.index:-1,id=i<0?'':live.slides[i].id;
 const card=i<0?null:el.querySelector('.slide-card[data-live-index="'+i+'"]');
 const current=card&&card.dataset.liveSlideId===id?card:null;
 for(const old of el.querySelectorAll('.slide-card.live-current'))if(old!==current){old.classList.remove('live-current','standby-muted');old.querySelector('.live-pin')?.remove();}
 if(!current)return;
 const label=live.blank?hiddenWord():{live:'ON SCREEN',cleared:'CLEARED',stale:'LAST KNOWN'}[airState()]||'SENT';
 current.classList.toggle('live-current',true);current.classList.toggle('standby-muted',!!live.blank);
 let pin=current.querySelector('.live-pin');
 if(!pin){pin=document.createElement('span');pin.className='live-pin';current.querySelector('.slide-card-art')?.append(pin);}
 if(pin.textContent!==label)pin.textContent=label;
 pin.title=airState()==='stale'?STALE_TITLE:live.blank?'':live.clearText?'Words cleared · background kept':label==='SENT'?'Sent to the screen':'';
 const shown=i+':'+id;if(shown===liveDeckShown)return;
 const first=!liveDeckShown;liveDeckShown=shown;
 const left=current.offsetLeft,right=left+current.offsetWidth*2;
 if(left>=el.scrollLeft&&right<=el.scrollLeft+el.clientWidth)return;
 const to=Math.max(0,left-24);
 if(first)el.scrollLeft=to;else el.scrollTo({left:to,behavior:'smooth'});
}
// Updates only the LIVE (or SENT, or CLEARED) badge in place so stepping live slides never rebuilds all slide cards. A slide edited since it
// was sent says so in its badge, and the tooltip says the screen still shows the words that were sent. While the screen
// is hidden, a plain badge stays on the slide that comes back with Show screen.
function syncDeckLivePin(){
 const el=$('#deck');if(!el)return;
 if(stripMode()==='live'){syncLiveDeckPin(el);return;}
 const targetId=!songScratch&&liveInCurrentScene()?live.slides[live.index]?.id||'':'';
 let label='',edited=false;
 const hidden=!!live.blank,cleared=!hidden&&!!live.clearText;
 if(targetId){
  const s=deckFor(draft).find(x=>x.id===targetId);
  if(s){edited=!cleared&&!matchesLive(s);label=hidden?hiddenWord():airWord()+(edited?' · edited':'');}
 }
 for(const pin of el.querySelectorAll('.live-pin')){
  const card=pin.closest('.slide-card');
  if(!targetId||!label||card?.dataset.slide!==targetId)pin.remove();
 }
 if(!targetId||!label)return;
 const card=el.querySelector('.slide-card[data-slide="'+CSS.escape(targetId)+'"]');
 if(!card)return;
 let pin=card.querySelector('.live-pin');
 if(!pin){pin=document.createElement('span');pin.className='live-pin';card.querySelector('.slide-card-art')?.append(pin);}
 if(pin.textContent!==label)pin.textContent=label;
 pin.classList.toggle('hidden-pin',hidden);pin.classList.toggle('edited',edited&&!hidden);
 pin.title=airState()==='stale'?STALE_TITLE:hidden?'Show screen brings this slide back'+(edited?', with the words that were sent. It has changed since.':''):cleared?'Words cleared · background kept':edited?'Changed since it was sent. The screen still shows what was sent.':airState()==='live'?'On screen now':'Sent to the screen';
}
// After an edit, the current item's row shows its new type, count and (for an automatically named Presentation) its
// first heading, without redrawing the list or the editor. A change to or from Mixed redraws the list, because the
// Split option depends on it, unless a field in the list has focus.
const autoTitles=new Map(),kindLabel=kind=>kind==='Presentation'?'Slides':kind;
function refreshActiveRow(){
 const row=$('#rundown .item-row.selected');if(!row)return;
 const show=activeShow(library),scene=activeScene(show),{kind,count}=summaryOf(show,scene);
 if(kind==='Presentation'){
  const heading=(draft.textSlides||[]).map(s=>String(s.heading||'').trim()).find(Boolean)?.slice(0,80);
  if(heading&&heading!==scene.name&&(scene.name==='Presentation'||autoName(scene.name)||scene.name===autoTitles.get(scene.id))){renameScene(show,scene.id,heading);autoTitles.set(scene.id,heading);}
 }
 const before=row.querySelector('.item-kind').textContent;
 if((before==='Mixed')!==(kind==='Mixed')){const f=document.activeElement;if(!($('#rundown')?.contains(f)&&f.matches('input,textarea,select'))){renderSceneBar();return;}}
 const kEl=row.querySelector('.item-kind'),cEl=row.querySelector('.item-count'),nEl=row.querySelector('.item-name');
 if(kEl.textContent!==kindLabel(kind)||cEl.textContent!==String(count)||nEl.textContent!==scene.name){
  kEl.textContent=kindLabel(kind);cEl.textContent=count;nEl.textContent=scene.name;lastRundownHtml='';
 }
 const name=$('#itemName');if(name&&document.activeElement!==name&&name.value!==scene.name)name.value=scene.name;
}
const drawnDecks=new WeakMap();
// Hiding goes at once, even with a Next still on its way, and drops the slide and verse steps asked for before it. Wordlight never
// refuses it. Showing the slide again waits for that Next, so it brings back the right one.
async function toggleBlank(){
 dismissToast();
 if(comingUp().blank)return showAgain(()=>({blank:false,blankBlack:false,clearText:false}));
 return hideNow({blank:true,blankBlack:false,clearText:false});
}
async function toggleBlackout(){
 dismissToast();const next=comingUp();
 if(next.blank&&next.blankBlack)return showAgain(()=>({blank:!!(live.standby?.assetId||live.standby?.obsScene),blankBlack:false,clearText:false}));
 return hideNow({blank:true,blankBlack:true,clearText:false});
}
async function toggleClearText(){
 if(!live.slides.length)return;
 dismissToast();
 const next=comingUp(),mine=showing&&!showing.screen?showing:null;
 if(!mine&&live.blank||next.blank){toast('The screen is hidden. Show the screen first.');return;}
 // A Show that has not gone yet brings the slide back without its words, or with them again. A step that goes in front of it, and
 // was pressed after this, has brought them back. What was asked for before this is given up, as with any Clear words.
 if(mine){
  const {change}=mine,clear=!next.clearText,from=turn,at=performance.now();if(clear){dropSteps();hiddenAt=mine.at=at;}
  mine.change=going=>({...change(going),clearText:clear&&!(lastMade?.turn>from)&&(!!going||!(slideAsked()>at))});return mine.done;
 }
 if(next.clearText)return showAgain(()=>({clearText:false}));
 return hideNow({clearText:true});
}
// The screen as the next press finds it: a Show that has not happened yet counts as done, and so does a Hide pressed just
// before. A Hide that takes longer than that has not worked as far as the operator can see, so the same key hides again.
// A slide or step pressed after Clear words brings the words back, so just after it that counts as done as well, also while it loads: Clear
// words is then about the words it brings, however slow it is. Later than that the key does what its button says.
const JUST_PRESSED=400;
// When something still loading was last asked for on the screen: after a Hide, that shows the screen again.
let sendAsked=0;
// Whether nothing asked for since the Hide on its way shows the screen again.
const staysHidden=()=>turn===hiding.turn&&sendAsked<hiding.at;
// When the newest slide that is on its way or still loading was asked for. A step pressed while another is going up adds to that one, and
// Shift+Enter again on a song that is going up is a new press for it.
const slideAsked=()=>Math.max(0,movesHeld?sendAsked:0,moving?movesAt:0,...[...onWay,verseRun,moving&&movingRun,songAsked?.goes&&songAsked.at].map(x=>x?.pressed||0));
const wordsBack=()=>{const at=slideAsked();return at>hiddenAt&&(hiding?!!hiding.hide.clearText||!staysHidden():!!live.clearText&&performance.now()-at<JUST_PRESSED);};
const comingUp=()=>showing?{...live,...showing.change()}:wordsBack()?{...live,clearText:false}:hiding&&staysHidden()&&performance.now()-hiding.at<JUST_PRESSED?{...live,...hiding.hide}:live;
// A Show that has not happened yet is given up. One already on its way is refused by Wordlight if it gets there after this,
// even when the screen is still hidden.
let hiding=null;
// Calls a Hide on its way back, and those pressed before it that are still on their way too.
const callBack=hide=>{for(let x=hide;x;x=x.first)x.ctrl?.abort();};
function hideNow(hide){
 const show=showing,first=hiding,was=live,since=screenSince();showing=null;dropSteps();const before=[];for(let x=first;x;x=x.first)before.push(x.hide);
 const going=[...publishing].map(x=>x.screen),mine=hiding={hide,at:performance.now(),turn,first,over:show?.screen},sending=publish({...live,...hide},live.updated,{hide:mine});
 mine.done=sending.then(sent=>{
  // What is asked for after this goes on from the screen it makes, also when a step on its way here got there just before it.
  // A screen that was black stays black.
  const made=x=>sameScreen(live,{...x,...hide,blankBlack:live.blankBlack}),steps=going.filter(made);if(!sent||!stillUp(sent)&&!made(was)&&!steps.length)return;
  // Wordlight refuses it if the phone has had a hand in that screen (asked).
  turnedInto(was,live.updated,live,since);for(const from of [show?.screen,...steps,...[was,...steps].flatMap(x=>before.map(y=>({...x,...y}))),live])if(from)turnedInto(from,live.updated,live);
 },()=>{}).then(async()=>{
  // One pressed before it that is still on its way must not come later than what is sent next.
  if(first){await Promise.race([first.done,new Promise(r=>setTimeout(r,300))]);callBack(first);}
 }).finally(()=>{mine.first=null;if(hiding===mine)hiding=null;});
 return sending;
}
// Waits for a Hide on its way, but never long: a link may have gone quiet. What shows the screen again (shows) is newer, so
// a Hide that has still not got through is called back, and cannot come late and cover it. So is Clear words, for a step as well.
async function hideDone(shows){
 const hide=hiding;if(!hide)return;
 if(!hide.waited)await Promise.race([hide.done,new Promise(r=>setTimeout(r,1500))]);hide.waited=true;if((shows()||!hide.hide.blank)&&hiding===hide)callBack(hide);
}
// A Hide pressed before a step may be on screen with only its answer still to come. The step waits for that anyway (see goAfter), so it
// does before it looks at the screen as well: that change is ours. It waits once (waited), also if that Hide is stuck.
const hideBefore=async pressed=>{const hide=hiding;if(!isLocal||!hide||hide.waited||pressed<hiddenAt)return;await hideDone(()=>false);};
// Showing waits for what is in front of it. A Hide, Blackout or Clear words since then, here or on the phone, came last.
// A slide asked for on the hidden screen and still loading goes on from the screen this makes.
async function showAgain(change){
 // change(true) gives it as it goes, change() as the next press finds it (see toggleClearText).
 forgetHide();const before=[live],asked=live.updated,first=showing,mine=showing={at:performance.now(),change};
 for(let x=hiding;x;x=x.first)before.push(x.hide);
 mine.done=(async()=>{
  const hidden=isLocal&&hideDone(()=>true);await stopMoves();if(isLocal||!first?.screen)await first?.done;await hidden;
  // A verse step that waited for the same slide may have gone just before this.
  if(isLocal)for(const till=performance.now()+1500;performance.now()<till;){const going=[...onWay].find(x=>x.screen);if(!going)break;await Promise.race([going.done,new Promise(r=>setTimeout(r,till-performance.now()))]);}
  if(hiddenAt>mine.at)return;
  if(['blank','blankBlack','clearText'].some(part=>live[part]&&!before.some(x=>x[part]))){toast(SCREEN_CHANGED);return;}
  const was=live,since=screenSince(),screen={...live,...mine.change(true)};Object.assign(mine,{from:was,screen,since});
  const sent=await publish(screen,live.updated,{show:mine.change(true),asked,shown:mine.at});
  // To the standby screen, but a Blackout that was called back has got there after all.
  if(sent&&live.blankBlack&&!screen.blankBlack&&hiddenAt<=mine.at)toast(SCREEN_CHANGED);
  // Also when it looks as it did (Clear words since then on words that were off already): it has another number.
  if(stillUp(sent)&&sent.live.updated!==was.updated)turnedInto(was,sent.live.updated,sent.live,since);
 })().finally(()=>{if(showing===mine)showing=null;});
 await mine.done;
}
function paintCameraOnly(){
 const btn=$('#cameraOnlyBtn');if(!btn)return;
 btn.hidden=!isLocal;
 btn.textContent=cameraOnly?'Restore overlays':'Camera only';
 btn.classList.toggle('active',cameraOnly);
 btn.setAttribute('aria-pressed',String(cameraOnly));
}
// Each switch of camera only has its own number, so an answer that arrives late never undoes a newer one.
function takeCameraOnly(data){
 if(typeof data?.cameraOnly!=='boolean')return;
 if(data.cameraOnlyRev!==undefined){if(Number(data.cameraOnlyRev)<lastCameraOnlyRev)return;lastCameraOnlyRev=Number(data.cameraOnlyRev);}
 cameraOnly=data.cameraOnly;paintCameraOnly();
}
async function toggleCameraOnly(){
 if(!isLocal)return;
 const want=!cameraOnly,session=lastServerSessionId;
 try{
  const r=await fetch('/api/camera-only',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({on:want}),signal:AbortSignal.timeout(5000)}).catch(()=>{reconcileWithCompanion();throw new Error('No answer from Wordlight. Check the stream overlays before you press again.');});
  const d=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(d.error||'Could not switch camera only.');
  // After a restart in between, the live stream says how the new run has it.
  if(session===lastServerSessionId&&(!d.sessionId||!session||d.sessionId===session))takeCameraOnly(d);
  toast(d.restored?'Stream overlays restored.':d.changed?'Camera only: stream overlays cleared. Press again to restore.':want?'No stream overlays are on.':'Stream overlays are already active.');
 }catch(err){toast(err.message);}
}
async function selectStandby(preset,{hideNow:now=false,quiet=false}={}){
 dismissToast();
 const standby=preset?cleanStandby({id:preset.id,label:preset.name,assetId:preset.assetId,obsScene:preset.obsScene}):cleanStandby(null);
 const next={...live,standby,...(now?{blank:true,blankBlack:false}:{})};
 const immediate=now||((live.blank||!live.slides[live.index])&&!live.blankBlack);
 const ok=await (now?hideNow({standby,blank:true,blankBlack:false}):publishChange(next));
 if(ok){
  if($('#settingsDialog')?.open){lastSettingsStandbyKey=currentStandbyStateKey();paintStandbySection();}
  // Choosing a standby screen never takes a slide down by itself, so the message says so and offers it.
  if(!quiet){
   if(standby.label&&!immediate)toast(standby.label+' is ready. The slide is still on screen.',{action:{label:'Show it now',run:()=>selectStandby(preset,{hideNow:true})}});
   else if(standby.obsScene&&!standby.assetId&&getObsStatus()?.autoPaused)toast('OBS stays where it is while Auto is paused. Turn Auto on to show '+standby.obsScene+'.');
   else toast(standby.label?'Showing '+standby.label+' standby screen.':'Standby screen set to black.');
  }
 }else paintStandbyControl();
 return ok;
}
async function keepStandbyScene(){
 const list=settings().standbyPresets||[],now=cleanStandby(live.standby);
 if(list.length>=MAX_STANDBY_PRESETS){toast('The standby list is full ('+MAX_STANDBY_PRESETS+'). Remove one in Settings first.');paintStandbyControl();return;}
 const preset={id:'sb-'+Date.now().toString(36),name:now.label||now.obsScene,assetId:now.assetId,obsScene:now.obsScene};
 if(await changeSettings({standbyPresets:[...list,preset]})&&await selectStandby(preset,{quiet:true}))toast('“'+preset.name+'” is in the standby list now, on the phone too.');
 else paintStandbyControl();
}
let lastStandbySelectSig='';
function paintStandbyControl(){
 const box=$('#standbyControl'),sel=$('#standbySelect'),black=$('#blackoutToggle');
 if(!box||!sel)return;
 box.hidden=!isLocal;
 if(!isLocal)return;
 const presets=settings().standbyPresets||[],active=cleanStandby(live.standby);
 const match=presets.find(p=>(p.id&&active.id===p.id)||((p.assetId||p.obsScene)&&(p.assetId||'')===(active.assetId||'')&&(p.obsScene||'')===(active.obsScene||'')));
 const obs=getObsStatus(),groups=obs?.enabled&&obs.connected?groupScenes(obs.scenes||[]):[];
 const hasCustom=!match&&!!(active.assetId||active.obsScene);
 const val=match?match.id:hasCustom?'__current':'';
 const sig=JSON.stringify([presets.map(p=>[p.id,p.name]),hasCustom?active.label||'Custom':null,groups]);
 if(sig!==lastStandbySelectSig){
  lastStandbySelectSig=sig;
  sel.innerHTML='<option value="">Standby: Black</option>'
   +presets.map(p=>'<option value="'+e(p.id)+'">Standby: '+e(p.name)+'</option>').join('')
   +(hasCustom?'<option value="__current">Standby: '+e(active.label||'Custom')+'</option><option value="__keep">Keep “'+e(active.label||'Custom')+'” in this list</option>':'')
   +'<option value="__manage">Manage standby screens…</option>'
   +groups.map(g=>'<optgroup label="OBS: '+e(g.title)+'">'+g.scenes.map(s=>'<option value="scene:'+e(s.name)+'">'+e(s.name)+'</option>').join('')+'</optgroup>').join('');
 }
 if(sel.value!==val)sel.value=val;
 if(black){
  const showBlack=!!(active.assetId||active.obsScene||(live.blank&&live.blankBlack));
  const isBlack=!!(live.blank&&live.blankBlack);
  black.hidden=!showBlack;
  black.classList.toggle('active',isBlack);
  black.setAttribute('aria-pressed',String(isBlack));
 }
}
let lastSettingsStandbyKey='';
function currentStandbyStateKey(){
 const standby=cleanStandby(live.standby),blankNow=live.blank||!live.slides[live.index];
 return standby.id+'|'+standby.assetId+'|'+standby.obsScene+'|'+blankNow+'|'+!!live.blankBlack;
}
function syncStandbySection(){
 const sd=$('#settingsDialog');if(!sd?.open)return;
 const ae=document.activeElement;
 if($('#standbySection')?.contains(ae)&&ae?.matches?.('input,select,textarea'))return;
 const key=currentStandbyStateKey();
 if(key!==lastSettingsStandbyKey){lastSettingsStandbyKey=key;paintStandbySection();}
}
// The tally over the live copy, and the OBS lower third switch beside it. Red is only for what an audience can really
// see (see airState). The lower third has its own red: an OBS lower third source is open and the band is on it now.
let lastScreenKey='',lastAir='';
const STALE_TITLE='Wordlight is not answering. This is the last screen it told this studio about.';
function paintTally(){
 const column=$('.live-column'),tally=$('#liveTally'),lowerSwitch=$('#lowerSwitch');if(!column||!tally)return;
 const slide=live.slides[live.index],standby=cleanStandby(live.standby),blankNow=!!(live.blank||!slide),out=openOutputs(),air=airState();
 const standbyShowing=blankNow&&!live.blankBlack&&!!(standby.assetId||standby.obsScene);
 // With the link down nothing is certain, not even a standby screen, so this comes before every other state.
 const stale=air==='stale';
 column.dataset.air=stale?'stale':standbyShowing?'standby':air;
 document.body.dataset.air=air;document.body.dataset.outputs=stale?'unknown':noOutputOpen()?'none':out.known?'open':'unknown';
 document.body.dataset.graphicsOut=String(!stale&&out.screenOutputs+out.obsGraphics>0);
 const text=stale?airWord():standbyShowing?(standby.assetId?'STANDBY':'OBS STANDBY'):air==='off'?(live.blankBlack?'BLACK':'HIDDEN'):air==='sent'?(out.obsTotal?'SENT · Not showing':'SENT · No output open'):airWord();
 if(tally.textContent!==text)tally.textContent=text;
 tally.title={stale:STALE_TITLE,sent:out.obsTotal?'Sent, but the open OBS source is not showing this slide (e.g. lower third is off or graphics-only).':'Sent, but nobody can see it: nothing that shows this slide is open.',unknown:'Sent. Wordlight is still finding out which outputs are open.',cleared:'Words cleared · background kept'}[air]||'';
 // The marks drawn elsewhere (items, slide cards, the words on screen) change with it, without redrawing their lists.
 if(air!==lastAir){
  const wasStale=lastAir==='stale';lastAir=air;
  for(const mark of document.querySelectorAll('.item-hidden'))mark.textContent=stale?airWord():live.blankBlack?'BLACK':'HIDDEN';
  if(stale||wasStale)paintLiveWords();
  for(const mark of document.querySelectorAll('.item-live,.live-tag'))mark.textContent=airWord();syncDeckLivePin();paintDeckMode();
 }
 if(!lowerSwitch)return;
 const on=cleanLowerThird(live.lowerThird).visible,seen=!stale&&out.known&&on&&!blankNow&&!live.clearText&&out.obsLower>0,name='Lower third: '+(on?'On':'Off');
 if(lowerSwitch.textContent!==name)lowerSwitch.textContent=name;
 lowerSwitch.classList.toggle('on',on);lowerSwitch.dataset.obsLive=String(seen);lowerSwitch.setAttribute('aria-pressed',String(on));
 lowerSwitch.title=(stale?'Wordlight is not answering, so this may be out of date. ':on&&!seen?!out.obsLower?'On, and it will show once a lower third source is open in OBS. ':'On, but nothing shows while the screen is hidden or cleared. ':'')+'Shows or takes off the lower third in OBS. The projector is not changed.';
}
function renderLive(){
 // Hiding, showing or clearing the screen makes the last message out of date.
 const screenKey=[!!live.blank,!!live.blankBlack,!!live.clearText].join();if(lastScreenKey&&lastScreenKey!==screenKey)dismissToast();lastScreenKey=screenKey;
 paintSavedGraphicStates();
 paintDeckMode();renderLiveDeck();paintNextSlide();
 const liveFrame=$('#liveStage');
 const standby=cleanStandby(live.standby),standbyActive=!!(standby.assetId||standby.obsScene);
 const blankNow=live.blank||!live.slides[live.index];
 const textCleared=!!(!blankNow&&live.clearText);
 const standbyGraphic=!!(blankNow&&!live.blankBlack&&standby.assetId);
 const standbyShowing=!!(blankNow&&!live.blankBlack&&standbyActive);
 if(liveFrame){
  const slide=live.slides[live.index],words=live.style.highlights||live.style.highlightWords||[];
  liveFrame.classList.toggle('lower-preview',liveView!=='full');
  if(liveView==='graphics')mountStage(liveFrame,graphicsMarkup(graphicsFor(live.graphics,'obs')));
  else if(liveView==='lower')drawLowerThird(liveFrame,slide,live.style,blankNow,words,liftedLowerThird(live.lowerThird,live.graphics,serverNow()),textCleared);
  else{drawStage(liveFrame,slide,live.style,blankNow,words,standby,!!live.blankBlack,textCleared);drawScreenGraphics(liveFrame);}
  paintTally();paintCameraOnly();
  $('#liveViewFull')?.classList.toggle('active',liveView==='full');$('#liveViewLower')?.classList.toggle('active',liveView==='lower');$('#liveViewGraphics')?.classList.toggle('active',liveView==='graphics');
  $('#liveViewFull')?.setAttribute('aria-pressed',String(liveView==='full'));$('#liveViewLower')?.setAttribute('aria-pressed',String(liveView==='lower'));$('#liveViewGraphics')?.setAttribute('aria-pressed',String(liveView==='graphics'));
  paintLiveSongBar();
  const caption=$('#liveCaption');if(caption)paintPlace(caption,[standbyShowing?standby.label:'',slide?[live.showId===library.activeShowId?'':live.showTitle,live.sceneName||slide.title].filter(Boolean).join(' · '):standbyShowing?'':'Nothing sent yet'].filter(Boolean).join(' · '),slide?live.index+1:0,live.slides.length,'sent to the screen');
  // A hidden screen says so on the live copy, with the way back, so nobody mistakes it for a broken projector.
  liveFrame.classList.toggle('screen-hidden',!!(live.blank&&slide&&!standbyShowing));
  liveFrame.classList.toggle('screen-text-cleared',textCleared&&liveView==='full');
  liveFrame.classList.toggle('screen-standby',standbyShowing&&liveView==='full');
  liveFrame.classList.toggle('obs-only-standby',standbyShowing&&!standbyGraphic&&liveView==='full');
  if(standbyShowing&&!standbyGraphic&&liveView==='full')liveFrame.dataset.standbyBadge='OBS STANDBY'+(standby.label?' · '+standby.label:'')+(slide?' · Press B':'');
  else delete liveFrame.dataset.standbyBadge;
 }
 startTickers(document,serverNow());whenTickerEnds(renderLive);
 updatePreviewCaption();renderVerseNavigation();paintLiveClock();
 {
  const canPrev=canMoveLive(-1),canNext=canMoveLive(1);
  const prevVerse=canPrev&&live.index<=verseRunStart(live.slides,live.index),nextVerse=canNext&&live.index>=live.slides.length-1;
  const prevTitle=prevVerse?'Puts the previous verse on screen (←)':'Puts the slide before this one on screen (←)';
  const nextTitle=nextVerse?'Puts the next verse on screen (→ or Space)':'Puts the next slide on screen (→ or Space)';
  const prev=$('#toolbarPrev'),next=$('#toolbarNext');
  if(prev){prev.disabled=!canPrev;prev.title=prevTitle;}
  if(next){next.disabled=!canNext;next.title=nextTitle;}
  const lPrev=$('#livePrevArrow'),lNext=$('#liveNextArrow');
  if(lPrev&&lNext){
   const any=canPrev||canNext;
   lPrev.hidden=!any;lNext.hidden=!any;
   lPrev.disabled=!canPrev;lNext.disabled=!canNext;
   lPrev.title=prevTitle;lNext.title=nextTitle;
   lPrev.setAttribute('aria-label',prevVerse?'Previous live verse':'Previous live slide');
   lNext.setAttribute('aria-label',nextVerse?'Next live verse':'Next live slide');
  }
 }
 paintStandbyControl();
 if($('#settingsDialog')?.open)syncStandbySection();
 else lastSettingsStandbyKey=currentStandbyStateKey();
 const clearBtn=$('#clearTextToggle');
 if(clearBtn){
  clearBtn.disabled=!live.slides.length||!!live.blank;
  clearBtn.textContent=textCleared?'Show words':'Clear words';
  clearBtn.classList.toggle('active',textCleared);
  clearBtn.setAttribute('aria-pressed',String(textCleared));
 }
 const toggle=$('#screenToggle');
 if(toggle){
  const nothing=!live.slides.length,toggleKey=nothing+'|'+!!live.blank+'|'+standbyActive+'|'+(standby.label||'');
  if(toggleKey!==lastScreenToggleKey){
   lastScreenToggleKey=toggleKey;
   toggle.disabled=nothing;toggle.innerHTML=icon(live.blank&&!nothing?'eye':'moon')+(live.blank&&!nothing?'Show screen':'Hide screen');toggle.title=(live.blank?'Restore the last slide sent to the TV':standbyActive?'Switch to '+(standby.label||'standby')+' screen':'Clear the TV to a black screen; keep your study open')+' ('+shortcutKeys('hide')+')'+(standbyActive&&!live.blank?'; '+shortcutKeys('black')+' for pure black':'');toggle.dataset.hidden=String(live.blank);
  }
 }
 const el=$('#liveBar');if(!el)return;
 paintTimers();{const f=document.activeElement;if(!($('#rundown')?.contains(f)&&f.matches('input,textarea,select')))renderSceneBar();}const text=standbyShowing?('Standby'+(standby.label?' · '+standby.label:'')):live.blank?(live.slides[live.index]?'Screen hidden':'Screen is blank'):liveTitle();
 const barTitle=textCleared?'Words cleared · Press F2 or Show words':[...new Set([live.showTitle,live.sceneName,text].filter(Boolean))].join(' · ');
 // Which windows are open is shown beside the bar on this computer; the web studio has no such list, so it says it here.
 const barPlace=isLocal?'':companion.state==='connected'?'Presentation window and OBS companion · ':'Presentation window only · OBS not connected · ';
 const barSub=barPlace+(live.blank?(live.slides[live.index]?'Press B or Show screen to bring it back':'Send a slide when you’re ready'):live.slides.length?'Slide '+(live.index+1)+' of '+live.slides.length:'Send a slide when you’re ready');
 const dotCls='live-dot'+(standbyShowing?' standby':live.blank?' hidden':textCleared?' cleared':'');
 const barKey=dotCls+'|'+barTitle+'|'+barSub;
 if(barKey!==lastLiveBarHtml){
  lastLiveBarHtml=barKey;
  let bar=el.querySelector('.live-bar');
  if(!bar){
   el.innerHTML='<div class="live-bar"><div class="'+dotCls+'"></div><div class="live-copy"><strong></strong><span></span></div></div>';
   bar=el.querySelector('.live-bar');
  }
  const dot=bar.querySelector('.live-dot');if(dot&&dot.className!==dotCls)dot.className=dotCls;
  const strong=bar.querySelector('.live-copy strong'),span=bar.querySelector('.live-copy span');
  if(strong&&strong.textContent!==barTitle)strong.textContent=barTitle;
  if(span&&span.textContent!==barSub)span.textContent=barSub;
 }
}
// The live slide's title without the item's own name in front, because the bar has just said it.
function liveTitle(){
 const title=live.slides[live.index]?.title||'Ready to present',item=live.sceneName?live.sceneName+' · ':'';
 return item&&title.startsWith(item)?title.slice(item.length):title;
}
function renderOutput(){
 document.body.classList.add('output-body');if(new URLSearchParams(location.search).has('obs'))document.body.classList.add('obs');if(isProjector)document.body.classList.add('projector');
 // The lower third, graphics and transparent full-screen views keep the page, wrapper and canvas transparent so video underneath stays visible.
 if(isLower||isGraphics||isTransparent){document.documentElement.classList.add('lower-page');document.body.classList.add('lower-body');}
 document.title=isGraphics?'Wordlight | Graphics':isLower?'Wordlight | Lower third':'Wordlight | Presentation';
 if(!$('#outputStage'))$('#app').innerHTML='<div class="output-wrap"><div class="stage-frame" id="outputStage"></div></div><div class="output-tools">'+button('Full screen','fullscreen','expand')+'</div>';
 const words=live.style.highlights||live.style.highlightWords||[],textCleared=!!(!live.blank&&live.clearText);
 if(isGraphics)mountStage($('#outputStage'),graphicsMarkup(graphicsFor(live.graphics,'obs')));
 else if(isLower)drawLowerThird($('#outputStage'),live.slides[live.index],live.style,live.blank,words,liftedLowerThird(live.lowerThird,live.graphics,serverNow()),textCleared);
 // With nothing sent yet the audience sees a dark screen (or the chosen standby graphic), not the studio's "add text" hint.
 else drawStage($('#outputStage'),live.slides[live.index],live.style,live.blank||!live.slides[live.index],words,live.standby,!!live.blankBlack,textCleared);
 if(!isLower&&!isGraphics&&!new URLSearchParams(location.search).has('obs'))drawScreenGraphics($('#outputStage'));
 paintTimers();startTickers(document,serverNow());whenTickerEnds(renderOutput);
}
// A ticker that runs out by itself changes what else shows (the lower third comes back down, its button says Off), so
// the page is drawn again just after it ends.
let tickerEndTimer=0;
function whenTickerEnds(redraw){
 clearTimeout(tickerEndTimer);
 const t=cleanGraphics(live.graphics).ticker,left=tickerEndsAt(t)-serverNow();
 if(t.visible&&left>0&&left<864e5)tickerEndTimer=setTimeout(()=>{redraw();paintSavedGraphicStates();if($('#graphicsDialog')?.open&&!$('#graphicsDialog').contains(document.activeElement?.closest?.('input,select')))renderGraphicsPanel();},left+250);
}
// On the projector the graphics lie over the slide, inside its canvas so they keep its size.
function drawScreenGraphics(frame){
 const canvas=frame.firstElementChild,html=screenGraphics(live);let layer=canvas.querySelector('.screen-graphics');
 if(!html){layer?.remove();return;}
 if(!layer){layer=document.createElement('div');layer.className='screen-graphics';canvas.append(layer);}
 if(layer.dataset.html!==html){layer.dataset.html=html;layer.innerHTML=html;}
 startTickers(layer,serverNow());
}
// The live slide in a band over a transparent canvas. Blank, or nothing sent, leaves the canvas fully transparent.
function drawLowerThird(frame,slide,style,blank,words,settings,clearText=false){
 if(!frame)return;
 mountStage(frame,lowerThirdMarkup(slide,style,{blank,clearText,words,settings}));
}
// The projector and OBS outputs fade from one slide to the next (0.4 s), as presentation apps do; Settings can turn it
// off. A copy of the old slide is laid over the new one and faded out, so two opaque slides never dip to black halfway.
// The transparent lower third also fades its new band in. The studio's own preview and live view always change at once.
function fadeCover(frame){
 const old=frame.firstElementChild;
 if(!isOutput||isGraphics||!settings().fadeSlides||!old||document.visibilityState!=='visible')return null;
 const copy=old.cloneNode(true);copy.classList.remove('fade-in');
 const cover=document.createElement('div');cover.className='fade-cover';cover.append(copy);
 return cover;
}
function startFade(frame,cover){
 if(!cover)return;
 frame.append(cover);
 if(isLower||isTransparent)frame.firstElementChild.classList.add('fade-in');
 const done=()=>cover.remove();
 cover.addEventListener('animationend',done,{once:true});setTimeout(done,800);
}
// Puts stage markup in a frame unless the same markup is already there, then scales and fits it.
function mountStage(frame,html){
 if(drawnStages.get(frame)===html&&frame.firstElementChild)return;
 const cover=fadeCover(frame);
 drawnStages.set(frame,html);frame.innerHTML=html;startFade(frame,cover);
 if(!observer)observer=new ResizeObserver(entries=>{for(const entry of entries)scaleFrame(entry.target);});
 if(!observed.has(frame)){observer.observe(frame);observed.add(frame);}
 queueLayout(frame);
}
// NKJV: the local companion holds the API.Bible key and returns whole chapters or the requested verses.
// Nothing from it is kept in browser storage.
let nkjvState=null;
const nkjvReady=()=>companionReady()&&!!nkjvState?.ready;
// The local studio calls its own companion. The paired web studio calls the same routes through the companion's bridge
// (only song and installed-Bible reads, song saves and image uploads pass). An unreachable companion gives an error
// marked offline, so lookups can fall back to the online copy of the same version.
const companionReady=()=>isLocal||!!pairing;
const assetUrl=id=>(location.protocol==='https:'?COMPANION_URL:'')+'/api/assets/'+id;
// Everything asked of Wordlight that is not the screen itself goes through here. It always ends after a while, and the
// whole answer is read before it is handed on, so a safety press can stop it at any point (see freeConnections).
const bgFetches=new Set(),stateReads=new Set(),STOPPED='That was stopped because the screen just changed. Try again.',SEND_STOPPED='That send was stopped so the screen could hide first. Send it again.';
async function bgFetch(url,options={},ms=30000){
 const request={ctrl:new AbortController(),at:performance.now()};bgFetches.add(request);
 try{
  const r=await fetch(url,{...options,signal:AbortSignal.any([request.ctrl.signal,AbortSignal.timeout(ms),...(options.signal?[options.signal]:[])])});
  const body=await r.arrayBuffer();
  return new Response([204,205,304].includes(r.status)?null:body,{status:r.status,statusText:r.statusText,headers:r.headers});
 }catch(err){
  if(request.ctrl.signal.aborted&&!options.signal?.aborted)throw Object.assign(new Error(STOPPED),{stopped:true});
  throw err;
 }finally{bgFetches.delete(request);}
}
async function localFetch(path,options={},ms){
 if(isLocal)return bgFetch(path,options,ms);
 if(!pairing)throw new Error('Connect OBS to use the library on this computer.');
 try{return await bgFetch(COMPANION_URL+'/api/bridge'+path.slice(4),{...options,mode:'cors',credentials:'omit',headers:{...(options.headers||{}),Authorization:'Bearer '+pairing.code}},ms);}
 catch(err){if(err.stopped)throw err;const error=new Error('The Wordlight companion on this computer is not reachable.');error.offline=true;throw error;}
}
// Reads still on their way (verses, chapters), so a Hide can take the place of a stuck one (see freeConnections).
const lookupRequests=new Set();
async function nkjvRequest(pathname,options={}){
 const request={ctrl:new AbortController(),at:performance.now()};if(!options.method)lookupRequests.add(request);
 let response,data;
 try{
  response=await localFetch(pathname,{cache:'no-store',signal:AbortSignal.any([AbortSignal.timeout(30000),request.ctrl.signal]),...options});
  data=await response.json().catch(()=>({}));
 }catch(err){if(request.ctrl.signal.aborted)throw new Error(STOPPED);throw err;}
 finally{lookupRequests.delete(request);}
 if(!response.ok)throw new Error(data.error||'The NKJV lookup failed.');return data;
}
async function refreshNKJV(){if(!companionReady())return;try{nkjvState=await nkjvRequest('/api/bible/status');}catch{nkjvState=null;}paintNKJV();}
// NKJV without your own file: your API.Bible key when it is connected, otherwise (or when the companion holding the
// key is away) the public online NKJV. A failed lookup is reported; another version is never used instead.
async function lookupNKJV(query){
 const p=parseReference(query);let data=null;
 if(nkjvReady()){
  const params=new URLSearchParams({book:p.book.id,chapter:p.chapter,verse:p.verse??'',endChapter:p.endChapter,endVerse:p.endVerse??''});
  if(p.verses?.length)params.set('verses',p.verses.join(','));
  try{data=await nkjvRequest('/api/bible/nkjv?'+params);}catch(err){if(!err.offline)throw err;}
 }
 data||=await bollsPassage(p);
 return {...data,reference:p.reference,text:data.verses.map(v=>v.text).join('\n'),translation_id:'nkjv'};
}
function nkjvChapter(bookId,chapter){
 const online=()=>bollsChapter(bookId,Number(chapter));
 return nkjvReady()?nkjvRequest('/api/bible/nkjv?'+new URLSearchParams({book:bookId,chapter})).catch(err=>{if(!err.offline)throw err;return online();}):online();
}
function bibleStatusText(tr){
 if(String(tr).startsWith('ao:'))return 'Online lookup from bible.helloao.org, one chapter at a time.';
 const b=installedBibles?.find(x=>x.id===tr);
 if(!b||(!isLocal&&!b.installed))return 'Online lookup. Your own pasted text works offline.';
 if(!isLocal)return companion.state==='connected'?b.abbreviation+' is installed on this computer. Lookups use the companion.':b.abbreviation+' is installed on this computer, but the companion is not reachable'+(ONLINE_VERSIONS.has(tr)?', so lookups go online.':'.');
 if(b.installed)return b.abbreviation+' is installed on this computer. Lookups work offline.';
 if(b.job?.state==='running')return b.job.message;
 if(b.job?.state==='failed')return b.job.message;
 return 'Online lookup ('+b.abbreviation+' is not installed).';
}
function paintBibleInstall(tr){
 const el=$('#bibleInstall');if(!el)return;
 const b=isLocal&&installedBibles?.find(x=>x.id===tr);
 el.innerHTML=!b||b.job?.state==='running'||(b.importOnly&&!b.installed)?'':b.installed?'<details class="bible-installed"><summary>Installed copy</summary><p class="small-note">From <a href="'+e(b.details)+'" target="_blank" rel="noopener">eBible.org</a>.</p>'+button('Remove '+e(b.abbreviation)+' from this computer','bible-remove')+'</details>':button('Install '+e(b.abbreviation)+' for offline use','bible-install');
 el.querySelectorAll('button').forEach(x=>x.dataset.bible=b?.id||'');
}
function paintNKJV(){
 const panel=$('#nkjvPastePanel');if(!panel)return;
 const paste='<details class="nkjv-paste"><summary>Use pasted NKJV text instead</summary>'+label('NKJV passage to load','nkjvPasteText')+'<textarea id="nkjvPasteText" rows="6" maxlength="500000" placeholder="Paste NKJV text here..."></textarea><p class="small-note">Uses the reference above. Leave a blank line to start a new slide.</p><button class="button" id="loadNKJV">Load pasted NKJV</button></details>';
 // Your own NKJV file (FreeShow .fsb or VPL) makes NKJV work offline; it is never downloaded or shared.
 const importNote=isLocal&&!installedBible('nkjv')?'<p class="small-note">Have your own NKJV Bible file (FreeShow .fsb or VPL)? Import it to look up NKJV offline. Import only a file you are licensed to use; it stays on this computer.</p>'+button('Import NKJV file','nkjv-import'):'';
 const key=nkjvReady()?'<p class="small-note">API.Bible key connected'+(nkjvState.key==='environment'?' (from WORDLIGHT_API_BIBLE_KEY)':'')+'.</p>'+button('Disconnect NKJV','nkjv-disconnect')
  :'<p class="hint">Or paste the API key from your API.Bible account. Wordlight checks that it can read NKJV, then keeps the key in the companion on this computer only.</p>'+label('API.Bible key','nkjvKey')+'<input id="nkjvKey" type="password" autocomplete="off" spellcheck="false" maxlength="200">'+button('Connect NKJV','nkjv-connect')+'<p id="nkjvSetupStatus" class="small-note" aria-live="polite"></p>';
 panel.innerHTML=(isLocal&&!installedBible('nkjv')?'<details class="nkjv-own"><summary>Use your own NKJV (optional)</summary>'+importNote+key+'</details>':'')+paste;
 $('#loadNKJV').addEventListener('click',()=>{try{const text=$('#nkjvPasteText').value,ref=$('#referenceLookup').value,show=activeShow(library);const checkDraft=clone(draft);applyPastedNKJV(checkDraft,text,ref);openItemForSlides('Scripture');const scene=activeScene(show),prevRef=draft.reference,prevText=draft.passage;if(prevRef&&prevText.trim()&&prevRef!==checkDraft.reference)recordBibleHistory(draft,captureBibleSnapshot(draft));placePassageLast(draft);applyPastedNKJV(draft,text,ref);if(autoName(scene.name)||scene.name===prevRef)renameScene(show,scene.id,draft.reference);summaryCache=new WeakMap();++lookupId;lookupBusy=false;remember();render();toast('Pasted NKJV loaded in preview.');}catch(err){toast(err.message);}});
 $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
}
document.addEventListener('click',ev=>{if(ev.target.closest('[data-action="nkjv-import"]'))chooseFile($('#bibleImportFile'));});
$('#bibleImportFile')?.addEventListener('change',async ev=>{
 const file=ev.target.files[0];ev.target.value='';if(!file)return;
 try{
  if(file.size>50e6)throw new Error('Choose a Bible file up to 50 MB.');
  toast('Importing '+file.name+'…');
  installedBibles=(await nkjvRequest('/api/bibles/import?'+new URLSearchParams({id:'nkjv',name:file.name}),{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:await file.arrayBuffer()})).bibles;
  const b=installedBibles.find(x=>x.id==='nkjv');paintNKJV();$('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
  toast('NKJV imported: '+(b?.verses||0).toLocaleString()+' verses. Lookups now work offline.');
 }catch(err){toast(err.message||'That file could not be imported.');}
});
document.addEventListener('click',async ev=>{
 const t=ev.target.closest('[data-action="nkjv-connect"],[data-action="nkjv-disconnect"]');if(!t)return;
 const status=$('#nkjvSetupStatus'),connect=t.dataset.action==='nkjv-connect';
 try{
  if(connect&&status)status.textContent='Checking the key with API.Bible…';
  const key=connect?$('#nkjvKey')?.value||'':'';if(connect&&$('#nkjvKey'))$('#nkjvKey').value='';
  nkjvState=await nkjvRequest(connect?'/api/bible/connect':'/api/bible/disconnect',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(connect?{key}:{})});
  paintNKJV();toast(connect?'NKJV connected. Look up any reference as usual.':'NKJV disconnected. The key was removed from this computer.');
 }catch(err){if(status){status.textContent=err.message;status.className='small-note status-error';}else toast(err.message);}
});
// Installed Bibles: read from the companion's data folder, so lookups need no internet. The list is read once when
// the Bible panel opens and polled only while an install is running.
let installedBibles=null,bibleInstallTimer=0;
const installedBible=tr=>companionReady()&&!!installedBibles?.find(b=>b.id===tr&&b.installed);
// Versions that can also be looked up online when the paired companion is not reachable.
const ONLINE_VERSIONS=new Set(['kjv','web','asv','bbe','darby','oeb-us','oycb','nkjv']);
async function refreshInstalledBibles(){
 if(!companionReady())return;
 try{installedBibles=(await nkjvRequest('/api/bibles')).bibles;}catch{installedBibles=null;}
 paintNKJV();
 clearTimeout(bibleInstallTimer);if(installedBibles?.some(b=>b.job?.state==='running'))bibleInstallTimer=setTimeout(refreshInstalledBibles,1000);
 $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
}
async function lookupInstalled(tr,query){
 const p=parseReference(query),params=new URLSearchParams({translation:tr,book:p.book.id,chapter:p.chapter,verse:p.verse??'',endChapter:p.endChapter,endVerse:p.endVerse??''});
 if(p.verses?.length)params.set('verses',p.verses.join(','));
 const data=await nkjvRequest('/api/bibles/passage?'+params);
 return {...data,reference:p.reference,text:data.verses.map(v=>v.text).join('\n'),translation_id:tr};
}
document.addEventListener('click',async ev=>{
 const t=ev.target.closest('[data-action="bible-install"],[data-action="bible-remove"]');if(!t)return;
 try{const install=t.dataset.action==='bible-install';installedBibles=(await nkjvRequest('/api/bibles/'+(install?'install':'remove'),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:t.dataset.bible})})).bibles;refreshInstalledBibles();}
 catch(err){toast(err.message);}
});
// Version and build of the local companion, shown in OBS & screens. A review copy (WORDLIGHT_PREVIEW=1) also says so
// in the header and window title.
async function showAppInfo(){
 try{appInfo=await (await bgFetch('/api/health',{cache:'no-store'},10000)).json();}catch{return;}
 const build=$('#appBuild');if(build)build.textContent='Wordlight '+appInfo.version+' · build '+appInfo.build+(appInfo.preview?' · preview copy':'');
 if(appInfo.preview){document.title=APP_NAME+' (preview)';const label=$('.logo span');if(label&&!/PREVIEW/.test(label.textContent))label.textContent+=' · PREVIEW';}
}
// Version selector: pinned versions first, then the other built-in ones; the current version if it is neither.
const BUILT_IN=[['kjv','King James Version (KJV)'],['web','World English Bible (WEB)'],['asv','American Standard Version (ASV)'],['bbe','Bible in Basic English (BBE)'],['darby','Darby Bible'],['oeb-us','Open English Bible (US)'],['oycb','Yorùbá · Open Yoruba Contemporary Bible (OYCB)'],['nkjv','New King James Version (NKJV)']];
let catalogCache=null,catalogShown=50,catalogQuery='';const usedVersions=new Map();
// The version being looked up: the key saved with the passage, or (older shows) the on-screen version label.
const currentKey=()=>draft.verseRange?.translation||draft.translation.toLowerCase();
function versionInfo(key){
 const pinned=readPinned(localStorage).find(p=>p.key===key),row=usedVersions.get(key)||catalogCache?.find(r=>r.key===key);
 if(row)return {label:row.label,name:row.name,credit:aoCredit(row)};
 if(pinned)return {label:pinned.label,name:pinned.name,credit:pinned.credit};
 // An AO version from a saved show: its label and credit are already in the show.
 return {label:draft.translation||key.slice(3),name:draft.translation||key.slice(3),credit:draft.scriptureAttribution||''};
}
function translationOptions(current){
 const pinned=readPinned(localStorage),pinnedKeys=new Set(pinned.map(p=>p.key));
 const opt=(key,text)=>'<option value="'+e(key)+'" '+(key===current?'selected':'')+'>'+e(text)+'</option>';
 const known=BUILT_IN.some(([k])=>k===current)||pinnedKeys.has(current);
 return '<optgroup label="Pinned">'+pinned.map(p=>opt(p.key,p.name+' ('+p.label+')')).join('')+'</optgroup>'+
  (current&&!known&&isLookupKey(current)?'<optgroup label="This passage">'+opt(current,versionInfo(current).name)+'</optgroup>':'')+
  '<optgroup label="Other versions">'+BUILT_IN.filter(([k])=>!pinnedKeys.has(k)).map(([k,t])=>opt(k,t)).join('')+'</optgroup>';
}
// quiet: the list is only brought in step here, and the caller does the lookup.
const quietChange=()=>new CustomEvent('change',{detail:{quiet:true}});
function setTranslationSelect(key){const s=$('#lookupTranslation');if(!s)return;s.innerHTML=translationOptions(key);s.value=key;s.dispatchEvent(quietChange());}
// Choosing another version loads the open passage in it, in the preview only. Each choice has its own number, so quick
// changes drop the ones still loading. versionFailed is a version that could not be loaded: the preview then still holds
// the old one, and nothing is sent in its place.
let versionLoadToken=0,versionLoad=null,versionFailed='',lookupError='',lookupProblem='',lookupFailures=0;
// The passage the newest lookup is for, and one a new version could not be loaded for. While either is what the operator
// is waiting for, another version is for that passage and not for the older one in the preview. stay: it is only another
// version of the passage in the preview, so the preview keeps its verse.
let lookupWant=null,failedWant=null;
function wantedLookup(){
 if(lookupBusy&&lookupWant?.id===lookupId)return lookupWant;
 return !songScratch&&versionFailed&&failedWant?.at===deckKey()&&failedWant.from===draft.reference?failedWant:null;
}
const referenceKey=text=>{try{return parseReference(text).reference.toLowerCase();}catch{return String(text||'').trim().toLowerCase();}};
// What is in the Bible box when it is not what the preview holds: typed and not looked up yet, or looked up and not found.
// Another version is then for that and not for the older passage in the preview. What the operator did last counts: a
// verse picked or sent after the typing sets the text aside (see pickedSlide), and typing again brings it back.
function waitingInBox(want=wantedLookup()){
 const box=$('#referenceLookup'),text=box?.dataset.waiting?box.value.trim():'';
 return text&&(songScratch&&!want||referenceKey(text)!==referenceKey(want?.ref||draft.reference))?text:'';
}
function setBoxAside(){const box=$('#referenceLookup');if(box?.dataset.waiting)box.dataset.waiting='';}
// Draws the Bible tab again with what was typed there, set aside or not, and the cursor where it was.
function keepingTyped(draw){
 const box=$('#referenceLookup'),typed=box&&'waiting' in box.dataset?{value:box.value,waiting:box.dataset.waiting,at:[box.selectionStart,box.selectionEnd]}:null;
 draw();const now=$('#referenceLookup');if(!typed||!now||now===box)return;
 now.value=typed.value;now.dataset.waiting=typed.waiting;
 if(document.activeElement===now){disarmSearchArrows(now);now.setSelectionRange(...typed.at);}
}
// Draws something that was asked for earlier and has only now arrived, while the operator may be typing the next thing.
// A search box keeps its text and the cursor. A box of the item that was open goes away with it, and the rest of what is
// typed there goes nowhere: outside a box a space is Next slide and B hides the screen.
const SHOW_BOXES=['referenceLookup','songQuery','captureLine','setlistText','dictionaryQuery'];
// What the boxes of the panel are for, as it was last drawn.
const panelFor=()=>library.activeShowId+'|'+activeShow(library).activeSceneId+'|'+(activeTextSlide()?.id||'');
let lostBoxAt=0,lostLine=false;
function drawArrival(draw){
 const box=document.activeElement,typing=!!box?.matches('textarea,input:not([type=checkbox],[type=radio],[type=range],[type=color])')&&!!box.closest('#panel'),search=typing&&SHOW_BOXES.includes(box.id);
 if(!typing||search||panelDrawnFor===panelFor()){
  const typed=search?{value:box.value,at:[box.selectionStart,box.selectionEnd]}:null;keepingTyped(()=>keepingFocus(draw));
  const now=document.activeElement;if(typed&&now!==box&&now?.id===box.id&&now.value!==typed.value){now.value=typed.value;now.setSelectionRange(...typed.at);}
 }else draw();
 if(typing&&document.activeElement!==box&&(!box.id||document.activeElement?.id!==box.id)){lostBoxAt=performance.now();lostLine=box.tagName==='INPUT';}
}
document.addEventListener('keydown',ev=>{
 if(!lostBoxAt)return;
 if(document.activeElement!==document.body||performance.now()-lostBoxAt>1000){lostBoxAt=0;return;}
 if(ev.ctrlKey||ev.altKey||ev.metaKey||ev.key.length>1&&!['Enter','Backspace','Delete','Home','End'].includes(ev.key)&&!ev.key.startsWith('Arrow'))return;
 // In a one-line box Shift+Enter is a send, and here it is the same one.
 if(ev.key==='Enter'&&ev.shiftKey&&lostLine){lostBoxAt=0;return;}
 lostBoxAt=performance.now();ev.preventDefault();ev.stopImmediatePropagation();toast('What you were typing in has closed. Click a box to go on typing.');
},true);
// Called when the operator picks or sends a slide.
function pickedSlide(id=draft.previewId){
 const verse=!songScratch&&deckFor(draft).find(s=>s.id===id)?.type==='passage';
 newChoice({keepVersion:verse,keepMark:songInPreview()===songState.highlightId});if(verse)setBoxAside();
}
function nextLookupIn(key){
 newChoice();
 const box=$('#referenceLookup'),text=box?.value.trim()||'';if(box)box.dataset.waiting='1';
 let name='“'+text+'”';try{name=parseReference(text).reference;}catch{}
 toast('Next lookup · '+name+' · '+versionName(key));
}
const hasPassage=()=>draft.includePassage!==false&&(draft.bibleVerses||[]).length>0;
// Whether the slide in the preview is scripture from the open item, not a song being looked at, a notice or a word study.
const previewsPassage=()=>!songScratch&&draft.includePassage!==false&&deckFor(draft).find(s=>s.id===draft.previewId)?.type==='passage';
const chosenVersion=()=>versionLoad?.key||$('#lookupTranslation')?.value||versionFailed||currentKey();
function versionName(key){return readPinned(localStorage).find(p=>p.key===key)?.label||BUILT_IN.find(([k])=>k===key)?.[1].match(/\(([^()]+)\)$/)?.[1]||(key.startsWith('ao:')?versionInfo(key).label:key.toUpperCase());}
// guess: the best match of a search by words when it is not a sure one. Its reference is in the box before its words are in
// the preview, so until then nothing pressed counts as having chosen it: it is only brought to the preview.
// guessChoice: the choice it was made for. After a newer one it still counts in the Bible box, but nowhere else.
let guess='',guessChoice=0;
const guessInBox=()=>!!guess&&$('#referenceLookup')?.value.trim()===guess;
function showGuess(newItem=false){if(!lookupBusy){lookupPassage(0,{newItem});guessChoice=choice;}toast(lookupWant?.newItem?STILL_ADDING:FINDING_PASSAGE);return false;}
function reloadVersion(key=$('#lookupTranslation')?.value||currentKey(),want=wantedLookup()){
 newChoice();if(guess&&want?.ref===guess)guessChoice=choice;
 const token=versionLoadToken,stay=!want||want.stay;
 if(stay&&(!hasPassage()||key===currentKey()))return false;
 const load={token,key,stay,problem:'',unread:!!guess&&want?.ref===guess},failed=stay?null:{ref:want.ref,newItem:want.newItem,from:draft.reference,at:deckKey()};
 load.done=lookupPassage(0,{reference:want?.ref||draft.reference,version:key,stay,newItem:want?.newItem}).then(ok=>{
  if(versionLoad===load)versionLoad=null;
  if(ok!==true&&ok!==false&&token===versionLoadToken){versionFailed=key;failedWant=failed;versionProblemText=load.problem=versionName(key)+' could not be loaded. '+lookupError;}
  return ok===true;
 });
 versionLoad=load;return true;
}
// Waits for the version being loaded. Empty when it is in the preview, otherwise why nothing may be sent: it could not be
// loaded, or something else was chosen meanwhile.
let versionProblemText='';
async function versionProblem(){
 const load=versionLoad,mine=choice;
 return await load.done&&mine===choice?'':load.problem||CHOSE_ELSE;
}
async function sendVersion(base){
 if(verseRun)return sendPreview(base);
 if(guessInBox()&&(guessChoice===choice||waitingInBox())&&!versionLoad)return showGuess();
 if(waitingInBox())return sendFound(lookupPassage(),base);
 // Pressed again while that same lookup is on its way: the first press sends it.
 if(!versionLoad&&lookupBusy&&lookupWant?.id===lookupId&&lookupWant.key===chosenVersion()){toast(FINDING_PASSAGE);return false;}
 if(!versionLoad&&hasPassage()&&chosenVersion()!==currentKey())reloadVersion();
 if(versionLoad)return sendPreview(base);
 if(versionFailed)return nothingSent(versionProblemText,base);
 if(lookupBusy){toast(FINDING_PASSAGE);return false;}
 // The verse in the preview goes, as with Alt+V. From a song or a notice it is the passage, from its first verse.
 if(previewsPassage()){dropSong();return sendPreview(base);}
 return hasPassage()?sendPassage(base):sendPreview(base);
}
// The audience's version is named when it is a different one, so nobody thinks the screen has changed.
function versionSaid(){
 const slide=live.slides[live.index],onScreen=slide?.type==='passage'&&!live.blank?slide.translation:'';
 return 'Preview · '+draft.translation+(onScreen&&onScreen!==draft.translation?' (Live stays '+onScreen+')':'');
}
// Returns false when there is nothing to change, so the key has put nothing in the preview, and 'box' when the version is
// for what is in the Bible box and not looked up yet: Enter or Shift+Enter there then looks it up in it. With a song in
// the preview, that is so for the open passage's own reference too.
function cycleVersion(dir){
 const box=$('#referenceLookup'),at=document.activeElement,want=wantedLookup();
 const text=box?.value.trim()||'',inBox=at===box,inList=at?.id==='lookupTranslation';
 const typedNew=!!text&&(inBox||inList)&&!!(songScratch&&!want||(inBox?referenceKey(text)!==referenceKey(want?.ref||draft.reference):waitingInBox(want)));
 if(!typedNew&&(!want||want.stay)&&(songScratch||!hasPassage())){toast('Open a Bible passage first. This key then changes its version in the preview.');return false;}
 // Bibles on this computer come first and side by side, the pinned ones last of them, so without internet the key goes
 // from one that works to the next (KJV, then Yoruba). Pinned versions that need the internet follow.
 const pinned=readPinned(localStorage).map(p=>p.key),here=(installedBibles||[]).filter(b=>b.installed).map(b=>b.id),now=chosenVersion();
 const keys=[...new Set([...here.filter(k=>!pinned.includes(k)),...pinned.filter(k=>here.includes(k)),...pinned,now])];
 if(keys.length<2){toast('There is no other Bible version pinned or installed.');return false;}
 const next=keys[(keys.indexOf(now)+dir+keys.length)%keys.length],select=$('#lookupTranslation');
 if(select){if([...select.options].some(o=>o.value===next)){select.value=next;select.dispatchEvent(quietChange());}else setTranslationSelect(next);}
 if(typedNew){nextLookupIn(next);return 'box';}
 setBoxAside();if(!reloadVersion(next,want))toast(versionSaid());
 return true;
}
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
function paintVersions(){
 const list=$('#versionsList');if(!list)return;
 const rows=filterRows(catalogCache||[],catalogQuery),pinned=new Set(readPinned(localStorage).map(p=>p.key));
 list.innerHTML=rows.slice(0,catalogShown).map(r=>'<div class="version-row"><div><strong>'+e(r.name)+'</strong><span class="small-note">'+e(r.label)+' · '+e(r.language)+' · '+e(coverage(r))+' · '+(r.publicDomain?'public domain':r.licenseUrl?'<a href="'+e(r.licenseUrl)+'" target="_blank" rel="noopener">licence</a>':'licence not stated')+'</span></div><button class="button" data-action="version-use" data-key="'+e(r.key)+'">Use</button><button class="button" data-action="version-pin" data-key="'+e(r.key)+'">'+(pinned.has(r.key)?'Unpin':'Pin')+'</button></div>').join('')+
  (rows.length>catalogShown?button('Show more ('+(rows.length-catalogShown)+' more)','versions-more'):'');
 $('#versionsCount').textContent=rows.length+' of '+(catalogCache||[]).length+' versions';
}
async function openVersions(){
 const d=$('#versionsDialog');catalogShown=50;
 d.innerHTML=dialogHead('More Bible versions','versionsTitle','versions-close')+'<p class="small-note">Open translations listed by bible.helloao.org, looked up online one chapter at a time. Pin the ones you use to keep them at the top of the Bible panel.</p>'+input('versionsSearch',catalogQuery,'placeholder="Search by name, language or abbreviation" autocomplete="off" aria-label="Search versions"')+'<p id="versionsCount" class="small-note" aria-live="polite">Loading the version list…</p><div id="versionsList" class="versions-list"></div>';
 if(!d.open)d.showModal();
 $('#versionsSearch').addEventListener('input',ev=>{catalogQuery=ev.target.value;catalogShown=50;paintVersions();});
 try{await loadCatalog();paintVersions();}catch(err){$('#versionsCount').textContent=(err.message||'The version list could not be loaded.')+' Check the internet connection.';}
}
document.addEventListener('click',ev=>{
 const t=ev.target.closest('[data-action="versions-open"],[data-action="versions-close"],[data-action="versions-more"],[data-action="version-use"],[data-action="version-pin"]');if(!t)return;
 const action=t.dataset.action;
 if(action==='versions-open'){openVersions();return;}
 if(action==='versions-close'){$('#versionsDialog').close();return;}
 if(action==='versions-more'){catalogShown+=50;paintVersions();return;}
 const row=(catalogCache||[]).find(r=>r.key===t.dataset.key);if(!row)return;
 usedVersions.set(row.key,row);
 if(action==='version-pin'){
  const list=readPinned(localStorage),i=list.findIndex(p=>p.key===row.key);
  if(i>=0)list.splice(i,1);else list.push({key:row.key,label:row.label,name:row.name,credit:aoCredit(row)});
  savePinned(localStorage,list);if(isLocal)changeSettings({pinnedVersions:list});paintVersions();const s=$('#lookupTranslation');if(s)setTranslationSelect(s.value);return;
 }
 const want=wantedLookup(),waiting=waitingInBox(want);
 // The cursor goes to the box when the version is for what is typed there, so Enter or Shift+Enter looks that up.
 if(waiting)closeThen($('#versionsDialog'),()=>focusSearch('referenceLookup'));else $('#versionsDialog').close();
 setTranslationSelect(row.key);
 if(waiting)nextLookupIn(row.key);else if(reloadVersion(undefined,want))previewAsked='version';else toast(row.name+' selected. Look up a reference.');
});
async function getBibleData(path){
 const ao=path.match(/^\/ao\/([A-Za-z0-9_-]{2,40})\/([A-Z0-9]{3})\/(\d+)$/);
 if(ao){
  const key='wordlight-bible-v2-'+path;let raw=load(key);
  if(!raw){
   const response=await fetch('https://bible.helloao.org/api/'+ao[1]+'/'+ao[2]+'/'+ao[3]+'.simple.json',{signal:AbortSignal.timeout(12000)});
   if(response.status===404)return {verses:aoChapter(null,ao[2],Number(ao[3]))};
   if(!response.ok)throw new Error(response.status===429?'Bible lookup is busy. Wait a moment and try again.':'Could not load the passage. Check your connection.');
   raw=await readLimitedJSON(response,2e6,'The chapter');try{localStorage.setItem(key,JSON.stringify(raw));}catch{}
  }
  return {verses:aoChapter(raw,ao[2],Number(ao[3]))};
 }
 const local=path.match(/^\/local\/([a-z-]+)\/([A-Z0-9]{3})\/(\d+)$/);
 if(local)return nkjvRequest('/api/bibles/passage?'+new URLSearchParams({translation:local[1],book:local[2],chapter:local[3]}));
 const nkjv=path.match(/^\/nkjv\/([A-Z0-9]{3})\/(\d+)$/);
 if(nkjv)return nkjvChapter(nkjv[1],nkjv[2]);
 const key='wordlight-bible-v2-'+path;const cached=load(key);if(cached)return cached;
 const yor=path.match(/^\/yoruba\/([A-Z0-9]{3})\/(\d+)$/);
 const url=yor?'https://bible.helloao.org/api/yor_bib/'+yor[1]+'/'+yor[2]+'.simple.json':'https://bible-api.com'+path;
 const response=await fetch(url,{signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw new Error(response.status===429?'Bible lookup is busy. Wait a moment and try again.':'Could not load the passage. Check your reference and connection.');
 const data=await readLimitedJSON(response,2e6,'The passage');if(data.error)throw new Error(data.error);
 try{localStorage.setItem(key,JSON.stringify(data));}catch{}return data;
}
// Previous/Next verse: each click moves one verse and the verse goes to the screen once it has loaded. Clicks made
// while a verse is loading add up and only the final verse is sent (the latest intent wins). If a step fails, or the
// show or item changes meanwhile, nothing is sent and the screen keeps its slide. Choosing another slide, editing the
// passage or starting a manual lookup also cancels the steps: each step checks that the preview is still the one it set.
// underLive: from the pair under LIVE, which is about the verse on screen.
// at: the number of the screen at the newest press. Wordlight refuses the verse if anyone else has changed the screen since then.
async function stepVerse(delta,underLive=false){
 if(verseRun){verseRun.steps+=delta;verseRun.pressed=performance.now();verseRun.at=live.updated;return;}
 // Which passage to step through is not known while another one is on its way.
 if((lookupBusy||wordSearch)&&!versionLoad?.stay){toast(FINDING_PASSAGE);return;}
 // Another version still loading for this passage is waited for: the next verse is then in that one.
 const version=versionLoad?.stay?versionLoad:null;
 let note=songWaits()?'The song was not sent.':'';newChoice({keepVersion:true});setBoxAside();leaveSong();
 // over: what the last step put on screen, false if it was refused, or true if none was sent.
 let over,last=true;const ahead=moving?moving.then(done=>done===undefined||done,()=>false):goingUp?.done,run=verseRun={steps:delta,pressed:performance.now(),at:live.updated,over:new Promise(done=>{over=done;})};renderVerseNavigation();
 const start=activeShow(library),showId=start.id,sceneId=start.activeSceneId;let screenBase=screenNow();
 // due: a step was asked for and has not been sent.
 let ok=true,due=true,expected=null,base=screenBase;
 const same=()=>{const s=activeShow(library);return s.id===showId&&s.activeSceneId===sceneId&&verseRun===run&&(!expected||(draft.previewId===expected.preview&&draft.reference===expected.reference));};
 try{
  // Sent just before this press: the step goes on from the screen that makes.
  if(ahead){
   const sent=await ahead;await hideBefore(run.pressed);
   // Nothing came of it, or a Hide came after it: then the step is from the screen it was pressed on, if that is still there.
   if(sent===true?!stillOurs(screenBase):!stands(sent)){due=last=false;if(sent&&verseRun===run)toast(SCREEN_CHANGED);return;}
   // The place in the order stays that of the press: a card pressed since is newer.
   screenBase=base={...screenNow(),turn:screenBase.turn,pressed:run.pressed};
   if(underLive&&verseRun===run&&!liveVerseIsHere()){const steps=run.steps;run.steps=0;due=false;if(!verseIsLive())toast(VERSE_NOT_SENT);else{if(note)toast(note);moveLive(steps,false,true,run.pressed,run.at);}return;}
  }
  if(showing){
   const ours=await afterShow(run.pressed);if(verseRun!==run||!ours){due=last=false;if(verseRun===run)toast(SCREEN_CHANGED);return;}
   screenBase=base={...screenNow(),turn:screenBase.turn,pressed:run.pressed};
  }
  // These buttons send, so they step from the verse on screen when it is from this item: after the arrows or a clicker
  // moved the screen on, Next verse still gives the next one, never the one already showing.
  const onScreen=live.slides[live.index];if(same()&&onScreen&&deckFor(draft).some(s=>s.id===onScreen.id&&s.text===onScreen.text))draft.previewId=onScreen.id;
  if(version&&!await version.done){ok=false;if(verseRun===run){verseRun=null;due=false;nothingSent(version.problem||CHOSE_ELSE,screenBase);}}
  while(ok&&run.steps){
   // Pressed again after a Show, while the verse before was going up.
   if(showing&&run.pressed>=showing.at){
    const ours=await afterShow(run.pressed);if(!same())break;
    if(!ours){run.steps=0;due=last=false;toast(SCREEN_CHANGED);break;}
    base={...screenNow(),turn:base.turn,pressed:run.pressed};
   }
   const step=Math.sign(run.steps);run.steps-=step;
   if(!same())break;
   run.looking=true;const found=await lookupPassage(step,{quiet:true});run.looking=false;if(!found)break;
   expected={preview:draft.previewId,reference:draft.reference};
   if(run.steps)continue;
   if(!same())break;
   const slide=deckFor(draft).find(s=>s.id===draft.previewId);
   // Sent from the screen as it stood when the step began: if the phone or another tab changed it, the verse stays in
   // preview. A press made while this one is being sent goes on from it.
   const asSeen=next=>({...next,blank:!run.show&&live.blank,blankBlack:!!(!run.show&&live.blank&&live.blankBlack)}),put=from=>sendScreen(asSeen(currentSnapshot()),{...from,pressed:run.pressed,asked:run.at},{label:formatRef(slide?.reference||'Verse'),note,shows:()=>run.show},asSeen);
   const show=run.show,sending=put(base);let mine=turn,sent=await sending;note='';
   // Shift+Enter while it was going up behind a hidden screen: it is shown now.
   if(run.show&&!show&&!run.steps&&stillUp(sent)&&live.blank&&same()){const shown=put({...screenNow(),turn:mine});mine=turn;sent=await shown;}
   last=sent;ok=!!sent;base={...screenNow(),turn:mine,pressed:run.pressed};due=!ok||!!run.steps;
   if(sent&&!stands(sent)){if(run.steps&&verseRun===run)toast(SCREEN_CHANGED);due=false;break;}
  }
 }finally{over(last);if(verseRun===run)verseRun=null;else if(due)sayDropped(false,base);renderVerseNavigation();}
}
// The second version chosen in Settings: the same verses, shown under each verse slide. A slow or failed second version
// never holds up the verse: after 2 s, or on any error, the verse goes ahead alone and the operator is told why.
async function lookupBibleApi(tr,query){
 const p=parseReference(query);
 const fetchRef=p.verses?p.book.english+' '+p.chapter+':'+p.verse+(p.endVerse>p.verse?'-'+p.endVerse:''):p.reference;
 const data=await getBibleData('/'+encodeURIComponent(fetchRef)+'?translation='+tr+'&single_chapter_book_matching=indifferent');
 if(p.verses&&Array.isArray(data?.verses)){
  const verses=filterSelectedVerses(data.verses,p,tr.toUpperCase());
  return {...data,reference:p.reference,verses,text:verses.map(v=>v.text).join('\n')};
 }
 return data;
}
async function lookupVersion(tr,reference){
 if(installedBible(tr))return lookupInstalled(tr,reference);
 if(tr==='oycb')return lookupYoruba(reference,getBibleData);
 if(tr==='nkjv')return lookupNKJV(reference);
 return lookupBibleApi(tr,reference);
}
async function secondVersionOf(data,primary){
 const key=isLocal?settings().secondVersion:'',reference=versesReference(data.verses);
 if(!key||key===primary||!reference)return {};
 try{
  const found=await Promise.race([lookupVersion(key,reference),new Promise((_,reject)=>setTimeout(()=>reject(new Error('slow')),2000))]);
  if(!Array.isArray(found?.verses)||!found.verses.length)throw new Error('empty');
  return {second:{...found,translation:key}};
 }catch{return {problem:key.toUpperCase()+' could not be loaded, so the verse is shown without it.'};}
}
function secondVersionOptions(){
 const chosen=settings().secondVersion;
 return '<option value="">None</option>'+BUILT_IN.map(([key,name])=>'<option value="'+key+'" '+(key===chosen?'selected':'')+'>'+e(name)+'</option>').join('');
}
// After the second version changes (here or on the phone), the passage in the preview gets it at once. The screen keeps
// what it shows until the next send.
async function refreshSecondVersion(){
 const target=draft,verses=target.bibleVerses||[];if(!verses.length)return;
 const {second,problem}=await secondVersionOf({verses},target.verseRange?.translation||target.translation.toLowerCase());
 if(target!==draft||target.bibleVerses!==verses)return;
 applySecondVersion(target,second);remember();renderPreview();renderDeck();
 toast(problem||(second?'The preview now shows '+target.secondTranslation+' under each verse. Send to screen when ready.':'The second version is off. The screen changes at the next send.'));
}
async function lookupPassage(delta=0,options={}){
 // Anything looked up by hand takes the place of whatever is still loading. A version has done so already (reloadVersion),
 // and the best match of a search by words is part of that search.
 if(!options.quiet&&!options.version&&!options.match)newChoice();
 if(lookupBusy&&options.quiet)return false;
 const selected=deckFor(draft).find(s=>s.id===draft.previewId);
 const deck=deckFor(draft),step=delta&&selected?verseStep(deck,deck.indexOf(selected),delta):null;
 if(step?.next){draft.previewId=step.next.id;remember();keepingTyped(()=>keepingFocus(render));if(!options.quiet)toast(step.next.reference+' selected in preview.');return true;}
 const query=options.reference||$('#referenceLookup')?.value.trim()||draft.reference;
 const tr=delta?(draft.verseRange?.translation||draft.translation.toLowerCase()):(options.version||options.key||$('#lookupTranslation')?.value||currentKey());
 lookupError='';
 if(!query&&!delta)return toast('Enter a reference first.');
 if(!isLookupKey(tr))return toast('Choose a lookup translation in the Bible tab.');
 let normalized=query;
 if(!delta){
  try{normalized=parseReference(query).reference;if(!options.fromResult&&!options.version&&verseSearch){verseSearch=null;paintVerseResults();}}
  catch(err){if(looksLikeWords(query))return searchVerses(query);const vr=$('#verseResults');if(vr)vr.innerHTML='<p class="small-note status-error lookup-error" role="alert">'+e(err.message)+'</p>';const el=$('#lookupStatus');if(el&&!vr){el.textContent=err.message;el.className='small-note status-error';}return vr?undefined:toast(err.message);}
  // A new version of the same passage leaves the box alone: the next reference may be half typed there.
  const field=$('#referenceLookup');if(field&&!options.version){field.value=normalized;field.dataset.waiting='1';}
 }
 const request=++lookupId,showId=library.activeShowId,sceneId=activeShow(library).activeSceneId,oldText=draft.passage,oldReference=draft.reference,from=previewKey();
 // Something else came into the preview meanwhile, so this is no longer wanted. Another verse of the same passage is fine
 // when only the version changes.
 const movedOn=()=>previewKey()!==from&&!(options.stay&&previewsPassage());
 lookupWant=delta?null:{id:request,ref:normalized,key:tr,stay:!!options.stay,newItem:!!options.newItem};
 lookupBusy=true;renderVerseNavigation();const status=$('#lookupStatus');if(status)status.textContent='Finding your passage…';
 {const old=$('#verseResults .lookup-error');if(old)old.remove();}
 try{
  const path='/'+encodeURIComponent(delta?draft.reference:normalized)+'?translation='+tr+'&single_chapter_book_matching=indifferent';
  // The installed list may still be loading just after a reload; a verse must not go online for that reason.
  if(isLocal&&!installedBibles)await refreshInstalledBibles();
  const online=ONLINE_VERSIONS.has(tr),offline=installedBible(tr)&&(isLocal||companion.state==='connected'||!online);
  let fellBack=false;const orOnline=(local,remote)=>local().catch(err=>{if(isLocal||!err.offline||!online)throw err;fellBack=true;return remote();});
  const lookupOnline=()=>tr==='oycb'?lookupYoruba(delta?draft.reference:normalized,getBibleData):tr==='nkjv'?lookupNKJV(delta?draft.reference:normalized):tr.startsWith('ao:')?lookupAO(tr,delta?draft.reference:normalized,getBibleData):lookupBibleApi(tr,delta?draft.reference:normalized);
  const lookup=()=>offline?orOnline(()=>lookupInstalled(tr,delta?draft.reference:normalized),lookupOnline):lookupOnline();
  const adjacentOnline=()=>tr.startsWith('ao:')?adjacentByChapter(range,delta,getBibleData,'/ao/'+tr.slice(3)):adjacentVerse(range,delta,getBibleData);
  const range=delta?(step?{translation:tr,start:step.from.versePoint,end:step.from.versePoint}:(draft.verseRange||rangeFromResponse(await lookup(),tr))):null;
  const data=delta?await (offline?orOnline(()=>adjacentByChapter(range,delta,getBibleData,'/local/'+tr),adjacentOnline):adjacentOnline()):await lookup();
  if(request!==lookupId||showId!==library.activeShowId||sceneId!==activeShow(library).activeSceneId)return false;
  if(movedOn())return false;
  if(draft.passage!==oldText||draft.reference!==oldReference){toast('Your passage changed during lookup. Try again when ready.');return;}
  if(!data){toast(delta<0?'You are at the first verse in this translation.':'You are at the last verse in this translation.');return;}
  if(typeof data.text!=='string'||!data.text.trim())throw new Error('No passage found.');
  // Only single verses or ranges (verse slides) can carry a second version. The checks above run again after the wait.
  const {second,problem:secondProblem}=Array.isArray(data.verses)&&data.verses.length?await secondVersionOf(data,tr):{};
  if(request!==lookupId||showId!==library.activeShowId||sceneId!==activeShow(library).activeSceneId)return false;
  if(movedOn())return false;
  if(draft.passage!==oldText||draft.reference!==oldReference){toast('Your passage changed during lookup. Try again when ready.');return;}
  if(second)data.second=second;
  const reference=data.reference||normalized;
  // AO versions: the short label goes on screen with the version's licence line; the key stays in the verse range.
  if(data&&tr.startsWith('ao:')){const v=versionInfo(tr);Object.assign(data,{label:v.label,attribution:v.credit,source:{provider:'AO Bible API',bibleId:tr.slice(3),fetchedAt:Date.now()}});}
  // The passage goes into the open item and replaces the passage there, so repeated sermon lookups never fill the list.
  // From a Song item it goes where slides last went (see itemForSlides). Add passage as new item always makes one. The
  // screen is unchanged either way.
  {const show=activeShow(library);
   clearSongScratch();
   if(options.newItem&&!isEmptyDraft(draft)){
    draft=addContent(show,reference,d=>applyBiblePassage(d,{...data,reference},tr),{reuseEmpty:false});forgetItemEdits();
   }else{
    openItemForSlides('Scripture');
    const scene=activeScene(show),prevRef=draft.reference,prevText=draft.passage;
    if(prevRef&&prevText.trim()&&prevRef!==reference)recordBibleHistory(draft,captureBibleSnapshot(draft));
    if(autoName(scene.name)||scene.name===prevRef)renameScene(show,scene.id,reference);
    const showing=draft.previewId;placePassageLast(draft);applyBiblePassage(draft,{...data,reference},tr);
    // In another version the preview stays on the same verse. From a notice or a song it goes to the passage.
    if(options.stay&&deckFor(draft).find(s=>s.id===showing)?.type==='passage')draft.previewId=showing;
   }
   summaryCache=new WeakMap();lastSlidesItem.set(show.id,show.activeSceneId);}
  rememberRecent(localStorage,reference,tr);
  // The next reference may have been typed while this one loaded. It stays in the box, with the cursor where it was.
  const box=$('#referenceLookup'),arrived=box&&!delta&&referenceKey(box.value)===referenceKey(normalized);
  if(arrived)delete box.dataset.waiting;
  const keepVerseList=tab==='passage'&&!!$('#verseResults')&&!!(options.version||options.fromResult&&$('#verseResults').querySelector('[data-action=verse-result]'));
  guess='';remember();drawArrival(()=>render({panel:!keepVerseList}));
  if(keepVerseList){
   $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
   const pt=$('#passageText'),rl=$('#referenceLabel'),vl=$('#versionLabel');
   if(pt)pt.value=draft.passage;if(rl)rl.value=draft.reference;if(vl)vl.value=draft.translation;
   updateStats();renderVerseNavigation();
   const bh=$('#bibleHistory'),vr=$('#verseResults');
   if(bh)bh.outerHTML=bibleHistoryMarkup();else if(vr&&draft.bibleHistory?.length)vr.insertAdjacentHTML('afterend',bibleHistoryMarkup());
  }
  if(fellBack)toast('The companion is not reachable, so '+tr.toUpperCase()+' was looked up online.');else if(secondProblem)toast(secondProblem);else if(options.version)toast(versionSaid());else if(!options.quiet)toast(reference+' loaded in preview. Send to screen when ready.');
  return true;
 }catch(err){if(request===lookupId&&showId===library.activeShowId){lookupError=err.message;const el=$('#lookupStatus');if(el){el.textContent=err.message;el.className='small-note status-error';offerInstalledBibles(el,tr);}lookupFailures++;toast(lookupProblem=options.version?versionName(tr)+' could not be loaded, so the preview stays '+draft.translation+'. '+err.message:err.message);}}
 finally{if(request===lookupId){lookupBusy=false;renderVerseNavigation();const el=$('#lookupStatus');if(el?.textContent==='Finding your passage…')el.textContent='';}}
}
// Finding a verse by its words ("for God so loved"), in the Bibles installed on the companion. The best match loads in
// the preview in the version chosen for lookups; the screen does not change. Returns true only when that best match is
// the one verse with the typed words exactly, so Shift+Enter sends a sure match straight away and stops at the preview
// for a guess or for a short quote found word for word in several verses ("fear not"). False only when it was dropped.
let verseSearch=null,verseSearchId=0,lastVerseClick=null;
// The result a click or Enter is loading, so a double-click or Shift+Enter on that same one waits for it.
let verseLoading=null;
function openVerseResult(index){
 guess='';const marked=verseMark===index;
 const load={hit:verseSearch?.results[index]};load.done=loadVerseResult(index);load.choice=choice;verseLoading=load;if(marked)markVerse(index,false);
 const over=()=>{if(verseLoading===load)verseLoading=null;};load.done.then(over,over);return load.done;
}
// verseMark: the result the up and down arrows are on, while the cursor stays in the Bible box. -1 is none.
let verseMark=-1,verseMarkFor=null;
const verseRows=()=>[...document.querySelectorAll('#verseResults [data-action=verse-result]')];
function markVerse(index,scroll=true){
 const rows=verseRows(),field=$('#referenceLookup');verseMark=rows[index]?index:-1;verseMarkFor=verseSearch;
 rows.forEach((row,i)=>{row.id='verse-opt-'+i;row.classList.toggle('kb-active',i===verseMark);});
 if(verseMark<0){if(/^verse-opt-/.test(field?.getAttribute('aria-activedescendant')||''))field.removeAttribute('aria-activedescendant');return;}
 field?.setAttribute('aria-activedescendant','verse-opt-'+verseMark);if(scroll)rows[verseMark].scrollIntoView({block:'nearest'});
}
function paintVerseResults(){const el=$('#verseResults');if(!el)return;el.innerHTML=verseResultsMarkup(verseSearch,draft.reference);markVerse(verseMarkFor===verseSearch?verseMark:-1,false);}
function syncVerseResultsSelection(){
 const el=$('#verseResults');if(!el||!verseSearch?.results)return;
 el.querySelectorAll('[data-action=verse-result]').forEach(btn=>{
  const hit=verseSearch.results[Number(btn.dataset.resultIndex)];
  btn.classList.toggle('active',!!hit&&hit.reference===draft.reference);
 });
}
async function searchVerses(query){
 const request=++verseSearchId,key=$('#lookupTranslation')?.value,from=previewKey(),current=()=>request===verseSearchId;
 if(!companionReady()){verseSearch={query,results:[],searched:[],error:'Finding a verse by its words needs the Wordlight companion with an installed Bible. Type the reference instead.'};paintVerseResults();return;}
 verseSearch={query,results:[],searched:[],busy:true};wordSearch=request;paintVerseResults();
 let data;
 try{data=await nkjvRequest('/api/bibles/search?'+new URLSearchParams({q:query}));}
 catch(err){if(!current())return false;wordSearch=0;verseSearch={query,results:[],searched:[],error:err.message||'The verse search did not work.'};paintVerseResults();return;}
 if(!current())return false;
 if(previewKey()!==from){newChoice();return false;}
 verseSearch={query,results:data.results||[],searched:data.searched||[]};
 if(!verseSearch.searched.length)verseSearch.error='No Bible is installed on this computer yet. Install KJV or another version below, then search again.';
 paintVerseResults();
 const top=verseSearch.results[0];if(!top){wordSearch=0;return;}
 const exactCount=verseSearch.results.filter(r=>r.exact).length;guess=top.exact&&exactCount===1?'':top.reference;guessChoice=choice;
 const found=await loadVerseResult(0,{match:true,key});if(!current())return false;
 wordSearch=0;
 if(found&&!top.exact)toast(top.reference+' is the closest match. Check it in the preview before sending.');
 else if(found&&exactCount>1)toast(exactCount+' verses have these exact words. Pick the right one in the list.');
 return found&&top.exact&&exactCount===1||(found===false?false:undefined);
}
async function loadVerseResult(index,options={}){
 const hit=verseSearch?.results[index];if(!hit)return false;
 const field=$('#referenceLookup');if(field)field.value=hit.reference;
 const found=await lookupPassage(0,{reference:hit.reference,fromResult:true,...options});
 if($('#verseResults')?.querySelector('[data-action=verse-result]'))syncVerseResultsSelection();else paintVerseResults();
 return found;
}
// Sends the passage from its first verse, whatever else is in the same item.
async function sendPassage(base){
 newChoice();clearSongScratch();const first=deckFor(draft).find(s=>s.type==='passage');if(!first){toast('There is no passage to send.');return false;}
 if(draft.previewId!==first.id){draft.previewId=first.id;remember();}
 renderPreview();renderDeck();return !!(await sendScreen(currentSnapshot(first.id),base,sendInfo(draft,first.id)));
}
const ROW_GONE='That choice is no longer in the list, so nothing was sent. Pick it again.';
// Each of these sends exactly the row it is given, loaded first if the preview holds something else.
async function sendVerseResult(index,base=screenNow()){
 const hit=verseSearch?.results[index];if(!hit){toast(ROW_GONE);return false;}
 // Another row, or one something newer was chosen after, is looked up at once: that drops what is still loading.
 const loading=verseLoading?.hit===hit&&verseLoading.choice===choice?verseLoading.done:draft.reference!==hit.reference||chosenVersion()!==currentKey()?openVerseResult(index):null;
 // The row sent keeps its mark, and so does one marked while it was loading.
 const before=verseMark;
 if(loading){const found=await waitOnce(base,()=>loading);if(found===null)return false;if(found!==true){sayDropped(found,base);return false;}}
 const mark=verseMark===index||verseMark!==before?verseMark:-1,sent=sendPassage(base);if(mark>=0)markVerse(mark,false);
 return sent;
}
function openHistory(index){
 const entry=(draft.bibleHistory||[])[index];if(!entry)return false;
 newChoice();setBoxAside();
 if(bibleHistoryKey(draft)!==bibleHistoryKey(entry)||songScratch)keepingFocus(()=>restoreBibleHistory(index));
 return true;
}
async function sendHistory(index,base=screenNow()){if(!openHistory(index)){toast(ROW_GONE);return false;}return sendPassage(base);}
async function sendItem(id,base=screenNow()){
 const item=activeShow(library).scenes.find(s=>s.id===id);if(!item){toast(ROW_GONE);return false;}
 keepingFocus(()=>changeScene(id,{quiet:true}));
 const first=deckFor(draft)[0];if(!first){toast(item.name+' has no slides to send.');return false;}
 return sendSlideToScreen(first.id,base,true);
}
// Shift+Enter on a row sends that row. Anywhere else it sends what is in the preview.
async function sendFocused(target,base=screenNow()){
 const at=selector=>target?.closest?.(selector)||null;let row;
 if(previewAsked){
  const asked=previewAsked;
  // Nothing is sent yet, so the next press is still about the verse on its way and not about the row under the cursor.
  if(asked==='lookup'&&lookupBusy){toast(FINDING_PASSAGE);return false;}
  if(asked==='version'&&versionLoad){const mine=choice,sent=await sendPreview(base);if(mine===choice&&!versionLoad)previewAsked=false;return sent;}
  if(asked==='song'){
   // Read is false for a song marked Check first whose words are not in view yet: this press only waits for them.
   const mine=choice,edits=songState.edits,song=quickSong,read=song.ready||!guarded(song.hit),opened=await waitOnce(base,()=>songState.peeking.then(ok=>ok!==false,()=>false),song.hit);
   if(opened===null)return false;
   if(previewAsked==='song'&&quickSong===song&&(read||!opened))previewAsked=false;
   if(!opened)return nothingSent(mine!==choice?CHOSE_ELSE:songState.edits!==edits?TYPED_ON:song.hit.name+' did not open.',base);
   if(!read){toast(CHECK_FIRST);return false;}
   return sendPreview(base);
  }
  previewAsked=false;
  // A version or a heard verse that could not be loaded: the first press says so instead of sending something older.
  if(asked==='version'&&versionFailed&&!versionLoad)return nothingSent(versionProblemText,base);
  if(asked==='lookup'&&heardFailed){toast('Nothing was sent: '+heardFailed+' could not be loaded. '+lookupError);return false;}
  return sendPreview(base);
 }
 if(at('#lookupTranslation'))return sendVersion(base);
 if(row=at('[data-action=verse-result]'))return sendVerseResult(Number(row.dataset.resultIndex),base);
 if(row=at('[data-action=bible-history-open]'))return sendHistory(Number(row.dataset.historyIndex),base);
 if(row=at('[data-listen=pick]'))return sendReference(row.dataset.reference,base);
 if(row=at('[data-action=live-deck-jump]')){await jumpToLiveCard(row);return false;}
 if(row=at('[data-action=song-live-jump]')){await handleSongAction('song-live-jump',row);return false;}
 if(row=at('[data-slide]'))return sendSlideToScreen(row.dataset.slide,base);
 if(row=at('[data-action=item-open]'))return sendItem(row.dataset.item,base);
 if(row=at('[data-action=song-jump-position],[data-action=song-preview]')){
  const entryId=row.dataset.songEntry;if(entryId)clearSongScratch();
  const slide=deckFor(previewDraft()).find(x=>entryId?x.song?.entryId===entryId:x.song?.position===Number(row.dataset.position));
  if(!slide){toast(ROW_GONE);return false;}
  return sendSlideToScreen(slide.id,base);
 }
 if(row=at('.song-hit')){
  const hit=songState.items[Number(row.querySelector('[data-song-index]')?.dataset.songIndex)],id=row.dataset.songId||row.querySelector('[data-song-id]')?.dataset.songId;
  if(!hit||id&&hit.id!==id){toast(ROW_GONE);return false;}
  return sendSong(hit,{section:at('[data-action=song-peek-section]')?.dataset.section||''},base);
 }
 return sendPreview(base);
}
// An online version can fail mid-service. Another version is never used on its own; the operator gets one click to choose it.
function offerInstalledBibles(el,tr){
 if(installedBible(tr))return;
 for(const b of (installedBibles||[]).filter(x=>x.installed).slice(0,3)){const use=document.createElement('button');use.className='button';use.dataset.action='lookup-with';use.dataset.version=b.id;use.textContent='Use '+b.abbreviation;el.append(' ',use);}
}
function adaptedCredit(credit){return !credit.includes('CC BY-SA')||credit.startsWith('Adapted')?credit:'Adapted Yoruba text. Original work © 2009, 2017 Biblica, Inc., available at open.bible. Changes by the presenter · CC BY-SA 4.0';}
function stripHTML(html){return new DOMParser().parseFromString(String(html), 'text/html').body.textContent.trim();}
async function searchDictionary(){
 const query=$('#dictionaryQuery')?.value.trim();if(!query)return;
 const request=++wordLookupId;$('#dictionaryButton').disabled=true;$('#dictionaryResults').innerHTML='<p class="result-status">Searching the dictionary…</p>';
 try{
  const ck='wordlight-dictionary-'+query.toLowerCase();let results=load(ck);
  if(!results){const r=await fetch('https://bolls.life/dictionary-definition/BDBT/'+encodeURIComponent(query)+'/',{signal:AbortSignal.timeout(12000)});if(!r.ok)throw new Error();results=await readLimitedJSON(r,2e6,'The dictionary entry');if(!Array.isArray(results))throw new Error();try{localStorage.setItem(ck,JSON.stringify(results.slice(0,25)));}catch{}}
  if(request!==wordLookupId||!$('#dictionaryResults'))return;dictionary=results.slice(0,25);
  $('#dictionaryResults').innerHTML=dictionary.length?'<p class="small-note">Choose an entry after checking it against your passage. Definitions can include several different senses.</p>'+dictionary.map((r,i)=>'<div class="dictionary-result"><strong>'+e(r.lexeme||r.topic)+'</strong> <span>'+e(r.topic)+'</span><div>'+e(r.transliteration||'')+'</div><p>'+e(stripHTML(r.definition||''))+'</p>'+button('Use original word','use-entry-'+i,'plus')+'</div>').join(''):'<p class="result-status">No entries found. Try a Strong’s number such as G3056, or write your own study notes.</p>';
 }catch{if($('#dictionaryResults'))$('#dictionaryResults').innerHTML='<p class="result-status status-error">The dictionary couldn’t be reached. You can still enter the original word and your notes above.</p><a class="inline-link" target="_blank" rel="noopener" href="https://www.blueletterbible.org/search/search.cfm?Criteria='+encodeURIComponent(query)+'&t=KJV">Check Blue Letter Bible ↗</a>';}
 finally{if($('#dictionaryButton'))$('#dictionaryButton').disabled=false;}
}
function useEntry(index){
 const r=dictionary[index];if(!r)return;let n=getNote();if(!n){addWord($('#wordInput')?.value||$('#dictionaryQuery')?.value||r.lexeme);n=getNote();}
 n.original=stripHTML(r.lexeme||'');n.transliteration=stripHTML(r.transliteration||'');n.strong=String(r.topic||'');n.source='https://bolls.life/dictionary-definition/BDBT/'+encodeURIComponent(n.strong||n.original)+'/';remember();renderWords();renderPreview();renderDeck();toast('Original word added. Write the meaning you want to teach in your explanation.');
}
let presentationRefreshing=false;
async function refreshPresentation(){
 if(presentationRefreshing)return;
 if(isLocal&&companion.viewers?.projector){try{await projectorRequest('reload');toast('Projector window reloaded.');}catch(err){toast(err.message);}return;}
 // Nothing to reload: in the local studio the projector is opened with Present, so say that rather than open a window.
 if(isLocal&&!(presentationWin&&!presentationWin.closed)){toast('The projector window isn’t open. Click Present to open it.',{sticky:true,action:{label:'Present',run:present}});return;}
 // Obtain the existing named window during the click so popup blockers can be reported.
 const w=window.open('','wordlight-presentation','popup,width=1280,height=720');
 if(!w)return toast('Allow pop-ups for Wordlight, then click Reload projector again.');
 let created=false;try{created=w.location.href==='about:blank';}catch{}
 presentationRefreshing=true;
 const control=$('[data-action="refresh-presentation"]');
 if(control)control.disabled=true;
 toast('Fetching fresh presentation files...');
 try{
  await freshPresentationFiles(location.href);
  if(w.closed)throw new Error('The presentation window was closed.');
  w.location.replace(refreshedOutputURL(location.href,crypto.randomUUID()));
  toast('Presentation refresh requested. Your saved shows and current slide are kept.');
 }catch(err){
  if(created&&!w.closed)w.close();
  toast('Refresh failed. '+err.message+' Your current presentation was not replaced.');
 }finally{
  presentationRefreshing=false;
  const current=$('[data-action="refresh-presentation"]');
  if(current)current.disabled=false;
 }
}
async function projectorRequest(action){
 const r=await fetch('/api/projector/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(15000)});
 const data=await r.json().catch(()=>({}));if(!r.ok)throw new Error(data.error||'The projector could not be changed.');return data;
}
// Which outputs are really open, each kind counted on its own, because each shows something different: the projector (or
// a presentation window in its place) and a full-screen OBS source show the slide, an OBS lower third shows it only while
// the lower third is on, and an OBS graphics source never shows it. known is false until the companion has said, so
// nothing is claimed either way before that.
function openOutputs(){
 const raw=companion.state==='connected'&&companion.viewers||null,count=n=>Number.isInteger(n)&&n>0?n:0;
 const own=!isLocal&&((presentationWin&&!presentationWin.closed)||Date.now()-windowSeenAt<12000);
 const projector=count(raw?.projector),view=count(raw?.window),windows=view+(own?1:0);
 const obsFull=Math.max(0,count(raw?.output)-projector-view),obsLower=count(raw?.lower),obsGraphics=count(raw?.graphics);
 return {known:!!raw||own,projector,window:windows,obsFull,obsLower,obsGraphics,screenOutputs:projector+windows+obsFull,obsTotal:obsFull+obsLower+obsGraphics};
}
// Whether any open output can show the slide's words just now.
function slideOutputOpen(out=openOutputs()){return out.screenOutputs>0||(out.obsLower>0&&cleanLowerThird(live.lowerThird).visible);}
function noOutputOpen(){const out=openOutputs();return out.known&&!slideOutputOpen(out);}
// What the audience has of the slide that was sent. Every on-air mark in the studio reads this one answer, so they never
// disagree: none (nothing sent), off (hidden), cleared (words off, background kept), live, sent (nothing open to show
// it), unknown (not told yet which outputs are open), or stale (the link to Wordlight is down, so even HIDDEN is only
// what it last said).
function airState(){
 if(isLocal&&streamLost)return 'stale';
 if(!live.slides[live.index])return 'none';
 if(live.blank)return 'off';
 if(live.clearText)return 'cleared';
 const out=openOutputs();return !out.known?'unknown':slideOutputOpen(out)?'live':'sent';
}
function airWord(){return {stale:'LAST KNOWN',cleared:'CLEARED',sent:'SENT',unknown:'SENT'}[airState()]||'LIVE';}
// The local studio's line under LIVE: is the projector window open, and which OBS pages are showing Wordlight.
function outputsText(raw={}){
 const count=n=>Number.isInteger(n)&&n>0?n:0,projector=count(raw.projector),full=Math.max(0,count(raw.output)-projector-count(raw.window)),lower=count(raw.lower),graphics=count(raw.graphics);
 const obs=[[lower,'lower third'],[full,'full screen'],[graphics,'graphics']].filter(([n])=>n).map(([n,name])=>n+' '+name);
 return 'Projector: '+(projector?'open':'not open (click Present)')+' · OBS source: '+(obs.length?obs.join(', '):'not open');
}
const outputChip=(state,name,value,extra='',title='')=>'<span class="output-chip '+state+'"'+(title?' title="'+e(title)+'"':'')+'><i aria-hidden="true"></i>'+name+': <strong>'+e(value)+'</strong>'+extra+'</span>';
function outputsHtml(raw={},lost=false){
 const open=(raw.projector||0)>0,text=outputsText(raw),names=text.slice(text.indexOf('OBS source: ')+12);
 const {obsTotal:obs,window:view}=openOutputs(),shown=open||view>0;
 return outputChip(shown?'ok':lost?'lost':'warn','Projector',open?'Open':view?'In a window':lost?'Window closed':'Not open',open?'':'<button class="link-button" data-action="present">Present</button>')+
  outputChip(obs?'ok':'warn','OBS',obs?obs+' connected':'Not open','',obs?'Showing in OBS: '+names:'No Wordlight source is open in OBS');
}
// The local studio fills the projector by itself. A web studio, or a laptop with no second screen, opens a normal window.
async function present(){
 let problem='';
 if(isLocal){
  try{const done=await projectorRequest('open');toast(done.already?'The projector window is already open. If it is on the wrong screen, press Close projector window, then Present.':'Opening full screen on the projector. Use Send to screen when you’re ready.');setTimeout(refreshCompanion,2500);return;}
  catch(err){
   // One screen: Windows is duplicating (the usual state just after plugging in). Say how to fix it; a window is optional.
   if(/No projector found/i.test(err.message)){toast('No extended projector or TV found. Check that it is switched on and its cable is in, press Windows+P, choose Extend, then click Present again.',{sticky:true,action:{label:'Open a window instead',run:presentationWindow}});return;}
   problem=err.message+' ';
  }
 }
 presentationWindow(problem);
}
function presentationWindow(problem=''){
 const w=window.open('./?view=output&window=1','wordlight-presentation','popup,width=1280,height=720');presentationWin=w;
 if(!w)toast(problem+'Allow pop-ups for this site to open the presentation window.');else toast(problem+'Presentation window opened. Use Send to screen when you’re ready.');
}
// The shortcuts window (? or Ctrl+/), drawn from SHORTCUTS: four short lists that fit a laptop screen without scrolling.
function shortcutsMarkup(){
 const list=([id,title])=>'<section><h3>'+e(title)+'</h3><table class="keys-table"><tbody>'+SHORTCUTS.filter(s=>s.group===id).map(s=>'<tr title="'+e(s.scope)+'"><td>'+s.keys.map(k=>'<kbd>'+e(k)+'</kbd>').join(' ')+'</td><td><strong>'+e(s.label)+'</strong> '+e(s.description)+'</td></tr>').join('')+'</tbody></table></section>';
 return dialogHead('Keyboard shortcuts','shortcutsTitle','shortcuts-close','Close keyboard shortcuts')+'<div class="shortcuts-grid">'+SHORTCUT_GROUPS.map(list).join('')+'</div>'+
  '<p class="small-note">Keys with Ctrl, Alt or F2 work while you type too. The others, Space included, work outside typing boxes: Space always moves the screen forward, and Enter presses a button. ← and → also work in a search box until you type. One click previews and a double-click sends. On a Mac, use Cmd for Ctrl.</p>';
}
function toggleShortcuts(){
 const d=$('#shortcutsDialog');if(!d)return;if(d.open){d.close();return;}
 d.innerHTML=shortcutsMarkup();d.showModal();
}
const shortcutsNote=()=>'<p class="small-note">Every key is in one list. Press '+shortcutKeys('shortcuts')+' to open it at any time.</p>'+button('Keyboard shortcuts','shortcuts-open');
function showHelp(){
 const full=(isLocal?location.origin:COMPANION_URL)+'/?view=output&obs=1',transparent=full+'&transparent=1',lower=(isLocal?location.origin:COMPANION_URL)+'/?view=lower&obs=1';
 const address=(title,note,url)=>'<div class="obs-address"><p><strong>'+title+'</strong> '+note+'</p><div class="copy-row"><code class="code-line">'+e(url)+'</code><button class="button" data-action="copy-url" data-url="'+e(url)+'">Copy</button></div></div>';
 const urls='<div class="setup-panel"><h3>Add Wordlight to OBS</h3><ol class="obs-steps"><li>In OBS, under <strong>Sources</strong>, click <strong>+</strong>, choose <strong>Browser</strong>, give it a name (for example “Wordlight verses”) and click OK.</li><li>Click <strong>Copy</strong> beside one of the addresses below and paste it into <strong>URL</strong>.</li><li>Set <strong>Width</strong> to 1920 and <strong>Height</strong> to 1080. Leave <strong>Local file</strong> and <strong>Shutdown source when not visible</strong> unticked. Click OK.</li><li>In the Sources list, keep the Wordlight source <strong>above</strong> your camera, so the words show over the picture.</li></ol>'+
  address('Verses and songs over your camera','(lower third, see-through). Most churches start with this one.',lower)+address('Full-screen slides','(covers the camera, like the projector)',full)+address('Full-screen over a video background','(see-through, for motion loops in OBS)',transparent)+address('Logo, timer and title card','(see-through, set up under Graphics)',lower.replace('view=lower','view=graphics'))+
  '<p class="small-note">Every source follows the live screen, so one Send updates them all. Add the same source to each scene that needs it.</p></div>';
 const ndi='<details class="setup-panel"><summary><h3>NDI</h3></summary><p>Wordlight does not send NDI itself; OBS does, with DistroAV. Put both Browser sources in one scene that stays rendered (for example a projector of a “Wordlight NDI Engine” scene) and give each source its own Dedicated NDI output filter, such as “Wordlight Full Screen” and “Wordlight Lower Third”. Keep that projector open and OBS not minimised: a source that is not being rendered can send stale frames. The lower third keeps its transparency. Check each feed on the receiving computer.</p></details>';
 const keys='<details class="setup-panel"><summary><h3>Keys</h3></summary>'+shortcutsNote()+'</details>';
 $('#helpContent').innerHTML=isLocal?
  urls+'<div class="setup-panel" id="bridgePanel" hidden><h3>Web studio connection</h3><p>To control these outputs from the web version, enter this code there under OBS &amp; screens. Only that site can use it.</p><code class="code-line" id="pairingCode">…</code><p id="pairingViewers" class="small-note"></p>'+button('New code','companion-rotate')+'</div>'+ndi+keys+'<div class="setup-panel"><h3>Projector or TV</h3><p class="small-note">With the projector connected and set to Extend (Windows+P), Present fills it with nothing else on screen. If it ever looks wrong, use Reload projector at the top.</p>'+button('Present on projector','present','screen')+' '+(isLocal?button('Close projector window','projector-close')+' ':'')+button('Open lower third window','lower-window')+'</div><p class="small-note" id="appBuild">'+e(appInfo?'Wordlight '+appInfo.version+' · build '+appInfo.build+(appInfo.preview?' · preview copy':''):'')+'</p>':
  '<div class="setup-panel"><h3>Local companion</h3><p>OBS reads the outputs from the Wordlight companion on this computer. Start it (Start Wordlight.cmd), open its studio at '+e(COMPANION_URL)+', copy the code from OBS &amp; screens there, and enter it here. The browser may ask to allow access to devices on your local network; allow it.</p><div class="lookup-row">'+input('pairingInput',pairing?.code||'','placeholder="ABCD-EFGH-JKLM" maxlength="14" spellcheck="false" aria-label="Pairing code"')+button(pairing?'Reconnect':'Connect','companion-pair','','primary')+'</div><p id="pairingState" class="small-note"></p>'+(pairing?button('Disconnect','companion-forget'):'')+' <a class="button" href="wordlight-obs-companion.zip" download>'+icon('download')+'Download companion</a></div>'+urls+ndi+keys+'<div class="setup-panel"><h3>TV</h3>'+button('Open presentation window','present','screen')+'</div>';
 $('#helpDialog').showModal();refreshCompanion();
}
function downloadJSON(data,name){const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=(name.replace(/[^a-z0-9]+/gi,'-').replace(/^-|-$/g,'')||'wordlight')+'.wordlight.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);}
// Exports carry the background images their shows use (once each), so the file works on another computer. The images
// never enter the saved library: import puts them back into the companion's store, where the same bytes get the same id.
// An export is complete or not made: if any background image cannot be included, nothing is downloaded.
const EXPORT_LIMIT=250e6;
async function withImages(file,shows){
 const ids=[...backgroundAssetIds({shows})];if(!ids.length)return file;
 if(ids.length>200)throw new Error('These shows use '+ids.length+' images; an export holds up to 200. Nothing was exported.');
 if(!companionReady())throw new Error('These shows use background images stored by the companion. Connect OBS, then export again. Nothing was exported.');
 const images=[];
 for(const id of ids){
  let r;try{r=await localFetch('/api/assets/'+id);}catch{throw new Error('The companion is not reachable, so the background images cannot be included. Nothing was exported.');}
  if(!r.ok)throw new Error('A background image used by these shows is missing from the image store. Choose another background for that item, then export again. Nothing was exported.');
  const blob=await r.blob();images.push({id,type:blob.type,name:graphicsAssets.find(a=>a.id===id)?.name||'background',data:await blobBase64(blob)});
 }
 const result={...file,images};
 // Import and export share one size limit, so every export can be imported again (pictures make files large).
 if(JSON.stringify(result,null,2).length>EXPORT_LIMIT)throw new Error('This export would be larger than 250 MB, the most an import accepts. Export fewer shows. Nothing was exported.');
 return result;
}
const blobBase64=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result).split(',')[1]);reader.onerror=reject;reader.readAsDataURL(blob);});
// Every image in the file is checked before anything is stored or imported: a damaged, oversized or mismatched image
// stops the whole import, so the library stays as it was. Returns the bytes to store.
function checkImages(images){
 if(images==null)return [];
 const refuse=why=>{throw new Error(why+' Nothing was imported.');};
 if(!Array.isArray(images)||images.length>200)refuse('The images in this file are not valid.');
 return images.map(image=>{
  if(!/^[a-f0-9]{16}$/.test(image?.id)||!['image/png','image/jpeg','image/webp'].includes(image.type)||typeof image.data!=='string')refuse('An image in this file is not valid.');
  if(image.data.length>4.2e6)refuse('An image in this file is larger than 3 MB.');
  let bytes;try{bytes=Uint8Array.from(atob(image.data),c=>c.charCodeAt(0));}catch{refuse('An image in this file is damaged.');}
  return {...image,bytes};
 });
}
// A file whose shows use background images imports only with the companion: each image must be in the file or already
// in this computer's store (removed-from-library images count; they are still kept). Text-only files import anywhere.
async function checkImported(used,images){
 if(!used.length&&!images.length)return;
 if(!companionReady())throw new Error('This file uses background images, which are kept by the companion. Connect OBS, then import again. Nothing was imported.');
 const inFile=new Set(images.map(i=>i.id));let absent=0;
 for(const id of used.filter(id=>!inFile.has(id))){
  let r;try{r=await localFetch('/api/assets/'+id);}catch{throw new Error('The companion is not reachable, so the background images cannot be checked. Nothing was imported.');}
  if(!r.ok)absent++;
 }
 if(absent)throw new Error(absent+' background image'+(absent===1?' used in this file is':'s used in this file are')+' neither in the file nor on this computer. Export again from the computer that has '+(absent===1?'it':'them')+'. Nothing was imported.');
}
// Puts the images back in the companion's store before the shows are added; the same bytes get the same id. Any
// failure stops the import, so the library is unchanged.
async function restoreImages(images){
 for(const image of images){
  let r;
  try{r=await localFetch('/api/assets?name='+encodeURIComponent(String(image.name||'background').slice(0,80)),{method:'POST',headers:{'Content-Type':image.type},body:image.bytes},120000);}
  catch{throw new Error('The companion is not reachable, so the background images cannot be stored. Nothing was imported.');}
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error('An image in this file was refused: '+(data.error||'error '+r.status)+' Nothing was imported.');
  if(data.asset?.id!==image.id)throw new Error('An image in this file does not match its id. Nothing was imported.');
 }
 designAssets=false;
}
async function exportSession(){remember();const show=activeShow(library),name=draft.title;try{downloadJSON(await withImages({format:'wordlight-library',version:1,savedAt:Date.now(),activeShowId:show.id,shows:[show]},[show]),name);}catch(err){toast(err.message);}}
function currentSnapshot(id){
 if(songScratch){
  const targetId=id||songScratch.draft.previewId;
  return {...snapshot(songScratch.draft,targetId),timer:cleanTimer(live.timer),lowerThird:cleanLowerThird(live.lowerThird),graphics:cleanGraphics(live.graphics),showTitle:songScratch.song.title};
 }
 const show=activeShow(library);return {...snapshot(draft,id||draft.previewId),timer:cleanTimer(live.timer),lowerThird:cleanLowerThird(live.lowerThird),graphics:cleanGraphics(live.graphics),showId:show.id,showTitle:draft.title,sceneId:show.activeSceneId,sceneName:activeScene(show).name};
}
// Live slides sent before scenes existed belong to the first scene.
function liveInCurrentScene(){const show=activeShow(library);return live.showId===show.id&&(live.sceneId||MAIN_SCENE)===show.activeSceneId;}
// The look of this item as a send would put it on screen (the same clean-ups as snapshot), so an unset value and its
// default compare equal.
function draftLook(){return {theme:draft.theme,font:draft.font,fontSize:draft.fontSize,brand:draft.brand,accent:draft.accent,bold:!!draft.bold,italic:!!draft.italic,fit:!!draft.fit,fitPadding:fitPadding(draft.fitPadding),backgroundAssetId:assetId(draft.backgroundAssetId),backgroundDim:draft.backgroundDim??45,referenceSize:referenceSize(draft.referenceSize),lowerReferenceSize:lowerReferenceSize(draft.lowerReferenceSize),referenceColor:safeColor(draft.referenceColor)||''};}
// True only when this slide, from this item, is on screen exactly as the preview draws it: same words, same look, same
// highlights. A slide sent earlier and edited since is a "sent copy".
function sameSlideFields(a,b){
 if(a===b)return true;
 if(!a||!b||a.id!==b.id||a.type!==b.type||a.text!==b.text||a.reference!==b.reference||a.translation!==b.translation||a.heading!==b.heading||a.subtitle!==b.subtitle||a.page!==b.page||a.pages!==b.pages||a.title!==b.title||a.sourceId!==b.sourceId)return false;
 if(!!a.second!==!!b.second||(a.second&&(a.second.text!==b.second.text||a.second.translation!==b.second.translation)))return false;
 if(!!a.note!==!!b.note||(a.note&&(a.note.id!==b.note.id||a.note.word!==b.note.word||a.note.meaning!==b.note.meaning||a.note.original!==b.note.original||a.note.transliteration!==b.note.transliteration||a.note.strong!==b.note.strong||a.note.color!==b.note.color||a.note.emphasis!==b.note.emphasis||a.note.bold!==b.note.bold||a.note.italic!==b.note.italic)))return false;
 if(!!a.format!==!!b.format)return false;
 if(a.format){for(const k of Object.keys(a.format))if(a.format[k]!==b.format[k])return false;for(const k of Object.keys(b.format))if(a.format[k]!==b.format[k])return false;}
 return true;
}
function sameHighlightList(a,b){
 if(a===b)return true;
 if(!Array.isArray(a)||!Array.isArray(b)||a.length!==b.length)return false;
 for(let i=0;i<a.length;i++){
  const x=a[i],y=b[i];
  if(x===y)continue;
  if(!x||!y||x.word!==y.word||x.color!==y.color||x.emphasis!==y.emphasis||x.slideId!==y.slideId||x.bold!==y.bold||x.italic!==y.italic)return false;
 }
 return true;
}
function sameLiveVisual(slide){
 if(live.blank||live.clearText)return false; // hidden, or the words are off the screen
 return matchesLive(slide);
}
// The slide as it was sent, whether or not the screen is hidden or its words are cleared just now.
function matchesLive(slide){
 const liveSlide=live.slides[live.index];
 if(!slide||!liveSlide||!liveInCurrentScene()||!sameSlideFields(slide,liveSlide))return false;
 const look=draftLook();
 return Object.keys(look).every(k=>look[k]===live.style[k])&&sameHighlightList(getHighlights(draft),live.style.highlights||[]);
}
document.addEventListener('click',async ev=>{
 const t=ev.target.closest('button,a');if(!t)return;
 if(t.dataset.tab){
  // The Bible and Songs tabs start in their search box, so the first word typed is searched and never read as a shortcut.
  showTab(t.dataset.tab);if(!focusSearch('referenceLookup'))focusSearch('songQuery');return;
 }
 if(t.dataset.word){addWord(t.dataset.word);return;}
 if(t.dataset.liveWord){toggleLiveWord(t.dataset.liveWord);return;}
 if(t.dataset.note){draft.selectedNoteId=t.dataset.note;if(!draft.previewId.startsWith('passage-')&&!activeTextSlide())draft.previewId='study-'+t.dataset.note+'-0';remember();render();return;}
 if(t.dataset.wordColor){setWordColor(t.dataset.wordColor);renderWords();return;}
 if(t.dataset.theme){draft.theme=t.dataset.theme;draft.accent='';remember();render();return;}
 if(t.dataset.slide){
  if(songScratch){
   if(dblIntent('slide:'+t.dataset.slide,ev)){sendSlideToScreen(t.dataset.slide);return;}
   songScratch.draft.previewId=t.dataset.slide;pickedSlide();renderPreview();renderDeck();return;
  }
  // Selecting never sends: select mode and Ctrl/Shift/Cmd-click only toggle the slide's item.
  if(deckSelecting||ev.shiftKey||ev.ctrlKey||ev.metaKey){toggleDeckSelection(t.dataset.slide);return;}
  if(dblIntent('slide:'+t.dataset.slide,ev)){sendSlideToScreen(t.dataset.slide);return;}
  draft.previewId=t.dataset.slide;pickedSlide();const s=deckFor(draft).find(s=>s.id===draft.previewId);if(s?.note)draft.selectedNoteId=s.note.id;remember();renderPreview();renderDeck();if(s?.type==='text'&&!s.song){tab='slides';render();}else if(tab==='words')renderWords();else if(tab==='slides')renderSlides();return;}
 const a=t.dataset.action;if(!a)return;
 if(a==='ui-theme-toggle'){toggleUiTheme();return;}
 if(a==='timer'||a.startsWith('timer-')){await handleTimerAction(a);return;}
 if(a==='clear-live-words'){clearLiveWords();return;}
 if(a==='copy-url'){try{await navigator.clipboard.writeText(t.dataset.url);toast(t.dataset.copied||'Copied. Paste it into the URL box in OBS.');}catch{toast('Select the address and press Ctrl+C to copy it.');}return;}
 if(a==='duplicate-preview'){duplicatePreviewSlide();return;}
 if(a==='delete-preview'){
  if(activeTextSlide()){deleteTextSlide();return;}
  const selected=deckFor(draft).find(s=>s.id===draft.previewId);if(!selected)return;
  deleteFromItem(()=>removeGroups(draft,[groupKey(selected)]));
  toast((selected.song?'Song':'Slide')+' deleted from this show.',undoAction());return;
 }
 if(a==='undo-preview'){undoDeleted();return;}
 if(a==='deck-mode-item'||a==='deck-mode-live'){setDeckMode(a==='deck-mode-live'?'live':'item');return;}
 if(a==='live-deck-jump'){jumpToLiveCard(t);return;}
 if(handleShowAction(a,t))return;
 if(handleDeckAction(a,t))return;
 if(a.startsWith('lower-')||a.startsWith('live-view-')){handleLowerAction(a);return;}
 if(a.startsWith('picker-')){handlePickerAction(a,t,ev);return;}
 if(a.startsWith('song-')){handleSongAction(a,t,ev);return;}
 if(a.startsWith('settings-')){handleSettingsAction(a);return;}
 if(a.startsWith('graphics-')){handleGraphicsAction(a,t);return;}
 if(a.startsWith('companion-')){handleCompanionAction(a);return;}
 if(a==='verse-prev'||a==='verse-next'){
  const dir=a==='verse-prev'?-1:1;
  // The pair under LIVE steps the verse on screen, even while another item is open here.
  // A step still on its way takes the press, whichever verse is on screen by then.
  // They leave a passage or a song on its way to the preview, or a song being added, alone. One that is about to be sent is waited for.
  const onItsWay=(lookupBusy||wordSearch)&&!versionLoad?.stay,adding=addingSongs()||songState.setlistAdding===choice,song=(songState.peekBusy||songSearch)&&!songWaits();
  const here=liveVerseIsHere(sendingScreen||live),sendWaits=sendingFound===choice||isWaiting();
  if(sendWaits&&(onItsWay||versionLoad&&!here&&!verseRun)){toast(FINDING_PASSAGE);return;}
  if(!verseRun&&t.closest('#verseNav')&&(!here||onItsWay||adding||song||moving&&movingVerses))moveLive(dir,false,true);else stepVerse(dir,!!t.closest('#verseNav'));
  return;
 }
 if(a==='verse-results-close'){if(wordSearch)newChoice();verseSearch=null;paintVerseResults();return;}
 if(a==='verse-result'){
  const index=Number(t.dataset.resultIndex),double=dblIntent('verse-result:'+index,ev);
  // The second click waits for the first click's verse to arrive, then sends it.
  markVerse(index,false);
  if(double)await sendVerseResult(index);else openVerseResult(index);
  return;
 }
 if(a==='bible-history-open'){
  const idx=Number(t.dataset.historyIndex),entry=(draft.bibleHistory||[])[idx];if(!entry)return;
  if(dblIntent('bible-hist:'+bibleHistoryKey(entry),ev))await sendHistory(idx);else openHistory(idx);
  return;
 }
 if(a==='keep-passage'){if(wordSearch)toast(FINDING_PASSAGE);else if(guessInBox())showGuess(true);else lookupPassage(0,{newItem:true});return;}
 if(a.startsWith('item-')){handleItemAction(a,t,ev);return;}
 if(a==='phone-remote'){openPhoneRemote();return;}
 if(a==='palette-open'){openPalette();return;}
 if(a==='shortcuts-open'||a==='shortcuts-close'){toggleShortcuts();return;}
 if(a==='stage-open'){openStageDisplay();return;}
 if(a==='listen-open'){openListening();return;}
 if(a==='service-log-open'){if($('#showsDialog').open)$('#showsDialog').close();openServiceLog();return;}
 if(a==='new-text'){addTextSlide('content');return;}
 if(a==='new-pictures'){if(!companionReady())return toast('Pictures are kept by the Wordlight companion. Start Wordlight on this computer first.');chooseFile($('#pictureFiles'));return;}
 if(a==='slide-attach-picture'){if(!companionReady())return toast('Pictures are kept by the Wordlight companion. Start Wordlight on this computer first.');graphicsUpload='slide-picture';chooseFile($('#graphicsFile'));return;}
 if(a.startsWith('template-')){addTextSlide(a.slice(9));return;}
 if(a==='slide-preset'){applySlidePreset(t.dataset.preset);return;}
 if(a==='slide-header-style'){const s=activeTextSlide();if(s){s.headerStyle=t.dataset.headerStyle||'plain';s.preset='';remember();renderSlides();renderPreview();renderDeck();}return;}
 if(a==='md-fmt'){const s=activeTextSlide(),ta=$('#textBody');if(s&&ta){const next=applyMarkdownFormat(ta,t.dataset.md);if(next!==null){s.body=next;forgetPages('text-'+s.id+'-page-');remember();renderPreview();renderDeck();}}return;}
 if(a==='reset-header-color'){const s=activeTextSlide();if(s){s.headerColor='';remember();renderSlides();renderPreview();renderDeck();}return;}
 if(a==='remove-picture'){const s=activeTextSlide();if(s){s.image='';s.name='';remember();render();toast('Picture removed from this slide. It stays in the image library.');}return;}
 if(a==='reset-text-colors'){const s=activeTextSlide();if(s){s.headingColor='';s.subtitleColor='';s.bodyColor='';s.background='';s.headerColor='';s.accent='';s.scrimColor='';s.lineHeight=null;s.tracking=null;remember();render();}return;}
 if(a==='duplicate-text'){duplicateTextSlide();return;}
 if(a==='delete-text'){deleteTextSlide();return;}
 if(a==='undo-slide'){undoDeleted('textSlides');return;}
 if(a==='slide-earlier'||a==='slide-later'){movePreparedSlide(a==='slide-earlier'?-1:1);return;}
 if(a==='mark-selection'){markSelectedText();return;}
 if(a==='words'){if(songScratch)newChoice();clearSongScratch();tab='words';render();}
 else if(a==='send')await sendPreview();
 else if(a==='present')present();
 else if(a==='refresh-presentation')refreshPresentation();
 else if(a==='projector-close'){try{await projectorRequest('close');toast('Projector window closed.');setTimeout(refreshCompanion,1000);}catch(err){toast(err.message);}}
 else if(a==='help')showHelp();
 else if(a==='close-help')$('#helpDialog').close();
 else if(a==='export')exportSession();
 else if(a==='import')chooseFile($('#importFile'));
 else if(a==='lookup'){if(wordSearch)toast(FINDING_PASSAGE);else if(guessInBox())showGuess();else lookupPassage();}
 else if(a==='lookup-with'){setTranslationSelect(t.dataset.version);lookupPassage();}
 else if(a==='dictionary')searchDictionary();
 else if(a==='add-word')addWord($('#wordInput').value);
 else if(a==='reset-word-color'){setWordColor('');renderWords();}
 else if(a==='delete-note'){const id=draft.selectedNoteId;draft.notes=draft.notes.filter(n=>n.id!==id);draft.selectedNoteId=draft.notes[0]?.id||'';if(!activeTextSlide())draft.previewId='passage-0';remember();render();}
 else if(a==='reset-accent'){draft.accent='';remember();render();}
 else if(a==='reset-reference-color'){draft.referenceColor='';remember();render();}
 else if(a.startsWith('use-entry-'))useEntry(Number(a.slice(10)));
 else if(a==='blank')toggleBlank();
 else if(a==='blackout')toggleBlackout();
 else if(a==='clear-text')toggleClearText();
 else if(a==='camera-only')toggleCameraOnly();
 else if(a==='preview-prev'||a==='preview-next')movePreview(a==='preview-prev'?-1:1);
 else if(a==='live-prev'||a==='live-next'||a==='stage-live-prev'||a==='stage-live-next')moveLive(a==='live-prev'||a==='stage-live-prev'?-1:1,true);
 else if(a==='live-only-toggle')setLiveOnly(!liveOnly);
 else if(a==='fullscreen'){try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{toast('Use your browser’s full-screen shortcut instead.');}}
});
// The lookup version for a live Bible slide, so ←/→ and Next/Previous can continue into adjacent verses.
function liveVerseVersion(state,slide){
 const explicit=String(state?.bibleVersion||'');
 if(AO_KEY.test(explicit))return explicit;
 if(TRANSLATIONS.includes(explicit.toLowerCase()))return explicit.toLowerCase();
 const label=String(slide?.translation||'').trim(),lower=label.toLowerCase();
 if(TRANSLATIONS.includes(lower))return lower;
 if(AO_KEY.test(label))return label;
 if(liveInCurrentScene()&&AO_KEY.test(draft.verseRange?.translation||'')&&versionInfo(draft.verseRange.translation).label===label)return draft.verseRange.translation;
 const pin=readPinned(localStorage).find(p=>AO_KEY.test(p.key)&&p.label===label);
 return pin?pin.key:'';
}
// How far back Previous goes through the slides from a Bible verse: to the first verse of the item, and from there the
// verse before is looked up, so a title or notice in front of the scripture is never where it lands. A point between two
// verses is part of the sermon and is stepped back through. From a slide that is not a verse it goes to the first slide.
function verseRunStart(slides,index){return slides[index]?.versePoint?slides.findIndex(s=>s.versePoint||s.type==='passage'):0;}
// The verse before or after a slide, counting Bible verses only and in Bible order, so a word study or text slide in the
// deck is never where Prev or Next verse lands. A word study counts from the verse it explains; a text slide from the
// verses on either side of it. next is that verse's slide; without one, from is the verse to look past. Null: no verses.
function verseStep(slides,index,dir){
 const verses=slides.filter(s=>s?.versePoint),at=slides[index];if(!verses.length||!at)return null;
 const from=at.versePoint?at:at.type==='study'?verses.find(s=>s.reference===at.reference):null;
 if(!from){
  const ahead=dir>0?slides.slice(index+1).find(s=>s?.versePoint):slides.slice(0,index).findLast(s=>s?.versePoint);
  return ahead?{next:ahead}:{from:verses.at(dir>0?-1:0)};
 }
 const order=verses.every(s=>s.versePoint.bookId===from.versePoint.bookId)?[...verses].sort((a,b)=>a.versePoint.chapter-b.versePoint.chapter||a.versePoint.verse-b.versePoint.verse):verses;
 return {next:order[order.indexOf(from)+dir],from};
}
// Whether there is a next verse to speak of: a verse or a word study is on screen, and not a song or a notice of the same item.
const verseIsLive=()=>{const slide=live.slides[live.index];return !!slide?.versePoint||slide?.type==='study'&&live.slides.some(s=>s.versePoint);};
const VERSE_NOT_SENT='The verse was not sent: something else went on screen first.';
function canMoveLiveVerse(dir){const step=verseStep(live.slides,live.index,dir);return !!step&&!!(step.next||liveVerseVersion(live,step.from));}
function canMoveLive(delta){
 if(!live.slides.length)return false;
 if(delta<0?live.index>verseRunStart(live.slides,live.index):live.index<live.slides.length-1)return true;
 const slide=live.slides[live.index];
 return !!(slide?.versePoint&&liveVerseVersion(live,slide));
}
async function fetchAdjacentBibleVerse(tr,point,delta){
 if(isLocal&&!installedBibles)await refreshInstalledBibles();
 const online=ONLINE_VERSIONS.has(tr),offline=installedBible(tr)&&(isLocal||companion.state==='connected'||!online);
 const orOnline=(local,remote)=>local().catch(err=>{if(isLocal||!err.offline||!online)throw err;return remote();});
 const range={translation:tr,start:point,end:point};
 const adjacentOnline=()=>tr.startsWith('ao:')?adjacentByChapter(range,delta,getBibleData,'/ao/'+tr.slice(3)):adjacentVerse(range,delta,getBibleData);
 const data=await (offline?orOnline(()=>adjacentByChapter(range,delta,getBibleData,'/local/'+tr),adjacentOnline):adjacentOnline());
 if(!data)return null;
 if(typeof data.text!=='string'||!data.text.trim())throw new Error('No passage found.');
 const {second,problem:secondProblem}=Array.isArray(data.verses)&&data.verses.length?await secondVersionOf(data,tr):{};
 if(second)data.second=second;
 if(tr.startsWith('ao:')){const v=versionInfo(tr);Object.assign(data,{label:v.label,attribution:v.credit,source:{provider:'AO Bible API',bibleId:tr.slice(3),fetchedAt:Date.now()}});}
 return {data,secondProblem};
}
function liveBibleSnapshot(from,data,tr){
 const s=from.style||{};
 const look=cleanDraft({schema:1,passage:'',reference:'',translation:'',includePassage:false,theme:s.theme,font:s.font,fontSize:s.fontSize,bold:s.bold,italic:s.italic,brand:s.brand,accent:s.accent,fit:s.fit,fitPadding:s.fitPadding,backgroundAssetId:s.backgroundAssetId,backgroundDim:s.backgroundDim,referenceSize:s.referenceSize,lowerReferenceSize:s.lowerReferenceSize,referenceColor:s.referenceColor,title:data.reference});
 applyBiblePassage(look,data,tr);
 const screen=snapshot(look);
 const highlights=Array.isArray(s.highlights)?s.highlights.filter(h=>!h.slideId):[];
 return {...screen,style:{...screen.style,highlights,highlightWords:highlights.map(h=>h.word)},bibleVersion:tr,showTitle:data.reference,timer:cleanTimer(from.timer),lowerThird:cleanLowerThird(from.lowerThird),graphics:cleanGraphics(from.graphics),standby:cleanStandby(from.standby),blank:!!from.blank,blankBlack:!!(from.blank&&from.blankBlack)};
}
async function stepLiveVerse(run,dir,from,tr,slide=from.slides[from.index]){
 if(!slide?.versePoint)return false;
 const base=screenNow();
 try{
  const found=await fetchAdjacentBibleVerse(tr,slide.versePoint,dir);
  if(!found){toast(dir<0?'You are at the first verse in this translation.':'You are at the last verse in this translation.');return false;}
  await hideBefore(run.pressed);if(!await movesFree(run))return false;
  if(!sameScreen(live,screenFor(base).screen)){toast(SCREEN_CHANGED);return false;}
  // From the screen as it is now: a word lit or cleared while the verse was loading stays so.
  const now=live;if(now.blank&&!from.blank)toast(SCREEN_HIDDEN);
  const sent=await stepScreen(run,liveBibleSnapshot(now,found.data,tr),now);
  if(sent&&found.secondProblem)toast(found.secondProblem);
  return sent;
 }catch(err){toast(err.message||'Could not load the next verse.');return false;}
}
// Next and Previous go one at a time. moving is false in the end if they were refused, or what they sent if something else has
// changed the screen since: either way the steps after them are dropped too.
// Presses made while one is on its way wait (at most 20) and then go together, from
// the slide that one reached. They are dropped if it was refused, or if anything else has moved or hidden the screen.
let moving=null,movingRun=null,movesWaiting=0,movingVerses=false,movesAsked=0;
// When the newest press was made, in the order of all presses and on the clock.
let movesTurn=0,movesAt=0,movesFrom=0;
const HELD_TOO_LONG=2000,VERSE_FIRST=1000;
// A verse still loading for the screen is given up once something asked for after it is sent.
function dropMoves(){movesAsked++;movesWaiting=0;moving=null;}
// The same for a verse step of the open passage: a card or a section pressed after it is what the screen is to show.
// A verse still being looked up for it is given up too, so that it does not come into the preview later.
function dropVerse(){
 const run=verseRun;if(!run)return;verseRun=null;
 if(run.looking&&lookupBusy){++lookupId;lookupBusy=false;const status=$('#lookupStatus');if(status)status.textContent='';}
 renderVerseNavigation();
}
// A Hide drops both.
function dropSteps(){dropMoves();dropVerse();}
// While that something is itself on its way, the verse waits. If nothing comes of it, or something else is chosen that is
// not sent, the verse goes up after all.
function holdMoves(arrival,pressed=performance.now()){
 sendAsked=pressed;
 let free;const over=new Promise(done=>{free=done;}),hold=movesHeld={over,free:()=>{if(movesHeld===hold)movesHeld=null;free();}};
 // What has arrived is sent just after, before the verse is looked at again.
 Promise.resolve(arrival).catch(()=>{}).then(()=>setTimeout(hold.free));
}
// Whether the steps of this run may go. One that a send has held back for seconds is no longer expected on screen, so it is given up.
async function movesFree(run){
 const failures=lookupFailures,since=performance.now(),pressed=screenNow();while(movesHeld)await movesHeld.over;
 if(run.asked!==movesAsked)return false;
 // Moved, hidden or cleared from somewhere else while it waited: that is newer.
 if(!sameScreen(live,screenFor(pressed).screen)){toast(SCREEN_CHANGED);return false;}
 if(performance.now()-Math.max(since,movesAt)<HELD_TOO_LONG)return true;
 toast([lookupFailures!==failures?lookupProblem:'','The screen was not moved: that press waited too long. Press again.'].filter(Boolean).join(' '));return false;
}
// A verse step of the open passage goes before the press that came after it. One that takes long to load is given up instead,
// so the clicker is never stuck behind a slow link.
async function verseFirst(run){
 const slow=await Promise.race([run.over.then(()=>false),new Promise(done=>setTimeout(done,VERSE_FIRST,true))]);
 if(!slow||goingUp)return run.over;
 if(verseRun===run){dropVerse();toast('The verse that was still loading was given up: another slide was asked for after it.');}
 return true;
}
// A song is being searched for or opened, and goes to the screen once it is there. One already on its way there no longer waits.
const songWaits=()=>!!(songState.peekBusy&&isWaiting()||songAsked?.send&&!songAsked.goes&&songAsked.choice===choice);
// later: the press was made before, at that time and on the screen with that number (from), and has waited for something.
function moveLive(delta,reveal=false,verses=false,later=0,from=live.updated){
 if(!live.slides.length)return;
 // A press that has somewhere to go is newer than a send still waiting: a song is given up for it, and nothing is held back
 // for that send any longer. On the last slide of a song it does nothing, so it changes nothing either.
 // What was sent just before may be on screen already, with only the answer still to come: then this slide is the one that counts.
 const can=verses?canMoveLiveVerse(Math.sign(delta)):canMoveLive(delta),landed=!movesWaiting&&goingUp?.screen&&(!sameScreen(live,goingUp.screen)||!!sendingScreen&&sameScreen(live,sendingScreen)),goes=can||(moving||goingUp)&&!landed;
 // Nor does it wait for a verse that is still loading, to go on from that.
 if(!later&&!goes&&(moving||verseRun))return;
 if(!later&&goes){
  if(songWaits()){newChoice();toast('The song was not sent: another slide was asked for after it.');}
  movesTurn=nextTurn(true);movesAt=performance.now();movesFrom=live.updated;movesHeld?.free();
  // A Hide being tried again is given up only for a press that can move this screen. One that goes from what is still going
  // up gives it up then (see publish).
  if(can)forgetHide();
 }
 const run={asked:movesAsked,pressed:later||performance.now(),at:from};
 if(moving){
  // A slide step and a verse step count different things, so one waits for the other instead of adding to it.
  if(verses!==movingVerses)moving.catch(()=>false).then(done=>{if(run.asked!==movesAsked)return;if(done===undefined)moveLive(delta,reveal,verses,run.pressed,run.at);else if(done)toast(SCREEN_CHANGED);});
  else movesWaiting=Math.max(-20,Math.min(20,movesWaiting+delta));
  return;
 }
 // A slide sent just before this press goes up first, and the move goes on from it.
 // If that failed, or the screen has been changed from somewhere else since, the move was not for what is there now.
 const waits=!later&&verseRun,pressed=screenNow(),go=async sent=>{
  if(ahead)await hideBefore(run.pressed);
  if(!sent||run.asked!==movesAsked)return false;
  if(sent===true?!stillOurs(pressed):!stands(sent)){toast(SCREEN_CHANGED);return false;}
  // A song or a notice has no next verse, so it stays.
  if(sent!==true&&verses&&!verseIsLive()){toast(VERSE_NOT_SENT);return;}
  if(showing&&!await afterShow(run.pressed)){if(run.asked===movesAsked)toast(SCREEN_CHANGED);return false;}
  if(run.asked!==movesAsked)return false;
  return verses?runVerseMoves(run,delta):runMoves(run,delta,reveal);
 };
 const ahead=waits?verseFirst(waits):goingUp?.done;
 movingVerses=verses;movingRun=run;const mine=moving=(ahead?ahead.then(go):Promise.resolve(go(true))).finally(()=>{if(moving===mine){moving=null;movesWaiting=0;}});
}
// Prev and Next verse for the verse on screen when it is not from the item open here (see verseStep).
function takeMoves(run){if(run.asked!==movesAsked)return 0;const more=movesWaiting;movesWaiting=0;return more;}
function overtaken(run,sent){if(sent&&movesWaiting&&run.asked===movesAsked)toast(SCREEN_CHANGED);return sent||false;}
async function runVerseMoves(run,delta){
 if(live.blank)toast(SCREEN_HIDDEN);
 for(let step=delta;step;step=takeMoves(run)){
  if(movesHeld&&canMoveLiveVerse(Math.sign(step))&&!await movesFree(run))return false;
  const from=live,dir=Math.sign(step),to=verseStep(from.slides,from.index,dir);if(!to)return;
  if(step!==dir)movesWaiting=Math.max(-20,Math.min(20,movesWaiting+step-dir));
  if(to.next){
   const index=from.slides.indexOf(to.next);
   const sent=await stepScreen(run,{...from,index,clearText:false},from);if(!stands(sent))return overtaken(run,sent);
  }else{
   const tr=liveVerseVersion(from,to.from);
   const sent=!!tr&&await stepLiveVerse(run,dir,from,tr,to.from);if(!stands(sent))return overtaken(run,sent);
  }
 }
}
async function runMoves(run,delta,reveal){
 if(live.blank)toast(SCREEN_HIDDEN);
 for(let step=delta;step;step=takeMoves(run)){
  if(movesHeld&&canMoveLive(step)&&!await movesFree(run))return false;
  const from=live;
  if(!from.slides.length)return;
  const target=from.index+step,start=verseRunStart(from.slides,from.index);
  if(target>=start&&target<from.slides.length){
   if(target===from.index)return;
   const sent=await stepScreen(run,{...from,index:target,clearText:false},from);if(!sent)return false;
   if(reveal&&stripMode()!=='live')$('.slide-card .live-pin')?.closest('.slide-card')?.scrollIntoView({block:'nearest',inline:'nearest'});
   if(!stands(sent))return overtaken(run,sent);
   continue;
  }
  const edge=step>0?from.slides.length-1:start;
  if(from.index!==edge){
   const leftover=target-edge;
   if(leftover)movesWaiting=Math.max(-20,Math.min(20,movesWaiting+leftover));
   const sent=await stepScreen(run,{...from,index:edge,clearText:false},from);if(!sent)return false;
   if(reveal&&stripMode()!=='live')$('.slide-card .live-pin')?.closest('.slide-card')?.scrollIntoView({block:'nearest',inline:'nearest'});
   if(!stands(sent))return overtaken(run,sent);
   continue;
  }
  const dir=Math.sign(step),slide=from.slides[from.index];
  if(!slide?.versePoint)return;
  const tr=liveVerseVersion(from,slide);
  if(!tr){toast('No more verses here: '+(slide.translation||'this version')+' cannot be looked up, so the '+(dir<0?'verse before':'next verse')+' was not loaded.');return;}
  const rest=step-dir;
  if(rest)movesWaiting=Math.max(-20,Math.min(20,movesWaiting+rest));
  const sent=await stepLiveVerse(run,dir,from,tr);if(!stands(sent))return overtaken(run,sent);
 }
}
// Showing the slide again waits for the steps in front of it, but never long: a link may have gone quiet. In the web studio
// what has been sent is on its own screen at once, and only OBS has still to answer.
async function stopMoves(){
 const going=isLocal?moving||goingUp?.done:movingRun?.up&&!movesWaiting?null:moving;if(!going)return;
 await Promise.race([going.catch(()=>{}),new Promise(r=>setTimeout(r,1500))]);
}
$('#importFile').addEventListener('change',async ev=>{
 const file=ev.target.files[0];if(!file)return;
 try{if(file.size>EXPORT_LIMIT)throw new Error('That file is too large (maximum 250 MB).');const raw=JSON.parse(await file.text());
  // Check the shows first, then restore their images, so a bad file stores nothing.
  const shows=raw?.format==='wordlight-library'?cleanLibrary(raw).shows:[],images=checkImages(raw?.images);
  const used=raw?.format==='wordlight-library'?[...backgroundAssetIds({shows})]:[assetId((raw?.draft||raw)?.backgroundAssetId)].filter(Boolean);
  await checkImported(used,images);
  await restoreImages(images);
  const count=mergeShows(library,raw);switchShow(library.activeShowId);
  toast(count+' show'+(count===1?'':'s')+' imported'+(images.length?' with '+images.length+' background image'+(images.length===1?'':'s'):'')+'. Existing shows and the audience screen were kept.');if($('#showsDialog').open)renderShows();}
 catch(err){toast(err.message||'That session could not be opened.');}ev.target.value='';
});
// Pressed again while the first press still waits for the same thing: it goes once, and this press only says so (null). It is
// asked for now, though, so a Hide pressed in between no longer stands over it.
let waitingSend=null;
const isWaiting=()=>waitingSend?.choice===choice&&unchanged(waitingSend.base);
async function waitOnce(base,arrival,song=null){
 if(isWaiting()){sendAsked=performance.now();Object.assign(waitingSend.base,base);toast(song&&guarded(song)?STILL_UNREAD:STILL_LOADING);return null;}
 const mine=waitingSend={choice,base},arrived=arrival();holdMoves(arrived,base.pressed);try{return await arrived;}finally{if(waitingSend===mine)waitingSend=null;}
}
const stillFinding=()=>lookupBusy||wordSearch?FINDING_PASSAGE:songSearch||addingSongs()?FINDING_SONG:'';
// Shift+Enter (or Alt+Enter) sends what is in the preview, after any song or verse still on its way has arrived.
// base: the screen as it stood when the operator asked, so a song still loading cannot undo a Hide made meanwhile.
async function sendPreview(base=screenNow()){
 // Previous and Next verse send the verse themselves.
 if(verseRun){sendAsked=verseRun.pressed=performance.now();verseRun.at=live.updated;verseRun.show=true;toast(STILL_LOADING);return false;}
 // What was asked for last is not in the preview yet, so what it still holds is not what this press is about.
 const early=versionLoad?versionLoad.unread&&FINDING_PASSAGE:!songState.peekBusy&&stillFinding();if(early){toast(early);return false;}
 // Set aside at the press, not once it has been waited for: a reference typed meanwhile is the next one.
 if(!isWaiting()&&(versionLoad||!songState.peekBusy&&previewsPassage()))setBoxAside();
 // Another version of the passage is on its way: it is waited for, and if it does not come, the old one is not sent.
 if(versionLoad){const why=await waitOnce(base,versionProblem);if(why===null)return false;if(why)return nothingSent(why,base);}
 else if(songState.peekBusy){
  const mine=choice,edits=songState.edits,opened=await waitOnce(base,()=>songState.peekBusy.then(ok=>ok!==false,()=>false),songState.peekHit);
  if(opened===null)return false;
  if(mine!==choice)return nothingSent(CHOSE_ELSE,base);
  if(!opened)return nothingSent(songState.edits!==edits?TYPED_ON:'the song did not open.',base);
  // Pressed before its words were there to read.
  if(guarded(songState.hit)){toast(CHECK_FIRST);return false;}
 }
 if(stillFinding()){toast(stillFinding());return false;}
 const active=previewDraft();
 if(!deckFor(active).length){toast('There is nothing in the preview to send.');return false;}
 return !!(await sendScreen(currentSnapshot(),base,sendInfo(active)));
}
// Shows a tab of the left column without touching the preview or the screen.
function showTab(next){
 if(tab===next)return;
 tab=next;
 if(!$('#panel')||!document.querySelector('.steps')){render();return;}
 document.querySelectorAll('.steps .step').forEach(b=>b.classList.toggle('active',b.dataset.tab===tab));
 $('#panel').scrollTop=0;renderedTab=tab;renderPanel();
}
// Puts the cursor in the Bible or song search box with its text selected. In an empty box the left and right arrows still
// move the screen until something is typed; with text in it they edit the text, and only a send gives them back.
function focusSearch(id){
 const el=id==='referenceLookup'||id==='songQuery'?$('#'+id):null;if(!el)return false;
 el.focus({preventScroll:true});el.select();
 if(el.value){disarmSearchArrows(el);if(id==='songQuery')songState.justSent=true;}else armSearchArrows(el);
 return document.activeElement===el;
}
// What the shortcuts in SHORTCUTS do. Returning false means the key was not for Wordlight.
// Quick jump puts the cursor back where it was once it has closed, which is just after a shortcut has moved it.
const closeThen=(d,then)=>{d.addEventListener('close',then,{once:true});d.close();};
// Quick jump and the shortcuts list step aside for a shortcut; another open window keeps it out.
function clearTheWay(){for(const d of openDialogs())if(d.id==='paletteDialog'||d.id==='shortcutsDialog')d.close();return !document.querySelector('dialog[open]');}
function shortcutSearch(which){
 previewAsked=false;
 // In any other window Ctrl+F is the browser's own search.
 const id=which==='songs'?'songQuery':'referenceLookup',palette=$('#paletteDialog');
 if(palette?.open)closeThen(palette,()=>focusSearch(id));
 if(!clearTheWay())return which==='songs';
 setLiveOnly(false,{focus:false});showTab(which);
 if(!focusSearch(id))toast('Song search needs the Wordlight companion. Connect OBS first.');
 return true;
}
// Ctrl+S in the song editor or Fix live lyric presses its Save button. Quick jump's >s never does (it has no key press).
function saveOpenEditor(){
 const d=openDialogs().find(d=>d.id==='songDialog'||d.id==='lyricDialog'),save=d?.querySelector('[data-action=song-editor-save],[data-action=song-fix-save]');if(!save)return false;
 clearTheWay();d.querySelector('.unsaved-bar')?.remove();save.click();return true;
}
function shortcutItem(dir,ev){
 // In a long text box and in a drop-down list Alt with an arrow is the box's own key.
 if(ev?.target.closest?.('textarea,select')||!clearTheWay())return false;
 if(liveOnly){toast(PREVIEW_HIDDEN);return true;}
 const show=activeShow(library),next=show.scenes[show.scenes.findIndex(s=>s.id===show.activeSceneId)+dir];
 if(!next){toast(dir>0?'This is the last item.':'This is the first item.');return true;}
 keepingFocus(()=>changeScene(next.id,{quiet:true}));
 const first=deckFor(draft)[0];if(first&&draft.previewId!==first.id){draft.previewId=first.id;remember();renderPreview();renderDeck();}
 previewAsked=true;toast('Previewing: '+next.name);return true;
}
function shortcutVersion(dir){
 if(!clearTheWay())return false;
 if(liveOnly){toast(PREVIEW_HIDDEN);return true;}
 const moved=cycleVersion(dir);if(moved)previewAsked=moved==='box'?false:'version';
 return true;
}
function shortcutLiveOnly(){if(clearTheWay())setLiveOnly(!liveOnly);return true;}
const NAMED_KEYS={'↑':'ArrowUp','↓':'ArrowDown'};
// Whether a key press is the one written in the list. On a Mac, Alt with a letter types another character, so the place
// of the key counts there too. AltGr types characters on many keyboards and is never Ctrl+Alt.
function pressed(ev,keys){
 const parts=keys.split('+'),key=parts.pop(),want=name=>parts.includes(name),symbol=key==='?'||key==='/';
 if(ev.getModifierState?.('AltGraph')||(ev.ctrlKey||ev.metaKey)!==want('Ctrl')||ev.altKey!==want('Alt')||!symbol&&ev.shiftKey!==want('Shift'))return false;
 if(NAMED_KEYS[key])return ev.key===NAMED_KEYS[key];
 return ev.key.toLowerCase()===key.toLowerCase()||(key==='/'&&ev.code==='Slash')||(want('Alt')&&ev.code==='Key'+key);
}
const WORKS_IN_TYPING=/^(Ctrl|Alt)\+|F\d$/;
function runShortcut(ev){
 for(const s of SHORTCUTS)for(const keys of s.run?s.keys:[]){
  if(!pressed(ev,keys))continue;
  if(!WORKS_IN_TYPING.test(keys)&&(ev.target.closest?.('input,textarea,select,[contenteditable=true]')||document.querySelector('dialog[open]')))return false;
  // A key held down counts once.
  if(!ev.repeat&&s.run(ev)===false)return false;
  ev.preventDefault();return true;
 }
 return false;
}
// Choosing or typing anything makes the cursor's own place count again for Shift+Enter (see previewAsked).
if(!isOutput){
 for(const name of ['input','pointerdown'])document.addEventListener(name,()=>{previewAsked=false;},true);
 document.addEventListener('keydown',ev=>{
  if(!previewAsked||ev.isComposing||ev.keyCode===229)return;
  if(ev.key!=='Enter'){if(!ev.altKey&&['Tab','ArrowUp','ArrowDown','Home','End','Escape'].includes(ev.key))previewAsked=false;return;}
  if(!ev.shiftKey&&!ev.altKey||ev.target.closest?.('#paletteDialog')){previewAsked=false;return;}
  if(liveOnly||document.querySelector('dialog[open]')||ev.shiftKey&&!ev.altKey&&ev.target.closest?.('textarea,[contenteditable=true]'))return;
  ev.preventDefault();ev.stopPropagation();if(!ev.repeat)sendFromKeys(ev.target);
 },true);
}
// Shift+Enter sends, and a search box it was pressed in lets the left and right arrows move the screen straight after.
function sendFromKeys(target){
 const val=target?.value;
 sendFocused(target).then(sent=>{
  const box=target?.id&&!target.isConnected?document.getElementById(target.id):target;
  if(sent&&(box?.id==='referenceLookup'||box?.id==='songQuery')&&document.activeElement===box&&box.value===val){armSearchArrows(box);if(box.id==='songQuery')songState.justSent=true;}
 }).catch(err=>toast(err.message));
}
// Quick jump and Send act on the preview, which Live only does not show, so nothing unseen can go on screen.
const PREVIEW_HIDDEN='The preview is hidden in Live only. Press Back to full Studio to use it.';
const MODAL_LOCK_DIALOGS='#paletteDialog[open],#songDialog[open],#pickerDialog[open],#settingsDialog[open],#showsDialog[open],#organizeDialog[open],#versionsDialog[open],#reviewDialog[open],#lyricDialog[open],#serviceLogDialog[open],#templateDialog[open]';
const armSearchArrows=el=>{if(el)el.dataset.slideArrows='1';};
const disarmSearchArrows=el=>{if(el?.dataset?.slideArrows)delete el.dataset.slideArrows;};
document.addEventListener('input',ev=>disarmSearchArrows(ev.target));
document.addEventListener('pointerdown',ev=>disarmSearchArrows(ev.target?.closest?.('#referenceLookup,#songQuery')));
document.addEventListener('focusout',ev=>disarmSearchArrows(ev.target));
function canArrowStepLive(ev){
 if(ev.isComposing||ev.keyCode===229)return false;
 if(ev.ctrlKey||ev.metaKey||ev.altKey||ev.shiftKey)return false;
 if(document.querySelector('dialog[open]'))return false;
 const target=ev.target;
 if(!target?.closest)return true;
 const editable=target.closest('input,textarea,select,[contenteditable=true]');
 if(!editable)return true;
 if(editable.matches('[contenteditable=true]'))return false;
 if(editable.tagName==='TEXTAREA')return editable.id==='captureLine'&&!editable.value;
 if(editable.tagName==='SELECT')return true;
 const type=(editable.type||'text').toLowerCase();
 if(['checkbox','button','submit','reset','color','file'].includes(type))return true;
 if(['range','number','date','time','datetime-local','month','week','radio'].includes(type))return false;
 if(editable.id==='referenceLookup'){
  if($('#bookSuggestions')&&!$('#bookSuggestions').hidden)return false;
  return editable.value===''||editable.dataset.slideArrows==='1';
 }
 if(editable.id==='songQuery')return editable.value===''||editable.dataset.slideArrows==='1';
 return false;
}
document.addEventListener('keydown',ev=>{
 if(ev.target?.dataset?.slideArrows&&(ev.key==='Backspace'||ev.key==='Delete'||ev.key==='Home'||ev.key==='End'||((ev.key==='ArrowLeft'||ev.key==='ArrowRight')&&(ev.shiftKey||ev.ctrlKey||ev.metaKey||ev.altKey))))disarmSearchArrows(ev.target);
 // Letters being put together by a keyboard's own input method are not shortcuts.
 if(ev.isComposing||ev.keyCode===229)return;
 if(!isOutput&&runShortcut(ev))return;
 if(document.querySelector(MODAL_LOCK_DIALOGS))return;
 // Esc leaves Live only, after anything open there (the scenes panel, a box or list with the cursor in it) has had it.
 if(ev.key==='Escape'&&liveOnly&&!isOutput&&!ev.defaultPrevented&&!document.querySelector('dialog[open]')&&obsScenePanel.hidden){
  ev.preventDefault();if(ev.repeat)return;
  if(ev.target.closest?.('input,textarea,select,[contenteditable=true]'))ev.target.blur();else setLiveOnly(false);
  return;
 }
 // In a multi-line box Shift+Enter still starts a new line, so only Alt+Enter sends from there.
 if(ev.key==='Enter'&&(ev.altKey||(ev.shiftKey&&!ev.target.closest?.('textarea,[contenteditable=true]')))&&!isOutput&&!document.querySelector('dialog[open]')){
  ev.preventDefault();if(ev.repeat)return;
  if(liveOnly&&!ev.target.closest?.('[data-action=live-deck-jump],[data-action=song-live-jump]'))toast(PREVIEW_HIDDEN);else sendFromKeys(ev.target);
  return;
 }
 // A clicker sends Page Up and Page Down, so they work from any box or list, except where text is being edited.
 if((ev.key==='PageDown'||ev.key==='PageUp')&&!ev.shiftKey&&!ev.ctrlKey&&!ev.altKey&&!ev.metaKey&&!isOutput&&!ev.target.closest('textarea:not(#captureLine),[contenteditable=true]')){ev.preventDefault();if(!ev.repeat)moveLive(ev.key==='PageDown'?1:-1,true);return;}
 // Left and Right arrows step the live slide from anywhere, including search boxes right after a send and dropdowns.
 if((ev.key==='ArrowRight'||ev.key==='ArrowLeft')&&canArrowStepLive(ev)){ev.preventDefault();if(!ev.repeat)moveLive(ev.key==='ArrowRight'?1:-1,true);return;}
 if(ev.target.closest('input,textarea,select,[contenteditable=true]'))return;
 if(ev.ctrlKey||ev.metaKey||ev.altKey)return;
 if(ev.target.closest('dialog[open]'))return;
 // A key held down (or a stuck clicker) counts once: it never runs through the slides or flashes the screen.
 if(ev.repeat&&/^(arrowright|arrowleft|pagedown|pageup| |b|m|f2|[1-9]|[cpgte])$/i.test(ev.key)){ev.preventDefault();return;}

 if(jumpToSongSection(ev.key)){ev.preventDefault();return;}
 // Space steps the screen forward, as in other presentation apps, whatever button was last clicked. In the open Setup
 // menu it presses the choice it is on.
 if(ev.key===' '&&!ev.target.closest('summary,#setupMenu[open] .setup-item')){ev.preventDefault();moveLive(1,true);return;}
 // B is needed here as well as in SHORTCUTS: the hosted presentation window runs this file and has no shortcuts of its own.
 if(ev.key==='ArrowRight'||ev.key==='PageDown'){ev.preventDefault();moveLive(1,true);}else if(ev.key==='ArrowLeft'||ev.key==='PageUp'){ev.preventDefault();moveLive(-1,true);}else if(ev.key.toLowerCase()==='b'){ev.preventDefault();if(ev.shiftKey)toggleBlackout();else toggleBlank();}
});

function fontOptions(value,follow=false){return (follow?'<option value="">Follow slide font</option>':'')+Object.entries(FONTS).map(([id,f])=>'<option value="'+id+'" '+(value===id?'selected':'')+'>'+f.name+'</option>').join('');}
let selectedTextPhrase='';
function restoreBibleHistory(index){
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
function applySlidePreset(presetId){
 const preset=SLIDE_PRESETS.find(p=>p.id===presetId);if(!preset)return;
 const s=activeTextSlide();
 if(!s){addTextSlide(preset.patch.layout||'content',{...preset.patch,preset:preset.id,markdown:true});return;}
 Object.assign(s,preset.patch,{preset:preset.id});
 remember();renderSlides();renderPreview();renderDeck();
}
function renderSlides(){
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
function addTextSlide(layout,fields={}){
 newChoice();clearSongScratch();
 const s=cleanTextSlide({id:crypto.randomUUID(),layout,markdown:fields.markdown!==undefined?fields.markdown:!fields.image,align:layout==='title'||layout==='quote'||layout==='statement'||layout==='announce'?'center':'left',...fields});
 // A text slide goes into the open item. From a Song item, a blank Presentation already in the show is used first, then
 // the item slides last went into (see itemForSlides). The screen is unchanged.
 const show=activeShow(library),blank=itemSummary(draft,deckFor(draft)).kind==='Song'?blankPresentation(show):null;
 if(blank){switchScene(show,blank.id);forgetItemEdits();draft=show.draft;draft.textSlides=[s];}
 else{
  try{openItemForSlides('Presentation');}catch(err){return toast(err.message);}
  draft.textSlides||=[];if(draft.textSlides.length>=200){render();return toast('This deck has reached 200 text slides.');}
  const scene=activeScene(show);if(isEmptyDraft(draft)&&autoName(scene.name))renameScene(show,scene.id,'Presentation');
  draft.textSlides.push(s);
 }
 summaryCache=new WeakMap();lastSlidesItem.set(show.id,show.activeSceneId);
 draft.previewId='text-'+s.id;tab='slides';selectedTextPhrase='';remember();render();
 if(fields.image)return true;
 // Ready to type: letters typed on the page itself would be shortcuts.
 $('#textHeading')?.focus();
}
function duplicateTextSlide(){duplicatePreviewSlide();}

function duplicatePreviewSlide(){
 const selected=deckFor(draft).find(s=>s.id===draft.previewId);if(!selected)return;
 try{
  const key=groupKey(selected),ids=copyGroups(draft,draft,[key]);
  const order=slideGroups(draft).map(g=>g.id).filter(id=>!ids.includes(id));order.splice(order.indexOf(key)+1,0,...ids);draft.slideOrder=order;
  newChoice();draft.previewId=ids[0];tab='slides';remember();render();toast('Slide duplicated. You can edit the copy independently.');
 }catch(err){toast(err.message);}
}

// Everything deleted from an item goes through here, so one Undo delete button brings back the last ten, one press at a
// time, whichever item is open by then.
function deleteFromItem(work){
 const show=activeShow(library),before=clone(draft);
 work();deletions.add({showId:show.id,sceneId:show.activeSceneId,before,after:draft});
 remember();render();
}
const undoAction=()=>({action:{label:'Undo',run:()=>undoDeleted()}});
function deleteTextSlide(){
 const s=activeTextSlide();if(!s)return;
 deleteFromItem(()=>removeGroups(draft,['text-'+s.id]));toast('Slide deleted.',undoAction());
}
// Undo opens the item the deletion came from and puts it back there. If that item is gone, it goes into the open one.
function undoDeleted(kind=''){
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
   Object.assign(draft,next);summaryCache=new WeakMap();remember();render();if($('#organizeDialog').open)renderOrganizer();
   toast('“'+entry.label+'” is back in '+activeScene(activeShow(library)).name+'. The screen is unchanged.');
  }catch(err){toast(err.message);}
  return;
 }
 render();toast('Nothing left to undo.');
}
function movePreparedSlide(delta){const s=deckFor(draft).find(x=>x.id===draft.previewId);if(!s)return;moveGroups(draft,[groupKey(s)],delta);remember();renderDeck();}
function markSelectedText(){if(!selectedTextPhrase)return toast('Select a word or phrase in the heading, subheading, or body first.');if(selectedTextPhrase.length>200)return toast('Select up to 200 characters for one phrase.');addWord(selectedTextPhrase);}

let lookupBusy=false;
let removedShow=null,organizerUndo=null,organizerSelection=new Set(),showSearch='';
function switchShow(id){
 const show=library.shows.find(s=>s.id===id);if(!show)return;
 clearSongScratch();songState.peekEntryId='';
 newChoice();++wordLookupId;library.activeShowId=id;draft=show.draft;
 selectedTextPhrase='';dictionary=[];organizerSelection.clear();deckSelection.clear();organizerUndo=null;deckSelecting=false;resetIntent();tab='slides';
 remember();render();
}
const drawnNavs=new WeakMap();
function liveVerseIsHere(screen=live){const slide=screen.slides[screen.index];return (slide?.type==='passage'||slide?.type==='study')&&deckFor(draft).some(s=>s.id===slide.id&&s.text===slide.text);}
function renderVerseNavigation(){
 const ready=!!(draft.verseRange||(draft.reference.trim()&&TRANSLATIONS.includes(draft.translation.toLowerCase())));
 const nav='<div class="verse-navigation"><button class="button" data-action="verse-prev" title="Puts the previous verse on the live screen" '+(!ready?'disabled':'')+'>'+icon('left')+'Prev verse</button><button class="button" data-action="verse-next" title="Puts the next verse on the live screen" '+(!ready?'disabled':'')+'>Next verse'+icon('chevron')+'</button></div>';
 const message=lookupBusy?'Loading verse…':!ready?'Look up a Bible reference to step through its verses.':draft.verseRange?'':'Steps from the reference and version labels. Pasted text will be replaced.';
 // The buttons are drawn again only when they change, so a live update never replaces one in the middle of a click.
 const panel=$('#panelVerseNav');
 if(panel){
  if(drawnNavs.get(panel)!==nav||!panel.firstElementChild){drawnNavs.set(panel,nav);panel.innerHTML=nav+'<p class="small-note"></p>';}
  const note=panel.lastElementChild;note.textContent=message;note.hidden=!message;
 }
 // Under LIVE they follow the verse on screen, whichever item is open here. The Bible panel's own pair is put away then,
 // so the same two buttons are never on the page twice.
 const bar=$('#verseNav'),own=liveVerseIsHere();
 if(bar){
  const step=(dir,name)=>'<button class="button" data-action="verse-'+dir+'" title="Puts the '+name+' verse on the live screen" '+((own?ready:canMoveLiveVerse(dir==='prev'?-1:1))?'':'disabled')+'>'+(dir==='prev'?icon('left')+'Prev verse':'Next verse'+icon('chevron'))+'</button>';
  const liveNav='<div class="verse-navigation">'+step('prev','previous')+step('next','next')+'</div>';
  if(drawnNavs.get(bar)!==liveNav){drawnNavs.set(bar,liveNav);bar.innerHTML=liveNav;}
  bar.hidden=!own&&!verseIsLive();
  if(panel)panel.hidden=!bar.hidden;
 }
 const lookup=$('#lookupButton');if(lookup)lookup.disabled=lookupBusy;
}
function keepPassage(){
 if(!draft.passage.trim())return toast('Look up or paste a passage first.');
 const source=cleanDraft(clone(draft));source.includePassage=true;
 try{const ids=copyGroups(source,draft,slideGroups(source).filter(g=>g.slides[0].type!=='text').map(g=>g.id));draft.previewId=ids[0]||draft.previewId;tab='slides';remember();render();toast('Passage kept as editable slides. You can now look up another passage.');}catch(err){toast(err.message);}
}
// Start Sunday: one click for a clean show with this Sunday's date. The show that was open stays in Shows as it is.
function startSunday(){
 const title=sundayTitle(),already=library.shows.find(s=>s.draft.title===title);
 if(already){switchShow(already.id);$('#showsDialog').close();toast('“'+title+'” was already started, so it is open now.');return;}
 if(library.shows.length>=MAX_SHOWS)throw new Error('Your library has reached 100 shows. Export and remove unused shows first.');
 const from=activeShow(library),show=sundayShow(from,{order:settings().sundayOrder});
 library.shows.push(show);switchShow(show.id);$('#showsDialog').close();
 toast('“'+title+'” is ready with '+show.scenes.length+' empty item'+(show.scenes.length===1?'':'s')+'. “'+(from.draft.title||'Untitled show')+'” is kept in Shows. The screen is unchanged.');
}
function sundayTools(){
 const order=settings().sundayOrder;
 return '<section class="sunday-start"><div><strong>'+e(sundayTitle())+'</strong><p class="small-note">'+(order.length?'Uses your saved Sunday order: ':'Uses the items of the show that is open, without last week’s slides: ')+e((order.length?order:serviceOrder(activeShow(library))).join(', '))+'.</p></div>'+
  '<div class="sunday-buttons">'+button('Start Sunday','start-sunday','plus','primary')+(isLocal?button(order.length?'Update saved order':'Save this order','save-sunday-order')+(order.length?button('Forget saved order','forget-sunday-order'):''):'')+'</div></section>';
}
async function saveSundayOrder(order){
 if(!await changeSettings({sundayOrder:order})){toast('The order was not saved. Try again.');return;}
 renderShows();
 toast(order.length?'Saved. Start Sunday now always uses these '+order.length+' items.':'Start Sunday now uses the items of the show that is open.');
}
function renderShows(){
 const dialog=$('#showsDialog');
 dialog.innerHTML=dialogHead('Shows','showsTitle','close-shows','Close shows')+sundayTools()+'<div class="show-library-tools">'+input('newShowName','','placeholder="e.g. Sunday service" maxlength="100" aria-label="New show name"')+button('Create show','new-show','plus')+'</div><div class="show-library-tools">'+input('showSearch',showSearch,'placeholder="Search shows…" aria-label="Search shows"')+button('Import shows','import','upload')+button('Export library','export-library','download')+(isLocal?button('Service log','service-log-open','book'):'')+'</div><p class="small-note">Saved '+(isLocal?'on this computer':'in this browser/profile')+'. Export the library for a backup or to move all shows to another computer.</p>'+(removedShow?button('Undo removed show','undo-show'):'')+'<div id="showList" class="show-list"></div>';
 $('#showSearch').addEventListener('input',ev=>{showSearch=ev.target.value;renderShowList();});
 $('#newShowName').addEventListener('keydown',ev=>{if(ev.key==='Enter')handleShowAction('new-show');});
 renderShowList();
}
const showOnAir=id=>live.showId===id&&!live.blank&&live.slides.length>0;
function renderShowList(){
 const shows=library.shows.filter(s=>s.draft.title.toLowerCase().includes(showSearch.toLowerCase()));
 $('#showList').innerHTML=shows.length?shows.map(s=>'<article class="show-row '+(s.id===library.activeShowId?'active':'')+'"><div class="show-symbol">'+icon('screen')+'</div><div class="show-details"><input class="input show-name" data-show-name="'+e(s.id)+'" value="'+e(s.draft.title)+'" maxlength="100" aria-label="Rename '+e(s.draft.title)+'"><p class="small-note">'+s.scenes.length+' item'+(s.scenes.length===1?'':'s')+(showOnAir(s.id)?' <span class="live-tag">'+airWord()+'</span>':'')+'</p></div><div class="show-row-actions">'+(s.id===library.activeShowId?'<span class="current-badge">Current</span>':'<button class="button" data-action="open-show" data-show-id="'+e(s.id)+'">Open</button>')+'<button class="button" data-action="duplicate-show" data-show-id="'+e(s.id)+'">Duplicate</button><button class="button quiet-danger" data-action="remove-show" data-show-id="'+e(s.id)+'" '+(library.shows.length===1?'disabled':showOnAir(s.id)?'disabled title="Cannot remove the show currently on air"':'')+'>Remove</button></div></article>').join(''):'<p class="empty-list">No shows match your search.</p>';
 document.querySelectorAll('[data-show-name]').forEach(el=>el.addEventListener('change',()=>{const s=library.shows.find(s=>s.id===el.dataset.showName);s.draft.title=el.value.trim()||'Untitled show';s.updated=Date.now();remember();render();renderShowList();}));
}
function openOrganizer(){
 organizerSelection.clear();organizerUndo=null;renderOrganizer();$('#organizeDialog').showModal();
}
function renderOrganizer(){
 const groups=slideGroups(draft);
 organizerSelection=new Set([...organizerSelection].filter(id=>groups.some(g=>g.id===id)));
 $('#organizeDialog').innerHTML=dialogHead('Organize slides','organizeTitle','close-organizer','Close slide organizer')+'<p class="hint">Select slides to move or copy together. Continuation pages stay with their slide. Every verse in a range can be selected and organized separately.</p><div class="organizer-toolbar"><label><input type="checkbox" id="selectAllSlides" '+(groups.length&&organizerSelection.size===groups.length?'checked':'')+'> Select all</label><span id="selectedCount"></span>'+button('Earlier','bulk-earlier')+button('Later','bulk-later')+button('Duplicate','bulk-duplicate')+button('Delete selected slides','bulk-remove','','danger')+(organizerUndo?button('Undo move','bulk-undo'):'')+(deletions.size?button('Undo delete','undo-preview'):'')+'</div><div class="organizer-transfer"><label for="copyDestination">Copy or move selected to</label><select id="copyDestination">'+destinationOptions()+'</select>'+button('Copy slides','bulk-copy')+button('Move slides','bulk-move')+'</div><div class="organizer-list">'+(groups.length?groups.map((g,i)=>'<div class="organizer-row"><label class="organizer-check"><input type="checkbox" data-group="'+e(g.id)+'" '+(organizerSelection.has(g.id)?'checked':'')+' aria-label="Select '+e(g.title)+'"><span class="index">'+String(i+1).padStart(2,'0')+'</span></label><div class="organizer-description"><strong>'+e(g.title)+'</strong><p>'+e(g.slides.map(s=>s.text).join(' ').slice(0,130))+'</p><span class="small-note">'+g.kind+' · '+g.slides.length+' screen'+(g.slides.length===1?'':'s')+'</span></div><button class="button" data-action="edit-group" data-group-id="'+e(g.id)+'">Edit</button></div>').join(''):'<p class="empty-list">This show is empty. Add a text slide or a Bible passage to get started.</p>')+'</div><p class="small-note">Copying a Bible block creates editable text slides, so a show can contain several passages.</p>';
 $('#selectAllSlides').addEventListener('change',ev=>{organizerSelection=new Set(ev.target.checked?groups.map(g=>g.id):[]);renderOrganizer();});
 document.querySelectorAll('[data-group]').forEach(el=>el.addEventListener('change',()=>{if(el.checked)organizerSelection.add(el.dataset.group);else organizerSelection.delete(el.dataset.group);updateOrganizerControls();}));
 updateOrganizerControls();
}
function updateOrganizerControls(){
 $('#selectedCount').textContent=organizerSelection.size+' selected';
 for(const action of ['bulk-earlier','bulk-later','bulk-duplicate','bulk-remove','bulk-copy','bulk-move'])for(const el of document.querySelectorAll('#organizeDialog [data-action="'+action+'"]'))el.disabled=!organizerSelection.size;
 const all=$('#selectAllSlides'),count=slideGroups(draft).length;all.checked=count>0&&organizerSelection.size===count;all.indeterminate=organizerSelection.size>0&&organizerSelection.size<count;
}
function handleShowAction(action,t){
 if(!['shows','close-shows','start-sunday','save-sunday-order','forget-sunday-order','new-show','open-show','duplicate-show','remove-show','undo-show','export-library','organize','close-organizer','bulk-earlier','bulk-later','bulk-duplicate','bulk-remove','bulk-undo','bulk-copy','bulk-move','edit-group'].includes(action))return false;
 try{
 if(action==='shows'){renderShows();$('#showsDialog').showModal();}
 else if(action==='close-shows')$('#showsDialog').close();
 else if(action==='start-sunday')startSunday();
 else if(action==='save-sunday-order')saveSundayOrder(serviceOrder(activeShow(library)));
 else if(action==='forget-sunday-order')saveSundayOrder([]);
 else if(action==='export-library'){remember();withImages(library,library.shows).then(file=>downloadJSON(file,'Wordlight-show-library'),err=>toast(err.message));}
 else if(action==='new-show'||action==='duplicate-show'){
  if(library.shows.length>=MAX_SHOWS)throw new Error('Your library has reached 100 shows. Export and remove unused shows first.');
  const source=action==='duplicate-show'?library.shows.find(s=>s.id===t.dataset.showId):null;
  const name=source?source.draft.title+' (copy)':$('#newShowName').value.trim()||'Untitled show';
  const show=source?copyShow(source,name):createShow(name);library.shows.push(show);switchShow(show.id);$('#showsDialog').close();toast('Show created. Add slides when ready.');
 }else if(action==='open-show'){switchShow(t.dataset.showId);$('#showsDialog').close();}
 else if(action==='remove-show'){
  if(library.shows.length<=1)throw new Error('Keep at least one show in your library.');
  if(showOnAir(t.dataset.showId))throw new Error('Cannot remove the show currently on air.');
  const index=library.shows.findIndex(s=>s.id===t.dataset.showId);removedShow={show:library.shows[index],index};library.shows.splice(index,1);
  if(library.activeShowId===removedShow.show.id)switchShow(library.shows[Math.min(index,library.shows.length-1)].id);else{remember();render();}
  renderShows();toast('Show removed from library. Undo is available here. The audience screen is unchanged.');
 }else if(action==='undo-show'){
  if(removedShow){if(library.shows.length>=MAX_SHOWS)throw new Error('Remove a show before restoring this one.');library.shows.splice(removedShow.index,0,removedShow.show);removedShow=null;remember();render();renderShows();}
 }else if(action==='organize')openOrganizer();
 else if(action==='close-organizer')$('#organizeDialog').close();
 else if(action==='edit-group'){
  const g=slideGroups(draft).find(g=>g.id===t.dataset.groupId);newChoice();draft.previewId=g.slides[0].id;tab=g.slides[0].song?'songs':g.slides[0].type==='text'?'slides':g.slides[0].note?'words':'passage';$('#organizeDialog').close();remember();render();
 }else if(action==='bulk-undo'){
  if(organizerUndo){
   draft=cleanDraft(organizerUndo.source);activeShow(library).draft=draft;
   // A move also put copies in another scene or show; put that destination back as it was.
   if(organizerUndo.target){const before=cleanDraft(organizerUndo.targetBefore);for(const key of Object.keys(organizerUndo.target))delete organizerUndo.target[key];Object.assign(organizerUndo.target,before);organizerUndo.targetShow.updated=Date.now();}
   organizerUndo=null;remember();render();if($('#organizeDialog').open)renderOrganizer();
  }
 }else{
  let notice='';const selected=[...organizerSelection];if(!selected.length)throw new Error('Select one or more slides first.');
  if(action==='bulk-earlier'||action==='bulk-later'){organizerUndo=null;moveGroups(draft,selected,action==='bulk-earlier'?-1:1);}
  if(action==='bulk-remove'){organizerUndo=null;deleteFromItem(()=>removeGroups(draft,selected));organizerSelection.clear();notice=selected.length+' item'+(selected.length===1?'':'s')+' deleted. Undo delete is available.';}
  if(action==='bulk-duplicate'){organizerUndo=null;organizerSelection=new Set(copyGroups(draft,draft,selected));}
  if(action==='bulk-copy'||action==='bulk-move'){
   const target=bulkDestination(t?.closest('.bulk-bar,.organizer-transfer')?.querySelector('select')?.value);
   if(!target)throw new Error('Choose a destination item or show first.');
   const before=action==='bulk-move'?{source:clone(draft),target:target.draft,targetBefore:clone(target.draft),targetShow:target.show}:null;
   const ids=copyGroups(draft,target.draft,selected);target.show.updated=Date.now();
   if(before){removeGroups(draft,selected);organizerSelection.clear();organizerUndo=before;notice=selected.length+' item'+(selected.length===1?'':'s')+' moved to '+target.label+'. Undo move puts them back.';}
   else{organizerUndo=null;notice=ids.length+' slide'+(ids.length===1?'':'s')+' copied to '+target.label+'.';}
  }
  lastCardClick=null;remember();render();if($('#organizeDialog').open)renderOrganizer();if(notice)toast(notice);
 }
 }catch(err){toast(err.message);}
 return true;
}

const timerAppearanceFields={fontSize:'timerFontSize',textColor:'timerTextColor',backgroundColor:'timerBackgroundColor',backgroundOpacity:'timerBackgroundOpacity',padding:'timerPadding',radius:'timerRadius',offsetX:'timerOffsetX',offsetY:'timerOffsetY'};
function timerFormAppearance(){
 const next={...cleanTimer(live.timer)};
 for(const [key,id] of Object.entries(timerAppearanceFields)){const el=$('#'+id);if(el)next[key]=el.value;}
 return cleanTimerAppearance(next);
}
function applyTimerAppearance(element,timer,scale=1){
 for(const [key,value] of Object.entries(timerAppearanceStyle(timer,scale))){
  if(key.startsWith('--'))element.style.setProperty(key,value);else element.style[key]=value;
 }
}
function timerAppearanceControls(timer){
 const number=(title,key,min,max)=>'<div>'+label(title,timerAppearanceFields[key])+input(timerAppearanceFields[key],timer[key],'type="number" min="'+min+'" max="'+max+'" step="1"')+'</div>';
 const color=(title,key)=>'<div>'+label(title,timerAppearanceFields[key])+input(timerAppearanceFields[key],timer[key],'type="color"')+'</div>';
 return '<p class="small-note">Changes go to the screen at once and do not restart the timer. Sizes are for the 1920 x 1080 screen.</p>'+
 '<div class="field-row">'+number('Text size (px)','fontSize',24,160)+number('Background opacity (%)','backgroundOpacity',0,100)+'</div>'+
 '<div class="field-row">'+color('Text color','textColor')+color('Background color','backgroundColor')+'</div>'+
 '<div class="field-row">'+number('Padding (px)','padding',0,60)+number('Corner rounding (px)','radius',0,80)+'</div>'+
 '<div class="field-row">'+number('Distance from side (px)','offsetX',0,300)+number('Distance from top / bottom (px)','offsetY',0,300)+'</div>';
}
// Where an overlay on this canvas is seen. An output page follows its own place (see cleanTimer). In the studio the
// lower third and graphics are OBS only, and the full-screen views stand for both the TV and OBS, so their overlay
// carries a "TV only" or "OBS only" tag when the timer shows in just one of them.
function timerOnCanvas(canvas,timer){
 if(isOutput)return isObsOutput?timer.onObs:timer.onScreen;
 if(!canvas.closest('#liveStage'))return false; // the preview shows the next slide, not the screen
 if(canvas.classList.contains('lower-canvas'))return timer.onObs;
 return timer.onScreen||timer.onObs;
}
function timerOnlyTag(timer){return timer.onScreen&&!timer.onObs?'Projector/TV only':!timer.onScreen&&timer.onObs?'OBS only':'';}
function timerPlaces(timer){return timer.onScreen&&timer.onObs?'on the projector/TV and in OBS':timer.onScreen?'on the projector/TV only, not in OBS':timer.onObs?'in OBS only, not on the projector/TV':'on neither the projector/TV nor OBS';}
function paintTimers(includeClosed=false){
 const allDialogs=includeClosed===true;
 // An output page with no timer showing has nothing to tick.
 if(isOutput&&!live.timer?.visible&&!document.querySelector('.timer-overlay,[data-graphics-timer]'))return;
 const timer=cleanTimer(live.timer),now=serverNow(),value=timerValue(timer,now),state=timerState(timer,now),formatted=formatTimer(timerSigned(timer,now));
 const appearance=cleanTimerAppearance(timer),appearanceJson=JSON.stringify(appearance);
 // warning near zero, expired at zero, over once a timer set to overrun is past zero (see timerState). The audience
 // outputs only turn red at and past zero; the amber warning is for the operator and the stage display.
 const paintState=(el,warn=true)=>{for(const name of ['warning','expired','over'])el.classList.toggle(name,state===name&&(warn||name!=='warning'));};
 for(const canvas of document.querySelectorAll('.stage-canvas')){
  if(canvas.classList.contains('graphics-canvas'))continue;
  let overlay=canvas.querySelector('.timer-overlay:not(.graphics-timer)');const visible=timer.visible&&!canvas.classList.contains('blank')&&timerOnCanvas(canvas,timer);
  if(!visible){overlay?.remove();continue;}
  if(!overlay){overlay=document.createElement('div');overlay.className='timer-overlay';canvas.append(overlay);}
  const position=canvas.classList.contains('lower-canvas')?timer.position.replace('bottom','top'):timer.position; // never over the lower third's band
  const look=appearanceJson+position;
  if(overlay.dataset.look!==look){applyTimerAppearance(overlay,timer);overlay.dataset.position=position;overlay.dataset.look=look;}
  const tag=isOutput||canvas.classList.contains('lower-canvas')?'':timerOnlyTag(timer);if((overlay.dataset.only||'')!==tag)overlay.dataset.only=tag;
  paintState(overlay,false);if(overlay.textContent!==formatted)overlay.textContent=formatted;
 }
 // Graphics timers: same clock and look; shown per the graphics settings of their canvas, never hidden by blanking.
 // Skip timers sitting inside closed dialogs so opening and closing Graphics once never costs work every second.
 for(const el of document.querySelectorAll('[data-graphics-timer]')){
  const dlg=el.closest('dialog');if(!allDialogs&&dlg&&!dlg.open)continue;
  const form=el.closest('[data-graphics-source]')?.dataset.graphicsSource==='form',settings=form?graphicsForm():live.graphics,shown=graphicsTimerShown(settings,form?{...timer,onObs:true}:timer,value,form?undefined:el.closest('.screen-graphics')?'screen':'obs');
  if(el.hidden!==!shown)el.hidden=!shown;
  const scale=cleanGraphics(settings).timer.size/appearance.fontSize,look=appearanceJson+scale;
  if(el.dataset.look!==look){applyTimerAppearance(el,timer,scale);el.dataset.look=look;}
  paintState(el,false);if(el.textContent!==formatted)el.textContent=formatted;
 }
 const timerDialogOpen=allDialogs||!!$('#timerDialog')?.open,graphicsDialogOpen=allDialogs||!!$('#graphicsDialog')?.open;
 if(timerDialogOpen||graphicsDialogOpen){
  const condition=state==='over'?'Over time':state==='expired'?'Finished':timer.mode==='until'?'Counting to '+timer.untilTime:timer.running?'Running':timer.mode!=='stopwatch'&&timer.valueMs===timer.durationMs||timer.mode==='stopwatch'&&!timer.valueMs?'Ready':'Paused';
  if(timerDialogOpen){
   const readout=$('#timerReadout');if(readout){const formApp=timerFormAppearance(),rLook=JSON.stringify(formApp);if(readout.dataset.look!==rLook){applyTimerAppearance(readout,formApp,0.6);readout.dataset.look=rLook;}if(readout.textContent!==formatted)readout.textContent=formatted;paintState(readout);readout.parentElement.classList.toggle('not-shown',!timer.visible||!!live.blank);}
   const status=$('#timerStatus');if(status){const sText=condition+' · '+(!timer.visible?'Overlay hidden'+(graphicsTimerShown(live.graphics,timer,value,'obs')?' · the Graphics timer is still showing in OBS':''):!live.slides.length?'Nothing is on the screen yet, so the timer has nowhere to show. Send a slide (for example a Welcome text slide) and the timer appears on it.':live.blank?'Overlay hidden because the screen is hidden. Close Timer and choose Show screen to bring both back.':'Overlay showing '+timerPlaces(timer));if(status.textContent!==sText)status.textContent=sText;}
  }
  if(graphicsDialogOpen){
   const gState=$('#gTimerState');if(gState&&gState.textContent!==condition+' · '+formatted)gState.textContent=condition+' · '+formatted;
  }
  paintSavedGraphicStates(allDialogs);
 }
 scheduleTimerTick(timer);
}
function showTimer(){
 const timer=cleanTimer(live.timer);
 $('#timerDialog').innerHTML=dialogHead('Timer','timerTitle','timer-close','Close timer')+
 '<div class="timer-live"><div class="timer-appearance-preview" title="Shown here at 60% size"><div id="timerReadout" class="timer-readout"></div></div><div><p id="timerStatus" aria-live="polite"></p><p id="timerClockNote" class="small-note status-error" hidden></p></div></div>'+
 '<div class="timer-row"><div>'+label('Mode','timerMode')+'<select id="timerMode"><option value="countdown" '+(timer.mode==='countdown'?'selected':'')+'>Countdown</option><option value="until" '+(timer.mode==='until'?'selected':'')+'>Count down to a time of day</option><option value="stopwatch" '+(timer.mode==='stopwatch'?'selected':'')+'>Stopwatch</option></select></div><div id="timerMinutesField">'+label('Duration (minutes)','timerMinutes')+input('timerMinutes',timer.durationMs/60000,'type="number" min="0.016667" max="1440" step="any"')+'</div><div id="timerUntilField">'+label('Time (this computer)','timerUntil')+input('timerUntil',timer.untilTime,'type="time"')+'</div><button class="button" data-action="timer-apply">Set new time</button></div>'+
 '<div class="timer-actions timer-transport">'+button('Start and show','timer-start','','primary')+button('Pause','timer-pause')+button('Reset','timer-reset')+button(timer.visible?'Hide overlay':'Show overlay',timer.visible?'timer-hide':'timer-show')+'</div><p class="small-note" id="timerStartNote"></p>'+
 '<div class="timer-places" role="group" aria-label="Show the timer on"><span class="label">Show on</span>'+settingRow('timerOnScreen','Projector/TV',timer.onScreen)+settingRow('timerOnObs','OBS (stream and recording)',timer.onObs)+'</div><p class="small-note">For a timer only the preacher sees, use Setup → Stage display.</p>'+
 '<div class="timer-row timer-options"><div>'+label('Warning (last seconds, 0 for none)','timerWarn')+input('timerWarn',timer.warnMs/1000,'type="number" min="0" max="3600" step="1"')+'</div><div>'+label('Position','timerPosition')+'<select id="timerPosition">'+[['top-right','Top right (clear of the words)'],['top-left','Top left'],['bottom-right','Bottom right (over the song name)'],['bottom-left','Bottom left (over the reference)']].map(([id,name])=>'<option value="'+id+'" '+(timer.position===id?'selected':'')+'>'+name+'</option>').join('')+'</select></div>'+settingRow('timerOverrun','Keep counting past zero',timer.overrun)+'</div>'+
 '<section class="timer-saved" data-saved-section hidden><h3 class="section-title">Saved graphics</h3><div data-saved-graphics="use"></div><p class="small-note">One press puts it on or takes it off. A saved countdown uses this same clock. Set these up in Graphics.</p></section>'+
 '<details class="timer-appearance"><summary>Appearance: size and colors</summary>'+timerAppearanceControls(timer)+'</details>';
 paintSavedGraphics();
 const showFields=()=>{const mode=$('#timerMode').value,until=mode==='until';$('#timerMinutesField').hidden=until;$('#timerUntilField').hidden=!until;$('#timerOverrun').closest('label').hidden=mode==='stopwatch';
  // A time-of-day timer follows the clock: it cannot pause, and saving a time starts it counting.
  const pause=$('#timerDialog [data-action=timer-pause]');if(pause)pause.hidden=until;
  $('#timerStartNote').textContent=until?'Follows the clock, so it cannot be paused.':'Hide overlay takes it off the screen without stopping it.';
  $('#timerDialog [data-action=timer-apply]').title=until?'Counts down to the new time straight away':'Resets the timer to this mode and duration without starting it';};
 $('#timerMode').addEventListener('change',showFields);showFields();
 for(const id of ['timerOnScreen','timerOnObs','timerPosition'])$('#'+id).addEventListener('change',()=>handleTimerAction('timer-places'));
 for(const id of ['timerWarn','timerOverrun',...Object.values(timerAppearanceFields)])$('#'+id)?.addEventListener('change',()=>handleTimerAction('timer-look'));
 for(const id of Object.values(timerAppearanceFields))$('#'+id).addEventListener('input',paintTimers);
 if(!$('#timerDialog').open)$('#timerDialog').showModal();paintTimers();paintClockNote();checkClock();
}
// Notes the companion's clock from one of its answers. sentAt is when it was asked.
function noteClock(at,sentAt){
 clockOffset=clockDifference(at,sentAt);paintClockNote();paintTimers();
 if(Math.abs(clockOffset)>3000&&!clockWarned&&!isOutput){clockWarned=true;toast(clockNote());}
}
function clockNote(){
 const off=Math.round(Math.abs(clockOffset)/1000),m=Math.floor(off/60),s=off%60;
 return 'This laptop’s clock is '+[m?m+' min':'',s||!m?s+' s':''].filter(Boolean).join(' ')+(clockOffset<0?' ahead of':' behind')+' the computer running Wordlight. Timers follow that computer.';
}
function paintClockNote(){const el=$('#timerClockNote');if(el){el.hidden=Math.abs(clockOffset)<=3000;el.textContent=el.hidden?'':clockNote();}}
// Asked again whenever the Timer opens, because a laptop's clock can be put right in the middle of a service.
async function checkClock(){
 if(!isLocal)return;
 const asked=Date.now();
 try{const s=await (await bgFetch('/api/state?only=live',{cache:'no-store'},4000)).json();if(retiredSessions.has(s.sessionId))return;noteClock(s.serverNow,asked);paintTimers();}catch{}
}
async function handleTimerAction(action){
 if(action==='timer'){showTimer();return;}if(action==='timer-close'){$('#timerDialog').close();return;}
 const now=serverNow();let timer=cleanTimer(live.timer);
 if(action==='timer-apply'||action==='timer-start'||action==='timer-reset'){
  const duration=Number($('#timerMinutes').value),mode=$('#timerMode').value,untilTime=$('#timerUntil').value,warn=Number($('#timerWarn').value);
  if(!Number.isFinite(warn)||warn<0||warn>3600){toast('Enter a warning time from 0 to 3,600 seconds.');return;}
  const options={overrun:$('#timerOverrun').checked,warnMs:Math.round(warn*1000)};
  if(mode==='until'){
   if(!/^\d\d:\d\d$/.test(untilTime)){toast('Enter the time of day, for example 10:00.');return;}
   if(mode!==timer.mode||untilTime!==timer.untilTime)timer={...timer,mode,untilTime,targetAt:nextOccurrence(untilTime,now)};
  }else{
   if(!Number.isFinite(duration)||duration<1/60||duration>1440){toast('Enter a duration from 1 second to 1,440 minutes.');return;}
   const durationMs=Math.round(duration*60000);
   if(mode!==timer.mode||durationMs!==timer.durationMs)timer=changeTimer({...timer,mode,durationMs,...options},'reset',now);
  }
  timer=cleanTimer({...timer,...options,...timerFormAppearance(),position:$('#timerPosition').value,onScreen:$('#timerOnScreen').checked,onObs:$('#timerOnObs').checked});
  // Start uses what is in the boxes, so a duration typed and then Start gives that duration.
  if(action==='timer-apply')timer=changeTimer(timer,'reset',now); // the button says it resets, so it always does
  if(action==='timer-start')timer=cleanTimer({...changeTimer(timer,'start',now),visible:true});
  if(action==='timer-reset')timer=changeTimer(timer,'reset',now);
 }else if(action==='timer-look'){
  const warn=Number($('#timerWarn').value);if(!Number.isFinite(warn)||warn<0||warn>3600)return;
  timer=cleanTimer({...timer,overrun:$('#timerOverrun').checked,warnMs:Math.round(warn*1000),...timerFormAppearance()});
 }else if(action==='timer-places'){
  const onScreen=$('#timerOnScreen').checked,onObs=$('#timerOnObs').checked;
  if(!onScreen&&!onObs){$('#timerOnScreen').checked=timer.onScreen;$('#timerOnObs').checked=timer.onObs;toast(timer.visible?'Keep one place ticked. To take the timer off everywhere, use Hide overlay'+(cleanGraphics(live.graphics).timer.visible?' and Graphics > Hide timer.':'.'):'Keep at least one place ticked.');return;}
  timer=cleanTimer({...timer,onScreen,onObs,position:$('#timerPosition').value});
 }
 else timer=changeTimer(timer,action.slice(6),now);
 if(!await publishChange({...live,timer}))return;
 if(action==='timer-apply'){showTimer();return;}
 const toggle=$('#timerDialog [data-action=timer-show],#timerDialog [data-action=timer-hide]');
 if(action==='timer-hide'&&graphicsTimerShown(live.graphics,timer,timerValue(timer,serverNow()),'obs'))toast('The overlay is hidden. The Graphics timer is still showing in OBS: Graphics > Hide timer takes it off.',{sticky:true});
 if(toggle){const shown=cleanTimer(live.timer).visible;toggle.dataset.action=shown?'timer-hide':'timer-show';toggle.textContent=shown?'Hide overlay':'Show overlay';}
 paintTimers();if($('#graphicsDialog')?.open)renderGraphicsPanel();
}
// Schedule timer repaints on exact second boundaries only while a timer is actually running (0 wakeups when idle).
let timerTickHandle=null;
function scheduleTimerTick(timer){
 clearTimeout(timerTickHandle);timerTickHandle=null;
 if(!timer.running||document.visibilityState==='hidden')return;
 const hasVisible=timer.visible||cleanGraphics(live.graphics).timer.visible||$('#timerDialog')?.open||$('#graphicsDialog')?.open;
 if(!hasVisible)return;
 const signed=timerSigned(timer,serverNow());
 const delay=signed>0&&timer.mode!=='stopwatch'?((signed%1000)||1000)+15:(1000-(Math.abs(signed)%1000))+15;
 timerTickHandle=setTimeout(paintTimers,Math.max(40,Math.min(1020,delay)));
}
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')paintTimers();});

// A fault in the first drawing must not stop the page reaching the companion further down.
try{render();}catch(err){console.error(err);}
if(recoveredLibrary)toast('Recovered your previous saved library. Export a backup from Shows.');
// Companion connection. Edits are always kept in this browser first; saveRevision counts edits and savedRevision the
// last edit the companion confirmed, so the companion copy is behind whenever they differ. One save runs at a time.
// (Older wording follows.) The companion copy is
// behind. A failed save is retried when the event stream reconnects (no polling), and on reconnect the newer of the
// browser and companion libraries wins, by the same rule as at startup.
let saveRevision=0,savedRevision=0,saveInFlight=false,events=null,connectTry=0;
const unsaved=()=>saveRevision!==savedRevision;
// The library save this tab last knew the companion had. Sent with each save so a stale tab is refused.
let serverSavedAt=0;
// Saves sent since the last one the companion confirmed, by id. Any of them may have arrived with only its answer lost.
const sentSaves=new Map();
// The last library both sides agreed on, kept across reloads: its time, when each of its shows last changed, and a mark
// of each item in them. A show that differs from this was changed in this tab, and the marks say which items. Times
// alone can't say that: a later edit may lack newer work.
const ACKED_KEY='wordlight-library-acked',showStamps=lib=>Object.fromEntries(lib.shows.map(s=>[s.id,Number(s.updated)||0]));
let acked=null;try{acked=JSON.parse(localStorage.getItem(ACKED_KEY));}catch{}
// A show that cannot be read gets no marks; its edits are then kept as a copy.
const marksOf=show=>{try{return showMarks(show);}catch{return null;}};
// A show that has not changed since the last agreed save keeps its marks, so a save marks only the show being edited.
const libraryMarks=(lib,reuse=false)=>Object.fromEntries(lib.shows.map(s=>[s.id,reuse&&acked?.marks?.[s.id]&&acked.shows[s.id]===Number(s.updated)?acked.marks[s.id]:marksOf(s)]));
function confirmSave(savedAt,shows,marks){
 serverSavedAt=Number(savedAt);sentSaves.clear();acked={savedAt:serverSavedAt,shows,marks};
 try{localStorage.setItem(ACKED_KEY,JSON.stringify(acked));}catch{}
}
let saveAbort=null;
async function flushLocalSave(){
 if(!isLocal||!unsaved()||saveInFlight)return;
 const revision=saveRevision,savedAt=library.savedAt,shows=showStamps(library),marks=libraryMarks(library,true),writeId=crypto.randomUUID();
 const ctrl=saveAbort=new AbortController();
 saveInFlight=true;let retryLater=true;sentSaves.set(writeId,{savedAt,shows,marks});
 try{await apiWrite({library,baseSavedAt:serverSavedAt,writeId},ctrl.signal);confirmSave(savedAt,shows,marks);savedRevision=Math.max(savedRevision,revision);localReachable=true;setSaveStatus(unsaved()?'Saving…':'Saved on this computer');}
 catch(err){
  // The companion holds a save from this tab and only the answer was lost. Carry on; a newer edit is sent next.
  const arrived=err.status===409?sentSaves.get(err.detail?.writeId):null;
  if(arrived){confirmSave(arrived.savedAt,arrived.shows,arrived.marks);if(arrived.savedAt===savedAt)savedRevision=Math.max(savedRevision,revision);localReachable=true;setSaveStatus(unsaved()?'Saving…':'Saved on this computer');return;}
  // Another studio saved first. This one takes the newer shows instead of wiping them, and puts its own edits into them.
  if(err.status===409){saveInFlight=false;await adoptServerLibrary();return;}
  // Stopped so that a Hide could go first. Nothing is wrong, and it goes again shortly.
  if(ctrl.signal.aborted){setSaveStatus('Saving…');return;}
  localReachable=false;retryLater=err.status!==413;setSaveStatus('Not saved to this computer yet · kept in this browser');}
 // A failed save is tried again every 5 s while changes are still unsaved, even if the live stream stays connected,
 // but not when the companion refused the library as too large (sending it again would only be refused again).
 finally{if(saveAbort===ctrl)saveAbort=null;saveInFlight=false;if(unsaved()&&(localReachable||retryLater)){clearTimeout(saveTimer);saveTimer=setTimeout(flushLocalSave,ctrl.signal.aborted?1500:localReachable?450:5000);}}
}
// What a show holds, without when it was saved.
const showContent=show=>JSON.stringify([show.draft,show.scenes,show.activeSceneId]);
// Shows changed in this tab since the last agreed library. A show the other side deleted, and this tab never touched,
// stays deleted. With no agreed library yet, only the words themselves can show a change: times can't, because an edit
// on an older copy can carry an older time.
function losingShows(mine,theirs){
 return mine.shows.filter(show=>{
  const other=theirs.shows.find(s=>s.id===show.id);
  if(!acked)return !other||showContent(show)!==showContent(other);
  const was=acked.shows[show.id];
  return was===undefined?!other:Number(show.updated)!==was;
 });
}
const COPY_NAME=' (copy from this tab)';
// Takes the companion's newer shows and puts this tab's unsaved edits into them, item by item. Only an edit that cannot
// go in (both studios changed the same item, or the show is gone) is kept as a copy of the show, so nothing typed is
// ever thrown away. This tab stays on the item and slide it was on.
async function adoptServerLibrary(){
 try{
  // A save from this tab that lands while the answer is on its way makes that answer old, so it is asked for again.
  let s,before;do{before=serverSavedAt;s=await (await bgFetch('/api/state',{cache:'no-store'},4000)).json();}while(serverSavedAt!==before);
  if(retiredSessions.has(s.sessionId))throw Object.assign(new Error('Answered by the run of Wordlight before this one.'),{stopped:true});
  const copyName=title=>title.endsWith(COPY_NAME)?title:title.slice(0,80)+COPY_NAME;
  const mine=library,next=cleanLibrary(s.library,s.draft),agreed=showStamps(next),marks=libraryMarks(next),edited=losingShows(mine,next),changed=[],merges=[];
  const here=activeShow(mine),openItem=here.activeSceneId,openMark=marksOf(here)?.items[openItem];let merged=false,sameItemOpen=false;
  for(const show of mine.shows){
   const at=next.shows.findIndex(x=>x.id===show.id),was=acked?.marks?.[show.id],isEdited=edited.includes(show);
   if(at<0){if(isEdited)changed.push(show);continue;}
   const base=isEdited?was:show===here?marksOf(show):null;
   if(!base){if(isEdited)changed.push(show);merges.push({at,show,result:next.shows[at]});continue;}
   const result=mergeShow(base,show,next.shows[at]);
   if(result.conflict)changed.push(show);
   if(result.changed)merged=true;
   merges.push({at,show,result:result.show});
  }
  for(const [i,show] of changed.entries())changed[i]=copyShow(show,copyName(show.draft.title));
  if(next.shows.some(x=>x.id===mine.activeShowId))next.activeShowId=mine.activeShowId;
  // The library holds 100 shows. Copies that do not fit are saved as a file at once (Import shows brings them back),
  // so no change is lost and the message never claims more than was kept.
  const room=Math.max(0,MAX_SHOWS-next.shows.length),copies=changed.slice(0,room),overflow=changed.slice(room);
  if(overflow.length){
   const kept={format:'wordlight-library',version:1,savedAt:Date.now(),activeShowId:overflow[0].id,shows:overflow};
   // With its images if they can be read; otherwise without them (they stay in this computer's image store).
   let file;try{file=await withImages(kept,overflow);}catch{file=kept;}
   try{downloadJSON(file,'Wordlight changes kept from this tab');}
   catch{setSaveStatus('Not saved: the library is full');toast('The library is full and your changed shows could not be saved as a file, so this tab kept them. Export them (Shows, Export library), remove some shows, then reload.');return;}
  }
  // The same show objects are kept, so an Undo made before the merge still acts on its show. So is the open item's draft
  // when its content has not changed: the panel stays as it is, and its boxes write to that draft.
  for(const {at,show,result} of merges){
   if(show===here&&result.activeSceneId===openItem&&openMark&&marksOf(result)?.items[openItem]===openMark){sameItemOpen=true;result.draft=Object.assign(show.draft,{title:result.draft.title});}
   next.shows[at]=Object.assign(show,result);
  }
  // Only the companion's own library is agreed. This tab's edits and copies are not on disk until a save says so, so a
  // second conflict keeps them too.
  confirmSave(next.savedAt||0,agreed,marks);next.shows.push(...copies);library=next;draft=activeShow(library).draft;savedRevision=saveRevision;summaryCache=new WeakMap();songState.peekEntryId='';
  if(copies.length||merged){library.savedAt=Math.max(Date.now(),Number(library.savedAt||0)+1);saveRevision++;clearTimeout(saveTimer);saveTimer=setTimeout(flushLocalSave,450);}
  try{saveLibrary(localStorage,library);}catch{}
  setSaveStatus(copies.length||merged?'Saving…':'Saved on this computer');
  // The panel is redrawn only if the item open here changed, so a box being typed in keeps its cursor.
  drawArrival(()=>render({panel:activeShow(library)!==here||!sameItemOpen}));
  if(overflow.length)toast('Another Wordlight tab saved newer changes and the library is full, so '+(overflow.length===1?'one of your changed shows was':overflow.length+' of your changed shows were')+' saved as a file in Downloads (“Wordlight changes kept from this tab”). Use Import shows to bring '+(overflow.length===1?'it':'them')+' back. Keep one tab open.');
  else if(copies.length)toast('The other Wordlight studio changed the same item. Its version is here, and yours is kept as “'+copies[0].draft.title+'”.');
 }catch(err){
  setSaveStatus('Reconnecting to local app…');
  if(err.stopped)setTimeout(reconcileWithCompanion,1500);else console.error(err);
 }
}
// The other studio saved. Follow it now, so the next edit here starts from its work. An item name being typed is left
// alone until it is finished. Saves that arrive while one is being followed are followed together, once, afterwards.
let following=false,followAgain=false;
async function followOtherStudio(saved){
 if(Number(saved.savedAt)<=serverSavedAt||sentSaves.has(saved.writeId))return;
 if(following){followAgain=true;return;}
 following=true;
 try{do{followAgain=false;while(saveInFlight||document.activeElement?.id==='itemName')await new Promise(r=>setTimeout(r,200));await adoptServerLibrary();}while(followAgain);}finally{following=false;}
}
// afterOutage: the companion restarted or the link came back, so a newer browser copy is the one to keep and save.
async function reconcileWithCompanion(afterOutage=false){
 // A slide that arrives while this answer is on its way may be newer than the answer, which then must not replace it.
 const liveBefore=live,asked=Date.now(),gen=++stateFetchGen,request={ctrl:new AbortController(),at:performance.now()};stateReads.add(request);
 try{
  let s;try{const r=await fetch(stateUrl(),{cache:'no-store',signal:AbortSignal.any([AbortSignal.timeout(4000),request.ctrl.signal])});if(!r.ok)throw new Error();s=await r.json();}finally{stateReads.delete(request);}
  // The clock too is that of a run that has ended.
  if(!noteServerSession(s.sessionId))return false;
  noteClock(s.serverNow,asked);
  const current=gen===stateFetchGen&&live===liveBefore;
  if(!isOutput&&(s.library||s.draft)){
   const serverLibrary=cleanLibrary(s.library,s.draft),server=Number(serverLibrary.savedAt||0),arrived=sentSaves.get(s.writeId);
   // A save from this tab arrived and only its answer was lost.
   if(arrived){confirmSave(arrived.savedAt,arrived.shows,arrived.marks);if(arrived.savedAt===library.savedAt)savedRevision=saveRevision;}
   // Same save on both sides: nothing to redraw, so the operator's cursor stays where it is.
   if(server===Number(library.savedAt)&&!unsaved())setSaveStatus('Saved on this computer');
   // Another writer moved the companion on. This tab follows it, with any edits waiting here put into the newer shows.
   else if(server>serverSavedAt)await adoptServerLibrary();
   // The companion is level or went back, for example after a restart from an older save. This tab's copy is the one to keep.
   else{if(server<serverSavedAt)serverSavedAt=server;if(afterOutage&&server<Number(library.savedAt))saveRevision++;if(unsaved())await flushLocalSave();else setSaveStatus('Saved on this computer');}
  }
  if(!isOutput)takeCameraOnly(s);
  // The library above may have taken a while, so whether the answer is still about now is judged again.
  if(retiredSessions.has(s.sessionId))return false;
  if(validLive(s.live)&&(serverRestarted||current&&live===liveBefore||Number(s.live.updated||0)>Number(live.updated||0)))takeLive(s.live);
  // This answer says nothing about the live stream: LIVE comes back only while that is open.
  if(streamOpen())setStreamLost(false);
  setOffline(false);settlePendingHide();
  return true;
 }catch{setSaveStatus(unsaved()?'Not saved to this computer yet · kept in this browser':'Reconnecting to local app…');return false;}
}
// A screen from Wordlight, shown here and kept for the next start of this page.
function takeLive(next){
 live=next;stateFetchGen++;serverRestarted=false;lastSyncedLive=Number(next.updated||0);cacheLive();
 if(isOutput)renderOutput();else{renderLive();syncDeckLivePin();paintLiveWords();}
}
// How long the live stream has been silent, by this computer's clock and by one that a clock change cannot move. A clock
// put back says nothing about the time since, so it counts as silence.
let lastEventAt=0,lastEventMono=0,eventWatchdog=null,streamHooksBound=false;
const SILENT_MS=8000,QUIET_MS=3500;
const heardStream=()=>{lastEventAt=Date.now();lastEventMono=performance.now();};
const silentFor=()=>{const wall=Date.now()-lastEventAt;return wall<-2000?Infinity:Math.max(wall,performance.now()-lastEventMono);};
// One attempt to connect at a time, and at most one more waiting.
let connecting=false,connectTimer=null,watchedAt=0;
function connectSoon(ms){clearTimeout(connectTimer);connectTimer=setTimeout(connectLocal,ms);}
function dropStream(){events?.close();events=null;localReachable=false;setStreamLost(true);setOffline(true);connectLocal();}
// Each ping says which screen is up ({u: its number, b: hidden, k: black, c: words cleared}). If that is not the one shown
// here, a change was missed: Wordlight is asked, and LIVE waits for the answer.
let pingAsking=false;
async function heardPing(text){
 let at=null;try{at=JSON.parse(text);}catch{}
 if(at&&!noteServerSession(at.sessionId))return;
 setOffline(false);
 const says=(value,here)=>value===undefined||!!value===!!here;
 const same=!at||at.u===undefined||!serverRestarted&&Number(at.u)===Number(live.updated||0)&&says(at.b,live.blank)&&says(at.k,live.blankBlack)&&says(at.c,live.clearText);
 if(same){setStreamLost(false);return;}
 if(pingAsking)return;
 pingAsking=true;const known=await reconcileWithCompanion();pingAsking=false;
 if(!known&&!publishing.size)setStreamLost(true);
}
// Wordlight sends something every 3 seconds, so 8 seconds of silence means the link is down (the church laptop's tunnel
// can die without the browser noticing). The stream is then opened again. An answer to a question would not do: it comes
// over another connection, and would leave a dead stream marked LIVE. After a sleep, one missed ping is enough.
function reviveLocalStream(){
 const now=Date.now(),slept=Math.abs(now-watchedAt)>10000;watchedAt=now;
 if(!isLocal||!events||events.readyState===EventSource.CLOSED||!lastEventAt)return;
 if(!isOutput&&document.visibilityState==='hidden')return;
 if(silentFor()>(slept?QUIET_MS:SILENT_MS))dropStream();
}
// Back in view, or the network is back: a link that has missed a ping is opened again now, not at the next look.
function wakeStream(){
 if(!isLocal||document.visibilityState==='hidden')return;
 if(!events||events.readyState===EventSource.CLOSED){connectLocal();return;}
 if(!streamOpen()||silentFor()>QUIET_MS)dropStream();
}
async function connectLocal(){
 if(connecting||!['localhost','127.0.0.1'].includes(location.hostname))return;
 connecting=true;clearTimeout(connectTimer);
 const asked=Date.now(),liveBefore=live,gen=++stateFetchGen;
 try{
  const r=await fetch(stateUrl(),{signal:AbortSignal.timeout(2500)});if(!r.ok)throw new Error('not ready');const s=await r.json();if(s.app!=='wordlight')return;
  if(!noteServerSession(s.sessionId))throw new Error('answered by an earlier run');
  connectTry=0;isLocal=true;localReachable=true;noteClock(s.serverNow,asked);
  if(companionPoll){clearInterval(companionPoll);companionPoll=null;}
  if(!isOutput){paintSavedGraphics();showAppInfo();refreshUpdates();startListeningHooks();setupServiceLog({toast});loadNotices();startGettingStarted();}
  if(!isOutput)takeCameraOnly(s);
  if(!isOutput&&(s.library||s.draft)){
   const serverLibrary=cleanLibrary(s.library,s.draft),server=Number(s.library?.savedAt||0),hasCopy=!libraryError&&Number(library.savedAt)>0,knownBase=!!acked;
   // Edits this tab made that the companion never confirmed, and whether it moved on without them.
   const edited=hasCopy&&(knownBase?Number(library.savedAt)!==acked.savedAt:losingShows(library,serverLibrary).length>0);
   const companionBehind=hasCopy&&(!server||(knownBase&&server<acked.savedAt)),companionMoved=!knownBase||server>acked.savedAt;
   serverSavedAt=server;libraryError='';
   if(companionBehind||(edited&&!companionMoved)){draft=activeShow(library).draft;try{saveLibrary(localStorage,library);}catch{}saveRevision++;setSaveStatus('Saving…');flushLocalSave();}
   else if(edited)await adoptServerLibrary();
   else{library=serverLibrary;draft=activeShow(library).draft;confirmSave(server,showStamps(library),libraryMarks(library));try{saveLibrary(localStorage,library);}catch{}setSaveStatus('Saved on this computer');}
  }
  // Whatever its number, unless a newer screen came while this was on its way.
  if(validLive(s.live)&&(serverRestarted||live===liveBefore&&gen===stateFetchGen||Number(s.live.updated||0)>=Number(live.updated||0))){live=s.live;stateFetchGen++;serverRestarted=false;lastSyncedLive=Number(s.live.updated||0);cacheLive();}
  // A slide that cannot be drawn must not stop the page from following the screens after it.
  try{drawArrival(render);}catch(err){console.error(err);}
  if(!isOutput&&!installedBibles)refreshInstalledBibles();
  if(events)events.close();
  const stream=new EventSource('/api/events?'+(isOutput?'view='+(isGraphics?'graphics':isLower?'lower':'output')+(isProjector?'&projector=1':isWindow?'&window=1':'')+'&':'')+'delta=1');
  events=stream;heardStream();
  stream.addEventListener('ping',ev=>{if(events!==stream)return;heardStream();heardPing(ev.data);});
  stream.onmessage=ev=>{if(events!==stream)return;heardStream();try{const data=JSON.parse(ev.data);if(!noteServerSession(data.sessionId))return;setOffline(false);setStreamLost(false);if(data.settings){if(isOutput)applySettings(data.settings);else receiveSettings(data.settings);}if(data.build)followBuild(data.build);if(data.reload==='projector'&&isProjector)reloadOutputWhenReady();if(typeof data.saveProblem==='boolean'&&!isOutput)showSaveProblem(data.saveProblem);if(!isOutput)takeCameraOnly(data);if(data.obs&&!isOutput){updateObsStatus(data.obs);paintLiveObsBar();}if(data.viewers&&!isOutput){companion={state:'connected',viewers:data.viewers};showCompanion();}if(data.libraryRestored&&!isOutput)followRestoredLibrary();if(data.librarySaved&&!isOutput)followOtherStudio(data.librarySaved);if(data.settings&&!isOutput)syncPinnedOnce();if(data.liveOp){if(!serverRestarted&&Number(data.liveOp.base)===Number(live.updated||0)){const applied=applyLiveOp(live,data.liveOp);if(applied&&validLive(applied)){takeLive(applied);return;}}if(serverRestarted||Number(data.liveOp.updated||0)>Number(live.updated||0))reconcileWithCompanion();return;}if(validLive(data.live)){const u=Number(data.live.updated||0);if(!serverRestarted&&u===lastSyncedLive&&u===Number(live.updated||0))return;if(serverRestarted||u>=Number(live.updated||0))takeLive(data.live);}}catch{}};
  stream.onerror=()=>{if(events!==stream)return;localReachable=false;streamLostSoon();setOffline(true);setSaveStatus(unsaved()?'Not saved to this computer yet · kept in this browser':'Reconnecting to local app…');if(stream.readyState===EventSource.CLOSED){events=null;connectSoon(1000);}};
  // The first open follows the startup load; later opens are reconnects, which reconcile and retry saves.
  let opened=false;stream.onopen=()=>{if(events!==stream)return;heardStream();localReachable=true;clearTimeout(streamLostTimer);streamLostTimer=null;if(opened){reconcileWithCompanion(true);if(!isOutput)loadNotices();}opened=true;};
  if(!eventWatchdog){watchedAt=Date.now();eventWatchdog=setInterval(reviveLocalStream,1500);}
  if(!streamHooksBound){streamHooksBound=true;document.addEventListener('visibilitychange',wakeStream);window.addEventListener('online',wakeStream);window.addEventListener('pagehide',()=>{clearTimeout(timerTickHandle);timerTickHandle=null;clearInterval(eventWatchdog);eventWatchdog=null;if(events){events.close();events=null;}});window.addEventListener('pageshow',ev=>{if(ev.persisted&&isLocal&&!events)connectLocal();});}
 }catch{
  // The companion may still be starting: retry with backoff (1 s, 2 s, then every 4 s), and stop once connected.
  // A connected page keeps its stream, which the browser reconnects by itself, unless the browser gave the stream up
  // (CLOSED: the companion answered with an error while restarting). Then the page retries here. Output pages keep
  // showing their last screen meanwhile.
  if(isLocal&&events&&events.readyState!==EventSource.CLOSED)return;connectTry++;connectSoon(Math.min(4000,1000*2**Math.min(5,connectTry-1)));
 }finally{connecting=false;}
}
connectLocal();
// A backup was restored (from Settings here or in another tab): the companion's shows replace this tab's, and the
// restored save counts as confirmed, so this tab does not save its older shows over it.
async function followRestoredLibrary(){
 clearTimeout(saveTimer);
 try{
  const r=await bgFetch('/api/state',{cache:'no-store'},5000);if(!r.ok)throw new Error('not ready');const s=await r.json();if(retiredSessions.has(s.sessionId))throw new Error('an earlier run');
  library=cleanLibrary(s.library,s.draft);draft=activeShow(library).draft;serverSavedAt=Number(library.savedAt)||0;
  confirmSave(serverSavedAt,showStamps(library),libraryMarks(library));savedRevision=saveRevision;summaryCache=new WeakMap();songState.peekEntryId='';
  try{saveLibrary(localStorage,library);}catch{}
  setSaveStatus('Saved on this computer');render();toast('Shows restored from backup.');
 }catch{toast('Shows were restored from a backup. Press F5 to see them.');}
}
// Pinned Bible versions used to live only in this browser. The first time the companion has none, this browser's list
// is shared, so the phone gets the same quick switches.
let pinnedSynced=false;
function syncPinnedOnce(){
 if(pinnedSynced||!isLocal)return;pinnedSynced=true;
 let saved=null;try{saved=localStorage.getItem(PINNED_KEY);}catch{}
 if(!saved||(settings().pinnedVersions||[]).length)return;
 const list=readPinned(localStorage);if(list.length)changeSettings({pinnedVersions:list});
}
// After an update, pages still open run the old code. Output pages load the new code themselves. The studio is only told,
// because it may be in the middle of an edit.
let buildSeen='',reloadTimer=null,reloadTries=0;
function followBuild(build){
 if(buildSeen&&build!==buildSeen){
  if(isOutput){reloadOutputWhenReady(build);return;}
  toast('Wordlight was updated. Press F5 when you have a moment.');
 }
 buildSeen=build;
}
// The slide on screen stays unless the new page and code really answer, so a failed reload never loses the picture.
// A transient failure while the server is still coming up retries with backoff instead of leaving OBS on old code.
async function reloadOutputWhenReady(targetBuild=''){
 clearTimeout(reloadTimer);reloadTimer=null;
 try{await freshPresentationFiles(location.href);if(targetBuild)buildSeen=targetBuild;reloadTries=0;location.reload();}
 catch{reloadTries++;reloadTimer=setTimeout(()=>reloadOutputWhenReady(targetBuild),Math.min(30000,3000*2**Math.min(3,reloadTries-1)));}
}

// Deck selection, bulk bar, double-click send and scenes.
function toggleDeckSelection(slideId){
 if(!deckFor(draft).some(s=>s.id===slideId))return;
 deckSelecting=true;lastCardClick=null;
 if(deckSelection.has(slideId))deckSelection.delete(slideId);else deckSelection.add(slideId);
 renderDeck();
}
// Removes page-level deletions and positions for pages whose text was just edited, since the pages change.
function forgetPages(prefix){
 const stale=id=>id.startsWith(prefix)&&/\d$/.test(id);
 draft.excludedSlides=(draft.excludedSlides||[]).filter(id=>!stale(id));draft.slideOrder=(draft.slideOrder||[]).filter(id=>!stale(id));
}
async function sendSlideToScreen(id,base=screenNow(),whole=false){
 const active=previewDraft();
 if(!deckFor(active).some(s=>s.id===id)){toast(ROW_GONE);return false;}
 // Pressed again on the same card while it waits for the other version.
 if(versionLoad&&active.previewId===id&&isWaiting())return sendPreview(base);
 active.previewId=id;pickedSlide(id);
 if(!songScratch)remember();
 keepingFocus(()=>{renderPreview();renderDeck();});
 // Another version of this passage is on its way: this verse goes in that one, as from anywhere else.
 if(versionLoad)return sendPreview(base);
 return !!(await sendScreen(currentSnapshot(id),base,sendInfo(active,id,whole)));
}
function destinationOptions(){
 const show=activeShow(library);
 return '<option value="">Choose an item or show…</option>'+
  show.scenes.filter(s=>s.id!==show.activeSceneId).map(s=>'<option value="scene:'+e(s.id)+'">Item: '+e(s.name)+'</option>').join('')+
  library.shows.filter(s=>s.id!==show.id).map(s=>'<option value="show:'+e(s.id)+'">Show: '+e(s.draft.title)+' ('+e(activeScene(s).name)+')</option>').join('');
}
function bulkDestination(value){
 const [kind,id]=String(value||'').split(/:(.*)/),show=activeShow(library);
 if(kind==='scene'&&id!==show.activeSceneId){const scene=show.scenes.find(s=>s.id===id),target=scene&&sceneDraft(show,id);return target?{draft:target,show,label:'item '+scene.name}:null;}
 if(kind==='show'&&id!==show.id){const other=library.shows.find(s=>s.id===id);return other?{draft:other.draft,show:other,label:other.draft.title+' ('+activeScene(other).name+')'}:null;}
 return null;
}
function renderBulkBar(){
 const el=$('#bulkBar');if(!el)return;
 const toggle=$('#deckSelectToggle');if(toggle){toggle.textContent=deckSelecting?'Done selecting':'Select slides';toggle.setAttribute('aria-pressed',String(deckSelecting));}
 if(!deckSelecting){el.innerHTML='';return;}
 const deck=deckFor(draft),ids=new Set(deck.map(s=>s.id));for(const id of [...deckSelection])if(!ids.has(id))deckSelection.delete(id);
 const none=deckSelection.size?'':' disabled',value=el.querySelector('select')?.value||'';
 el.innerHTML='<div class="bulk-bar" role="toolbar" aria-label="Selected slides"><strong>'+deckSelection.size+' of '+deck.length+' slide'+(deck.length===1?'':'s')+' selected</strong>'+
  '<button class="button" data-action="deck-all">Select all</button><button class="button" data-action="deck-clear"'+(deckSelection.size?'':' disabled')+'>Clear</button>'+
  '<button class="button" data-action="page-earlier"'+none+'>Earlier</button><button class="button" data-action="page-later"'+none+'>Later</button><button class="button" data-action="page-duplicate"'+none+'>Duplicate</button><button class="button danger" data-action="page-remove"'+none+'>Delete</button>'+
  (organizerUndo?'<button class="button" data-action="bulk-undo">Undo move</button>':'')+
  '<label class="bulk-destination"><span>To</span><select aria-label="Copy or move selected slides to">'+destinationOptions()+'</select></label><button class="button" data-action="page-copy"'+none+'>Copy</button><button class="button" data-action="page-move"'+none+'>Move</button>'+
  '<button class="button" data-action="deck-select">Done</button></div><p class="small-note bulk-note">Click slides to select them. Each slide is selected on its own, including each verse, each blank-line section and each continuation page. Copies become editable text slides. Organize slides works with whole items instead.</p>';
 const select=el.querySelector('select');if(select&&[...select.options].some(o=>o.value===value))select.value=value;
}
// Rundown: the show's items (stored as scenes) in order, in the left column. Choosing one changes the preview only;
// LIVE marks the item whose slide is on screen. Item actions are folded away under the list.
function liveItemId(show){return live.showId===show.id&&!live.blank?(live.sceneId||MAIN_SCENE):'';}
// The live slide's id only when the live screen came from this item; ids such as passage-0 repeat between items.
function liveSlideIdFor(){return liveInCurrentScene()?live.slides[live.index]?.id||'':'';}
// The current item uses the studio's cached deck; other items keep their summary until an action changes them.
// The item a passage or text slide last went into, for each show.
const lastSlidesItem=new Map();
// Opens the item the next passage or text slide belongs in, making one only when the show has none.
function openItemForSlides(kind){
 const show=activeShow(library),item=itemForSlides(show,kind,lastSlidesItem.get(show.id));
 if(!item){addItem(show,'');forgetItemEdits();}else if(item.id!==show.activeSceneId){switchScene(show,item.id);forgetItemEdits();}
 draft=show.draft;summaryCache=new WeakMap();lastSlidesItem.set(show.id,show.activeSceneId);
}
// Undo and selections belong to the item they were made in, so leaving it drops them.
function forgetItemEdits(){
 organizerSelection.clear();deckSelection.clear();organizerUndo=null;deckSelecting=false;lastCardClick=null;
}
function summaryOf(show,scene){
 if(scene.id===show.activeSceneId)return itemSummary(draft,deckFor(draft));
 let s=summaryCache.get(scene.draft);if(!s){s=itemSummary(scene.draft);summaryCache.set(scene.draft,s);}return s;
}
// After a new lookup in the item that is live, the screen still shows the old passage: the tag says "was live" then.
function liveStillIn(show,scene){
 const onScreen=live.slides[live.index];if(!onScreen)return true;
 const deck=scene.id===show.activeSceneId?deckFor(draft):deckFor(scene.draft);
 return deck.some(x=>x.id===onScreen.id&&x.text===onScreen.text);
}
// The caption under the preview says when it shows the very slide that is on screen, or when previewing a scratch song.
function updatePreviewCaption(){
 const cap=$('#previewCaption');if(!cap)return;
 if(songScratch){
  const tag='scratch:'+songScratch.song.id;
  if(cap.dataset.same!==tag){
   cap.dataset.same=tag;
   cap.innerHTML=icon('eye')+'<span>Previewing <strong>'+e(songScratch.song.title)+'</strong> · not in show</span> <button type="button" class="link-button" data-action="song-scratch-keep">+ Add item</button> <button type="button" class="link-button" data-action="song-scratch-close">Back</button>';
  }
  return;
 }
 const says=!live.blank&&live.clearText&&live.slides[live.index]?'Words cleared on screen':sameLiveVisual(deckFor(draft).find(x=>x.id===draft.previewId))?'Same as on screen':'Preview only';
 if(cap.dataset.same!==says){cap.dataset.same=says;cap.innerHTML=icon('eye')+'<span>'+says+'</span>';}
}
function renderSceneBar(){
 const el=$('#rundown');if(!el)return;
 // A live change can redraw the list while a row has focus; focus returns to the same row.
 const had=document.activeElement?.closest?.('#rundown [data-action]'),focusKey=had?had.dataset.action+'|'+(had.dataset.item||''):'';
 const show=activeShow(library),liveId=liveItemId(show),hiddenId=live.blank&&live.showId===show.id&&live.slides[live.index]?live.sceneId||MAIN_SCENE:'',scene=activeScene(show),current=summaryOf(show,scene);
 const many=show.scenes.length>1;
 const rows=show.scenes.map((s,idx)=>{
  const {kind,count}=summaryOf(show,s),selected=s.id===show.activeSceneId;
  const kindCls=kind.toLowerCase();
  const quick=many?'<span class="item-quick">'+(idx>0?'<button type="button" class="item-qbtn" data-action="item-row-up" data-item="'+e(s.id)+'" title="Move up" aria-label="Move '+e(s.name)+' up">↑</button>':'')+(idx<show.scenes.length-1?'<button type="button" class="item-qbtn" data-action="item-row-down" data-item="'+e(s.id)+'" title="Move down" aria-label="Move '+e(s.name)+' down">↓</button>':'')+'<button type="button" class="item-qbtn danger" data-action="item-row-remove" data-item="'+e(s.id)+'" title="Remove item" aria-label="Remove '+e(s.name)+'">×</button></span>':'';
  return '<li class="item-li'+(selected?' selected':'')+'"><button type="button" class="item-row'+(selected?' selected':'')+'" data-action="item-open" data-item="'+e(s.id)+'"'+(selected?' aria-current="true"':'')+' title="Click to preview · Double-click to send to screen"><span class="item-kind kind-'+kindCls+'">'+kindLabel(kind)+'</span><span class="item-name">'+e(s.name)+'</span><span class="item-count">'+count+'</span>'+(s.id===hiddenId?'<span class="item-hidden" title="This item is cued behind a hidden screen">'+(airState()==='stale'?airWord():live.blankBlack?'BLACK':'HIDDEN')+'</span>':s.id===liveId?(liveStillIn(show,s)?'<span class="item-live"'+(live.clearText?' title="Words cleared · background kept"':'')+'>'+airWord()+'</span>':'<span class="item-was-live" title="The screen still shows what was sent from this item before it changed">was live</span>'):'')+'</button>'+quick+'</li>';
 }).join('');
 const plan=current.kind==='Mixed'?planSplit(draft,liveSlideIdFor(show)):null;
 const split=!plan?'':plan.error?'<p class="small-note">'+e(plan.error)+'</p>':'<p class="small-note">Split into '+plan.pieces.length+' items: '+e(plan.pieces.map(p=>(p.kind==='Song'?p.name:p.kind)+' ('+p.count+')').join(', '))+'.</p>'+button('Split into items','item-split');
 const html='<div class="rundown-head"><h3 class="section-title">Items</h3><div class="rundown-head-actions">'+(liveId&&liveId!==show.activeSceneId&&show.scenes.some(s=>s.id===liveId)?button('Live item','item-live'):'')+button('New item','item-new','plus')+'</div></div>'+
  '<ol class="item-list">'+rows+'</ol>'+(itemUndo?.showId===show.id?button(itemUndo.label,'item-undo'):'')+
  '<details class="item-actions"'+(itemMenuOpen?' open':'')+'><summary>Item settings &amp; bulk style</summary>'+label('Item name','itemName')+input('itemName',scene.name,'maxlength="80"')+
  '<div class="item-buttons">'+button('Earlier','item-earlier')+button('Later','item-later')+button('Duplicate','item-duplicate')+'<button class="button" data-action="item-clear"'+(isEmptyDraft(draft)?' disabled':'')+' title="Clear slides from this item so it can hold a song, verse or presentation">Clear item</button><button class="button danger" data-action="item-remove"'+(show.scenes.length<2?' disabled':'')+'>Remove</button></div>'+split+
  '<div class="item-buttons">'+button('Apply design to all items','item-design-all')+button('Apply word styles to all','item-words-all')+'</div><p class="small-note">Click an item to preview; double-click to send its first slide straight to screen.</p></details>';
 if(el.firstElementChild&&html===lastRundownHtml)return;
 const listTop=el.querySelector('.item-list')?.scrollTop||0;
 lastRundownHtml=html;el.innerHTML=html;
 // The list keeps its scroll when redrawn and moves only enough to show the current item.
 el.querySelector('.item-list').scrollTop=listTop;revealCurrentItem();
 el.querySelector('.item-actions').addEventListener('toggle',ev=>{itemMenuOpen=ev.target.open;});
 $('#itemName').addEventListener('change',ev=>{const cur=activeShow(library);renameScene(cur,cur.activeSceneId,ev.target.value);remember();renderSceneBar();});
 if(focusKey){const [action,item]=focusKey.split('|');[...el.querySelectorAll('[data-action]')].find(b=>b.dataset.action===action&&(b.dataset.item||'')===item)?.focus({preventScroll:true});}
}
// After an action that changes items: the current draft may be another one, and other items' summaries may change.
// Scrolls only the Items list, and only as far as needed to show the current item (also after the window is resized).
function revealCurrentItem(){
 const list=$('#rundown .item-list'),row=list?.querySelector('.item-row.selected')?.parentElement;if(!row)return;
 if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop;else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;
}
window.addEventListener('resize',revealCurrentItem);
function afterItemChange(message){
 clearSongScratch();songState.peekEntryId='';
 const show=activeShow(library);draft=show.draft;summaryCache=new WeakMap();
 newChoice();++wordLookupId;organizerSelection.clear();deckSelection.clear();organizerUndo=null;deckSelecting=false;resetIntent();
 remember();render();if(message)toast(message);
}
function handleItemAction(action,t,ev){
 const show=activeShow(library),keep=(label,undo)=>{itemUndo={showId:show.id,label,undo};};
 try{
  if(action==='item-open'){
   const id=t.dataset.item,double=dblIntent('item:'+id,ev);
   if(double)sendItem(id);else changeScene(id,{quiet:true});
   return;
  }
  if(action==='item-row-up'||action==='item-row-down'){moveScene(show,t.dataset.item,action==='item-row-up'?-1:1);remember();renderSceneBar();return;}
  if(action==='item-row-remove'){const target=show.scenes.find(s=>s.id===t.dataset.item);if(!target||show.scenes.length<2)return;const name=target.name,removed=removeScene(show,target.id);keep('Undo remove',()=>restoreScene(show,removed));afterItemChange(name+' removed. Undo is under Items.');return;}
  if(action==='item-live'){const id=liveItemId(show);if(show.scenes.some(s=>s.id===id))changeScene(id,{quiet:true});return;}
  if(action==='item-new'){addItem(show,'');afterItemChange();return;}
  if(action==='item-duplicate'){const scene=addScene(show,activeScene(show).name+' copy',draft);switchScene(show,scene.id);afterItemChange('Item duplicated.');return;}
  if(action==='item-earlier'||action==='item-later'){moveScene(show,show.activeSceneId,action==='item-earlier'?-1:1);remember();renderSceneBar();return;}
  if(action==='item-clear'){
   if(isEmptyDraft(draft))return;
   const targetId=show.activeSceneId,name=activeScene(show).name,prev=clearItemDraft(show);
   keep('Undo clear',()=>{
    const sc=show.scenes.find(s=>s.id===targetId);if(!sc)return;
    if(show.activeSceneId===targetId)show.draft=clone(prev);else sc.draft=clone(prev);
    show.updated=Date.now();
   });
   afterItemChange(name+' cleared. Pick a song, verse or slide for it. Undo is under Items.');
   return;
  }
  if(action==='item-remove'){const name=activeScene(show).name,removed=removeScene(show,show.activeSceneId);keep('Undo remove',()=>restoreScene(show,removed));afterItemChange(name+' removed. Undo is under Items.');return;}
  if(action==='item-split'){const undo=splitItem(show,liveSlideIdFor(show));keep('Undo split',()=>undoSplit(show,undo));afterItemChange('Split into '+undo.pieceIds.length+' items.');return;}
  if(action==='item-design-all'){const before=applyDesignToAll(show);keep('Undo design for all items',()=>undoDesignToAll(show,before));afterItemChange('This design is now used in every item.');return;}
  if(action==='item-words-all'){const before=wordsToAll(show);keep('Undo word styles for all items',()=>undoWordsToAll(show,before));afterItemChange('These word styles are now in every item.');return;}
  if(action==='item-undo'&&itemUndo?.showId===show.id){const undo=itemUndo.undo;itemUndo=null;undo();afterItemChange('Undone.');}
 }catch(err){toast(err.message);}
}
function changeScene(id,opts={}){
 const show=activeShow(library);
 newChoice();const wasScratch=!!songScratch;clearSongScratch();songState.peekEntryId='';
 if(id===show.activeSceneId){if(wasScratch)render();return;}
 ++wordLookupId;switchScene(show,id);draft=show.draft;
 if(!['Song','Empty'].includes(itemSummary(draft,deckFor(draft)).kind))lastSlidesItem.set(show.id,show.activeSceneId);
 selectedTextPhrase='';dictionary=[];organizerSelection.clear();deckSelection.clear();organizerUndo=null;deckSelecting=false;lastCardClick=null;
 remember();render();
 if(!opts.quiet)toast(activeScene(show).name+' is in the preview.');
}
function handleDeckAction(action,t){
 if(!['deck-select','deck-all','deck-clear','page-earlier','page-later','page-duplicate','page-remove','page-copy','page-move','scene-new','scene-duplicate','scene-remove','scene-undo'].includes(action))return false;
 lastCardClick=null;
 try{
  const show=activeShow(library),selected=[...deckSelection];
  if(action==='deck-select'){deckSelecting=!deckSelecting;if(!deckSelecting)deckSelection.clear();renderDeck();}
  else if(action==='deck-all'){deckSelection=new Set(deckFor(draft).map(s=>s.id));renderDeck();}
  else if(action==='deck-clear'){deckSelection.clear();renderDeck();}
  else if(action.startsWith('page-')){
   if(!selected.length)throw new Error('Select one or more slides first.');
   let notice='';const many=n=>n+' slide'+(n===1?'':'s');
   if(action==='page-earlier'||action==='page-later'){organizerUndo=null;moveSlides(draft,selected,action==='page-earlier'?-1:1);}
   if(action==='page-duplicate'){organizerUndo=null;deckSelection=new Set(copySlides(draft,draft,selected));notice=many(selected.length)+' duplicated as editable text slides.';}
   if(action==='page-remove'){organizerUndo=null;deleteFromItem(()=>removeSlides(draft,selected));deckSelection.clear();notice=many(selected.length)+' deleted. Undo delete is available.';}
   if(action==='page-copy'||action==='page-move'){
    const target=bulkDestination(t?.closest('.bulk-bar')?.querySelector('select')?.value);if(!target)throw new Error('Choose a destination item or show first.');
    const before=action==='page-move'?{source:clone(draft),target:target.draft,targetBefore:clone(target.draft),targetShow:target.show}:null;
    copySlides(draft,target.draft,selected);target.show.updated=Date.now();summaryCache=new WeakMap();
    if(before){removeSlides(draft,selected);deckSelection.clear();organizerUndo=before;notice=many(selected.length)+' moved to '+target.label+'. Undo move puts them back.';}
    else{organizerUndo=null;notice=many(selected.length)+' copied to '+target.label+'.';}
   }
   remember();render();if(notice)toast(notice);
  }
  else if(action==='scene-new'||action==='scene-duplicate'){
   const scene=addScene(show,action==='scene-duplicate'?activeScene(show).name+' copy':'',action==='scene-duplicate'?draft:null);
   changeScene(scene.id);toast(action==='scene-duplicate'?'Saved as a new scene. The previous scene is kept as it was.':'New scene created. The screen is unchanged.');
  }else if(action==='scene-remove'){
   const name=activeScene(show).name;removedScene={showId:show.id,removed:removeScene(show,show.activeSceneId)};
   draft=show.draft;organizerSelection.clear();deckSelection.clear();organizerUndo=null;deckSelecting=false;remember();render();toast(name+' removed. Undo is available beside the scene list.');
  }else if(action==='scene-undo'){
   if(removedScene?.showId===show.id){restoreScene(show,removedScene.removed);removedScene=null;remember();renderSceneBar();toast('Scene restored.');}
  }
 }catch(err){toast(err.message);}
 return true;
}
// Book suggestions for the reference field. Local only; the chapter and verse typed so far are kept.
function setupBookAutocomplete(field){
 if(!field)return;
 field.insertAdjacentHTML('afterend','<ul id="bookSuggestions" class="book-suggestions" role="listbox" aria-label="Book suggestions" hidden></ul>');
 const list=$('#bookSuggestions');let books=[],active=-1;
 const close=()=>{list.hidden=true;books=[];active=-1;field.setAttribute('aria-expanded','false');if(verseMark<0)field.removeAttribute('aria-activedescendant');};
 const paint=()=>{
  list.innerHTML=books.map((b,i)=>'<li role="option" id="bookOption'+i+'" data-book-index="'+i+'" aria-selected="'+(i===active)+'"'+(i===active?' class="active"':'')+'>'+e(b.english)+(b.name!==b.english?' <span>'+e(b.name)+'</span>':'')+'</li>').join('');
  list.hidden=!books.length;field.setAttribute('aria-expanded',String(!!books.length));
  if(active>=0)field.setAttribute('aria-activedescendant','bookOption'+active);else field.removeAttribute('aria-activedescendant');
 };
 const update=()=>{books=suggestBooks(field.value).books;active=-1;paint();};
 const choose=i=>{const book=books[i];if(!book)return;field.value=withBook(field.value,book);close();field.focus();field.setSelectionRange(field.value.length,field.value.length);};
 field.addEventListener('input',()=>{markVerse(-1);update();});
 field.addEventListener('blur',()=>setTimeout(close,120));
 field.addEventListener('keydown',ev=>{
  // Keys typed while an input method is composing belong to the IME.
  if(ev.isComposing||ev.keyCode===229)return;
  const open=!list.hidden&&books.length>0;
  // Tab completes the highlighted book (or the first one) and keeps the chapter and verse; Shift+Tab moves focus as usual.
  if(ev.key==='Tab'&&!ev.shiftKey&&!ev.altKey&&!ev.ctrlKey&&!ev.metaKey){
   if(open){ev.preventDefault();choose(active>=0?active:0);return;}
   const full=completeBook(field.value);if(full){ev.preventDefault();field.value=full;close();field.setSelectionRange(full.length,full.length);return;}
  }
  // Verses found by their words are gone through with the arrows while the cursor stays here. Enter previews the marked
  // one and Shift+Enter sends it.
  if(!open&&!ev.ctrlKey&&!ev.metaKey&&verseRows().length){
   const count=verseRows().length;
   if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&!ev.altKey&&!ev.shiftKey){
    const step=ev.key==='ArrowDown'?1:-1;ev.preventDefault();
    markVerse(verseMark<0?(step>0?0:count-1):(verseMark+step+count)%count);return;
   }
   if(ev.key==='Enter'&&verseMark>=0){
    ev.preventDefault();ev.stopPropagation();if(ev.repeat)return;
    if(!ev.shiftKey&&!ev.altKey){openVerseResult(verseMark);return;}
    sendVerseResult(verseMark).then(sent=>{const box=$('#referenceLookup');if(sent&&box&&document.activeElement===box)armSearchArrows(box);}).catch(err=>toast(err.message));
    return;
   }
  }
  if((ev.key==='ArrowDown'||ev.key==='ArrowUp')&&!ev.altKey){if(!open){update();if(!books.length)return;}ev.preventDefault();active=(active+(ev.key==='ArrowDown'?1:-1)+books.length)%books.length;paint();}
  else if(ev.key==='Enter'){const send=ev.altKey||ev.shiftKey;if(ev.repeat){ev.preventDefault();ev.stopPropagation();return;}if(open&&active>=0&&!send){ev.preventDefault();choose(active);}else{
   ev.preventDefault();ev.stopPropagation();close();
   // An empty box has nothing of its own to send, so the preview goes, as from the song box.
   if(send&&!field.value.trim()){sendFromKeys(field);return;}
   // Words still being searched for may be found in several verses, and the box already holds the first of them.
   if(wordSearch){toast(FINDING_PASSAGE);return;}
   if(guessInBox()){showGuess();return;}
   // Shift+Enter on the reference and version already loaded sends the verse in the preview, not the start of the passage
   // again. With a song or a notice in the preview, the passage in the box is what goes.
   // Another version chosen for it, still loading or not, is waited for and keeps that verse.
   const want=wantedLookup();
   if(send&&previewsPassage()&&(!want||want.stay)&&field.value.trim().toLowerCase()===String(draft.reference).toLowerCase()&&(hasPassage()||currentKey()===$('#lookupTranslation')?.value)){dropSong();const val=field.value;sendVersion(screenNow()).then(sent=>{if(sent&&document.activeElement===field&&field.value===val)armSearchArrows(field);});return;}
   // Sent from the screen as it stood now: if it is hidden or changed while the passage loads, nothing is sent.
   const base=screenNow();
   const found=lookupPassage(),lookup=send?toSend(found):found,asked=field.value;
   lookup.then(async found=>{
    // Loading a passage updates the panel. Keep the cursor in the box with its text selected, so the
    // next reference can be typed straight away and no letter lands on the page as a shortcut (B hides the screen).
    // Left with Esc or a click meanwhile, it stays left, and B hides.
    const box=$('#referenceLookup'),typedOn=!!box?.dataset.waiting&&box.value!==asked;
    if(box&&!typedOn&&found!==false&&document.activeElement===box)box.select();
    if(!send)return;
    if(!found){sayDropped(found,base);return;}
    const sentValue=$('#referenceLookup')?.value,sent=await sendScreen(currentSnapshot(),base,sendInfo(previewDraft()));
    if(sent&&!typedOn){const refBox=$('#referenceLookup');if(refBox&&document.activeElement===refBox&&refBox.value===sentValue)armSearchArrows(refBox);}
   });
  }}
  else if(ev.key==='Escape'){ev.preventDefault();if(open)close();else ev.target.blur();}
 });
 // mousedown keeps focus in the field, so the blur handler does not close the list first.
 list.addEventListener('mousedown',ev=>{const item=ev.target.closest('[data-book-index]');if(item){ev.preventDefault();choose(Number(item.dataset.bookIndex));}});
}

// Lower third: settings dialog, windows and the studio's live view choice.
const lowerFields=[['height','Largest band height (px)','number',120,700],['width','Band width (%)','number',30,100],['bottom','Distance from bottom (px)','number',0,400],['side','Side margin (px)','number',0,400],['background','Background color','color'],['opacity','Background opacity (%)','number',0,100],['textColor','Text color','color'],['fontSize','Text size (px)','number',20,110]];
function lowerThirdURL(){return (isLocal?location.origin:'http://127.0.0.1:18765')+'/?view=lower&obs=1';}
function showLowerThirdDialog(){
 const lt=cleanLowerThird(live.lowerThird),field=([key,name,type,min,max])=>'<div>'+label(name,'lower-'+key)+input('lower-'+key,lt[key],'type="'+type+'"'+(type==='number'?' min="'+min+'" max="'+max+'" step="1"':''))+'</div>';
 const rows=[];for(let i=0;i<lowerFields.length;i+=2)rows.push('<div class="field-row">'+field(lowerFields[i])+field(lowerFields[i+1])+'</div>');
 $('#lowerDialog').innerHTML=dialogHead('Lower third','lowerTitle','lower-close','Close lower third settings')+
  '<p class="hint">The lower third shows the live slide in a band on a transparent background. One Send updates the full-screen output and the lower third together. Hide screen leaves the lower third fully transparent, and Lower third under LIVE takes it off without hiding the slide.</p>'+
  rows.join('')+'<div class="field-row"><div>'+label('Alignment','lower-align')+'<select id="lower-align">'+[['center','Centered'],['left','Left'],['right','Right']].map(([v,n])=>'<option value="'+v+'" '+(lt.align===v?'selected':'')+'>'+n+'</option>').join('')+'</select></div><div>'+label('Auto-hide after (seconds, 0 = stay on)','lower-autoHideSeconds')+input('lower-autoHideSeconds',lt.autoHideSeconds,'type="number" min="0" max="300" step="1"')+'</div></div>'+
  '<div class="body-tools"><label><input id="lower-fit" type="checkbox" '+(lt.fit?'checked':'')+'> Fit text to the band</label><label><input id="lower-showReference" type="checkbox" '+(lt.showReference?'checked':'')+'> Show reference and version</label><label><input id="lower-showSecond" type="checkbox" '+(lt.showSecond?'checked':'')+'> Show second Bible version</label></div>'+
  '<p class="small-note">With Fit on, Text size is the largest size used and long text gets smaller; if it still does not fit, the band grows upward instead of cutting text off. Auto-hide takes the band off after the chosen seconds and shows it again on the next slide.</p>'+
  '<div class="timer-actions"><button class="button primary" data-action="lower-apply">Apply lower third settings</button><button class="button" data-action="lower-window">Open lower third window</button><button class="button" data-action="lower-copy">Copy OBS lower third URL</button></div>'+
  '<div class="setup-panel"><h3>OBS setup</h3><p>Run the local companion, then add a Browser source: <code>'+e(lowerThirdURL())+'</code>, 1920 × 1080, placed above your video. Leave Local file off. Window Capture does not keep transparency, and OBS cannot sign in to the private web version.</p></div>';
 if(!$('#lowerDialog').open)$('#lowerDialog').showModal();
}
function lowerThirdFromForm(){
 const raw={...cleanLowerThird(live.lowerThird)};
 for(const [key] of lowerFields){const el=$('#lower-'+key);if(el)raw[key]=el.value;}
 raw.align=$('#lower-align')?.value;raw.fit=!!$('#lower-fit')?.checked;raw.showReference=!!$('#lower-showReference')?.checked;raw.showSecond=!!$('#lower-showSecond')?.checked;
 raw.autoHideSeconds=$('#lower-autoHideSeconds')?.value;raw.autoHidden=false;
 return cleanLowerThird(raw);
}
async function handleLowerAction(action){
 if(action==='live-view-full'||action==='live-view-lower'||action==='live-view-graphics'){liveView=action.slice(10);try{localStorage.setItem('wordlight-live-view',liveView);}catch{}renderLive();return;}
 if(action==='lower-toggle'){const lt=cleanLowerThird(live.lowerThird);await publishChange({...live,lowerThird:{...lt,visible:!lt.visible,autoHidden:false}});return;}
 if(action==='lower-open-settings'){showLowerThirdDialog();return;}
 if(action==='lower-close'){$('#lowerDialog').close();return;}
 if(action==='lower-window'){const w=window.open('./?view=lower','wordlight-lower-third','popup,width=1280,height=720');if(!w)toast('Allow pop-ups for this site to open the lower third window.');return;}
 if(action==='lower-copy'){try{await navigator.clipboard.writeText(lowerThirdURL());toast('Lower third URL copied. Use it in an OBS Browser source.');}catch{toast('Copy the lower third URL shown in the dialog.');}return;}
 if(action==='lower-apply'){if(await publishChange({...live,lowerThird:lowerThirdFromForm()})){liveView='lower';try{localStorage.setItem('wordlight-live-view',liveView);}catch{}renderLive();toast('Lower third settings applied. The full-screen output is unchanged.');}}
}

// Companion connection: the web studio sends live screens to the paired local companion; the local studio
// shows the pairing code. Status describes what the companion reports, not what OBS displays.
function companionText(){
 if(isLocal)return companion.state==='connected'?outputsText(companion.viewers):'';
 if(!pairing)return 'OBS not connected';
 return {connected:'Companion connected · '+describeViewers(companion.viewers),checking:'Checking companion…',offline:'Companion not reachable · outputs keep their last screen',unpaired:'Pairing code not accepted · enter the current code',stale:'Companion has a newer screen from another studio',error:companion.message||'Companion error'}[companion.state]||'';
}
function showCompanion(result){
 if(result)companion=result;
 const el=$('#companionStatus');if(el){
  const projector=isLocal&&companion.state==='connected'&&(companion.viewers?.projector||0)>0;
  if(projector)projectorSeen=true;
  const text=companionText(),html=isLocal&&companion.state==='connected'?outputsHtml(companion.viewers,!projector&&projectorSeen&&live.slides.length>0):
   text?outputChip(companion.state==='connected'?'ok':companion.state==='offline'||companion.state==='error'?'lost':'warn','OBS',text):'';
  if(drawnNavs.get(el)!==html){drawnNavs.set(el,html);el.innerHTML=html;}
  el.dataset.state=companion.state;
  // Present is the main button only until the projector is open; after that it is just there if it is needed.
  $('.top-actions [data-action=present]')?.classList.toggle('primary',!projector);
 }
 paintTally();
 const connect=$('#connectObs');if(connect)connect.hidden=isLocal||isOutput||companion.state==='connected'||companion.state==='checking';
 // The live bar says whether OBS is in the loop; redraw it when that changes.
 if(!isLocal&&!isOutput&&companion.state!==shownCompanionState){
  shownCompanionState=companion.state;renderLive();
  // Back online: reload what failed while the companion was away; the Bible panel says where lookups go.
  if(companion.state==='connected'){if(songState.error){forgetCompanionSongs();if(tab==='songs')renderSongs();}if(!installedBibles)refreshInstalledBibles();if(!nkjvState)refreshNKJV();}
  $('#lookupTranslation')?.dispatchEvent(new Event('nkjv-state'));
 }
 const state=$('#pairingState');if(state)state.textContent=companionText()||'Not connected.';
 const viewers=$('#pairingViewers');if(viewers&&isLocal)viewers.textContent=companion.state==='connected'?describeViewers(companion.viewers):'';
}
function forgetCompanionSongs(){songPreviewCache.clear();Object.assign(songState,{categories:null,items:[],total:0,error:'',selected:null,native:undefined,freeshow:undefined,highlight:0,highlightId:'',highlightMoved:false,shownFor:'',catalogPending:false,catalogBusy:false,catalogError:''});}
function forgetCompanionData(){installedBibles=null;nkjvState=null;designAssets=false;graphicsAssets=[];forgetCompanionSongs();if(tab==='songs')renderSongs();}
// The companion's screen as it is, so the next Send is made from it.
function showCompanionLive(remote){live=remote;bridge.saw(remote.updated);cacheLive();tellOtherTabs();renderLive();paintTimers();}
async function mirrorCompanionLive(){
 const before=live,remote=await companionLive(pairing,fetch,{based:true});
 // A Send made meanwhile wins over the copy.
 if(live!==before||pendingLive||bridge.busy||!validLive(remote))return;
 showCompanionLive(remote);
}
async function refreshCompanion(){
 if(isOutput)return;
 if(isLocal){
  try{const r=await bgFetch('/api/bridge/code',{cache:'no-store'},3000);const data=await r.json();companion={state:'connected',viewers:data.viewers};const bridgePanel=$('#bridgePanel');if(bridgePanel)bridgePanel.hidden=!(data.origins||[]).length;const code=$('#pairingCode');if(code)code.textContent=data.code;}catch(err){if(err.stopped)return;companion={state:'offline'};}
  showCompanion();return;
 }
 channel?.postMessage({type:'who'});
 if(!pairing){showCompanion({state:'unpaired'});return;}
 const result=await companionStatus(pairing);
 if(result.state!=='connected'){showCompanion(result);return;}
 // A Send is on its way: its own answer says how that went.
 if(bridge.busy){showCompanion(result);return;}
 // Back online: resend only a Send the user made while the companion was away, and only if it still belongs on its screen.
 if(pendingLive&&needsResend(pendingLive,result.liveUpdated,{seen:bridge.seen,safety:!!(pendingLive.blank||pendingLive.clearText)&&performance.now()-pendingAt<HIDE_RETRY_MS})){
  const sent=pendingLive;settleBridgeSend(sent,await bridge.push(sent));return;
 }
 pendingLive=null;showCompanion(result);
 // With nothing pending, the companion's screen is the real one. When its revision differs from the one shown here
 // (pairing, a reload, or a Send from the local studio, the phone or another web studio), fetch it once. This rides
 // on the regular status check, so the copy here can lag the screen by up to one check.
 if(Number(result.liveUpdated)!==Number(live.updated))await mirrorCompanionLive();else bridge.saw(result.liveUpdated);
}
async function handleCompanionAction(action){
 try{
  if(action==='companion-pair'){pairing=savePairing(localStorage,$('#pairingInput')?.value);pendingLive=null;bridge.reset();forgetCompanionData();companion={state:'checking'};showCompanion();await refreshCompanion();if(companion.state==='connected')toast('Connected to the companion.');}
  else if(action==='companion-forget'){forgetPairing(localStorage);pairing=null;pendingLive=null;bridge.reset();forgetCompanionData();showCompanion({state:'unpaired'});showHelp();}
  else if(action==='companion-rotate'){const r=await bgFetch('/api/bridge/code',{method:'POST'},8000);if(!r.ok)throw new Error((await r.json()).error);await refreshCompanion();toast('New code made. The web studio needs the new code.');}
 }catch(err){toast(err.message);}
}
// In local mode, viewer counts arrive live over SSE (/api/events); only the hosted web studio polls every 5 s.
if(!isOutput){companionPoll=setInterval(()=>{if(isLocal){clearInterval(companionPoll);companionPoll=null;return;}refreshCompanion();},5000);setTimeout(refreshCompanion,800);}

// Passage picker: book grid by section, then chapter and verse grids side by side. Uses the local verse table only.
const picker={book:'',chapter:0,selection:null,filter:''};
function pickerTranslation(){return $('#lookupTranslation')?.value||currentKey()||'kjv';}
function openPicker(){
 if(!picker.book){const current=draft.bibleVerses?.[0];if(current){picker.book=current.bookId;picker.chapter=current.chapter;}}
 renderPicker();if(!$('#pickerDialog').open)$('#pickerDialog').showModal();$('#pickerFilter')?.focus();
}
// The books under eight plain headings; the two sets of prophets and of letters are shown together.
const PICKER_GROUPS=[['Law',['law']],['History',['history']],['Poetry',['poetry']],['Prophets',['major','minor']],['Gospels',['gospels']],['Acts',['acts']],['Epistles',['paul','general']],['Revelation',['revelation']]];
function renderPicker(){
 const dialog=$('#pickerDialog');if(!dialog)return;
 const focusKey=document.activeElement?.closest?.('#pickerDialog')?(['pickerBook','pickerChapter','pickerVerse'].map(k=>document.activeElement.dataset?.[k]&&k+':'+document.activeElement.dataset[k]).find(Boolean)||(document.activeElement.id==='pickerFilter'?'filter':'')):'';
 const books=pickerBooks(),matches=new Set(picker.filter?matchingBooks(picker.filter,66).map(b=>b.id):books.map(b=>b.id)),tr=pickerTranslation();
 const book=books.find(b=>b.id===picker.book),sel=picker.selection,inRange=(c,v)=>{if(!sel?.start)return false;const s=sel.start,e=sel.end||sel.start,n=c*1000+v;return n>=s.chapter*1000+s.verse&&n<=e.chapter*1000+e.verse;};
 const reference=book?(sel?selectionReference(book.id,sel):picker.chapter?chapterReference(book.id,picker.chapter):''):'';
 const recent=readRecent(localStorage);
 const recentRow=recent.length?'<div class="picker-recent"><span class="small-note">Recent (double-click sends)</span>'+recent.map((r,i)=>'<button type="button" class="note-chip" data-action="picker-recent" data-picker-recent="'+i+'" title="Click to preview · Double-click to send">'+e(r.reference)+' <small>'+e(r.translation.toUpperCase())+'</small></button>').join('')+'</div>':'';
 dialog.innerHTML=dialogHead('Choose a passage','pickerTitle','picker-close','Close passage picker','<input id="pickerFilter" class="input picker-filter" value="'+e(picker.filter)+'" placeholder="Type a book: jn, 1 cor, luku…" aria-label="Filter books" autocomplete="off"><span class="version-badge" title="Bible version chosen in the Bible tab">'+e(tr.toUpperCase())+'</span>')+
  '<div class="picker-books" role="group" aria-label="Books">'+PICKER_GROUPS.map(([name,sections])=>'<div class="picker-section"><span class="picker-group-name">'+name+'</span>'+books.filter(b=>sections.includes(b.section)).map(b=>'<button type="button" class="book-chip'+(b.id===picker.book?' active':'')+(matches.has(b.id)?'':' dim')+'" data-action="picker-book" data-picker-book="'+b.id+'" title="'+e(b.english+(b.name!==b.english?' · '+b.name:''))+'" aria-pressed="'+(b.id===picker.book)+'">'+e(b.short)+'</button>').join('')+'</div>').join('')+'</div>'+
  '<div class="picker-body"><div><h3>'+(book?e(book.english)+' · chapter':'Chapter')+'</h3><div class="picker-grid" role="group" aria-label="Chapters">'+(book?Array.from({length:book.chapters},(_,i)=>'<button type="button" class="'+(picker.chapter===i+1?'active':'')+'" data-action="picker-chapter" data-picker-chapter="'+(i+1)+'" aria-pressed="'+(picker.chapter===i+1)+'">'+(i+1)+'</button>').join(''):'<p class="small-note">Choose a book.</p>')+'</div></div>'+
  '<div><h3>Verse</h3><div class="picker-grid" role="group" aria-label="Verses">'+(book&&picker.chapter?Array.from({length:versesIn(book.id,picker.chapter,tr)},(_,i)=>{const v=i+1,edge=sel?.start&&((sel.start.chapter===picker.chapter&&sel.start.verse===v)||(sel.end&&sel.end.chapter===picker.chapter&&sel.end.verse===v));return '<button type="button" class="'+(edge?'edge':inRange(picker.chapter,v)?'range':'')+'" data-action="picker-verse" data-picker-verse="'+v+'" aria-pressed="'+inRange(picker.chapter,v)+'">'+v+'</button>';}).join(''):'<p class="small-note">Choose a chapter.</p>')+'</div></div></div>'+
  recentRow+'<p class="small-note picker-hint">Click a verse to pick it, then another for a range. Double-click a verse, or press Shift+Enter, to send.</p><div class="picker-footer"><strong id="pickerReference">'+e(reference||'No passage chosen')+'</strong>'+button('Clear','picker-clear')+'<button class="button" data-action="picker-load"'+(reference?'':' disabled')+'>Load preview</button><button class="button send-primary" id="pickerSend" data-action="picker-send"'+(reference?'':' disabled')+'>'+icon('arrow')+(reference&&!sel?'Send chapter':'Send to screen')+'</button></div>';
 const filter=$('#pickerFilter');
 filter.addEventListener('input',()=>{picker.filter=filter.value;renderPicker();});
 filter.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();const first=matchingBooks(filter.value,1)[0];if(first){picker.book=first.id;picker.chapter=0;picker.selection=null;picker.filter='';renderPicker();dialog.querySelector('[data-picker-chapter]')?.focus();}}});
 if(focusKey==='filter'){filter.focus();filter.setSelectionRange(filter.value.length,filter.value.length);}
 else if(focusKey){const [k,v]=focusKey.split(':');dialog.querySelector('[data-'+k.replace(/[A-Z]/g,c=>'-'+c.toLowerCase())+'="'+v+'"]')?.focus();}
}
// Arrow keys move between buttons of the same grid, row by row.
document.addEventListener('keydown',ev=>{
 const button=ev.target.closest?.('#pickerDialog .picker-grid button,#pickerDialog .picker-books button');if(!button||!ev.key.startsWith('Arrow'))return;
 const grid=button.closest('.picker-grid,.picker-books'),items=[...grid.querySelectorAll('button')],i=items.indexOf(button);
 const columns=Math.max(1,items.filter(b=>b.offsetTop===items[0].offsetTop).length);
 const next=items[{ArrowRight:i+1,ArrowLeft:i-1,ArrowDown:i+columns,ArrowUp:i-columns}[ev.key]];
 if(next){ev.preventDefault();next.focus();}
});
async function loadPickedReference(reference,translation,send=false){
 $('#pickerDialog').close();
 if(tab!=='passage'){tab='passage';render();}
 const select=$('#lookupTranslation');if(select&&translation&&[...select.options].some(o=>o.value===translation)&&select.value!==translation){select.value=translation;select.dispatchEvent(quietChange());}
 const field=$('#referenceLookup');if(field)field.value=reference;
 const base=screenNow(),lookup=lookupPassage();
 return send?sendFound(lookup,base):(await lookup,false);
}
const pickedReference=()=>picker.selection?selectionReference(picker.book,picker.selection):chapterReference(picker.book,picker.chapter);
// Shift+Enter (or Alt+Enter) anywhere in the picker loads the chosen passage and sends it to the screen.
$('#pickerDialog').addEventListener('keydown',ev=>{
 if(ev.key!=='Enter'||!(ev.shiftKey||ev.altKey))return;
 // On a Recent button it sends that passage, in the version it was read in.
 const chip=ev.target.closest?.('[data-picker-recent]'),recent=chip&&readRecent(localStorage)[Number(chip.dataset.pickerRecent)];
 if(recent){ev.preventDefault();ev.stopPropagation();loadPickedReference(recent.reference,recent.translation,true);return;}
 const ref=pickedReference();if(!ref)return;
 ev.preventDefault();ev.stopPropagation();loadPickedReference(ref,undefined,true);
});
function handlePickerAction(action,t,ev){
 if(action==='picker-open'){openPicker();return;}
 if(action==='picker-close'){$('#pickerDialog').close();return;}
 if(action==='picker-book'){if(picker.book!==t.dataset.pickerBook){picker.book=t.dataset.pickerBook;picker.chapter=0;picker.selection=null;}renderPicker();return;}
 if(action==='picker-chapter'){picker.chapter=Number(t.dataset.pickerChapter);renderPicker();return;}
 if(action==='picker-verse'){
  const v=Number(t.dataset.pickerVerse);
  if(!ev.shiftKey&&dblIntent('picker-verse:'+picker.book+':'+picker.chapter+':'+v,ev)){
   picker.selection={start:{chapter:picker.chapter,verse:v},end:{chapter:picker.chapter,verse:v}};
   const ref=pickedReference();if(ref)loadPickedReference(ref,undefined,true);
   return;
  }
  picker.selection=pickVerse(picker.selection,{chapter:picker.chapter,verse:v},ev.shiftKey);renderPicker();return;
 }
 if(action==='picker-clear'){picker.selection=null;renderPicker();return;}
 if(action==='picker-load'||action==='picker-send'){const ref=pickedReference();if(ref)loadPickedReference(ref,undefined,action==='picker-send');return;}
 if(action==='picker-recent'){
  const idx=Number(t.dataset.pickerRecent),r=readRecent(localStorage)[idx];if(!r)return;
  loadPickedReference(r.reference,r.translation,dblIntent('picker-recent:'+idx,ev));
 }
}

// Songs: search the song library by any lyric line and FreeShow by title, through the local companion, and copy a song into the show.
async function songApi(path,signal){const combined=signal?AbortSignal.any([AbortSignal.timeout(8000),signal]):AbortSignal.timeout(8000);const r=await localFetch(path,{cache:'no-store',signal:combined});const data=await r.json().catch(err=>{if(signal?.aborted)throw err;return {};});if(!r.ok)throw new Error(data.error||'The song library could not be read.');return data;}
function songCreditLine(song){return [song.meta.author||song.meta.artist,song.meta.copyright,song.meta.ccli?'CCLI '+song.meta.ccli:''].filter(Boolean).join(' · ');}
function songsInShow(){
 const entries=draft.songs||[];
 return '<h3 class="section-title song-subtitle">In this item</h3>'+(entries.length?entries.map(({entryId,song})=>'<div class="song-entry"><button type="button" class="song-entry-name" data-action="song-preview" data-song-entry="'+e(entryId)+'" title="Click to preview · Double-click to send to screen"><strong>'+e(song.title)+'</strong></button>'+(song.arrangements.length>1?'<select data-song-arrangement="'+e(entryId)+'" aria-label="Arrangement for '+e(song.title)+'">'+song.arrangements.map(a=>'<option value="'+e(a.id)+'" '+(a.id===song.arrangementId?'selected':'')+'>'+e(a.name)+' ('+a.order.length+')</option>').join('')+'</select>':'')+'<button class="button sm" data-action="song-edit" data-song-entry="'+e(entryId)+'">Edit</button><button class="button sm" data-action="song-export" data-song-entry="'+e(entryId)+'">Export</button><button class="button sm danger" data-action="song-remove" data-song-entry="'+e(entryId)+'">Remove</button></div>').join(''):'<p class="small-note">No songs in this item yet.</p>')+(deletions.last('songs')?button('Undo removed song','song-undo'):'')+'<div class="song-tools">'+button('New song','song-new','plus')+button('Import song file','song-import','upload')+(isLocal?button('Export library','song-library-export','download')+button('Import library','song-library-import','upload'):'')+'</div>';
}
function paintSongsInShow(){const el=$('#songsInItem');if(el){el.innerHTML=songsInShow();bindSongEntries();}}
async function fetchSongCached(id){
 if(songPreviewCache.has(id))return songPreviewCache.get(id);
 const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(id));
 cacheSong(id,song);return song;
}
function renderSongs(){
 const panel=$('#panel');
 if(!companionReady()){panel.innerHTML='<h3 class="section-title">Songs</h3><p class="hint">Connect OBS to search the song library on this computer. Songs already in this item still play here.</p>'+button('Connect OBS','help','screen')+'<div id="songsInItem">'+songsInShow()+'</div>';bindSongEntries();return;}
 if($('#songQuery')&&$('#songResults')){
  const vb=$('#songViewBar');if(vb)vb.innerHTML=songViewControlsMarkup(songState.view);
  const clr=$('#songClear');if(clr)clr.hidden=!songState.query;
  paintSongResults();paintSongSplit();paintSongDetail();paintSongsInShow();
  return;
 }
 panel.innerHTML='<div class="panel-head"><h3 class="section-title">Songs</h3><div id="songViewBar">'+songViewControlsMarkup(songState.view)+'</div></div>'+
  '<div class="lookup-row song-search-wrap">'+input('songQuery',songState.query,'role="combobox" aria-expanded="true" aria-autocomplete="list" aria-controls="songResults" placeholder="Search title, lyrics, or type what you hear…" maxlength="100" autocomplete="off" aria-label="Search songs by title, lyrics or what you hear"')+'<button type="button" id="songClear" class="song-clear" aria-label="Clear search" title="Clear search (Esc)"'+(songState.query?'':' hidden')+'>×</button></div>'+
  '<div class="field-row compact-row"><select id="songSource" aria-label="Song source">'+[['all','All songs'],['wordlight','My library'],['drafts','Drafts to check'],['freeshow','FreeShow'],...(songState.catalog?[['catalog','Catalog']]:[])].map(([v,n])=>'<option value="'+v+'" '+(songState.source===v?'selected':'')+'>'+n+'</option>').join('')+'</select><select id="songCategory" aria-label="Song category">'+songCategoryOptions()+'</select></div>'+
  '<div class="song-meta-row"><p id="songStatus" class="small-note" aria-live="polite"></p>'+tip('Type a title, any line, or just what you hear. Click or Enter to preview in place · Double-click or Shift+Enter sends straight to screen · Ctrl+Enter or + Item adds as a separate item.')+'</div><p id="songCatalogNote" class="small-note" aria-live="polite" hidden></p>'+
  '<div id="songReviewBar"></div><div id="songResults" role="listbox" aria-label="Songs found" class="song-results view-'+e(songState.view)+'"></div><div id="songSplit"></div><div id="songDetail"></div>'+captureTools()+'<div id="songsInItem">'+songsInShow()+'</div>';
 const syncSongClear=()=>{const btn=$('#songClear');if(btn)btn.hidden=!songState.query;};
 const clearSongQuery=()=>{songSearchChanged();songState.query='';songState.justSent=false;markSong(0,false);clearTimeout(songState.timer);const q=$('#songQuery');if(q){q.value='';q.focus();}syncSongClear();searchSongLibrary(false);};
 $('#songClear').addEventListener('click',clearSongQuery);
 $('#songQuery').addEventListener('input',ev=>{dropQuickSong();songSearchChanged();songState.query=ev.target.value;songState.justSent=false;markSong(0,false);syncSongClear();clearTimeout(songState.timer);songState.timer=setTimeout(()=>searchSongLibrary(false),songState.source==='catalog'?CATALOG_WAIT_MS:25);});
 $('#songQuery').addEventListener('keydown',ev=>{
  // After a send, or on a box that has only just been opened, Esc leaves it with its words kept: Esc then C is the chorus.
  if(ev.key==='Escape'){ev.preventDefault();ev.stopPropagation();if(songState.query&&!songState.justSent&&!ev.target.dataset.slideArrows)clearSongQuery();else{songState.justSent=false;ev.target.blur();}return;}
  if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){
   if(ev.altKey||ev.ctrlKey||ev.metaKey||ev.shiftKey||!songState.items.length)return;
   ev.preventDefault();dropQuickSong();
   const count=songState.items.length,at=markedSong(),step=ev.key==='ArrowDown'?1:-1;
   markSong(at<0?(step>0?0:count-1):(at+step+count)%count);syncSongResultsSelection();
   const hit=songState.items[songState.highlight];
   if(songState.view==='split')peekSong(hit,{scratchOnly:true}).catch(err=>toast(err.message));
   $('#songResults .song-hit.kb-active')?.scrollIntoView({block:'nearest'});
   return;
  }
  // Held down it counts once, so a song marked Check first is never sent before its words are read.
  if(ev.key==='Enter'){ev.preventDefault();ev.stopPropagation();if(ev.repeat)return;clearTimeout(songState.timer);topResult(ev.ctrlKey||ev.metaKey,ev.altKey||ev.shiftKey);}
 });
 bindCaptureTools();
 $('#songCategory').addEventListener('change',ev=>{songSearchChanged();songState.category=ev.target.value;markSong(0,false);searchSongLibrary(false);});
 $('#songSource').addEventListener('change',ev=>{songSearchChanged();songState.source=ev.target.value;songState.category='';markSong(0,false);searchSongLibrary(false);});
 bindSongEntries();paintSongResults();paintSongSplit();paintSongDetail();paintSongReviewCount();loadSongReviewCount();
 if(!songState.categories)songApi('/api/songs/categories').then(d=>{songState.categories=d.categories;songState.library=d.library;const list=$('#songCategory');if(list)list.innerHTML=songCategoryOptions();}).catch(err=>{if(err.stopped)return;songState.error=err.message;paintSongResults();});
 if(!songState.items.length&&!songState.error)searchSongLibrary(false);
}
function songCategoryOptions(){return '<option value="">All categories</option>'+(songState.categories||[]).map(c=>'<option value="'+e(c.name)+'" '+(c.name===songState.category?'selected':'')+'>'+e(c.name)+' ('+c.count+')</option>').join('');}
function bindSongEntries(){
 document.querySelectorAll('[data-song-arrangement]').forEach(el=>el.addEventListener('change',()=>{const entry=(draft.songs||[]).find(s=>s.entryId===el.dataset.songArrangement);if(!entry)return;entry.song.arrangementId=el.value;draft.previewId=deckFor(draft).find(x=>x.song?.entryId===entry.entryId)?.id||draft.previewId;remember();renderPreview();renderDeck();}));
}
async function searchSongLibrary(append){
 // Catalog songs sit after all of this computer's songs, so Show more goes in before them and does not count them.
 const own=songState.items.filter(s=>s.source!=='catalog'),fromCatalog=songState.items.filter(s=>s.source==='catalog');
 const request=++songState.request,offset=append?own.length:0,shownFor=songSearchKey();
 if(songState.abort)songState.abort.abort();
 clearTimeout(songState.catalogTimer);songState.catalogBusy=songState.source==='catalog'&&asksCatalog(songState.query);paintCatalogNote();
 const ctrl=new AbortController();songState.abort=ctrl;
 try{
  const d=await songApi('/api/songs?q='+encodeURIComponent(songState.query)+'&source='+songState.source+'&category='+encodeURIComponent(songState.category)+'&offset='+offset+'&limit=50'+(songState.source==='all'?'&catalog=0':''),ctrl.signal);
  if(request!==songState.request)return false;
  songState.catalog=!!d.catalog;
  // Switched off since the source was chosen: back to all songs.
  if(songState.source==='catalog'&&!d.catalog){songState.source='all';paintSongSources();return searchSongLibrary(false);}
  if(!append){songState.catalogPending=!!d.catalogPending;songState.catalogError=d.catalogError||'';}
  songState.native=d.native;if('freeshow' in d){songState.freeshow=d.freeshow;songState.freeshowError=d.freeshowError||'';}
  songState.items=append?[...own,...d.items,...fromCatalog]:d.items;songState.total=d.total+(append?fromCatalog.length:0);songState.shownFor=shownFor;songState.library=d.library;songState.error='';
  // A song marked with the arrow keys stays marked if it is still in the list; otherwise the first one is.
  if(!append){const at=songState.highlightMoved?songState.items.findIndex(s=>s.id===songState.highlightId):-1;markSong(Math.max(0,at),at>=0);}
 }catch(err){if(err?.name==='AbortError')return false;if(request===songState.request){songState.error=err.message;songState.shownFor='';songState.items=[];songState.catalogPending=false;songState.catalogError='';}}
 if(songState.abort===ctrl)songState.abort=null;
 if(request===songState.request)songState.catalogBusy=false;
 if(request===songState.request&&songState.catalogPending)songState.catalogTimer=setTimeout(searchCatalogSongs,CATALOG_WAIT_MS);
 paintSongSources();paintSongResults();paintSongSplit();
 return request===songState.request;
}
const songSearchKey=()=>[songState.source,songState.category,songState.query].join('|');
// The second half of a search when a song catalog is connected: its songs join the list below the ones already shown.
// Typing on, or Show more, drops it, and the answer is then false. The companion already has the local answer, so one local row is enough here.
// A question already on its way is waited for, not asked twice.
let catalogAsked={request:-1,answer:null};
function searchCatalogSongs(){
 clearTimeout(songState.catalogTimer);
 if(!songState.catalogPending)return Promise.resolve(true);
 if(catalogAsked.request!==songState.request)catalogAsked={request:songState.request,answer:askSongCatalog()};
 return catalogAsked.answer;
}
async function askSongCatalog(){
 const request=songState.request,ctrl=new AbortController();songState.abort=ctrl;
 songState.catalogBusy=true;paintCatalogNote();
 let found=[];const dropped=()=>request!==songState.request||!songState.catalogPending;
 try{
  const d=await songApi('/api/songs?q='+encodeURIComponent(songState.query)+'&source=all&category='+encodeURIComponent(songState.category)+'&offset=0&limit=1',ctrl.signal);
  if(dropped())return false;
  found=d.items.filter(s=>s.source==='catalog');songState.catalogError=d.catalogError||'';
 }catch(err){if(dropped()||err?.name==='AbortError')return false;songState.catalogError=err.name==='TimeoutError'?'The song catalog did not answer in time.':err.message;}
 if(songState.abort===ctrl)songState.abort=null;
 songState.catalogPending=false;songState.catalogBusy=false;
 if(found.length){songState.items=[...songState.items,...found];songState.total+=found.length;paintSongResults();}else paintCatalogNote();
 return true;
}
function paintCatalogNote(){
 const note=$('#songCatalogNote');if(!note)return;
 const text=songState.catalogBusy?'Looking in the song catalog…':songState.catalogError;
 note.textContent=text;note.hidden=!text;
}
// Catalog is in the source list only while a song catalog is connected and switched on.
function paintSongSources(){
 const list=$('#songSource');if(!list)return;
 const option=list.querySelector('option[value=catalog]');
 if(songState.catalog&&!option)list.append(new Option('Catalog','catalog'));else if(!songState.catalog)option?.remove();
 list.value=songState.source;
}
// The song catalog was connected, switched or disconnected in Settings.
function songCatalogChanged(on){
 songState.catalog=on;if(!on&&songState.source==='catalog')songState.source='all';
 for(const id of [...songPreviewCache.keys()])if(id.startsWith('cat:'))songPreviewCache.delete(id);
 Object.assign(songState,{items:[],total:0,highlight:0,highlightId:'',highlightMoved:false,shownFor:'',catalogPending:false,catalogBusy:false,catalogError:''});
 if(tab==='songs'){paintSongSources();searchSongLibrary(false);}
}
function paintSongResults(){
 const list=$('#songResults'),status=$('#songStatus');if(!list)return;
 paintCatalogNote();
 list.className='song-results view-'+songState.view;
 if(status)status.textContent=songState.error||(songState.native===undefined?'Loading the song library…':Number(songState.total||0).toLocaleString()+' found · '+Number(songState.native||0).toLocaleString()+' in library'+(songState.freeshow==null?(songState.freeshowError?' · '+songState.freeshowError:''):' · '+Number(songState.freeshow).toLocaleString()+' in FreeShow'));
 const selectedId=songScratch?.song?.id||songState.selected?.source?.id||songState.selected?.id||'';
 list.innerHTML=songResultsMarkup({state:songState,view:songState.view,selectedId,highlightIndex:markedSong(),button});
 describeMarkedSong();
}
// The song Enter and Shift+Enter act on: the one marked with the arrow keys or a click, or the first match for what is
// typed. With an empty box and nothing chosen there is none (-1), and Shift+Enter sends the preview.
const markedSong=()=>!songState.highlightMoved&&!songState.query.trim()?-1:songState.highlight;
function markSong(index,moved=true){songState.highlight=index;songState.highlightId=songState.items[index]?.id||'';songState.highlightMoved=moved;}
function describeMarkedSong(){
 const q=$('#songQuery'),row=$('#song-opt-'+markedSong());if(!q)return;
 if(row)q.setAttribute('aria-activedescendant',row.id);else q.removeAttribute('aria-activedescendant');
}
function syncSongResultsSelection(){
 const list=$('#songResults');if(!list)return;
 const selectedId=songScratch?.song?.id||songState.selected?.source?.id||songState.selected?.id||'';
 list.querySelectorAll('.song-hit').forEach((card,i)=>{
  const hit=songState.items[i];
  // active is the song in the preview, kb-active the marked one.
  const active=!!hit&&selectedId===hit.id,marked=markedSong()===i,row=card.querySelector('.song-row');
  for(const el of [card,row])if(el){el.classList.toggle('active',active);el.classList.toggle('kb-active',marked);}
  row?.setAttribute('aria-selected',String(marked));
 });
 describeMarkedSong();
}
function paintSongSplit(){
 const el=$('#songSplit');if(!el)return;
 if(songState.view!=='split'){el.innerHTML='';return;}
 const activeSong=songScratch?{...songScratch.song,arrangementId:songScratch.arrangementId}:songState.selected;
 el.innerHTML=songSplitPreviewMarkup({song:activeSong,hit:songState.hit,loading:songState.splitLoading,creditLine:activeSong?songCreditLine(activeSong):'',query:songState.query});
}
function songHit(t){return songState.items[Number(t.dataset.songIndex)];}
function markSongUsed(id){if(/^wl-/.test(id))localFetch('/api/songs/library/used',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id})}).then(()=>loadSongReviewCount()).catch(()=>{});}
// Whether the words typed are the song's name: all of it, or words that each start one of the title's words.
function titleMatches(title,query){
 const name=foldWords(title),want=foldWords(query);
 return !!want&&(name.includes(want)||want.split(' ').every(w=>(' '+name).includes(' '+w)));
}
// Jumps previewDraft to the matched lyric line, a requested section label, or an explicit section position. A song found
// by its title opens at its beginning, even when the title is also sung in the chorus, unless the catalog names the part that matched.
function showMatch(targetDraft,entryId,hit,opts={}){
 const own=deckFor(targetDraft).filter(x=>x.song?.entryId===entryId);
 if(Number.isInteger(opts.position)){
  const byPos=own.find(x=>x.song.position===opts.position);
  if(byPos){targetDraft.previewId=byPos.id;return;}
 }
 if(opts.section){
  const want=opts.section.toLowerCase();
  const bySec=own.find(x=>String(x.song.section||'').toLowerCase()===want);
  if(bySec){targetDraft.previewId=bySec.id;return;}
 }
 if(hit&&own[0]&&!(hit.source==='catalog'&&Number.isInteger(hit.position))&&titleMatches(own[0].song.title,hit.query??songState.query)){targetDraft.previewId=own[0].id;return;}
 const part=own.filter(x=>x.song.position===hit?.position);
 targetDraft.previewId=matchedSlide(part,hit?.line)?.id||part[0]?.id||own[0]?.id||targetDraft.previewId;
}
function peekSong(hit,opts={}){
 const adding=opts.scratchOnly&&addingSongs()?songAdding:null;newChoice({keepMark:hit.id===songState.highlightId});if(adding)adding.choice=choice;
 songState.peekHit=hit;songState.peekSection=opts.section||'';const mine=++songState.peekRequest,startedIn=activeShow(library).id+':'+activeShow(library).activeSceneId,from=previewKey();
 songState.splitLoading=songState.view==='split'&&!songPreviewCache.has(hit.id);
 if(songState.splitLoading)paintSongSplit();
 songState.peeking=(async()=>{
  const loaded=await fetchSongCached(hit.id);
  const song=clone(loaded);
  if(mine!==songState.peekRequest||startedIn!==activeShow(library).id+':'+activeShow(library).activeSceneId)return false;
  songState.splitLoading=false;
  // The song can take seconds to load too: nothing changes in the item once the operator has moved on.
  if(previewKey()!==from||opts.still&&!opts.still()){paintSongSplit();return false;}
  const show=activeShow(library),scene=activeScene(show),kind=itemSummary(draft,deckFor(draft)).kind;
  const existingOne=kind==='Song'&&(draft.songs||[]).length===1?draft.songs[0]:null;
  const inPlace=!opts.scratchOnly&&(kind==='Empty'||!!existingOne&&(existingOne.song.id===song.id||givesWay.has(existingOne.entryId)));
  if(inPlace){
   clearSongScratch();
   // Clicking a section pill or re-clicking the song already in this item just jumps preview without rewriting or saving.
   if(existingOne&&existingOne.song.id===song.id){
    songState.selected=existingOne.song;songState.hit=hit;songState.arrangementId=existingOne.song.arrangementId;
    showMatch(draft,existingOne.entryId,hit,opts);
    renderPreview();renderDeck();
    if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();}
    return true;
   }
   const wasCommitted=!!existingOne&&existingOne.entryId!==songState.peekEntryId;
   const prevEntry=wasCommitted?clone(existingOne):null,prevSceneName=scene.name,prevTitle=existingOne?.song?.title||'';
   const entry={entryId:crypto.randomUUID(),song};
   cleanDraft({...draft,songs:[entry]});
   if(autoName(scene.name)||scene.name===prevTitle)renameScene(show,show.activeSceneId,song.title);
   draft.songs=[entry];
   summaryCache=new WeakMap();
   songState.peekEntryId=entry.entryId;givesWay.add(entry.entryId);songState.selected=song;songState.hit=hit;songState.arrangementId=song.arrangementId;
   showMatch(draft,entry.entryId,hit,opts);
   remember();
   drawArrival(()=>render({panel:tab!=='songs'}));
   if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();paintSongsInShow();}
   if(wasCommitted&&prevEntry){
    const targetShowId=show.id,targetSceneId=show.activeSceneId;
    toast('Replaced '+prevTitle+' with '+song.title+' in this item.',{action:{label:'Undo',run:()=>{
     const s=library.shows.find(x=>x.id===targetShowId);
     const d=s&&sceneDraft(s,targetSceneId);
     if(!d||d.songs?.length!==1||d.songs[0].entryId!==entry.entryId)return;
     d.songs=[prevEntry];renameScene(s,targetSceneId,prevSceneName);
     if(s.id===library.activeShowId&&s.activeSceneId===targetSceneId){
      draft=d;songState.peekEntryId='';songState.selected=prevEntry.song;songState.arrangementId=prevEntry.song.arrangementId;
      draft.previewId=deckFor(draft)[0]?.id||'';summaryCache=new WeakMap();
     }
     remember();render();
    }}});
   }
  }else{
   // Non-destructive scratch preview when working in a Scripture or Presentation item: zero stray items added!
   const scDraft=buildScratchDraft(song,song.arrangementId);
   const entryId='scratch-'+song.id;
   songScratch={song,hit,entryId,arrangementId:song.arrangementId,draft:scDraft};
   songState.selected=song;songState.hit=hit;songState.arrangementId=song.arrangementId;
   showMatch(scDraft,entryId,hit,opts);
   renderPreview();renderDeck();
   if(tab==='songs'){syncSongResultsSelection();paintSongSplit();paintSongDetail();}
  }
  return true;
 })();
 const peeking=songState.peeking;songState.peekBusy=peeking;
 peeking.catch(()=>{}).then(()=>{if(songState.peekBusy===peeking)songState.peekBusy=null;});
 return peeking;
}
// Sending marks the song as used and clears the temporary peek flag.
function songWentLive(mark=true){
 const id=live.slides[live.index]?.song?.entryId;if(id)givesWay.add(id);if(!id||id!==songState.peekEntryId)return;
 const entry=mark&&(draft.songs||[]).find(x=>x.entryId===id);if(entry)markSongUsed(entry.song.id);
 songState.peekEntryId='';
}
// A song marked Check first goes to the preview, and only a second press, made with its words in view, sends it.
const CHECK_FIRST='Check words first — press Shift+Enter again to send';
const guarded=hit=>hit.status==='reserve'&&settings().checkFirst;
// Sends the song a click has just put in the preview.
async function sendPeeked(hit,base,peeking){
 const mine=choice,opened=await waitOnce(base,()=>peeking,hit);if(opened===null)return false;
 if(opened===false){if(mine!==choice)nothingSent(CHOSE_ELSE,base);return false;}
 if(guarded(hit)){toast(CHECK_FIRST);return false;}
 if(songState.hit?.id!==hit.id){toast(ROW_GONE);return false;}
 return !!(await sendScreen(currentSnapshot(),base,sendInfo(previewDraft())));
}
const peekingToSend=(hit,section='')=>isWaiting()&&!!songState.peekBusy&&songState.peekHit?.id===hit.id&&songState.peekSection===section;
const previewedEntry=()=>{const active=previewDraft();return deckFor(active).find(s=>s.id===active.previewId)?.song?.entryId;};
const songInPreview=()=>{const shown=previewedEntry();return shown&&previewDraft().songs?.find(x=>x.entryId===shown)?.song.id||'';};
// Opens exactly this song in the preview and sends it. opts are peekSong's; unseen says the preview was out of sight, so
// a song waiting to be checked has not been read yet even if it is the one in there.
async function sendSong(hit,opts={},base=screenNow()){
 // The same one again while it loads: it goes once.
 if(peekingToSend(hit,opts.section)){await waitOnce(base,null,hit);return false;}
 const active=previewDraft(),shown=previewedEntry(),seen=!opts.unseen&&songInPreview()===hit.id;
 if(seen){newChoice({keepMark:hit.id===songState.highlightId});showMatch(active,shown,hit,opts);if(!songScratch)remember();keepingFocus(()=>{renderPreview();renderDeck();});}
 else{const peek=peekSong(hit,opts),mine=choice,opened=await waitOnce(base,()=>peek,hit);if(!opened){if(mine!==choice)nothingSent(CHOSE_ELSE,base);else if(opts.still&&!opts.still()){if(unchanged(base))nothingSent(TYPED_ON,base);else if(!newerHere(base))toast(SCREEN_CHANGED);}return false;}}
 if(guarded(hit)&&!seen){toast(CHECK_FIRST);return false;}
 const sending=sendScreen(currentSnapshot(),base,sendInfo(previewDraft()));
 // Pressed again before the answer to this send, it is the same press.
 if(songAsked?.hit===hit)Object.assign(songAsked,{goes:true,at:{...songAsked.at,turn}});
 return !!(await sending);
}
// Songs added one after another all go in, in that order: the second is not a newer choice that drops the first. slot is
// the place taken for a song that had to be searched for first (see startAdding).
async function keepSong(hit,slot=null){
 const others=addingSongs()?[...songAdding.songs].filter(x=>x!==slot&&x.still()):[],looked=songScratch?.song.id===hit.id?{...clone(songScratch.song),arrangementId:songScratch.arrangementId}:null;
 // The mark of another song goes at the press. One made while this song loads is newer, and stays.
 if(!slot)dropMark(hit.id);
 if(looked&&!others.length){clearSongScratch();addSongEntry(looked,false,hit);markSongUsed(hit.id);return;}
 const inItem=!looked&&(draft.songs||[]).length===1&&draft.songs[0].song.id===hit.id;
 if(inItem){for(const x of draft.songs||[])if(x.song.id===hit.id)givesWay.delete(x.entryId);songState.peekEntryId='';markSongUsed(hit.id);toast(hit.name+' is in this item.');return;}
 if(others.some(x=>x.id===hit.id)){toast(STILL_ADDING);return;}
 const mine=slot||startAdding(),{run}=mine;mine.id=hit.id;
 try{
  const [loaded]=await Promise.all([looked||fetchSongCached(hit.id),mine.before]);
  if(run.choice!==choice){toast(hit.name+' was not added: '+CHOSE_ELSE);return false;}
  if(activeShow(library).id!==mine.showId)return false;
  addSongEntry(clone(loaded),false,hit);run.choice=choice;markSongUsed(hit.id);
 }finally{mine.end();}
}
// A place in the row of songs being added, taken at the press. before: every song in front of it is in, or given up. A
// place given up early (the same song again, or one that is missing) does not let the next one past those in front.
function startAdding(still=()=>true){
 if(!addingSongs()){newChoice({keepMark:true});songAdding={choice,songs:new Set(),last:null};}
 const run=songAdding,mine={id:'',still,run,before:run.last,showId:activeShow(library).id};
 run.last=new Promise(done=>{mine.end=()=>{run.songs.delete(mine);done(mine.before);};});run.songs.add(mine);return mine;
}
// Enter in the search box always previews the marked song, Shift+Enter sends it and Ctrl+Enter adds it as a new item. The
// song is the one marked when the key was pressed: if a newer search no longer has it, nothing takes its place.
async function topResult(keep,send=false){
 const inBox=document.activeElement===$('#songQuery');
 // With nothing typed, a marked song that is in the preview goes as it stands there, at the section picked since.
 if(markedSong()<0||send&&!songState.query.trim()&&!songState.peekBusy&&songInPreview()===songState.highlightId){if(send)sendFromKeys($('#songQuery'));else if(keep)toast('Mark a song first: type its name, or press ↓.');return;}
 // The same press again while the first still waits: it goes, or is added, once. On its way to the screen it is the same only
 // while nothing has been asked for since and the screen is the one it goes to, or was asked for on.
 const goesOn=({at,goes})=>!goes||movesTurn<=at.turn&&hiddenAt<=at.pressed&&(sameScreen(live,screenFor(at).screen)||!!sendingScreen&&sameScreen(live,sendingScreen));
 const ask={keep,send,marked:songState.highlightMoved?songState.highlightId:'',edits:songState.edits,at:send?screenNow():null},same=k=>k==='at'&&send&&songAsked.send?unchanged(songAsked.at)&&goesOn(songAsked):songAsked[k]===ask[k];
 if((keep||send)&&songAsked?.choice===choice&&Object.keys(ask).every(same)){if(send){sendAsked=performance.now();songAsked.goes?songAsked.at.pressed=ask.at.pressed:Object.assign(songAsked.at,ask.at);}toast(keep?STILL_ADDING:!songAsked.hit?'Still finding that song.':!songAsked.goes&&guarded(songAsked.hit)?STILL_UNREAD:STILL_LOADING);return;}
 let typedOn=()=>false;const slot=keep?startAdding(()=>!!ask.hit||!typedOn()):null;if(!keep)newChoice({keepMark:true});
 const mine=choice,movedOn=()=>(slot?slot.run.choice:mine)!==choice,base=ask.at||screenNow(),startedIn=deckKey(),asked=songSearchKey(),edits=songState.edits,wantId=songState.highlightMoved||songState.shownFor===asked?songState.highlightId:'';
 // The catalog can take seconds. If the show, the item, the search or (for a send) the screen has changed meanwhile, this
 // Enter was for something else: it does nothing, so it never replaces or sends from the item opened since.
 typedOn=()=>songState.edits!==edits||songSearchKey()!==asked;const still=()=>(keep||deckKey()===startedIn)&&!typedOn()&&(!send||unchanged(base));let sent=false,over;
 if(send)holdMoves(new Promise(done=>{over=done;}),base.pressed);
 const dropped=()=>movedOn()?CHOSE_ELSE:typedOn()?TYPED_ON:'';
 if(!keep)songSearch=mine;songAsked=Object.assign(ask,{choice});
 try{
  // The list is searched again only if it is for something else than what is typed now. With no local match, Enter asks
  // the catalog at once instead of waiting for the typing to pause.
  if(songState.shownFor!==asked&&!await searchSongLibrary(false)&&!dropped())return;
  const find=()=>wantId?songState.items.find(s=>s.id===wantId):songState.items[0];
  if(!dropped()&&!find()&&!await searchCatalogSongs()&&!dropped())return;
  // The last wait before it is looked at whether this Enter still counts.
  if(send)await hideBefore(base.pressed);
  const why=dropped();if(why){if(send)nothingSent(why,base);else if(keep)toast('The song was not added: '+why);return;}
  if(!still()){if(send&&!unchanged(base))toast(SCREEN_CHANGED);return;}
  const hit=find();
  if(!hit){if(wantId)toast('That song is no longer in the results, so nothing was '+(send?'sent':keep?'added':'opened')+'. Pick it again.');return;}
  // Found: a song being added goes in, whatever is typed next. One being sent or opened does not.
  ask.hit=hit;const val=$('#songQuery')?.value;
  const work=keep?keepSong(hit,slot):send?sendSong(hit,{still},base):peekSong(hit,{still});ask.choice=choice;
  if(keep){if(await work===false)return;}
  else if(send)sent=await work;
  else await work;
  // Ready for the next search, unless the box was left meanwhile (Esc): the keys are then shortcuts, and stay so.
  const q=$('#songQuery'),now=document.activeElement;if(!q||now!==q&&(inBox||now&&now!==document.body))return;
  q.focus();if(sent&&q.value===val){armSearchArrows(q);songState.justSent=true;}
 }catch(err){toast(err.message);}
 finally{over?.();slot?.end();if(songSearch===mine)songSearch=0;if(songAsked===ask)songAsked=null;}
}
function captureTools(){
 const lines=capturedSong()?.sections||[];
 return '<details class="song-tool" id="captureTool" '+(songState.captureOpen?'open':'')+'><summary>Quick capture</summary><p class="small-note">For a song that is not in the library. Enter sends the line to the screen. Shift+Enter starts a new line on the same slide. In an empty box, a number key brings that line back.</p><textarea id="captureLine" rows="2" aria-label="Line being sung" placeholder="Type the line being sung" spellcheck="false"></textarea><div id="captureLines" class="capture-lines">'+captureButtons(lines)+'</div></details>'+
  '<details class="song-tool" id="setlistTool" '+(songState.setlistOpen?'open':'')+'><summary>Setlist</summary><p class="small-note">Paste the first line of each song, one per line, from the praise team.</p><textarea id="setlistText" rows="4" aria-label="Setlist" spellcheck="false">'+e(songState.setlistText)+'</textarea>'+button('Find songs','song-setlist-find')+'<div id="setlistResults"></div></details>';
}
function captureButtons(sections){return sections.map((s,i)=>'<button class="button" data-action="song-capture-again" data-capture-index="'+i+'" title="Send this line again"><b>'+(i+1)+'</b> '+e(s.slides[0].split('\n')[0].slice(0,40))+'</button>').join('')+(sections.length?button('Finish song','song-capture-finish'):'');}
function capturedEntry(){return (draft.songs||[]).find(x=>x.entryId===capture.entryId);}
// The operator may have moved on while a save was running, and a copied item keeps the same entry id, so a song is found
// by the exact show and item it came from.
function findSongEntry({showId,sceneId,entryId}){
 const show=library.shows.find(s=>s.id===showId);
 return (show&&sceneDraft(show,sceneId))?.songs?.find(x=>x.entryId===entryId)||null;
}
function capturedSong(){return capturedEntry()?.song;}
function paintCapture(){const el=$('#captureLines');if(el)el.innerHTML=captureButtons(capturedSong()?.sections||[]);}
function bindCaptureTools(){
 $('#captureTool').addEventListener('toggle',ev=>{const opened=ev.target.open&&!songState.captureOpen;songState.captureOpen=ev.target.open;if(opened)$('#captureLine').focus();});
 $('#setlistTool').addEventListener('toggle',ev=>{songState.setlistOpen=ev.target.open;});
 $('#setlistText').addEventListener('input',ev=>{songState.setlistText=ev.target.value;});
 $('#captureLine').addEventListener('keydown',ev=>{
  const box=ev.target;if(ev.isComposing||ev.keyCode===229)return;
  if(ev.key==='Enter'&&!ev.shiftKey){ev.preventDefault();ev.stopPropagation();const text=box.value;box.value='';captureSend(text);return;}
  if(!box.value&&/^[1-9]$/.test(ev.key)&&capturedSong()?.sections[Number(ev.key)-1]){ev.preventDefault();captureAgain(Number(ev.key)-1);}
 });
 paintSetlist();
}
// The first line starts a new song in its own item. A later line joins it while that item is the one open.
async function captureSend(text){
 if(!text.trim())return;
 try{
  newChoice();leaveSong();const show=activeShow(library),entry=capturedEntry();
  if(entry){entry.song=addCapturedLine(entry.song,text);cleanDraft(draft);}
  else{
   const song=captureSong(text),added={entryId:crypto.randomUUID(),song};
   draft=addContent(show,song.title,d=>{d.songs=[...(d.songs||[]),added];});summaryCache=new WeakMap();capture.entryId=added.entryId;songState.captureOpen=true;
  }
  const line=capturedSong().sections.length-1;
  draft.previewId=deckFor(draft).find(x=>x.song?.entryId===capture.entryId&&x.song.position===line)?.id||draft.previewId;
  remember();
  if(entry){renderPreview();renderDeck();paintCapture();}else{render();$('#captureLine')?.focus();}
  const where={showId:show.id,sceneId:show.activeSceneId,entryId:capture.entryId};
  await putUp(currentSnapshot());saveCapture(where);
 }catch(err){toast(err.message);}
}
async function captureAgain(index){
 const slide=deckFor(draft).find(x=>x.song?.entryId===capture.entryId&&x.song.position===index);if(!slide)return;
 newChoice();leaveSong();draft.previewId=slide.id;remember();renderPreview();renderDeck();await putUp(currentSnapshot());
}
// The song is safe in the show at once. The library copy follows, one save at a time, and the first save gives it its id.
function saveCapture(where){
 capture.saving=capture.saving.then(async()=>{
  const entry=findSongEntry(where);if(!entry||!companionReady())return;
  const song=entry.song,saved=song.source.app==='wordlight';
  const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:{...song,id:saved?song.id:undefined},expectedModified:saved?song.source.modified:null})});
  const data=await r.json();if(!r.ok)throw new Error(data.error);
  const current=findSongEntry(where);if(current){current.song={...current.song,id:data.song.id,source:data.song.source};remember();}
 }).catch(()=>toast('This song is safe in the show, but the library copy has not been saved yet.'));
}
function paintSetlist(){
 const el=$('#setlistResults');if(!el)return;
 const rows=songState.setlist;
 el.innerHTML=rows.map((row,i)=>'<div class="setlist-row"><span>'+e(row.line)+'</span>'+(row.hits.length?'<select data-setlist-row="'+i+'" aria-label="Song for '+e(row.line)+'">'+row.hits.map((h,j)=>'<option value="'+j+'" '+(j===row.pick?'selected':'')+'>'+e(h.name)+(h.artist?' · '+e(h.artist):'')+(h.status==='reserve'?' (check first)':'')+'</option>').join('')+'</select>':'<small>Not found: capture it live or type it first</small>')+'</div>').join('')+(rows.some(r=>r.hits.length)?button('Add these songs to the show','song-setlist-add','plus','primary'):'');
 el.querySelectorAll('[data-setlist-row]').forEach(s=>s.addEventListener('change',()=>{rows[Number(s.dataset.setlistRow)].pick=Number(s.value);}));
}
function paintSongDetail(){
 const el=$('#songDetail'),song=songState.selected;if(!el)return;
 if(!song){el.innerHTML='';return;}
 el.innerHTML=songDetailMarkup({song,arrangementId:songState.arrangementId,isLocal,creditLine:songCreditLine(song),tip});
 $('#songArrangement')?.addEventListener('change',ev=>{
  songState.arrangementId=ev.target.value;
  if(songScratch&&songScratch.song.id===song.id){
   songScratch.arrangementId=ev.target.value;
   songScratch.draft=buildScratchDraft(songScratch.song,songScratch.arrangementId);
   songScratch.draft.previewId=deckFor(songScratch.draft)[0]?.id||'';
   renderPreview();renderDeck();paintSongSplit();paintSongDetail();return;
  }
  const entry=(draft.songs||[]).find(x=>x.entryId===songState.peekEntryId)||(draft.songs||[]).find(x=>x.song.id===song.id);
  if(entry){entry.song.arrangementId=ev.target.value;draft.previewId=deckFor(draft).find(x=>x.song?.entryId===entry.entryId)?.id||draft.previewId;remember();renderPreview();renderDeck();}
  paintSongSplit();paintSongDetail();
 });
}
// Review sung songs (this computer only): Check first songs that have been sung are the ones worth reading through.
let songReview={total:0,items:[]};
function paintSongReviewCount(){
 const bar=$('#songReviewBar');if(!bar)return;
 bar.innerHTML=isLocal&&songReview.total?'<button type="button" class="button sm review-open" data-action="song-review-open">Review sung songs <b class="count-badge">'+songReview.total+'</b></button>':'';
}
async function loadSongReviewCount(){
 if(!isLocal||tab!=='songs')return;
 try{songReview.total=(await songApi('/api/songs/review?limit=0')).total;}catch{return;}
 paintSongReviewCount();
}
async function openSongReview(){
 songReview=await songApi('/api/songs/review');paintSongReviewCount();
 let d=$('#reviewDialog');if(!d){d=document.createElement('dialog');d.id='reviewDialog';d.setAttribute('aria-labelledby','reviewTitle');document.body.append(d);}
 d.innerHTML=songReviewMarkup(songReview);
 if(!d.open)d.showModal();
}
// Marking a song leaves its words alone, so copies already in the shows stay in step with the library: a later edit from
// one of them must not be refused as out of date.
function markCopiesChecked(id,before,song){
 for(const show of library.shows)for(const scene of show.scenes)for(const entry of sceneDraft(show,scene.id)?.songs||[]){
  if(entry.song.source.app==='wordlight'&&entry.song.source.id===id&&entry.song.source.modified===before){entry.song.source.modified=song.source.modified;entry.song.meta.status=song.meta.status;}
 }
 remember();
}
async function markSongChecked(id){
 const item=songReview.items.find(s=>s.id===id);if(!item)return;
 const r=await localFetch('/api/songs/review/check',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id,modified:item.modified})});
 const data=await r.json().catch(()=>({}));
 if(!r.ok){if(r.status===409||r.status===404)await openSongReview();throw new Error(data.error||'That song could not be marked.');}
 markCopiesChecked(id,item.modified,data.song);
 forgetCompanionSongs();searchSongLibrary(false);await openSongReview();
 toast('“'+item.title+'” is marked as checked.');
}
async function handleSongAction(action,t,ev){
 try{
  if(action==='song-fix-live'){await openLyricFix();return;}
  if(action==='song-fix-close'){closeEditor($('#lyricDialog'),ev?.detail<2);return;}
  if(action==='song-fix-save'){await saveLyricFix();return;}
  if(action==='song-review-open'){await openSongReview();return;}
  if(action==='song-review-close'){$('#reviewDialog')?.close();return;}
  if(action==='song-review-check'){await markSongChecked(t.dataset.reviewSong);return;}
  if(action==='song-review-edit'){
   const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(t.dataset.reviewSong));
   libraryEdit={...song,meta:{...song.meta,status:'checked'}};openSongEditor('__library__');return;
  }
  if(action==='song-view'){
   const next=t.dataset.view;if(!['cards','compact','split'].includes(next)||next===songState.view)return;
   songState.view=next;try{localStorage.setItem('wordlight-song-view',next);}catch{}
   const vb=$('#songViewBar');if(vb)vb.innerHTML=songViewControlsMarkup(next);
   paintSongResults();paintSongSplit();
   if(next==='split'&&!songState.selected&&songState.items[0]&&!lookupBusy&&!wordSearch)peekSong(songState.items[0],{scratchOnly:true});
   return;
  }
  if(action==='song-scratch-close'){newChoice();clearSongScratch();renderPreview();renderDeck();syncSongResultsSelection();paintSongSplit();return;}
  if(action==='song-scratch-keep'){if(songScratch)await keepSong(songScratch.hit||{id:songScratch.song.id,name:songScratch.song.title});return;}
  if(action==='song-jump-position'){
   const pos=Number(t.dataset.position),active=previewDraft();
   const slide=deckFor(active).find(x=>x.song?.position===pos);if(!slide)return;
   const double=dblIntent('song-pos:'+pos,ev);
   if(double){sendSlideToScreen(slide.id);return;}
   active.previewId=slide.id;pickedSlide(slide.id);if(!songScratch)remember();renderPreview();renderDeck();return;
  }
  if(action==='song-peek-section'){
   const hit=songHit(t),sec=t.dataset.section||'';if(!hit)return;
   const double=dblIntent('song-sec:'+hit.id+':'+sec,ev),base=screenNow();
   if(double){await sendPeeked(hit,base,songState.peeking.catch(()=>false));return;}
   const peeking=peekSong(hit,{section:sec});if(settings().resultClick==='send'&&ev.detail!==0)await sendPeeked(hit,base,peeking);else await peeking;
   return;
  }
  if(action==='song-live-jump'){const i=Number(t.dataset.liveIndex);if(live.slides[i]?.song)await jumpLive(()=>i,true);return;}
  if(action==='song-more'){await searchSongLibrary(true);return;}
  if(action==='song-retry'){forgetCompanionSongs();renderSongs();return;}
  if(action==='song-peek'){
   const hit=songHit(t);if(!hit)return;
   markSong(Number(t.dataset.songIndex)||0);syncSongResultsSelection();
   const double=dblIntent('song-peek:'+hit.id,ev),base=screenNow();
   if(double){
    if(settings().resultClick==='send')return;
    await sendPeeked(hit,base,songState.peeking.catch(()=>false));
    return;
   }
   // One click sends is for the mouse: Enter on a row is a click without one (detail 0), and Enter never sends.
   const peeking=peekSong(hit);if(settings().resultClick==='send'&&ev.detail!==0)await sendPeeked(hit,base,peeking);else await peeking;
   return;
  }
  if(action==='song-keep'){const hit=songHit(t);if(hit)await keepSong(hit);return;}
  if(action==='song-send'){
   const hit=songHit(t),base=screenNow();if(!hit)return;
   // Clicked again while it loads: it goes once.
   await sendPeeked(hit,base,peekingToSend(hit)?null:peekSong(hit));return;
  }
  if(action==='song-capture-query'){const text=songState.query;songState.query='';await captureSend(text);if(tab==='songs')renderSongs();return;}
  if(action==='song-capture-again'){await captureAgain(Number(t.dataset.captureIndex));return;}
  if(action==='song-capture-finish'){
   await capture.saving;const song=capturedSong();capture.entryId='';paintCapture();
   if(song)toast(song.source.app==='wordlight'?'“'+song.title+'” is saved as a draft. Find it under Drafts to check.':'“'+song.title+'” is in this show but not in the library yet. Open it in the editor and press Save.');
   return;
  }
  if(action==='song-setlist-find'){
   const text=songState.setlistFor=songState.setlistText;songState.setlist=[];
   for(const line of setlistLines(text)){
    const d=await songApi('/api/songs?source=wordlight&limit=3&q='+encodeURIComponent(line.slice(0,100)));
    songState.setlist.push({line,hits:d.items,pick:0});
   }
   paintSetlist();return;
  }
  if(action==='song-setlist-add'){
   if(songState.setlistAdding&&songState.setlistAdding===choice){toast(STILL_ADDING);return;}
   // All are loaded before the first is added: a verse or song chosen meanwhile keeps the preview, and the rows stay.
   newChoice();const mine=songSearch=songState.setlistAdding=choice,songs=new Map(),failed=[],text=songState.setlistFor;let added=0;
   try{await Promise.all(songState.setlist.map(async row=>{const hit=row.hits[row.pick];if(hit)try{songs.set(row,clone(await fetchSongCached(hit.id)));}catch{failed.push(row);}}));}
   finally{if(songSearch===mine)songSearch=0;if(songState.setlistAdding===mine)songState.setlistAdding=0;}
   if(mine!==choice){toast('The songs were not added: '+CHOSE_ELSE+' Press Add again.');return;}
   // Rows leave the list as they are added, so stopping at a limit never adds the same song twice on a second try.
   try{
    for(const row of [...songState.setlist]){
     const hit=row.hits[row.pick];
     if(songs.has(row)){addSongEntry(songs.get(row),false,null,true);markSongUsed(hit.id);added++;}
     songState.setlist=songState.setlist.filter(x=>x!==row||failed.includes(row));
    }
   }catch(err){paintSetlist();throw new Error(added+' added, then stopped: '+err.message);}
   if(!failed.length&&songState.setlistText===text){songState.setlistText='';const box=$('#setlistText');if(box)box.value='';}
   drawArrival(render);paintSetlist();
   toast(added+' song'+(added===1?'':'s')+' added'+(failed.length?'. Not loaded, and still in the list: '+failed.map(row=>row.hits[row.pick].name).join(', ')+'.':', each as its own item.'));return;
  }
  const entryId=t?.dataset.songEntry,index=(draft.songs||[]).findIndex(x=>x.entryId===entryId);
  if(action==='song-preview'&&index>=0){
   clearSongScratch();
   const slide=deckFor(draft).find(x=>x.song?.entryId===entryId);
   if(slide){
    if(dblIntent('song-entry:'+entryId,ev)){sendSlideToScreen(slide.id);return;}
    draft.previewId=slide.id;pickedSlide(slide.id);remember();renderPreview();renderDeck();
   }
   return;
  }
  if(action==='song-remove'&&index>=0){deleteFromItem(()=>removeGroups(draft,['song-'+entryId]));toast('Song removed from this show.',undoAction());return;}
  if(action==='song-new'){
   pendingNewSong={song:newSong('New song')};openSongEditor('__new__');return;
  }
  if(action==='song-import-open'){openImportGuide();return;}
  if(action==='song-library-export'){downloadJSON(await songApi('/api/songs/library/export'),'Wordlight-song-library');return;}
  if(action==='song-library-import'){chooseFile($('#songLibraryFile'));return;}
  if(action==='song-library-remove'){const id=songState.selected?.source.app==='wordlight'?songState.selected.id:'';if(!id)return;const r=await bgFetch('/api/songs/library/'+encodeURIComponent(id),{method:'DELETE'},10000);if(!r.ok)throw new Error((await r.json()).error);songState.selected=null;await searchSongLibrary(false);paintSongDetail();toast('Removed from your library. Shows that use it keep their copy.');return;}
  if(action==='song-import'){openImportGuide();return;}
  if(action==='song-import-choose'){$('#importDialog')?.close();chooseFile($('#songFile'));return;}
  if(action==='song-import-close'){$('#importDialog')?.close();return;}
  if(action==='song-edit'&&index>=0){openSongEditor(entryId);return;}
  if(action==='song-export'&&index>=0){const song=draft.songs[index].song;downloadJSON(songFile(song),song.title+'.wordlight-song');return;}
  if(action==='song-undo'){undoDeleted('songs');return;}
 }catch(err){toast(err.message);}
}
// While a song is on screen: number keys jump to that verse, C chorus, P pre-chorus, G bridge, T tag, E ending.
// The next matching section after the current slide is used, so repeated choruses advance in order.
function jumpToSongSection(key){
 const current=live.slides[live.index]?.song;if(!current||live.blank)return false;
 const k=key.toLowerCase(),want=/^[1-9]$/.test(k)?{kind:'verse',number:Number(k)}:{c:{kind:'chorus'},p:{kind:'pre-chorus'},g:{kind:'bridge'},t:{kind:'tag'},e:{kind:'ending'}}[k];
 if(!want)return false;
 if(current.part&&want.number){
  // Lyrics with no section names: the number is the part.
  const inPart=s=>s.song?.entryId===current.entryId&&s.song.part===want.number;
  let index=live.slides.findIndex(s=>inPart(s)&&s.text.trim());if(index<0)index=live.slides.findIndex(inPart);
  if(index<0)toast('This song has no part '+want.number+'.');else jumpLive(()=>index).then(showLiveCard);
  return true;
 }
 const firstPages=live.slides.map((s,i)=>({s,i})).filter(({s})=>s.song?.entryId===current.entryId&&(s.page??1)===1);
 let matches=firstPages.filter(({s})=>(s.song.kind===want.kind||(want.kind==='ending'&&s.song.kind==='outro'))&&(want.number===undefined||s.song.number===want.number));
 // Many songs label their parts "Slide" or a plain "Verse", so the number then means the nth different part.
 if(!matches.length&&want.number){const seen=[];for(const m of firstPages)if(!seen.some(x=>x.s.song.position===m.s.song.position))seen.push(m);if(seen[want.number-1]&&firstPages.every(({s})=>s.song.number===null))matches=[seen[want.number-1]];}
 if(!matches.length){toast('This song has no '+(want.number?'verse '+want.number:want.kind)+'.');return true;}
 jumpLive(()=>(matches.find(m=>m.i>live.index)||matches[0]).i).then(showLiveCard);
 return true;
}
function showLiveCard(ok){if(ok&&stripMode()!=='live')$('.slide-card .live-pin')?.closest('.slide-card')?.scrollIntoView({block:'nearest',inline:'nearest'});}

function sectionKey(s){return s.kind==='verse'&&s.number>=1&&s.number<=9?String(s.number):{chorus:'C','pre-chorus':'P',bridge:'G',tag:'T',ending:'E',outro:'E'}[s.kind]||'';}
// Settings, shared with the phone and kept by the companion.
function settingRow(id,text,checked){return '<label><input type="checkbox" id="'+id+'" '+(checked?'checked':'')+'> '+text+'</label>';}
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
 lastSettingsStandbyKey=currentStandbyStateKey();
 mountSettingsExtras({settings,changeSettings,toast,onCatalogChange:songCatalogChanged,sendQuickText,onObsStatus:paintLiveObsBar,getAssets:()=>graphicsAssets,getLiveStandby:()=>cleanStandby(live.standby),isStandbyShowing:()=>!!((live.blank||!live.slides[live.index])&&!live.blankBlack),selectStandby,syncStandbySection,uploadStandbyImage:()=>{graphicsUpload='standby-preset';chooseFile($('#graphicsFile'));}});
}
function openSettings(){if(!isLocal)return;if(!$('#settingsDialog').open){resetStandbyEdit();renderSettings();$('#settingsDialog').showModal();}else renderSettings();
 loadGraphicsAssets().then(()=>{if($('#settingsDialog').open)paintStandbySection();});
 // Whether FreeShow is on this computer is known after the first song search; ask once if it has not run yet.
 if(songState.native===undefined)searchSongLibrary(false).then(()=>{if($('#settingsDialog').open&&songState.freeshow!=null)renderSettings();}).catch(()=>{});}
async function changeSettings(change){
 try{
  const r=await bgFetch('/api/settings',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(change)},5000),data=await r.json();
  if(!r.ok)throw new Error(data.error);
  receiveSettings(data);
  return true;
 }catch(err){const el=$('#settingsError');if(el)el.textContent=err.message||'The setting was not saved.';renderSettingsSoon();return false;}
}
const renderSettingsSoon=()=>setTimeout(()=>{if($('#settingsDialog').open)renderSettings();},1500);
function handleSettingsAction(a){
 if(a==='settings-open')openSettings();
 else if(a==='settings-obs'){openSettings();requestAnimationFrame(()=>$('#obsWsSection')?.scrollIntoView({block:'start'}));}
 else if(a==='settings-getting-started'){$('#settingsDialog').close();reopenGettingStarted();window.scrollTo({top:0});}
 else if(a==='settings-close')$('#settingsDialog').close();
 else if(a==='settings-reset')changeSettings(cleanSettings({standbyPresets:settings().standbyPresets,savedGraphics:settings().savedGraphics,sundayOrder:settings().sundayOrder}));
}
// Settings can change from the phone too. Slide numbers depend on them, so a preview that no longer exists moves to a slide that does.
function receiveSettings(next){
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
// Keeps the active chip visible inside single-row horizontally scrollable live bars, using the smallest scroll needed.
function revealActiveChip(bar,selector='.button.active'){
 const a=bar?.querySelector(selector);if(!a)return;
 const r=bar.getBoundingClientRect(),q=a.getBoundingClientRect();
 if(!r.width)return;
 if(q.left<r.left)bar.scrollLeft-=r.left-q.left;
 else if(q.right>r.right)bar.scrollLeft+=q.right-r.right;
}
// Section buttons for the song that is live (from the sent snapshot, not the preview).
function paintLiveSongBar(){
 const bar=$('#liveSongBar');if(!bar)return;
 const current=live.slides[live.index]?.song;
 if(!current){
  if(lastLiveSongHtml){bar.innerHTML='';lastLiveSongHtml='';}
  lastLiveSongActive='';bar.classList.remove('standby-muted');return;
 }
 bar.classList.toggle('standby-muted',!!live.blank);
 const seen=new Set(),buttons=[];
 if(current.part)live.slides.forEach((s,i)=>{
  const part=s.song?.part;if(s.song?.entryId!==current.entryId||!part||seen.has(part)||!s.text.trim())return;seen.add(part);
  const firstLine=s.text.split('\n')[0],words=firstLine.length>22?firstLine.slice(0,21).trimEnd()+'…':firstLine;
  buttons.push('<button class="button'+(part===current.part?' active':'')+'" data-action="song-live-jump" data-live-index="'+i+'" title="Part '+part+': '+e(firstLine)+'">'+(part<=9?'<kbd>'+part+'</kbd>':'')+e(words)+'</button>');
 });
 else live.slides.forEach((s,i)=>{const part=/^(slide|verse)$/i.test(s.song?.section||'')?s.song.position:s.song?.section;if(s.song?.entryId!==current.entryId||(s.page??1)!==1||seen.has(part))return;seen.add(part);const key=sectionKey(s.song)||(typeof part==='number'&&buttons.length<9?String(buttons.length+1):''),name=typeof part==='number'?s.song.section+' '+(buttons.length+1):s.song.section;buttons.push('<button class="button'+((typeof part==='number'?s.song.position===current.position:s.song.section===current.section)?' active':'')+'" data-action="song-live-jump" data-live-index="'+i+'">'+(key?'<kbd>'+key+'</kbd>':'')+e(name)+'</button>');});
 const html='<span class="small-note">'+e(current.title)+'</span>'+buttons.join('')+'<button class="button fix-lyric" data-action="song-fix-live" title="Change the words on screen, in this show and in your song library">Fix live lyric</button>';
 const activeKey=current.entryId+':'+live.index;
 if(html!==lastLiveSongHtml){
  const prevScroll=bar.scrollLeft;
  lastLiveSongHtml=html;bar.innerHTML=html;bar.scrollLeft=prevScroll;
 }
 if(activeKey!==lastLiveSongActive){
  lastLiveSongActive=activeKey;
  if(Date.now()-lastSongChipClickAt>500)revealActiveChip(bar,'.button.active');
 }
}

// Fix live lyric: the words of the slide on screen, changed on the screen first, then in the show and the song library.
let lyricFix=null;
async function openLyricFix(){
 // Already open, with words perhaps half typed: Quick jump can ask for it again from inside it.
 if($('#lyricDialog')?.open){$('#lyricWords').focus();return;}
 const slide=live.slides[live.index],at=slide?.song;if(!at)return toast('No song is on screen.');
 // The show's own copy is what was sent. A song sent from search or the phone has none, so scratch or the library is used.
 const showId=live.showId||'',entry=findSongEntry({showId,sceneId:live.sceneId||MAIN_SCENE,entryId:at.entryId}),scratch=songScratch?.draft.songs?.find(x=>x.entryId===at.entryId)||null;
 const sourceSong=entry?.song||scratch?.song,songId=at.songId||(sourceSong?.source.app==='wordlight'?sourceSong.source.id:'');
 const song=sourceSong||(songId&&companionReady()?(await songApi('/api/songs/item?id='+encodeURIComponent(songId))).song:null),words=song&&storedWords(song,slide);
 if(!words)return toast('The words on screen are different from the saved song. Open the song to edit it, then send it again.');
 lyricFix={showId,songId,song,words,entryId:at.entryId,inShow:!!entry,title:at.title,section:at.section};
 showLyricFix();
}
function showLyricFix(){
 const {title,section,words,songId,inShow}=lyricFix;
 let d=$('#lyricDialog');if(!d){
  d=document.createElement('dialog');d.id='lyricDialog';d.setAttribute('aria-labelledby','lyricTitle');document.body.append(d);
  d.addEventListener('keydown',ev=>{if(ev.key==='Enter'&&(ev.ctrlKey||ev.metaKey)){ev.preventDefault();d.querySelector('[data-action=song-fix-save]').click();}});
 }
 d.innerHTML=dialogHead('Fix live lyric','lyricTitle','song-fix-close')+'<p class="small-note dialog-context">'+e(title+' · '+section)+'</p>'+
  '<textarea id="lyricWords" rows="'+Math.min(12,Math.max(4,words.split('\n').length+1))+'" spellcheck="false" aria-label="Words on screen">'+e(words)+'</textarea>'+
  '<p class="small-note">Changes the screen at once, on the same slide'+(inShow?', then this show':'')+(songId&&companionReady()?' and your song library':'')+'. Every place in the song with these same words is changed too.</p><p id="lyricError" class="small-note status-error" aria-live="polite"></p>'+
  '<div class="timer-actions"><button class="button primary" data-action="song-fix-save" title="Ctrl+Enter">Save and update screen</button>'+button('Cancel','song-fix-close')+'</div>';
 if(!d.open)d.showModal();
 $('#lyricWords').focus();
}
async function saveLyricFix(){
 const fix=lyricFix,save=$('[data-action=song-fix-save]');if(!fix||save.disabled)return;
 const words=tidyWords($('#lyricWords').value),problem=text=>{$('#lyricError').textContent=text;save.disabled=false;};
 if(!words)return problem('Type the words first. To show nothing, use Hide screen.');
 if(words===fix.words){$('#lyricDialog').close();return toast('Nothing was changed.');}
 save.disabled=true;
 try{
  fixWords(fix.song,fix.words,words);
  if(!await fixLyricOnScreen(fix,words))return problem('The screen could not be changed. Press Save again.');
  const saved=fix.songId&&companionReady()?await fixLyricInLibrary(fix,words):{note:fix.songId?'Connect OBS to save to your song library too; fixed in this show only.':fix.inShow?'This song is not in your library, so it is fixed in this show only.':'Fixed on screen only (not in your song library).'};
  fixLyricInShow(fix,words,saved);
  $('#lyricDialog').close();lyricFix=null;toast('Lyric fixed. '+saved.note,saved.failed?{sticky:true}:{});
 }catch(err){problem(err.message||'That could not be saved.');}
}
// Someone may step the slides while this is typed or sent, so it is worked out again from the screen as it then stands.
async function fixLyricOnScreen(fix,words){
 for(let attempt=0;attempt<4;attempt++){
  const base=live.updated,next=fixLive(live,fix.song,fix.entryId,fix.words,words);
  if(next===live||await publish(next,base))return true;
  await new Promise(done=>setTimeout(done,250));
 }
 return false;
}
// The library may hold a newer copy, or one without this show's own changes, so only these words are changed in it.
async function fixLyricInLibrary(fix,words){
 try{
  for(let attempt=0;attempt<3;attempt++){
   const {song}=await songApi('/api/songs/item?id='+encodeURIComponent(fix.songId)),fixed=fixWords(song,fix.words,words);
   if(!fixed)return {note:'Your song library has different words here, so it was left as it is.'};
   const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:fixed,expectedModified:song.source.modified})}),data=await r.json().catch(()=>({}));
   if(r.ok)return {note:'It is saved in your song library too.',before:song.source.modified,after:data.modified};
   if(r.status!==409)throw new Error(data.error);
  }
  throw new Error();
 }catch(err){return {failed:true,note:'It is not in your song library yet: '+(err.message||'the library could not be reached')+'. Fix it there with Edit in Songs.'};}
}
// Every copy of the song in the show that was sent, the item on screen included. A copy that was in step with the
// library stays in step, so it can still be edited later.
function fixLyricInShow(fix,words,saved){
 const show=library.shows.find(s=>s.id===fix.showId);
 for(const scene of show?.scenes||[])for(const entry of sceneDraft(show,scene.id)?.songs||[]){
  if(entry.entryId!==fix.entryId&&!(fix.songId&&entry.song.source.id===fix.songId))continue;
  const fixed=fixWords(entry.song,fix.words,words);if(!fixed)continue;
  if(saved.after&&fixed.source.modified===saved.before)fixed.source.modified=saved.after;
  entry.song=fixed;show.updated=Date.now();
 }
 if(songScratch&&(songScratch.draft.songs?.some(x=>x.entryId===fix.entryId)||(fix.songId&&songScratch.song.id===fix.songId))){
  const fixed=fixWords(songScratch.song,fix.words,words);
  if(fixed){if(saved.after&&fixed.source.modified===saved.before)fixed.source.modified=saved.after;songScratch.song=fixed;refreshScratchLook();}
 }
 summaryCache=new WeakMap();remember();render();
 if(saved.after){forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);}
}

// A song started with New song stays out of the rundown until saved, so cancelling leaves nothing behind.
let pendingNewSong=null,songSaving=false;
// A library song opened on its own (Review sung songs): saving it changes the library and nothing in the show.
let libraryEdit=null;
document.addEventListener('close',ev=>{if(ev.target?.id==='songDialog'&&!ev.target.open){pendingNewSong=null;libraryEdit=null;}else if(ev.target?.id==='settingsDialog'&&!ev.target.open)resetStandbyEdit();else if(ev.target?.id==='timerDialog'&&$('#graphicsDialog')?.open)renderGraphicsPanel();},true);
// A click outside an open box closes it, as its × does. The press and the release must both be outside, so selecting text
// and letting go past the edge closes nothing. Lyrics typed in the song editor are kept until Save or ×.
const outsideBox=ev=>{
 const d=ev.target;if(d?.nodeName!=='DIALOG'||!d.open)return null;
 const r=d.getBoundingClientRect();
 return ev.clientX<r.left||ev.clientX>r.right||ev.clientY<r.top||ev.clientY>r.bottom?d:null;
};
let pressedOutside=null,songEdited=false;
document.addEventListener('input',ev=>{if(ev.target.closest?.('#songDialog'))songEdited=true;});
document.addEventListener('pointerdown',ev=>{pressedOutside=outsideBox(ev);},true);
document.addEventListener('click',ev=>{
 const d=outsideBox(ev);if(!d||d!==pressedOutside)return;
 if(isEditor(d))closeEditor(d);else d.close();
});
// Words typed in the song editor or Fix live lyric are never lost by Esc, × or a click outside: the window asks first,
// with Keep editing already chosen, and nothing closes it while a save is on its way. What is thrown away on purpose can
// be opened again from the message, or from Quick jump, until the next one is thrown away.
let lastDiscardedSongDraft=null;
const EDITOR_FIELDS=['songTitle','songAuthor','songCopyright','songCcli','songAliases','songStatus','songLyrics','songArrangementText','lyricWords'];
const isEditor=d=>d?.id==='songDialog'||d?.id==='lyricDialog';
const editorSave=d=>d.querySelector('[data-action=song-editor-save],[data-action=song-fix-save]');
const editorSaving=d=>d.id==='songDialog'?songSaving:!!editorSave(d)?.disabled;
const editorDirty=d=>{if(d.id==='songDialog')return songEdited;const words=d.querySelector('#lyricWords');return !!words&&words.value!==words.defaultValue;};
// again: a second press of × with the question already showing means it.
function closeEditor(d,again=false){
 if(!d?.open)return;
 if(editorSaving(d)){toast('Still saving. Wait a moment.');return;}
 if(!editorDirty(d)){d.close();return;}
 if(again&&d.querySelector('.unsaved-bar'))discardEditor(d);else askUnsaved(d);
}
let editorField=null;
document.addEventListener('focusin',ev=>{if(isEditor(ev.target.closest?.('dialog'))&&ev.target.matches('input,textarea,select'))editorField=ev.target;});
function askUnsaved(d){
 let bar=d.querySelector('.unsaved-bar');
 if(!bar){
  bar=document.createElement('div');bar.className='unsaved-bar';bar.setAttribute('role','alertdialog');bar.setAttribute('aria-label','Changes not saved');
  bar.innerHTML='<p class="dialog-feedback">Your changes are not saved yet.</p><button type="button" class="button primary" data-unsaved="keep">Keep editing</button><button type="button" class="button" data-unsaved="save">Save</button><button type="button" class="button danger" data-unsaved="discard">Discard</button>';
  d.querySelector('.dialog-top').after(bar);
 }
 bar.querySelector('[data-unsaved=keep]').focus();
}
function keepEditing(d){d.querySelector('.unsaved-bar')?.remove();(d.contains(editorField)?editorField:d.querySelector(DIALOG_FOCUS[d.id]))?.focus();}
function discardEditor(d){
 const values={},show=activeShow(library);for(const id of EDITOR_FIELDS){const el=d.querySelector('#'+id);if(el)values[id]=el.value;}
 lastDiscardedSongDraft=d.id==='lyricDialog'?{fix:lyricFix,values,name:'The fix for '+lyricFix.title}:
  {values,name:values.songTitle.trim()?'“'+values.songTitle.trim()+'”':'The new song',entryId:editorSave(d).dataset.songEntry,pending:pendingNewSong,library:libraryEdit,showId:show.id,sceneId:show.activeSceneId};
 songEdited=false;d.close();
 toast(lastDiscardedSongDraft.name+' was closed without saving.',{ms:12000,action:{label:'Reopen draft',run:reopenDiscarded}});
}
function reopenDiscarded(){
 const was=lastDiscardedSongDraft;if(!was)return;
 if($('#songDialog').open||$('#lyricDialog')?.open){toast('Finish the words open here first.');return;}
 lastDiscardedSongDraft=null;let d,note='';
 if(was.fix){lyricFix=was.fix;showLyricFix();d=$('#lyricDialog');}
 else{
  let entryId=was.entryId;
  if(entryId==='__library__')libraryEdit=was.library;
  else if(entryId==='__new__')pendingNewSong=was.pending;
  else{
   // The song may be in another item, or gone from the show since.
   const show=activeShow(library),here=()=>(draft.songs||[]).some(x=>x.entryId===entryId);
   if(!here()&&show.id===was.showId&&show.scenes.some(s=>s.id===was.sceneId))changeScene(was.sceneId,{quiet:true});
   if(!here()){entryId='__new__';pendingNewSong={song:newSong('New song')};note='That song is no longer in this show, so its words are here as a new song.';}
  }
  openSongEditor(entryId);d=$('#songDialog');songEdited=true;
 }
 for(const [id,value] of Object.entries(was.values)){const el=d.querySelector('#'+id);if(el)el.value=value;}
 if(note)toast(note);
}
document.addEventListener('click',ev=>{
 const choice=ev.target.closest?.('[data-unsaved]')?.dataset.unsaved;if(!choice)return;
 const d=ev.target.closest('dialog');
 if(choice==='keep')keepEditing(d);else if(choice==='discard')discardEditor(d);
 else{d.querySelector('.unsaved-bar').remove();editorSave(d).click();}
});
// Typing on answers the question too.
document.addEventListener('input',ev=>{const d=ev.target.closest?.('dialog');if(isEditor(d))d.querySelector('.unsaved-bar')?.remove();});
document.addEventListener('keydown',ev=>{
 if(ev.key!=='Escape'||ev.isComposing||ev.keyCode===229)return;
 const d=ev.target.closest?.('dialog[open]')||openDialogs().at(-1);
 if(!isEditor(d)||!editorDirty(d)&&!editorSaving(d))return;
 ev.preventDefault();ev.stopPropagation();if(ev.repeat)return;
 if(d.querySelector('.unsaved-bar'))keepEditing(d);else closeEditor(d);
},true);
document.addEventListener('cancel',ev=>{const d=ev.target;if(isEditor(d)&&(editorDirty(d)||editorSaving(d))){ev.preventDefault();closeEditor(d);}},true);
// Import songs: where each program keeps its songs, then the file picker. EasyWorship needs two files chosen together.
function openImportGuide(){
 let d=$('#importDialog');if(!d){d=document.createElement('dialog');d.id='importDialog';d.setAttribute('aria-labelledby','importTitle');document.body.append(d);}
 const row=(name,how)=>'<li><strong>'+name+'</strong> '+how+'</li>';
 d.innerHTML=dialogHead('Import songs','importTitle','song-import-close')+'<p class="small-note">Choose the files from the program you used before. You can choose many files at once (Ctrl+A selects all in a folder). The screen does not change.</p><ul class="import-sources">'+
  row('EasyWorship 6 or 7:','close EasyWorship first. Open <code>C:\\Users\\Public\\Documents\\Softouch\\EasyWorship\\Default</code>, then the version folder (often v6.1), then Databases, then Data. (Copy the folder and paste it into the address bar at the top of the file window.) Hold Ctrl, click <b>Songs.db</b> and <b>SongWords.db</b>, then Open. <button class="link-button" data-action="copy-url" data-copied="Copied. Paste it into the address bar at the top of the file window." data-url="C:\\Users\\Public\\Documents\\Softouch\\EasyWorship\\Default">Copy folder</button>')+
  row('ProPresenter 6:','the .pro6 files in Documents\\ProPresenter6.')+
  row('SongSelect (CCLI):','the .usr or .txt files you downloaded, usually in Downloads.')+
  row('OpenLP:','export the songs as OpenLyrics (.xml) in OpenLP, then choose those files.')+
  row('ChordPro or plain text:','.cho, .pro or .txt files, one song in each.')+
  row('A Wordlight song library file (.json):','for example one another church sent you. All its songs go into your library.')+
  '</ul><div class="timer-actions">'+button('Choose files','song-import-choose','upload','primary')+button('Cancel','song-import-close')+'</div>';
 if(!d.open)d.showModal();
}
// Adds a song snapshot to the show (checked against the show's limits first) and previews it.
// The songs whose place in an item the next song looked at takes: one put there by looking, or on screen since. Any other was
// added on purpose, now or before the studio was last opened.
const givesWay=new Set();
function addSongEntry(song,edit=false,hit=null,quiet=false){
 newChoice({keepMark:!!hit});clearSongScratch();
 // Each song gets its own item (an empty current item is reused). The complete item is checked before anything
 // changes, so a song that cannot be added leaves the show as it was. The screen is unchanged.
 const show=activeShow(library),entry={entryId:crypto.randomUUID(),song};
 draft=addContent(show,song.title,d=>{d.songs=[...(d.songs||[]),entry];});summaryCache=new WeakMap();
 showMatch(draft,entry.entryId,hit);
 remember();drawArrival(render);
 if(edit)openSongEditor(entry.entryId);else if(!quiet)toast(song.title+' added as its own item. Send to screen when ready.');
}
// Song files: Wordlight and FreeShow files, and other programs' formats (SongSelect, OpenLyrics, ChordPro, plain text;
// see song-import.mjs). One file goes into this show as its own item. Several go into the song library, which is how a
// church brings the songs it already has; songs already in the library (same title and first line) are skipped.
async function readImportedSong(file){
 if(file.size>5e6)throw new Error('the file is too large for one song');
 const text=decodeSongFile(new Uint8Array(await file.arrayBuffer()),file.name);
 return /\.(json|show)$/i.test(file.name)?readSongFile(JSON.parse(text)):songFromImportedFile(file.name,text);
}
$('#songFile')?.addEventListener('change',async ev=>{
 const files=[...ev.target.files];ev.target.value='';if(!files.length)return;
 // A whole library file chosen here goes into the song library, not into the show as one song.
 if(files.length===1&&isLocal&&await isLibraryFile(files[0])){await importLibraryFile(files[0]);return;}
 if(files.length===1&&!/\.db$/i.test(files[0].name)){try{addSongEntry(await readImportedSong(files[0]));}catch(err){toast(files[0].name+' could not be read: '+(err.message||'unknown format')+'.');}return;}
 if(!companionReady()){toast('Adding several songs at once needs the Wordlight companion. Start Wordlight on this computer, or import one song at a time.');return;}
 // EasyWorship 6 and 7: its two song databases, chosen together.
 const ewSongs=files.find(f=>/^songs\.db$/i.test(f.name)),ewWords=files.find(f=>/^songwords\.db$/i.test(f.name));
 if(ewSongs||ewWords){
  if(!ewSongs||!ewWords){toast('Choose both Songs.db and SongWords.db from EasyWorship (in its Databases\\Data folder).');return;}
  if(files.length>2){toast('Import the EasyWorship databases on their own, then the other song files.');return;}
  toast('Reading the EasyWorship songs… (close EasyWorship first, so its latest songs are in these files)');
  try{
   // Sent as the files themselves, one after the other, so the browser never holds a copy of the databases in memory.
   if(ewSongs.size+ewWords.size>100e6){toast('These EasyWorship databases are too large to import ('+Math.round((ewSongs.size+ewWords.size)/1e6)+' MB together; the limit is 100 MB).');return;}
   const r=await localFetch('/api/songs/library/import-easyworship?songsBytes='+ewSongs.size,{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:new Blob([ewSongs,ewWords])},300000);
   const result=await r.json().catch(()=>({}));
   if(!r.ok)throw new Error(result.error||'The EasyWorship songs could not be added.');
   toast('Added '+result.added+' EasyWorship song'+(result.added===1?'':'s')+' to the library.'+(result.skipped?' '+result.skipped+' already there were skipped.':'')+(result.failed?' '+result.failed+' left out: '+(result.errors||[]).slice(0,3).join('; ')+(result.failed>3?'…':'.'):''));
   forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);
  }catch(err){toast(err.message);}
  return;
 }
 const songs=[],problems=[];
 for(const file of files.slice(0,3000)){try{songs.push(await readImportedSong(file));}catch(err){problems.push(file.name+' ('+(err.message||'unknown format')+')');}}
 if(!songs.length){toast('None of these files could be read, for example '+problems[0]+'.');return;}
 toast('Adding '+songs.length+' songs to the song library…');
 try{
  const r=await localFetch('/api/songs/library/import',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({format:'wordlight-song-library',version:1,songs:songs.map(({id,...song})=>song)})},120000);
  const result=await r.json().catch(()=>({}));
  if(!r.ok)throw new Error(result.error||'The songs could not be added.');
  const unread=problems.length+(result.failed||0);
  toast('Added '+result.added+' song'+(result.added===1?'':'s')+' to the library.'+(result.skipped?' '+result.skipped+' already there were skipped.':'')+(unread?' '+unread+' could not be read'+(problems[0]?', for example '+problems[0]:'')+'.':''));
  forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);
 }catch(err){toast(err.message);}
});
// A song made here has no library copy yet. Saving it keeps it, so it can be found next time.
const notInLibrary=song=>/^native-/.test(song.id)&&companionReady();
// A song from the connected catalog is edited in this show only; it is never copied into the song library.
const catalogSong=song=>song.source.app==='catalog';
// Song editor: Save writes the library and this show. Only for this show leaves the library alone. FreeShow files are never written.
function openSongEditor(entryId){
 const isNew=entryId==='__new__'&&!!pendingNewSong,isLibrary=entryId==='__library__'&&!!libraryEdit;
 const entry=isNew||isLibrary?null:(draft.songs||[]).find(x=>x.entryId===entryId);if(!isNew&&!isLibrary&&!entry)return;
 const song=isNew?pendingNewSong.song:isLibrary?libraryEdit:entry.song;
 const arrangement=song.arrangements.find(a=>a.id===song.arrangementId)||song.arrangements[0],hiddenPages=Object.keys(arrangement.hidden||{}).length;
 const fresh=isNew||(song.title==='New song'&&!(song.sections||[]).some(s=>(s.slides||[]).some(t=>String(t).trim())));
 const show=activeShow(library),curKind=itemSummary(draft,deckFor(draft)).kind,existingOne=curKind==='Song'&&(draft.songs||[]).length===1?draft.songs[0]:null;
 const replacesInPlace=isNew&&(curKind==='Empty'||!!existingOne),isLiveNow=liveItemId(show)===show.activeSceneId;
 const newNote=existingOne?(isLiveNow?'This item is LIVE (screen stays unchanged until you send). Save song replaces “'+e(existingOne.song.title)+'” in this item with Undo, or choose Save to library only.':'Saves to your song library and replaces “'+e(existingOne.song.title)+'” in this item (no extra item added), or choose Save to library only.'):replacesInPlace?'Saves to your song library and loads into this empty item (no extra item added).':'Saves to your song library and adds to this show, or choose Save to library only.';
 $('#songDialog').innerHTML=dialogHead(fresh?'New song':'Edit song','songDialogTitle','song-editor-close','Close song editor')+
  '<p class="small-note">'+(song.source.app==='freeshow'?'The FreeShow file is never changed. ':'')+(isLibrary?'Fix the words and press Save. It changes your song library and marks the song as checked; songs already in a show keep their copy.':isNew&&companionReady()?newNote:notInLibrary(song)?'A new song is saved to your song library and this show.':catalogSong(song)?'This song is from the connected song catalog. Your changes are kept in this show only.':companionReady()?'Save updates your song library and this show. Use Only for this show for a one-off change, such as leaving out a verse today.':'Connect OBS to save to your song library too. For now this changes this show’s copy only.')+'</p>'+
  '<div class="field-row"><div>'+label('Title','songTitle')+input('songTitle',fresh?'':song.title,'maxlength="200" placeholder="The song\'s title"')+'</div><div>'+label('Author','songAuthor')+input('songAuthor',song.meta.author||song.meta.artist||'','maxlength="300"')+'</div></div>'+
  '<div class="field-row"><div>'+label('Copyright','songCopyright')+input('songCopyright',song.meta.copyright||'','maxlength="300"')+'</div><div>'+label('CCLI song number','songCcli')+input('songCcli',song.meta.ccli||'','maxlength="30"')+'</div></div>'+
  '<div class="field-row"><div>'+label('Other names or spellings','songAliases')+input('songAliases',song.meta.aliases||'','maxlength="500"')+'</div><div>'+label('Status','songStatus')+'<select id="songStatus">'+[['','Not set'],['checked','Checked'],['book','From a songbook'],['draft','Draft'],['reserve','Check first']].map(([v,n])=>'<option value="'+v+'" '+(v===(song.meta.status||'')?'selected':'')+'>'+n+'</option>').join('')+'</select></div></div>'+
  label('Lyrics','songLyrics')+'<textarea id="songLyrics" rows="16" spellcheck="false" placeholder="Verse 1&#10;First line of the verse&#10;Second line&#10;&#10;Chorus&#10;First line of the chorus">'+(fresh?'':e(songToText(song)))+'</textarea>'+
  tip('Start each section with its name on its own line: Verse 1, Chorus, Bridge (or [Verse 1]). A blank line starts a new slide; a slide with only (blank) is a blank cue.')+
  label('Arrangement'+(song.arrangements.length>1?' · '+e(arrangement.name):''),'songArrangementText')+input('songArrangementText',arrangementText(song),'maxlength="4000"')+
  tip('Section labels in the order they are sung, separated by commas. Repeats are fine: Verse 1, Chorus, Verse 2, Chorus.')+
  (hiddenPages?'<p class="small-note">This arrangement hides some slides for single repeats (from FreeShow). Changing the order shows all slides of each section.</p>':'')+
  '<p id="songEditError" class="small-note status-error" aria-live="polite"></p><div class="timer-actions song-editor-actions"><button class="button primary" data-action="song-editor-save" data-song-entry="'+e(entryId)+'">'+(notInLibrary(song)?'Save song':companionReady()&&!catalogSong(song)?'Save':'Save in this show')+'</button>'+(isNew&&companionReady()?'<button class="button" data-action="song-editor-library-only" data-song-entry="'+e(entryId)+'" title="Save to your song library without changing show items">Save to library only</button>':'')+(isLibrary?'<button class="button" data-action="song-editor-library-new" data-song-entry="__library__" hidden>Save as new song</button>':companionReady()&&!notInLibrary(song)&&!catalogSong(song)?'<button class="button" data-action="song-editor-show-only" data-song-entry="'+e(entryId)+'" title="Change this show and leave your song library as it is">Only for this show</button><button class="button" data-action="song-editor-library-new" data-song-entry="'+e(entryId)+'" hidden>Save as new song</button>':'<button class="button" data-action="song-editor-show-only" data-song-entry="'+e(entryId)+'" hidden>Only for this show</button>')+button('Cancel','song-editor-close')+'</div>';
 songEdited=false;
 if(!$('#songDialog').open)$('#songDialog').showModal();
}
document.addEventListener('click',async ev=>{
 const t=ev.target.closest('[data-action^="song-editor-"]');if(!t)return;
 if(t.dataset.action==='song-editor-close'){closeEditor($('#songDialog'),ev.detail<2);return;}
 if(songSaving)return;
 const isNew=t.dataset.songEntry==='__new__'&&!!pendingNewSong,isLibrary=t.dataset.songEntry==='__library__'&&!!libraryEdit;
 const entry=isNew||isLibrary?null:(draft.songs||[]).find(x=>x.entryId===t.dataset.songEntry);if(!isNew&&!isLibrary&&!entry)return;
 const baseSong=isNew?pendingNewSong.song:isLibrary?libraryEdit:entry.song;
 songSaving=true;
 try{
  if(!$('#songTitle').value.trim()){$('#songEditError').textContent='Type the song’s title first.';$('#songTitle').focus();return;}
  let song=editSong(baseSong,{title:$('#songTitle').value,meta:{author:$('#songAuthor').value,copyright:$('#songCopyright').value,ccli:$('#songCcli').value,aliases:$('#songAliases').value,status:$('#songDialog #songStatus').value},lyrics:$('#songLyrics').value,arrangement:$('#songArrangementText').value});
  if(t.dataset.action==='song-editor-library-only'&&isNew){
   const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:{...song,id:undefined},expectedModified:null})});
   const data=await r.json();if(!r.ok)throw new Error(data.error);
   song=data.song;pendingNewSong=null;$('#songDialog').close();
   toast(song.title+' saved to your song library. Show items unchanged.');
   forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);
   return;
  }
  if(isLibrary){
   const asNew=t.dataset.action==='song-editor-library-new';
   const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:{...song,id:asNew?undefined:song.id},expectedModified:asNew?null:song.source.modified})});
   const data=await r.json();
   if(r.status===409&&data.modified){$('#songEditError').textContent=data.error;$('[data-action=song-editor-library-new]').hidden=false;return;}
   if(!r.ok)throw new Error(data.error);
   $('#songDialog').close();forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);
   if($('#reviewDialog')?.open)await openSongReview();else loadSongReviewCount();
   toast(data.song.title+' saved to your song library.');return;
  }
  if(isNew)cleanDraft({...draft,songs:[{entryId:'check',song}]});
  else cleanDraft({...draft,songs:draft.songs.map(x=>x===entry?{entryId:entry.entryId,song}:x)});
  let note='saved in this show only';
  if(t.dataset.action!=='song-editor-show-only'&&companionReady()&&!catalogSong(baseSong)){
   // A library song is updated only if the library still has the version this copy came from.
   if(entry&&entry.entryId===songState.peekEntryId)songState.peekEntryId='';
   const asNew=t.dataset.action==='song-editor-library-new',fromLibrary=song.source.app==='wordlight'&&!asNew;
   const r=await localFetch('/api/songs/library',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({song:{...song,id:fromLibrary?song.id:undefined},expectedModified:fromLibrary?song.source.modified:null})});
   const data=await r.json();
   if(r.status===409&&data.modified){$('#songEditError').textContent=data.error;$('[data-action=song-editor-library-new]').hidden=false;return;}
   if(!r.ok)throw new Error(data.error);
   song=data.song;note=asNew?'saved as a new library song and in this show':'saved to your song library and in this show';
  }
  let replacedUndo=null;
  if(isNew){
   const show=activeShow(library),scene=activeScene(show),kind=itemSummary(draft,deckFor(draft)).kind;
   const existingOne=kind==='Song'&&(draft.songs||[]).length===1?draft.songs[0]:null;
   const newEntry={entryId:crypto.randomUUID(),song};
   clearSongScratch();
   if(kind==='Empty'||existingOne){
    const prevEntry=existingOne?clone(existingOne):null,prevSceneName=scene.name,prevTitle=existingOne?.song?.title||'';
    const prevExcluded=clone(draft.excludedSlides||[]),prevOrder=clone(draft.slideOrder||[]);
    cleanDraft({...draft,songs:[newEntry]});
    if(autoName(scene.name)||scene.name===prevTitle)renameScene(show,show.activeSceneId,song.title);
    draft.songs=[newEntry];
    draft.excludedSlides=(draft.excludedSlides||[]).filter(id=>!id.startsWith('song-'));
    draft.slideOrder=(draft.slideOrder||[]).filter(id=>!id.startsWith('song-'));
    summaryCache=new WeakMap();
    songState.peekEntryId='';songState.selected=song;songState.arrangementId=song.arrangementId;
    if(prevEntry){
     const targetShowId=show.id,targetSceneId=show.activeSceneId;
     const runUndo=()=>{
      const s=library.shows.find(x=>x.id===targetShowId);
      const d=s&&sceneDraft(s,targetSceneId);
      if(!d||d.songs?.length!==1||d.songs[0].entryId!==newEntry.entryId)return;
      d.songs=[prevEntry];d.excludedSlides=clone(prevExcluded);d.slideOrder=clone(prevOrder);renameScene(s,targetSceneId,prevSceneName);
      if(s.id===library.activeShowId&&s.activeSceneId===targetSceneId){
       draft=d;songState.peekEntryId='';songState.selected=prevEntry.song;songState.arrangementId=prevEntry.song.arrangementId;
       draft.previewId=deckFor(draft)[0]?.id||'';summaryCache=new WeakMap();
      }
      if(itemUndo?.showId===targetShowId)itemUndo=null;
      remember();render();
     };
     itemUndo={showId:targetShowId,label:'Undo replace song',undo:runUndo};
     replacedUndo={label:'Undo',run:runUndo};
    }
   }else{
    draft=addContent(show,song.title,d=>{d.songs=[...(d.songs||[]),newEntry];},{reuseEmpty:false});
    summaryCache=new WeakMap();
    songState.peekEntryId='';songState.selected=song;songState.arrangementId=song.arrangementId;
   }
   draft.previewId=deckFor(draft).find(x=>x.song?.entryId===newEntry.entryId)?.id||draft.previewId;
   pendingNewSong=null;
  }else{
   draft.songs=draft.songs.map(x=>x===entry?{entryId:entry.entryId,song}:x);
   // Removed or moved pages are stored by place, and the edit may have changed what is at each place.
   {const pages='song-'+entry.entryId+'-',other=id=>!id.startsWith(pages);draft.excludedSlides=(draft.excludedSlides||[]).filter(other);draft.slideOrder=(draft.slideOrder||[]).filter(other);}
   // An item named after the song follows a new title; a name the operator chose is kept.
   {const show=activeShow(library),scene=activeScene(show);if(scene.name===entry.song.title&&song.title!==entry.song.title)renameScene(show,scene.id,song.title);}
   draft.previewId=deckFor(draft).find(x=>x.song?.entryId===entry.entryId)?.id||draft.previewId;
  }
  $('#songDialog').close();remember();render();toast(song.title+' '+note+'. The screen is unchanged until you send.',replacedUndo?{action:replacedUndo}:{});
  // The Songs tab's results and counts include the song just saved, with the same search and filters.
  forgetCompanionSongs();if(tab==='songs')searchSongLibrary(false);
 }catch(err){$('#songEditError').textContent=(err.message||'That could not be saved.');const showOnly=$('[data-action=song-editor-show-only]');if(showOnly&&notInLibrary(baseSong))showOnly.hidden=false;}
 finally{songSaving=false;}
});
// A Wordlight song library file (Export library), whichever import button chose it.
async function importLibraryFile(file){
 try{
  if(file.size>50e6)throw new Error('That file is too large.');
  toast('Adding the songs from '+file.name+'…');
  const r=await bgFetch('/api/songs/library/import',{method:'POST',headers:{'Content-Type':'application/json'},body:await file.text()},120000),data=await r.json();if(!r.ok)throw new Error(data.error);
  forgetCompanionSongs();await searchSongLibrary(false);toast(data.added+' song'+(data.added===1?'':'s')+' added to your library'+(data.skipped?', '+data.skipped+' already there':'')+(data.failed?'. '+data.failed+' not imported: '+data.errors.join('; '):'.'));
 }catch(err){toast(err.message||'That library file could not be imported.');}
}
const isLibraryFile=async file=>/\.json$/i.test(file.name)&&/^\s*\{\s*"format"\s*:\s*"wordlight-song-library"/.test(await file.slice(0,200).text().catch(()=>''));
$('#songLibraryFile')?.addEventListener('change',async ev=>{
 const file=ev.target.files[0];ev.target.value='';if(!file)return;
 await importLibraryFile(file);
});

// Graphics panel. The dialog keeps its own draft of the settings. The preview shows the draft over a checkerboard
// (the holding background only when "Preview background" is ticked). Apply sends the draft's settings; each Show/Hide
// changes only that element on air and keeps every other unsent edit. Images live in the companion's store.
const graphicsEls=GRAPHICS_KINDS,wordsFields={card:'gCard',name:'gName'},graphicsIds={logo:'gLogo',timer:'gTimer',background:'gBg',ticker:'gTicker',...wordsFields};
// Reads the form into the draft without validating, so a half-typed field never blocks another action.
function readGraphicsForm(){
 if(!$('#gLogoAsset'))return;
 const v=id=>$('#'+id)?.value,on=id=>$('#'+id)?.checked;
 graphicsDraft={
  logo:{assetId:v('gLogoAsset'),position:v('gLogoPosition'),size:v('gLogoSize'),margin:v('gLogoMargin'),marginY:v('gLogoMarginY'),opacity:v('gLogoOpacity')},
  timer:{position:v('gTimerPosition'),hideAtZero:on('gTimerHide'),margin:v('gTimerMargin'),marginY:v('gTimerMarginY'),size:v('gTimerSize'),minutes:v('gTimerMinutes')},
  background:{kind:v('gBgKind'),color:v('gBgColor'),assetId:v('gBgAsset')},
  ticker:{text:v('gTickerText'),position:v('gTickerPosition'),passes:v('gTickerPasses'),speed:v('gTickerSpeed'),size:v('gTickerSize'),color:v('gTickerColor')},
  ...Object.fromEntries(Object.entries(wordsFields).map(([kind,id])=>[kind,{title:v(id+'Title'),subtitle:v(id+'Subtitle'),position:v(id+'Position'),margin:v(id+'Margin'),marginY:v(id+'MarginY'),size:v(id+'Size'),color:v(id+'Color'),box:on(id+'Box'),autoHideSeconds:v(id+'AutoHide')}]))};
 for(const [kind,id] of Object.entries(graphicsIds)){graphicsDraft[kind].onScreen=on(id+'OnScreen');graphicsDraft[kind].onObs=on(id+'OnObs');}
 savedForm={kind:v('gSavedKind')||savedForm.kind,name:v('gSavedName')??savedForm.name};graphicsSetupOpen=$('#graphicsSetup')?.open??graphicsSetupOpen;
 previewBackground=!!on('gBgPreview');
}
// The draft's settings with on-air visibility taken from live; throws for invalid input (shown in the dialog).
// A ticker on air keeps scrolling from where it is, unless its words changed: then it starts again from the right.
// One that has run all its passes is off, so applying settings (more passes, new words) never brings it back.
function graphicsForm(){
 const air=cleanGraphics(live.graphics),d=graphicsDraft||air,now=serverNow(),running=tickerShowing(air.ticker,now),restart=running&&d.ticker&&d.ticker.text!==air.ticker.text;
 const onAir=el=>el==='ticker'?{visible:running,savedId:running?air.ticker.savedId:'',startedAt:restart?now:air.ticker.startedAt}:{visible:air[el].visible,savedId:air[el].savedId};
 return cleanGraphics(Object.fromEntries(graphicsEls.map(el=>[el,{...d[el],...onAir(el)}])));
}
function previewGraphics(){
 const frame=$('#graphicsPreview');if(!frame)return;readGraphicsForm();let g;
 try{g=graphicsForm();$('#graphicsError').textContent='';}catch(err){$('#graphicsError').textContent=err.message;return;}
 // The ticker in the preview keeps going round, from when the window was opened, so its look can be judged.
 const shown=cleanGraphics({...g,logo:{...g.logo,visible:true},timer:{...g.timer,visible:true},card:{...g.card,visible:true},name:{...g.name,visible:true},ticker:{...g.ticker,visible:true,passes:0,startedAt:tickerPreviewStart},background:{...g.background,visible:previewBackground}});
 mountStage(frame,graphicsMarkup(shown).replace('<div class="stage-canvas graphics-canvas"','<div class="stage-canvas graphics-canvas" data-graphics-source="form"'));paintTimers(true);startTickers(frame);
}
let graphicsAssetError='',tickerPreviewStart=Date.now();
async function loadGraphicsAssets(){
 try{const r=await localFetch('/api/assets',{cache:'no-store'}),data=await r.json();if(!r.ok)throw new Error(data.error);graphicsAssets=data.assets||[];graphicsAssetError='';}
 catch(err){graphicsAssetError=err.message||'The image list could not be loaded.';}
}
async function openGraphics(){
 if(!isLocal){$('#graphicsDialog').innerHTML=dialogHead('Graphics','graphicsTitle','graphics-close')+'<p class="hint">Graphics use images stored by the local companion. Open the local studio to set them up.</p>';$('#graphicsDialog').showModal();return;}
 graphicsDraft=cleanGraphics(live.graphics);previewBackground=false;savedEditing='';savedForm={kind:'logo',name:''};graphicsSetupOpen=null;
 await loadGraphicsAssets();renderGraphicsPanel();if(!$('#graphicsDialog').open)$('#graphicsDialog').showModal();
 // The preview's ticker can only be measured once it can be seen.
 startTickers($('#graphicsDialog'));
}
function renderGraphicsPanel(){
 const air=cleanGraphics(live.graphics),g=graphicsDraft||air,opts=(list,value,names)=>list.map(x=>'<option value="'+x+'" '+(x===value?'selected':'')+'>'+(names?.[x]||(x.charAt(0).toUpperCase()+x.slice(1)).replace('-',' '))+'</option>').join('');
 const assetOpts=value=>'<option value="">None</option>'+(value&&!graphicsAssets.some(a=>a.id===value)?'<option value="'+value+'" selected>Current image</option>':'')+graphicsAssets.map(a=>'<option value="'+a.id+'" '+(a.id===value?'selected':'')+'>'+e(a.name)+' ('+a.width+'×'+a.height+')</option>').join('');
 const field=(name,control,cls='')=>'<label class="graphics-field '+cls+'"><span>'+name+'</span>'+control+'</label>';
 const num=(id,name,value,[min,max],cls='')=>field(name,'<input class="input" id="'+id+'" type="number" min="'+min+'" max="'+max+'" value="'+e(value)+'">',cls);
 const place=(id,name,value)=>field('Position','<select id="'+id+'" aria-label="'+name+' position">'+opts(GRAPHICS_POSITIONS,value)+'</select>');
 const check=(id,name,on)=>'<label class="graphics-check"><input id="'+id+'" type="checkbox" '+(on?'checked':'')+'> '+name+'</label>';
 // A ticker that has run all its passes is still switched on, but nothing shows, so it offers Show again.
 const shownNow=el=>el==='ticker'?tickerShowing(air.ticker,serverNow()):air[el].visible;
 const toggle=(el,name)=>{const shown=shownNow(el);return '<button class="button'+(shown?' active':'')+'" data-action="graphics-'+(shown?'hide':'show')+'" data-graphics-el="'+el+'" aria-label="'+(shown?'Hide ':'Show ')+name+' on the graphics output">'+(shown?'Hide ':'Show ')+name+'</button>';};
 const offObs=el=>el==='timer'&&air.timer.onObs&&!air.timer.savedId&&!cleanTimer(live.timer).onObs;
 const places=el=>[air[el].onScreen&&'projector',air[el].onObs&&!offObs(el)&&'OBS'].filter(Boolean).join(' and ');
 const row=(title,el,body)=>'<section class="graphics-card-panel'+(shownNow(el)?' on':'')+'"><div class="graphics-card-head"><strong>'+title+'</strong><span class="graphics-status">'+(!shownNow(el)?'Off':'LIVE'+(places(el)?' · '+places(el):''))+'</span>'+(air[el].visible&&offObs(el)?'<span class="graphics-off">Hidden from OBS by the Timer settings</span><button class="button" data-action="timer">Timer settings</button>':'')+toggle(el,title.toLowerCase())+'</div>'+body+'<div class="graphics-places"><span>Show on</span>'+check(graphicsIds[el]+'OnScreen','Projector',g[el].onScreen)+check(graphicsIds[el]+'OnObs','OBS',g[el].onObs)+'</div></section>';
 const margins=(id,item)=>num(id+'Margin','Side gap (px)',item.margin,GRAPHICS_LIMITS.margin)+num(id+'MarginY','Edge gap (px)',item.marginY,GRAPHICS_LIMITS.marginY);
 const saved=settings().savedGraphics||[],editing=saved.find(s=>s.id===savedEditing);
 const words=(title,kind,first,second)=>{const id=wordsFields[kind],w=g[kind],text=(key,name,max)=>field(name,'<input class="input" id="'+id+key+'" maxlength="'+max+'" value="'+e(w[key.toLowerCase()])+'">','half');
  return row(title,kind,'<div class="graphics-grid">'+text('Title',first,GRAPHICS_LIMITS.titleLength)+text('Subtitle',second,GRAPHICS_LIMITS.subtitleLength)+place(id+'Position',title,w.position)+num(id+'Size','Size (%)',w.size,GRAPHICS_LIMITS.cardSize)+margins(id,w)+num(id+'AutoHide','Auto-hide (s)',w.autoHideSeconds,GRAPHICS_LIMITS.autoHideSeconds)+field('Box color','<input id="'+id+'Color" type="color" value="'+w.color+'" aria-label="'+title+' box color">')+check(id+'Box','Box behind the words',w.box)+'</div>');};
 $('#graphicsDialog').innerHTML=dialogHead('Graphics','graphicsTitle','graphics-close')+
  (saved.length?'<div data-saved-graphics="edit"></div>':'')+'<details id="graphicsSetup" '+(!saved.length||graphicsSetupOpen?'open':'')+'><summary'+(saved.length?'':' hidden')+'>Set up or add a graphic</summary><div class="graphics-layout"><div class="graphics-side"><div id="graphicsPreview" class="stage-frame lower-preview graphics-preview" aria-label="Preview of these settings; the checkerboard is transparent"></div><p class="small-note">Drag anything in the picture to place it. It snaps to the middle.</p><p id="graphicsError" class="small-note status-error" aria-live="polite"></p>'+(graphicsAssetError?'<p class="small-note status-error">Images: '+e(graphicsAssetError)+'</p>':'')+
  '<div class="saved-form"><strong>'+(editing?'Change “'+e(editing.name)+'”':'Save to the list')+'</strong><select id="gSavedKind" aria-label="Which graphic to save" '+(editing?'disabled':'')+'>'+graphicsEls.map(kind=>'<option value="'+kind+'" '+(kind===savedForm.kind?'selected':'')+'>'+KIND_NAMES[kind]+'</option>').join('')+'</select><input class="input" id="gSavedName" maxlength="60" placeholder="Name, such as Church logo" aria-label="Name in the list" value="'+e(savedForm.name)+'">'+button(editing?'Save changes':'Save to list','graphics-saved-save')+(editing?button('Cancel','graphics-saved-cancel'):'')+'</div>'+
  '<div class="timer-actions"><button class="button primary" data-action="graphics-apply" title="Send these settings; elements that are on air update, nothing is shown or hidden">Apply settings</button>'+button('Open graphics window','graphics-window')+'</div><p class="small-note">Apply updates graphics that are already on. Show and Hide switch each one.</p></div><div class="graphics-cards">'+
  row('Logo','logo','<div class="graphics-grid five">'+field('Image','<select id="gLogoAsset" aria-label="Logo image">'+assetOpts(g.logo.assetId)+'</select>','wide')+button('Upload','graphics-upload-logo','upload')+place('gLogoPosition','Logo',g.logo.position)+num('gLogoSize','Width (px)',g.logo.size,GRAPHICS_LIMITS.logoSize)+margins('gLogo',g.logo)+num('gLogoOpacity','Opacity (%)',g.logo.opacity,GRAPHICS_LIMITS.opacity)+'</div>')+
  row('Timer','timer','<div class="graphics-grid">'+place('gTimerPosition','Timer',g.timer.position)+num('gTimerSize','Text size (px)',g.timer.size,GRAPHICS_LIMITS.timerSize)+margins('gTimer',g.timer)+num('gTimerMinutes','Countdown (min)',g.timer.minutes,GRAPHICS_LIMITS.minutes,savedForm.kind==='timer'?'':'only-saved')+check('gTimerHide','Hide at 0:00',g.timer.hideAtZero)+'</div><div class="graphics-clock">'+button('Start','graphics-timer-start')+button('Pause','graphics-timer-pause')+button('Reset','graphics-timer-reset')+'<span class="small-note" id="gTimerState"></span>'+tip('The same clock as the slide timer; set its duration and look in Timer. Turn off the slide timer overlay so OBS does not show it twice.')+'</div>')+
  row('Background','background','<div class="graphics-grid">'+field('Type','<select id="gBgKind" aria-label="Background type">'+opts(['color','image'],g.background.kind,{color:'Color',image:'Image'})+'</select>')+field('Color','<input id="gBgColor" type="color" value="'+g.background.color+'" aria-label="Background color">')+field('Image','<select id="gBgAsset" aria-label="Background image">'+assetOpts(g.background.assetId)+'</select>')+button('Upload','graphics-upload-background','upload')+check('gBgPreview','Show in the preview',previewBackground)+'</div><p class="small-note">A holding screen that covers everything under it. It stays off until you press Show.</p>')+
  words('Title card','card','Title','Subtitle')+words('Name','name','Name','Role or second line')+
  row('Ticker','ticker','<div class="graphics-grid">'+field('Words','<input class="input" id="gTickerText" maxlength="'+GRAPHICS_LIMITS.tickerLength+'" placeholder="Such as: You are welcome to our service" value="'+e(g.ticker.text)+'">','full')+field('Position','<select id="gTickerPosition" aria-label="Ticker position">'+opts(['bottom','top'],g.ticker.position)+'</select>')+field('Runs','<select id="gTickerPasses" aria-label="How many times it runs">'+[1,2,3,5,10,0].map(n=>'<option value="'+n+'" '+(String(n)===String(g.ticker.passes)?'selected':'')+'>'+tickerRuns(n).replace(/^./,c=>c.toUpperCase())+'</option>').join('')+'</select>')+num('gTickerSpeed','Speed (px/s)',g.ticker.speed,GRAPHICS_LIMITS.tickerSpeed)+num('gTickerSize','Size (%)',g.ticker.size,GRAPHICS_LIMITS.tickerSize)+field('Band color','<input id="gTickerColor" type="color" value="'+g.ticker.color+'" aria-label="Ticker band color">')+'</div>'+tip('Words that scroll from right to left in a band, like the news. It runs the times chosen and then goes away by itself. Titles, names and the lower third move up out of its way while it runs. A speed of 120 is easy to read. The phone can send a quick one too.'))+
  '</div></div></details><div class="graphics-foot"><button class="button" data-action="graphics-clean" title="Take images that the graphics and the shows in this studio do not use out of the image library. Their files are kept, so shows saved elsewhere still show them.">Remove unused images</button></div>';
 $('#gSavedKind').addEventListener('change',ev=>$('#gTimerMinutes').closest('.graphics-field').classList.toggle('only-saved',ev.target.value!=='timer'));
 for(const el of $('#graphicsSetup').querySelectorAll('input,select'))el.addEventListener('input',previewGraphics);
 $('#graphicsPreview').addEventListener('pointerdown',dragGraphic);
 $('#graphicsSetup').addEventListener('toggle',()=>startTickers($('#graphicsPreview')));
 paintSavedGraphics();previewGraphics();
}
// Dragging in the preview fills in the position and the two distances, so the boxes always say where it is.
function dragGraphic(ev){
 const el=ev.target.closest('[data-graphics-kind]'),id=el&&graphicsIds[el.dataset.graphicsKind];if(!id||id==='gBg'||id==='gTicker'||ev.button)return;
 ev.preventDefault();
 const frame=$('#graphicsPreview'),canvas=frame.firstElementChild.getBoundingClientRect(),box=el.getBoundingClientRect(),scale=canvas.width/1920;
 const width=box.width/scale,height=box.height/scale,held={x:ev.clientX-box.x,y:ev.clientY-box.y};
 const move=at=>{
  const x=Math.min(1920-width,Math.max(0,(at.clientX-held.x-canvas.x)/scale)),y=Math.min(1080-height,Math.max(0,(at.clientY-held.y-canvas.y)/scale)),place=dropPlace(x,y,width,height);
  for(const [field,value] of [['Position',place.position],['Margin',place.margin],['MarginY',place.marginY]])if(value!==undefined)$('#'+id+field).value=value;
  previewGraphics();
 };
 const stop=()=>{window.removeEventListener('pointermove',move);window.removeEventListener('pointerup',stop);window.removeEventListener('pointercancel',stop);};
 window.addEventListener('pointermove',move);window.addEventListener('pointerup',stop);window.addEventListener('pointercancel',stop);
}
// The saved graphics in whichever window shows them (Graphics or Timer). Drawn again only when the list itself changed.
// Typed words are saved as a button is pressed, so they must not redraw it: the press would be lost.
function paintSavedGraphics(){
 const items=settings().savedGraphics||[];
 for(const root of document.querySelectorAll('[data-saved-graphics]')){
  const html=savedGraphicsMarkup(items,{edit:root.dataset.savedGraphics==='edit'});
  if(root.dataset.drawn!==html&&!root.contains(document.activeElement?.closest?.('input'))){root.dataset.drawn=html;root.innerHTML=html;}
  const section=root.closest('[data-saved-section]');if(section)section.hidden=!isLocal||!items.length;
 }
 paintSavedGraphicStates(true);
}
function paintSavedGraphicStates(includeClosed=false){
 for(const root of document.querySelectorAll('[data-saved-graphics]')){
  const dlg=root.closest('dialog');if(!includeClosed&&dlg&&!dlg.open)continue;
  paintSavedStates(root,settings().savedGraphics||[],live,serverNow());
 }
}
// A saved graphic with what its tile shows now, which may not have been saved yet.
function savedWithWords(id,root){
 const item=(settings().savedGraphics||[]).find(g=>g.id===id);
 return item?savedFromTile(item,root):null;
}
// One press at a time, each on top of the last, so pressing two quickly does both. `on` is worked out when its turn
// comes: undefined means the other way round from now.
let savedPresses=Promise.resolve();
function switchSavedGraphic(item,on){
 return savedPresses=savedPresses.then(async()=>{
  try{await publishChange({...live,...switchSaved(item,live,on??!savedIsOn(item,live,serverNow()),serverNow())});}catch(err){toast(err.message);}
  paintSavedGraphicStates();
 });
}
// What is typed or chosen in the list is kept for next time, and changes at once while that graphic is on.
let savedEdits=Promise.resolve();
document.addEventListener('change',ev=>{
 if(!ev.target.matches?.('[data-saved-text],[data-saved-set]'))return;
 const el=ev.target.closest('[data-saved-id]'),item=savedWithWords(el.dataset.savedId,el);if(!item)return;
 if(!item.look.onScreen&&!item.look.onObs){ev.target.checked=true;toast('It has to show somewhere. Press “'+item.name+'” to switch it off.');return;}
 if(savedIsOn(item,live,serverNow()))switchSavedGraphic(item,hasWords(item));
 // One after the other, so changing two quickly keeps both.
 savedEdits=savedEdits.then(()=>changeSettings({savedGraphics:(settings().savedGraphics||[]).map(g=>g.id===item.id?item:g)}));
});
// Stores an image in the companion's image store and returns it. Normalized in the browser first: logos up to 512 px
// wide (PNG keeps transparency), everything else up to 1920 × 1080 (JPEG).
async function storeImage(file,{logo=false}={}){
 let bitmap,canvas;
 try{
  if(!['image/png','image/jpeg','image/webp'].includes(file.type))throw new Error('Use a PNG, JPEG or WebP image. SVG is not accepted.');
  if(file.size>20e6)throw new Error('That image file is larger than 20 MB.');
  bitmap=await createImageBitmap(file);
  if(bitmap.width>8192||bitmap.height>8192)throw new Error('That image is larger than 8192 pixels.');
  const scale=Math.min(1,logo?512/bitmap.width:Math.min(1920/bitmap.width,1080/bitmap.height));
  canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
  const blob=await new Promise(r=>canvas.toBlob(r,logo?'image/png':'image/jpeg',.9));
  const r=await localFetch('/api/assets?name='+encodeURIComponent(file.name.replace(/\.[^.]+$/,'')),{method:'POST',headers:{'Content-Type':blob.type},body:blob},120000);
  const data=await r.json();if(!r.ok)throw new Error(data.error);
  return data.asset;
 }finally{bitmap?.close();if(canvas){canvas.width=0;canvas.height=0;}}
}
// Pictures: each chosen image becomes a picture slide in the presentation, in the order chosen.
$('#pictureFiles')?.addEventListener('change',async ev=>{
 const files=[...ev.target.files];ev.target.value='';if(!files.length)return;
 let added=0;const problems=[];
 for(const file of files.slice(0,50)){
  try{const asset=await storeImage(file);if(!addTextSlide('content',{image:asset.id,name:file.name.replace(/\.[^.]+$/,'').slice(0,100)}))break;added++;}
  catch(err){problems.push(file.name+': '+(err.message||'not stored'));}
 }
 await loadGraphicsAssets().catch(()=>{});
 if(added)toast(added===1?'Picture added as a slide. Send to screen when ready.':added+' pictures added as slides. Send to screen when ready.');
 if(problems.length)toast((added?'Some pictures were not added. ':'')+problems[0]+(problems.length>1?' (and '+(problems.length-1)+' more)':''));
});
$('#graphicsFile')?.addEventListener('change',async ev=>{
 const file=ev.target.files[0];ev.target.value='';if(!file)return;
 try{
  const logo=graphicsUpload==='logo',data={asset:await storeImage(file,{logo})};
  if(graphicsUpload==='slide-background'){await loadGraphicsAssets();draft.backgroundAssetId=data.asset.id;remember();if(tab==='design')renderDesign();renderPreview();toast('Background image stored and used for this item.');return;}
  if(graphicsUpload==='slide-picture'){const s=activeTextSlide();if(s){await loadGraphicsAssets();s.image=data.asset.id;s.name=file.name.replace(/\.[^.]+$/,'').slice(0,100);remember();renderSlides();renderPreview();renderDeck();toast('Picture attached to slide.');}return;}
  if(graphicsUpload==='standby-preset'){await loadGraphicsAssets();setStandbyFormAsset(data.asset);toast('Standby image uploaded. Click Add to save this section.');return;}
  readGraphicsForm();await loadGraphicsAssets();
  if(logo)graphicsDraft.logo.assetId=data.asset.id;else{graphicsDraft.background.assetId=data.asset.id;graphicsDraft.background.kind='image';}
  renderGraphicsPanel();toast('Image stored. Apply settings or Show to use it.');
 }catch(err){toast(err.message||'That image could not be stored.');}
});
async function handleGraphicsAction(action,t){
 try{
  if(action==='graphics-open'){await openGraphics();return;}
  if(action==='graphics-close'){$('#graphicsDialog').close();return;}
  if(action==='graphics-window'){if(!window.open('./?view=graphics','wordlight-graphics','popup,width=1280,height=720'))toast('Allow pop-ups for this site to open the graphics window.');return;}
  if(action==='graphics-upload-logo'||action==='graphics-upload-background'){readGraphicsForm();graphicsUpload=action.endsWith('logo')?'logo':'background';chooseFile($('#graphicsFile'));return;}
  if(action==='graphics-saved'){const el=t.closest('[data-saved-id]'),item=savedWithWords(el.dataset.savedId,el);if(item)await switchSavedGraphic(item);return;}
  readGraphicsForm();
  const saved=settings().savedGraphics||[],savedId=t.closest('[data-saved-id]')?.dataset.savedId;
  if(action==='graphics-saved-edit'){
   const item=saved.find(g=>g.id===savedId);if(!item)return;
   graphicsDraft={...graphicsForm(),[item.kind]:{...item.look}};previewBackground=item.kind==='background';savedEditing=item.id;savedForm={kind:item.kind,name:item.name};graphicsSetupOpen=true;renderGraphicsPanel();$('#gSavedName').focus();$('#graphicsPreview').scrollIntoView({block:'nearest'});return;
  }
  if(action==='graphics-saved-cancel'){savedEditing='';savedForm={kind:'logo',name:''};renderGraphicsPanel();return;}
  if(action==='graphics-saved-remove'){
   const item=saved.find(g=>g.id===savedId);if(!item)return;
   if(savedIsOn(item,live,serverNow()))throw new Error('Switch “'+item.name+'” off first.');
   if(savedEditing===savedId){savedEditing='';savedForm={kind:'logo',name:''};}
   if(await changeSettings({savedGraphics:saved.filter(g=>g.id!==savedId)})){renderGraphicsPanel();toast('“'+item.name+'” removed from the list.',{action:{label:'Undo',run:async()=>{await changeSettings({savedGraphics:saved});if($('#graphicsDialog').open)renderGraphicsPanel();}}});}return;
  }
  if(action==='graphics-saved-save'){
   const editing=saved.find(g=>g.id===savedEditing),kind=editing?.kind||savedForm.kind,name=savedForm.name.trim();
   if(!name)throw new Error('Type a name for it first, such as Church logo.');
   if(!editing&&saved.length>=MAX_SAVED_GRAPHICS)throw new Error('The list holds '+MAX_SAVED_GRAPHICS+' graphics. Remove one first.');
   const item=cleanSavedGraphics([{id:editing?.id||'g-'+Date.now().toString(36),name,kind,look:graphicsForm()[kind]}])[0];
   if(!item)throw new Error('Choose an image first.');
   if(!await changeSettings({savedGraphics:editing?saved.map(g=>g.id===item.id?item:g):[...saved,item]}))throw new Error('It was not saved. Try again.');
   if(editing&&savedIsOn(item,live,serverNow()))await switchSavedGraphic(item,hasWords(item));
   savedEditing='';savedForm={kind:'logo',name:''};graphicsSetupOpen=false;renderGraphicsPanel();toast('“'+name+'” saved.');return;
  }
  if(action==='graphics-timer-start'||action==='graphics-timer-pause'||action==='graphics-timer-reset'){if(await publishChange({...live,timer:changeTimer(cleanTimer(live.timer),action.slice(15),serverNow())}))renderGraphicsPanel();return;}
  if(action==='graphics-clean'){
   const g=graphicsForm(),used=new Set([g.logo.assetId,g.background.assetId,cleanGraphics(live.graphics).logo.assetId,cleanGraphics(live.graphics).background.assetId,live.style?.backgroundAssetId,live.standby?.assetId,...(settings().standbyPresets||[]).map(p=>p.assetId),...live.slides.map(s=>s.format?.image),...backgroundAssetIds(library)].filter(Boolean));
   if(graphicsAssetError)throw new Error('The image list could not be loaded, so nothing was removed.');
   let removed=0;for(const a of graphicsAssets)if(!used.has(a.id)){const r=await bgFetch('/api/assets/'+a.id,{method:'DELETE'},10000);if(r.ok)removed++;}
   await loadGraphicsAssets();renderGraphicsPanel();toast(removed+' unused image'+(removed===1?'':'s')+' removed from the image library.');return;
  }
  if(action==='graphics-apply'){if(await publishChange({...live,graphics:graphicsForm()})){renderGraphicsPanel();toast('Graphics settings applied.');}return;}
  if(action==='graphics-show'||action==='graphics-hide'){
   const el=t.dataset.graphicsEl;if(!graphicsEls.includes(el))return;
   const air=cleanGraphics(live.graphics);
   // Hide changes only visibility, so unsent or invalid edits elsewhere never block it.
   if(action==='graphics-hide'){if(await publishChange({...live,graphics:{...air,[el]:{...air[el],visible:false,savedId:''}}}))renderGraphicsPanel();return;}
   // A ticker shown starts from the right edge now.
   const one=cleanGraphics({...air,[el]:{...(graphicsDraft?.[el]||air[el]),visible:true,savedId:'',...(el==='ticker'?{startedAt:serverNow()}:{})}});
   if(!one[el].visible)throw new Error(el==='logo'?'Choose a logo image first.':wordsFields[el]||el==='ticker'?'Type the words first.':el==='background'&&one.background.kind==='image'?'Choose a background image first.':'This cannot be shown yet.');
   if(await publishChange({...live,graphics:one}))renderGraphicsPanel();
  }
 }catch(err){toast(err.message);}
}

// A file input outside an open modal dialog is inert, so its chooser would not open. Move the input into the open
// dialog just before opening the chooser, and back to the page once a file is chosen or the chooser is cancelled,
// so a dialog that redraws itself cannot remove it. The existing change handlers stay on the element.
function chooseFile(input){
 if(!input)return;
 const dialog=document.querySelector('dialog[open]');if(dialog&&!dialog.contains(input))dialog.append(input);
 input.click();
}
for(const input of document.querySelectorAll('input[type=file]')){
 const home=()=>{if(input.parentElement!==document.body)document.body.append(input);};
 // Registered once per input, in the capture phase so it runs before any handler that redraws a dialog.
 input.addEventListener('change',home,{capture:true});input.addEventListener('cancel',home,{capture:true});
}

// OBS scenes under the live copy while OBS scene sync is enabled: the scene OBS is on, the cameras and the last scenes
// picked, with every scene one press away in a panel that opens beside the live copy (see obs-scenes.mjs).
document.addEventListener('pointerdown',ev=>{
 if(ev.target?.closest?.('#liveSongBar [data-action="song-live-jump"]'))lastSongChipClickAt=Date.now();
},true);
// On a wide window the panel covers the sidebar and preview and leaves the live copy, its scenes and Hide screen free.
// In Live only it covers the next slide instead, for the same reason.
function placeScenePanel(){
 if(obsScenePanel.hidden)return;
 const main=$('.main')?.getBoundingClientRect(),column=$('.live-column')?.getBoundingClientRect();if(!main||!column)return;
 const next=liveOnly?$('.next-column').getBoundingClientRect():null,over=next&&next.left>column.left;
 const beside=column.left-main.left>200,top=Math.max(8,main.top+4);
 obsScenePanel.style.top=top+'px';
 obsScenePanel.style.maxHeight='calc(100vh - '+(top+8)+'px)';
 obsScenePanel.style.left=over?next.left-6+'px':'';
 obsScenePanel.style.right=(beside?innerWidth-column.left+6:8)+'px';
}
function showScenePanel(open){
 if(obsScenePanel.hidden===!open)return;
 obsScenePanel.hidden=!open;paintLiveObsBar();placeScenePanel();
}
addEventListener('resize',placeScenePanel);
document.addEventListener('click',async ev=>{
 const expected=ev.target.closest?.('[data-obs-switch]')?.dataset.obsSwitch;
 if(expected){if(await switchObsScene(expected))paintLiveObsBar();else toast('OBS did not switch to “'+expected+'”. Switch it in OBS.');return;}
 if(ev.target.closest?.('[data-obs-all]')){showScenePanel(obsScenePanel.hidden);return;}
 const scene=ev.target.closest?.('#obsScenePanel [data-obs-scene]')?.dataset.obsScene;
 if(scene&&!quickScenes(getObsStatus()?.scenes||[]).includes(scene)){recentScenes.add(scene);paintLiveObsBar();}
});
// The panel stays open while scenes are picked, so a second click can never land on a button underneath it. Pressing
// anything outside it and the live column puts it away.
document.addEventListener('pointerdown',ev=>{
 if(!obsScenePanel.hidden&&!ev.target.closest?.('#obsScenePanel,.live-column,.preview-toolbar'))showScenePanel(false);
});
document.addEventListener('keydown',ev=>{
 if(ev.key==='Escape'&&!obsScenePanel.hidden&&!document.querySelector('dialog[open]')){ev.preventDefault();showScenePanel(false);$('[data-obs-all]')?.focus();}
});
function paintLiveObsBar(){
 paintStandbyControl();
 const bar=$('#liveObsBar');if(!bar)return;
 const s=getObsStatus(),enabled=!!(isLocal&&s?.enabled),connected=!!(enabled&&s.connected&&s.scenes?.length);
 const autoBtn=enabled?'<button class="button obs-auto-toggle'+(s.autoPaused?' paused':' active')+'" type="button" data-obs-auto-toggle aria-pressed="'+(!s.autoPaused)+'" title="'+(s.autoPaused?'Automatic OBS scene switching is paused (camera safe). Click to resume.':'OBS switches scenes automatically with Wordlight. Click to pause while keeping the camera live.')+'">'+(s.autoPaused?'Auto: Paused':'Auto: On')+'</button>':'';
 const authErr=!!(!s?.connected&&!s?.connecting&&/password/i.test(s?.lastError||''));
 const waitLabel=s?.connected?'Loading scenes…':s?.connecting?'Connecting…':authErr?'OBS password error':'Waiting for OBS';
 const waitTitle=s?.lastError?' title="'+e(s.lastError)+'"':'';
 if(!connected)obsScenePanel.hidden=true;
 const open=!obsScenePanel.hidden;
 const quick=connected?[...quickScenes(s.scenes),...recentScenes.list(s.scenes)]:[];
 // OBS was put on another scene by hand and Wordlight left it there: say so, with one press to go to the slide's scene.
 const other=s?.sceneMismatch,mismatch=other?.expected&&other.expected!==s.currentScene?
  '<div class="obs-mismatch"><span title="OBS is on “'+e(other.current)+'” · slide expects “'+e(other.expected)+'”">OBS is on “<strong>'+e(other.current)+'</strong>” · slide expects “<strong>'+e(other.expected)+'</strong>”</span><button class="button" type="button" data-obs-switch="'+e(other.expected)+'" title="Switch OBS to '+e(other.expected)+'">Switch</button></div>':'';
 const html=connected?'<div class="obs-bar-head"><span class="obs-now" title="'+e(s.currentScene)+'">OBS: <strong>'+e(s.currentScene||'no scene')+'</strong></span>'+autoBtn+'<button class="button obs-all" type="button" data-obs-all aria-expanded="'+open+'" aria-controls="obsScenePanel">'+(open?'Close scenes':'All scenes')+'</button></div>'+mismatch+
   '<div class="obs-quick">'+quick.map(name=>sceneButton({name},s.currentScene)).join('')+'</div>'
  :enabled?'<div class="obs-bar-head"><span class="small-note">OBS sync</span>'+autoBtn+'<span class="obs-waiting-tag'+(authErr?' error':'')+'"'+waitTitle+'>'+waitLabel+'</span><button class="link-button obs-open-settings" type="button" data-action="settings-obs">Settings</button></div>':'';
 bar.hidden=!enabled;
 if(html!==lastLiveObsHtml){lastLiveObsHtml=html;bar.innerHTML=html;}
 const panelHtml=open?scenePanelMarkup(s):'';
 if(panelHtml!==lastScenePanelHtml){lastScenePanelHtml=panelHtml;obsScenePanel.innerHTML=panelHtml;}
}
// A quick text (Settings, the phone's presets, Quick jump) goes to its chosen target (slide, scrolling ticker, or
// stage message). If it has {blanks} like {plate} or {name}, a small dialog asks for them before sending.
async function dispatchQuickText({id,label,heading,body,target}){
 const h=String(heading||'').trim(),b=String(body||'').trim(),dest=QUICK_TEXT_TARGETS.includes(target)?target:'slide';
 if(!h&&!b)return toast('That quick text has no words.');
 const combined=[h,b].filter(Boolean).join(' · ');
 if(dest==='ticker'){
  const g=cleanGraphics(live.graphics);
  const next={...live,graphics:cleanGraphics({...g,ticker:{...g.ticker,visible:true,text:combined.slice(0,GRAPHICS_LIMITS.tickerLength),savedId:'',startedAt:serverNow()}}),updated:Math.max(Date.now(),Number(live.updated||0)+1)};
  const sent=await publishChange(next);
  if(sent)toast('Ticker running: '+combined.slice(0,60));
  return !!sent;
 }
 if(dest==='stage'){
  if(!isLocal)return toast('Stage messages need the local companion.');
  try{
   const r=await bgFetch('/api/stage',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({message:combined.slice(0,200)})},8000);
   if(!r.ok)throw new Error('Could not send the stage message.');
   toast('Sent to stage display.');return true;
  }catch(err){toast(err.message);return false;}
 }
 const slide=cleanTextSlide({id:'quick-'+String(id||'text').replace(/[^A-Za-z0-9_-]/g,''),heading:h,body:b,align:'center',fit:true,markdown:true});
 const look=cleanDraft({schema:1,passage:'',reference:'',translation:'',includePassage:false,theme:draft.theme,font:draft.font,fontSize:draft.fontSize,bold:draft.bold,italic:draft.italic,brand:draft.brand,accent:draft.accent,fit:draft.fit,fitPadding:draft.fitPadding,backgroundAssetId:draft.backgroundAssetId,backgroundDim:draft.backgroundDim,referenceSize:draft.referenceSize,lowerReferenceSize:draft.lowerReferenceSize,referenceColor:draft.referenceColor,title:h||label||'Text',textSlides:[slide]});
 const next={...snapshot(look),showTitle:h||label||'Text',timer:cleanTimer(live.timer),lowerThird:cleanLowerThird(live.lowerThird),graphics:cleanGraphics(live.graphics),updated:Math.max(Date.now(),Number(live.updated||0))+1};
 const asked=performance.now(),sent=await putUp(next);
 if(sent&&hiddenAt<=asked)toast(sentMessage(label||h||'The quick text',sent));
 return !!sent;
}
function openTemplateDialog(preset,blanks){
 const d=$('#templateDialog');if(!d)return dispatchQuickText(preset);
 const defTarget=QUICK_TEXT_TARGETS.includes(preset?.target)?preset.target:'slide';
 d.innerHTML='<div class="dialog-top"><h2 id="templateTitle">'+e(preset.label||'Fill in template')+'</h2><button class="icon-button" type="button" data-tpl="close" aria-label="Close">×</button></div>'+
  '<form id="templateForm">'+blanks.map((name,i)=>'<label class="label" for="tplField'+i+'">'+e(name.charAt(0).toUpperCase()+name.slice(1))+'</label><input class="input" id="tplField'+i+'" data-tpl-name="'+e(name)+'" maxlength="120" autocomplete="off" required>').join('')+
  '<label class="label" for="tplTarget">Send to</label><select id="tplTarget" class="input"><option value="slide"'+(defTarget==='slide'?' selected':'')+'>Full screen slide</option><option value="ticker"'+(defTarget==='ticker'?' selected':'')+'>Scrolling ticker</option><option value="stage"'+(defTarget==='stage'?' selected':'')+'>Stage display only</option></select>'+
  '<p id="tplPreview" class="small-note"></p>'+
  '<div class="timer-actions"><button class="button primary" type="submit">Send now</button><button class="button" type="button" data-tpl="close">Cancel</button></div></form>';
 const readValues=()=>Object.fromEntries([...d.querySelectorAll('[data-tpl-name]')].map(el=>[el.dataset.tplName,el.value]));
 const paintPreview=()=>{const vals=readValues(),h=fillTemplate(preset.heading||'',vals),b=fillTemplate(preset.body||'',vals);d.querySelector('#tplPreview').textContent=[h,b].filter(Boolean).join(' · ');};
 paintPreview();
 d.oninput=paintPreview;
 d.querySelectorAll('[data-tpl="close"]').forEach(b=>b.addEventListener('click',()=>d.close()));
 d.querySelector('#templateForm').addEventListener('submit',async ev=>{
  ev.preventDefault();
  const vals=readValues(),target=d.querySelector('#tplTarget').value;
  d.close();
  await dispatchQuickText({id:preset.id,label:preset.label,heading:fillTemplate(preset.heading||'',vals),body:fillTemplate(preset.body||'',vals),target});
 });
 if(!d.open)d.showModal();
 d.querySelector('#tplField0')?.focus();
}
async function sendQuickText(preset){
 const blanks=templateBlanks(preset);
 if(blanks.length){openTemplateDialog(preset,blanks);return false;}
 return dispatchQuickText(preset);
}
// The problem report from Quick jump, without opening Settings.
async function copyProblemReport(){
 try{
  const r=await bgFetch('/api/diagnostics',{cache:'no-store'},15000),data=await r.json().catch(()=>({}));
  if(!r.ok||!data.report)throw new Error(data.error||'The report could not be made.');
  await navigator.clipboard.writeText(data.report);toast('Problem report copied. Paste it into a message.');
 }catch(err){toast((err?.message&&!/clipboard|permission|focus/i.test(err.message)?err.message+' ':'')+'Open Settings, then View report under Before the service, to copy it by hand.');}
}
// Quick jump: what it can reach in this studio.
if(!isOutput)setupPalette({
 toast,
 getShowItems:()=>{const show=activeShow(library);return show.scenes.map(scene=>{const sum=summaryOf(show,scene);return {id:scene.id,title:scene.name,detail:(scene.id===show.activeSceneId?'Open now · ':'')+sum.kind+' · '+sum.count+(sum.count===1?' slide':' slides'),send:sum.count>0,jump:sendNow=>{if(sendNow)return sendItem(scene.id);setLiveOnly(false,{focus:false});changeScene(scene.id,{quiet:true});previewAsked=true;}};});},
 getStandbyPresets:()=>isLocal?(settings().standbyPresets||[]):[],
 selectStandby,
 getQuickTexts:()=>isLocal?(settings().quickTexts||[]):[],
 sendQuickText,
 // Quick jump works in Live only too. Sending stays there; anything to look at first comes back to the full studio.
 inLiveOnly:()=>liveOnly,
 commands:()=>SHORTCUTS.filter(s=>s.command).map(s=>({id:s.id,title:s.label,detail:s.description+' ('+s.keys.join(' or ')+')',aliases:[s.command],run:()=>{if(s.id!=='shortcuts'&&!clearTheWay())toast('Close this window first.');else s.run();}})),
 // The cursor goes to the Bible box, so the next verse can be typed and no letter lands on the page as a shortcut.
 // Sending from Live only stays there.
 lookupReference:async(reference,sendNow)=>{
  if(sendNow&&liveOnly)return loadPickedReference(reference,'',true);
  setLiveOnly(false,{focus:false});showTab('passage');focusSearch('referenceLookup');
  const sent=await loadPickedReference(reference,'',sendNow);
  // The next reference may already be half typed by now: that is left alone, not selected.
  const now=document.activeElement,box=$('#referenceLookup'),typing=now===box&&![reference,draft.reference].includes(box?.value);
  if(!liveOnly&&!openDialogs().length&&now===box&&!typing&&focusSearch('referenceLookup')&&sent)armSearchArrows(box);
  return {keepFocus:true};
 },
 searchSongs:async query=>{const d=await songApi('/api/songs?q='+encodeURIComponent(query)+'&source=all&limit=8&catalog=0');return (d.items||[]).map(s=>({...s,query,category:s.artist||s.category||''}));},
 // A song marked Check first is not sent from Live only: its words come up in the full studio to be read.
 openSong:async(hit,sendNow)=>{
  const base=screenNow(),unseen=liveOnly,sends=sendNow&&!guarded(hit);
  if(!sends||!liveOnly){setLiveOnly(false,{focus:false});showTab('songs');focusSearch('songQuery');}
  // Shift+Enter is about a song to look at from now on, not from when it has loaded: anything the operator types or marks
  // meanwhile is newer and stays what Shift+Enter sends. A song sent straight away leaves nothing to ask for.
  const mine=sends?null:{hit,ready:false};quickSong=mine;previewAsked=mine?'song':false;
  try{
   const done=sendNow?await sendSong(hit,{unseen},base):!await peekSong(hit);
   if(done&&mine&&quickSong===mine&&previewAsked==='song')previewAsked=false;
  }catch(err){toast(err.message);}
  finally{if(mine)mine.ready=true;}
 },
 getObsStatus:()=>isLocal?getObsStatus():null,
 switchObsScene,
 getActions:()=>[
  ...(isLocal?settings().savedGraphics||[]:[]).map(item=>{const on=savedIsOn(item,live,serverNow());return {title:(on?'Take off: ':'Show: ')+item.name,detail:on?'On the livestream now':'Puts it on the livestream',keywords:'graphics logo h2r '+KIND_NAMES[item.kind],run:()=>switchSavedGraphic(item)};}),
  {title:'Present',detail:'Open the projector or presentation window',keywords:'projector screen window',run:present},
  {title:live.blank?'Show screen':'Hide screen',detail:live.blank?'Bring the slide back on the screen':'Hide / standby screen (B)',keywords:'blank hide show standby',run:toggleBlank},
  {title:live.clearText?'Show words':'Clear words (keep background)',detail:'Take words off while keeping the background picture (F2)',keywords:'clear words text background f2',run:toggleClearText},
  ...(isLocal?[{title:cameraOnly?'Restore stream overlays':'Camera only (clear stream overlays)',detail:'Clear lower third and stream graphics in one press, or restore them',keywords:'camera only clear overlays lower third graphics stream',run:toggleCameraOnly}]:[]),
  ...(isLocal&&(live.standby?.assetId||live.standby?.obsScene)?[{title:'Blackout (solid black)',detail:'Clear to solid black instead of standby (Shift+B)',keywords:'blackout black blank',run:toggleBlackout}]:[]),
  ...(isLocal?[{title:'Mark this moment',detail:'Timestamp the live moment in today’s service log for clips and chapters (M)',keywords:'mark moment clip chapter log timestamp',run:()=>markCurrentMoment('')},
   {title:'Service log',detail:'Songs sung, scriptures shown, clip markers and YouTube chapters',keywords:'service log history songs youtube chapters report',run:openServiceLog}]:[]),
  {title:liveOnly?'Back to full Studio':'Live only view',detail:liveOnly?'The preview, items and tools again':'Just the screen, the next slide and the live controls',keywords:'live only full studio simple operator big next',run:()=>setLiveOnly(!liveOnly)},
  ...(lastDiscardedSongDraft?[{title:'Reopen draft',detail:lastDiscardedSongDraft.name+', closed without saving',keywords:'undo discard lost lyrics words song',run:reopenDiscarded}]:[]),
  {title:'Start Sunday',detail:'A new dated show from your usual Sunday order',keywords:'sunday service new show',run:startSunday},
  ...(live.slides[live.index]?.song?[{title:'Fix live lyric',detail:'Correct the words on screen now',keywords:'lyric typo edit spelling correct',run:openLyricFix}]:[]),
  {title:'Timer',detail:'Countdown or stopwatch on screen',keywords:'clock countdown',run:()=>handleTimerAction('timer')},
  ...(isLocal?[{title:'Stage display',detail:'Confidence screen for the preacher or singers',keywords:'stage monitor confidence',run:openStageDisplay},
   {title:'Listen for verses',detail:'Suggest verses as they are read aloud',keywords:'listen microphone',run:openListening},
   {title:'Phone remote',detail:'Control Wordlight from a phone',keywords:'phone remote mobile',run:openPhoneRemote}]:[]),
  {title:'Graphics',detail:'Logo, title card and background',keywords:'logo card lower',run:openGraphics},
  {title:'OBS & screens',detail:'Projection guide and OBS links',keywords:'obs help guide',run:showHelp},
  ...(isLocal?[{title:'Settings',detail:'Songs, sending, screens, backups and checks',keywords:'settings preferences backup',run:openSettings},
   {title:'Copy problem report',detail:'For whoever helps you with Wordlight',keywords:'diagnostics report support',run:copyProblemReport}]:[])
 ]
});
