// Smaller dialogs: keyboard shortcuts, lower third, quick text, templates and the problem report, and the OBS scene buttons.
import {cleanTimer} from './timer.mjs';
import {cleanLowerThird} from './lowerthird.mjs';
import {cleanGraphics,GRAPHICS_LIMITS} from './graphics.mjs';
import {COMPANION_URL} from './bridge.mjs';
import {templateBlanks,fillTemplate,QUICK_TEXT_TARGETS} from './songs.mjs';
import {markCurrentMoment} from './service-log-panel.mjs';
import {quickScenes,sceneButton,scenePanelMarkup} from './obs-scenes.mjs';
import {getObsStatus} from './settings-extras.mjs';
import {togglePalette} from './palette.mjs';
import {cleanDraft,snapshot,cleanTextSlide} from './core.mjs';
import {appInfo} from './bible-versions.mjs';
import {$,e,icon,draft,live,pairing,hiddenAt,serverNow,liveOnly,setLiveView,liveView,isLocal,recentScenes,obsScenePanel,toast,publishChange,sentMessage,putUp,button,dialogHead,label,input,toggleBlank,toggleBlackout,toggleClearText,paintStandbyControl,renderLive,bgFetch,shortcutSearch,saveOpenEditor,shortcutItem,shortcutVersion,shortcutLiveOnly,refreshCompanion} from './app.js';

// Every keyboard shortcut, once. The shortcuts window, the button tooltips and Quick jump's > commands are made from this
// list, and an entry with run is what the key does, so the help can never say something else (see runShortcut). A key with
// Ctrl, Alt or F2 works while typing too; any other key works outside typing boxes. Ctrl is also Cmd on a Mac. Entries
// without run are the keys that depend on where the cursor is. command is the short name after > in Quick jump.
const SHORTCUT_GROUPS=[['find','Search & Navigation'],['send','Preview & Send'],['live','Live Controls & Safety'],['tools','Show & Tools']];
export const SHORTCUTS=[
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
export const shortcutKeys=id=>SHORTCUTS.find(s=>s.id===id).keys.join(' or ');
let lastLiveObsHtml='',lastScenePanelHtml='';
// The shortcuts window (? or Ctrl+/), drawn from SHORTCUTS: four short lists that fit a laptop screen without scrolling.
function shortcutsMarkup(){
 const list=([id,title])=>'<section><h3>'+e(title)+'</h3><table class="keys-table"><tbody>'+SHORTCUTS.filter(s=>s.group===id).map(s=>'<tr title="'+e(s.scope)+'"><td>'+s.keys.map(k=>'<kbd>'+e(k)+'</kbd>').join(' ')+'</td><td><strong>'+e(s.label)+'</strong> '+e(s.description)+'</td></tr>').join('')+'</tbody></table></section>';
 return dialogHead('Keyboard shortcuts','shortcutsTitle','shortcuts-close','Close keyboard shortcuts')+'<div class="shortcuts-grid">'+SHORTCUT_GROUPS.map(list).join('')+'</div>'+
  '<p class="small-note">Keys with Ctrl, Alt or F2 work while you type too. The others, Space included, work outside typing boxes: Space always moves the screen forward, and Enter presses a button. ← and → also work in a search box until you type. One click previews and a double-click sends. On a Mac, use Cmd for Ctrl.</p>';
}
export function toggleShortcuts(){
 const d=$('#shortcutsDialog');if(!d)return;if(d.open){d.close();return;}
 d.innerHTML=shortcutsMarkup();d.showModal();
}
export const shortcutsNote=()=>'<p class="small-note">Every key is in one list. Press '+shortcutKeys('shortcuts')+' to open it at any time.</p>'+button('Keyboard shortcuts','shortcuts-open');
export function showHelp(){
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
export async function handleLowerAction(action){
 if(action==='live-view-full'||action==='live-view-lower'||action==='live-view-graphics'){setLiveView(action.slice(10));try{localStorage.setItem('wordlight-live-view',liveView);}catch{}renderLive();return;}
 if(action==='lower-toggle'){const lt=cleanLowerThird(live.lowerThird);await publishChange({...live,lowerThird:{...lt,visible:!lt.visible,autoHidden:false}});return;}
 if(action==='lower-open-settings'){showLowerThirdDialog();return;}
 if(action==='lower-close'){$('#lowerDialog').close();return;}
 if(action==='lower-window'){const w=window.open('./?view=lower','wordlight-lower-third','popup,width=1280,height=720');if(!w)toast('Allow pop-ups for this site to open the lower third window.');return;}
 if(action==='lower-copy'){try{await navigator.clipboard.writeText(lowerThirdURL());toast('Lower third URL copied. Use it in an OBS Browser source.');}catch{toast('Copy the lower third URL shown in the dialog.');}return;}
 if(action==='lower-apply'){if(await publishChange({...live,lowerThird:lowerThirdFromForm()})){setLiveView('lower');try{localStorage.setItem('wordlight-live-view',liveView);}catch{}renderLive();toast('Lower third settings applied. The full-screen output is unchanged.');}}
}
// On a wide window the panel covers the sidebar and preview and leaves the live copy, its scenes and Hide screen free.
// In Live only it covers the next slide instead, for the same reason.
export function placeScenePanel(){
 if(obsScenePanel.hidden)return;
 const main=$('.main')?.getBoundingClientRect(),column=$('.live-column')?.getBoundingClientRect();if(!main||!column)return;
 const next=liveOnly?$('.next-column').getBoundingClientRect():null,over=next&&next.left>column.left;
 const beside=column.left-main.left>200,top=Math.max(8,main.top+4);
 obsScenePanel.style.top=top+'px';
 obsScenePanel.style.maxHeight='calc(100vh - '+(top+8)+'px)';
 obsScenePanel.style.left=over?next.left-6+'px':'';
 obsScenePanel.style.right=(beside?innerWidth-column.left+6:8)+'px';
}
export function showScenePanel(open){
 if(obsScenePanel.hidden===!open)return;
 obsScenePanel.hidden=!open;paintLiveObsBar();placeScenePanel();
}
export function paintLiveObsBar(){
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
export async function sendQuickText(preset){
 const blanks=templateBlanks(preset);
 if(blanks.length){openTemplateDialog(preset,blanks);return false;}
 return dispatchQuickText(preset);
}
// The problem report from Quick jump, without opening Settings.
export async function copyProblemReport(){
 try{
  const r=await bgFetch('/api/diagnostics',{cache:'no-store'},15000),data=await r.json().catch(()=>({}));
  if(!r.ok||!data.report)throw new Error(data.error||'The report could not be made.');
  await navigator.clipboard.writeText(data.report);toast('Problem report copied. Paste it into a message.');
 }catch(err){toast((err?.message&&!/clipboard|permission|focus/i.test(err.message)?err.message+' ':'')+'Open Settings, then View report under Before the service, to copy it by hand.');}
}
